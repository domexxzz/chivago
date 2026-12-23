/**
 * Home answers what to do now, instead of listing everything the app does.
 *
 * UX review item 5: on chivargo.com at 390x844 Home was 3,323px tall, with 50
 * tap targets in eleven blocks - a contents page, not an answer. The owner
 * chose to keep all eight doors and cut the tail:
 *
 *   - the score card and the greeter card have since left too (docs/86), and
 *     the weather went UP rather than out: a mark in the bar, with a band on
 *     the page for a warning or for not knowing. See WeatherAction.tsx.
 *   - the rail of every place and service becomes the three places to go,
 *     in the order the head names, with "See all" to the map
 *   - the board moves to the Community screen, where the posts already are
 *     (its tests moved with it, to community-feed-screen.test.ts)
 *   - the deals card, the companions card and the box of points, passport
 *     and companions leave: the Deals door, the Collect tab and the profile
 *     already lead to each, and the box was mostly zeros (item 8)
 */

import { strict as assert } from 'node:assert';
import { afterEach, beforeEach, describe, test } from 'node:test';
import { createElement as h } from 'react';
import { HomeScreen } from '../src/screens/HomeScreen.tsx';
import { mount, mountScreen, offline, server } from './interact.ts';
import { resetControl, control } from './stubs/native.mjs';
import * as fx from './fixtures.ts';
import { __setAreaForTests } from '../src/state/area.ts';

const noop = () => {};
const props = {
  onOpenMap: noop, onOpenQuests: noop, onOpenQuest: noop, onOpenWallet: noop,
  onOpenImpact: noop, onOpenConcierge: noop, onOpenSafety: noop, onOpenParty: noop,
  onOpenProfile: noop,
  now: new Date('2026-09-02T02:00:00Z'),
};

const sky = {
  provenance: 'live', observedAt: '2026-10-24T15:45:00.000Z', source: 'Open-Meteo · forecast and marine',
  provider: 'open-meteo', readingKind: 'forecast', officialAlertStatus: 'none', officialAlerts: [],
  waveHeightM: 0.1, wavePeriodS: 2.35, tempC: 24.4, rainMm: 0, windKn: 3, weatherCode: 3,
};

const routes = (over: Record<string, unknown> = {}) => ({
  '/places': [fx.place()],
  '/areas/samui/weather': sky,
  ...over,
});

/** The place rows, once each: a row's label rides on more than one node. */
const rowLabels = (ui: { labels: () => string[] }): string[] =>
  [...new Set(ui.labels().filter((l) => /Healthy Score/.test(l)))];

let restore: (() => void) | null = null;
beforeEach(() => { __setAreaForTests('samui'); });
afterEach(() => { restore?.(); restore = null; resetControl(); });

describe('Home has lost its tail', () => {
  test('no board, deals card, companions card or box of zeros, and it asks for none of them', async () => {
    const s = server(routes()); restore = s.restore;
    const ui = await mountScreen(h(HomeScreen, props));
    const said = ui.text();
    assert.doesNotMatch(said, /The board/, 'the board is still on Home');
    assert.doesNotMatch(said, /TRAVEL MARKETPLACE/, 'the deals card is still on Home');
    assert.doesNotMatch(said, /Island Companions/i, 'the companions card is still on Home');
    assert.doesNotMatch(said, /\/ 77/, 'the passport box is still on Home');
    for (const gone of ['/wallet', '/passport', '/companions', '/areas/samui/board', '/shops']) {
      assert.ok(!s.calls.some((c) => c.path.startsWith(gone)), `Home still asks for ${gone}`);
    }
    ui.unmount();
  });

  test('all eight doors are still there', async () => {
    const s = server(routes()); restore = s.restore;
    const ui = await mountScreen(h(HomeScreen, {
      ...props, onOpenStays: noop, onOpenSummon: noop, onOpenCommunity: noop, onOpenMarket: noop,
    }));
    for (const door of ['Map', 'Stays & tours', 'Game&Quest', 'Wallet', 'Deals', 'Party', 'Gashapon', 'Community']) {
      assert.ok(ui.find(door), `the ${door} door is missing`);
    }
    ui.unmount();
  });
});

