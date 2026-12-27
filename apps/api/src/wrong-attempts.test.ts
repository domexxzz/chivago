/**
 * A count of wrong attempts lasts its whole window, and no longer.
 *
 * Both limits used to begin again whenever the server did. Here a new copy of
 * the module stands in for a server that has just started, and the database is
 * the only thing the two copies share.
 */

import { strict as assert } from 'node:assert';
import { beforeEach, describe, test } from 'node:test';

import { deleteAccount } from './account-deletion.ts';
import { openTestDb, type DB } from './db-node.ts';
import { WRONG_CODES_PER_ACCOUNT, forgetWrongCodes, noteWrongCode, tooManyWrongCodes } from './party-code-limit.ts';
import { buildSweeps } from './sweeps.ts';
import { clearWrong, dropEndedWindows, isSpent, noteWrong, type Ceiling } from './wrong-attempts.ts';

const THREE: Ceiling = { kind: 'test', max: 3, windowMs: 1_000 };
const T = 1_000_000;
const HALL = '203.0.113.9';

let db: DB;
beforeEach(() => { db = openTestDb(); });

const rowsLeft = (): number => Number((db.prepare('SELECT COUNT(*) n FROM wrong_attempts').get() as { n: number }).n);
const wrong = (times: number, who: string, at = T, ceiling = THREE) => {
  for (let i = 0; i < times; i += 1) noteWrong(db, ceiling, who, at);
};

describe('one count', () => {
  test('is not spent one short of the ceiling, and is at it', () => {
    wrong(2, 'bo');
    assert.equal(isSpent(db, THREE, 'bo', T), false);
    wrong(1, 'bo');
    assert.equal(isSpent(db, THREE, 'bo', T), true);
  });

  test('ends a full window after the first wrong one, and starts from one again', () => {
    wrong(1, 'bo', T);
    wrong(2, 'bo', T + 900);
    assert.equal(isSpent(db, THREE, 'bo', T + 999), true);
    assert.equal(isSpent(db, THREE, 'bo', T + 1_000), false, 'the wait never ended');
    wrong(2, 'bo', T + 1_000);
    assert.equal(isSpent(db, THREE, 'bo', T + 1_000), false, 'the old count was carried into the new window');
    wrong(1, 'bo', T + 1_000);
    assert.equal(isSpent(db, THREE, 'bo', T + 1_999), true);
  });

  test('is read from the database and written to it, never remembered beside it', () => {
    db.prepare('INSERT INTO wrong_attempts (kind, who, ends_at, used) VALUES (?, ?, ?, ?)').run('test', 'bo', T + 1_000, 2);
    wrong(1, 'bo');
    assert.equal(isSpent(db, THREE, 'bo', T), true, 'a count another server wrote was not seen');
    db.prepare('DELETE FROM wrong_attempts').run();
    assert.equal(isSpent(db, THREE, 'bo', T), false);
  });

  test('a ceiling of nothing lets nobody try', () => {
    assert.equal(isSpent(db, { ...THREE, max: 0 }, 'bo', T), true);
  });

  test('touches nobody else, and no other kind of attempt by the same person', () => {
    wrong(3, 'bo');
    assert.equal(isSpent(db, THREE, 'cy', T), false);
    assert.equal(isSpent(db, { ...THREE, kind: 'other' }, 'bo', T), false);
  });

  test('is gone once somebody gets it right', () => {
    wrong(3, 'bo');
    wrong(3, 'cy');
    clearWrong(db, THREE, 'bo');
    assert.equal(isSpent(db, THREE, 'bo', T), false);
    assert.equal(isSpent(db, THREE, 'cy', T), true);
  });
});

describe('a server that starts again', () => {
  test('still knows how many party codes were wrong', async () => {
    for (let i = 0; i < WRONG_CODES_PER_ACCOUNT; i += 1) noteWrongCode(db, 'bo', HALL);
    const again = './party-code-limit.ts?started-again';
    const started = await import(again) as typeof import('./party-code-limit.ts');
    assert.notEqual(started.tooManyWrongCodes, tooManyWrongCodes, 'this is the same copy, so it proves nothing');
    assert.equal(started.tooManyWrongCodes(db, 'bo', HALL), true);
    assert.equal(started.tooManyWrongCodes(db, 'cy', HALL), false);
  });
});

describe('nothing is kept longer than it is needed', () => {
  test('the next wrong attempt by anybody clears the windows that are over', () => {
    wrong(1, 'bo', T);
    wrong(1, 'cy', T + 500);
    wrong(1, 'dao', T + 1_000);
    assert.equal(rowsLeft(), 2);
  });

  test('and so does the hourly sweep, when nobody gets anything wrong again', async () => {
    wrong(1, 'bo', Date.now() - 5_000);
    wrong(1, 'cy', Date.now(), { ...THREE, windowMs: 600_000 });
    const sweep = buildSweeps({
      db, oncall: null as never, flushNotifications: () => {}, startAssist: () => {},
    }).find((s) => s.name === 'wrong-attempts')!;
    await sweep.run();
    assert.equal(rowsLeft(), 1, 'the window that is still open must stay');
  });

  test('dropping ended windows leaves the open ones', () => {
    wrong(3, 'bo', T);
    dropEndedWindows(db, T + 999);
    assert.equal(isSpent(db, THREE, 'bo', T + 999), true);
    dropEndedWindows(db, T + 1_000);
    assert.equal(rowsLeft(), 0);
  });

  test('an account takes its own count with it, and leaves the address one', () => {
    db.prepare('INSERT INTO users (id,display_name,created_at) VALUES (?,?,?)').run('bo', 'Bo', new Date().toISOString());
    noteWrongCode(db, 'bo', HALL);
    noteWrongCode(db, 'cy', HALL);
    assert.equal(deleteAccount(db, 'bo'), true);
    const left = (db.prepare('SELECT who FROM wrong_attempts ORDER BY who').all() as { who: string }[]).map((r) => r.who);
    assert.deepEqual(left, [HALL, 'cy']);
    forgetWrongCodes(db, 'cy');
    assert.equal(rowsLeft(), 1);
  });
});
