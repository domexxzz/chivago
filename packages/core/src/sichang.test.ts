import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';
import { KOH_SICHANG_BBOX, KU_SRIRACHA_BBOX, areaByKey, areaOfPlace, inArea } from './areas.ts';
import { ACTIVE_QUESTS, SAFETY_PHRASES, SEED_HOSTS, SEED_OFFERS, SEED_PLACES, SEED_QUESTS } from './seed.ts';

const area = areaByKey('koh-sichang');
const places = SEED_PLACES.filter((p) => areaOfPlace(p) === 'koh-sichang');

/**
 * Centres and IDs, and WHERE EACH POSITION CAME FROM.
 *
 * This was "checked against OSM features through Overpass" and for six places
 * it still is. The seventh is a private property whose owner gave the point
 * for it, which OpenStreetMap does not hold - checked, 250 m around it, where
 * the nearest named feature is Tiew Pai Park Resort at 199 m.
 *
 * The rule the list protects is not "OSM says so". It is that a pin on this
 * map can be traced to somebody who knew - so the source is written down per
 * place instead of being assumed from the file, and a place with neither is
 * still refused.
 */
const mapped = [
  ['sc-pier', 'Quest', 13.161443, 100.810441, 'way 40354093'],
  ['sc-hospital', 'Safe', 13.163311, 100.807704, 'way 412192327'],
  ['sc-thamphang', 'Green', 13.1454, 100.806835, 'way 242270752'],
  ['sc-palace', 'Wellness', 13.14909, 100.818436, 'way 40443539'],
  ['sc-shops', 'Food', 13.160059, 100.809817, 'way 412192126'],
  // The one unnamed feature on the list: `building=yes, tourism=aquarium`,
  // read on 2026-10-24. The signboard 33 m away names it ชลทัศนสถาน, which
  // is where the place's own name comes from - see SEED_PLACES.
  ['sc-marinestation', 'Green', 13.1521963, 100.8147057, 'way 412143703'],
  // Not in OpenStreetMap. The property gave this point on 2026-11-15.
  ['sc-koniix-garden-cottage', 'Wellness', 13.156753, 100.808781, 'the property, 2026-11-15'],
] as const;

/**
 * Places with no photograph anybody here has the right to publish.
 *
 * Empty since 15 November, when the property gave one for Koniix - the last
 * place on the island that had none. The list stays, because the state it
 * describes is legitimate and the next place to arrive may well arrive
 * without a picture: what it must never be is a silent `null` nobody listed.
 */
const WITHOUT_A_PHOTOGRAPH: string[] = [];

/** Every layer the island map can filter by. */
const LAYERS = ['Food', 'Green', 'Quest', 'Safe', 'Wellness'];