describe('the score card has left Home', () => {
  test('no area average, no ring, and Home does not claim to lead with one', async () => {
    const s = server(routes()); restore = s.restore;
    const ui = await mountScreen(h(HomeScreen, props));
    const said = ui.text();
    assert.doesNotMatch(said, /Average score across/, 'the area average is back');
    assert.doesNotMatch(said, /\/100/, 'the ring is back');
    assert.equal(ui.find(/out of 100/), undefined, 'the ring is back for a screen reader');
    // The numbers that have a breakdown behind them stayed: each place row.
    assert.match(said, /82/, "a place's own score went with the average");
    ui.unmount();
  });

  test('the greeter card has left with it', async () => {
    const s = server(routes()); restore = s.restore;
    const ui = await mountScreen(h(HomeScreen, props));
    assert.doesNotMatch(ui.text(), /CHANGCHANG/i, 'the mascot card is back on Home');
    ui.unmount();
  });
});

/*
  THE WEATHER MARK, and the one rule that had to survive being shrunk into a
  44pt corner: a picture lies about a quiet sea better than a sentence does.
  Four states, and the two that are not quiet put a band on the page where
  nobody has to press anything to find them.

  Every test in here that asserts something is on the page asserts it WITHOUT
  pressing first. That is the whole test.
*/
describe('the weather is a mark on the bar', () => {
  test('checked and quiet: the bar carries the reading and the page carries nothing', async () => {
    const s = server(routes()); restore = s.restore;
    const ui = await mountScreen(h(HomeScreen, props));
    const said = ui.text();
    assert.match(said, /24°/, 'the mark does not carry the temperature');
    // Nothing about the sea, the warnings or the figures is on the page.
    assert.doesNotMatch(said, /Wave period|Rainfall now/, 'the figures are on the page');
    assert.doesNotMatch(said, /No active TMD warning/, 'a quiet check still drew a band');
    assert.doesNotMatch(said, /Alerts & ferry status/, 'a quiet check still drew a band');
    // Heard in full, because "24°" alone in a corner is not a weather report.
    assert.ok(ui.find(/^Today’s weather & sea · 24\.4°C · Overcast · Waves 0\.1 m$/), 'the spoken mark drops the reading');
    ui.unmount();
  });

  test('a press opens the figures, exactly as the card always gave them', async () => {
    const s = server(routes()); restore = s.restore;
    const ui = await mountScreen(h(HomeScreen, props));
    await ui.press(/^Today’s weather & sea/);
    const open = ui.text();
    assert.match(open, /Wave period/);
    assert.match(open, /Rainfall now/);
    assert.match(open, /Alerts & ferry status/);
    assert.match(open, /FORECAST/, 'the sheet does not say the reading is modelled');
    ui.unmount();
  });

  test('an official warning is never behind the press', async () => {
    const warned = {
      ...sky, officialAlertStatus: 'active',
      officialAlerts: [{
        title: 'คลื่นลมแรงบริเวณอ่าวไทย', headline: 'เดินเรือด้วยความระมัดระวัง',
        announcedAt: '2026-10-24T09:00:00.000Z', effectiveFrom: null, effectiveUntil: null,
        url: 'https://www.tmd.go.th/warning/8', source: 'TMD',
      }],
    };
    const s = server(routes({ '/areas/samui/weather': warned })); restore = s.restore;
    const ui = await mountScreen(h(HomeScreen, props));
    const said = ui.text();
    assert.match(said, /TMD: คลื่นลมแรงบริเวณอ่าวไทย/, 'a warning hid behind the mark');
    // And the mark itself stops being a sun: a reader who only glances at the
    // corner must not read a warned day as a fine one.
    assert.match(said, /Alert/, 'the mark in the bar still reads as an ordinary day');
    assert.ok(
      ui.labels().some((l) => /^Today’s weather & sea · .*TMD: คลื่นลมแรงบริเวณอ่าวไทย/.test(l)),
      'the spoken mark does not carry the warning',
    );
    ui.unmount();
  });

  test('nor is the fact that the warnings could not be checked', async () => {
    // A quiet corner with nothing about warnings reads as "no warnings". When
    // TMD's feed is down, the page has to say it could not look - the mark is
    // 44pt and cannot carry the difference on its own.
    const unchecked = { ...sky, officialAlertStatus: 'unavailable', officialAlerts: [] };
    const s = server(routes({ '/areas/samui/weather': unchecked })); restore = s.restore;
    const ui = await mountScreen(h(HomeScreen, props));
    assert.match(ui.text(), /Official TMD warnings or ferry status are unavailable/);
    ui.unmount();
  });

  test('when the forecast cannot be reached the page says so, not a calm sea', async () => {
    const s = server(routes({ '/areas/samui/weather': offline() })); restore = s.restore;
    const ui = await mountScreen(h(HomeScreen, props));
    const said = ui.text();
    assert.match(said, /Could not reach the forecast/);
    assert.doesNotMatch(said, /Waves 0(\.0)? m/);
    // THE RULE THE WHOLE MOVE RISKED. With no reading at all the mark must
    // not show a temperature it does not have, and must not look settled.
    assert.doesNotMatch(said, /\d+°/, 'the mark invented a temperature');
    ui.unmount();
  });

  test('while it is still reading, the mark judges nothing either way', async () => {
    // Before the answer lands nothing has failed and nothing is known. A sun
    // would be a lie; a warning would be a different one.
    const s = server(routes()); restore = s.restore;
    // Mounted and NOT settled: this is the frame before any answer lands.
    const ui = mount(h(HomeScreen, props));
    const said = ui.text();
    assert.doesNotMatch(said, /Alert|Could not reach the forecast|unavailable/, 'it called a verdict before reading');
    assert.doesNotMatch(said, /\d+°/, 'it showed a temperature before reading one');
    ui.unmount();
  });
});

