import { strict as assert } from 'node:assert';
import { afterEach, beforeEach, describe, test } from 'node:test';
import React, { createElement as h } from 'react';
import { Text } from 'react-native';
import { act } from 'react-test-renderer';

import {
  __forgetMapStylesForTests, loadRoadStyle, rememberRoadStyle, rememberedRoadStyle,
} from '../src/state/map-style.ts';
import { useMapChoice } from '../src/screens/map/use-island.ts';
import type { MapChoice } from '../src/screens/map/view-choice.tsx';
import { mount, settle } from './interact.ts';

/**
 * The map opens flat the first time, and after that on the road map somebody
 * chose last time - 2D or 3D.
 */

const kept = new Map<string, string>();
const was = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
beforeEach(() => {
  kept.clear();
  __forgetMapStylesForTests();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => { kept.set(k, v); },
      removeItem: (k: string) => { kept.delete(k); },
    },
  });
});
afterEach(() => {
  __forgetMapStylesForTests();
  if (was) Object.defineProperty(globalThis, 'localStorage', was);
  else delete (globalThis as { localStorage?: unknown }).localStorage;
});

describe('the stored road-map style', () => {
  test('a choice is kept on the device, per area', async () => {
    rememberRoadStyle('koh-sichang', 'map2d');
    __forgetMapStylesForTests(); // as after a reload
    assert.equal(await loadRoadStyle('koh-sichang'), 'map2d');
    assert.equal(await loadRoadStyle('samui'), null, 'a choice about Ko Sichang says nothing about Samui');
  });

  test('IN A BROWSER IT IS READ AT ONCE, so the map does not flash the island first', () => {
    kept.set('chivago.map-style.koh-sichang', 'map2d');
    assert.equal(rememberedRoadStyle('koh-sichang'), 'map2d');
  });

  test('forgetting it leaves nothing behind that reads as a style', async () => {
    rememberRoadStyle('koh-sichang', 'map2d');
    rememberRoadStyle('koh-sichang', null);
    __forgetMapStylesForTests();
    assert.equal(await loadRoadStyle('koh-sichang'), null);
  });

  test('anything else in the slot is ignored, not trusted', async () => {
    kept.set('chivago.map-style.koh-sichang', 'quests');
    assert.equal(rememberedRoadStyle('koh-sichang'), null);
    kept.set('chivago.map-style.koh-sichang', '<script>');
    __forgetMapStylesForTests();
    assert.equal(await loadRoadStyle('koh-sichang'), null);
  });

  test('no storage at all is not an error', () => {
    delete (globalThis as { localStorage?: unknown }).localStorage;
    assert.equal(rememberedRoadStyle('koh-sichang'), null);
    assert.doesNotThrow(() => rememberRoadStyle('koh-sichang', 'map2d'));
  });
});

/** Renders the hook and hands back what it chose, and the way to choose. */
function probe(opts: { area?: string; offline?: boolean; roadsFirst?: boolean } = {}) {
  let choose!: (c: MapChoice) => void;
  function Probe() {
    const m = useMapChoice(opts.area ?? 'koh-sichang', opts.offline ?? false, opts.roadsFirst ?? false);
    choose = m.setMapChoice;
    return h(Text, null, m.activeMapChoice);
  }
  const ui = mount(h(Probe));
  return {
    shown: () => ui.text() as MapChoice,
    choose: async (c: MapChoice) => { act(() => { choose(c); }); await settle(); },
    unmount: () => ui.unmount(),
  };
}

describe('the map tab', () => {
  test('OPENS ON 2D WHEN 2D WAS CHOSEN LAST TIME', async () => {
    const first = probe();
    assert.equal(first.shown(), 'map2d', 'nothing chosen yet: the flat map opens first');
    await first.choose('map');
    await first.choose('map2d');
    assert.equal(first.shown(), 'map2d');
    first.unmount();

    const again = probe();
    await settle();
    assert.equal(again.shown(), 'map2d');
    again.unmount();
  });

  test('the 3D road map is remembered the same way', async () => {
    const first = probe();
    await first.choose('map');
    first.unmount();
    const again = probe();
    await settle();
    assert.equal(again.shown(), 'map');
    again.unmount();
  });

  test('choosing Places forgets the road map, so the flat one opens again', async () => {
    const first = probe();
    await first.choose('map');
    await first.choose('island');
    first.unmount();
    const again = probe();
    await settle();
    assert.equal(again.shown(), 'map2d');
    again.unmount();
  });

  test('quests and the current are a look, not a home: they do not replace the remembered map', async () => {
    const first = probe();
    await first.choose('map');
    await first.choose('drift');
    await first.choose('quests');
    first.unmount();
    const again = probe();
    await settle();
    assert.equal(again.shown(), 'map');
    again.unmount();
  });

  test('WITH NO SIGNAL the photograph cannot load, so the road map opens as before', async () => {
    rememberRoadStyle('koh-sichang', 'map2d');
    const ui = probe({ offline: true });
    await settle();
    assert.equal(ui.shown(), 'map');
    ui.unmount();
  });

  test('a way being shown still opens on a road map, the remembered one', async () => {
    rememberRoadStyle('koh-sichang', 'map');
    const ui = probe({ roadsFirst: true });
    await settle();
    assert.equal(ui.shown(), 'map');
    ui.unmount();
  });

  test('an area with no island drawn is unchanged', async () => {
    rememberRoadStyle('samui', 'map2d');
    const ui = probe({ area: 'samui' });
    await settle();
    assert.equal(ui.shown(), 'map');
    ui.unmount();
  });
});

void React;
