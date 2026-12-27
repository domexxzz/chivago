/**
 * What the drawn island is asked to name, and in which language.
 *
 * Measured on chivargo.com on 19 December, 390x844: 38 pins on the road map,
 * 13 of them reachable by a tap in their middle; seven of eighteen places
 * named on the island, in English to a Thai reader. These are the rules that
 * replaced both.
 */

import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';

import { SEED_PLACES } from '@chivago/core';

import { islandPlacePins, islandQuestPins, islandShopPin } from '../src/components/island-pins.ts';
import { dioramaPage } from '../src/components/IslandDiorama.tsx';
import { setLocale } from '../src/i18n/locale.ts';

const name = (en: string, th: string) => ({ en, th, zh: en });
const place = (id: string, en: string, th: string, lat: number, lng: number) => ({ id, name: name(en, th), lat, lng });
const quest = (id: string, th: string, lat: number, lng: number) => ({ id, name: name(th, th), where: name('there', 'ที่นั่น'), lat, lng });

afterEach(() => { setLocale('en'); });

describe('places on the island', () => {
  const pier = place('sc-pier', 'Tha Lang pier', 'ท่าเรือเกาะสีชัง (ท่าล่าง)', 13.16144, 100.81044);
  const unknown = place('new-place', 'Somewhere new', 'ที่ใหม่', 13.15, 100.81);

  test('a Thai reader gets Thai names, short enough for a map', () => {
    setLocale('th');
    assert.equal(islandPlacePins([pier], 'koh-sichang')[0]!.name, 'ท่าเรือท่าล่าง');
  });

  test('a place nobody wrote a short name for still gets its own name and its own spot', () => {
    setLocale('th');
    const [pin] = islandPlacePins([unknown], 'koh-sichang');
    assert.equal(pin!.name, 'ที่ใหม่');
    assert.ok(Number.isFinite(pin!.x) && Number.isFinite(pin!.z));
  });

  test('the landmarks are named before anything else, whatever order the API sends', () => {
    const pins = islandPlacePins([unknown, pier], 'koh-sichang');
    assert.deepEqual(pins.map((p) => p.id), ['sc-pier', 'new-place']);
  });

  test('a Chinese reader meets the palace and the beach under the names their own pages use', () => {
    setLocale('zh');
    const seeded = SEED_PLACES.filter((p) => ['sc-palace', 'sc-thamphang'].includes(p.id));
    assert.equal(seeded.length, 2);
    for (const spot of seeded) {
      const [pin] = islandPlacePins([spot], 'koh-sichang');
      assert.ok(spot.name.zh!.startsWith(pin!.name), `${pin!.name} on the map, ${spot.name.zh} on its page`);
    }
  });

  test('what the concierge marked is named first and says so', () => {
    const pins = islandPlacePins([pier, unknown], 'koh-sichang', new Set(['new-place']));
    assert.deepEqual(pins.map((p) => [p.id, p.marked ?? false]), [['new-place', true], ['sc-pier', false]]);
  });

  test('a shop somebody picked stands on the island too, unless nobody knows where it is', () => {
    const shop = { id: 's1', name: 'Noodle shop', lat: 13.16, lng: 100.81 };
    const pin = islandShopPin(shop, 'koh-sichang');
    assert.equal(pin?.name, 'Noodle shop');
    assert.ok(Number.isFinite(pin!.x) && Number.isFinite(pin!.z));
    assert.equal(islandShopPin({ ...shop, lat: null, lng: null }, 'koh-sichang'), null);
    assert.equal(islandShopPin(null, 'koh-sichang'), null);
  });

  test('an island with no drawing gets no pins', () => {
    assert.deepEqual(islandPlacePins([pier], 'nowhere'), []);
  });
});

describe('quests on the island', () => {
  const shops = [quest('q-a', 'หนึ่ง', 13.16006, 100.80982), quest('q-b', 'สอง', 13.16006, 100.80982)];
  const shore = [29, 30, 31].map((n, i) => quest(`q-sg-shore-${n}`, `ช่วง ${n}`, 13.126 + i * 0.004, 100.8077));

  test('two quests at one spot are one pin that holds both', () => {
    const pins = islandQuestPins(shops, 'koh-sichang');
    assert.equal(pins.length, 1);
    assert.deepEqual(pins[0]!.questIds, ['q-a', 'q-b']);
  });

  test('the shoreline stretches are one name, with every stretch still marked', () => {
    setLocale('th');
    const pins = islandQuestPins([...shore, ...shops], 'koh-sichang');
    assert.equal(pins.length, 2);
    const coast = pins.find((p) => p.questIds.length === 3)!;
    assert.match(coast.name, /ชายฝั่ง/);
    assert.equal(coast.spots.length, 3);
  });

  test('a single quest wears its own name', () => {
    setLocale('th');
    assert.equal(islandQuestPins([shops[0]!], 'koh-sichang')[0]!.name, 'หนึ่ง');
  });
});

describe('the island page', () => {
  const page = dioramaPage('koh-sichang', '');

  test('names are real buttons', () => {
    assert.match(page, /createElement\('button'\)/);
  });

  test('the line from a name to its dot is drawn over the whole screen', () => {
    // Turned and stretched by transform alone, so no line has a box it can be cut off by.
    assert.match(page, /#leads\{position:absolute;inset:0/);
    assert.match(page, /rotate\(' \+ Math\.atan2/);
    assert.doesNotMatch(page, /<svg id="leads"/);
  });

  test('its controls stay clear of the bar above and the sheet below', () => {
    assert.match(page, /#zoom\{[^}]*var\(--bottom\)/);
    assert.match(page, /#rose\{[^}]*var\(--top\)/);
  });
});
