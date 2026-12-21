import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';

import { buildRoadGraph, type OsmWay } from './island-roads.ts';
import { islandRoutes, isNightHour, sliceLine } from './island-router.ts';
import { KOH_SICHANG_ROADS } from './koh-sichang-roads.ts';
import { routeMetrics } from './navigation-progress.ts';

const M = 1 / 111_320;
const LNG = 1 / (111_320 * Math.cos((13.15 * Math.PI) / 180));
const xy = (eastM: number, northM: number): [number, number] => [100.81 + eastM * LNG, 13.15 + northM * M];
const ll = (eastM: number, northM: number) => { const [lng, lat] = xy(eastM, northM); return { lat, lng }; };
const g = (p: [number, number]) => ({ lon: p[0], lat: p[1] });

/**
 * A to B two ways:
 *   - straight east along the bottom, 600 m, with nobody living on it;
 *   - north, east along a village street, and back south: 100 + 600 + 100.
 * The village street has houses every 40 m.
 */
function twoWays(opts: { oneway?: string } = {}) {
  const ways: OsmWay[] = [
    { id: 1, nodes: [1, 2, 3], geometry: [g(xy(0, 0)), g(xy(300, 0)), g(xy(600, 0))], tags: { highway: 'unclassified', name: 'ถนนริมเขา', ...(opts.oneway ? { oneway: opts.oneway } : {}) } },
    { id: 2, nodes: [1, 4], geometry: [g(xy(0, 0)), g(xy(0, 100))], tags: { highway: 'residential' } },
    { id: 3, nodes: [4, 5, 6], geometry: [g(xy(0, 100)), g(xy(300, 100)), g(xy(600, 100))], tags: { highway: 'residential', name: 'ถนนในหมู่บ้าน' } },
    { id: 4, nodes: [6, 3], geometry: [g(xy(600, 100)), g(xy(600, 0))], tags: { highway: 'residential' } },
  ];
  const buildings = Array.from({ length: 16 }, (_, i) => ll(i * 40, 115));
  return buildRoadGraph({ area: 'test', ways, buildings, places: [], elevationAt: () => 0 });
}

describe('night', () => {
  test('from six in the evening to six in the morning', () => {
    assert.equal(isNightHour(18), true);
    assert.equal(isNightHour(23), true);
    assert.equal(isNightHour(5), true);
    assert.equal(isNightHour(6), false);
    assert.equal(isNightHour(12), false);
    assert.equal(isNightHour(17), false);
  });
});

describe('cutting a piece out of a line', () => {
  const line: [number, number][] = [xy(0, 0), xy(100, 0), xy(200, 0)];
  test('the middle of a line, with interpolated ends', () => {
    const part = sliceLine(line, 50, 150);
    assert.equal(part.length, 3);
    assert.ok(Math.abs(routeMetrics(part).totalM - 100) < 1);
  });
  test('backwards when asked from the far end', () => {
    const part = sliceLine(line, 150, 50);
    assert.ok(part[0]![0] > part[part.length - 1]![0]);
  });
});

describe('routes across two ways', () => {
  const graph = twoWays();
  const from = ll(-10, -5);
  const to = ll(610, -5);

  test('by day the short way is first, and the long one is offered too', () => {
    const routes = islandRoutes(graph, from, to, 'walk', { night: false })!;
    assert.ok(routes.length >= 2, `${routes.length} route(s)`);
    assert.ok(routes[0]!.metres < routes[1]!.metres);
    assert.ok(Math.abs(routes[0]!.metres - 620) < 30, `short way ${routes[0]!.metres}`);
  });

  test('AT NIGHT THE WAY PAST THE HOUSES COMES FIRST, even though it is longer', () => {
    const routes = islandRoutes(graph, from, to, 'walk', { night: true })!;
    assert.ok(routes[0]!.metres > 750, `first at night ${routes[0]!.metres}`);
    assert.ok(routes[0]!.facts.quietM < routes[1]!.facts.quietM);
  });

  test('the quiet stretch is reported in metres along the route', () => {
    const [short] = islandRoutes(graph, from, to, 'walk', { night: false })!;
    assert.ok(short!.facts.quietM > 450, `quiet ${short!.facts.quietM}`);
    assert.ok(short!.facts.quiet.every((q) => q.to - q.from >= 150));
  });

  test('a rider is kept off a one-way road against its direction; a walker is not', () => {
    const graphOneWay = twoWays({ oneway: '-1' }); // the bottom road runs east to west only
    const ride = islandRoutes(graphOneWay, from, to, 'ride', { night: false })!;
    assert.ok(ride.every((r) => r.metres > 750), 'rode the wrong way down a one-way road');
    const walk = islandRoutes(graphOneWay, from, to, 'walk', { night: false })!;
    assert.ok(walk.some((r) => r.metres < 700));
  });

  test('nowhere near a road is no answer, not a route into the sea', () => {
    assert.equal(islandRoutes(graph, from, ll(5000, 5000), 'walk', { night: false }), null);
  });

  test('the line runs from the traveller to the pin, joining the road at the nearest points', () => {
    const start = ll(-10, -40);
    const end = ll(610, -40);
    const [r] = islandRoutes(graph, start, end, 'walk', { night: false })!;
    const line = r!.line;
    // The traveller's own point first and the pin last: nobody starts "off route".
    assert.deepEqual(line[0], [start.lng, start.lat]);
    assert.deepEqual(line[line.length - 1], [end.lng, end.lat]);
    // Then onto the road at its nearest point.
    assert.ok(Math.abs(line[1]![1] - xy(0, 0)[1]) < 2 * M);
    // The legs to and from the road count: about 41 m each.
    assert.ok(r!.metres > 680 && r!.metres < 700, `${r!.metres}`);
    const legs = r!.maneuvers.reduce((n, m) => n + m.metres, 0);
    assert.ok(Math.abs(legs - r!.metres) < 2);
  });

  test('a point already on the road gets no leg of its own', () => {
    const [r] = islandRoutes(graph, ll(0, 0), ll(600, 0), 'walk', { night: false })!;
    assert.ok(Math.abs(r!.metres - 600) < 3, `${r!.metres}`);
  });
});

