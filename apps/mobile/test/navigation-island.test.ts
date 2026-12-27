/**
 * The navigator on the drawn island.
 *
 * On Ko Sichang turn-by-turn runs over the same Blender island as "Map 3D".
 * The page's program is a string no typechecker sees, so what can be checked
 * here is checked here: that it parses, that every instruction the screen
 * sends arrives as metres on the island, that a fix never rebuilds the page,
 * and that the road map steps in when the island cannot be drawn.
 */

import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';
import { createElement as h, createRef } from 'react';
import { Platform } from 'react-native';
import { act } from 'react-test-renderer';

import { IslandFrame } from '../src/components/IslandFrame.tsx';
import { NavigationIsland } from '../src/components/NavigationIsland.tsx';
import { NavigationMap, type NavigationMapHandle } from '../src/components/NavigationMap.tsx';
import { NavigationMapView } from '../src/components/NavigationMapView.tsx';
import { fromIsland, toIsland } from '../src/components/island-metres.ts';
import { islandCommand, islandRoads, metresPerPixel, readIslandEvent } from '../src/components/navigation-island.ts';
import { navigationPage } from '../src/components/navigation-island-page.ts';
import { pointsFeature } from '../src/components/navigation-layers.ts';
import { mount } from './interact.ts';
import { WebView } from './stubs/webview.mjs';

const PIER = { lng: 100.8096, lat: 13.1599 };
const BEACH = { lng: 100.8069, lat: 13.1441 };
const PAD = { top: 300, bottom: 150, left: 30, right: 30 };
const near = (a: number, b: number, within: number, what?: string) =>
  assert.ok(Math.abs(a - b) <= within, `${what ?? 'value'}: ${a} is not within ${within} of ${b}`);

describe('from the globe to the island, and back', () => {
  test('a point goes to the island and comes home to the same spot', () => {
    for (const at of [PIER, BEACH]) {
      const [x, z] = toIsland('koh-sichang', at.lng, at.lat)!;
      const back = fromIsland('koh-sichang', x, z)!;
      near(back.lng, at.lng, 1e-9);
      near(back.lat, at.lat, 1e-9);
    }
    assert.equal(fromIsland('nowhere', 0, 0), null);
  });

  test('the route arrives in metres, split at the traveller, with its marks', () => {
    const line: [number, number][] = [[PIER.lng, PIER.lat], [BEACH.lng, BEACH.lat]];
    const m = islandCommand('koh-sichang', {
      type: 'SET_ROUTE', remaining: line, travelled: [],
      points: pointsFeature([PIER], BEACH, PIER),
    }) as { type: string; ahead: number[][]; behind: number[][]; marks: { kind: string; x: number; z: number }[] };
    assert.equal(m.type, 'route');
    assert.deepEqual(m.ahead, line.map(([lng, lat]) => toIsland('koh-sichang', lng, lat)));
    assert.deepEqual(m.behind, []);
    assert.deepEqual(m.marks.map((mark) => mark.kind), ['maneuver', 'origin', 'destination']);
    // South of the pier, which on the island is a larger z.
    assert.ok(m.ahead[1]![1]! > m.ahead[0]![1]!);
  });

  test('a mark that is not a point is left out rather than drawn at the middle of the island', () => {
    const m = islandCommand('koh-sichang', {
      type: 'SET_ROUTE', remaining: [], travelled: [],
      points: { features: [{ properties: { kind: 'origin' }, geometry: { coordinates: ['a', 1] } }, null, { geometry: null }] },
    }) as { marks: unknown[] };
    assert.deepEqual(m.marks, []);
  });

  test('the following camera is a third further back than on the road map, at every speed', () => {
    const m = islandCommand('koh-sichang', {
      type: 'CAMERA', centre: [PIER.lng, PIER.lat], bearing: 90, zoom: 17.6, pitch: 52, duration: 900, padding: PAD,
    }) as { perPx: number; tilt: number; bearing: number; ms: number };
    near(m.perPx, metresPerPixel(17.6, PIER.lat) * 1.35, 1e-9);
    near(m.perPx, 0.52, 0.01, 'metres to a pixel at walking zoom');
    assert.equal(m.tilt, 38, 'measured up from the ground here, down from overhead there');
    assert.equal(m.bearing, 90);
    assert.equal(m.ms, 900);
  });

  test('the ring is only sent when the fix is bad enough to say so', () => {
    const fix = { type: 'UPDATE_POSITION' as const, ...PIER, bearing: 10 };
    assert.equal((islandCommand('koh-sichang', { ...fix, accuracyM: 8 }) as { ring: number }).ring, 0);
    assert.equal((islandCommand('koh-sichang', { ...fix, accuracyM: 60 }) as { ring: number }).ring, 60);
    assert.equal((islandCommand('koh-sichang', { ...fix, accuracyM: null }) as { ring: number }).ring, 0);
  });

  test('every road of the island is there to be drawn, wider for a car than for feet', () => {
    const roads = islandRoads('koh-sichang');
    assert.ok(roads.length > 250);
    assert.ok(roads.every((r) => r.line.length > 1 && r.line.flat().every(Number.isFinite)));
    assert.ok(new Set(roads.map((r) => r.half)).size >= 3);
    assert.deepEqual(islandRoads('samui'), []);
  });

  test('the whole route is framed by its own corners', () => {
    const m = islandCommand('koh-sichang', {
      type: 'FIT', bounds: [[BEACH.lng, BEACH.lat], [PIER.lng, PIER.lat]], padding: PAD,
    }) as { corners: number[][] };
    assert.equal(m.corners.length, 4);
    assert.ok(m.corners.every((c) => c.every(Number.isFinite)));
  });

  test('planned from the mainland, it is the island that fills the screen and not the sea', () => {
    const wide = (east: number) => {
      const m = islandCommand('koh-sichang', { type: 'FIT', bounds: [[PIER.lng, 13.12], [east, PIER.lat]], padding: PAD });
      const xs = (m as { corners: number[][] }).corners.map((c) => c[0]!);
      return Math.max(...xs) - Math.min(...xs);
    };
    assert.ok(wide(100.93) < 4_000, 'Si Racha is ten kilometres off');
    assert.equal(wide(100.93), wide(100.5018 + 1), 'and further away changes nothing');
  });
});

