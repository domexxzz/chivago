/**
 * Who may write activities, decided on the ADMIN page.
 *
 * Until 24 December 2026 this took a request signed with the operator's secret,
 * so in practice nobody but a developer could open the right. The team opens it
 * now, on a page, and the audit log says who did.
 */
import { strict as assert } from 'node:assert';
import { beforeEach, describe, test } from 'node:test';

import { openTestDb, type DB } from '../db-node.ts';
import { hashApiKey, resolveSession, SESSION_COOKIE } from '../host-auth.ts';
import { campusOf } from '../host-quest-service.ts';
import { consoleRoutes, __csrfFor } from './routes.ts';

const KEY = { team: 'chv_TEAMA-TEAMB-TEAMC-TEAMD', platform: 'chv_PLATA-PLATB-PLATC-PLATD' };

let db: DB;
let app: ReturnType<typeof consoleRoutes>;

beforeEach(() => {
  db = openTestDb();
  app = consoleRoutes(db);
  const add = (id: string, name: string, type: string, role: string, key: string | null) =>
    db.prepare('INSERT INTO hosts (id,name,type,role,api_key_hash,created_at) VALUES (?,?,?,?,?,?)')
      .run(id, name, type, role, key && hashApiKey(key), new Date().toISOString());
  add('admin', 'Administrator', 'admin', 'admin', KEY.team);
  add('platform', 'ChivarGo', 'platform', 'moderator', KEY.platform);
  add('h-island', 'The team on the island', 'community', 'host', null);
  add('h-boat', 'A boat', 'operator', 'host', null);
});

async function signIn(key: string, username = ''): Promise<string> {
  const res = await app.request('/login', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ key, reviewer: 'Nok', username }),
  });
  const token = /chivago_host=([^;]+)/.exec(res.headers.get('set-cookie') ?? '')?.[1];
  assert.ok(token, `login failed: ${res.status}`);
  return token;
}
const get = async (token: string, path: string) =>
  (await app.request(path, { headers: { cookie: `${SESSION_COOKIE}=${token}; chivago_lang=en` } })).text();
const open = (token: string, hostId: string, area: string, csrf = __csrfFor(resolveSession(db, token)!)) =>
  app.request(`/admin/hosts/${hostId}/writes-for`, {
    method: 'POST',
    headers: { cookie: `${SESSION_COOKIE}=${token}`, 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ csrf, area }),
  });
const audited = () => db.prepare("SELECT admin_host_id, target_id, details_json FROM admin_audit_log WHERE action = 'host.writes-for'").all();

describe('opening the right to write activities', () => {
  test('the administrator opens it, takes it away, and both are on the record', async () => {
    const admin = await signIn(KEY.team, 'admin');
    assert.equal((await open(admin, 'h-island', 'koh-sichang')).status, 303);
    assert.equal(campusOf(db, 'h-island'), 'koh-sichang');
    assert.match(await get(admin, '/admin'), /<option value="koh-sichang" selected>/);
    assert.equal((await open(admin, 'h-island', '')).status, 303);
    assert.equal(campusOf(db, 'h-island'), null);
    assert.deepEqual(audited().map((r) => ({ ...r })), [
      { admin_host_id: 'admin', target_id: 'h-island', details_json: '{"area":"koh-sichang"}' },
      { admin_host_id: 'admin', target_id: 'h-island', details_json: '{"area":null}' },
    ]);
  });

  test('a business and an administrator are neither listed nor accepted', async () => {
    const admin = await signIn(KEY.team, 'admin');
    const page = await get(admin, '/admin');
    assert.match(page, /\/admin\/hosts\/h-island\/writes-for/);
    for (const id of ['h-boat', 'admin']) {
      assert.ok(!page.includes(`/admin/hosts/${id}/writes-for`), id);
      assert.equal((await open(admin, id, 'koh-sichang')).status, 400, id);
    }
    assert.equal((await open(admin, 'h-nobody', 'koh-sichang')).status, 400);
    assert.equal((await open(admin, 'h-island', 'samui')).status, 400, 'nowhere hosts do not write');
    assert.equal(audited().length, 0);
  });

  test('a reviewer who is not the administrator cannot, nor a page from another site', async () => {
    const reviewer = await signIn(KEY.platform);
    assert.equal((await open(reviewer, 'h-island', 'koh-sichang')).status, 404);
    const admin = await signIn(KEY.team, 'admin');
    assert.equal((await open(admin, 'h-island', 'koh-sichang', 'forged')).status, 403);
    assert.equal(campusOf(db, 'h-island'), null);
  });

  test('the activities page sends the administrator there, and nobody else', async () => {
    const desk = await get(await signIn(KEY.team, 'admin'), '/quest-desk');
    assert.match(desk, /href="\/console\/admin#activities"/);
    assert.match(desk, /Nothing is waiting for approval/);
    assert.doesNotMatch(desk, /Ask the ChivarGo team/, 'that is who is reading it');
    assert.doesNotMatch(await get(await signIn(KEY.platform), '/quest-desk'), /\/console\/admin/);
  });
});
