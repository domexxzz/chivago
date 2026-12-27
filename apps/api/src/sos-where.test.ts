/**
 * Where an SOS says somebody is.
 *
 * The label came from a hand-written list with no Koh Sichang in it, so every
 * alert from the island this product is about told the rescue desk "KU
 * Sriracha, 13.0 km": a campus on the mainland, across the sea.
 */
import { strict as assert } from 'node:assert';
import { beforeEach, describe, test } from 'node:test';

import { openTestDb, type DB } from './db-node.ts';
import { sosDeskPage } from './console/sos-desk.ts';
import { sosLivePage } from './console/sos-live.ts';
import { inbox } from './notification-service.ts';
import { activeAlert, addContact, fireAlert, publicView, updatePosition } from './sos-service.ts';
import { whereIs } from './sos-where.ts';

const PIER = { lat: 13.161443, lng: 100.810441 };
const at = (lat: number, lng: number) => whereIs(lat, lng);

describe('on Koh Sichang', () => {
  test('the pier, the palace and Tham Phang are the island, never the mainland', () => {
    for (const [lat, lng, near] of [
      [PIER.lat, PIER.lng, 'Tha Lang pier'],
      [13.14909, 100.818436, 'Phra Chudadhuj Palace'],
      [13.1454, 100.806835, 'Tham Phang Beach'],
    ] as const) {
      const { en, th, zh } = at(lat, lng);
      assert.match(en, /^Koh Sichang, /, en);
      assert.ok(en.includes(near), en);
      assert.match(th, /^เกาะสีชัง /, th);
      assert.match(zh ?? '', /^锡昌岛/, zh);
      assert.doesNotMatch(`${en}${th}${zh}`, /Sriracha|Si Racha|ศรีราชา|是拉差/);
    }
  });

  test('a cape with no quest on it is named too: that is where people fall', () => {
    assert.match(at(13.1623, 100.8016).en, /Chong Khao Khat/);
  });

  test('the distance is kept, in the units of each language', () => {
    // 0.0018 degrees of latitude is 200 m.
    const said = at(PIER.lat + 0.0018, PIER.lng + 0.004);
    assert.match(said.en, /, \d+ m from /);
    assert.match(said.th, /\d+ ม\.$/);
    assert.match(said.zh ?? '', /\d+ 米$/);
  });
});

describe('everywhere else', () => {
  test('Samui still reads as Samui', () => {
    assert.equal(at(9.5357, 100.0617).en, 'Koh Samui, 0 m from Chaweng Beach');
    assert.match(at(9.5701, 99.9964).en, /^Koh Samui, .*Maenam/);
    assert.match(at(9.4693, 100.0446).th, /^เกาะสมุย .*ละไม/);
  });

  test('the campus and the town of Si Racha are still told apart', () => {
    assert.match(at(13.1205, 100.9205).en, /^KU Sriracha, /);
    assert.match(at(13.1737, 100.9312).en, /^Si Racha, /);
  });

  test('each of the other campuses is named', () => {
    assert.match(at(14.0353, 100.7255).en, /^RMUTT, /);
    assert.match(at(13.8476, 100.5724).en, /^KU Bangkhen, /);
  });

  test('on the ferry, and in Bangkok, it says it is outside before it names anything', () => {
    for (const [lat, lng] of [[13.17, 100.87], [13.7563, 100.5018], [51.5, -0.12]] as const) {
      const { en, th, zh } = at(lat, lng);
      assert.match(en, /^Outside the mapped area, .* km from /, en);
      assert.match(th, /^นอกพื้นที่ในแผนที่ /, th);
      assert.match(zh ?? '', /^地图范围外/, zh);
    }
  });

  test('no fix is no place, in three languages', () => {
    const unknown = { en: 'Position unknown', th: 'ไม่ทราบตำแหน่ง', zh: '位置未知' };
    // A number that is not on the globe is no fix either: it said "NaN km from Chaweng Beach".
    for (const [lat, lng] of [[null, null], [13.16, null], [1e308, 100.8], [NaN, 100.8], [13.16, 181]] as const) {
      assert.deepEqual(whereIs(lat, lng), unknown, `${lat}, ${lng}`);
    }
  });
});

describe('who reads it', () => {
  let db: DB;
  beforeEach(() => {
    db = openTestDb();
    for (const id of ['u1', 'fam']) {
      db.prepare('INSERT INTO users (id,display_name,created_at) VALUES (?,?,?)').run(id, id === 'u1' ? 'John' : 'Mae', '2026-08-01T00:00:00Z');
    }
  });
  /** The label as it was stored before this: the campus across the water. */
  const fireWithOldLabel = () => fireAlert(db, { userId: 'u1', ...PIER, locationLabel: 'KU Sriracha, 13.0 km' });

  test('the family’s push says it in the language they read', () => {
    addContact(db, { userId: 'u1', name: 'Mae', linkedUserId: 'fam' });
    addContact(db, { userId: 'fam', name: 'John', linkedUserId: 'u1' });
    fireWithOldLabel();
    const { body } = inbox(db, 'fam')[0]!;
    assert.match(body.en, /Koh Sichang, 0 m from Tha Lang pier/);
    assert.match(body.th, /เกาะสีชัง/);
    assert.match(body.zh ?? '', /锡昌岛/);
    assert.doesNotMatch(`${body.en}${body.th}${body.zh}`, /Sriracha/);
  });

  test('an alert already stored with the wrong name is shown with the right one', () => {
    const alert = fireWithOldLabel();
    assert.match(alert.where.en, /^Koh Sichang/);
    const page = sosLivePage(publicView(db, alert.shareUrl.split('/').pop()!));
    assert.match(page, /Koh Sichang, 0 m from Tha Lang pier/);
    assert.match(page, /เกาะสีชัง/);
    assert.doesNotMatch(page, /Sriracha/);

    // On the desk while it is open, and in the list of past ones afterwards.
    for (const [live, recent] of [[[alert], []], [[], [alert]]]) {
      const thai = sosDeskPage('th', 'desk', 'Nok', live!, recent!);
      assert.match(thai, /เกาะสีชัง ห่างจาก ท่าเรือเกาะสีชัง/);
      assert.doesNotMatch(thai, /KU Sriracha/);
      assert.match(sosDeskPage('en', 'desk', 'Nok', live!, recent!), /Koh Sichang, 0 m from Tha Lang pier/);
    }
  });

  test('the name moves with the person, like the coordinates beside it', () => {
    fireWithOldLabel();
    updatePosition(db, 'u1', { lat: 13.14909, lng: 100.818436 });
    assert.match(activeAlert(db, 'u1')!.where.en, /Phra Chudadhuj Palace/);
  });
});