describe('Koh Sichang', () => {
  test('is its own area in Chon Buri, clear of the Si Racha campus', () => {
    assert.equal(area.province, 'TH-20');
    assert.equal(area.map, 'campus');
    assert.deepEqual(area.bbox, KOH_SICHANG_BBOX);
    // Twelve kilometres of sea between them; the margins must not meet either.
    assert.ok(KOH_SICHANG_BBOX.maxLng + 0.04 < KU_SRIRACHA_BBOX.minLng);
  });

  test('every place is a real mapped feature, and the five map layers are covered', () => {
    assert.equal(places.length, mapped.length);
    assert.deepEqual([...new Set(mapped.map(([, layer]) => layer))].sort(), LAYERS);
    for (const [id, layer, lat, lng, osm] of mapped) {
      const p = places.find((candidate) => candidate.id === id);
      assert.ok(p, `${osm} has no place`);
      assert.equal(p.layer, layer);
      assert.equal(p.province, 'TH-20');
      assert.deepEqual([p.lat, p.lng], [lat, lng], `${id} moved away from ${osm}`);
      assert.ok(inArea(area, p));
      assert.ok(SAFETY_PHRASES[id], `${id} has no safety phrase`);
    }
  });

  test('no air station or named business is claimed', () => {
    for (const p of places) {
      assert.equal(p.airStation, undefined, `${p.id} claims a PCD station`);
    }
    // The food place is the shop row by the pier, not one shop that never agreed.
    assert.doesNotMatch(places.find((p) => p.id === 'sc-shops')!.name.en, /7-Eleven/);
  });

  /*
    THE ISLAND HAS ITS PHOTOGRAPHS, and this is what each one has to carry.

    It opened with none: `photo: null` on all five, asserted here, because
    no photograph of Koh Sichang existed that anybody had the right to
    publish, and an unlicensed one is worse than an empty frame. The team
    went and took them, and on 24 October the owner confirmed all five are
    the team's own - so the assertion that held the gap open has done its
    job and gone.

    What it was protecting has not. `credit` and `licence` are not metadata:
    they are printed under the picture on the place screen, in the
    traveller's language, and a wrong one is the app claiming a right it
    does not have about a real place. So the shape of the claim is held
    instead of the absence of the picture, which also means the next
    photograph needs no edit here.

    ONE THING THE PICTURES DID NOT CHANGE. `sc-shops` is the shop ROW by
    the pier, and its photograph is one storefront in that row - weighed,
    and the owner's call. The title is a separate promise and still stands:
    the test above refuses a business's name in it, so whatever the picture
    shows, the place never becomes one shop's listing.
  */
  test('every photograph on the island carries its credit, its licence and a source', () => {
    assert.ok(places.length > 0);
    for (const p of places) {
      /*
        A PLACE MAY HAVE NO PICTURE. That is where this island started - five
        places, `photo: null`, asserted - and it is still the honest state
        when no photograph exists that anybody here may publish. What is
        refused is a picture WITHOUT its terms, which is the claim the app
        cannot make. So the absence is listed by name above, and everything
        else must still carry the whole shape.
      */
      if (WITHOUT_A_PHOTOGRAPH.includes(p.id)) {
        assert.equal(p.photo, null, `${p.id} has a photograph now - take it off the list above`);
        continue;
      }
      assert.ok(p.photo, `${p.id} lost its photograph`);
      assert.match(p.photo.url, /^\/media\/places\/sc-[a-z0-9-]+\.jpg$/, `${p.id}: not an own-origin island photo`);
      assert.ok(p.photo.credit.trim(), `${p.id}: a photograph with no credit cannot be published`);
      assert.ok(p.photo.licence.trim(), `${p.id}: a photograph with no licence cannot be published`);
      assert.ok(p.photo.sourceUrl?.trim(), `${p.id}: no source for the photograph`);
    }
  });

  test('the five field-trial quests, the six shorelines and the two everyday ones are active, and nothing else', () => {
    /*
      SG-06..SG-11 were added because the drift calibration needs six
      shorelines and the five above reach three - see the block that declares
      them in seed.ts. They are listed here by name rather than counted, so
      that adding a seventh shoreline, or quietly dropping one, fails this
      test instead of passing it.
    */
    assert.deepEqual(
      ACTIVE_QUESTS.map((q) => q.code).sort(),
      [
        'SG-01', 'SG-02', 'SG-03', 'SG-04', 'SG-05',
        'SG-06', 'SG-07', 'SG-08', 'SG-09', 'SG-10', 'SG-11',
        'SG-12', 'SG-13',
      ],
    );
    assert.ok(ACTIVE_QUESTS.every((q) => inArea(area, q) && q.host.id === SEED_HOSTS.sichangTeam!.id));
  });

  test('the island has a reward its own verified work can reach, and it is not claimed as a partner', () => {
    const total = SEED_QUESTS.filter((q) => inArea(area, q))
      .reduce((sum, q) => sum + q.rewardPoints, 0);
    const island = SEED_OFFERS.filter((o) => /เกาะสีชัง|Koh Sichang/.test(o.merchant));
    assert.ok(island.length > 0, 'every reward is somebody else\'s island');
    const green = island.filter((o) => o.currency === 'green' && o.available);
    assert.ok(
      green.some((o) => o.costPoints <= total),
      `nothing on the island costs ${total} Green or less, so the Green half of the redeem flow cannot be shown here`,
    );
    for (const o of island) {
      // Nobody has walked in and asked yet. Until they have, the app has to
      // keep saying so, and the price stays the merchant's to name.
      assert.equal(o.example, true, `${o.id} claims a partner nobody has signed`);
      assert.equal(o.valueTHB, null, `${o.id} puts a price in the merchant's mouth`);
    }
  });

  test('the field-trial quests award the published EXP and no spendable points', () => {
    // 800 across the five briefs of 12 November, plus 200 on each of the six
    // shorelines, matching SG-03 - the only other cleanup in the set. Then 100
    // for bringing a cup and 150 for the walk to the palace.
    assert.equal(ACTIVE_QUESTS.reduce((sum, q) => sum + (q.rewardExp ?? 0), 0), 2250);
    assert.ok(ACTIVE_QUESTS.every((q) => q.rewardPoints === 0));
  });

  /*
    That each pin is on the shoreline it is named for is checked in
    apps/api/src/coastal-calibration.test.ts, where the published run lives.
    What can be checked here, without the geometry, is the property that
    stops a walker being inside two quests at the same moment - with the
    drift code's own arithmetic, so the two agree about what a metre is.
  */
  test('no two shoreline quests have fences a single person could stand inside at once', () => {
    const shoreline = ACTIVE_QUESTS.filter((q) => q.id.startsWith('q-sg-shore-'));
    assert.equal(shoreline.length, 6, 'six shorelines, or there is no agreement to report');

    // metresBetween, as apps/api/src/coastal-calibration.ts computes it.
    const metres = (aLat: number, aLng: number, bLat: number, bLng: number): number => {
      const earth = 6371000;
      const dLat = (bLat - aLat) * (Math.PI / 180);
      const dLng = (bLng - aLng) * (Math.PI / 180);
      const midLat = ((aLat + bLat) / 2) * (Math.PI / 180);
      const x = dLng * Math.cos(midLat);
      return Math.sqrt(dLat * dLat + x * x) * earth;
    };

    for (const a of shoreline) {
      for (const b of shoreline) {
        if (a.id >= b.id) continue;
        const apart = metres(a.lat, a.lng, b.lat, b.lng);
        assert.ok(
          apart > a.geofenceRadiusM + b.geofenceRadiusM,
          `${a.code} and ${b.code} are ${Math.round(apart)} m apart with fences of `
          + `${a.geofenceRadiusM} and ${b.geofenceRadiusM} m: one person standing still `
          + 'would be inside two quests at once',
        );
      }
    }
  });
});
