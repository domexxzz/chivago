/**
 * The Chivar Bot rests against the edge of a phone, half of it showing.
 *
 * UX review item 2: the launcher covered content on four of five tabs at
 * 390x844, after Home and Map had both been taught to name the bands it must
 * keep off. Game and Local Picks are lists of stacked cards with no gap tall
 * enough for it, so a band cannot help there. Docked, it covers the outer
 * edge of a card instead of its middle.
 *
 * The first tap brings it out, the second opens Chivar Bot, and left alone it
 * goes back to the edge. On a wide screen there is room beside the content,
 * so it never docks there and one tap opens it as before.
 */

import { strict as assert } from 'node:assert';
import { afterEach, beforeEach, describe, mock, test } from 'node:test';
import { createElement as h } from 'react';
import { act } from 'react-test-renderer';
import { Dimensions } from 'react-native';
import { mountScreen } from './interact.ts';
import { AiGuideButton } from '../src/components/Shell.tsx';
import { DOCK_PEEK, LAUNCHER_WIDTH } from '../src/components/launcher-position.ts';

const SHOW = 'Show Chivar Bot';
const OPEN = 'Open or drag Chivar Bot';

const originalWindow = Dimensions.get('window');
const originalScreen = Dimensions.get('screen');
beforeEach(() => {
  Dimensions.set({
    window: { ...originalWindow, width: 390, height: 844 },
    screen: { ...originalScreen, width: 390, height: 844 },
  });
});
afterEach(() => {
  Dimensions.set({ window: originalWindow, screen: originalScreen });
  mock.timers.reset();
});

/** The launcher's left edge as drawn, in window points. */
const drawnLeft = (ui: Awaited<ReturnType<typeof mountScreen>>): number => {
  const frame = ui.root.findAll((n) => n.props.testID === 'chivar-bot-launcher', { deep: true })[0];
  assert.ok(frame, 'the launcher frame is missing');
  const flat = [frame.props.style].flat(Infinity).reduce((all, s) => ({ ...all, ...(s ?? {}) }), {}) as { left?: unknown };
  const left = flat.left as number | { __getValue?: () => number };
  return typeof left === 'number' ? left : left.__getValue!();
};

describe('on a phone the Chivar Bot rests against the edge', () => {
  test('it opens docked, with only DOCK_PEEK of it on screen', async () => {
    const ui = await mountScreen(h(AiGuideButton, { onPress: () => {} }));
    assert.ok(ui.find(SHOW), 'it did not open docked');
    assert.equal(drawnLeft(ui), 390 - DOCK_PEEK);
    ui.unmount();
  });

  test('the first tap brings it out and does not open Chivar Bot', async () => {
    let opened = 0;
    const ui = await mountScreen(h(AiGuideButton, { onPress: () => { opened += 1; } }));
    await ui.press(SHOW);
    assert.equal(opened, 0, 'a tap on the docked edge opened the chat');
    assert.ok(ui.find(OPEN), 'it did not say it can now be opened');
    ui.unmount();
  });

  test('the second tap opens Chivar Bot', async () => {
    let opened = 0;
    const ui = await mountScreen(h(AiGuideButton, { onPress: () => { opened += 1; } }));
    await ui.press(SHOW);
    await ui.press(OPEN);
    assert.equal(opened, 1);
    ui.unmount();
  });

  test('left alone after coming out, it goes back to the edge', async () => {
    const ui = await mountScreen(h(AiGuideButton, { onPress: () => {} }));
    // After mounting: the mount waits on real timers to settle.
    mock.timers.enable({ apis: ['setTimeout'] });
    await ui.press(SHOW);
    assert.ok(ui.find(OPEN));
    await act(async () => { mock.timers.tick(10_000); });
    assert.ok(ui.find(SHOW), 'it stayed out over the content');
    ui.unmount();
  });
});

describe('on a wide screen it does not dock', () => {
  test('one tap opens Chivar Bot, as it always has', async () => {
    let opened = 0;
    const ui = await mountScreen(h(AiGuideButton, { wide: true, onPress: () => { opened += 1; } }));
    assert.equal(ui.find(SHOW), undefined, 'it docked on a wide screen');
    await ui.press(OPEN);
    assert.equal(opened, 1);
    const left = drawnLeft(ui);
    assert.ok(left >= 0 && left + LAUNCHER_WIDTH <= 390, 'part of it is off screen');
    ui.unmount();
  });
});
