import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import { createElement as h } from 'react';

import { CLIPS_DOOR_CLEAR, CLIPS_DOOR_RISE } from '../src/components/ClipsDoor.tsx';
import { NavigationRail } from '../src/components/Shell.tsx';
import { TabBar } from '../src/components/TabBar.tsx';
import { mount } from './interact.ts';

const noop = () => {};
const source = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const bar = (clips: { posting: boolean; onPress: () => void }, raised = true) =>
  mount(h(TabBar, { active: 'home', onChange: noop, onOpenLocalPicks: noop, clips, raised }));

describe('the button in the middle of the bar', () => {
  test('anywhere in the app it opens the clips, and says so', async () => {
    let pressed = 0;
    const ui = bar({ posting: false, onPress: () => { pressed += 1; } });
    assert.equal(ui.find('Watch Sparks')?.props.accessibilityRole, 'button');
    assert.match(ui.text(), /Sparks/);
    await ui.press('Watch Sparks');
    assert.equal(pressed, 1);
    ui.unmount();
  });

  test('inside the clips the same button, in the same place, posts one', () => {
    const ui = bar({ posting: true, onPress: noop });
    assert.ok(ui.find('Post a Spark'));
    assert.equal(ui.find('Watch Sparks'), undefined);
    ui.unmount();
  });

  test('two tabs stand on each side of it, with their full names', () => {
    const ui = bar({ posting: false, onPress: noop });
    assert.deepEqual([...new Set(ui.labels())], ['Home', 'Map', 'Watch Sparks', 'Game', 'Local Picks']);
    assert.match(ui.text(), /Local Picks/);
    ui.unmount();
  });

  test('it stands up on every page, and only a live SOS sits it down', () => {
    assert.match(source('App.tsx'), /raised=\{!sos\.alert\}/);
  });

  test('every page with the bar under it leaves room for it', () => {
    const noBar = ['Onboarding', 'NavigateScreen', 'LoginScreen', 'RegisterScreen', 'ShopManageScreen', 'ClipComposerScreen'];
    const nothingOnIt = ['ConnectAppScreen'];
    const screens = [...source('App.tsx').matchAll(/from '\.\/src\/screens\/(\w+)\.tsx'/g)].map((m) => m[1]!);
    assert.ok(screens.length > 40, `only ${screens.length} screens found`);
    const without = screens
      .filter((name) => !noBar.includes(name) && !nothingOnIt.includes(name))
      .filter((name) => !/CLIPS_DOOR_CLEAR|\bfoot\b|SPARKS_FOOT|footUnder/.test(source(`src/screens/${name}.tsx`)));
    assert.deepEqual(without, [], 'the button would cover the last line of these');
  });

  test('what is fixed at the foot of a page is lifted clear of it', () => {
    const app = source('App.tsx');
    for (const name of ['ConciergeScreen', 'MiniGameScreen']) {
      assert.match(app, new RegExp(`<${name}[^>]*?foot=\\{wideShell \\|\\| sos\\.alert \\? 0 : CLIPS_DOOR_RISE\\}`), name);
    }
  });

  test('sitting down it is still there, and no tab has moved', async () => {
    let pressed = 0;
    const ui = bar({ posting: false, onPress: () => { pressed += 1; } }, false);
    await ui.press('Watch Sparks');
    assert.equal(pressed, 1);
    assert.deepEqual([...new Set(ui.labels())], ['Home', 'Map', 'Watch Sparks', 'Game', 'Local Picks'], 'a tab moved');
    ui.unmount();
  });

  test('a page is given more room at its foot than the button takes', () => {
    assert.ok(CLIPS_DOOR_CLEAR > CLIPS_DOOR_RISE);
  });

  test('the wide rail has it too, with the same two meanings', async () => {
    let pressed = 0;
    const rail = (posting: boolean) => mount(h(NavigationRail, { active: 'home', onChange: noop, clips: { posting, onPress: () => { pressed += 1; } } }));
    const outside = rail(false);
    await outside.press('Watch Sparks');
    outside.unmount();
    const inside = rail(true);
    await inside.press('Post a Spark');
    inside.unmount();
    assert.equal(pressed, 2);
  });
});
