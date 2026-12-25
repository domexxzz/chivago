/**
 * The upgrade for a database that already has boats, and one that already has
 * whole-boat asks written before an ask said which way the boat goes.
 */

import { strict as assert } from 'node:assert';
import { beforeEach, describe, test } from 'node:test';

import { openTestDb, type DB } from './db-node.ts';
import { migrate } from './migrations.ts';

const T = '2026-12-20T01:00:00.000Z';
let db: DB;

/** `charter_requests` exactly as version 55 made it. */
const VERSION_55 = `
  CREATE TABLE charter_requests (
    id TEXT PRIMARY KEY,
    boat_id TEXT NOT NULL REFERENCES boats(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    depart_date TEXT NOT NULL,
    depart_time TEXT NOT NULL,
    people INTEGER NOT NULL CHECK (people > 0),
    quoted_thb INTEGER NOT NULL CHECK (quoted_thb >= 0),
    note TEXT,
    status TEXT NOT NULL DEFAULT 'asked' CHECK (status IN ('asked', 'accepted', 'declined', 'withdrawn')),
    asked_at TEXT NOT NULL,
    decided_at TEXT,
    decided_because TEXT,
    CHECK ((status = 'asked' AND decided_at IS NULL) OR (status <> 'asked' AND decided_at IS NOT NULL))
  );
  CREATE UNIQUE INDEX idx_charter_one_open
    ON charter_requests(boat_id, user_id, depart_date, depart_time) WHERE status = 'asked';
  CREATE UNIQUE INDEX idx_charter_one_accepted
    ON charter_requests(boat_id, depart_date, depart_time) WHERE status = 'accepted';
  CREATE INDEX idx_charter_boat ON charter_requests(boat_id, status);
  CREATE INDEX idx_charter_user ON charter_requests(user_id, asked_at);
`;

const all = <R>(sql: string): R[] => db.prepare(sql).all() as unknown as R[];
const indexSql = (name: string): string =>
  all<{ sql: string }>(`SELECT sql FROM sqlite_master WHERE type = 'index' AND name = '${name}'`)[0]?.sql ?? '';

beforeEach(() => {
  db = openTestDb();
  for (const id of ['owner', 'guest']) {
    db.prepare('INSERT INTO users (id, display_name, locale, created_at) VALUES (?,?,?,?)').run(id, id, 'th', T);
  }
  db.prepare(`INSERT INTO boats (id, owner_user_id, name, from_pier_id, to_pier_id, times_out, times_back,
      seats, fare_thb, status, created_at, updated_at, verified_at)
    VALUES ('b', 'owner', 'Old boat', 'pier-ko-loy', 'pier-tha-lang', '["08:00","10:00"]', '["10:00","12:00"]',
      30, 60, 'verified', ?, ?, ?)`).run(T, T, T);
  db.exec('DROP TABLE charter_requests');
});

describe('a database from before anybody could hire a boat', () => {
  test('gains the table, and its boats are ferries nobody hires whole', () => {
    for (const column of ['kind', 'minutes_each', 'whole_boat_thb']) db.exec(`ALTER TABLE boats DROP COLUMN ${column}`);
    migrate(db);

    assert.deepEqual(all('SELECT name, status, kind, minutes_each, whole_boat_thb FROM boats').map((r) => ({ ...r as object })),
      [{ name: 'Old boat', status: 'verified', kind: 'ferry', minutes_each: null, whole_boat_thb: null }]);
    assert.match(indexSql('idx_charter_one_accepted'), /direction/);
  });
});

describe('a database whose asks did not say which way', () => {
  const ask = (id: string, time: string, status: string) => db.prepare(`INSERT INTO charter_requests
      (id, boat_id, user_id, depart_date, depart_time, people, quoted_thb, note, status, asked_at, decided_at, decided_because)
    VALUES (?, 'b', 'guest', '2026-12-25', ?, 4, 1800, 'hello', ?, ?, ?, ?)`)
    .run(id, time, status, T, status === 'asked' ? null : T, status === 'declined' ? 'rough sea' : null);

  beforeEach(() => {
    db.exec(VERSION_55);
    ask('out', '08:00', 'accepted');
    ask('back', '12:00', 'asked');
    ask('either', '10:00', 'declined');
  });

  const rows = () => all<{ id: string; direction: string; status: string; note: string; decided_because: string | null }>(
    'SELECT id, direction, status, note, decided_because FROM charter_requests ORDER BY id',
  ).map((r) => [r.id, r.direction, r.status, r.note, r.decided_because]);

  test('KEEPS EVERY ASK, and reads the way from the time it was for', () => {
    migrate(db);
    assert.deepEqual(rows(), [
      ['back', 'back', 'asked', 'hello', null],
      ['either', 'out', 'declined', 'hello', 'rough sea'],
      ['out', 'out', 'accepted', 'hello', null],
    ]);
    assert.match(indexSql('idx_charter_one_open'), /direction/, 'the new rule, not the old index under the same name');
    assert.match(indexSql('idx_charter_one_accepted'), /direction/);
  });

  test('a second run changes nothing', () => {
    migrate(db);
    const after = rows();
    assert.deepEqual(migrate(db).filter((change) => change.includes('charter')), []);
    assert.deepEqual(rows(), after);
  });

  test('a run that stopped half way is finished by the next one', () => {
    db.exec(`
      DROP INDEX idx_charter_one_open; DROP INDEX idx_charter_one_accepted;
      DROP INDEX idx_charter_boat; DROP INDEX idx_charter_user;
      ALTER TABLE charter_requests RENAME TO charter_requests_undirected;
    `);
    migrate(db);
    assert.equal(rows().length, 3);
    assert.equal(all("SELECT 1 FROM sqlite_master WHERE name = 'charter_requests_undirected'").length, 0);
  });
});
