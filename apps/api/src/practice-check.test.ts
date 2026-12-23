/**
 * `scripts/practice-check.mjs` walks the real routes, and names the step that
 * breaks. It is run on the mornings of the rehearsals, so a check that passes a
 * broken server, or blames the wrong step, is worse than having none.
 *
 * It runs here against this server on a local port. Only the two things that
 * exist on Cloudflare alone are stood in for: the app's own page and the reset.
 */
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { serve } from '@hono/node-server';

const uploads = mkdtempSync(join(tmpdir(), 'chivago-practice-check-'));
delete process.env.CHIVAGO_OPEN_IDENTITY;
process.env.CHIVAGO_FENCE_OFF = '1';
process.env.CHIVAGO_DB = ':memory:';
process.env.CHIVAGO_UPLOADS = uploads;
process.env.CHIVAGO_REGISTRATIONS_PER_HOUR = '0';
const { app } = await import('./server-node.ts');
const routes = await import('./server.ts');
const { openDurableDatabase } = await import('./db.ts');
const { standInStorage } = await import('./do-storage-stand-in.ts');
const { PRACTICE_QUEST, resetAnswer, restoreSignIns, seedPractice, signIns } = await import('./practice.ts');

const SCRIPT = fileURLToPath(new URL('../../../scripts/practice-check.mjs', import.meta.url));
const PASSWORD = 'practice-password-1';
const KEY = 'k'.repeat(24);
const QUEST = `/quests/${PRACTICE_QUEST}`;

/** What one request is answered with in place of the truth, or null to let it through. */
type Fault = (request: Request, path: string) => Promise<Response | null> | Response | null;
let fault: Fault = () => null;
let resets = 0;

const count = (sql: string): number => (routes.db.prepare(sql).get() as { n: number }).n;

/** What the Durable Object does with `deleteAll()`: an empty database, filled again. */
async function reset(): Promise<object> {
  resets += 1;
  const kept = signIns(routes.db, PASSWORD);
  const photos = count('SELECT COUNT(*) AS n FROM proof_files');
  routes.useDatabase(openDurableDatabase(standInStorage(new DatabaseSync(':memory:'))));
  const { shopName } = seedPractice(routes.db, PASSWORD);
  return { shopName, ...restoreSignIns(routes.db, kept), photos };
}

async function answer(request: Request): Promise<Response> {
  const path = new URL(request.url).pathname;
  const broken = await fault(request, path);
  if (broken) return broken;
  if (path === '/practice/reset') return resetAnswer(request, KEY, reset);
  if (path === '/') return new Response('<div id="root"></div><script src="/_expo/static/js/web/index-1.js" defer></script>', { headers: { 'content-type': 'text/html' } });
  if (path === '/_expo/static/js/web/index-1.js') return new Response('0', { headers: { 'content-type': 'text/javascript' } });
  return app.fetch(request);
}

let server: ReturnType<typeof serve>;
let address = '';
before(async () => {
  seedPractice(routes.db, PASSWORD);
  await new Promise<void>((ready) => {
    server = serve({ fetch: answer, port: 0, hostname: '127.0.0.1' }, (info: AddressInfo) => {
      address = `http://127.0.0.1:${info.port}`;
      ready();
    });
  });
});
after(() => {
  server.close();
  rmSync(uploads, { recursive: true, force: true });
});

const check = (): Promise<{ code: number | null; out: string }> => new Promise((done) => {
  const child = spawn(process.execPath, [SCRIPT], {
    env: { ...process.env, CHIVAGO_PRACTICE_URL: address, CHIVAGO_PRACTICE_PASSWORD: PASSWORD, CHIVAGO_PRACTICE_KEY: KEY },
  });
  let out = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (chunk) => { out += chunk; });
  child.on('close', (code) => done({ code, out }));
});

/** Nobody's progress, nobody's coupon, and no way in left behind by the check. */
function assertAtTheStart(): void {
  for (const table of ['quest_progress', 'proofs', 'vouchers', 'host_sessions']) {
    assert.equal(count(`SELECT COUNT(*) AS n FROM ${table}`), 0, `${table} is not empty`);
  }
  assert.equal(count('SELECT COUNT(*) AS n FROM device_keys WHERE revoked_at IS NULL'), 0, 'a phone is still signed in');
}

