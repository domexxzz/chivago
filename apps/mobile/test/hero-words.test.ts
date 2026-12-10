/**
 * Home's hero words stay readable over the photograph (UX review item 11).
 *
 * The greeting, the area's name, "ค้นหา เดินทาง และจดจำ" and the line under
 * it are white, set straight on the bay. The backdrop's veil darkens the whole
 * picture by about half, and where the picture is bright - the clouds behind
 * the greeting on a wide screen, the rocks behind the headline on a phone -
 * that was not enough. Measured on the page: the 12px greeting came to 4.10:1
 * at 1024px, where small text needs 4.5. Thai shows it first, because a tone
 * mark or an upper vowel is a few pixels of stroke sitting right on the
 * brightest part of the line.
 *
 * So the words get a shade of their own, under them and over the picture.
 * It has to hold for any picture, not this one: the backdrop says each area
 * gets its own photograph once somebody has taken it, so the guarantee below
 * is worked out for the worst pixel there could be - pure white.
 */

import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';
import { createElement as h } from 'react';
import { StyleSheet } from 'react-native';
import type { ReactTestInstance } from 'react-test-renderer';
import { AREAS } from '@chivago/core';
import { color, onFill } from '../src/theme/index.ts';
import { Hero } from '../src/screens/home/hero.tsx';
import { TravelHeroBackdrop } from '../src/components/Shell.tsx';
import { mountScreen } from './interact.ts';

type Rgb = [number, number, number];

const hex = (value: string): Rgb => [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16)) as Rgb;
const rgba = (value: string): { rgb: Rgb; alpha: number } => {
  const [r, g, b, a] = value.match(/[\d.]+/g)!.map(Number);
  return { rgb: [r!, g!, b!], alpha: a ?? 1 };
};
const over = (under: Rgb, layer: Rgb, alpha: number): Rgb => under.map((c, i) => c * (1 - alpha) + layer[i]! * alpha) as Rgb;
const luminance = ([r, g, b]: Rgb) => {
  const lin = (v: number) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
};
const contrast = (a: Rgb, b: Rgb) => {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

const styleOf = (node: ReactTestInstance) => StyleSheet.flatten(node.props.style) as Record<string, unknown> | undefined;

async function mountHero() {
  const area = AREAS.find((a) => a.key === 'samui')!;
  return mountScreen(h(Hero, { now: new Date('2026-09-02T11:00:00Z'), area, onOpenConcierge: () => {} }));
}

describe('the hero words carry their own shade', () => {
  test('a shade sits over the photograph and under the words, and nobody can tap or hear it', async () => {
    const ui = await mountHero();
    const scrim = ui.root.findAll((n) => n.props.testID === 'hero-scrim')[0];
    assert.ok(scrim, 'the words sit straight on the photograph');
    assert.equal(styleOf(scrim)?.pointerEvents, 'none', 'the shade would swallow taps meant for the page');
    assert.equal(scrim.props.accessible, false);

    // Paint order is tree order: after the backdrop, before the first word.
    const order = ui.root.findAll((n) => n.type === TravelHeroBackdrop || n.props.testID === 'hero-scrim'
      || (typeof n.props.children === 'string' && /Discover\. Travel/.test(n.props.children)));
    const first = (match: (n: ReactTestInstance) => boolean) => order.findIndex(match);
    const backdrop = first((n) => n.type === TravelHeroBackdrop);
    const shade = first((n) => n.props.testID === 'hero-scrim');
    const words = first((n) => typeof n.props.children === 'string');
    assert.ok(backdrop < shade && shade < words, `painted in the wrong order: backdrop ${backdrop}, shade ${shade}, words ${words}`);
    ui.unmount();
  });

  test('over a pure white photograph, white words still read at 4.5:1', async () => {
    /*
      Worked out for the backdrop's flat veil and this shade. Its diagonal
      gradient barely moves it (4.92 becomes 4.915 at its lightest end) and
      its wave shapes lie in the bottom of the hero, below the last word.
    */
    // The veil the backdrop lays over the whole picture, as it renders it...
    const ui = await mountHero();
    const veil = ui.root.findByType(TravelHeroBackdrop)
      .findAll((n) => typeof styleOf(n)?.backgroundColor === 'string' && String(styleOf(n)!.backgroundColor).startsWith('rgba('))[0];
    assert.ok(veil, 'could not find the backdrop\'s veil');
    const { rgb: veilRgb, alpha: veilAlpha } = rgba(String(styleOf(veil)!.backgroundColor));

    // ...and the shade the words sit on, as the hero renders it.
    const scrim = ui.root.findAll((n) => n.props.testID === 'hero-scrim')[0];
    assert.ok(scrim, 'there is no shade under the words');
    const scrimAlpha = Number(styleOf(scrim)?.opacity);
    const ink = scrim.findAll((n) => styleOf(n)?.backgroundColor === color.text)[0];
    assert.ok(ink, 'the shade is not drawn in the ink token');
    assert.ok(scrimAlpha > 0 && scrimAlpha < 1, `the shade's opacity is ${scrimAlpha}`);

    const worst = over(over([255, 255, 255], veilRgb, veilAlpha), hex(color.text), scrimAlpha);
    const ratio = contrast(hex(onFill.brandDeep), worst);
    assert.ok(ratio >= 4.5, `white words over a white photograph come to ${ratio.toFixed(2)}:1, small text needs 4.5`);

    // And it is a shade, not a wall: the bay should still be there.
    assert.ok(scrimAlpha <= 0.35, `at ${scrimAlpha} the shade buries the photograph`);
    ui.unmount();
  });

  test('the solid part reaches the last line of words, and only the fade passes behind the search field', async () => {
    /*
      The shade is placed from the hero's own layout: the words end
      `marginTop` above the search field, which is `minHeight` tall and sits
      `paddingBottom` above the hero's foot. Change any of those without the
      shade and its solid part stops short of the tagline - and every test
      above would still pass, because none of them can see layout.
    */
    const px = (value: unknown) => Number.parseFloat(String(value));
    const ui = await mountHero();
    const scrim = ui.root.findAll((n) => n.props.testID === 'hero-scrim')[0]!;
    const fade = scrim.findAll((n) => n.props.preserveAspectRatio === 'none')[0];
    assert.ok(fade, 'the shade has no fade');
    const search = ui.root.findAll((n) => n.props.accessibilityLabel === 'Ask where to go' && typeof n.props.onPress === 'function')[0]!;
    let hero: ReactTestInstance | null = scrim.parent;
    while (hero && styleOf(hero)?.paddingBottom === undefined) hero = hero.parent;
    assert.ok(hero, 'could not find the hero around the shade');

    const wordsEnd = px(styleOf(search)?.marginTop) + px(styleOf(search)?.minHeight) + px(styleOf(hero)?.paddingBottom);
    const solidEnd = px(styleOf(scrim)?.bottom) + px(fade.props.height);
    assert.equal(solidEnd, wordsEnd, `the solid shade ends ${solidEnd}px above the hero's foot, the words ${wordsEnd}px`);
    assert.ok(px(styleOf(scrim)?.bottom) >= px(styleOf(hero)?.paddingBottom), 'the fade runs on past the search field');
    ui.unmount();
  });
});
