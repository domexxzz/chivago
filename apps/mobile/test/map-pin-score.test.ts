/**
 * Every place pin wears its score.
 *
 * The pins used to be a category mark and nothing else: the Healthy Score,
 * the one number the map exists to show, was only in the pin's spoken label.
 * Somebody looking at the map saw what kind of place each pin was and had to
 * tap it to learn whether it was worth going to.
 *
 * The badge is coloured from the tokens by the same rule as everywhere else
 * a score is green (`isHighScore`, 85): accent with its own on-fill ink at
 * or over the line, the plain surface under it. No hex of its own.
 */

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';

import { HIGH_SCORE_THRESHOLD, areaByKey, type ScoredPlace } from '@chivago/core';
import { color, onFill } from '../src/theme/index.ts';
import { mountScreen } from './interact.ts';
import { PlaceMapMarker, placeScoreHtml, placeScoreVisual } from '../src/components/place-map-marker.tsx';
import { SamuiMap } from '../src/components/SamuiMap.tsx';

const noop = () => {};

const place = (id: string, healthyScore: number) => ({
  id, name: { en: `Place ${id}`, th: `สถานที่ ${id}` }, short: id, province: 'TH-20', layer: 'culture',
  lat: 13.15, lng: 100.815, healthyScore, crowd: 'quiet', signals: [], address: 'Ko Sichang', openNow: true,
}) as unknown as ScoredPlace;

describe('the score badge takes its colours from the tokens', () => {
  test('at the line it is the accent, with the accent’s own ink', () => {
    assert.equal(HIGH_SCORE_THRESHOLD, 85, 'the threshold moved; the badge follows isHighScore, so revisit these');
    assert.deepEqual(placeScoreVisual(85), { high: true, fill: color.accent, ink: onFill.accent });
    assert.deepEqual(placeScoreVisual(100), { high: true, fill: color.accent, ink: onFill.accent });
  });

  test('under the line it is the plain surface, never green', () => {
    assert.deepEqual(placeScoreVisual(84), { high: false, fill: color.surface, ink: color.text });
    assert.deepEqual(placeScoreVisual(0), { high: false, fill: color.surface, ink: color.text });
  });
});

describe('the browser pin carries the badge', () => {
  test('the number is printed, and a high score is marked high', () => {
    const html = placeScoreHtml(place('a', 91));
    assert.match(html, />91</, 'the score is not printed on the pin');
    assert.match(html, /cg-score-high/);
    assert.match(html, /aria-hidden="true"/, 'the pin’s own label already says the score; the badge would say it twice');
  });

  test('a low score is printed without the high mark', () => {
    const html = placeScoreHtml(place('b', 62));
    assert.match(html, />62</);
    assert.doesNotMatch(html, /cg-score-high/);
  });

  test('a fractional score is rounded, and nothing but a number gets in', () => {
    assert.match(placeScoreHtml(place('c', 84.6)), />85</);
    assert.match(placeScoreHtml(place('d', Number.NaN)), />–</, 'a missing score printed NaN');
  });
});

describe('the drawn pin carries the badge', () => {
  test('the island drawing’s pin prints the score on the accent when it is high', async () => {
    const ui = await mountScreen(h(PlaceMapMarker, { place: place('e', 88) }));
    assert.match(ui.text(), /88/, 'the native pin does not show its score');
    const badge = ui.root.findAll((n) => n.props.testID === 'place-score', { deep: true })[0];
    assert.ok(badge, 'no badge on the native pin');
    const style = [badge.props.style].flat(Infinity).reduce((a, s) => ({ ...a, ...(s ?? {}) }), {}) as { backgroundColor?: string };
    assert.equal(style.backgroundColor, color.accent);
    ui.unmount();
  });

  test('the area map’s page hands each pin its badge, and says the score aloud', async () => {
    const area = areaByKey('koh-sichang');
    const places = [place('f', 90), place('g', 70)];
    const ui = await mountScreen(h(SamuiMap, { area, places, onSelect: noop, height: 344, shops: [] }));
    const view = ui.root.findAll((n) => typeof n.props.source?.html === 'string', { deep: true })[0];
    assert.ok(view, 'no map page was rendered');
    const pins = /"pins":(\[.*?\]),"shopPins"/s.exec(String(view.props.source.html));
    assert.ok(pins, 'the page carries no pin data');
    const data = JSON.parse(pins[1]!) as { id: string; label: string; badge: string }[];
    const byId = new Map(data.map((p) => [p.id, p]));
    assert.match(byId.get('f')!.badge, />90</);
    assert.match(byId.get('f')!.badge, /cg-score-high/);
    assert.match(byId.get('g')!.badge, />70</);
    assert.match(byId.get('f')!.label, /90/, 'the page pin’s label does not say the score');
    ui.unmount();
  });
});