describe('a traveller who is not on the island yet', () => {
  const follow = (lng: number, lat: number) => islandCommand('koh-sichang', {
    type: 'CAMERA', centre: [lng, lat], bearing: 40, zoom: 17, pitch: 55, duration: 900, padding: PAD,
  });

  test('is shown the island they are heading for, not the empty water they are on', () => {
    const fromSiRacha = follow(100.925, 13.175) as { type: string; corners: number[][]; padding: object };
    assert.equal(fromSiRacha.type, 'fit');
    assert.equal(fromSiRacha.corners.length, 4);
    assert.deepEqual(fromSiRacha.padding, PAD);
    assert.deepEqual(follow(100.95, 13.18), fromSiRacha, 'and it holds still while the ferry moves');
  });

  test('and is followed from the pier on', () => {
    assert.equal(follow(PIER.lng, PIER.lat)?.type, 'camera');
  });
});

describe('what the page may say back', () => {
  test('a tap comes back as a place on the globe', () => {
    const [x, z] = toIsland('koh-sichang', PIER.lng, PIER.lat)!;
    const event = readIslandEvent('koh-sichang', JSON.stringify({ type: 'press', x, z }));
    assert.equal(event?.type, 'press');
    near((event as { lat: number }).lat, PIER.lat, 1e-9);
  });

  test('anything else is nothing', () => {
    for (const raw of ['', 'not json', '{"type":"other"}', '{"type":"press","x":"1","z":2}', 'null', '7']) {
      assert.equal(readIslandEvent('koh-sichang', raw), null, raw);
    }
  });
});