const no = (status: number, error = 'broken on purpose') => Response.json({ ok: false, code: 'BROKEN', error }, { status });

describe('the check on a server where the demo works', () => {
  test('passes every step, twice in a row, and leaves nothing behind', async () => {
    for (const round of [1, 2]) {
      resets = 0;
      const { code, out } = await check();
      assert.equal(code, 0, `round ${round}\n${out}`);
      assert.match(out, /เดโมใช้ได้ทั้งเส้น/);
      assert.doesNotMatch(out, /พัง/);
      assert.equal(resets, 2, 'before and after');
      assertAtTheStart();
    }
  });

  test('keeps the phones and consoles somebody else signed in', async () => {
    const res = await app.request('/auth/login', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier: 'visitor', password: PASSWORD }),
    });
    const { deviceKey } = (await res.json() as { data: { deviceKey: string } }).data;
    assert.equal((await check()).code, 0);
    assert.equal(count('SELECT COUNT(*) AS n FROM device_keys WHERE revoked_at IS NULL'), 1);
    const mine = await app.request('/account', { headers: { 'x-chivago-device-key': deviceKey } });
    assert.equal(mine.status, 200, 'the phone that was signed in before still is');
    await app.request('/account/logout', { method: 'POST', headers: { 'x-chivago-device-key': deviceKey } });
  });
});

