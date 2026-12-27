/**
 * WHICH MAP IS DRAWN BEFORE ANYBODY CHOOSES ONE.
 *
 * `useMapChoice` answers that, and the answer has moved twice: the road map
 * opened, then the island, and now the flat satellite map. Every move was a
 * one-line change in that hook and an invisible one everywhere else, which is
 * exactly why it is worth a test of its own - nothing on screen says "this is
 * the default", so nothing on screen complains when it quietly stops being.
 *
 * The hook is run for real, in a component, rather than read as source: the
 * opening style is the RESULT of three arguments and two pieces of state, and
 * a regex over the file would pass on a line that never runs.
 */
import { afterEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { act, create } from 'react-test-renderer';
import { useMapChoice } from '../src/screens/map/use-island.ts';
import { __forgetMapStylesForTests } from '../src/state/map-style.ts';

type Choice = ReturnType<typeof useMapChoice>;

/** Runs the hook once and hands back what it answered. */
function ask(areaKey: string, offline: boolean, roadsFirst: boolean): Choice {
  let seen!: Choice;
  function Probe() {
    seen = useMapChoice(areaKey, offline, roadsFirst);
    return null;
  }
  act(() => { create(h(Probe)); });
  return seen;
}

describe('the map opens flat', () => {
  // A road map chosen in one test is kept, and would be what the next one opens on.
  afterEach(() => { __forgetMapStylesForTests(); });

  test('KO SICHANG OPENS ON 2D, NOT THE ISLAND AND NOT 3D', () => {
    const open = ask('koh-sichang', false, false);
    assert.equal(open.activeMapChoice, 'map2d');
    assert.equal(open.satellite2D, true, 'and the flat map is the one actually switched on');
    assert.equal(open.diorama, false, 'the island drawing must not be what loads');
    assert.equal(open.driftMode, false);
    assert.equal(open.questMode, false);
  });

  test('and goes on opening on 2D whatever the old tie-breakers say', () => {
    /*
      `roadsFirst` and `offline` used to pick between the island and the road
      map. Nothing is left for them to pick between, so neither may change the
      opening style any more - if one does, somebody has put the island back
      without putting it back on the menu.
    */
    for (const offline of [false, true]) {
      for (const roadsFirst of [false, true]) {
        assert.equal(
          ask('koh-sichang', offline, roadsFirst).activeMapChoice, 'map2d',
          `offline=${offline} roadsFirst=${roadsFirst}`,
        );
      }
    }
  });

  test('3D ON KO SICHANG IS THE MODELLED ISLAND, with signal or without, until it cannot be drawn', () => {
    /*
      A phone that has opened the island once keeps its files, and signal comes
      and goes all day out there. Whether there is anything to draw is for the
      island to find out, not for the bar at the top of the phone.
    */
    for (const offline of [false, true]) {
      let seen!: Choice;
      function Probe() {
        seen = useMapChoice('koh-sichang', offline, false);
        return null;
      }
      act(() => { create(h(Probe)); });
      act(() => { seen.setMapChoice('map'); });
      assert.equal(seen.diorama, true, `offline=${offline}`);
      act(() => { seen.onIslandFail(); });
      assert.equal(seen.diorama, false, 'the road map steps in');
      assert.equal(seen.activeMapChoice, 'map', 'and the menu still says 3D');
    }
  });

  test('an area with no island drawn still opens on 3D', () => {
    /*
      The flat map hangs off `hasDiorama` too (see `satellite2D`), so an area
      without one has only the 3D road map to open. This is the one place the
      style menu is not shown at all, and MapScreen hides it for that reason.
    */
    const open = ask('koh-samui', false, false);
    assert.equal(open.hasDiorama, false);
    assert.equal(open.activeMapChoice, 'map');
    assert.equal(open.satellite2D, false);
  });

  test('a choice still beats the default, and is kept for its own area', () => {
    let seen!: Choice;
    let area = 'koh-sichang';
    function Probe() {
      seen = useMapChoice(area, false, false);
      return null;
    }
    let tree!: ReturnType<typeof create>;
    act(() => { tree = create(h(Probe)); });
    act(() => { seen.setMapChoice('map'); });
    assert.equal(seen.activeMapChoice, 'map', 'an explicit 3D must survive');

    area = 'koh-samui';
    act(() => { tree.update(h(Probe)); });
    assert.equal(seen.satellite2D, false, 'a choice about Ko Sichang says nothing about Samui');
    area = 'koh-sichang';
    act(() => { tree.update(h(Probe)); });
    assert.equal(seen.activeMapChoice, 'map', 'coming back to the island opens on the 3D map they chose');
  });
});
