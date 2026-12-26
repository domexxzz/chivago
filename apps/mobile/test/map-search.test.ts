/**
 * WHAT THE MAP'S SEARCH BOX FINDS, AND IN WHAT ORDER.
 *
 * The ranking is four tiers rather than a similarity score precisely so that
 * it can be stated here in sentences. If one of these tests ever has to be
 * explained with "well, the scorer weights…", the scorer has stopped being
 * the thing that was designed.
 *
 * The honesty test is the coordinate one. A search box that half-understands
 * `13°08'56"N` and reads it as `13` drops a pin ten kilometres into the sea
 * and looks like it worked, which is worse than refusing.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { SEED_PLACES, type ScoredPlace } from '@chivago/core';
import type { Shop } from '../src/api/shops.ts';
import { MAX_HITS, matchRank, normalise, parseLatLng, searchMap } from '../src/screens/map/search.ts';

const place = (over: Partial<ScoredPlace> & { id: string }): ScoredPlace => ({
  name: { en: over.id, th: over.id }, short: over.id, layer: 'green', lat: 13.15, lng: 100.81,
  meta: '', blurb: { en: '', th: '' }, tags: [], province: 'TH-20', photo: null,
  metrics: { crowdDensity: 0, aqi: 0, safetyIndex: 0, walkability: 0 },
  healthyScore: 0, breakdown: {} as ScoredPlace['breakdown'],
  ...over,
} as ScoredPlace);

const shop = (over: Partial<Shop> & { id: string }): Shop => ({
  name: over.id, category: 'ร้านอาหาร', areaKey: 'koh-sichang', description: '', address: '',
  lat: 13.15, lng: 100.81, phone: '', email: '', openingHours: '', amenities: [], active: true,
  rating: null, reviewCount: 0, coverUrl: null, guideProfilePhotoUrl: null, owner: false,
  createdAt: '', updatedAt: '', serviceType: 'business', guideLanguages: [], guideSkills: [],
  guideTourStyles: [], lineId: '', guideStatus: 'not_required', hasGuideDocument: false,
  ...over,
} as Shop);

const ids = (hits: ReturnType<typeof searchMap>) => hits.map((h) => h.id);

test('a place is found by its tag in the language it is shown in', () => {
  const places = [place({ id: 'crossing', tags: ['Bridge'] }), place({ id: 'other', tags: ['Beach'] })];
  for (const query of ['สะพาน', 'bridge', '桥']) assert.deepEqual(ids(searchMap(query, { places, shops: [] })), ['crossing'], query);
});

describe('a coordinate is an answer, not a search', () => {
  test('a decimal pair is read, with or without the comma', () => {
    assert.deepEqual(parseLatLng('13.149, 100.818'), { lat: 13.149, lng: 100.818, swapped: false });
    assert.deepEqual(parseLatLng('13.149 100.818'), { lat: 13.149, lng: 100.818, swapped: false });
    assert.deepEqual(parseLatLng('13.149,100.818'), { lat: 13.149, lng: 100.818, swapped: false });
    assert.deepEqual(parseLatLng('  13.149 , 100.818  '), { lat: 13.149, lng: 100.818, swapped: false });
  });

  test('negatives and the degree sign a share sheet leaves behind', () => {
    assert.deepEqual(parseLatLng('-33.86, 151.21'), { lat: -33.86, lng: 151.21, swapped: false });
    assert.deepEqual(parseLatLng('13.149° 100.818°'), { lat: 13.149, lng: 100.818, swapped: false });
  });

  test('GEOJSON ORDER IS ACCEPTED ONLY WHEN IT CANNOT BE ANYTHING ELSE', () => {
    // 100.8 is no latitude, so this pair has exactly one reading.
    assert.deepEqual(parseLatLng('100.818, 13.149'), { lat: 13.149, lng: 100.818, swapped: true });
    // Both readings are possible here, so the written one wins and nothing is "corrected".
    assert.deepEqual(parseLatLng('13.149, 100.818'), { lat: 13.149, lng: 100.818, swapped: false });
  });

  test('DEGREES-MINUTES-SECONDS IS REFUSED, NOT HALF-READ', () => {
    // Reading the 13 and dropping the rest would land the pin in the sea.
    assert.equal(parseLatLng(`13°08'56.7"N 100°49'06.4"E`), null);
    assert.equal(parseLatLng('13 08 56.7 N'), null);
  });

  test('and so is anything that is not two numbers in range', () => {
    for (const bad of ['', '13.149', 'cafe', '13.149, abc', '91, 100.8', '13.1, 181', '1,2,3']) {
      assert.equal(parseLatLng(bad), null, bad);
    }
  });

  test('a coordinate returns itself ALONE, with no places mixed in', () => {
    const hits = searchMap('13.149, 100.818', {
      places: [place({ id: '13' })], shops: [shop({ id: '13.149' })],
    });
    assert.equal(hits.length, 1);
    assert.equal(hits[0]!.kind, 'point');
    assert.deepEqual([hits[0]!.lat, hits[0]!.lng], [13.149, 100.818]);
  });
});

test('a place is found by its line, in the language that line is shown in', () => {
  const places = [place({ id: 'pier', meta: 'Ferry pier · Outdoor' }), place({ id: 'other', meta: 'Beach · Outdoor' })];
  for (const query of ['ท่าเรือเฟอร์รี', 'ferry', '渡轮']) assert.deepEqual(ids(searchMap(query, { places, shops: [] })), ['pier'], query);
});

test('a search for a temple does not find where the air was measured', () => {
  const hits = searchMap('วัด', { places: SEED_PLACES.map((p) => ({ ...place({ id: p.id }), name: p.name, meta: p.meta })), shops: [] });
  assert.deepEqual(hits.filter((hit) => hit.kind === 'place' && !hit.place.name.th.includes('วัด')).map((hit) => hit.id), []);
});

test('a word copied off the page is still found', () => {
  assert.equal(normalise('จุด\u200bเช็\u2060ก\u2060อิ\u2060น'), 'จุดเช็กอิน');
});

describe('the four tiers, in the order a reader expects', () => {
  test('starts-with beats word-start beats contains', () => {
    assert.equal(matchRank('Tham Phang beach', 'tham'), 0);
    assert.equal(matchRank('Tham Phang beach', 'phang'), 1);
    assert.equal(matchRank('Khao Khat viewpoint', 'hao'), 2);
    assert.equal(matchRank('Khao Khat viewpoint', 'pier'), null);
  });

  test('case and stray spacing do not decide anything', () => {
    assert.equal(normalise('  THAM   Phang '), 'tham phang');
    assert.equal(matchRank('Tham Phang', '  THAM  '), 0);
  });

  test('THAI HAS NO WORD SPACES, SO IT FALLS THROUGH TO "CONTAINS"', () => {
    // The word-start tier simply never fires in Thai. It must not therefore
    // throw the Thai result away, which is what a word-boundary-only search does.
    assert.equal(matchRank('หาดถ้ำพัง', 'ถ้ำพัง'), 2);
    assert.equal(matchRank('หาดถ้ำพัง', 'หาด'), 0);
  });

  test('a name outranks what a place is, and both outrank its prose', () => {
    const named = place({ id: 'green-house', name: { en: 'Green House', th: 'กรีนเฮาส์' } });
    const layered = place({ id: 'pier', name: { en: 'Pier', th: 'ท่าเรือ' }, layer: 'green' });
    // Its own layer must NOT be green, or it would tie with the one that is
    // and this test would be measuring the sort's stability, not the ranks.
    const prosed = place({ id: 'museum', name: { en: 'Museum', th: 'พิพิธภัณฑ์' }, layer: 'culture', blurb: { en: 'a green roof', th: 'หลังคาสีเขียว' } });
    assert.deepEqual(
      ids(searchMap('green', { places: [prosed, layered, named], shops: [] })),
      ['green-house', 'pier', 'museum'],
    );
  });

  test('ENGLISH TYPED INTO A THAI APP STILL FINDS IT, AND THE OTHER WAY ROUND', () => {
    const p = place({ id: 'tham-phang', name: { en: 'Tham Phang', th: 'หาดถ้ำพัง' } });
    assert.deepEqual(ids(searchMap('tham', { places: [p], shops: [] })), ['tham-phang']);
    assert.deepEqual(ids(searchMap('หาด', { places: [p], shops: [] })), ['tham-phang']);
  });
});

describe('businesses', () => {
  test("an address is searchable, because it is the nearest thing to a street search", () => {
    const s = shop({ id: 'cafe', name: 'Baan Kafae', address: '12 Atsadang Road' });
    assert.deepEqual(ids(searchMap('atsadang', { places: [], shops: [s] })), ['cafe']);
  });

  test('a category finds every business in it', () => {
    const hits = searchMap('ร้านอาหาร', {
      places: [],
      shops: [shop({ id: 'a' }), shop({ id: 'b' }), shop({ id: 'c', category: 'ที่พัก' })],
    });
    assert.deepEqual(ids(hits), ['a', 'b']);
  });

  test('A BUSINESS WITH NO COORDINATES IS NOT OFFERED', () => {
    // Picking it would move the map nowhere, which reads as a broken search.
    const hits = searchMap('kafae', {
      places: [],
      shops: [shop({ id: 'no-pin', name: 'Kafae', lat: null, lng: null }), shop({ id: 'pinned', name: 'Kafae Two' })],
    });
    assert.deepEqual(ids(hits), ['pinned']);
  });
});

describe('what decides between equals', () => {
  test('DISTANCE BREAKS TIES; IT DOES NOT DRIVE THE ORDER', () => {
    const far = place({ id: 'far', name: { en: 'Pier North', th: 'ท่าเหนือ' }, lat: 13.20, lng: 100.81 });
    const near = place({ id: 'near', name: { en: 'Pier South', th: 'ท่าใต้' }, lat: 13.151, lng: 100.81 });
    const here = { lat: 13.15, lng: 100.81 };
    // Same tier, so the nearer one leads.
    assert.deepEqual(ids(searchMap('pier', { places: [far, near], shops: [], here })), ['near', 'far']);

    // Different tiers, and now the words win however far away the better match is.
    const exact = place({ id: 'exact', name: { en: 'Pierside', th: 'ริมท่า' }, lat: 13.30, lng: 100.81 });
    const looser = place({ id: 'looser', name: { en: 'The Pier', th: 'ท่า' }, lat: 13.1501, lng: 100.81 });
    assert.deepEqual(ids(searchMap('pier', { places: [exact, looser], shops: [], here })), ['exact', 'looser']);
  });

  test('with nowhere to measure from, nothing throws and the ranks still hold', () => {
    const a = place({ id: 'a', name: { en: 'Pier A', th: 'ท่า เอ' } });
    const b = place({ id: 'b', name: { en: 'Pier B', th: 'ท่า บี' } });
    assert.equal(searchMap('pier', { places: [a, b], shops: [], here: null }).length, 2);
  });
});

describe('the shape of the list', () => {
  test('an empty or blank query finds nothing at all', () => {
    const places = [place({ id: 'a' })];
    assert.deepEqual(searchMap('', { places, shops: [] }), []);
    assert.deepEqual(searchMap('   ', { places, shops: [] }), []);
  });

  test('it is cut to a length that does not cover the island', () => {
    const many = Array.from({ length: 30 }, (_, i) => place({ id: `p${i}`, name: { en: `Pier ${i}`, th: `ท่า ${i}` } }));
    assert.equal(searchMap('pier', { places: many, shops: [] }).length, MAX_HITS);
  });

  test('a hit carries the record, so the screen can open it without looking it up again', () => {
    const p = place({ id: 'tham', name: { en: 'Tham Phang', th: 'ถ้ำพัง' } });
    const s = shop({ id: 'kafae', name: 'Tham Kafae' });
    const hits = searchMap('tham', { places: [p], shops: [s] });
    const found = hits.find((h) => h.kind === 'place');
    assert.equal(found?.kind === 'place' ? found.place : null, p);
    const business = hits.find((h) => h.kind === 'shop');
    assert.equal(business?.kind === 'shop' ? business.shop : null, s);
  });
});
