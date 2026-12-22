/**
 * The three ways one screen turns into the next: a card's photograph growing
 * into the page, a page's rows arriving in turn, and a button drawing itself
 * into a circle while it works.
 */

import { afterEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import React from 'react';
import { mountScreen } from './interact.ts';
import { Button } from '../src/components/Button.tsx';
import { circleInset } from '../src/components/motion/ShrinkFace.tsx';
import { RISE, RiseRows, riseDelay, rowOrder } from '../src/components/motion/RiseIn.tsx';
import { PhotoFlight } from '../src/components/motion/PhotoFlight.tsx';
import {
  FLIGHT, currentFlight, endFlight, flightArrived, flightReady, useAwaitingPhoto, landFlight, launchFlight, rectOf,
} from '../src/components/motion/flight.ts';

const h = React.createElement as (...args: any[]) => React.ReactElement;
const source = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const card = { x: 24, y: 500, width: 72, height: 72 };
const hero = { x: 0, y: 6, width: 375, height: 300 };
const launch = (key = 'place:a') => launchFlight({ key, uri: 'https://x.test/a.jpg', from: card, fromRadius: 14 });

afterEach(() => { const f = currentFlight(); if (f) endFlight(f.id); });

describe('a photograph on its way to its page', () => {
  test('goes from the card to where the page says', () => {
    launch();
    assert.equal(currentFlight()?.to, null);
    landFlight('place:a', hero, 20);
    assert.deepEqual(currentFlight()?.to, hero);
    flightReady('place:a');
    assert.equal(currentFlight()?.ready, true);
  });

  test('the page keeps its own copy out of sight until the flying one is over it', async () => {
    const { act } = await import('react-test-renderer');
    const seen: boolean[] = [];
    const Page = () => { seen.push(useAwaitingPhoto('place:a')); return null; };
    const ui = await mountScreen(h(Page));
    assert.equal(seen.at(-1), false, 'no flight, nothing hidden');
    await act(async () => { launch('place:a'); });
    assert.equal(seen.at(-1), true);
    await act(async () => { flightArrived(currentFlight()!.id); });
    assert.equal(seen.at(-1), false);
    await act(async () => { launch('place:a'); });
    await act(async () => { endFlight('place:a'); });
    assert.equal(seen.at(-1), false, 'a flight cut short gives the picture back');
    ui.unmount();
    assert.match(source('src/screens/PlaceScreen.tsx'), /opacity: awaiting \? 0 : 1/);
  });

  test('a page never takes in another page\'s photograph, nor ends it', () => {
    launch('place:a');
    landFlight('place:b', hero, 20);
    flightReady('place:b');
    endFlight('place:b');
    assert.equal(currentFlight()?.to, null);
    assert.equal(currentFlight()?.ready, false);
  });

  test('an old flight finishing leaves the new one alone', () => {
    launch('place:a');
    const old = currentFlight()!.id;
    launch('place:b');
    endFlight(old);
    assert.equal(currentFlight()?.key, 'place:b');
  });

  test('does not start from a card that has no size, or one that cannot be measured', () => {
    launchFlight({ key: 'place:a', uri: 'u', from: { x: 0, y: 0, width: 0, height: 0 }, fromRadius: 0 });
    assert.equal(currentFlight(), null);
    rectOf(null, () => assert.fail('nothing to measure'));
  });

  test('goes away by itself when no page takes it in', async () => {
    const ui = await mountScreen(h(PhotoFlight));
    const { act } = await import('react-test-renderer');
    await act(async () => { launch(); });
    assert.equal(ui.root.findAllByProps({ testID: 'photo-flight' }).length > 0, true);
    await act(async () => { await new Promise((r) => setTimeout(r, FLIGHT.noLandingMs + 80)); });
    assert.equal(currentFlight(), null);
    assert.equal(ui.root.findAllByProps({ testID: 'photo-flight' }).length, 0);
    ui.unmount();
  });

  test('the card opens the page whether or not the photograph can fly', () => {
    const cards = source('src/screens/home/cards.tsx');
    assert.match(cards, /onPress=\{\(\) => \{ photo\.launch\(\); onPress\(\); \}\}/);
    assert.match(cards, /!fitsWhole\(place\.photo\)/, 'a fitted logo stays where it is');
    assert.match(source('App.tsx'), /<PhotoFlight \/>/);
  });
});

describe('the rows of a page', () => {
  test('come one after another, and stop waiting longer past the fold', () => {
    assert.equal(riseDelay(0), 0);
    assert.ok(riseDelay(2) > riseDelay(1));
    assert.equal(riseDelay(40), riseDelay(RISE.mostSteps));
    assert.ok(riseDelay(40, RISE.afterPhotoMs) + RISE.forMs < 1000, 'the whole page is in within a second');
  });

  test('a later batch counts from its own first row, with no wait left over', () => {
    let clock = 0;
    const wait = rowOrder(RISE.afterPhotoMs, () => clock);
    assert.equal(wait(), RISE.afterPhotoMs);
    assert.equal(wait(), RISE.afterPhotoMs + RISE.stepMs);
    clock = 2000;
    assert.equal(wait(), 0);
    assert.equal(wait(), RISE.stepMs);
  });

  test('every row is there to be read from the start, and empty ones are not rows', async () => {
    const ui = await mountScreen(h(RiseRows, null, h(Button, { label: 'One', onPress() {} }), null, false, h(Button, { label: 'Two', onPress() {} })));
    assert.match(ui.text(), /One/);
    assert.match(ui.text(), /Two/);
    ui.unmount();
  });
});

describe('a button at work', () => {
  const face = (ui: any) => ui.root.findAllByProps({ testID: 'shrink-face' }).length > 0;

  test('comes in from both sides to a circle, and never past it', () => {
    assert.equal(circleInset(300, 48), 126);
    assert.equal(300 - 2 * circleInset(300, 48), 48);
    assert.equal(circleInset(40, 48), 0);
  });

  test('draws the circle only while busy, and still says what it is doing', async () => {
    const idle = await mountScreen(h(Button, { label: 'Send', onPress() {} }));
    assert.equal(face(idle), false);
    idle.unmount();
    const busy = await mountScreen(h(Button, { label: 'Send', busyLabel: 'Sending…', busy: true, onPress() {} }));
    assert.equal(face(busy), true);
    assert.ok(busy.root.findAllByProps({ accessibilityLabel: 'Sending…' }).length > 0);
    busy.unmount();
  });

  test('the camera\'s pages keep their words, and a text link has no face to shrink', async () => {
    const words = await mountScreen(h(Button, { label: 'Send', busyLabel: 'Sending…', busy: true, keepWords: true, onPress() {} }));
    assert.equal(face(words), false);
    assert.match(words.text(), /Sending…/);
    words.unmount();
    const link = await mountScreen(h(Button, { label: 'Again', variant: 'ghost', busy: true, onPress() {} }));
    assert.equal(face(link), false);
    link.unmount();
    for (const page of ['ShareSheet', 'ToInstagram']) assert.match(source(`src/components/clips/${page}.tsx`), /keepWords busyLabel/);
  });

  test('sign in and register draw the same circle', () => {
    for (const page of ['Login', 'Register']) assert.match(source(`src/screens/${page}Screen.tsx`), /<ShrinkFace shrink=\{shrink\}/);
  });
});
