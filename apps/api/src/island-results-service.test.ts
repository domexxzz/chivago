import { strict as assert } from 'node:assert';
import { beforeEach, describe, test } from 'node:test';

import { openTestDb } from './db-node.ts';
import type { DB } from './db.ts';
import { islandResults, islandShopMonths, type IslandResults } from './island-results-service.ts';
import { awardQuestReward, ensureWallet, reverseMovement } from './wallet-service.ts';

/*
  The page anybody can open about what was done on the island. A figure on it
  is read by somebody deciding whether to pay, so what is NOT counted matters
  as much as what is.
*/

let db: DB;
const NOW = new Date('2027-01-16T05:00:00.000Z');
const JAN_9 = '2027-01-09T03:00:00.000Z';
const ISLAND = { lat: 13.16, lng: 100.81 };
const SI_RACHA = { lat: 13.12, lng: 100.92 };

const person = (id: string): string => {
  db.prepare('INSERT INTO users (id, display_name, locale, created_at) VALUES (?,?,?,?)').run(id, id, 'th', JAN_9);
  ensureWallet(db, id);
  return id;
};

const quest = (code: string, at = ISLAND): string => {
  const id = `q-${code.toLowerCase()}`;
  db.prepare(
    `INSERT INTO quests (id, code, name_en, name_th, where_label, duration,
      reward_points, host_id, kind, lat, lng, geofence_radius_m)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).run(id, code, code, code, 'Somewhere', 'Any day', 0, 'team', 'today', at.lat, at.lng, 120);
  return id;
};

interface Job {
  user: string; quest: string; sent?: string; decided?: 'passed' | 'refused' | null;
  kg?: number | null; checked?: 0 | 1 | null; party?: string[] | null;
}
let jobs = 0;
/** One submitted proof, and the progress row it belongs to, as the review flow leaves them. */
const job = ({ user, quest: q, sent = JAN_9, decided = 'passed', kg = null, checked = 1, party = null }: Job): void => {
  jobs += 1;
  db.prepare(
    `INSERT INTO quest_progress (user_id, quest_id, stage, joined_at, arrived_at, proof_submitted_at, verified_at, fence_enforced)
     VALUES (?,?,?,?,?,?,?,?)
     ON CONFLICT(user_id, quest_id) DO UPDATE SET stage = excluded.stage, verified_at = excluded.verified_at`,
  ).run(user, q, decided === 'passed' ? 'complete' : 'arrived', sent, sent, sent, decided === 'passed' ? sent : null, checked);
  db.prepare(
    `INSERT INTO proofs (id, user_id, quest_id, photos, weight_kg, submitted_at, reviewed_at, approved, party_present)
     VALUES (?,?,?,'[]',?,?,?,?,?)`,
  ).run(`p-${jobs}`, user, q, kg, sent, decided ? sent : null,
    decided === null ? null : Number(decided === 'passed'), party ? JSON.stringify(party) : null);
  for (const rider of decided === 'passed' ? party ?? [] : []) {
    db.prepare(
      `INSERT INTO quest_progress (user_id, quest_id, stage, joined_at, verified_at, fence_enforced)
       SELECT id, ?, 'complete', ?, ?, ? FROM users WHERE id = ?`,
    ).run(q, sent, sent, checked, rider);
  }
};
/** The award a passed job paid, taken back by somebody at the console. */
const takeBack = (user: string, q: string): void => {
  awardQuestReward(db, { userId: user, questId: q, questName: 'quest', host: 'Team', points: 10, currency: 'trip' });
  reverseMovement(db, { userId: user, originalSourceRef: `quest:${q}:user:${user}`, reason: 'test reversal' });
};

const openShop = (): void => {
  person('u_owner');
  db.prepare(
    `INSERT INTO local_shops (id, owner_id, name, category, area_key, lat, lng, created_at, updated_at)
     VALUES ('shop','u_owner','Tea shop','food','koh-sichang',13.16,100.81,?,?)`,
  ).run(JAN_9, JAN_9);
  db.prepare(
    `INSERT INTO offers (id, category, name, merchant, merchant_short, cost_points, shop_id)
     VALUES ('tea','food','Tea','Tea shop','Tea',50,'shop')`,
  ).run();
};
const coupon = (id: string, user: string, q: string, over: { given?: string; used?: string; kind?: string } = {}): void => {
  db.prepare(
    `INSERT INTO vouchers (id, offer_id, user_id, merchant, code, cost_points, issued_at, expires_at, redeemed_at, status, source_kind, source_ref)
     VALUES (?,?,?,?,?,0,?,?,?,?,?,?)`,
  ).run(id, 'tea', user, 'Tea shop', `C-${id}`, over.given ?? JAN_9, '2027-03-01T00:00:00.000Z', over.used ?? null,
    over.used ? 'redeemed' : 'active', over.kind ?? 'quest', `quest:${q}`);
};

const results = (over: { countUnchecked?: boolean; now?: Date } = {}): IslandResults =>
  islandResults(db, { now: NOW, ...over });
const month = (r: IslandResults, key: string) => r.months.find((m) => m.month === key);

beforeEach(() => {
  db = openTestDb();
  db.prepare('INSERT INTO hosts (id, name, type) VALUES (?,?,?)').run('team', 'Team', 'community');
});

describe('what was done on the island', () => {
  test('nothing sent is this month with noughts, not an error', () => {
    const r = results();
    assert.equal(r.total.passed, 0);
    assert.equal(r.total.people, 0);
    assert.equal(r.total.weightKg, null, 'nobody has weighed anything, which is not a nought');
    assert.deepEqual(r.months.map((m) => m.month), ['2027-01']);
  });

  test('a passed job is counted as the thing it was', () => {
    const [ana, ben] = [person('u_ana'), person('u_ben')];
    const [cup, walk, beach, food] = [quest('SG-12'), quest('SG-13'), quest('SG-06'), quest('SG-02')];
    job({ user: ana, quest: cup });
    job({ user: ben, quest: cup });
    job({ user: ana, quest: walk });
    job({ user: ana, quest: beach, kg: 3.2 });
    job({ user: ben, quest: beach });
    job({ user: ben, quest: food });
    const { total } = results();
    assert.deepEqual(total.deeds, { cup: 2, walk: 1, cleanup: 2, other: 1 });
    assert.equal(total.passed, 6);
    assert.equal(total.people, 2, 'two people, however many jobs each');
    assert.equal(total.weightKg, 3.2);
    assert.equal(total.weighed, 1, 'one clean-up of the two was weighed');
  });

  test('a clean-up an island host wrote is a clean-up once something is weighed', () => {
    job({ user: person('u_ana'), quest: quest('HOST-7'), kg: 1.5 });
    assert.deepEqual(results().total.deeds, { cup: 0, walk: 0, cleanup: 1, other: 0 });
  });

  test('sent is always passed, refused and waiting together', () => {
    const ana = person('u_ana');
    job({ user: ana, quest: quest('SG-12') });
    job({ user: ana, quest: quest('SG-13'), decided: 'refused' });
    job({ user: ana, quest: quest('SG-02'), decided: null });
    const { total } = results();
    assert.deepEqual([total.sent, total.passed, total.refused, total.waiting], [3, 1, 1, 1]);
    assert.deepEqual(total.deeds, { cup: 1, walk: 0, cleanup: 0, other: 0 });
  });

  test('a job sent again after a refusal is two jobs, and only the second passed', () => {
    const [ana, cup] = [person('u_ana'), quest('SG-12')];
    job({ user: ana, quest: cup, decided: 'refused' });
    job({ user: ana, quest: cup, sent: '2027-01-09T04:00:00.000Z' });
    const { total } = results();
    assert.deepEqual([total.sent, total.passed, total.refused], [2, 1, 1]);
  });

  test('a job whose award was taken back did not pass', () => {
    const [ana, cup] = [person('u_ana'), quest('SG-12')];
    job({ user: ana, quest: cup });
    takeBack(ana, cup);
    const { total } = results();
    assert.deepEqual([total.passed, total.refused, total.people], [0, 1, 0]);
  });

  test('everybody on a shared proof was there', () => {
    const [ana, ben, cat] = [person('u_ana'), person('u_ben'), person('u_cat')];
    job({ user: ana, quest: quest('SG-06'), party: [ben, cat] });
    const { total } = results();
    assert.equal(total.passed, 1);
    assert.equal(total.people, 3);
  });

  test('somebody on a shared proof whose own award was taken back, or who left, is not counted', () => {
    const [ana, ben, cat] = [person('u_ana'), person('u_ben'), person('u_cat')];
    const beach = quest('SG-06');
    job({ user: ana, quest: beach, party: [ben, cat] });
    takeBack(ben, beach);
    db.prepare('DELETE FROM users WHERE id = ?').run(cat);
    assert.equal(results().total.people, 1);
  });
});

describe('what is left out', () => {
  test('the mainland is not the island', () => {
    job({ user: person('u_ana'), quest: quest('SR-01', SI_RACHA) });
    assert.equal(results().total.sent, 0);
  });

  test('accounts a script made are not people', () => {
    job({ user: person('demo-user'), quest: quest('SG-12') });
    job({ user: person('u_ana'), quest: quest('SG-06'), party: ['showcase-demo'] });
    assert.equal(results().total.sent, 1);
    assert.equal(results().total.people, 1);
  });

  test('a job sent while nobody was checking where people stood is set apart, and said', () => {
    const [ana, ben] = [person('u_ana'), person('u_ben')];
    const cup = quest('SG-12');
    job({ user: ana, quest: cup, checked: 0 });
    job({ user: ben, quest: cup, checked: null });
    job({ user: ben, quest: quest('SG-13') });
    const r = results();
    assert.equal(r.total.sent, 1);
    assert.equal(r.total.deeds.cup, 0);
    assert.equal(r.unchecked, 2, 'unknown is not checked');
  });

  test('on a practice server, where nothing is checked, everything shows', () => {
    job({ user: person('u_ana'), quest: quest('SG-12'), checked: 0 });
    const r = results({ countUnchecked: true });
    assert.equal(r.total.deeds.cup, 1);
    assert.equal(r.unchecked, 0);
  });
});

describe('month by month', () => {
  test('a month is the island\'s month, and the quiet ones in between are shown', () => {
    const [ana, ben] = [person('u_ana'), person('u_ben')];
    const cup = quest('SG-12');
    job({ user: ana, quest: cup, sent: '2026-11-30T16:59:00.000Z' });
    job({ user: ben, quest: cup, sent: '2026-12-31T17:30:00.000Z' });
    const r = results();
    assert.deepEqual(r.months.map((m) => m.month), ['2027-01', '2026-12', '2026-11'], 'newest first');
    assert.equal(month(r, '2026-11')?.passed, 1);
    assert.equal(month(r, '2026-12')?.sent, 0);
    assert.equal(month(r, '2027-01')?.passed, 1, 'half past midnight on New Year\'s Day');
  });

  test('the months add up to the total', () => {
    const [ana, ben] = [person('u_ana'), person('u_ben')];
    const [cup, beach] = [quest('SG-12'), quest('SG-06')];
    job({ user: ana, quest: cup, sent: '2026-12-19T03:00:00.000Z' });
    job({ user: ana, quest: beach, kg: 1.1 });
    job({ user: ben, quest: beach, kg: 2.2, decided: 'refused' });
    openShop();
    coupon('a', ana, cup, { given: '2026-12-19T04:00:00.000Z', used: JAN_9 });
    coupon('b', ana, beach);
    const r = results();
    assert.deepEqual([r.total.couponsGiven, r.total.couponsUsed], [2, 1]);
    for (const key of ['sent', 'passed', 'refused', 'waiting', 'couponsGiven', 'couponsUsed'] as const) {
      assert.equal(r.months.reduce((n, m) => n + m[key], 0), r.total[key], key);
    }
    assert.equal(r.total.weightKg, 1.1, 'a refused job has no weight');
  });
});

describe('coupons the jobs earned', () => {
  beforeEach(() => openShop());

  test('given and used are counted in the month each happened', () => {
    const [ana, ben] = [person('u_ana'), person('u_ben')];
    const cup = quest('SG-12');
    job({ user: ana, quest: cup });
    job({ user: ben, quest: cup });
    coupon('a', ana, cup, { used: '2027-02-02T03:00:00.000Z' });
    coupon('b', ben, cup);
    const r = results({ now: new Date('2027-02-10T03:00:00.000Z') });
    assert.deepEqual([r.total.couponsGiven, r.total.couponsUsed], [2, 1]);
    assert.deepEqual([month(r, '2027-01')?.couponsGiven, month(r, '2027-01')?.couponsUsed], [2, 0]);
    assert.deepEqual([month(r, '2027-02')?.couponsGiven, month(r, '2027-02')?.couponsUsed], [0, 1]);
  });

  test('the team can read them shop by shop', () => {
    const [ana, ben] = [person('u_ana'), person('u_ben')];
    const cup = quest('SG-12');
    for (const user of [ana, ben, 'u_owner']) job({ user, quest: cup });
    coupon('a', ana, cup, { used: '2027-02-02T03:00:00.000Z' });
    coupon('b', ben, cup);
    coupon('c', 'u_owner', cup, { used: JAN_9 });
    db.prepare("UPDATE local_shops SET name = 'Tea by the pier' WHERE id = 'shop'").run();
    assert.deepEqual(islandShopMonths(db), [
      { month: '2027-02', shopName: 'Tea by the pier', given: 0, used: 1 },
      { month: '2027-01', shopName: 'Tea by the pier', given: 2, used: 0 },
    ], 'by the name the shop has now, newest month first');
  });

  test('the shop\'s own, the ones bought with points, and the mainland\'s are not counted', () => {
    const ana = person('u_ana');
    const [cup, mainland] = [quest('SG-12'), quest('SR-01', SI_RACHA)];
    for (const [user, q] of [['u_owner', cup], [ana, cup], [ana, mainland]] as const) job({ user, quest: q });
    coupon('a', 'u_owner', cup, { used: JAN_9 });
    coupon('b', ana, cup, { used: JAN_9, kind: 'marketplace' });
    coupon('c', ana, mainland, { used: JAN_9 });
    assert.deepEqual([results().total.couponsGiven, results().total.couponsUsed], [0, 0]);
  });

  test('somebody on a shared proof has a coupon when the shared job counts, whatever their own row says', () => {
    const [ana, ben] = [person('u_ana'), person('u_ben')];
    const [beach, pier, cove] = [quest('SG-06'), quest('SG-07'), quest('SG-08')];
    const own = db.prepare('UPDATE quest_progress SET fence_enforced = ? WHERE user_id = ? AND quest_id = ?');
    job({ user: ana, quest: beach, party: [ben] });
    own.run(null, ben, beach);
    job({ user: ana, quest: pier, party: [ben], checked: 0 });
    own.run(1, ben, pier);
    job({ user: ana, quest: cove, party: [ben] });
    takeBack(ana, cove);
    for (const q of [beach, pier, cove]) coupon(`ben-${q}`, ben, q, { used: JAN_9 });
    assert.deepEqual([results().total.passed, results().total.couponsUsed], [1, 1]);
    assert.deepEqual(islandShopMonths(db).map((m) => m.used), [1]);
  });

  test('a coupon goes where its job goes: no check on the location, or an award taken back, and it is not counted', () => {
    const [ana, ben, cat] = [person('u_ana'), person('u_ben'), person('u_cat')];
    const cup = quest('SG-12');
    job({ user: ana, quest: cup });
    job({ user: ben, quest: cup, checked: 0 });
    job({ user: cat, quest: cup });
    takeBack(cat, cup);
    for (const user of [ana, ben, cat]) coupon(user, user, cup, { used: JAN_9 });
    assert.deepEqual([results().total.couponsGiven, results().total.couponsUsed], [1, 1]);
    assert.deepEqual(islandShopMonths(db).map((m) => m.used), [1], 'the team\'s file agrees with the page');
    assert.equal(results({ countUnchecked: true }).total.couponsUsed, 2);
    assert.deepEqual(islandShopMonths(db, { countUnchecked: true }).map((m) => m.used), [2]);
  });
});
