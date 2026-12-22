/**
 * THE ROUTE PLANNER, and the line it must never cross.
 *
 * Every distance and every minute on screen comes from the router. The
 * tests that matter most here are the ones that pin what the panel does
 * when the router gives it NOTHING - because the tempting bug is to fill
 * the gap with a time worked out from a straight line, and a made-up
 * fifteen minutes on an island with one steep road is worse than silence.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { Pressable, TextInput } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import type { Route } from '@chivago/core';
import { MAX_STOPS, RoutePanel, routeSummary } from '../src/screens/map/route-panel.tsx';
import type { RoutePlanState, RouteStop } from '../src/state/route-plan.ts';
import type { ScoredPlace } from '@chivago/core';

const noop = () => {};

const texts = (tree: ReactTestRenderer): string => {
  const found: string[] = [];
  const walk = (node: unknown): void => {
    if (typeof node === 'string') { found.push(node); return; }
    if (Array.isArray(node)) { node.forEach(walk); return; }
    if (node && typeof node === 'object') walk((node as { children?: unknown }).children);
  };
  walk(tree.toJSON());
  return found.join(' | ');
};
const labels = (tree: ReactTestRenderer): string => tree.root.findAllByType(Pressable)
  .map((p) => String(p.props.accessibilityLabel)).join(' | ');
const press = (tree: ReactTestRenderer, label: RegExp) => {
  const hit = tree.root.findAllByType(Pressable).find((p) => label.test(String(p.props.accessibilityLabel)));
  assert.ok(hit, `nothing on screen matches ${label}`);
  act(() => { hit.props.onPress(); });
};

/* The fixture `map-search.test.ts` uses, so both drive the same search. */
const place = (id: string, name: string, lat: number, lng: number): ScoredPlace => ({
  id, name: { en: name, th: name }, short: name, layer: 'green', lat, lng,
  meta: '', blurb: { en: '', th: '' }, tags: [], province: 'TH-20', photo: null,
  metrics: { crowdDensity: 0, aqi: 0, safetyIndex: 0, walkability: 0 },
  healthyScore: 0, breakdown: {} as ScoredPlace['breakdown'],
} as unknown as ScoredPlace);

const PLACES = [
  place('pier', 'Ko Sichang Pier', 13.1619, 100.8086),
  place('beach', 'Tham Phang Beach', 13.1456, 100.8103),
];

const stop = (id: string, label: string, over: Partial<RouteStop> = {}): RouteStop =>
  ({ id, label, lat: 13.15, lng: 100.81, ...over });

const route = (metres: number, seconds: number): Route =>
  ({ mode: 'walk', metres, seconds, line: [[100.8, 13.1], [100.81, 13.15]] });

const plan = (over: Partial<RoutePlanState> = {}): RoutePlanState => ({
  routes: [], chosen: null, chosenIndex: 0, choose: noop,
  loading: false, failed: false, refusal: null, stopsRuleOutAlternatives: false, ...over,
});

const mount = (over: Partial<Parameters<typeof RoutePanel>[0]> = {}) => {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(h(RoutePanel, {
      stops: [], onStops: noop, mode: 'walk', onMode: noop, plan: plan(),
      places: PLACES, shops: [], here: null, onClose: noop, onNavigate: noop, ...over,
    }));
  });
  return tree;
};

describe('building the plan', () => {
  test('it says what to do when there is nothing in it yet', () => {
    assert.match(texts(mount()), /เพิ่มอย่างน้อย 2 จุด|at least two stops/);
  });

  test('STOPS ARE NUMBERED, because which one is third is the question', () => {
    const tree = mount({ stops: [stop('a', 'Pier'), stop('b', 'Beach'), stop('c', 'Museum')] });
    const said = texts(tree);
    for (const n of ['1', '2', '3']) assert.ok(said.split(' | ').includes(n), `no stop numbered ${n}`);
  });

  test('typing finds places through the map\'s own search', () => {
    const tree = mount();
    act(() => { tree.root.findByType(TextInput).props.onChangeText('tham'); });
    assert.match(labels(tree), /Tham Phang/);
  });

  test('ADDING ONE REMEMBERS WHAT IT CAME FROM', () => {
    /*
      Turn-by-turn navigates to a PLACE, not to a pair of numbers, so a stop
      that came from one has to carry its id or the handover is impossible.
    */
    let added: RouteStop[] = [];
    const tree = mount({ onStops: (next) => { added = next; } });
    act(() => { tree.root.findByType(TextInput).props.onChangeText('tham'); });
    press(tree, /Tham Phang/);
    assert.equal(added.length, 1);
    assert.equal(added[0]!.placeId, 'beach');
    assert.equal(added[0]!.lat, 13.1456);
  });

  test('a stop can be taken out', () => {
    let left: RouteStop[] = [];
    const tree = mount({ stops: [stop('a', 'Pier'), stop('b', 'Beach')], onStops: (next) => { left = next; } });
    press(tree, /เอา Pier ออก|Take Pier out/);
    assert.deepEqual(left.map((s) => s.id), ['b']);
  });

  test('MOVING A STOP IS A SWAP WITH ITS NEIGHBOUR, and the last one has nowhere to go', () => {
    let moved: RouteStop[] = [];
    const tree = mount({ stops: [stop('a', 'Pier'), stop('b', 'Beach')], onStops: (next) => { moved = next; } });
    press(tree, /เลื่อน Pier|Move Pier/);
    assert.deepEqual(moved.map((s) => s.id), ['b', 'a']);
    assert.doesNotMatch(labels(tree), /เลื่อน Beach|Move Beach/, 'the last stop offers a move it cannot make');
  });

  test('a full plan says so instead of silently ignoring the next one', () => {
    const stops = Array.from({ length: MAX_STOPS }, (_, i) => stop(`s${i}`, `Stop ${i}`));
    const tree = mount({ stops });
    assert.match(texts(tree), new RegExp(`${MAX_STOPS}`));
    assert.equal(tree.root.findAllByType(TextInput).length, 0, 'it still invites a stop it will drop');
  });

  test('walking and riding are both offered, and the chosen one is marked', () => {
    const tree = mount({ mode: 'ride' });
    const ride = tree.root.findAllByType(Pressable).find((p) => /นั่งรถ|Riding/.test(String(p.props.accessibilityLabel)));
    assert.equal(ride?.props.accessibilityState.selected, true);
  });
});

