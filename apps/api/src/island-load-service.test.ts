import { strict as assert } from 'node:assert';
import { beforeEach, describe, test } from 'node:test';

import { openTestDb } from './db-node.ts';
import { getCommunityImpact } from './repo.ts';
import {
  LOAD_WINDOW_DAYS,
  visitorDaysFor,
  visitorsByPlaceFor,
  wasteByQuestFor,
} from './island-load-service.ts';
import { awardQuestReward, ensureWallet, reverseMovement } from './wallet-service.ts';
import type { DB } from './db.ts';

/*
  The island's load, for the two utilities sized by it: the water plant and
  the rubbish rounds. Every figure here is the ledger or an approval read a
  second way, so the tests are mostly about what it REFUSES to say - a gap is
  not a zero, the demo is not an islander, and a kilogram total has to carry
  the count of work nobody weighed.
*/

let db: DB;
const NOW = new Date('2026-09-10T05:00:00.000Z');
const at = '2026-09-07T03:00:00.000Z';

function user(id: string): void {
  db.prepare('INSERT INTO users (id, display_name, locale, created_at) VALUES (?,?,?,?)')
    .run(id, id, 'th', at);
  ensureWallet(db, id);
}

function checkin(userId: string, placeId: string, when: string): void {
  db.prepare(
    `INSERT INTO ledger (id, user_id, label, occurred_at, host, amount, kind, currency, exp, source_ref)
     VALUES (?, ?, 'Check-in', ?, 'island', 20, 'checkin', 'trip', 0, ?)`,
  ).run(
    `l-${userId}-${placeId}-${when}`,
    userId,
    when,
    `checkin:${placeId}:user:${userId}:${when.slice(0, 10)}`,
  );
}

