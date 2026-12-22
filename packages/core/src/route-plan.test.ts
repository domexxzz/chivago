import { strict as assert } from 'node:assert';
import { test, describe } from 'node:test';

import { parseRouteChoices, routePlanUrl } from './index.ts';

/**
 * PLANNING A ROUTE: stops along the way, and a second opinion.
 *
 * The two facts worth pinning here were measured against the FOSSGIS
 * Valhalla server on 23 December 2026, not assumed:
 *
 *   - two points with `alternates: 2` came back with the trip and ONE
 *     alternate (2.282 km and 2.386 km, Ko Sichang pier to Tham Phang);
 *   - the same request with one stop added came back with a two-leg trip
 *     and an EMPTY alternates list.
 *
 * The second is the one that shapes the code: alternates and waypoints do
 * not combine, so the number is not even sent once there is a stop.
 */

const PIER = { lat: 13.1619, lng: 100.8086 };
const MIDDLE = { lat: 13.154, lng: 100.815 };
const BEACH = { lat: 13.1456, lng: 100.8103 };

const sent = (url: string): Record<string, unknown> =>
  JSON.parse(decodeURIComponent(url.split('json=')[1]!));

/** A leg's shape, short but decodable: two points is a line. */
const SHAPE = 'qy}dQyngz}DxKtJ';

const trip = (km: number, seconds: number, legs = 1) => ({
  trip: {
    status: 0,
    summary: { length: km, time: seconds },
    legs: Array.from({ length: legs }, () => ({ shape: SHAPE })),
  },
});

describe('asking for a route through stops', () => {
  test('every stop is sent, in the order they are travelled', () => {
    const body = sent(routePlanUrl([PIER, MIDDLE, BEACH], 'walk'));
    assert.deepEqual(body.locations, [
      { lat: 13.1619, lon: 100.8086 },
      { lat: 13.154, lon: 100.815 },
      { lat: 13.1456, lon: 100.8103 },
    ]);
  });

  test('walking asks for the pedestrian graph, riding for the road one', () => {
    assert.equal(sent(routePlanUrl([PIER, BEACH], 'walk')).costing, 'pedestrian');
    assert.equal(sent(routePlanUrl([PIER, BEACH], 'ride')).costing, 'auto');
  });

  test('a plain two-point plan asks for alternatives', () => {
    assert.equal(sent(routePlanUrl([PIER, BEACH], 'ride')).alternates, 2);
  });

  test('ALTERNATES ARE NOT ASKED FOR ONCE THERE IS A STOP', () => {
    /*
      Valhalla's rule, measured: with a waypoint the alternates list comes
      back empty. Asking anyway spends a free server's time on a list that
      is always empty and makes the empty list look like a fault.
    */
    assert.equal('alternates' in sent(routePlanUrl([PIER, MIDDLE, BEACH], 'ride')), false);
  });

  test('nor when the caller says it does not want them', () => {
    assert.equal('alternates' in sent(routePlanUrl([PIER, BEACH], 'ride', { alternates: 0 })), false);
  });

  test('it goes to the same router the rest of the app uses', () => {
    assert.ok(routePlanUrl([PIER, BEACH], 'walk').startsWith('https://valhalla1.openstreetmap.de/route?json='));
    assert.ok(routePlanUrl([PIER, BEACH], 'walk', { base: 'http://test/route' }).startsWith('http://test/route?json='));
  });
});

describe('reading every route the reply carries', () => {
  test("the router's own choice comes first, then its alternatives", () => {
    const body = { ...trip(2.282, 400), alternates: [trip(2.386, 420), trip(3.1, 500)] };
    const routes = parseRouteChoices(body, 'ride');
    assert.deepEqual(routes.map((r) => r.metres), [2282, 2386, 3100]);
  });

  test('THE ORDER IS THE ROUTER\'S, NOT SHORTEST FIRST', () => {
    /*
      Re-sorting by distance would overrule a router that weighs road class
      and turns as well as length - and the first one IS its answer to
      "which would you take".
    */
    const body = { ...trip(4, 300), alternates: [trip(2, 600)] };
    assert.deepEqual(parseRouteChoices(body, 'ride').map((r) => r.metres), [4000, 2000]);
  });

  test('A ROUTE THAT COVERS THE SAME GROUND IS NOT A CHOICE', () => {
    // Offering the same answer twice makes the panel look as if it is guessing.
    const body = { ...trip(2.282, 400), alternates: [trip(2.282, 400)] };
    assert.equal(parseRouteChoices(body, 'ride').length, 1);
  });

  test('a reply with no alternates is just the one route', () => {
    assert.equal(parseRouteChoices(trip(2.444, 500, 2), 'walk').length, 1);
  });

  test('and a reply with nothing usable is an empty list, not a throw', () => {
    assert.deepEqual(parseRouteChoices({ trip: { status: 1 } }, 'walk'), []);
    assert.deepEqual(parseRouteChoices(null, 'walk'), []);
    assert.deepEqual(parseRouteChoices({ trip: { status: 0, summary: {}, legs: [] } }, 'walk'), []);
  });

  test('an alternate that cannot be read is dropped, and the rest still stand', () => {
    const body = { ...trip(2.282, 400), alternates: [{ trip: { status: 1 } }, trip(2.9, 450)] };
    assert.deepEqual(parseRouteChoices(body, 'ride').map((r) => r.metres), [2282, 2900]);
  });

  test('each route carries the mode it was asked for', () => {
    const body = { ...trip(2.282, 400), alternates: [trip(2.386, 420)] };
    for (const route of parseRouteChoices(body, 'walk')) assert.equal(route.mode, 'walk');
  });

  test('a route through a stop keeps both legs as one line', () => {
    const [route] = parseRouteChoices(trip(2.444, 500, 2), 'ride');
    assert.ok(route);
    assert.equal(route.line.length, 4, 'two legs of two points each');
  });
});
