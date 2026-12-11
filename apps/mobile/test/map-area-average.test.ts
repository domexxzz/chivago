/**
 * The area average, at the head of the list it averages.
 *
 * It used to be a 48/100 card on Home. docs/86 §9 asked where it should go and
 * §11 answers: to the one screen where the places behind it are in view, since
 * an average has no breakdown of its own and the list IS its explanation.
 *
 * These tests pin the three things that make the header honest rather than
 * decorative: it describes the visible set, it carries its weakest input, and
 * it draws nothing at all when nothing was measured.
 */

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';

import { type ScoredPlace } from '@chivago/core';
import { mountScreen } from './interact.ts';
import { MapFeed } from '../src/screens/map/feed.tsx';

const noop = () => {};

/** One place with the given score, and one component at the given freshness. */
const place = (id: string, healthyScore: number, provenance = 'live') => ({
  id, name: { en: `Place ${id}`, th: `สถานที่ ${id}` }, short: id, province: 'TH-20',
  layer: 'culture', lat: 13.15, lng: 100.815, healthyScore, crowd: 'quiet',
  signals: [], address: 'Ko Sichang', openNow: true,
  breakdown: {
    total: healthyScore,
    components: [{
      key: 'aqi', label: { en: 'Air quality', th: 'คุณภาพอากาศ' },
      display: '42 AQI', subScore: healthyScore, weight: 1, provenance,
    }],
  },
}) as unknown as ScoredPlace;

const feed = async (visible: ScoredPlace[]) => mountScreen(
  h(MapFeed, { visible, visibleShops: [], onOpenPlace: noop, onOpenShop: noop }),
);

describe('the list says what the places under it average', () => {
  test('the figure is the mean of the rows on screen', async () => {
    const ui = await feed([place('a', 40), place('b', 100)]);
    assert.match(ui.text(), /70\/100/, 'the average of the visible rows is not in the header');
  });

  /*
    The number belongs to the list, not to the island. A filter that hides half
    the places has to change it, or the header is describing places the reader
    cannot see - which is the whole reason this number is allowed here and was
    not allowed on Home.
  */
  test('filtering the list changes the figure', async () => {
    assert.match((await feed([place('a', 40), place('b', 100)])).text(), /70\/100/);
    assert.match((await feed([place('a', 40)])).text(), /40\/100/);
  });

  test('it carries its weakest input, never Live borrowed from its best', async () => {
    const mixed = (await feed([place('a', 80, 'live'), place('b', 90, 'stale')])).text();
    assert.doesNotMatch(mixed, /ข้อมูลสด|Live/,
      'an average containing a stale reading reported itself as live');
    assert.match(mixed, /ข้อมูลล่าสุด|Last known/,
      'the stalest input behind the average is not named');
  });

  test('nothing measured draws no number at all, not a zero', async () => {
    const empty = (await feed([])).text();
    assert.doesNotMatch(empty, /\/100/,
      'an area with no places showed a score; 0/100 reads as a catastrophic island');
  });
});
