/**
 * The map style menu.
 *
 * It replaced a row of chips because a fifth style no longer fitted on one
 * line of a phone, and this sits on top of the island: every line it takes is
 * island nobody can see.
 *
 * THE TEST THAT MATTERS IS THE LAST ONE. 2D is in the menu before the map
 * behind it exists, so the menu can say "2D" while the screen draws the 3D
 * map. That gap is only safe while the screen admits it, and these tests hold
 * the admission in place.
 *
 * THE MENU NOW OFFERS TWO OF THE FIVE. Places, quests and the current were
 * taken off it and NOT deleted, so these tests check both halves of that: the
 * three are absent from the menu, and they are still written down in the file
 * that names them. A test that only checked the menu would pass just as well
 * if somebody deleted them, which is the thing that was not asked for.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createElement as h } from 'react';
import { Pressable } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { ViewChoice, MAP_2D_READY, type MapChoice } from '../src/screens/map/view-choice.tsx';

const noop = () => {};

function texts(tree: ReactTestRenderer): string {
  const out: string[] = [];
  const walk = (node: unknown): void => {
    if (typeof node === 'string') { out.push(node); return; }
    if (Array.isArray(node)) { node.forEach(walk); return; }
    const n = node as { children?: unknown } | null;
    if (n && n.children) walk(n.children);
  };
  walk(tree.toJSON());
  return out.join(' | ');
}

function mount(active: MapChoice, onChoose: (c: MapChoice) => void = noop) {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(h(ViewChoice, {
      activeMapChoice: active, setMapChoice: onChoose, setSelectedDriftPoint: noop,
    }));
  });
  return tree;
}

/*
  Found by component, not by role: react-test-renderer walks the composite
  Pressable AND the host View it renders, so a role filter alone counts every
  item three times.
*/
const buttons = (tree: ReactTestRenderer) => tree.root.findAllByType(Pressable);
const items = (tree: ReactTestRenderer) => buttons(tree).filter((b) => b.props.accessibilityRole === 'menuitem');

/** The button that opens the menu is the only one rendered while it is shut. */
function openMenu(tree: ReactTestRenderer) {
  act(() => { buttons(tree)[0].props.onPress(); });
}

// By pattern, in either language: these tests must not care which locale the
// harness happens to be in.
function itemLabelled(tree: ReactTestRenderer, spoken: RegExp) {
  return items(tree).filter((b) => spoken.test(String(b.props.accessibilityLabel)))[0];
}

describe('what the menu shows before it is opened', () => {
  test('ONE BUTTON, NAMING ITSELF AND THE STYLE THAT IS ON', () => {
    const tree = mount('map');
    const shown = texts(tree);
    assert.match(shown, /สไตล์แผนที่|Map style/, 'the menu has to say what it chooses');
    assert.match(shown, /แผนที่ 3D|Map 3D/, 'and which style is on');
  });

  test('the other styles are not on screen until it is opened', () => {
    const shown = texts(mount('map'));
    assert.doesNotMatch(shown, /กระแสน้ำ|Current/);
    assert.doesNotMatch(shown, /เควสต์|Quests/);
  });

  test('IT NAMES A STYLE EVEN AFTER THAT STYLE LEFT THE MENU', () => {
    /*
      These two are no longer offered, and the button must still name them,
      because being off the menu is not the same as being off the screen:
      anything that sets one leaves the map drawing it. A button that read its
      name from the shortened list would have lied about the map underneath.
    */
    assert.match(texts(mount('drift')), /กระแสน้ำ|Current/);
    assert.match(texts(mount('island')), /สถานที่|Places/);
  });
});

