/**
 * The practice server: what it starts with, what a reset keeps, and what it
 * refuses to touch. The walk goes through the real routes from off the island,
 * which is the one thing chivargo.com must never allow.
 */
import { strict as assert } from 'node:assert';
import { DatabaseSync } from 'node:sqlite';
import { describe, test } from 'node:test';

delete process.env.CHIVAGO_OPEN_IDENTITY;
process.env.CHIVAGO_FENCE_OFF = '1';
process.env.CHIVAGO_DB = ':memory:';
process.env.CHIVAGO_REGISTRATIONS_PER_HOUR = '0';
const { app, db } = await import('./server-node.ts');
const { useDatabase } = await import('./server.ts');
const { openDurableDatabase } = await import('./db.ts');
const { standInStorage } = await import('./do-storage-stand-in.ts');
const { login, resolveSession, SESSION_COOKIE } = await import('./host-auth.ts');
const { __csrfFor } = await import('./console/routes.ts');
const { DRIFT_KEY } = await import('./drift-publish.ts');
const { createHostQuest, publishHostQuest, submitHostQuest } = await import('./host-quest-service.ts');
const {
  BUCKET_MARK, PRACTICE_QUEST, claimBucket, emptyBucket, isLiveHost, practiceRefusal, resetAnswer, restoreSignIns, seedPractice, signIns,
} = await import('./practice.ts');

const PASSWORD = 'practice-password-1';
const ENV = {
  CHIVAGO_FENCE_OFF: '1',
  CHIVAGO_PUBLIC_URL: 'https://chivago-practice.example.workers.dev',
  CHIVAGO_PRACTICE_PASSWORD: PASSWORD,
  CHIVAGO_PRACTICE_KEY: 'k'.repeat(24),
};