describe('the page', () => {
  const page = navigationPage('koh-sichang', '');
  const program = page.slice(page.indexOf('<script type="module">') + 22, page.lastIndexOf('</script>'));

  test('its program is a program', () => {
    // eslint-disable-next-line no-new-func
    assert.doesNotThrow(() => new Function('THREE', program.replace(/^\s*import .*$/m, '')));
  });

  test('credit is on the map itself', () => {
    assert.match(page, /© OpenStreetMap contributors/);
  });

  test('it gives up out loud when the island does not arrive, and is drawn only when something changes', () => {
    assert.match(page, /if \(!window\.__drawn\)/);
    assert.match(page, /window\.__drawn = true/);
    assert.match(page, /if \(asked \|\| !island\) return;/);
  });
});

describe('which map the navigator runs on', () => {
  const heard: string[] = [];
  afterEach(() => { heard.length = 0; });
  const say = (ui: { root: { findByType: (t: unknown) => { props: { onMessage: (raw: string) => void } } } }, message: unknown) =>
    act(async () => { ui.root.findByType(IslandFrame).props.onMessage(JSON.stringify(message)); });

  test('a trip on Ko Sichang runs on the island, and anywhere else on the road map', () => {
    const here = mount(h(NavigationMap, { centre: BEACH }));
    assert.equal(here.root.findAllByType(NavigationIsland).length, 1);
    here.unmount();
    const samui = mount(h(NavigationMap, { centre: { lat: 9.5, lng: 100 } }));
    assert.equal(samui.root.findAllByType(NavigationIsland).length, 0);
    assert.equal(samui.root.findAllByType(NavigationMapView).length, 1);
    samui.unmount();
  });

  test('AN ISLAND THAT CANNOT BE DRAWN COSTS THE PICTURE, NOT THE TRIP', async () => {
    const ui = mount(h(NavigationMap, { centre: BEACH, onFailed: () => heard.push('failed') }));
    await say(ui, { type: 'error', why: 'land.glb 404' });
    assert.equal(ui.root.findAllByType(NavigationIsland).length, 0);
    assert.equal(ui.root.findAllByType(NavigationMapView).length, 1);
    assert.deepEqual(heard, [], 'the screen is only told when there is no map at all');
    ui.unmount();
  });

  test('A PAGE THE PHONE THREW AWAY IS AN ISLAND THAT CANNOT BE DRAWN', async () => {
    const platform = Platform as { OS: string };
    const real = platform.OS;
    platform.OS = 'ios';
    try {
      for (const gone of ['onRenderProcessGone', 'onContentProcessDidTerminate', 'onError'] as const) {
        const said: string[] = [];
        const ui = mount(h(NavigationIsland, { centre: BEACH, onFailed: (why: string) => said.push(why) }));
        const page = ui.root.findByType(WebView);
        await act(async () => { (page.props as Record<string, () => void>)[gone]!(); });
        assert.equal(said.length, 1, `${gone} was not heard`);
        ui.unmount();
      }
    } finally { platform.OS = real; }
  });

  test('ready, a drag and a tap reach the screen', async () => {
    const ui = mount(h(NavigationMap, {
      centre: BEACH,
      onReady: () => heard.push('ready'),
      onUserMovedMap: () => heard.push('moved'),
      onPressCoordinate: () => heard.push('press'),
    }));
    await say(ui, { type: 'ready' });
    await say(ui, { type: 'moved' });
    await say(ui, { type: 'press', x: 0, z: 0 });
    assert.deepEqual(heard, ['ready', 'moved', 'press']);
    ui.unmount();
  });

  test('A FIX DOES NOT RELOAD THE ISLAND', async () => {
    const map = createRef<NavigationMapHandle>();
    const props = { centre: BEACH, handleRef: map };
    const ui = mount(h(NavigationMap, props));
    await say(ui, { type: 'ready' });
    const html = () => ui.root.findByType(IslandFrame).props.html as string;
    const first = html();
    await act(async () => {
      map.current!.send({ type: 'UPDATE_POSITION', ...PIER, bearing: 0, accuracyM: 8 });
      map.current!.send({ type: 'CAMERA', centre: [PIER.lng, PIER.lat], bearing: 0, zoom: 17, pitch: 50, duration: 0, padding: PAD });
    });
    assert.equal(html(), first);
    ui.unmount();
  });
});
