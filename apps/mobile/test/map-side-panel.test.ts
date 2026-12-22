/**
 * THE SHEET STANDS UP INTO A COLUMN, AND THERE IS ONLY EVER ONE OF THEM.
 *
 * The fault this is written against is two surfaces showing the same list:
 * a column on the left AND a sheet across the bottom, each with its own
 * idea of what is selected. So the tests that matter here are the ones that
 * pin "either, never both", and the one that pins what an unmeasured window
 * gets.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { Pressable, Text, View } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  MapAside, MapSidePanel, SIDE_PANEL_AT, SIDE_PANEL_FOLDED, SIDE_PANEL_WIDTH, usesSidePanel,
} from '../src/screens/map/side-panel.tsx';
import { MapSheet } from '../src/screens/map/sheet.tsx';

const noop = () => {};
const say = (text: string) => h(Text, null, text);
/*
  Read off the rendered tree rather than by component type: under
  react-native-web a `Text` renders as a div, and `findAllByType(Text)`
  comes back empty on a tree that plainly has the words in it.
*/
const texts = (tree: ReactTestRenderer): string[] => {
  const found: string[] = [];
  const walk = (node: unknown): void => {
    if (typeof node === 'string') { found.push(node); return; }
    if (Array.isArray(node)) { node.forEach(walk); return; }
    if (node && typeof node === 'object') walk((node as { children?: unknown }).children);
  };
  walk(tree.toJSON());
  return found;
};
const labels = (tree: ReactTestRenderer): string =>
  tree.root.findAllByType(Pressable).map((p) => String(p.props.accessibilityLabel)).join(' | ');

describe('which shape the window gets', () => {
  test('a desktop window gets the column', () => {
    assert.equal(usesSidePanel(SIDE_PANEL_AT), true);
    assert.equal(usesSidePanel(1440), true);
  });

  test('a phone keeps the sheet, and nothing about it changes', () => {
    assert.equal(usesSidePanel(SIDE_PANEL_AT - 1), false);
    assert.equal(usesSidePanel(390), false);
  });

  test('A WIDTH NOBODY HAS MEASURED YET IS NOT A WIDE SCREEN', () => {
    /*
      `useWindowDimensions` reports 0 before the first layout. Read as wide,
      every phone would draw a column for one frame and then throw it away.
    */
    assert.equal(usesSidePanel(0), false);
  });

  test('AND THE MAP KEEPS MORE OF THE WINDOW THAN THE PANEL DOES', () => {
    // 88 is the app's own navigation rail, which this sits beside, not over.
    assert.ok(
      SIDE_PANEL_AT - 88 - SIDE_PANEL_WIDTH > SIDE_PANEL_AT / 2,
      'the map keeps less than half the window, so the panel has taken the screen',
    );
  });
});

describe('EITHER THE COLUMN OR THE SHEET, NEVER BOTH', () => {
  const aside = (wide: boolean) => {
    let tree!: ReactTestRenderer;
    act(() => {
      tree = create(h(MapAside, {
        wide, open: true, onOpen: noop,
        search: say('SEARCH'), header: say('HEADER'),
        frame: 800, topClear: 60, stop: 'peek' as const, onStop: noop, onPeek: noop,
      }, say('BODY')));
    });
    return tree;
  };

  test('wide draws the column and no sheet at all', () => {
    const tree = aside(true);
    assert.equal(tree.root.findAllByType(MapSheet).length, 0, 'the sheet is still there under the column');
    assert.equal(tree.root.findAllByType(MapSidePanel).length, 1);
  });

  test('narrow draws the sheet and no column', () => {
    const tree = aside(false);
    assert.equal(tree.root.findAllByType(MapSheet).length, 1);
    assert.equal(tree.root.findAllByType(MapSidePanel).length, 0);
  });

  test('BOTH SHAPES CARRY THE SAME HEADER AND THE SAME BODY', () => {
    // One source for each, so the two shapes cannot drift apart.
    for (const wide of [true, false]) {
      const said = texts(aside(wide));
      assert.ok(said.includes('HEADER'), `header missing when wide=${wide}`);
      assert.ok(said.includes('BODY'), `body missing when wide=${wide}`);
    }
  });

  test('THE SEARCH BOX IS IN THE COLUMN, NOT FLOATING OVER A MAP IT NO LONGER COVERS', () => {
    assert.ok(texts(aside(true)).includes('SEARCH'));
    /*
      And the sheet never carries it: on a phone the screen draws it over
      the map itself, which is the arrangement that was built and checked
      first. The sheet taking a copy would be two search boxes.
    */
    assert.ok(!texts(aside(false)).includes('SEARCH'));
  });
});

