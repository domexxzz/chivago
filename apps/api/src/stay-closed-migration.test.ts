/**
 * The upgrade for a database that already has places to stay, from before a
 * published one could say it had stopped taking bookings (schema 60).
 *
 * The live database skips migrations while its stored number matches the code,
 * so this column only arrives there because the number moved with it.
 */

import { strict as assert } from 'node:assert';
import { beforeEach, describe, test } from 'node:test';

import { propertyTakesBookings } from './accommodation-booking-policy.ts';
import { openTestDb, type DB } from './db-node.ts';
import { migrate } from './migrations.ts';

const T = '2026-12-20T01:00:00.000Z';
const COLUMN = 'accommodation_properties.bookings_closed_at';
let db: DB;

beforeEach(() => {
  db = openTestDb();
  db.prepare("INSERT INTO hosts (id, name, type) VALUES ('op', 'Sample stay', 'accommodation')").run();
  for (const status of ['published', 'draft']) {
    db.prepare(`INSERT INTO accommodation_properties
        (id, operator_id, name_th, name_en, property_type, status, created_at, updated_at)
      VALUES (?, 'op', 'ที่พักตัวอย่าง', 'Sample stay', 'resort', ?, ?, ?)`).run(status, status, T, T);
  }
  db.exec('ALTER TABLE accommodation_properties DROP COLUMN bookings_closed_at');
});

describe('a database from schema 59', () => {
  test('cannot answer whether a property takes bookings until it is upgraded', () => {
    assert.throws(() => propertyTakesBookings(db, 'published'), /bookings_closed_at/);
  });

  test('gains the column, and nobody is recorded as having closed', () => {
    assert.ok(migrate(db).includes(COLUMN));

    const closed = db.prepare('SELECT bookings_closed_at AS at FROM accommodation_properties').all();
    assert.deepEqual(closed.map((r) => (r as { at: string | null }).at), [null, null]);
    assert.equal(propertyTakesBookings(db, 'published'), true);
    assert.equal(propertyTakesBookings(db, 'draft'), false);
  });

  test('a property that closed stays closed when the upgrade runs again', () => {
    migrate(db);
    db.prepare("UPDATE accommodation_properties SET bookings_closed_at = ? WHERE id = 'published'").run(T);

    assert.ok(!migrate(db).includes(COLUMN));
    assert.equal(propertyTakesBookings(db, 'published'), false);
  });
});
