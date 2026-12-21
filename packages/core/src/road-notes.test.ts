import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';

import type { IslandRoute, RouteFacts } from './island-router.ts';
import type { RoadGraph } from './island-roads.ts';
import { hazardAhead, routeLabel, routeNotes, whyFirst } from './road-notes.ts';

const facts = (over: Partial<RouteFacts> = {}): RouteFacts => ({
  sharpBends: [], steepestPct: 4, steepKnown: true, quiet: [], quietM: 0, surveyedM: 0, unlitM: 0, poorSignsM: 0, onewayKnown: false, ...over,
});
const route = (metres: number, over: Partial<RouteFacts> = {}, edgeIds: number[] = [], mode: 'walk' | 'ride' = 'walk'): IslandRoute => ({
  mode, metres, seconds: metres, line: [[0, 0], [1, 1]], maneuvers: [], edgeIds, facts: facts(over),
});
const th = (notes: { text: { th: string } }[]) => notes.map((n) => n.text.th).join(' | ');

describe('what a route says about itself', () => {
  test('a clean route says so, and still says lights and signs are not surveyed', () => {
    const notes = routeNotes(route(1200), { night: false });
    assert.match(th(notes), /ไม่มีโค้งหักศอก/);
    assert.match(th(notes), /ไม่มีทางชัน/);
    assert.match(th(notes), /ไม่มีช่วงยาวที่ไม่มีบ้านคน/);
    assert.match(th(notes), /ไฟถนนและป้ายบอกทาง.*ยังไม่ได้สำรวจ/);
    assert.equal(notes.find((n) => n.kind === 'lights')!.tone, 'unknown');
  });

  test('sharp bends are counted, and a rider is told to slow down', () => {
    const notes = routeNotes(route(1200, { sharpBends: [{ along: 100, at: [0, 0], turnDeg: 120 }, { along: 600, at: [0, 0], turnDeg: 95 }] }, [], 'ride'), { night: false });
    const bends = notes.find((n) => n.kind === 'bends')!;
    assert.equal(bends.tone, 'warn');
    assert.match(bends.text.th, /โค้งหักศอก 2 จุด/);
    assert.match(bends.text.th, /ชะลอ/);
    assert.match(bends.text.en, /2 sharp bends/);
  });

  test('steepness is a band and says it is an estimate, never an exact percentage', () => {
    const steep = routeNotes(route(1200, { steepestPct: 14 }), { night: false }).find((n) => n.kind === 'steep')!;
    const very = routeNotes(route(1200, { steepestPct: 44 }), { night: false }).find((n) => n.kind === 'steep')!;
    assert.equal(steep.tone, 'warn');
    assert.match(steep.text.th, /ชัน/);
    assert.match(very.text.th, /ชันมาก/);
    const walkVery = routeNotes(route(1200, { steepestPct: 44 }), { night: false }).find((n) => n.kind === 'steep')!;
    const rideVery = routeNotes(route(1200, { steepestPct: 44 }, [], 'ride'), { night: false }).find((n) => n.kind === 'steep')!;
    assert.match(rideVery.text.th, /เกียร์ต่ำ/);
    assert.doesNotMatch(walkVery.text.th, /เกียร์/, 'a walker has no gears');
    for (const n of [steep, very]) {
      assert.match(n.text.th, /ประมาณ/);
      assert.doesNotMatch(n.text.th, /\d+ ?%/);
    }
  });

  test('steepness nobody could measure is said to be unknown, not flat', () => {
    const steep = routeNotes(route(1200, { steepestPct: 3, steepKnown: false }), { night: false }).find((n) => n.kind === 'steep')!;
    assert.equal(steep.tone, 'unknown');
    assert.doesNotMatch(steep.text.th, /ไม่มีทางชัน/);
  });

  test('a quiet stretch is given in round metres, marked as an estimate from the map', () => {
    const q = routeNotes(route(2000, { quiet: [{ from: 300, to: 760 }], quietM: 460 }), { night: false }).find((n) => n.kind === 'quiet')!;
    assert.equal(q.tone, 'warn');
    assert.match(q.text.th, /450 ม\./);
    assert.match(q.text.th, /ประมาณจากแผนที่/);
  });

  test('at night a quiet route adds advice; a road that is lonely nearly all the way says that', () => {
    const night = routeNotes(route(2000, { quiet: [{ from: 0, to: 1500 }], quietM: 1500 }), { night: true }).find((n) => n.kind === 'quiet')!;
    assert.match(night.text.th, /เปลี่ยวเกือบทั้งทาง/);
    assert.match(night.text.th, /ไม่ควรไปคนเดียว/);
  });

  test('a rider is told one-way streets are not known yet; a walker is not bothered with it', () => {
    assert.ok(routeNotes(route(900, {}, [], 'ride'), { night: false }).some((n) => n.kind === 'oneway' && n.tone === 'unknown'));
    assert.ok(!routeNotes(route(900, {}, [], 'walk'), { night: false }).some((n) => n.kind === 'oneway'));
  });

  test('a fully surveyed route no longer says "not surveyed"', () => {
    const notes = routeNotes(route(900, { surveyedM: 900, onewayKnown: true }, [], 'ride'), { night: false });
    assert.ok(!notes.some((n) => n.tone === 'unknown'));
    assert.equal(notes.find((n) => n.kind === 'lights')!.tone, 'ok');
  });

  test('a surveyed route with a dark stretch says how long it is', () => {
    const lights = routeNotes(route(900, { surveyedM: 900, unlitM: 300, onewayKnown: true }), { night: true }).find((n) => n.kind === 'lights')!;
    assert.equal(lights.tone, 'warn');
    assert.match(lights.text.th, /ไม่มีไฟถนน.*300 ม\./);
  });
});