describe('the turns', () => {
  const graph = twoWays();
  const [long] = islandRoutes(graph, ll(-10, -5), ll(610, -5), 'walk', { night: true })!;
  const types = long!.maneuvers.map((m) => m.type);

  test('start, a right onto the village street, a right back to the road, arrive', () => {
    assert.deepEqual(types, ['start', 'turn-right', 'turn-right', 'arrive']);
  });

  test('a named street is named, and an unnamed one is not invented', () => {
    assert.deepEqual(long!.maneuvers[1]!.streets, ['ถนนในหมู่บ้าน']);
    assert.deepEqual(long!.maneuvers[2]!.streets, []);
  });

  test('each turn points into the line, in order, and the legs add up to the route', () => {
    const ms = long!.maneuvers;
    for (let i = 1; i < ms.length; i += 1) assert.ok(ms[i]!.beginIndex >= ms[i - 1]!.beginIndex);
    assert.equal(ms[ms.length - 1]!.beginIndex, long!.line.length - 1);
    const legs = ms.reduce((n, m) => n + m.metres, 0);
    assert.ok(Math.abs(legs - long!.metres) < 2, `${legs} vs ${long!.metres}`);
  });
});

describe('on Ko Sichang itself', () => {
  const palace = { lat: 13.1504555, lng: 100.8180568 };
  const chongKhaoKhat = { lat: 13.16246, lng: 100.80146 };
  const yaiPrik = { lat: 13.1564464, lng: 100.8075131 };

  test('the palace to Chong Khao Khat is a road route of a sensible length, walking and riding', () => {
    for (const mode of ['walk', 'ride'] as const) {
      const routes = islandRoutes(KOH_SICHANG_ROADS, palace, chongKhaoKhat, mode, { night: false });
      assert.ok(routes && routes.length >= 1, `no ${mode} route`);
      const straight = 2250;
      assert.ok(routes![0]!.metres > straight && routes![0]!.metres < straight * 2.5, `${mode} ${routes![0]!.metres} m`);
    }
  });

  test('alternatives really are other ways, not the same road twice', () => {
    const routes = islandRoutes(KOH_SICHANG_ROADS, palace, yaiPrik, 'ride', { night: false })!;
    for (let i = 1; i < routes.length; i += 1) {
      const shared = routes[i]!.edgeIds.filter((e) => routes[0]!.edgeIds.includes(e)).length;
      assert.ok(shared < routes[i]!.edgeIds.length, 'an alternative identical to the first');
    }
    assert.ok(routes.length <= 3);
  });

  test('every route says lights and signs are not surveyed, and the rider is told one-way is unknown', () => {
    const [r] = islandRoutes(KOH_SICHANG_ROADS, palace, chongKhaoKhat, 'ride', { night: false })!;
    assert.equal(r!.facts.surveyedM, 0);
    assert.equal(r!.facts.onewayKnown, false);
  });

  test('a rider is never sent up steps or along a footpath', () => {
    const routes = islandRoutes(KOH_SICHANG_ROADS, palace, chongKhaoKhat, 'ride', { night: true })!;
    for (const r of routes) {
      for (const id of r.edgeIds) assert.ok(['road', 'lane', 'track'].includes(KOH_SICHANG_ROADS.edges[id]!.kind));
    }
  });

  test('routing the whole island stays fast enough for a phone', () => {
    const t0 = performance.now();
    for (let i = 0; i < 10; i += 1) islandRoutes(KOH_SICHANG_ROADS, palace, chongKhaoKhat, 'walk', { night: i % 2 === 0 });
    assert.ok(performance.now() - t0 < 1000, 'ten routes took over a second');
  });
});

describe('which trips the phone routes itself', () => {
  test('both ends on Ko Sichang: the island graph, with the island clock deciding night', async () => {
    const { planIslandTrip } = await import('./island-routes.ts');
    const { islandHour } = await import('./greeting.ts');
    const palace = { lat: 13.1504555, lng: 100.8180568 };
    const shrine = { lat: 13.1681837, lng: 100.8066588 };
    // 12:00 UTC is 19:00 on the island: night, whatever the phone's own zone.
    assert.equal(islandHour(new Date('2026-12-22T12:00:00Z')), 19);
    const plan = planIslandTrip(palace, shrine, 'walk', new Date('2026-12-22T12:00:00Z'))!;
    assert.equal(plan.night, true);
    assert.ok(plan.routes.length >= 1);
    assert.equal(planIslandTrip(palace, shrine, 'walk', new Date('2026-12-22T03:00:00Z'))!.night, false);
  });

  test('one end on the mainland: not an island trip', async () => {
    const { planIslandTrip } = await import('./island-routes.ts');
    assert.equal(planIslandTrip({ lat: 13.1504555, lng: 100.8180568 }, { lat: 13.17, lng: 100.92 }, 'ride'), null);
  });
});
