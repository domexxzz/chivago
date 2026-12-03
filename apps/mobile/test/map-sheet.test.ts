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