describe('why the first route is the one recommended', () => {
  test('one route needs no reason', () => {
    assert.equal(whyFirst([route(1000)], false), null);
  });

  test('the shortest one first is simply the quickest', () => {
    assert.match(whyFirst([route(1000), route(1400)], false)!.th, /เร็วที่สุด/);
  });

  test('a longer one first at night is longer, and has more houses along it', () => {
    const why = whyFirst([route(1440, { quietM: 0 }), route(1000, { quietM: 500 })], true)!;
    assert.match(why.th, /ไกลกว่า 450 ม\./); // 440, said as people say it
    assert.match(why.th, /บ้านคน/);
  });

  test('with no fact to point at, the reason claims nothing it cannot show', () => {
    const why = whyFirst([route(1200), route(1000)], false)!;
    assert.doesNotMatch(why.en, /wider|bigger/);
  });

  test('a longer one first with fewer hairpins says that', () => {
    const bend = { along: 1, at: [0, 0] as [number, number], turnDeg: 120 };
    const why = whyFirst([route(1200, { sharpBends: [] }, [], 'ride'), route(1000, { sharpBends: [bend, bend] }, [], 'ride')], false)!;
    assert.match(why.th, /โค้งหักศอกน้อยกว่า/);
  });
});

describe('what a route is called', () => {
  const graph: RoadGraph = {
    area: 't', source: 't', nodes: [],
    edges: [
      { a: 0, b: 1, line: [], metres: 300, kind: 'road', name: 'ถนนเสาวภา', nameEn: null, oneway: 0, bends: [], steepestPct: 0, quiet: [] },
      { a: 1, b: 2, line: [], metres: 900, kind: 'road', name: null, nameEn: null, oneway: 0, bends: [], steepestPct: 0, quiet: [] },
      { a: 2, b: 3, line: [], metres: 100, kind: 'road', name: 'ถนนตาเถา', nameEn: 'Ta Thao Rd', oneway: 0, bends: [], steepestPct: 0, quiet: [] },
    ],
  };

  test('after the named road it follows furthest', () => {
    assert.equal(routeLabel(route(1300, {}, [0, 1, 2]), graph, 0).th, 'ทางถนนเสาวภา');
  });

  test('with no named road, by its number', () => {
    assert.equal(routeLabel(route(900, {}, [1]), graph, 1).th, 'ทางที่ 2');
    assert.equal(routeLabel(route(900, {}, [1]), graph, 1).en, 'Route 2');
  });

  test('in English, the English name when OSM has one', () => {
    assert.equal(routeLabel(route(100, {}, [2]), graph, 0).en, 'Via Ta Thao Rd');
  });
});

describe('the warning before a bend', () => {
  const r = route(2000, { sharpBends: [{ along: 800, at: [0, 0], turnDeg: 140 }] }, [], 'ride');

  test('nothing while the bend is far off', () => {
    assert.equal(hazardAhead(r, 500), null);
  });

  test('inside 150 m, how far, rounded to ten, and slow down', () => {
    const w = hazardAhead(r, 683)!;
    assert.equal(w.inM, 120);
    assert.match(w.text.th, /โค้งหักศอก.*120 ม\..*ชะลอ/);
  });

  test('nothing once the bend is behind', () => {
    assert.equal(hazardAhead(r, 820), null);
  });

  test('a walker is told to watch for traffic instead', () => {
    const walk = route(2000, { sharpBends: [{ along: 800, at: [0, 0], turnDeg: 140 }] }, [], 'walk');
    assert.match(hazardAhead(walk, 700)!.text.th, /ระวังรถ/);
  });
});
