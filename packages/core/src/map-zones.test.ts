import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';

import { ZONE_FOCUS_ZOOM, ZONE_VIEW_BELOW_ZOOM, zoneOf, zoneSummaries, zonesFor } from './map-zones.ts';
import { SEED_PLACES } from './seed.ts';

const sichang = zonesFor('koh-sichang');
const at = (id: string) => {
  const place = SEED_PLACES.find((p) => p.id === id);
  assert.ok(place, `seed place ${id}`);
  return place;
};

describe('map zones', () => {
  test('Ko Sichang has four zones and the other areas have none', () => {
    assert.deepEqual(sichang.map((z) => z.id), ['tha-lang', 'khao-yai', 'tha-wang', 'tham-phang']);
    assert.deepEqual(zonesFor('samui'), []);
    assert.deepEqual(zonesFor('rmutt'), []);
  });

  test('every zone is named in Thai, English and Chinese', () => {
    for (const zone of sichang) {
      assert.ok(zone.name.th && zone.name.en && zone.name.zh, zone.id);
    }
  });

  test('the seeded places fall in the zone a local would put them in', () => {
    assert.equal(zoneOf(at('sc-pier'), sichang)?.id, 'tha-lang');
    assert.equal(zoneOf(at('sc-shops'), sichang)?.id, 'tha-lang');
    assert.equal(zoneOf(at('sc-palace'), sichang)?.id, 'tha-wang');
    assert.equal(zoneOf(at('sc-marinestation'), sichang)?.id, 'tha-wang');
    assert.equal(zoneOf(at('sc-thamphang'), sichang)?.id, 'tham-phang');
  });

  test('the north tip and the shrine go to Khao Yai', () => {
    assert.equal(zoneOf({ lat: 13.175334, lng: 100.807109 }, sichang)?.id, 'khao-yai');
    assert.equal(zoneOf({ lat: 13.16818, lng: 100.80666 }, sichang)?.id, 'khao-yai');
  });

  test('a point with no zones has no zone', () => {
    assert.equal(zoneOf({ lat: 13.16, lng: 100.81 }, []), null);
  });

  test('summaries count each point once and sit where their points are', () => {
    const points = [
      { lat: 13.1600, lng: 100.8098 },
      { lat: 13.1610, lng: 100.8100 },
      { lat: 13.1491, lng: 100.8184 },
    ];
    const out = zoneSummaries(points, sichang);
    assert.deepEqual(out.map((s) => [s.zone.id, s.count]), [['tha-lang', 2], ['tha-wang', 1]]);
    assert.equal(out.reduce((n, s) => n + s.count, 0), points.length);
    assert.ok(Math.abs(out[0]!.lat - 13.1605) < 1e-9);
    assert.ok(Math.abs(out[0]!.lng - 100.8099) < 1e-9);
  });

  test('an empty zone has no bubble', () => {
    assert.deepEqual(zoneSummaries([], sichang), []);
  });

  test('summaries keep the order of the zone list, not of the points', () => {
    const out = zoneSummaries([{ lat: 13.1454, lng: 100.8068 }, { lat: 13.16, lng: 100.8096 }], sichang);
    assert.deepEqual(out.map((s) => s.zone.id), ['tha-lang', 'tham-phang']);
  });

  test('tapping a bubble lands past the line where pins come back', () => {
    assert.ok(ZONE_FOCUS_ZOOM > ZONE_VIEW_BELOW_ZOOM);
  });
});
