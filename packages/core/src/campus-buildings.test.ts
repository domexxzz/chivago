import { strict as assert } from 'node:assert';
import { test, describe } from 'node:test';

import {
  BUILDINGS_READ_ON, BUILDING_KINDS, CAMPUS_BUILDINGS, UNNAMED_KIND,
  CAMPUS_SIDES, buildingById, buildingsIn, campusPlacesIn, findBuildings, findCampusPlaces, kindRank, sideOf,
} from './campus-buildings.ts';
import { strings } from './strings.ts';
import { RMUTT_BBOX, areaByKey, inArea } from './areas.ts';
import { SEED_PLACES } from './seed.ts';

/**
 * The campus directory.
 *
 * What these tests are really guarding is that nothing here was made up: every
 * entry stands on an OpenStreetMap feature, every position falls inside the
 * campus it claims, and the five seeded places are not described a second time
 * where the two copies could drift.
 */

describe('what the directory holds', () => {
  test('every building stands inside the campus it says it is on', () => {
    for (const b of buildingsIn('rmutt')) {
      assert.ok(
        b.lat >= RMUTT_BBOX.minLat && b.lat <= RMUTT_BBOX.maxLat
        && b.lng >= RMUTT_BBOX.minLng && b.lng <= RMUTT_BBOX.maxLng,
        `${b.id} is outside RMUTT's own frame: ${b.lat}, ${b.lng}`,
      );
    }
  });

  test('every entry cites where it came from, and only one where', () => {
    // An entry is either a feature somebody can open on OpenStreetMap, or a
    // walk somebody can be asked about. Neither is optional, and carrying both
    // would leave two answers to "who says so".
    for (const b of CAMPUS_BUILDINGS) {
      const sources = [b.osm, b.surveyed].filter((x) => x !== undefined);
      assert.equal(sources.length, 1, `${b.id} has to cite exactly one source, not ${sources.length}`);
      if (b.osm !== undefined) {
        assert.match(b.osm, /^(way|node) \d+$/, `${b.id} does not cite a checkable OpenStreetMap feature`);
      }
    }
    assert.match(BUILDINGS_READ_ON, /^\d{4}-\d{2}-\d{2}$/, 'the day it was read has to be on the record');
  });

  test('a surveyed entry says when it was walked and who walked it', () => {
    // The point of the field: an unsourced name on a campus map sends somebody
    // to the wrong building, so a hand-written one has to name a person to ask.
    for (const b of CAMPUS_BUILDINGS) {
      if (b.surveyed === undefined) continue;
      assert.match(b.surveyed.on, /^\d{4}-\d{2}-\d{2}$/, `${b.id} does not say what day it was walked`);
      assert.ok(b.surveyed.by.trim().length > 0, `${b.id} does not say who walked it`);
    }
  });

  test('no id is used twice, and none of them collides with a seeded place', () => {
    const ids = CAMPUS_BUILDINGS.map((b) => b.id);
    assert.equal(new Set(ids).size, ids.length, 'two buildings share an id');
    const places = new Set(SEED_PLACES.map((p) => p.id));
    for (const id of ids) assert.ok(!places.has(id), `${id} is already a place`);
  });

  test('the five seeded places are not described here as well', () => {
    // One source per thing: the library and the food court are places, with
    // scores and blurbs, and a second copy would drift from them.
    const named = CAMPUS_BUILDINGS.map((b) => b.name?.th ?? '').join(' ');
    for (const th of ['วิทยบริการ', 'โรงอาหารกลาง', 'สวนราชมงคล', 'น้ำพุราชมงคล']) {
      assert.doesNotMatch(named, new RegExp(th), `${th} is a place already`);
    }
  });

  test('a name is given in all three languages, or not given at all', () => {
    for (const b of CAMPUS_BUILDINGS) {
      if (b.name === null) {
        assert.ok(
          b.kind === 'parking' || b.kind === 'toilets',
          `${b.id} has no name, and its kind does not explain why`,
        );
        continue;
      }
      assert.ok(b.name.en.trim().length > 0, `${b.id} is missing its English name`);
      assert.ok(b.name.th.trim().length > 0, `${b.id} is missing its Thai name`);
      // `zh` is optional on Localised across the app; on this campus it is not
      // optional, because every name here was written in all three at once.
      assert.ok((b.name.zh ?? '').trim().length > 0, `${b.id} is missing its Chinese name`);
    }
  });

  test('every kind has words for an unnamed one of it', () => {
    // Over every kind the type allows, not only the kinds RMUTT happens to
    // have: the next campus surveyed will use the empty ones on its first day.
    for (const kind of BUILDING_KINDS) {
      const words = UNNAMED_KIND[kind];
      assert.ok(words.en.length > 0, `${kind} has nothing to call an unnamed one`);
      assert.ok(words.th.length > 0, `${kind} has nothing to call an unnamed one in Thai`);
      assert.ok((words.zh ?? '').length > 0, `${kind} has nothing to call an unnamed one in Chinese`);
    }
  });

  test('every kind has a chip to filter by, in all three languages', () => {
    // The directory's chips are driven by this list, so a kind added here and
    // forgotten in `strings` would render a blank chip rather than fail.
    for (const kind of BUILDING_KINDS) {
      const chip = strings.buildings.kind[kind];
      assert.ok(chip.en.length > 0, `${kind} has no chip label`);
      assert.ok(chip.th.length > 0, `${kind} has no Thai chip label`);
      assert.ok((chip.zh ?? '').length > 0, `${kind} has no Chinese chip label`);
    }
  });

  test('the kinds are listed once each, and every entry uses one of them', () => {
    assert.equal(new Set(BUILDING_KINDS).size, BUILDING_KINDS.length, 'a kind is listed twice');
    const known = new Set<string>(BUILDING_KINDS);
    for (const b of CAMPUS_BUILDINGS) {
      assert.ok(known.has(b.kind), `${b.id} is a ${b.kind}, which is not in BUILDING_KINDS`);
    }
  });

  test('a campus with nothing mapped answers with nothing, not with another campus', () => {
    assert.deepEqual(buildingsIn('ku-bangkhen'), []);
    assert.deepEqual(buildingsIn('samui'), []);
  });

  test('buildingById finds one, and invents none', () => {
    assert.equal(buildingById('rmutt-nursing')?.name?.th, 'คณะพยาบาลศาสตร์');
    assert.equal(buildingById('nope'), null);
    // A list search, so a prototype key cannot answer for a building.
    assert.equal(buildingById('constructor'), null);
    assert.equal(buildingById('__proto__'), null);
  });
});

