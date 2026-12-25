/**
 * The boat-check page: who may open it, and what a decision actually does.
 *
 * WHAT THESE ARE REALLY GUARDING. A registered boat shows a PromptPay id that
 * strangers pay, and `registeredCrossings` hides it from travellers until
 * somebody has stood at the pier. That check is therefore the thing standing
 * between a traveller and a stranger's bank account, so the two that matter
 * most here are: an ordinary host cannot make it, and a boat the owner edited
 * after the page was drawn cannot be approved on the older version.
 */
import { strict as assert } from 'node:assert';
import { beforeEach, describe, test } from 'node:test';

import { openTestDb, type DB } from '../db-node.ts';
import { boatById, saveBoat } from '../boat-desk-service.ts';
import { hashApiKey, resolveSession, SESSION_COOKIE } from '../host-auth.ts';
import { consoleRoutes, __csrfFor } from './routes.ts';

let db: DB;
let app: ReturnType<typeof consoleRoutes>;
let boatId: string;

const KEY = {
  mod: 'chv_MODEA-MODEB-MODEC-MODED',
  host: 'chv_HOSTA-HOSTB-HOSTC-HOSTD',
  admin: 'chv_ADMIA-ADMIB-ADMIC-ADMID',
};

const NOW = new Date('2026-12-25T01:00:00.000Z');

const FORM = {
  name: 'เรือสีชังทัวร์', fromPierId: 'pier-ko-loy', toPierId: 'pier-tha-lang',
  timesOut: '10:00, 14:00', timesBack: '12:00', seats: 30, fareThb: 60,
  promptPay: '0812345678', contact: 'LINE @sichangboat',
};

beforeEach(() => {
  db = openTestDb();
  app = consoleRoutes(db);
  const add = (id: string, name: string, type: string, role: string, key: string) =>
    db.prepare('INSERT INTO hosts (id,name,type,role,campus,api_key_hash,created_at) VALUES (?,?,?,?,NULL,?,?)')
      .run(id, name, type, role, hashApiKey(key), NOW.toISOString());
  add('h-mod', 'Platform', 'platform', 'moderator', KEY.mod);
  /* A community host: an `operator` login is stopped earlier by the console's
     own marketplace rule and would not test the role guard itself. */
  add('h-host', 'A shop', 'community', 'host', KEY.host);
  add('h-admin', 'Admin', 'admin', 'admin', KEY.admin);

  /* An owner who registered a boat; nobody has checked it. */
  db.prepare('INSERT INTO users (id, display_name, created_at) VALUES (?,?,?)')
    .run('owner-1', 'เรือสีชังทัวร์', NOW.toISOString());
  db.prepare(`INSERT INTO user_accounts
    (id, email, phone, password_hash, account_type, business_name, business_type, created_at, updated_at)
    VALUES (?,NULL,?,?,'operator',?,'transport',?,?)`)
    .run('owner-1', '0800000001', 'hash', 'เรือสีชังทัวร์', NOW.toISOString(), NOW.toISOString());
  boatId = saveBoat(db, 'owner-1', FORM, NOW).id;
});

/*
  An admin signs in with a username as well as a key - `login` refuses an
  admin who sent none, so that knowing a key cannot by itself turn into
  administrator access (host-auth.ts). Everybody else sends the key alone.
*/
async function signIn(key: string, username?: string): Promise<string> {
  const res = await app.request('/login', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(username ? { key, username } : { key, reviewer: 'Prasert' }),
  });
  const token = /chivago_host=([^;]+)/.exec(res.headers.get('set-cookie') ?? '')?.[1];
  assert.ok(token, `login failed: ${res.status}`);
  return token;
}

const get = (token: string, path: string) =>
  app.request(path, { headers: { cookie: `${SESSION_COOKIE}=${token}; chivago_lang=en` } });

const post = (token: string, path: string, fields: Record<string, string> = {}) =>
  app.request(path, {
    method: 'POST',
    headers: { cookie: `${SESSION_COOKIE}=${token}; chivago_lang=en`, 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ csrf: __csrfFor(resolveSession(db, token)!), ...fields }),
  });

const statusOf = () => boatById(db, boatId)!.status;
const seenAt = () => boatById(db, boatId)!.updatedAt;

/* ---------------------------------------------------------------- the door */

