/** Campus staff can see their queue, act with CSRF, and never see reporter identity. */
import { strict as assert } from 'node:assert';
import { beforeEach, describe, test } from 'node:test';

import { openTestDb, type DB } from '../db-node.ts';
import { campusCareCaseForUser, createCampusCareCase } from '../campus-care-service.ts';
import { hashApiKey, resolveSession, SESSION_COOKIE } from '../host-auth.ts';
import { inbox } from '../notification-service.ts';
import { consoleRoutes, __csrfFor } from './routes.ts';

let db: DB;
let app: ReturnType<typeof consoleRoutes>;
let caseId = '';
const KEY = {
  campus: 'chv_CAMPA-CAMPB-CAMPC-CAMPD', other: 'chv_OTHRA-OTHRB-OTHRC-OTHRD', mod: 'chv_MODAA-MODAB-MODAC-MODAD',
};

beforeEach(() => {
  db = openTestDb();
  app = consoleRoutes(db);
  const add = (id: string, role: string, campus: string | null, key: string) => db.prepare(
    'INSERT INTO hosts (id,name,type,role,campus,api_key_hash,created_at) VALUES (?,?,?,?,?,?,?)',
  ).run(id, id, 'community', role, campus, hashApiKey(key), new Date().toISOString());
  add('h-campus', 'host', 'rmutt', KEY.campus);
  add('h-other', 'host', null, KEY.other);
  add('h-mod', 'moderator', null, KEY.mod);
  db.prepare("INSERT INTO users (id, display_name, created_at) VALUES ('reporter-secret','Student',?)").run(new Date().toISOString());
  caseId = createCampusCareCase(db, 'reporter-secret', {
    area: 'rmutt', category: 'accessibility', title: 'Ramp blocked <script>alert(1)</script>',
    description: 'Boxes block the accessible ramp beside the main entrance.', location: 'Engineering building',
  }).id;
});

async function signIn(key: string): Promise<string> {
  const response = await app.request('/login', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ key, reviewer: 'Nok' }),
  });
  const token = /chivago_host=([^;]+)/.exec(response.headers.get('set-cookie') ?? '')?.[1];
  assert.ok(token, `login failed: ${response.status}`);
  return token;
}
const get = (token: string, path: string) => app.request(path, { headers: { cookie: `${SESSION_COOKIE}=${token}; chivago_lang=en` } });
const post = (token: string, path: string, fields: Record<string, string> = {}, csrf?: string) => app.request(path, {
  method: 'POST', headers: { cookie: `${SESSION_COOKIE}=${token}; chivago_lang=en`, 'content-type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({ csrf: csrf ?? __csrfFor(resolveSession(db, token)!), ...fields }),
});

describe('Campus Care console permissions', () => {
  test('the campus host and platform moderator see it, another host does not', async () => {
    const campus = await signIn(KEY.campus);
    const text = await (await get(campus, '/campus-care')).text();
    assert.match(text, /RMUTT-CARE-/);
    assert.doesNotMatch(text, /reporter-secret/);

    const other = await signIn(KEY.other);
    assert.equal((await get(other, '/campus-care')).status, 403);
    assert.equal((await get(other, `/campus-care/${caseId}`)).status, 404);
    assert.equal((await get(await signIn(KEY.mod), '/campus-care')).status, 200);
  });

  test('escapes report text instead of executing it', async () => {
    const text = await (await get(await signIn(KEY.campus), `/campus-care/${caseId}`)).text();
    assert.match(text, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
    assert.doesNotMatch(text, /<script>alert\(1\)<\/script>/);
  });
});

describe('Campus Care workflow', () => {
  test('requires CSRF and a named assignee, then shows the assignment to the reporter', async () => {
    const token = await signIn(KEY.campus);
    assert.equal((await post(token, `/campus-care/${caseId}/assign`, { assignee: 'Facilities' }, 'forged')).status, 403);
    assert.equal((await post(token, `/campus-care/${caseId}/assign`, { assignee: '' })).status, 400);
    assert.equal((await post(token, `/campus-care/${caseId}/assign`, { assignee: 'Facilities' })).status, 303);
    const mine = campusCareCaseForUser(db, 'reporter-secret', caseId)!;
    assert.equal(mine.status, 'assigned');
    assert.equal(mine.assignee, 'Facilities');
    assert.deepEqual(mine.events.map((event) => event.action), ['submitted', 'assigned']);
    assert.ok(inbox(db, 'reporter-secret').some((item) => item.kind === 'campus_care_assigned'));
  });

  test('closes with a reporter-visible outcome and cannot close twice', async () => {
    const token = await signIn(KEY.campus);
    await post(token, `/campus-care/${caseId}/assign`, { assignee: 'Facilities' });
    assert.equal((await post(token, `/campus-care/${caseId}/close`, { note: '' })).status, 400);
    assert.equal((await post(token, `/campus-care/${caseId}/close`, { note: 'Lamp replaced and tested.' })).status, 409);
    assert.equal((await post(token, `/campus-care/${caseId}/start`, { note: 'Technician is on site.' })).status, 303);
    assert.equal((await post(token, `/campus-care/${caseId}/close`, { note: 'Lamp replaced and tested.' })).status, 303);
    const mine = campusCareCaseForUser(db, 'reporter-secret', caseId)!;
    assert.equal(mine.status, 'closed');
    assert.deepEqual(mine.events.map((event) => event.action), ['submitted', 'assigned', 'started', 'closed']);
    assert.equal(mine.events.at(-1)?.note, 'Lamp replaced and tested.');
    assert.ok(inbox(db, 'reporter-secret').some((item) => item.kind === 'campus_care_started'));
    assert.ok(inbox(db, 'reporter-secret').some((item) => item.kind === 'campus_care_closed'));
    assert.equal((await post(token, `/campus-care/${caseId}/close`, { note: 'again' })).status, 409);
  });

  test('may dismiss an open case only with a reason', async () => {
    const token = await signIn(KEY.campus);
    assert.equal((await post(token, `/campus-care/${caseId}/dismiss`, { note: 'Duplicate of an existing maintenance request.' })).status, 303);
    assert.equal(campusCareCaseForUser(db, 'reporter-secret', caseId)?.status, 'dismissed');
    assert.ok(inbox(db, 'reporter-secret').some((item) => item.kind === 'campus_care_dismissed'));
  });
});
