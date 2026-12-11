/**
 * The door a scrap buyer comes in by, and the queue behind it. CHV-33.
 *
 * Its own file, with its own small fixture, for the reason
 * `applications.test.ts` gives at length: every sign-in costs a scrypt
 * derivation per keyed host, and these suites go red on an ordinary laptop
 * when too many of them share one.
 *
 * What is held here is the pair of halves: what a stranger may do (fill the
 * form in, and nothing else), and what a moderator may do (ring them, then
 * say yes or no). Plus the one thing that must stay true on both sides —
 * APPROVING A BUYER CREATES NO ACCOUNT.
 */
import { strict as assert } from 'node:assert';
import { test, describe, beforeEach } from 'node:test';

import { openTestDb, row, type DB } from '../db-node.ts';
import { hashApiKey, resolveSession, SESSION_COOKIE } from '../host-auth.ts';
import { pendingScrapBuyers, scrapBuyerById } from '../scrap-buyer-service.ts';
import { consoleRoutes, __csrfFor, __resetApplyAttemptsForTests } from './routes.ts';

let db: DB;
let app: ReturnType<typeof consoleRoutes>;

beforeEach(() => {
  db = openTestDb();
  app = consoleRoutes(db);
  __resetApplyAttemptsForTests();
  db.prepare('INSERT INTO hosts (id,name,type,created_at) VALUES (?,?,?,?)')
    .run('h-muni', 'Koh Sichang Municipality', 'municipality', new Date().toISOString());
});

async function signIn(key: string, reviewer = 'Nok'): Promise<string> {
  const res = await app.request('/login', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ key, reviewer }),
  });
  const token = /chivago_host=([^;]+)/.exec(res.headers.get('set-cookie') ?? '')?.[1];
  assert.ok(token, `login failed: ${res.status}`);
  return token;
}

const withCookie = (token: string) => ({ cookie: `${SESSION_COOKIE}=${token}` });