describe('what it offers when opened', () => {
  test('THE TWO ROAD MAPS, NAMED 3D AND 2D, AND NOTHING ELSE', () => {
    const tree = mount('map');
    openMenu(tree);
    const shown = texts(tree);
    for (const style of [/แผนที่ 3D|Map 3D/, /แผนที่ 2D|Map 2D/]) {
      assert.match(shown, style);
    }
    assert.equal(items(tree).length, 2);
  });

  test('AND THE OTHER THREE ARE NOT ON IT', () => {
    const tree = mount('map');
    openMenu(tree);
    const shown = texts(tree);
    for (const gone of [/สถานที่|Places/, /เควสต์|Quests/, /กระแสน้ำ|Current/]) {
      assert.doesNotMatch(shown, gone);
    }
  });

  test('TAKEN OFF THE MENU, NOT OUT OF THE CODE', () => {
    /*
      The whole point of hiding them behind a set is that putting one back is
      one deletion from that set. Read as source, because a list filtered at
      module load cannot be asked afterwards what it dropped.
    */
    const source = readFileSync(
      fileURLToPath(new URL('../src/screens/map/view-choice.tsx', import.meta.url)), 'utf8',
    );
    assert.match(source, /HIDDEN[^=]*=\s*new Set<MapChoice>\(\['island', 'quests', 'drift'\]\)/,
      'the three must be hidden by name, in one place');
    for (const kept of [/value: 'island' as const/, /value: 'quests' as const/, /value: 'drift' as const/]) {
      assert.match(source, kept, 'and must still be declared, icon and all three languages intact');
    }
    assert.match(source, /OFFERED = STYLES\.filter/, 'the menu lists what is left, it does not hold its own list');
  });

  test('choosing a style reports it and clears any drift point', () => {
    const chosen: MapChoice[] = [];
    let cleared = 0;
    let tree!: ReactTestRenderer;
    act(() => {
      tree = create(h(ViewChoice, {
        activeMapChoice: 'map' as MapChoice,
        setMapChoice: (c: MapChoice) => chosen.push(c),
        setSelectedDriftPoint: () => { cleared += 1; },
      }));
    });
    openMenu(tree);
    act(() => { itemLabelled(tree, /สองมิติ|Road map, flat/).props.onPress(); });
    assert.deepEqual(chosen, ['map2d']);
    assert.equal(cleared, 1, 'a point picked on the old style must not survive the switch');
  });

  test('picking one shuts the menu', () => {
    const tree = mount('map');
    openMenu(tree);
    assert.equal(items(tree).length, 2);
    act(() => { itemLabelled(tree, /สองมิติ|Road map, flat/).props.onPress(); });
    assert.equal(tree.root.findAll((n) => n.props.accessibilityRole === 'menuitem').length, 0);
  });

  test('THE 2D ENTRY CAN BE PRESSED, LIKE ANY OTHER', () => {
    // It was asked for as a button to press before the map behind it exists.
    const chosen: MapChoice[] = [];
    let tree!: ReactTestRenderer;
    act(() => {
      tree = create(h(ViewChoice, {
        activeMapChoice: 'map' as MapChoice,
        setMapChoice: (c: MapChoice) => chosen.push(c),
        setSelectedDriftPoint: noop,
      }));
    });
    openMenu(tree);
    const flat = itemLabelled(tree, /สองมิติ|Road map, flat/);
    assert.ok(flat, 'the 2D entry must exist');
    assert.notEqual(flat.props.disabled, true, 'it is a button to press, not a greyed-out one');
    act(() => { flat.props.onPress(); });
    assert.deepEqual(chosen, ['map2d']);
  });

  test('and no longer calls itself unready, now that it is', () => {
    const tree = mount('map');
    openMenu(tree);
    assert.equal(MAP_2D_READY, true, 'the flat map exists; see FlatSatelliteMap.tsx');
    assert.doesNotMatch(texts(tree), /เร็วๆ นี้|Soon/, 'the badge goes when the map arrives');
    assert.doesNotMatch(
      String(itemLabelled(tree, /สองมิติ|Road map, flat/).props.accessibilityLabel),
      /ยังไม่พร้อม|Not built yet/i,
      'and so does the warning a screen reader hears',
    );
  });

  test('it says what it is instead: flat, and photographed', () => {
    const tree = mount('map');
    openMenu(tree);
    const spoken = String(itemLabelled(tree, /สองมิติ|Road map, flat/).props.accessibilityLabel);
    assert.match(spoken, /ดาวเทียม|satellite/i, 'the difference from 3D is the imagery, so say so');
  });
});

describe('the promise the screen made while 2D was unbuilt', () => {
  /*
    THE STRIP WAS A DEBT, AND IT IS PAID. While the menu offered a map that
    did not exist, choosing it put a line on screen naming the map actually
    being drawn - the only honest way to ship a button before its feature.
    Now that `FlatSatelliteMap` draws the real thing, the strip must be gone:
    a warning that outlives the problem it described teaches people to ignore
    warnings.

    These two tests are kept, not deleted, because they are the pair that
    holds the flag honest in BOTH positions. If the flat map ever has to be
    pulled, `MAP_2D_READY` goes back to false and the first of them starts
    demanding the strip again.
  */
  test('no strip while the flat map is real', () => {
    assert.equal(MAP_2D_READY, true);
    for (const style of ['map2d', 'map', 'island', 'quests', 'drift'] as const) {
      assert.doesNotMatch(texts(mount(style)), /ยังไม่ได้ทำ|not built yet/, style);
    }
  });

  test('AND THE STRIP IS WHAT COMES BACK IF IT IS EVER PULLED', () => {
    /*
      The guarantee is in the markup, not in a comment: the strip is drawn on
      `!MAP_2D_READY`, so flipping one constant restores the honesty rather
      than requiring somebody to remember to. Read as source, because a test
      cannot flip a module constant that is already imported.
    */
    const source = readFileSync(
      fileURLToPath(new URL('../src/screens/map/view-choice.tsx', import.meta.url)), 'utf8',
    );
    assert.match(source, /activeMapChoice === 'map2d' && !MAP_2D_READY/,
      'the strip must still hang off the flag');
    assert.match(source, /value === 'map2d' && !MAP_2D_READY/,
      'and so must the Soon badge');
  });
});