type Key = Record<string, string>;
const call = async (key: Key, path: string, method = 'GET', body?: unknown) => {
  const res = await app.request(path, {
    method, headers: { ...key, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() as any };
};
const signIn = async (identifier: string): Promise<Key> => {
  const res = await call({}, '/auth/login', 'POST', { identifier, password: PASSWORD });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return { 'x-chivago-device-key': res.body.data.deviceKey };
};

describe('a server that may not be used for practice', () => {
  const refused = (change: Record<string, string | undefined>, host = 'localhost') => practiceRefusal({ ...ENV, ...change }, host);

  test('a complete setup is accepted', () => assert.equal(practiceRefusal(ENV, 'localhost'), null));

  test('the live site is refused, by the address asked and by the address it calls itself', () => {
    assert.match(refused({}, 'chivargo.com')!, /chivargo\.com/);
    assert.match(refused({}, 'WWW.chivargo.com')!, /chivargo\.com/);
    assert.match(refused({ CHIVAGO_PUBLIC_URL: 'https://chivargo.com' })!, /CHIVAGO_PUBLIC_URL/);
    assert.match(refused({ CHIVAGO_PUBLIC_URL: undefined })!, /CHIVAGO_PUBLIC_URL/);
    assert.match(refused({ CHIVAGO_PUBLIC_URL: 'not an address' })!, /CHIVAGO_PUBLIC_URL/);
    assert.equal(isLiveHost('notchivargo.com'), false);
  });

  test('a server that still checks positions is refused', () => {
    assert.match(refused({ CHIVAGO_FENCE_OFF: '0' })!, /CHIVAGO_FENCE_OFF/);
  });

  test('a missing or short secret is named, and its value never is', () => {
    for (const name of ['CHIVAGO_PRACTICE_PASSWORD', 'CHIVAGO_PRACTICE_KEY']) {
      assert.match(refused({ [name]: undefined })!, new RegExp(name));
      const short = refused({ [name]: 'tooshort' })!;
      assert.match(short, new RegExp(name));
      assert.doesNotMatch(short, /tooshort/);
    }
  });
});

describe('the demo, walked twice', () => {
  const made = seedPractice(db, PASSWORD);

  /** Join, arrive, proof, approval, coupon, counter. From nowhere near the island, with no waiting. */
  const walk = async (visitor: Key, shop: Key, reviewer: string, shopId: string) => {
    const quest = `/quests/${PRACTICE_QUEST}`;
    const before = (await call(visitor, quest)).body.data;
    assert.equal(before.quest.coupon.shopId, shopId, 'the quest promises the practice coupon');
    assert.equal(before.voucher, null, 'and this visitor has not had one');

    assert.equal((await call(visitor, `${quest}/join`, 'POST', {})).status, 200);
    assert.equal((await call(visitor, `${quest}/arrive`, 'POST', {})).status, 200);
    const sent = await call(visitor, `${quest}/proof`, 'POST', {
      photos: [{ uri: 'file:///proof.jpg', takenAt: new Date().toISOString() }], weightKg: 1,
    });
    assert.equal(sent.status, 200, JSON.stringify(sent.body));

    const proof = current().prepare('SELECT id FROM proofs WHERE reviewed_at IS NULL').get() as { id: string };
    const decided = await app.request('/console/decide', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: `${SESSION_COOKIE}=${reviewer}` },
      body: new URLSearchParams({ csrf: __csrfFor(resolveSession(current(), reviewer)!), proofId: proof.id, decision: 'approve' }),
    });
    assert.equal(decided.status, 303, 'the reviewer approves it in the console');

    const { voucher } = (await call(visitor, quest)).body.data;
    assert.equal(voucher.status, 'active');
    const used = await call(shop, `/shops/${shopId}/vouchers/${voucher.code}/redeem`, 'POST', {});
    assert.equal(used.body.data.alreadyRedeemed, false, JSON.stringify(used.body));
    return voucher.code as string;
  };
  let current = () => db;

  test('off the island, twice, and nobody signs in again after the reset', async () => {
    const visitor = await signIn('visitor');
    const shop = await signIn('shop');
    const session = login(db, PASSWORD, 'Nok');
    assert.ok(session, 'the practice password opens the reviewer console');
    const host = (db.prepare('SELECT host_id FROM quests WHERE id = ?').get(PRACTICE_QUEST) as { host_id: string }).host_id;
    assert.equal(session.hostId, host, 'as the host that verifies the practice quest');
    const admin = login(db, PASSWORD, 'Nok', 'practice');
    assert.equal(admin?.role, 'admin');
    const stranger = await call({}, '/devices', 'POST', {});
    const strangerKey = { 'x-chivago-device-key': stranger.body.data.deviceKey as string };

    const first = await walk(visitor, shop, session.token, made.shopId);
    const kept = signIns(db, PASSWORD);
    assert.deepEqual(signIns(db, 'a-new-password-2'), { phones: [], consoles: [] }, 'a changed password signs everybody out');

    // What the Durable Object does with deleteAll(): an empty database, filled again.
    const fresh = openDurableDatabase(standInStorage(new DatabaseSync(':memory:')));
    useDatabase(fresh);
    current = () => fresh;
    const again = seedPractice(fresh, PASSWORD);
    assert.deepEqual(restoreSignIns(fresh, kept), { phones: 2, consoles: 2 });

    assert.equal(resolveSession(fresh, session.token)?.reviewer, 'Nok');
    assert.equal(resolveSession(fresh, admin!.token)?.role, 'admin');
    assert.equal((await call(strangerKey, '/quests')).status, 401, 'a phone nobody practises with is forgotten');
    assert.deepEqual((await call(visitor, '/vouchers')).body.data, [], 'the visitor starts with nothing');

    assert.notEqual(await walk(visitor, shop, session.token, again.shopId), first);
  });

  test('the island’s own team can rehearse putting up a dated activity, and the administrator approving it', () => {
    const at = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();
    const writer = login(current(), PASSWORD, 'Nok')!.hostId;
    const draft = createHostQuest(current(), writer, 'Nok', {
      area: 'koh-sichang', nameEn: 'Beach clean', nameTh: 'เก็บขยะ', whereEn: 'Tham Phang', whereTh: 'ถ้ำพัง', aboutEn: '', aboutTh: '',
      minutes: 60, rewardPoints: 10, rewardCurrency: 'trip', lat: 13.1449, lng: 100.8066, radiusM: 120, seats: 5, startsAt: at(24), endsAt: at(27),
    });
    submitHostQuest(current(), writer, draft.id);
    const admin = login(current(), PASSWORD, 'Nok', 'practice')!.hostId;
    assert.equal(publishHostQuest(current(), { hostId: admin, name: 'Nok' }, draft.id).status, 'published');
  });

  test('everything made up says so where a person reads it', async () => {
    const shop = (await call(await signIn('visitor'), `/shops/${(await latestShop())}`)).body.data;
    assert.match(shop.name, /สมมติ/);
    assert.match(shop.description, /ไม่ใช่ร้านจริง/);
    assert.equal(shop.phone, '');
    async function latestShop() {
      return (current().prepare('SELECT id FROM local_shops').get() as { id: string }).id;
    }
  });
});

