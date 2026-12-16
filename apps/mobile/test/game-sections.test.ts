/**
 * Collect is a part of the Game tab.
 *
 * The phone's bar holds two tabs on each side of the clips button, so Collect
 * gave up its cell. It must not become hard to find for it: the row at the top
 * of the Game page has it, and the Collect page wears the same row, so each is
 * one press from the other.
 */

import { strict as assert } from 'node:assert';
import { afterEach, describe, test } from 'node:test';
import { createElement as h } from 'react';

import { GameSections } from '../src/components/GameSections.tsx';
import { GameScreen } from '../src/screens/GameScreen.tsx';
import { MissionsScreen } from '../src/screens/MissionsScreen.tsx';
import { mountScreen, server } from './interact.ts';

const noop = () => {};
let restore = noop;
afterEach(() => restore());

const collect = (onSection?: (section: string) => void) => h(GameScreen, {
  onOpenCompanion: noop, onOpenMascots: noop, onOpenParty: noop, onOpenWallet: noop, onOpenFashion: noop, onSection,
} as Parameters<typeof GameScreen>[0]);

describe('the row at the top of the Game tab', () => {
  test('the Game page has a way to Collect', async () => {
    restore = server({}).restore;
    let opened = 0;
    const ui = await mountScreen(h(MissionsScreen, { onOpen: noop, onOpenMarket: noop, onOpenCollect: () => { opened += 1; } }));
    assert.equal(ui.find('Quests')?.props['aria-selected'], true);
    assert.equal(ui.find('Collect')?.props['aria-selected'], false);
    await ui.press('Collect');
    assert.equal(opened, 1);
    ui.unmount();
  });

  test('Collect wears the same row, and every other part is one press away', async () => {
    restore = server({}).restore;
    const asked: string[] = [];
    const ui = await mountScreen(collect((section) => asked.push(section)));
    assert.equal(ui.find('Collect')?.props['aria-selected'], true);
    for (const label of ['Games', 'Quests', 'Party']) await ui.press(label);
    assert.deepEqual(asked, ['games', 'quests', 'party']);
    ui.unmount();
  });

  test('pressing the part that is already open does nothing', async () => {
    const asked: string[] = [];
    const ui = await mountScreen(h(GameSections, { value: 'quests', onSection: (section) => asked.push(section), onOpenCollect: () => asked.push('collect') }));
    await ui.press('Quests');
    assert.deepEqual(asked, []);
    await ui.press('Collect');
    assert.deepEqual(asked, ['collect']);
    ui.unmount();
  });

  test('with nowhere to send the reader, neither page draws a dead tab', async () => {
    restore = server({}).restore;
    const game = await mountScreen(h(MissionsScreen, { onOpen: noop, onOpenMarket: noop }));
    assert.equal(game.find('Collect'), undefined);
    game.unmount();
    const page = await mountScreen(collect());
    assert.equal(page.find('Quests'), undefined);
    page.unmount();
  });
});