function quest(id: string, code: string, lat = 13.1454, lng = 100.806835): void {
  db.prepare(
    `INSERT INTO quests (id, code, name_en, name_th, where_label, duration,
      reward_points, host_id, kind, lat, lng, geofence_radius_m)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).run(id, code, `Quest ${code}`, `เควส ${code}`, 'Koh Sichang', '2 hr', 100,
    'h-sichang', 'weekend', lat, lng, 120);
}

/** A host-approved completion with its proof and its reward, as review leaves it. */
function verified(userId: string, questId: string, kg: number | null, when = at): void {
  db.prepare(
    `INSERT INTO quest_progress (user_id, quest_id, stage, joined_at, arrived_at, proof_submitted_at, verified_at)
     VALUES (?,?,'complete',?,?,?,?)`,
  ).run(userId, questId, when, when, when, when);
  db.prepare(
    `INSERT INTO proofs (id, user_id, quest_id, photos, weight_kg, submitted_at, reviewed_at, approved, reviewed_by)
     VALUES (?,?,?,?,?,?,?,1,?)`,
  ).run(`p-${userId}-${questId}`, userId, questId, '[]', kg, when, when, 'h-sichang');
  awardQuestReward(db, {
    userId, questId, questName: questId, host: 'Sichang team', points: 100, currency: 'green',
  });
}

beforeEach(() => {
  db = openTestDb();
  db.prepare('INSERT INTO hosts (id, name, type) VALUES (?,?,?)')
    .run('h-sichang', 'Sichang team', 'community');
  user('u_ana'); user('u_ben'); user('u_cho');
  user('demo-user');
});

describe('travellers per island day', () => {
  test('counts distinct people and their check-ins, oldest day first', () => {
    checkin('u_ana', 'sc-palace', '2026-09-08T04:00:00.000Z');
    checkin('u_ana', 'sc-atsadang-bridge', '2026-09-08T06:00:00.000Z');
    checkin('u_ben', 'sc-palace', '2026-09-08T07:00:00.000Z');
    checkin('u_cho', 'sc-palace', '2026-09-09T04:00:00.000Z');

    const load = visitorDaysFor(db, NOW);
    assert.deepEqual(load.days, [
      { day: '2026-09-08', travellers: 2, checkins: 3 },
      { day: '2026-09-09', travellers: 1, checkins: 1 },
    ]);
  });

  /*
    The island's clock, not the device's. 18:00 UTC is already one o'clock
    the next morning on Koh Sichang, and a round planned off the wrong day
    sends a truck out for yesterday's crowd.
  */
  test('the day boundary is the island’s', () => {
    checkin('u_ana', 'sc-palace', '2026-09-04T16:59:00.000Z');
    checkin('u_ben', 'sc-palace', '2026-09-04T18:00:00.000Z');

    const days = visitorDaysFor(db, NOW).days;
    assert.deepEqual(days.map((d) => d.day), ['2026-09-04', '2026-09-05']);
  });

  test('a day nobody checked in is absent, not a zero', () => {
    checkin('u_ana', 'sc-palace', '2026-09-06T04:00:00.000Z');
    checkin('u_ben', 'sc-palace', '2026-09-08T04:00:00.000Z');

    const days = visitorDaysFor(db, NOW).days;
    assert.deepEqual(days.map((d) => d.day), ['2026-09-06', '2026-09-08']);
    assert.ok(
      !days.some((d) => d.day === '2026-09-07'),
      'a printed zero would claim the island was empty, which no record says',
    );
  });

  test('the demo accounts are not islanders', () => {
    checkin('demo-user', 'sc-palace', '2026-09-08T04:00:00.000Z');
    assert.deepEqual(visitorDaysFor(db, NOW).days, [], 'seeded demo work is not a visit');
  });

  test('`since` is the earliest check-in on record, even outside the window', () => {
    const old = '2026-05-01T04:00:00.000Z';
    checkin('u_ana', 'sc-palace', old);
    checkin('u_ben', 'sc-palace', '2026-09-08T04:00:00.000Z');

    const load = visitorDaysFor(db, NOW, LOAD_WINDOW_DAYS);
    assert.equal(load.since, old, 'how far back the record goes is its own fact');
    assert.deepEqual(load.days.map((d) => d.day), ['2026-09-08'], 'the window still holds');
  });

  test('with nothing recorded it says so, rather than inventing a day', () => {
    assert.deepEqual(visitorDaysFor(db, NOW), { since: null, days: [] });
  });
});

describe('where the people were', () => {
  test('busiest place first, counting each person once', () => {
    checkin('u_ana', 'sc-palace', '2026-09-08T04:00:00.000Z');
    checkin('u_ben', 'sc-palace', '2026-09-08T05:00:00.000Z');
    checkin('u_ana', 'sc-palace', '2026-09-09T05:00:00.000Z');
    checkin('u_cho', 'sc-atsadang-bridge', '2026-09-08T06:00:00.000Z');

    const pressure = visitorsByPlaceFor(db, NOW);
    assert.deepEqual(pressure.places, [
      { placeId: 'sc-palace', travellers: 2, checkins: 3 },
      { placeId: 'sc-atsadang-bridge', travellers: 1, checkins: 1 },
    ]);
  });

  test('the window is reported in island days', () => {
    const pressure = visitorsByPlaceFor(db, NOW, 2);
    assert.equal(pressure.toDay, '2026-09-10');
    assert.equal(pressure.fromDay, '2026-09-08');
  });

  test('the demo is excluded here too', () => {
    checkin('demo-user', 'sc-palace', '2026-09-08T04:00:00.000Z');
    assert.deepEqual(visitorsByPlaceFor(db, NOW).places, []);
  });
});

describe('what came back out', () => {
  beforeEach(() => {
    quest('q-sg-trash-hero', 'SG-03');
    quest('q-do-pier', 'DO-01', 13.16, 100.81);
  });

  test('kilograms by site, heaviest first, each person counted once', () => {
    verified('u_ana', 'q-sg-trash-hero', 4.5);
    verified('u_ben', 'q-sg-trash-hero', 3.5);
    verified('u_cho', 'q-do-pier', 1.2);

    const out = wasteByQuestFor(db, 2026);
    assert.equal(out.totalKg, 9.2);
    assert.equal(out.sites.length, 2);
    assert.equal(out.sites[0]!.code, 'SG-03');
    assert.equal(out.sites[0]!.weightKg, 8);
    assert.equal(out.sites[0]!.participants, 2);
    assert.equal(out.sites[0]!.approved, 2);
    assert.equal(out.sites[0]!.weighed, 2);
    assert.equal(out.sites[1]!.code, 'DO-01');
    assert.equal(out.sites[1]!.lat, 13.16);
  });

  /*
    THE DENOMINATOR IS PART OF THE FIGURE. A host can approve a clean-up
    without anybody putting a bag on a scale, and `proofs.weight_kg` is
    nullable precisely because that happens. A kilogram total printed without
    the count of unweighed work invites a reader to divide by the wrong
    number.
  */
  test('work nobody weighed is counted and reported, not quietly dropped', () => {
    verified('u_ana', 'q-sg-trash-hero', 4);
    verified('u_ben', 'q-sg-trash-hero', null);
    verified('u_cho', 'q-sg-trash-hero', null);

    const out = wasteByQuestFor(db, 2026);
    assert.equal(out.totalKg, 4, 'only what was weighed');
    assert.equal(out.unweighed, 2, 'and how much work that total does not cover');
    assert.equal(out.sites[0]!.approved, 3);
    assert.equal(out.sites[0]!.weighed, 1);
    assert.equal(out.sites[0]!.participants, 3);
  });

  test('an award that was taken back is not work the island counts', () => {
    verified('u_ana', 'q-sg-trash-hero', 6);
    verified('u_ben', 'q-sg-trash-hero', 2);
    reverseMovement(db, {
      userId: 'u_ana',
      originalSourceRef: 'quest:q-sg-trash-hero:user:u_ana',
      reason: 'the proof was not what it claimed',
    });

    const out = wasteByQuestFor(db, 2026);
    assert.equal(out.totalKg, 2);
    assert.equal(out.sites[0]!.approved, 1);
    assert.equal(out.sites[0]!.participants, 1);
  });

  test('the demo is excluded, so a seeded approval is not a kilogram', () => {
    verified('demo-user', 'q-sg-trash-hero', 50);
    const out = wasteByQuestFor(db, 2026);
    assert.equal(out.totalKg, 0);
    assert.deepEqual(out.sites, []);
  });

  test('a year with nothing approved is zero and empty, not absent', () => {
    verified('u_ana', 'q-sg-trash-hero', 4);
    const out = wasteByQuestFor(db, 2025);
    assert.deepEqual(out, { year: 2025, totalKg: 0, unweighed: 0, sites: [] });
  });

  /*
    BOUND TO THE FIGURE THE APP ALREADY SHOWS. `communityActuals` counts the
    same approvals under the same two rules, and the only reason to read them
    twice is to locate the work. If these two ever disagree, one of them has
    a bug, and this is the test that says so rather than a comment.
  */
  test('the island total agrees with the community figure', () => {
    for (const [key, target] of [['wasteCollected', 3000]] as const) {
      db.prepare(
        `INSERT INTO community_metrics (key, label_en, label_th, actual, target, unit, year)
         VALUES (?,?,?,?,?,?,2026)`,
      ).run(key, 'Waste collected', 'ขยะที่เก็บได้', 2500, target, 'kg');
    }
    verified('u_ana', 'q-sg-trash-hero', 4.5);
    verified('u_ben', 'q-do-pier', 3.25);

    const community = getCommunityImpact(db, 2026).find((m) => m.key === 'wasteCollected');
    assert.ok(community, 'the community figure is listed');
    assert.equal(wasteByQuestFor(db, 2026).totalKg, community.actual);
  });
});