describe('the request that wipes', () => {
  const ask = async (init: RequestInit, reset = async (): Promise<object> => ({ photos: 1 })) => {
    let resets = 0;
    const res = await resetAnswer(new Request('https://x.example/practice/reset', init), ENV.CHIVAGO_PRACTICE_KEY, () => { resets += 1; return reset(); });
    return { status: res.status, body: await res.json() as any, resets };
  };
  const right = { method: 'POST', headers: { 'x-practice-key': ENV.CHIVAGO_PRACTICE_KEY } };

  test('the right key resets once and says what it did', async () => {
    assert.deepEqual(await ask(right), { status: 200, body: { ok: true, data: { photos: 1 } }, resets: 1 });
  });

  test('a wrong key, no key, or a GET that carries the right one resets nothing', async () => {
    for (const [init, status] of [
      [{ method: 'POST', headers: { 'x-practice-key': 'k'.repeat(23) } }, 403],
      [{ method: 'POST' }, 403],
      [{ ...right, method: 'GET' }, 405],
    ] as const) {
      const answer = await ask(init);
      assert.deepEqual([answer.status, answer.resets], [status, 0]);
    }
  });

  test('a reset that fails gives its reason in a form the command can read', async () => {
    const answer = await ask(right, async () => { throw new Error('This bucket is not marked for practice'); });
    assert.equal(answer.status, 500);
    assert.deepEqual(answer.body, { ok: false, code: 'RESET_FAILED', error: 'This bucket is not marked for practice' });
  });
});

describe('the photograph store', () => {
  /** As much of an R2 bucket as this needs, two names to a page. */
  const bucketWith = (...names: string[]) => {
    const held = new Set(names);
    return {
      held,
      head: async (key: string) => (held.has(key) ? { key } : null),
      put: async (key: string) => { held.add(key); },
      delete: async (keys: string[]) => { for (const k of keys) held.delete(k); },
      list: async ({ cursor }: { cursor?: string }) => {
        const all = [...held].sort().filter((k) => cursor === undefined || k > cursor);
        const page = all.slice(0, 2);
        return all.length > 2
          ? { objects: page.map((key) => ({ key })), truncated: true as const, cursor: page[1]! }
          : { objects: page.map((key) => ({ key })), truncated: false as const };
      },
    };
  };

  test('an empty one is claimed, and a second claim changes nothing', async () => {
    const bucket = bucketWith(DRIFT_KEY);
    await claimBucket(bucket);
    await claimBucket(bucket);
    assert.deepEqual([...bucket.held].sort(), [DRIFT_KEY, BUCKET_MARK].sort());
  });

  test('one that already holds somebody\'s photographs is never claimed and never emptied', async () => {
    const live = bucketWith('photos/ab/1.jpg');
    await assert.rejects(claimBucket(live), /not empty/);
    await assert.rejects(emptyBucket(live), /practice/);
    assert.deepEqual([...live.held], ['photos/ab/1.jpg']);
  });

  test('one whose first page looks empty but goes on is not claimed', async () => {
    const live = { ...bucketWith(), list: async () => ({ objects: [{ key: DRIFT_KEY }], truncated: true as const, cursor: DRIFT_KEY }) };
    await assert.rejects(claimBucket(live), /not empty/);
    assert.equal(live.held.has(BUCKET_MARK), false);
  });

  test('emptying removes every page of photographs and keeps the mark and the drift run', async () => {
    const bucket = bucketWith(BUCKET_MARK, DRIFT_KEY, 'photos/1', 'photos/2', 'photos/3', 'photos/4', 'photos/5');
    assert.equal(await emptyBucket(bucket), 5);
    assert.deepEqual([...bucket.held].sort(), [DRIFT_KEY, BUCKET_MARK].sort());
  });
});
