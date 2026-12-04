/**
 * The tab icons, and the token that says how big they are (UX review item 10).
 *
 * `layout.tabIconSize` said 18 - a monoline icon's size - while the phone's
 * bar drew ChivarGo's 3D icons at 28px and the wide rail drew them at 32. The
 * bar got there by arithmetic on the token (`tabIconSize + 10`), so the token
 * was read and still said nothing true. Whoever builds the next bar from it
 * builds the wrong one.
 *
 * The 3D set is ChivarGo's own and it stays. So the number moves to meet the
 * icons, never the icons to meet the number - which is why the drawn sizes
 * are pinned below as well as the tokens.
 *
 * `IMAGE_FILTER` was the same kind of thing: "grayscale(1) contrast(1.08).
 * NEVER tint imagery." with no call site anywhere, while every photograph in
 * the app is shown in colour. `tabLabelGap` said 6 and nothing read it; the
 * bar's gap is 2. A token nobody reads is a rule nobody follows, so each one
 * here is either read by the app or gone.
 */

import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement as h } from 'react';
import { Dimensions } from 'react-native';
import type { ReactTestInstance } from 'react-test-renderer';
import * as tokens from '@chivago/tokens';
import { layout } from '../src/theme/index.ts';
import { MenuIcon } from '../src/components/MenuIcon.tsx';
import { NavigationRail, TabBar } from '../src/components/Shell.tsx';
import { mountScreen } from './interact.ts';

const noop = () => {};

/** The size every 3D icon on screen was drawn at, in order. */
const drawn = (root: ReactTestInstance) => root.findAll((n) => n.type === MenuIcon).map((n) => n.props.size as number);

/** Runs `body` with the window at `width`, and puts the window back after. */
async function atWidth(width: number, body: () => Promise<void>) {
  const window = Dimensions.get('window');
  const screen = Dimensions.get('screen');
  Dimensions.set({ window: { ...window, width }, screen: { ...screen, width } });
  try { await body(); } finally { Dimensions.set({ window, screen }); }
}

describe('the tab icons are drawn at the size their token says', () => {
  test('the phone bar: all five at layout.tabIconSize, which is 28', async () => {
    await atWidth(390, async () => {
      const ui = await mountScreen(h(TabBar, { active: 'home', onChange: noop, onOpenLocalPicks: noop }));
      assert.deepEqual(drawn(ui.root), [28, 28, 28, 28, 28], 'the 3D icons changed size: move the token, not the icons');
      assert.equal(layout.tabIconSize, 28, 'the token names a size the bar does not draw');

      // The rest of the cell stays where it was too: the row the icon sits in
      // (25, which the icon overhangs) and the gap down to its label (2).
      // A host node carries the style as react-native-web wrote it: '25px'.
      const px = (value: unknown) => Number.parseFloat(String(value));
      const rows = ui.root.findAll((n) => n.type === MenuIcon).map((n) => px(n.parent?.props.style?.height));
      assert.deepEqual(rows, [25, 25, 25, 25, 25], 'the icon row moved, and every label with it');
      const gaps = new Set(ui.root
        .findAll((n) => n.props.accessibilityRole === 'tab' && typeof n.props.onPress === 'function')
        .map((n) => px(n.props.style?.gap)));
      assert.deepEqual(gaps, new Set([2]));
      assert.equal(layout.tabLabelGap, 2);
      ui.unmount();
    });
  });

  test('the rail: layout.railIconSize, which is 32', async () => {
    await atWidth(1024, async () => {
      const ui = await mountScreen(h(NavigationRail, { active: 'map', onChange: noop }));
      const sizes = drawn(ui.root);
      assert.ok(sizes.length >= 4, 'the rail drew fewer icons than it has tabs');
      assert.deepEqual(new Set(sizes), new Set([32]));
      assert.equal(layout.railIconSize, 32);
      ui.unmount();
    });
  });

  test('the rail with its labels beside the icons: layout.railIconSizeWide, which is 34', async () => {
    await atWidth(1280, async () => {
      const ui = await mountScreen(h(NavigationRail, { active: 'map', onChange: noop }));
      assert.deepEqual(new Set(drawn(ui.root)), new Set([34]));
      assert.equal(layout.railIconSizeWide, 34);
      ui.unmount();
    });
  });
});

describe('a token nobody reads goes', () => {
  test('IMAGE_FILTER is gone: no photograph was ever drawn through it', () => {
    assert.equal('IMAGE_FILTER' in tokens, false);
  });

  test('every layout token is read somewhere in the app', () => {
    const src = fileURLToPath(new URL('../src/', import.meta.url));
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name)) files.push(path);
      }
    };
    walk(src);
    // Comments come off: a token named in a comment is not a token read.
    const code = files.map((path) => readFileSync(path, 'utf8')).join('\n')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(^|\s)\/\/.*$/gm, '$1');
    const unread = Object.keys(layout).filter((key) => !new RegExp(`\\blayout\\.${key}\\b`).test(code));
    assert.deepEqual(unread, [], 'these layout tokens are read by nothing: make the app read them, or delete them');
  });
});