describe('the check on a server where one step is broken', () => {
  const at = (method: string, path: RegExp, response: () => Response): Fault =>
    (request, asked) => (request.method === method && path.test(asked) ? response() : null);
  /** Refuses one practice account, by the name it signs in with. */
  const refuse = (path: string, field: string, name: string): Fault => async (request, asked) => {
    if (request.method !== 'POST' || asked !== path) return null;
    const text = await request.clone().text();
    const given = path.startsWith('/console') ? new URLSearchParams(text).get(field) : JSON.parse(text)[field];
    return given === name ? no(401, 'wrong password') : null;
  };
  let approved = false;
  const cases: [string, string, Fault][] = [
    ['the page does not open', 'เปิดหน้าแอป', at('GET', /^\/$/, () => no(500))],
    ['the page opens and its program is missing', 'เปิดหน้าแอป', at('GET', /^\/_expo\//, () => no(404))],
    ['the visitor cannot sign in', 'นักท่องเที่ยวเข้าสู่ระบบ', refuse('/auth/login', 'identifier', 'visitor')],
    ['the shop cannot sign in', 'ร้านเข้าสู่ระบบ', refuse('/auth/login', 'identifier', 'shop')],
    ['the reviewer cannot sign in', 'ผู้รับรองเข้าหน้าทีมงาน', refuse('/console/login', 'username', '')],
    ['the team cannot sign in', 'ผู้รับรองเข้าหน้าทีมงาน', refuse('/console/login', 'username', 'practice')],
    ['the quest is not on the list a visitor picks from', 'รับภารกิจ', at('GET', /^\/quests$/, () => Response.json({ ok: true, data: { quests: [] } }))],
    ['the quest cannot be joined', 'รับภารกิจ', at('POST', /\/join$/, () => no(500))],
    ['the check-in is refused', 'ถึงจุด', at('POST', /\/arrive$/, () => no(403, 'too far'))],
    ['the photograph is refused', 'ส่งรูป', at('POST', /\/proof$/, () => no(413))],
    ['the photograph was lost', 'ผู้รับรองเห็นงานและรูป', at('GET', /^\/console\/photo\//, () => no(404))],
    ['another photograph is shown', 'ผู้รับรองเห็นงานและรูป', at('GET', /^\/console\/photo\//, () => new Response('not that one'))],
    ['the approval fails', 'อนุมัติ', at('POST', /^\/console\/decide$/, () => no(500))],
    ['the reviewer is sent back to sign in', 'อนุมัติ', at('POST', /^\/console\/decide$/, () => new Response(null, { status: 303, headers: { location: '/console/login' } }))],
    ['no coupon comes of the approval', 'ได้คูปอง', async (request, path) => {
      if (path === '/console/decide') approved = true;
      if (path === '/practice/reset') approved = false;
      if (!approved || path !== QUEST) return null;
      const body = await (await app.fetch(request)).json() as { data: object };
      return Response.json({ ...body, data: { ...body.data, voucher: null } });
    }],
    ['the shop cannot find its own page', 'ร้านรับคูปอง', at('GET', /^\/shops$/, () => Response.json({ ok: true, data: [] }))],
    ['the shop cannot look the coupon up', 'ร้านรับคูปอง', at('GET', /\/vouchers\/[^/]+$/, () => no(500))],
    ['the shop cannot take the coupon', 'ร้านรับคูปอง', at('POST', /\/redeem$/, () => no(409))],
    ['the team\'s page does not count it', 'ยอดขึ้นในหลังบ้าน', at('GET', /^\/console\/quest-coupons$/, () => new Response('<table></table>'))],
    ['the shop\'s own page does not count it', 'ยอดขึ้นในหลังบ้าน', at('GET', /\/stats$/, () => Response.json({ ok: true, data: { questCoupons: [] } }))],
  ];

  for (const [name, step, broken] of cases) {
    test(`${name}: blames "${step}", then puts everything back`, async () => {
      fault = broken;
      const { code, out } = await check().finally(() => { fault = () => null; });
      assert.equal(code, 1, out);
      assert.match(out, new RegExp(`พังที่ขั้น \\d+ ${step}`), out);
      assert.doesNotMatch(out, /เดโมใช้ได้ทั้งเส้น/);
      assert.equal(out.includes(PASSWORD) || out.includes(KEY), false, 'a secret is in the output');
      assertAtTheStart();
    });
  }

  test('a wrong reset key stops it before anybody signs in', async () => {
    let signInsAsked = 0;
    fault = (_request, path) => {
      if (/login/.test(path)) signInsAsked += 1;
      return path === '/practice/reset' ? no(403, 'The practice key is wrong') : null;
    };
    const { code, out } = await check().finally(() => { fault = () => null; });
    assert.equal(code, 1);
    assert.match(out, /พังที่ขั้น 2 ล้างก่อนเริ่ม/);
    assert.match(out, /The practice key is wrong/);
    assert.equal(signInsAsked, 0);
  });

  test('a server that does not answer is a step too, and nothing secret is sent', async () => {
    const asked: string[] = [];
    fault = (_request, path) => { asked.push(path); return new Response('ChivarGo practice server is not ready.', { status: 503 }); };
    const { code, out } = await check().finally(() => { fault = () => null; });
    assert.equal(code, 1);
    assert.match(out, /พังที่ขั้น 1 ติดต่อสนามซ้อม/);
    assert.match(out, /not ready.*รอ 2 นาที/);
    assert.deepEqual(asked, ['/config']);
  });

  test('a console it could not sign out of is said, not left quietly', async () => {
    fault = (_request, path) => (path === '/console/logout' ? no(500) : null);
    const { code, out } = await check().finally(() => { fault = () => null; });
    assert.equal(code, 1);
    assert.match(out, /พังที่ขั้น \d+ ล้างกลับจุดเริ่มต้น: ล้างแล้ว แต่ออกจากระบบไม่ครบ/);
    routes.db.prepare('DELETE FROM host_sessions').run();
    assertAtTheStart();
  });

  test('a demo that works and then cannot be cleared is a failure', async () => {
    resets = 0;
    fault = (_request, path) => (path === '/practice/reset' && resets === 1 ? no(500, 'bucket gone') : null);
    const { code, out } = await check().finally(() => { fault = () => null; });
    assert.equal(code, 1);
    assert.match(out, /พังที่ขั้น \d+ ล้างกลับจุดเริ่มต้น/);
    assert.match(out, /bucket gone/);
    await reset();
    assertAtTheStart();
  });
});