describe('who may check a boat', () => {
  test('a moderator opens the page and sees the boat waiting', async () => {
    const token = await signIn(KEY.mod);
    const res = await get(token, '/boat-checks');

    assert.equal(res.status, 200);
    const body = await res.text();
    assert.match(body, /เรือสีชังทัวร์/);
    assert.match(body, /0812345678/, 'the PromptPay id is on the page, because it is the thing being checked');
  });

  /*
    Somebody walks the pier with this page. What the owner said about the boat
    has to be on it in words that can be held against the boat: names and not
    ids, which way each time goes, and what sort of boat to look for.
  */
  test('THE PAGE SAYS EVERYTHING THE OWNER SAID, IN WORDS', async () => {
    saveBoat(db, 'owner-1', { ...FORM, kind: 'speedboat', minutesEach: 15, wholeBoatThb: 1800 }, NOW);
    const body = await (await get(await signIn(KEY.mod), '/boat-checks')).text();

    assert.match(body, /Speedboat/);
    assert.match(body, /15 minutes/);
    assert.match(body, /฿1800/);
    assert.match(body, /Ko Loy[^<]*→[^<]*Tha Lang[^<]*10:00, 14:00/, 'the way out, with its times');
    assert.match(body, /Tha Lang[^<]*→[^<]*Ko Loy[^<]*12:00/, 'and the way back, with its own');
    assert.doesNotMatch(body, /pier-ko-loy|pier-tha-lang/);
    assert.match(body, /registered 25 Dec 2026/, 'a date a person reads, not a timestamp');
  });

  test('a boat that named no whole price says it is not for hire', async () => {
    const body = await (await get(await signIn(KEY.mod), '/boat-checks')).text();
    assert.match(body, /Scheduled ferry/);
    assert.match(body, /not hired out whole/);
  });

  test('an admin may too: admin is above moderator here, not beside it', async () => {
    const token = await signIn(KEY.admin, 'h-admin');
    assert.equal((await get(token, '/boat-checks')).status, 200);
  });

  /*
    The one that matters. Before this page the only door was `/internal/boats`
    behind a single shared secret, which knows nothing about who is asking.
  */
  test('AN ORDINARY HOST IS REFUSED WITH 403, NOT SHOWN THE BOAT', async () => {
    const token = await signIn(KEY.host);
    const res = await get(token, '/boat-checks');

    assert.equal(res.status, 403);
    assert.doesNotMatch(await res.text(), /0812345678/, 'and no PromptPay id leaks in the refusal');
  });

  test('AN ORDINARY HOST CANNOT APPROVE A BOAT EITHER', async () => {
    const token = await signIn(KEY.host);
    const res = await post(token, `/boat-checks/${boatId}/decide`, { decision: 'verify', updatedAt: seenAt() });

    assert.equal(res.status, 403);
    assert.equal(statusOf(), 'pending', 'and the boat did not move');
  });

  test('signed out, the page is not a way in', async () => {
    const res = await app.request('/boat-checks', { headers: { cookie: 'chivago_lang=en' } });
    assert.ok(res.status >= 300, `expected a refusal or a redirect to the login, got ${res.status}`);
    assert.notEqual(res.status, 200);
  });
});

/* ------------------------------------------------------------ the decision */

describe('the moderator decides', () => {
  test('approving it lets the boat reach travellers', async () => {
    const token = await signIn(KEY.mod);
    const res = await post(token, `/boat-checks/${boatId}/decide`, { decision: 'verify', updatedAt: seenAt() });

    assert.equal(res.status, 303);
    assert.equal(statusOf(), 'verified');
  });

  /*
    `decideBoat` has always taken the version the team read. A page that sent
    null would have passed its own tests and quietly defeated that check, so
    this is the test that the page uses it.
  */
  test('A BOAT THE OWNER CHANGED AFTER THE PAGE WAS DRAWN IS NOT APPROVED', async () => {
    const token = await signIn(KEY.mod);
    const stale = seenAt();
    /* The owner edits while the moderator is still looking at the old page. */
    saveBoat(db, 'owner-1', { ...FORM, name: 'เรือชื่ออื่น' }, new Date('2026-12-25T02:00:00.000Z'));

    const res = await post(token, `/boat-checks/${boatId}/decide`, { decision: 'verify', updatedAt: stale });

    assert.equal(res.status, 409);
    assert.equal(statusOf(), 'pending', 'the version nobody checked stays unchecked');
  });

  test('refusing without a reason is refused: the owner is who reads it', async () => {
    const token = await signIn(KEY.mod);
    const res = await post(token, `/boat-checks/${boatId}/decide`, { decision: 'refuse', because: '   ' });

    assert.equal(res.status, 400);
    assert.equal(statusOf(), 'pending');
  });

  test('refusing with a reason sends the words back to the owner', async () => {
    const token = await signIn(KEY.mod);
    const res = await post(token, `/boat-checks/${boatId}/decide`, {
      decision: 'refuse', because: 'ไม่พบเรือลำนี้ที่ท่าเกาะลอย',
    });

    assert.equal(res.status, 303);
    const boat = boatById(db, boatId)!;
    assert.equal(boat.status, 'refused');
    assert.equal(boat.refusedBecause, 'ไม่พบเรือลำนี้ที่ท่าเกาะลอย');
  });

  test('a decision that is neither verify nor refuse changes nothing', async () => {
    const token = await signIn(KEY.mod);
    const res = await post(token, `/boat-checks/${boatId}/decide`, { decision: 'maybe', updatedAt: seenAt() });

    assert.equal(res.status, 400);
    assert.equal(statusOf(), 'pending');
  });

  test('a stolen form without the CSRF token is refused', async () => {
    const token = await signIn(KEY.mod);
    const res = await app.request(`/boat-checks/${boatId}/decide`, {
      method: 'POST',
      headers: { cookie: `${SESSION_COOKIE}=${token}; chivago_lang=en`, 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ decision: 'verify', updatedAt: seenAt() }),
    });

    assert.equal(res.status, 403);
    assert.equal(statusOf(), 'pending');
  });

  test('a checked boat drops off the list, so nobody checks it twice', async () => {
    const token = await signIn(KEY.mod);
    await post(token, `/boat-checks/${boatId}/decide`, { decision: 'verify', updatedAt: seenAt() });

    assert.doesNotMatch(await (await get(token, '/boat-checks')).text(), /เรือสีชังทัวร์/);
  });
});