describe('WHAT THE ROUTER SAID, AND NOTHING ELSE', () => {
  const TWO = [stop('a', 'Pier', { placeId: 'pier' }), stop('b', 'Beach', { placeId: 'beach' })];

  test('NOTHING IS TIMED UNTIL THE ROUTER ANSWERS', () => {
    // The tempting bug is a time worked out from the straight line.
    const tree = mount({ stops: TWO, plan: plan({ loading: true }) });
    assert.match(texts(tree), /กำลังถามเส้นทาง|Asking the router/);
    assert.doesNotMatch(texts(tree), /นาที|min\b/);
  });

  test('a refusal says the thing the traveller can act on', () => {
    const far = mount({ stops: TWO, plan: plan({ failed: true, refusal: 'too-far' }) });
    assert.match(texts(far), /ไกลเกิน|Too far/);
    assert.match(texts(far), /นั่งรถ|riding/i, 'it does not say which mode would answer');
    const none = mount({ stops: TWO, plan: plan({ failed: true, refusal: 'no-path' }) });
    assert.match(texts(none), /ไม่มีถนน|No road/);
  });

  test('each route is offered with its own time and length', () => {
    const routes = [route(2282, 1500), route(2386, 1600)];
    const tree = mount({ stops: TWO, plan: plan({ routes, chosen: routes[0]!, chosenIndex: 0 }) });
    assert.match(texts(tree), /2\.3 (กม\.|km)/);
    assert.match(texts(tree), /2\.4 (กม\.|km)/);
  });

  test('THE FIRST IS THE ROUTER\'S OWN CHOICE, and is named as such', () => {
    const routes = [route(2282, 1500), route(2386, 1600)];
    const tree = mount({ stops: TWO, plan: plan({ routes, chosen: routes[0]!, chosenIndex: 0 }) });
    assert.match(texts(tree), /แนะนำ|SUGGESTED/);
    assert.match(texts(tree), /อีกเส้นทาง|ANOTHER WAY/);
  });

  test('picking another one reports which', () => {
    const routes = [route(2282, 1500), route(2386, 1600)];
    const picked: number[] = [];
    const tree = mount({
      stops: TWO,
      plan: plan({ routes, chosen: routes[0]!, chosenIndex: 0, choose: (i) => picked.push(i) }),
    });
    press(tree, /อีกเส้นทาง|Another way/);
    assert.deepEqual(picked, [1]);
  });

  test('AN EMPTY LIST OF ALTERNATIVES IS EXPLAINED, NOT LEFT LOOKING LIKE A FAULT', () => {
    /*
      Valhalla returns no alternates for a route with a stop in it. Shown
      as a bare single result, that reads as the router having failed to
      find others.
    */
    const routes = [route(2444, 1700)];
    const tree = mount({
      stops: [...TWO, stop('c', 'Museum')],
      plan: plan({ routes, chosen: routes[0]!, stopsRuleOutAlternatives: true }),
    });
    assert.match(texts(tree), /มีจุดแวะมีทางเดียว|with stops has one way/);
  });

  test('a short route is said in metres, a long one in kilometres', () => {
    assert.match(routeSummary(route(420, 300)), /420 (ม\.|m)\b/);
    assert.match(routeSummary(route(2282, 1500)), /2\.3 (กม\.|km)/);
  });
});

describe('handing over to turn-by-turn', () => {
  test('it offers to start navigating to the first stop', () => {
    const routes = [route(2282, 1500)];
    const started: RouteStop[] = [];
    const stops = [stop('a', 'Pier', { placeId: 'pier' }), stop('b', 'Beach', { placeId: 'beach' })];
    const tree = mount({
      stops, plan: plan({ routes, chosen: routes[0]! }), onNavigate: (s) => started.push(s),
    });
    press(tree, /นำทางไปยัง Pier|navigating to Pier/);
    assert.deepEqual(started.map((s) => s.id), ['a']);
  });

  test('A PASTED COORDINATE IS NOT SOMETHING THIS APP CAN NAVIGATE TO', () => {
    /*
      Turn-by-turn goes to a place or a shop. A bare point has neither, so
      the button is not drawn rather than drawn and dead.
    */
    const routes = [route(2282, 1500)];
    const tree = mount({
      stops: [stop('a', '13.15, 100.81'), stop('b', 'Beach', { placeId: 'beach' })],
      plan: plan({ routes, chosen: routes[0]! }),
    });
    assert.doesNotMatch(labels(tree), /นำทางไป|navigating to/);
  });

  test('and closing it gives the map back', () => {
    const closed: true[] = [];
    press(mount({ onClose: () => closed.push(true) }), /ปิดการวางเส้นทาง|Close the route planner/);
    assert.equal(closed.length, 1);
  });
});
