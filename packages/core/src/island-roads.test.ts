import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';

import {
  bendsOf, buildRoadGraph, kindOf, quietStretches, steepestGrade, type OsmWay,
} from './island-roads.ts';

/**
 * The island's road graph, built once from OpenStreetMap and shipped in the
 * app. These are the facts a traveller is told about a road, so each is
 * checked on a shape whose answer is known by construction.
 */

// About 1.1 m per 0.00001 degree of latitude; at 13 N a degree of longitude is ~108 km.
const M = 1 / 111_320;
const LNG = 1 / (111_320 * Math.cos((13.15 * Math.PI) / 180));
const at = (eastM: number, northM: number): [number, number] => [100.81 + eastM * LNG, 13.15 + northM * M];

describe('what kind of way a road is', () => {
  test('roads, lanes, tracks, paths and steps, from the OSM highway tag', () => {
    assert.equal(kindOf('residential'), 'road');
    assert.equal(kindOf('unclassified'), 'road');
    assert.equal(kindOf('service'), 'lane');
    assert.equal(kindOf('track'), 'track');
    assert.equal(kindOf('footway'), 'path');
    assert.equal(kindOf('path'), 'path');
    assert.equal(kindOf('steps'), 'steps');
  });

  test('anything that is not a way to travel is left out', () => {
    assert.equal(kindOf('construction'), null);
    assert.equal(kindOf('proposed'), null);
    assert.equal(kindOf(undefined), null);
  });
});

describe('bends', () => {
  test('a straight road has none', () => {
    assert.deepEqual(bendsOf([at(0, 0), at(0, 50), at(0, 100), at(0, 150)]), []);
  });

  test('a hairpin is one sharp bend, found where it is', () => {
    // North 100 m, then a tight U back south 10 m to the east.
    const line = [at(0, 0), at(0, 100), at(3, 106), at(7, 106), at(10, 100), at(10, 0)];
    const bends = bendsOf(line);
    assert.equal(bends.length, 1);
    assert.ok(bends[0]!.turnDeg >= 150, `turn ${bends[0]!.turnDeg}`);
    assert.equal(bends[0]!.sharp, true);
    assert.ok(bends[0]!.along > 95 && bends[0]!.along < 115, `along ${bends[0]!.along}`);
  });

  test('a gentle sweep over a long distance is not a dangerous bend', () => {
    // 90 degrees spread evenly over about 300 m: a radius near 200 m.
    const line: [number, number][] = [];
    for (let i = 0; i <= 18; i += 1) {
      const a = (i / 18) * (Math.PI / 2);
      line.push(at(200 - 200 * Math.cos(a), 200 * Math.sin(a)));
    }
    assert.deepEqual(bendsOf(line), []);
  });

  test('a right-angle corner on a lane is a bend, but not a hairpin', () => {
    const bends = bendsOf([at(0, 0), at(0, 60), at(60, 60)]);
    assert.equal(bends.length, 1);
    assert.ok(bends[0]!.turnDeg >= 85 && bends[0]!.turnDeg <= 95);
  });

  test('two bends far apart are two bends', () => {
    const line = [at(0, 0), at(0, 80), at(80, 80), at(80, 160)];
    assert.equal(bendsOf(line).length, 2);
  });
});

describe('the steepest part of a road', () => {
  test('flat ground is 0 %', () => {
    const line = [at(0, 0), at(0, 200)];
    assert.equal(steepestGrade(line, () => 5), 0);
  });

  test('a steady climb of 10 m in 100 m is 10 %', () => {
    const line = [at(0, 0), at(0, 200)];
    const grade = steepestGrade(line, (p) => ((p.lat - 13.15) / M) * 0.1)!;
    assert.ok(Math.abs(grade - 10) < 1, `grade ${grade}`);
  });

  test('a single bad elevation sample does not become a cliff', () => {
    const line = [at(0, 0), at(0, 200)];
    const spike = (p: { lat: number }) => (Math.abs((p.lat - 13.15) / M - 100) < 5 ? 40 : 0);
    assert.ok(steepestGrade(line, spike)! < 30, 'one needle in the DEM was read as a wall');
  });

  test('no elevation is unknown, never flat', () => {
    assert.equal(steepestGrade([at(0, 0), at(0, 200)], () => null), null);
  });

  test('a short piece of road between two junctions is still judged', () => {
    // 40 m rising 8 m: 20 %. Junctions cut steep island lanes into pieces this short.
    const rise = (p: { lat: number }) => ((p.lat - 13.15) / M) * 0.2;
    const grade = steepestGrade([at(0, 0), at(0, 40)], rise)!;
    assert.ok(grade >= 15 && grade <= 25, `${grade} %`);
  });

  test('a very short piece is measured over at least 30 m, so one cell cannot make a cliff', () => {
    const rise = (p: { lat: number }) => ((p.lat - 13.15) / M) * 0.5; // 5 m over 10 m
    assert.ok(steepestGrade([at(0, 0), at(0, 10)], rise)! <= 20);
  });
});