describe('three places to go, not every place there is', () => {
  const at = (id: string, lat: number, layer = 'Green') =>
    fx.place({ id, name: { en: `Place ${id}`, th: `ที่ ${id}` }, lat, lng: 100.0617, layer: layer as never });

  test('three rows at most, and a hospital is not one of them', async () => {
    const hospital = fx.place({
      id: 'hospital', name: { en: 'Samui Hospital', th: 'โรงพยาบาลสมุย' }, layer: 'Safe', meta: 'Hospital · Air modelled',
    });
    // The Safe layer is not the test: Chaweng and the libraries are Safe too.
    const library = fx.place({
      id: 'library', name: { en: 'Place library', th: 'ห้องสมุด' }, layer: 'Safe', meta: 'Library · Indoor', lat: 9.5359,
    });
    const s = server(routes({ '/places': [hospital, library, at('b', 9.54), at('c', 9.55), at('d', 9.56)] }));
    restore = s.restore;
    control.position = { coords: { latitude: 9.5357, longitude: 100.0617, accuracy: 12 } };
    const ui = await mountScreen(h(HomeScreen, props));
    const rows = rowLabels(ui);
    assert.equal(rows.length, 3, `Home listed ${rows.length} places`);
    assert.ok(!rows.some((r) => /Hospital/.test(r)), 'a hospital was offered as somewhere to go');
    assert.match(rows[0] ?? '', /library/, 'a Safe-layer library was left out with the hospital');
    ui.unmount();
  });

  test('nearest first when there is a position, and the head says so', async () => {
    const s = server(routes({ '/places': [at('far', 9.6), at('near', 9.527)] })); restore = s.restore;
    control.position = { coords: { latitude: 9.5262, longitude: 100.0518, accuracy: 12 } };
    const ui = await mountScreen(h(HomeScreen, props));
    const rows = rowLabels(ui);
    assert.match(rows[0] ?? '', /Place near/);
    assert.match(ui.text(), /Nearest first/);
    ui.unmount();
  });

  test('See all opens the map', async () => {
    let map = 0;
    const s = server(routes()); restore = s.restore;
    const ui = await mountScreen(h(HomeScreen, { ...props, onOpenMap: () => { map += 1; } }));
    await ui.press(/^See all: Places/);
    assert.equal(map, 1);
    ui.unmount();
  });

  test('a row opens its place', async () => {
    const opened: string[] = [];
    const s = server(routes()); restore = s.restore;
    const ui = await mountScreen(h(HomeScreen, { ...props, onOpenPlace: (id: string) => opened.push(id) }));
    await ui.press(/^Chaweng Beach/);
    assert.deepEqual(opened, ['chaweng']);
    ui.unmount();
  });
});
