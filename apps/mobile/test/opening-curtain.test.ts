/**
 * The title card the app opens with (owner's call, 22 December).
 *
 * What is worth guarding is not how it looks but the three ways a curtain
 * goes wrong quietly: it comes back every time something re-renders, it makes
 * a visitor wait, or it talks to a screen reader about a logo.
 */

import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { afterEach, describe, test } from 'node:test';
import { createElement as h } from 'react';

import { OpeningCurtain } from '../src/components/opening/OpeningCurtain.tsx';
import {
  OPENING, OPENING_TOTAL_MS, SKIP_LIFT_MS, markOpeningPlayed, openingPending, resetOpeningForTests,
} from '../src/components/opening/timeline.ts';
import { NEAR_SWELL, SWELLS } from '../src/components/opening/waves.ts';
import { mountScreen } from './interact.ts';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('the opening plays once per open', () => {
  afterEach(() => resetOpeningForTests());

  test('a fresh run of the app owes its opening', () => {
    assert.equal(openingPending(), true);
  });

  test('asking again does not use it up - strict mode asks twice', () => {
    openingPending();
    assert.equal(openingPending(), true);
  });

  test('once it has played, moving around the app never brings it back', () => {
    markOpeningPlayed();
    assert.equal(openingPending(), false);
  });

  test('App reads the flag through state, and marks it played when the curtain is gone', () => {
    const app = read('../App.tsx');
    assert.match(app, /useState\(openingPending\)/);
    assert.match(app, /<OpeningCurtain onDone=\{\(\) => \{ markOpeningPlayed\(\); setOpening\(false\); \}\} \/>/);
  });
});

describe('the opening never makes anybody wait long', () => {
  test('the whole thing is under two seconds', () => {
    assert.ok(OPENING_TOTAL_MS < 2000, `${OPENING_TOTAL_MS} ms`);
  });

  test('the beats run in order: mark, then name, then the lift', () => {
    assert.ok(OPENING.markIn.at < OPENING.nameOut.at);
    assert.ok(OPENING.nameOut.at + OPENING.nameOut.for <= OPENING.lift.at);
  });

  test('a tap sends it up faster than it would have gone by itself', () => {
    assert.ok(SKIP_LIFT_MS < OPENING.lift.for);
  });

  test('reduce-motion gets a hold and a fade, shorter than the full opening', () => {
    assert.ok(OPENING.stillHold + OPENING.stillFade < OPENING_TOTAL_MS);
  });
});

describe('the curtain on the screen', () => {
  test('shows the mark and the name', async () => {
    const ui = await mountScreen(h(OpeningCurtain, { onDone: () => {} }));
    assert.match(ui.text(), /ChivarGo/);
    ui.unmount();
  });

  test('never cuts the name short - it came out as "Chiva…" on a phone', async () => {
    /*
      The name's clip was given a width measured off a hidden copy, and the
      name was held to one line. A phone measured that copy before the heading
      font arrived, so the real name was wider than its box and got an
      ellipsis. The clip now sizes itself to the name: no set width, no line
      limit anywhere on the curtain.
    */
    const ui = await mountScreen(h(OpeningCurtain, { onDone: () => {} }));
    const curtain = ui.root.findByProps({ testID: 'opening-curtain' });
    const limited = curtain.findAll((n) => n.props.numberOfLines !== undefined);
    assert.equal(limited.length, 0, 'nothing on the curtain may be held to a number of lines');
    const clip = ui.root.findAllByProps({ testID: 'opening-name-clip' })[0];
    assert.ok(clip, 'the name sits in its clip');
    const style = [clip.props.style].flat(9).filter(Boolean);
    assert.ok(style.some((st: { overflow?: string }) => st.overflow === 'hidden'), 'and the clip hides it until it slides out');
    assert.ok(style.every((st: { width?: unknown }) => st.width === undefined), 'the clip takes the width of the name, not a width given to it');
    assert.match(ui.text(), /ChivarGo/);
    assert.doesNotMatch(ui.text(), /…/);
    ui.unmount();
  });

  test('tells a screen reader nothing: the page underneath already says the name', async () => {
    const ui = await mountScreen(h(OpeningCurtain, { onDone: () => {} }));
    const curtain = ui.root.findByProps({ testID: 'opening-curtain' });
    assert.equal(curtain.props.accessibilityElementsHidden, true);
    assert.equal(curtain.props.importantForAccessibility, 'no-hide-descendants');
    assert.equal(curtain.props['aria-hidden'], true);
    ui.unmount();
  });

  test('a tap anywhere is a way through', async () => {
    const ui = await mountScreen(h(OpeningCurtain, { onDone: () => {} }));
    const skip = ui.root.findByProps({ testID: 'opening-curtain-skip' });
    assert.equal(typeof skip.props.onPress, 'function');
    ui.unmount();
  });
});

describe('the sea the curtain leaves behind', () => {
  test('the login card stands the same swells up behind its white curve', () => {
    const login = read('../src/screens/LoginScreen.tsx');
    assert.match(login, /SWELLS\.map/);
    assert.match(login, /d=\{NEAR_SWELL\} fill="#FFFFFF"/);
  });

  test('the furthest swell is the palest, so the sea reads as depth', () => {
    assert.equal(SWELLS.length, 2);
    assert.ok(SWELLS[0].opacity < SWELLS[1].opacity);
    assert.match(NEAR_SWELL, /^M0 /);
  });

  test('the page is blue before the app arrives, so it does not flash white first', () => {
    assert.match(read('../public/index.html'), /#root:empty \{\s*background: #0077B6;/);
    assert.match(read('../app.json'), /"splash": \{\s*"resizeMode": "contain",\s*"backgroundColor": "#0077B6"/);
  });
});