describe('scrap buyers asking to be called', () => {
  const MOD_KEY = 'chv_SCRAA-SCRBB-SCRCC-SCRDD';
  const OP_KEY = 'chv_SOPRA-SOPRB-SOPRC-SOPRD';

  const asModerator = async () => {
    db.prepare("UPDATE hosts SET role = 'moderator', api_key_hash = ? WHERE id = 'h-muni'")
      .run(hashApiKey(MOD_KEY));
    return signIn(MOD_KEY, 'Nok');
  };

  const asOperator = async () => {
    db.prepare('INSERT INTO hosts (id,name,type,api_key_hash,created_at) VALUES (?,?,?,?,?)')
      .run('op-existing', 'Boat Co-op', 'operator', hashApiKey(OP_KEY), new Date().toISOString());
    return signIn(OP_KEY, 'Som');
  };

  const post = (path: string, fields: Record<string, string>, token?: string) =>
    app.request(path, {
      method: 'POST',
      headers: {
        ...(token ? withCookie(token) : {}),
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams(fields),
    });

  const csrf = (t: string) => __csrfFor(resolveSession(db, t)!);

  const FORM = {
    businessName: 'บุญรอด รับแก้ว',
    whereLabel: 'ศรีราชา',
    contactName: 'บุญรอด',
    contactPhone: '081 234 5678',
    /*
      A day in the past, because the route validates against the real clock
      and a price dated in the future is refused (see `scrapBuyerProblems`).
      Fixed rather than computed: a date these tests generate from `now` is
      a date that stops exercising the parsing the day the format changes.
    */
    statedOn: '2026-12-01',
    buys_glass: 'on',
    price_glass: '2.5',
  };

  describe('the form a stranger reaches', () => {
    test('it is served without a session', async () => {
      const res = await app.request('/apply-buyer');
      assert.equal(res.status, 200);
      const page = await res.text();
      assert.match(page, /รับซื้อ/);
      // The refusal is above the fields, not under the button.
      assert.match(page, /ไม่ใช่การซื้อขาย|not a sale/i);
    });

    test('it offers every material the island sorts', async () => {
      const page = await (await app.request('/apply-buyer')).text();
      for (const name of ['buys_glass', 'buys_foam', 'buys_plastic_bottle']) {
        assert.match(page, new RegExp(name), `the form is missing ${name}`);
      }
    });

    test('a filled form becomes a pending buyer and nothing else', async () => {
      const res = await post('/apply-buyer', FORM);
      assert.equal(res.status, 200);
      const waiting = pendingScrapBuyers(db);
      assert.equal(waiting.length, 1);
      assert.equal(waiting[0]!.businessName, 'บุญรอด รับแก้ว');
      assert.deepEqual(waiting[0]!.quotes, [
        { kind: 'glass', bahtPerKg: 2.5, statedOn: '2026-12-01' },
      ]);
    });

    test('it mints no account and writes nothing a traveller can read', async () => {
      await post('/apply-buyer', FORM);
      for (const [table, expected] of [['hosts', 1], ['listings', 0], ['inquiries', 0]] as const) {
        const n = row<{ n: number }>(db.prepare(`SELECT COUNT(*) n FROM ${table}`).get())!.n;
        assert.equal(n, expected, `${table} changed when a scrap buyer applied`);
      }
    });

    test('an empty price box is stored as no price, never as zero', async () => {
      await post('/apply-buyer', { ...FORM, price_glass: '' });
      assert.equal(pendingScrapBuyers(db)[0]!.quotes[0]!.bahtPerKg, null);
    });

    test('a nought in the box is kept as nought, because it is a different answer', async () => {
      await post('/apply-buyer', { ...FORM, price_glass: '0' });
      assert.equal(pendingScrapBuyers(db)[0]!.quotes[0]!.bahtPerKg, 0);
    });

    test('a material with a price but no tick is not bought', async () => {
      await post('/apply-buyer', { ...FORM, price_foam: '9' });
      const kinds = pendingScrapBuyers(db)[0]!.quotes.map((q) => q.kind);
      assert.deepEqual(kinds, ['glass'], 'an unticked material was taken as bought');
    });

    test('ticking nothing is refused, with the list of problems on the page', async () => {
      const res = await post('/apply-buyer', { ...FORM, buys_glass: '' });
      assert.equal(res.status, 400);
      assert.match(await res.text(), /วัสดุ|materials/i);
      assert.equal(pendingScrapBuyers(db).length, 0);
    });

    test('a refusal hands back what they typed rather than clearing the form', async () => {
      const page = await (await post('/apply-buyer', { ...FORM, contactPhone: '1' })).text();
      assert.match(page, /บุญรอด รับแก้ว/);
      assert.match(page, /2\.5/, 'the price they typed was thrown away');
    });
  });

  describe('the queue behind it', () => {
    /*
      403, not 404: an operator session is turned away by the marketplace
      gate before this route is reached at all, which is the same answer
      `/applications` gives and a stronger one - the path is refused rather
      than merely found to be empty.
    */
    test('an operator cannot see it at all', async () => {
      const token = await asOperator();
      const res = await app.request('/scrap-buyers', { headers: withCookie(token) });
      assert.equal(res.status, 403);
      assert.doesNotMatch(await res.text(), /บุญรอด/);
    });

    test('a signed-out stranger is sent to the login', async () => {
      const res = await app.request('/scrap-buyers');
      assert.equal(res.status, 303);
    });

    test('a moderator sees the buyer and what they said', async () => {
      await post('/apply-buyer', FORM);
      const token = await asModerator();
      const page = await (await app.request('/scrap-buyers', { headers: withCookie(token) })).text();
      assert.match(page, /บุญรอด รับแก้ว/);
      assert.match(page, /2\.5/);
      assert.match(page, /2026-12-01/, 'the date the price was given is not on the page');
    });

    /*
      THE DIFFERENCE FROM THE OPERATOR QUEUE, PINNED. That one takes an
      `op-` id beside Approve because approving mints an account. This one
      must not: a box here would be a moderator being asked to name a console
      that is never created.
    */
    test('there is no account id to type beside Approve', async () => {
      await post('/apply-buyer', FORM);
      const token = await asModerator();
      const page = await (await app.request('/scrap-buyers', { headers: withCookie(token) })).text();
      assert.doesNotMatch(page, /name="hostId"/);
    });

    test('approving records the decision and creates no host', async () => {
      await post('/apply-buyer', FORM);
      const token = await asModerator();
      const id = pendingScrapBuyers(db)[0]!.id;
      const res = await post(`/scrap-buyers/${id}/approve`, { csrf: csrf(token) }, token);
      assert.equal(res.status, 303);
      assert.equal(scrapBuyerById(db, id)!.state, 'approved');
      const hosts = row<{ n: number }>(db.prepare('SELECT COUNT(*) n FROM hosts').get())!.n;
      assert.equal(hosts, 1, 'approving a buyer created an account');
    });

    test('refusing keeps the reason the business is owed', async () => {
      await post('/apply-buyer', FORM);
      const token = await asModerator();
      const id = pendingScrapBuyers(db)[0]!.id;
      await post(`/scrap-buyers/${id}/reject`, { csrf: csrf(token), reason: 'ปิดกิจการแล้ว' }, token);
      assert.equal(scrapBuyerById(db, id)!.reason, 'ปิดกิจการแล้ว');
    });

    test('a decision without a csrf token does nothing', async () => {
      await post('/apply-buyer', FORM);
      const token = await asModerator();
      const id = pendingScrapBuyers(db)[0]!.id;
      const res = await post(`/scrap-buyers/${id}/approve`, { csrf: 'wrong' }, token);
      assert.equal(res.status, 403);
      assert.equal(scrapBuyerById(db, id)!.state, 'pending');
    });

    test('deciding twice is refused with a sentence rather than a crash', async () => {
      await post('/apply-buyer', FORM);
      const token = await asModerator();
      const id = pendingScrapBuyers(db)[0]!.id;
      await post(`/scrap-buyers/${id}/approve`, { csrf: csrf(token) }, token);
      const res = await post(`/scrap-buyers/${id}/approve`, { csrf: csrf(token) }, token);
      assert.equal(res.status, 303);
      assert.match(res.headers.get('location') ?? '', /error=/);
    });
  });
});