describe('finding one', () => {
  const ids = (q: string) => findBuildings('rmutt', q).map((b) => b.id);

  test('an empty query opens on the whole campus, in the order listed', () => {
    assert.deepEqual(ids(''), buildingsIn('rmutt').map((b) => b.id));
    assert.deepEqual(ids('   '), buildingsIn('rmutt').map((b) => b.id));
  });

  test('a faculty by its Thai name, and by its English one', () => {
    assert.equal(ids('พยาบาล')[0], 'rmutt-nursing');
    assert.equal(ids('nursing')[0], 'rmutt-nursing');
    assert.equal(ids('NURSING')[0], 'rmutt-nursing', 'case should not matter');
  });

  test('every word has to match, so two words are not a wider search', () => {
    // "คณะ" alone reaches every faculty; adding the second word must narrow it.
    assert.ok(ids('คณะ').length > 1);
    assert.deepEqual(ids('คณะ พยาบาล'), ['rmutt-nursing']);
    assert.deepEqual(ids('พยาบาล วิศวกรรม'), [], 'a word that matches nothing has to empty the result');
  });

  test('an alias nobody sees still finds the building', () => {
    assert.equal(ids('วิศวะ')[0], 'rmutt-eng');
    assert.equal(ids('ทุน')[0], 'rmutt-student-development');
    assert.equal(ids('รับปริญญา')[0], 'rmutt-auditorium');
  });

  test('a name beats an alias', () => {
    // Five residences carry "หอ" in their name; nothing else should outrank them.
    assert.match(ids('หอพัก')[0], /^rmutt-residence-/);
  });

  test('the unnamed are found by what they are', () => {
    const parks = ids('ลานจอด');
    assert.equal(parks.length, 7, 'every car park inside the campus frame should answer');
    assert.ok(parks.every((id) => id.startsWith('rmutt-parking-')));
    assert.equal(ids('ห้องน้ำ').length, 3);
    assert.equal(ids('toilets').length, 3);
  });

  test('a query that matches nothing returns nothing', () => {
    assert.deepEqual(ids('โรงไฟฟ้านิวเคลียร์'), []);
  });
});
describe("the campus's own places, which the directory can find but does not hold", () => {
  /*
    THE GAP THIS CLOSES, and it was one the directory made for itself.

    "One source per thing" is right: the library is a seeded place, with a
    score and a blurb and a check-in, and a second copy among the buildings
    would drift from it. What that rule was wrongly read as meaning is that
    the directory should not FIND it - so a student typed "หอสมุด" into the
    campus's own "where is it" box and got nothing, on a campus whose library
    is the most looked-for building on it.
  */
  test('the library is found by the name people actually use for it', () => {
    for (const q of ['หอสมุด', 'ห้องสมุด', 'library', 'วิทยบริการ', 'สำนักวิทยบริการ']) {
      const hits = findCampusPlaces('rmutt', q);
      assert.equal(hits[0]?.id, 'rmutt-library', `"${q}" did not find the library`);
    }
  });

  test('and it is still described once: found here, held in the seed', () => {
    assert.equal(
      buildingsIn('rmutt').some((b) => b.id === 'rmutt-library'),
      false,
      'the library became a building as well as a place',
    );
  });

  test('every word has to match, exactly as it does for a building', () => {
    assert.equal(findCampusPlaces('rmutt', 'หอสมุด ฟุตบอล').length, 0, 'the second word was ignored');
    assert.equal(findCampusPlaces('rmutt', 'หอสมุด').length, 1);
  });

  test('an empty search is the whole short list, in the seed order', () => {
    const all = campusPlacesIn('rmutt');
    assert.ok(all.length > 0, 'this campus has no places at all');
    assert.deepEqual(findCampusPlaces('rmutt', '   ').map((p) => p.id), all.map((p) => p.id));
  });

  test('every place offered really stands on that campus', () => {
    const here = areaByKey('rmutt');
    for (const p of campusPlacesIn('rmutt')) {
      assert.ok(inArea(here, p), `${p.id} is offered by RMUTT and is not on it`);
    }
  });

  test('somewhere that is not a university is offered none', () => {
    // The island has places of its own; they are not a campus directory's.
    assert.deepEqual(campusPlacesIn('koh-sichang'), []);
    assert.deepEqual(findCampusPlaces('koh-sichang', 'library'), []);
  });
});