describe('quiet stretches', () => {
  test('a road lined with houses has none', () => {
    const line = [at(0, 0), at(0, 400)];
    const houses = Array.from({ length: 21 }, (_, i) => ({ lng: at(20, i * 20)[0], lat: at(20, i * 20)[1] }));
    assert.deepEqual(quietStretches(line, houses, []), []);
  });

  test('a long empty middle is one stretch, measured along the road', () => {
    const line = [at(0, 0), at(0, 600)];
    const houses = [at(10, 0), at(10, 40), at(10, 600)].map(([lng, lat]) => ({ lng, lat }));
    const quiet = quietStretches(line, houses, []);
    assert.equal(quiet.length, 1);
    assert.ok(quiet[0]!.from > 60 && quiet[0]!.from < 140, `from ${quiet[0]!.from}`);
    assert.ok(quiet[0]!.to > 480 && quiet[0]!.to < 560, `to ${quiet[0]!.to}`);
  });

  test('a shop counts as company too', () => {
    const line = [at(0, 0), at(0, 300)];
    const shops = [at(15, 150)].map(([lng, lat]) => ({ lng, lat }));
    const withShop = quietStretches(line, [], shops);
    const without = quietStretches(line, [], []);
    const total = (s: { from: number; to: number }[]) => s.reduce((n, x) => n + x.to - x.from, 0);
    assert.ok(total(withShop) < total(without));
  });

  test('a short gap between houses is not reported', () => {
    const line = [at(0, 0), at(0, 200)];
    const houses = [at(10, 0), at(10, 130), at(10, 200)].map(([lng, lat]) => ({ lng, lat }));
    assert.deepEqual(quietStretches(line, houses, []), []);
  });
});

/** Two roads crossing in a plus, and a lane off the east arm. */
function plus(): OsmWay[] {
  const g = (p: [number, number]) => ({ lon: p[0], lat: p[1] });
  return [
    { id: 1, nodes: [1, 2, 3], geometry: [g(at(0, -100)), g(at(0, 0)), g(at(0, 100))], tags: { highway: 'residential', name: 'ถนนเหนือใต้' } },
    { id: 2, nodes: [4, 2, 5], geometry: [g(at(-100, 0)), g(at(0, 0)), g(at(100, 0))], tags: { highway: 'residential' } },
    { id: 3, nodes: [5, 6], geometry: [g(at(100, 0)), g(at(100, 80))], tags: { highway: 'footway' } },
    // Not connected to anything: dropped, so nobody is snapped onto a road no route reaches.
    { id: 4, nodes: [7, 8], geometry: [g(at(500, 500)), g(at(560, 500))], tags: { highway: 'residential' } },
    // Not a way to travel.
    { id: 5, nodes: [2, 9], geometry: [g(at(0, 0)), g(at(-50, -50))], tags: { highway: 'proposed' } },
  ];
}

describe('the graph', () => {
  const graph = buildRoadGraph({ area: 'test', ways: plus(), buildings: [], places: [], elevationAt: () => 0 });

  test('ways are cut where they meet, and only there', () => {
    // N-S: two edges either side of node 2. E-W: two. The footway: one.
    assert.equal(graph.edges.length, 5);
    assert.equal(graph.nodes.length, 6);
  });

  test('a piece no route can reach is dropped', () => {
    assert.ok(graph.edges.every((e) => e.line.every(([lng]) => lng < at(300, 0)[0])));
  });

  test('every edge keeps its kind, its name and its length', () => {
    const named = graph.edges.filter((e) => e.name === 'ถนนเหนือใต้');
    assert.equal(named.length, 2);
    for (const e of graph.edges) assert.ok(Math.abs(e.metres - (e.kind === 'path' ? 80 : 100)) < 2, `${e.kind} ${e.metres}`);
    assert.equal(graph.edges.filter((e) => e.kind === 'path').length, 1);
  });

  test('nothing is said about lights, signs or one-way that nobody has surveyed', () => {
    for (const e of graph.edges) {
      assert.equal(e.survey, undefined);
      assert.equal(e.oneway, 0);
    }
  });

  test('an OSM oneway tag is carried, in the direction the edge is stored', () => {
    const ways = plus();
    ways[0]!.tags.oneway = 'yes';
    const g = buildRoadGraph({ area: 'test', ways, buildings: [], places: [], elevationAt: () => 0 });
    const ns = g.edges.filter((e) => e.name === 'ถนนเหนือใต้');
    assert.ok(ns.every((e) => e.oneway === 1));
  });

  test('coordinates are rounded to a size that ships, not to a size that moves the road', () => {
    for (const e of graph.edges) for (const [lng, lat] of e.line) {
      assert.equal(Math.round(lng * 1e6) / 1e6, lng);
      assert.equal(Math.round(lat * 1e6) / 1e6, lat);
    }
  });
});
