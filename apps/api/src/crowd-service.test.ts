import { strict as assert } from 'node:assert';
import { test, describe, beforeEach } from 'node:test';

import { openTestDb, type DB } from './db-node.ts';
import { airHistoryFor, checkinsLastHour, lastCheckins, LAST_CHECKINS_SQL } from './crowd-service.ts';
import { REVERSAL_PREFIX } from './ledger-sql.ts';
import { gridKey } from './air.ts';

/**
 * The island counting itself: two figures read from records that already
 * existed, held to counting only what was recorded.
 */

let db: DB;
const NOW = new Date('2026-09-05T05:00:00.000Z');

function user(id: string): void {
  db.prepare('INSERT INTO users (id, display_name, created_at) VALUES (?,?,?)').run(id, id, NOW.toISOString());
}
function checkin(userId: string, placeId: string, at: Date): void {
  db.prepare(
    `INSERT INTO ledger (id, user_id, label, occurred_at, host, amount, kind, currency, exp, source_ref)
     VALUES (?, ?, 'Check-in', ?, 'island', 10, 'checkin', 'trip', 0, ?)`,
  ).run(`l-${userId}-${placeId}-${at.getTime()}`, userId, at.toISOString(), `checkin:${placeId}:user:${userId}:${at.toISOString().slice(0, 10)}`);
}

beforeEach(() => {
  db = openTestDb();
  user('a'); user('b'); user('c');
});

describe('who is there now', () => {
  test('counts distinct travellers inside the hour, per place, and zero where nobody is', () => {
    checkin('a', 'chaweng', new Date(NOW.getTime() - 10 * 60_000));
    checkin('b', 'chaweng', new Date(NOW.getTime() - 50 * 60_000));
    checkin('c', 'lamai', new Date(NOW.getTime() - 5 * 60_000));
    const counts = checkinsLastHour(db, ['chaweng', 'lamai', 'namuang'], NOW);
    assert.equal(counts.get('chaweng')!.checkinsLastHour, 2);
    assert.equal(counts.get('lamai')!.checkinsLastHour, 1);
    assert.equal(counts.get('namuang')!.checkinsLastHour, 0, 'a place nobody counted at is zero, and present');
    assert.equal(counts.get('chaweng')!.windowMinutes, 60);
  });

  test('an hour and a minute ago is not now', () => {
    checkin('a', 'chaweng', new Date(NOW.getTime() - 61 * 60_000));
    assert.equal(checkinsLastHour(db, ['chaweng'], NOW).get('chaweng')!.checkinsLastHour, 0);
  });

  test('a check-in from the future is not counted either', () => {
    // The demo reset once wrote check-ins two hours ahead of the clock.
    checkin('a', 'chaweng', new Date(NOW.getTime() + 60_000));
    assert.equal(checkinsLastHour(db, ['chaweng'], NOW).get('chaweng')!.checkinsLastHour, 0);
  });
});

describe('when somebody last checked in', () => {
  const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000);

  test('the latest check-in by anybody, per place, and no entry where there was none', () => {
    checkin('a', 'chaweng', daysAgo(20));
    checkin('b', 'chaweng', daysAgo(9));
    checkin('c', 'lamai', daysAgo(1));
    const last = lastCheckins(db, NOW);
    assert.equal(last.get('chaweng'), daysAgo(9).toISOString());
    assert.equal(last.get('lamai'), daysAgo(1).toISOString());
    assert.equal(last.has('namuang'), false);
  });

  test('one that was taken back is not a visit, and the one before it stands', () => {
    checkin('a', 'chaweng', daysAgo(9));
    checkin('b', 'chaweng', daysAgo(2));
    const taken = `checkin:chaweng:user:b:${daysAgo(2).toISOString().slice(0, 10)}`;
    db.prepare(
      `INSERT INTO ledger (id, user_id, label, occurred_at, host, amount, kind, currency, exp, source_ref)
       VALUES ('rev', 'b', 'Reversed', ?, 'island', -10, 'adjustment', 'trip', 0, ?)`,
    ).run(NOW.toISOString(), `${REVERSAL_PREFIX}${taken}`);
    assert.equal(lastCheckins(db, NOW).get('chaweng'), daysAgo(9).toISOString());
  });

  test('a row from the future is not one', () => {
    checkin('a', 'chaweng', new Date(NOW.getTime() + 60_000));
    assert.equal(lastCheckins(db, NOW).has('chaweng'), false);
  });

  test('it reads the check-ins by their kind and never sweeps the whole ledger', () => {
    const plan = db.prepare(`EXPLAIN QUERY PLAN ${LAST_CHECKINS_SQL}`).all(NOW.toISOString()) as { detail: string }[];
    assert.ok(plan.some((step) => /idx_ledger_kind_at/.test(step.detail)), JSON.stringify(plan));
    assert.ok(!plan.some((step) => /^SCAN l\b(?!.*INDEX)/.test(step.detail)), JSON.stringify(plan));
  });
});

describe('what the air has been', () => {
  const key = gridKey(9.53, 100.06);
  const sample = (at: string, aqi: number) =>
    db.prepare('INSERT OR IGNORE INTO air_history (grid_key, observed_at, aqi, pm25, fetched_at) VALUES (?, ?, ?, NULL, ?)')
      .run(key, at, aqi, at);

  test('nothing recorded is an empty history with no start, not thirty days of zeros', () => {
    const h = airHistoryFor(db, 9.53, 100.06, NOW);
    assert.equal(h.since, null);
    assert.deepEqual(h.days, []);
  });

  test('samples group by the island day, with min, max, mean and count', () => {
    // 23:30 UTC on the 3rd is 06:30 on the 4th in Bangkok.
    sample('2026-09-03T23:30:00.000Z', 40);
    sample('2026-09-04T02:00:00.000Z', 60);
    sample('2026-09-04T09:00:00.000Z', 50);
    sample('2026-09-05T01:00:00.000Z', 30);
    const h = airHistoryFor(db, 9.53, 100.06, NOW);
    assert.equal(h.since, '2026-09-03T23:30:00.000Z');
    assert.deepEqual(h.days, [
      { day: '2026-09-04', min: 40, max: 60, avg: 50, samples: 3 },
      { day: '2026-09-05', min: 30, max: 30, avg: 30, samples: 1 },
    ]);
  });

  test('the same observation hour written twice is one sample', () => {
    sample('2026-09-05T01:00:00.000Z', 30);
    sample('2026-09-05T01:00:00.000Z', 99);
    const h = airHistoryFor(db, 9.53, 100.06, NOW);
    assert.equal(h.days[0]!.samples, 1);
    assert.equal(h.days[0]!.avg, 30, 'the first record stands');
  });

  test('only the last thirty days are returned; the start date still reaches further back', () => {
    sample('2026-07-01T01:00:00.000Z', 80);
    sample('2026-09-05T01:00:00.000Z', 30);
    const h = airHistoryFor(db, 9.53, 100.06, NOW);
    assert.equal(h.days.length, 1);
    assert.equal(h.since, '2026-07-01T01:00:00.000Z');
  });
});
