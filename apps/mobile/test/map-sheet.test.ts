/**
 * The Map tab is the map, with everything else on a sheet over it.
 *
 * The stops are pure arithmetic and tested as such; the screen tests check
 * what a person meets on opening the tab - the real map, the sheet's handle,
 * and no points card above it.
 */
import { readFileSync } from 'node:fs';
import { after, afterEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { StyleSheet } from 'react-native';
import { act } from 'react-test-renderer';
import { MapScreen } from '../src/screens/MapScreen.tsx';
import { SamuiMap } from '../src/components/SamuiMap.tsx';
import { IslandDiorama } from '../src/components/IslandDiorama.tsx';
import { settleStop, sheetHeights, SPARKS_FOOT } from '../src/screens/map/sheet.tsx';
import { CLIPS_DOOR_RISE } from '../src/components/ClipsDoor.tsx';
import { mountScreen, server } from './interact.ts';
import { chooseMapStyle } from './choose-map-style.ts';
import { __setAreaForTests } from '../src/state/area.ts';
import { __forgetMapStylesForTests } from '../src/state/map-style.ts';

const noop = () => {};
const MAP_SCREEN_SOURCE = readFileSync(new URL('../src/screens/MapScreen.tsx', import.meta.url), 'utf8');
const MAP_ASIDE_SOURCE = readFileSync(new URL('../src/screens/map/side-panel.tsx', import.meta.url), 'utf8');

// The island listens for its page's messages on mount, and this harness has no window.
const hadWindow = 'window' in globalThis;
if (!hadWindow) (globalThis as { window?: unknown }).window = { addEventListener: noop, removeEventListener: noop };
after(() => { if (!hadWindow) delete (globalThis as { window?: unknown }).window; });

describe('the sheet stops', () => {
  test('peek fits its header, half is under half the screen, full clears the bar', () => {
    const h844 = sheetHeights(844, 80, 110);
    assert.equal(h844.peek, 22 + 80);
    assert.equal(h844.half, Math.round(844 * 0.45));
    assert.equal(h844.full, 844 - 110);
    assert.ok(h844.peek < h844.half && h844.half < h844.full);
  });

  test('a short header still peeks far enough to grab', () => {
    assert.equal(sheetHeights(844, 10, 110).peek, 88);
  });

  test('under the raised Sparks button the peek grows by what the button covers, so the card stays above it', () => {
    const plain = sheetHeights(844, 80, 110);
    const footed = sheetHeights(844, 80, 110, CLIPS_DOOR_RISE);
    assert.equal(footed.peek, plain.peek + CLIPS_DOOR_RISE);
    assert.equal(sheetHeights(844, 10, 110, CLIPS_DOOR_RISE).peek, 88 + CLIPS_DOOR_RISE);
    assert.equal(footed.full, plain.full);
    assert.equal(SPARKS_FOOT, CLIPS_DOOR_RISE);
    // Through `MapAside`, which is where the sheet is drawn: a break at either step loses the room.
    assert.match(MAP_SCREEN_SOURCE, /<MapAside[\s\S]*?foot=\{SPARKS_FOOT\}/);
    assert.match(MAP_ASIDE_SOURCE, /<MapSheet[\s\S]*?foot=\{props\.foot\}/);
  });

  test('a tall pin card never pushes peek past full', () => {
    const tiny = sheetHeights(300, 400, 40);
    assert.ok(tiny.peek <= tiny.full && tiny.half <= tiny.full);
  });

  test('a slow release settles on the nearest stop', () => {
    const stops = sheetHeights(844, 60, 110);
    assert.equal(settleStop(stops.half + 20, 0, stops), 'half');
    assert.equal(settleStop(stops.peek + 10, 0, stops), 'peek');
    assert.equal(settleStop(stops.full - 5, 0, stops), 'full');
  });

  test('a flick carries on past the nearest stop in its direction', () => {
    const stops = sheetHeights(844, 60, 110);
    // Just above half, flicked up: full, not back to half.
    assert.equal(settleStop(stops.half + 10, -1.2, stops), 'full');
    // Just below half, flicked down: peek.
    assert.equal(settleStop(stops.half - 10, 1.2, stops), 'peek');
  });
});

describe('the Map tab opens on the map', () => {
  let restore: null | (() => void) = null;
  // The map now remembers the road map chosen last; each test starts as a first visit.
  afterEach(() => { restore?.(); restore = null; __forgetMapStylesForTests(); });
  const mapProps = {
    layers: { beach: true, wellness: true, food: true, culture: true, nature: true },
    onToggleLayer: noop, onPlanDay: noop, onOpenPlace: noop, onOpenQuest: noop, onSeeAllQuests: noop,
    onAskConcierge: noop, onToast: noop,
  };
  const quest = {
    id: 'q-sg-explorer', code: 'SG-01', name: { en: 'Sichang Explorer', th: 'นักสำรวจ' }, where: { en: 'Palace', th: 'พระราชวัง' },
    duration: { en: '45 min', th: '45 นาที' }, rewardPoints: 0, rewardExp: 150, rewardCurrency: 'trip',
    host: { name: 'h' }, kind: 'today', lat: 13.14909, lng: 100.81844, geofenceRadiusM: 120,
  };
  const open = async (area: string, more: Record<string, unknown> = {}) => {
    __setAreaForTests(area);
    restore = server({ 'GET /places': [], '/quests': { quests: [quest], progress: {} } }).restore;
    return mountScreen(h(MapScreen, { ...mapProps, ...more } as never));
  };
  type Drawn = { kind: string; pins: { id: string }[]; onFail: () => void };
  const island = (ui: Awaited<ReturnType<typeof open>>) => ui.root.findAllByType(IslandDiorama).map((n) => n.props as unknown as Drawn);
  const roads = (ui: Awaited<ReturnType<typeof open>>) =>
    ui.root.findAllByType(SamuiMap).map((n) => n.props as unknown as { interactive?: boolean; quests: unknown[] });

  test('KO SICHANG OPENS ON THE FLAT MAP, NOT THE ISLAND DRAWING', async () => {
    /*
      It opened on the island, and before that on the road map. The style menu
      now offers the two road maps alone, so the flat one is what a traveller
      meets; the island is still drawn, just no longer first. The next test
      is the one that still asks what it draws.
    */
    const ui = await open('koh-sichang');
    assert.equal(island(ui).length, 0, 'the drawing must not be what loads');
    assert.equal(roads(ui).length, 1, 'the map that loads is a MapLibre one');
    ui.unmount();
  });

  test('and the island, when it is chosen, carries places and no quest', async () => {
    const ui = await open('koh-sichang');
    await chooseMapStyle(ui, 'island');
    assert.equal(island(ui)[0]?.kind, 'places');
    assert.ok(!ui.labels().some((l) => /Sichang Explorer/.test(l)), 'a quest is mixed in with the places');
    ui.unmount();
  });

  test('quests have the island to themselves, and open from the list under it', async () => {
    const opened: string[] = [];
    const ui = await open('koh-sichang', { onOpenQuest: (id: string) => opened.push(id) });
    await chooseMapStyle(ui, 'quests');
    assert.equal(island(ui)[0]?.kind, 'quests');
    assert.deepEqual(island(ui)[0]?.pins.map((p) => p.id), ['q-sg-explorer']);
    await ui.press('Sichang Explorer, +150 XP');
    assert.deepEqual(opened, ['q-sg-explorer']);
    ui.unmount();
  });

  test('a quest pin tapped on the full-screen island shows its quests', async () => {
    const ui = await open('koh-sichang');
    await chooseMapStyle(ui, 'quests');
    await ui.press('Expand map');
    const reward = () => ui.labels().filter((l) => l === 'Sichang Explorer, +150 XP').length;
    const before = reward();
    await act(async () => {
      (island(ui).at(-1) as unknown as { onSelect: (id: string) => void }).onSelect('q-sg-explorer');
    });
    // The list's row, plus one in the sheet's header and one on the full-screen
    // map. A ratio, because the harness reports each row at several depths.
    assert.equal(reward() / before, 3);
    ui.unmount();
  });

  test('MAP 3D IS THE ISLAND MADE IN BLENDER, with places on it and no quest', async () => {
    const ui = await open('koh-sichang');
    // Two presses: the styles live behind one menu now.
    await ui.press(/^Map style/);
    await ui.press('The island in three dimensions');
    assert.equal(island(ui).length, 1, 'the 3D map is still the tilted road map');
    assert.equal(island(ui)[0]?.kind, 'places');
    assert.equal(roads(ui).length, 0);
    ui.unmount();
  });

  test('a 3D island that cannot be drawn gives way to the road map, which can be panned and carries no quests', async () => {
    const ui = await open('koh-sichang');
    await chooseMapStyle(ui, 'map');
    await act(async () => { island(ui)[0]!.onFail(); });
    assert.equal(island(ui).length, 0);
    assert.equal(roads(ui)[0]?.interactive, true, 'the tab map cannot be panned');
    assert.deepEqual(roads(ui)[0]?.quests, []);
    // One slow minute is not the whole visit: asking for 3D again tries again.
    await chooseMapStyle(ui, 'map');
    assert.equal(island(ui).length, 1);
    ui.unmount();
  });

  test('the 2D photograph carries the island\'s quests and its bins, which the 3D map leaves out', async () => {
    type Flat = { satellite2D?: boolean; quests: { id: string }[]; shops: { id: string }[] };
    const flat = (ui: Awaited<ReturnType<typeof open>>) => roads(ui)[0] as unknown as Flat;
    const ui = await open('koh-sichang');
    // The 3D road map, which is what stands in when the island cannot be drawn.
    await chooseMapStyle(ui, 'map');
    await act(async () => { island(ui)[0]!.onFail(); });
    const bins3d = flat(ui).shops.length;
    await ui.press(/^Map style/);
    await ui.press('Road map, flat, over satellite imagery');
    assert.equal(flat(ui).satellite2D, true);
    assert.deepEqual(flat(ui).quests.map((q) => q.id), ['q-sg-explorer']);
    assert.ok(flat(ui).shops.length > bins3d, 'the drop-off bins are not on the 2D map');
    ui.unmount();
  });

  test('an island that cannot be drawn gives way to the road map', async () => {
    const ui = await open('koh-sichang');
    // Asked for first: the island is no longer what opens, so there is nothing
    // to fail until somebody chooses it.
    await chooseMapStyle(ui, 'island');
    await act(async () => { island(ui)[0]!.onFail(); });
    assert.equal(roads(ui).length, 1);
    assert.equal(island(ui).length, 0);
    // And asking for it again tries again, then gives way again.
    await chooseMapStyle(ui, 'island');
    assert.equal(island(ui).length, 1);
    await act(async () => { island(ui)[0]!.onFail(); });
    assert.equal(island(ui).length, 0);
    ui.unmount();
  });

  test('a way to somewhere opens on the map that has roads', async () => {
    const ui = await open('koh-sichang', { wayTo: { id: 'sc-pier', name: { en: 'Pier', th: 'ท่า' }, lat: 13.16, lng: 100.81, tags: [] } });
    assert.equal(roads(ui).length, 1);
    ui.unmount();
  });

  test('the sheet has a handle a screen reader can work', async () => {
    const ui = await open('samui');
    assert.ok(ui.labels().some((l) => /Show more of the list/.test(l)), 'no handle to raise the sheet');
    await ui.press('Show more of the list');
    ui.unmount();
  });

  test('no points card sits over the map', async () => {
    const ui = await open('samui');
    assert.doesNotMatch(ui.labels().join(' | '), /Verified by a host|Earned as you explore/);
    ui.unmount();
  });
});

describe('the sheet cannot push the page past the screen', () => {
  /*
    The sheet is laid out at `full` and slid down by a transform, so at
    `peek` roughly 500px of it hangs below the frame. A transform does not
    shrink a box: on the web an unclipped frame grows the document, the whole
    app scrolls, and the tab bar - which is an ordinary row at the foot of the
    shell, not pinned - rides up into the middle of the list. Reported from a
    phone on chivargo.com: document 1289px tall against an 852px viewport.

    Every assertion here is about the box the sheet hangs out of, because
    that is the only place the clip can go: the sheet itself must keep its
    full height for the transform to have anything to slide.
  */
  let restore: null | (() => void) = null;
  afterEach(() => { restore?.(); restore = null; });

  const styleOf = (node: { props: { style?: unknown } }) =>
    StyleSheet.flatten(node.props.style as never) as Record<string, unknown> | undefined;

  test('what hangs below the frame is clipped, so the document stays one screen tall', async () => {
    __setAreaForTests('samui');
    restore = server({ 'GET /places': [], '/quests': { quests: [], progress: {} } }).restore;
    const ui = await mountScreen(h(MapScreen, {
      layers: { beach: true, wellness: true, food: true, culture: true, nature: true },
      onToggleLayer: noop, onPlanDay: noop, onOpenPlace: noop, onOpenQuest: noop, onSeeAllQuests: noop,
      onAskConcierge: noop, onToast: noop,
    }));

    const sheet = ui.root.findAll((n) => {
      const s = styleOf(n);
      return !!s && s.position === 'absolute' && s.bottom === 0 && s.borderTopLeftRadius === 22;
    })[0];
    assert.ok(sheet, 'could not find the sheet over the map');

    // Everything between the sheet and the screen's own root. Any one of them
    // clipping is enough - they all contain the sheet - and which one is
    // free to move, so the walk collects them all rather than picking one.
    const screen = ui.root.findByType(MapScreen);
    const chain: (Record<string, unknown> | undefined)[] = [];
    for (let node = sheet.parent; node && node !== screen; node = node.parent) chain.push(styleOf(node));
    assert.ok(chain.length > 0, 'the sheet has no ancestor inside the screen to be clipped by');
    assert.ok(
      chain.some((s) => s?.overflow === 'hidden'),
      'nothing around the slid sheet clips, so the whole app scrolls and the tab bar lands mid-list',
    );
    ui.unmount();
  });

  test('there really is something hanging out of it to clip', () => {
    // If peek ever came to equal full the test above would be guarding
    // nothing, and the clip could be dropped without a failure.
    const stops = sheetHeights(852, 80, 110);
    assert.ok(stops.full - stops.peek > 200, `only ${stops.full - stops.peek}px hangs below the frame`);
  });
});
