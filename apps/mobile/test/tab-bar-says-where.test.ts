/**
 * The tab bar says where you are.
 *
 * Found in the UX review (item 1): open "Stays & tours" from Home and the tab
 * bar lit Map. Each screen had one owning tab, fixed, and `stays` was given
 * Map because the first door to it was in the trip planner. It has more doors
 * than that now, and so do a place, a business, the trip and the navigator:
 * Home, Map, the game layer, Local Picks and the concierge all open them.
 *
 * Those five now light the tab they were opened FROM. A tap on that tab then
 * goes back where the reader came from, not to a tab they never touched.
 */

import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';
import { createElement as h } from 'react';
import { act } from 'react-test-renderer';
import { useNav, type Nav } from '../src/state/store.tsx';
import type { ScreenKey } from '../src/state/store.tsx';
import { mountScreen } from './interact.ts';
import { NavigationRail } from '../src/components/Shell.tsx';
import { TabBar } from '../src/components/TabBar.tsx';

/** A navigator that starts on `start` and has had `then` pushed onto it, in order. */
async function navAfter(start: ScreenKey, ...then: ScreenKey[]) {
  let nav!: Nav;
  function Harness() { nav = useNav(start); return null; }
  const ui = await mountScreen(h(Harness));
  for (const screen of then) act(() => nav.push(screen));
  return { nav: () => nav, unmount: ui.unmount };
}

describe('a screen opened from more than one tab lights the one it came from', () => {
  test('Stays & tours opened from Home lights Home, not Map (the review’s finding)', async () => {
    const ui = await navAfter('home', 'stays');
    assert.equal(ui.nav().activeTab, 'home');
    ui.unmount();
  });

  test('Stays & tours opened from the trip planner on the Map still lights Map', async () => {
    const ui = await navAfter('map', 'trip', 'stays');
    assert.equal(ui.nav().activeTab, 'map');
    ui.unmount();
  });

  for (const [opener, tab] of [['home', 'home'], ['map', 'map'], ['adventure', 'game'], ['companion', 'game'], ['concierge', 'home']] as const) {
    test(`a place opened from ${opener} lights ${tab}`, async () => {
      const ui = await navAfter(opener, 'place');
      assert.equal(ui.nav().activeTab, tab);
      ui.unmount();
    });
  }

  test('a business opened from Home lights Home', async () => {
    const ui = await navAfter('home', 'shop');
    assert.equal(ui.nav().activeTab, 'home');
    ui.unmount();
  });

  test('the navigator opened from a place opened from Home still lights Home', async () => {
    const ui = await navAfter('home', 'place', 'navigate');
    assert.equal(ui.nav().activeTab, 'home');
    ui.unmount();
  });

  test('back out again and the opener’s tab is still the one lit', async () => {
    const ui = await navAfter('home', 'stays', 'place');
    act(() => ui.nav().pop());
    assert.equal(ui.nav().screen, 'stays');
    assert.equal(ui.nav().activeTab, 'home');
    ui.unmount();
  });
});

describe('Local Picks keeps its own tab lit behind what it opens', () => {
  test('a business opened from Local Picks says Local Picks owns the tab bar', async () => {
    const ui = await navAfter('localPicks', 'shop');
    assert.equal(ui.nav().tabOwner, 'localPicks', 'the Local Picks tab goes dark under its own business page');
    ui.unmount();
  });

  test('Local Picks itself owns it too', async () => {
    const ui = await navAfter('localPicks');
    assert.equal(ui.nav().tabOwner, 'localPicks');
    ui.unmount();
  });
});

describe('screens with one home keep it', () => {
  test('the map is the Map tab, the quests are the Game tab, the wallet is Home', async () => {
    for (const [screen, tab] of [['map', 'map'], ['quests', 'quests'], ['wallet', 'home'], ['adventure', 'game'], ['safety', 'safety']] as const) {
      const ui = await navAfter(screen);
      assert.equal(ui.nav().activeTab, tab, screen);
      ui.unmount();
    }
  });

  test('a quest opened from a place on Home is still the Game tab’s', async () => {
    const ui = await navAfter('home', 'place', 'quest');
    assert.equal(ui.nav().activeTab, 'quests');
    ui.unmount();
  });

  test('a place with nothing under it falls back to its old owner, the Map', async () => {
    let nav!: Nav;
    function Harness() { nav = useNav('home'); return null; }
    const ui = await mountScreen(h(Harness));
    act(() => nav.reset('place'));
    assert.equal(nav.activeTab, 'map');
    ui.unmount();
  });
});

/*
  AND IT SAYS SO TO A SCREEN READER. The lit tab was only a colour:
  react-native-web no longer turns `accessibilityState` into anything in the
  page, so every tab read "tab", none of them "selected". `aria-selected` is
  the prop it does pass through, on the web and on a phone alike.
*/
describe('the lit tab is announced as selected', () => {
  const selectedOf = (ui: Awaited<ReturnType<typeof mountScreen>>) => ui.root
    .findAll((n) => n.props.accessibilityRole === 'tab' && typeof n.props.onPress === 'function', { deep: true })
    .filter((n, i, all) => all.findIndex((m) => m.props.accessibilityLabel === n.props.accessibilityLabel) === i)
    .map((n) => [n.props.accessibilityLabel, n.props['aria-selected']]);

  test('the phone tab bar marks exactly the lit tab', async () => {
    const ui = await mountScreen(h(TabBar, { active: 'home', onChange: () => {}, onOpenLocalPicks: () => {}, clips: { posting: false, onPress: () => {} }, raised: true }));
    assert.deepEqual(selectedOf(ui), [['Home', true], ['Map', false], ['Game', false], ['Local Picks', false]]);
    ui.unmount();
  });

  test('Game is lit for the quests and for everything collected', async () => {
    for (const active of ['quests', 'game'] as const) {
      const ui = await mountScreen(h(TabBar, { active, onChange: () => {}, onOpenLocalPicks: () => {}, clips: { posting: false, onPress: () => {} }, raised: true }));
      assert.deepEqual(selectedOf(ui).filter(([, on]) => on), [['Game', true]], active);
      ui.unmount();
    }
  });

  test('Local Picks is marked when it owns the tab bar', async () => {
    const ui = await mountScreen(h(TabBar, { active: 'home', onChange: () => {}, onOpenLocalPicks: () => {}, localPicksActive: true, clips: { posting: false, onPress: () => {} }, raised: true }));
    assert.deepEqual(selectedOf(ui).filter(([, on]) => on), [['Local Picks', true]]);
    ui.unmount();
  });

  test('the wide rail marks its lit tab too', async () => {
    const ui = await mountScreen(h(NavigationRail, { active: 'map', onChange: () => {} }));
    const on = selectedOf(ui).filter(([, sel]) => sel === true).map(([label]) => label);
    assert.deepEqual(on, ['Map']);
    ui.unmount();
  });
});
