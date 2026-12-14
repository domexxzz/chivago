/**
 * The Map tab is the map, with everything else on a sheet over it.
 *
 * The stops are pure arithmetic and tested as such; the screen tests check
 * what a person meets on opening the tab - the real map, the sheet's handle,
 * and no points card above it.
 */
import { afterEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { StyleSheet } from 'react-native';
import { MapScreen } from '../src/screens/MapScreen.tsx';
import { SamuiMap } from '../src/components/SamuiMap.tsx';
import { settleStop, sheetHeights } from '../src/screens/map/sheet.tsx';
import { mountScreen, server } from './interact.ts';
import { __setAreaForTests } from '../src/state/area.ts';

const noop = () => {};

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
  afterEach(() => { restore?.(); restore = null; });
  const mapProps = {
    layers: { beach: true, wellness: true, food: true, culture: true, nature: true },
    onToggleLayer: noop, onPlanDay: noop, onOpenPlace: noop, onOpenQuest: noop, onSeeAllQuests: noop,
    onAskConcierge: noop, onToast: noop,
  };
  const open = async (area: string) => {
    __setAreaForTests(area);
    restore = server({ 'GET /places': [], '/quests': { quests: [], progress: {} } }).restore;
    return mountScreen(h(MapScreen, mapProps));
  };

  test('Ko Sichang opens on the real map, the island one chip away', async () => {
    const ui = await open('koh-sichang');
    const maps = ui.root.findAllByType(SamuiMap);
    assert.equal(maps.length, 1, 'the real map is not what opened');
    assert.equal((maps[0]!.props as { interactive?: boolean }).interactive, true, 'the tab map cannot be panned');
    assert.ok(ui.labels().includes('The island'), 'the island is no longer on offer');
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