describe('folding it away', () => {
  const panel = (open: boolean, onOpen: (next: boolean) => void = noop) => {
    let tree!: ReactTestRenderer;
    act(() => {
      tree = create(h(MapSidePanel, {
        open, onOpen, search: say('SEARCH'), header: say('HEADER'),
      }, say('BODY')));
    });
    return tree;
  };

  test('FOLDED IS A STRIP, NOT NOTHING', () => {
    // A panel that vanishes leaves no way back to itself.
    const tree = panel(false);
    assert.equal(labels(tree).length > 0, true, 'nothing is left to press');
    assert.match(labels(tree), /แสดงรายการสถานที่|Show the list/);
    const strip = tree.root.findAllByType(View)[0]!;
    assert.equal((strip.props.style as { width: number }).width, SIDE_PANEL_FOLDED);
  });

  test('and folded it is not still listing the places behind it', () => {
    const said = texts(panel(false));
    assert.ok(!said.includes('BODY'));
    assert.ok(!said.includes('HEADER'));
  });

  test('pressing it reports the opposite of what it is', () => {
    const seen: boolean[] = [];
    const open = panel(true, (next) => seen.push(next));
    act(() => { open.root.findAllByType(Pressable)[0]!.props.onPress(); });
    assert.deepEqual(seen, [false]);
    const back: boolean[] = [];
    const shut = panel(false, (next) => back.push(next));
    act(() => { shut.root.findAllByType(Pressable)[0]!.props.onPress(); });
    assert.deepEqual(back, [true]);
  });

  test('the fold button says what folding does, not just that it folds', () => {
    assert.match(labels(panel(true)), /แผนที่กว้างขึ้น|widen the map/);
  });
});

describe('it is beside the map, not on it', () => {
  const source = readFileSync(
    fileURLToPath(new URL('../src/screens/map/side-panel.tsx', import.meta.url)), 'utf8',
  );
  const screen = readFileSync(
    fileURLToPath(new URL('../src/screens/MapScreen.tsx', import.meta.url)), 'utf8',
  );

  test('THE COLUMN IS A COLUMN, so the credit in the map\'s corner stays legible', () => {
    /*
      Esri's and OpenStreetMap's licences both require the credit to be on
      the map. A panel floating over the bottom left would cover it, and
      would hide whatever pins were under it with no way to reach them.
    */
    assert.match(screen, /flexDirection: 'row'/, 'the screen no longer lays the two out side by side');
    assert.doesNotMatch(source, /position: 'absolute'/, 'the panel floats over the map again');
  });

  test('FOLDING THE COLUMN AWAY DOES NOT TAKE THE SEARCH BOX WITH IT', () => {
    /*
      The box moves INTO the column, so folding the column would otherwise
      leave a map with no way to search it - and widening the map is the
      very reason somebody folds it.
    */
    assert.match(screen, /\{wide && panelOpen \? null : searchBar\}/);
  });

  test('and where it is drawn the map is not covered from below', () => {
    // `bottomClear` is the sheet's peek height, and a column has none.
    assert.match(screen, /const bottomClear = wide \? 0 : peekHeight/);
  });
});
