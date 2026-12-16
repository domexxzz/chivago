/**
 * The tab icons, and the tokens that say how big they are (UX review item 10).
 *
 * `layout.tabIconSize` once said 18 while the phone's bar drew 28 by adding 10
 * to it, so the token was read and still said nothing true. Whoever builds the
 * next bar from it builds the wrong one - which is why the drawn sizes are
 * pinned below as well as the tokens.
 *
 * Two sets since 16 December 2026, when the owner asked for a bar of outline
 * icons: the phone's bar draws outlines, and the wide rail keeps ChivarGo's 3D
 * set.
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
import { House } from 'lucide-react-native';
import type { ReactTestInstance } from 'react-test-renderer';
import * as tokens from '@chivago/tokens';
import { layout } from '../src/theme/index.ts';
import { MenuIcon } from '../src/components/MenuIcon.tsx';
import { NavigationRail } from '../src/components/Shell.tsx';
import { TabBar } from '../src/components/TabBar.tsx';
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
  test('the phone bar: four outlines at layout.tabIconSize, which is 24', async () => {
    await atWidth(390, async () => {
      const ui = await mountScreen(h(TabBar, { active: 'home', onChange: noop, onOpenLocalPicks: noop, clips: { posting: false, onPress: () => {} }, raised: true }));
      assert.deepEqual(drawn(ui.root), [], 'a 3D icon is back among the outlines');
      // Inside the tabs only: in this harness every outline is the same stand-in, the clips button's too.
      const tabs = ui.root.findAll((n) => n.props.accessibilityRole === 'tab' && typeof n.props.onPress === 'function');
      const outlines = new Set(tabs.flatMap((tab) => tab.findAll((n) => n.type === House)));
      assert.deepEqual([...outlines].map((n) => n.props.size), [24, 24, 24, 24]);
      assert.equal(layout.tabIconSize, 24, 'the token names a size the bar does not draw');
      ui.unmount();
    });
  });

  test('the rail: layout.railIconSize, which is 32', async () => {
    await atWidth(1024, async () => {
      const ui = await mountScreen(h(NavigationRail, { active: 'map', onChange: noop }));
      // The rail draws outlines now, not the 3D pack - same as the phone bar
      // above, and measured the same way: in this harness every lucide name
      // resolves to one stand-in, so `House` finds them all.
      assert.deepEqual(drawn(ui.root), [], 'a 3D icon is back among the outlines');
      const tabs = ui.root.findAll((n) => n.props.accessibilityRole === 'tab' && typeof n.props.onPress === 'function');
      const outlines = new Set(tabs.flatMap((tab) => tab.findAll((n) => n.type === House)));
      assert.ok(outlines.size >= 4, 'the rail drew fewer icons than it has tabs');
      assert.deepEqual(new Set([...outlines].map((n) => n.props.size)), new Set([32]));
      assert.equal(layout.railIconSize, 32);
      ui.unmount();
    });
  });

  test('the rail with its labels beside the icons: layout.railIconSizeWide, which is 34', async () => {
    await atWidth(1280, async () => {
      const ui = await mountScreen(h(NavigationRail, { active: 'map', onChange: noop }));
      assert.deepEqual(drawn(ui.root), [], 'a 3D icon is back among the outlines');
      const tabs = ui.root.findAll((n) => n.props.accessibilityRole === 'tab' && typeof n.props.onPress === 'function');
      const outlines = new Set(tabs.flatMap((tab) => tab.findAll((n) => n.type === House)));
      assert.deepEqual(new Set([...outlines].map((n) => n.props.size)), new Set([34]));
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
