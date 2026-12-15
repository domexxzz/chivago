import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';
import { createElement as h } from 'react';

import { CLIPS_DOOR_CLEAR, CLIPS_DOOR_RISE, ClipsDoor, hasClipsDoor } from '../src/components/ClipsDoor.tsx';
import { NavigationRail, TabBar } from '../src/components/Shell.tsx';
import { mount } from './interact.ts';

const noop = () => {};

describe('the button over the bar', () => {
  test('anywhere in the app it opens the clips, and says so', async () => {
    let pressed = 0;
    const ui = mount(h(ClipsDoor, { posting: false, onPress: () => { pressed += 1; } }));
    assert.equal(ui.find('Watch clips')?.props.accessibilityRole, 'button');
    assert.match(ui.text(), /Clips/);
    await ui.press('Watch clips');
    assert.equal(pressed, 1);
    ui.unmount();
  });

  test('inside the clips the same button, in the same place, posts one', () => {
    const ui = mount(h(ClipsDoor, { posting: true, onPress: noop }));
    assert.ok(ui.find('Post a clip'));
    assert.equal(ui.find('Watch clips'), undefined);
    ui.unmount();
  });

  test('the bar under it is five tabs again, with their full names', () => {
    const ui = mount(h(TabBar, { active: 'home', onChange: noop, onOpenLocalPicks: noop }));
    assert.deepEqual([...new Set(ui.labels())], ['Home', 'Map', 'Game', 'Collect', 'Local Picks']);
    assert.match(ui.text(), /Local Picks/);
    ui.unmount();
  });

  test('it stays off screens that keep their own controls where it would sit', () => {
    for (const screen of ['home', 'quests', 'game', 'localPicks', 'community', 'creator', 'clips'] as const) {
      assert.ok(hasClipsDoor(screen), `${screen} has no way to the clips`);
    }
    for (const screen of ['map', 'place', 'quest', 'concierge', 'miniGame', 'safety', 'clipNew', 'navigate'] as const) {
      assert.equal(hasClipsDoor(screen), false, `it would cover the foot of ${screen}`);
    }
  });

  test('a page is given more room at its foot than the button takes', () => {
    assert.ok(CLIPS_DOOR_CLEAR > CLIPS_DOOR_RISE);
  });

  test('the wide rail has it too, with the same two meanings', async () => {
    let pressed = 0;
    const rail = (posting: boolean) => mount(h(NavigationRail, { active: 'home', onChange: noop, clips: { posting, onPress: () => { pressed += 1; } } }));
    const outside = rail(false);
    await outside.press('Watch clips');
    outside.unmount();
    const inside = rail(true);
    await inside.press('Post a clip');
    inside.unmount();
    assert.equal(pressed, 2);
  });
});