describe('which name survives a crowd', () => {
  /*
    A campus map draws every building it holds, and at the zoom a student
    reads it at, their names overlap. Something has to lose a name, and it
    should be the thing somebody is least likely to be walking towards.
  */

  test('a faculty keeps its name where a car park loses one', () => {
    assert.ok(kindRank('faculty') > kindRank('parking'), 'a car park outranked a faculty');
    assert.ok(kindRank('faculty') > kindRank('toilets'), 'a toilet outranked a faculty');
    assert.ok(kindRank('clinic') > kindRank('parking'), 'a car park outranked the nurse');
  });

  test('no two kinds rank the same, so a collision never breaks a tie by accident', () => {
    const ranks = BUILDING_KINDS.map(kindRank);
    assert.equal(new Set(ranks).size, ranks.length, 'two kinds share a rank');
  });

  test('the ranking is the directory order, read the other way up', () => {
    // One order, not two: the chips offer the likeliest first, and the map
    // lets the likeliest keep its name. A second ordering would drift.
    const byRank = [...BUILDING_KINDS].sort((a, b) => kindRank(b) - kindRank(a));
    assert.deepEqual(byRank, [...BUILDING_KINDS]);
  });

  test('every kind ranks above nothing at all', () => {
    for (const kind of BUILDING_KINDS) {
      assert.ok(kindRank(kind) > 0, `${kind} ranks at or below zero`);
    }
  });
});

describe('which side of the campus a building stands on', () => {
  /*
    Arithmetic on the position, not a zone anybody declared - so what these
    hold is that the arithmetic is right and that it is useful, and never
    that RMUTT calls any of these corners anything.
  */
  const { bbox } = areaByKey('rmutt');
  const midLat = (bbox.minLat + bbox.maxLat) / 2;
  const midLng = (bbox.minLng + bbox.maxLng) / 2;
  const at = (lat: number, lng: number) => sideOf({
    id: 'test', area: 'rmutt', kind: 'faculty', name: null, lat, lng, osm: 'way 1',
  });

  test('the middle of the campus is the middle', () => {
    assert.equal(at(midLat, midLng), 'central');
  });

  test('each edge is the side it is on', () => {
    assert.equal(at(bbox.maxLat, midLng), 'north');
    assert.equal(at(bbox.minLat, midLng), 'south');
    assert.equal(at(midLat, bbox.maxLng), 'east');
    assert.equal(at(midLat, bbox.minLng), 'west');
  });

  test('a corner is named for the direction it is furthest in', () => {
    // Far north, a little east: north. The other way round reads as a lie
    // to somebody standing at the top of the campus looking for it.
    const nearlyTop = bbox.maxLat - (bbox.maxLat - bbox.minLat) * 0.02;
    assert.equal(at(nearlyTop, midLng + (bbox.maxLng - bbox.minLng) * 0.1), 'north');
  });

  test('every building on the campus gets one of the sides', () => {
    const known = new Set<string>(CAMPUS_SIDES);
    for (const b of buildingsIn('rmutt')) {
      assert.ok(known.has(sideOf(b)), `${b.id} got ${sideOf(b)}, which is not a side`);
    }
  });

  test('the sides actually divide this campus, rather than all landing in one', () => {
    // A filter that only ever answers "central" would be a row of chips that
    // empties the map five ways out of six.
    const used = new Set(buildingsIn('rmutt').map(sideOf));
    assert.ok(used.size >= 3, `RMUTT only uses ${used.size} side(s): ${[...used].join(', ')}`);
  });

  test('the same building gets the same side every time', () => {
    for (const b of buildingsIn('rmutt')) assert.equal(sideOf(b), sideOf(b));
  });
});
