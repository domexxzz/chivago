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
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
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

  test('it shows whichever style is active, not always the map', () => {
    assert.match(texts(mount('drift')), /กระแสน้ำ|Current/);
    assert.match(texts(mount('island')), /สถานที่|Places/);
  });
});

describe('what it offers when opened', () => {
  test('ALL FIVE STYLES, THE TWO MAPS NAMED 3D AND 2D', () => {
    const tree = mount('map');
    openMenu(tree);
    const shown = texts(tree);
    for (const style of [/สถานที่|Places/, /เควสต์|Quests/, /แผนที่ 3D|Map 3D/, /แผนที่ 2D|Map 2D/, /กระแสน้ำ|Current/]) {
      assert.match(shown, style);
    }
    assert.equal(items(tree).length, 5);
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
    act(() => { itemLabelled(tree, /กระแสน้ำ|Wind & current/).props.onPress(); });
    assert.deepEqual(chosen, ['drift']);
    assert.equal(cleared, 1, 'a point picked on the old style must not survive the switch');
  });

  test('picking one shuts the menu', () => {
    const tree = mount('map');
    openMenu(tree);
    assert.equal(items(tree).length, 5);
    act(() => { itemLabelled(tree, /สถานที่บนเกาะ|Places on the island/).props.onPress(); });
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

  test('and is marked as not ready, in the menu and out loud', () => {
    const tree = mount('map');
    openMenu(tree);
    assert.match(texts(tree), /เร็วๆ นี้|Soon/);
    assert.match(String(itemLabelled(tree, /สองมิติ|Road map, flat/).props.accessibilityLabel), /ยังไม่พร้อม|Not built yet/i);
  });
});

describe('the promise the screen must keep while 2D is unbuilt', () => {
  test('CHOOSING 2D SAYS WHICH MAP IS REALLY ON SCREEN', () => {
    /*
      Without this the app lies: the menu reads "แผนที่ 2D" and the island
      underneath is the 3D one. The strip is the whole reason choosing 2D is
      allowed at all before the map exists.
    */
    assert.equal(MAP_2D_READY, false, 'this test describes the unbuilt state');
    const shown = texts(mount('map2d'));
    assert.match(shown, /ยังไม่ได้ทำ|not built yet/);
    assert.match(shown, /3D/, 'it has to name the map actually being drawn');
  });

  test('no such strip appears for a style that is real', () => {
    for (const style of ['map', 'island', 'quests', 'drift'] as const) {
      assert.doesNotMatch(texts(mount(style)), /ยังไม่ได้ทำ|not built yet/, style);
    }
  });
});
