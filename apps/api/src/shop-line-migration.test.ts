/**
 * What happens to a database that already holds guides who typed a LINE ID.
 *
 * `guide_line_id` was the only LINE column and only guides could fill it. This
 * change makes LINE a contact channel for every kind of business, which means
 * a new column - and a guide who typed their ID last month must not lose it to
 * the rename. These two tests are the whole of that promise: the value moves,
 * and the counter table learns the new kind of tap without dropping a count.
 */

import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';

import { SCHEMA, SCHEMA_2 } from './db.ts';
import { saveShop } from './local-business-service.ts';
import { migrate } from './migrations.ts';

/**
 * `local_shops` exactly as it stood before this change: no `line_id`, and the
 * LINE ID held in a column named after the one category allowed to use it.
 *
 * It is created BEFORE `migrate` runs, so the `CREATE TABLE IF NOT EXISTS` in
 * migrations leaves it alone and the upgrade path is the one a real pilot
 * database takes rather than a fresh-install shortcut.
 */
const OLD_SHOPS = `
  CREATE TABLE local_shops (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    area_key TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    address TEXT NOT NULL DEFAULT '',
    lat REAL CHECK(lat IS NULL OR lat BETWEEN -90 AND 90),
    lng REAL CHECK(lng IS NULL OR lng BETWEEN -180 AND 180),
    phone TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL DEFAULT '',
    opening_hours TEXT NOT NULL DEFAULT '',
    amenities TEXT NOT NULL DEFAULT '',
    active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    service_type TEXT NOT NULL DEFAULT 'business',
    guide_languages TEXT NOT NULL DEFAULT '',
    guide_skills TEXT NOT NULL DEFAULT '[]',
    guide_tour_styles TEXT NOT NULL DEFAULT '[]',
    guide_line_id TEXT NOT NULL DEFAULT '',
    guide_meeting_point TEXT NOT NULL DEFAULT '',
    guide_status TEXT NOT NULL DEFAULT 'not_required',
    guide_reviewed_at TEXT,
    guide_reviewed_by TEXT
  );
`;

/** The counter table as it stood: three kinds, pinned by a CHECK. */
const OLD_STATS = `
  CREATE TABLE local_shop_daily_stats (
    shop_id TEXT NOT NULL REFERENCES local_shops(id) ON DELETE CASCADE,
    day     TEXT NOT NULL,
    kind    TEXT NOT NULL CHECK(kind IN ('view','phone','route')),
    count   INTEGER NOT NULL DEFAULT 0 CHECK(count >= 0),
    PRIMARY KEY (shop_id, day, kind)
  );
`;

function pilotDatabase(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  db.exec(SCHEMA);
  db.exec(SCHEMA_2);
  db.exec(OLD_SHOPS);
  db.exec(OLD_STATS);
  db.exec(`INSERT INTO users (id, display_name, locale, created_at)
    VALUES ('u-somchai', 'Somchai', 'th', '2026-01-01T00:00:00.000Z')`);
  db.exec(`INSERT INTO local_shops
      (id, owner_id, name, category, area_key, created_at, updated_at, service_type, guide_line_id)
    VALUES
      ('s-guide', 'u-somchai', 'Somchai', 'ไกด์นำเที่ยว', 'koh-sichang',
       '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z', 'guide', 'somchai.guide'),
      ('s-cafe', 'u-somchai', 'Pier Cafe', 'ร้านอาหาร', 'koh-sichang',
       '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z', 'business', '')`);
  db.exec(`INSERT INTO local_shop_daily_stats (shop_id, day, kind, count)
    VALUES ('s-cafe', '2026-02-01', 'phone', 7), ('s-cafe', '2026-02-01', 'route', 3)`);
  return db;
}

test("A GUIDE'S LINE ID SURVIVES THE MOVE TO THE SHARED COLUMN", () => {
  const db = pilotDatabase();
  migrate(db);

  const moved = db.prepare('SELECT line_id FROM local_shops WHERE id=?').get('s-guide') as { line_id: string };
  assert.equal(moved.line_id, 'somchai.guide');

  // And a business that never had one is still empty, not filled with a blank
  // it then has to be told to correct.
  const cafe = db.prepare('SELECT line_id FROM local_shops WHERE id=?').get('s-cafe') as { line_id: string };
  assert.equal(cafe.line_id, '');
  db.close();
});

test('THE TAP COUNTER LEARNS LINE WITHOUT LOSING A SINGLE COUNT', () => {
  const db = pilotDatabase();
  migrate(db);

  const counts = db.prepare(
    'SELECT kind, count FROM local_shop_daily_stats WHERE shop_id=? ORDER BY kind',
  ).all('s-cafe') as { kind: string; count: number }[];
  // Copied field by field: node:sqlite returns null-prototype rows, which
  // deepEqual refuses to match against an object literal.
  assert.deepEqual(
    counts.map((row) => ({ kind: row.kind, count: row.count })),
    [{ kind: 'phone', count: 7 }, { kind: 'route', count: 3 }],
  );

  // The whole reason the table had to be rebuilt: the old CHECK refused this.
  db.exec(`INSERT INTO local_shop_daily_stats (shop_id, day, kind, count)
    VALUES ('s-cafe', '2026-02-02', 'line', 1)`);
  const line = db.prepare(
    "SELECT count FROM local_shop_daily_stats WHERE shop_id=? AND kind='line'",
  ).get('s-cafe') as { count: number };
  assert.equal(line.count, 1);

  // And a kind nobody defined is still refused, so the CHECK is doing its job.
  assert.throws(() => db.exec(`INSERT INTO local_shop_daily_stats (shop_id, day, kind, count)
    VALUES ('s-cafe', '2026-02-03', 'telepathy', 1)`));
  db.close();
});

test('RUNNING THE MIGRATION TWICE CHANGES NOTHING THE SECOND TIME', () => {
  /*
    Every boot runs this. A backfill that re-ran would overwrite an ID the
    owner had since corrected with the stale one next to it.
  */
  const db = pilotDatabase();
  migrate(db);
  db.prepare('UPDATE local_shops SET line_id=? WHERE id=?').run('@somchai.official', 's-guide');
  migrate(db);

  const after = db.prepare('SELECT line_id FROM local_shops WHERE id=?').get('s-guide') as { line_id: string };
  assert.equal(after.line_id, '@somchai.official');
  db.close();
});

test("A GUIDE'S OLD FREE TEXT DOES NOT BLOCK A SAVE, but new text is still checked", () => {
  /*
    The old field took anything, and the form sends it back on every save. A
    guide changing only their bio must not be refused over it.
  */
  const db = pilotDatabase();
  migrate(db);
  db.exec(`INSERT INTO user_accounts (id, password_hash, account_type, created_at, updated_at)
    VALUES ('u-somchai', 'unused', 'operator', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`);
  const save = (over: Record<string, unknown>) => saveShop(db, 'u-somchai', {
    name: 'Somchai Guide', category: 'ไกด์นำเที่ยว', serviceType: 'guide', areaKey: 'koh-sichang',
    guideLanguages: ['English'], ...over,
  }, 's-guide');
  db.prepare('UPDATE local_shops SET line_id=? WHERE id=?').run('Line: Somchai', 's-guide');

  const kept = save({ description: 'New bio', lineId: 'Line: Somchai' });
  assert.equal(kept.description, 'New bio');
  assert.equal(kept.lineId, 'Line: Somchai');

  assert.throws(() => save({ lineId: 'Line: Somebody' }), { code: 'INVALID_LINE_ID' });
  assert.equal(save({ lineId: 'Somchai.Guide' }).lineId, 'somchai.guide');
  db.close();
});
