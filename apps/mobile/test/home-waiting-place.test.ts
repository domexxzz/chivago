import { strict as assert } from 'node:assert';
import { afterEach, beforeEach, describe, test } from 'node:test';
import { createElement as h } from 'react';
import type { ScoredPlace } from '@chivago/core';

import { HomeScreen } from '../src/screens/HomeScreen.tsx';
import { setLocale } from '../src/i18n/locale.ts';
import { __setAreaForTests } from '../src/state/area.ts';
import { mountScreen, offline, server } from './interact.ts';
import { control, resetControl } from './stubs/native.mjs';
import * as fx from './fixtures.ts';

/**
 * The place that has gone longest without a check-in, on Home.
 *
 * Which place is chosen is held in core. These hold the page: that the card is
 * there when a place has waited and nowhere else, that it opens that place,
 * that no place is offered twice, and that a warning takes it away.
 */

/** 10:00 on the island. */
const NOW = new Date('2026-12-26T03:00:00Z');
const noop = () => {};
const opened: string[] = [];
const props = {
  onOpenMap: noop, onOpenQuests: noop, onOpenQuest: noop, onOpenWallet: noop, onOpenImpact: noop,
  onOpenConcierge: noop, onOpenSafety: noop, onOpenParty: noop, onOpenProfile: noop,
  onOpenPlace: (id: string) => { opened.push(id); }, now: NOW,
};
const sky = {
  waveHeightM: 0.3, wavePeriodS: 3, tempC: 27, rainMm: 0, windKn: 6, weatherCode: 1, source: 'Open-Meteo',
  observedAt: NOW.toISOString(), provenance: 'live', provider: 'open-meteo', readingKind: 'forecast',
  officialAlertStatus: 'none', officialAlerts: [],
};
const warned = {
  ...sky, officialAlertStatus: 'active',
  officialAlerts: [{ id: 'a', title: 'Strong wind', severity: 'warning', issuedAt: NOW.toISOString(), url: null }],
};
const sichang = (id: string, name: string, meta: string, days: number | null | undefined): ScoredPlace => fx.place({
  id, name: { en: name, th: name }, meta, province: 'TH-20', lat: 13.15, lng: 100.81,
  crowd: {
    checkinsLastHour: 0, windowMinutes: 60, countedAt: NOW.toISOString(),
    ...(days === undefined ? {} : { daysSinceCheckin: days }),
  },
});
const beach = (days: number | null | undefined) => sichang('sc-thamphang', 'Tham Phang Beach', 'Beach · Outdoor', days);
const palace = (days: number | null) => sichang('sc-palace', 'Phra Chudadhuj Palace', 'Palace grounds · Outdoor', days);
const pier = (days: number | null) => sichang('sc-pier', 'Tha Lang pier', 'Ferry pier · Outdoor', days);

let restore: (() => void) | null = null;
beforeEach(() => {
  __setAreaForTests('koh-sichang');
  setLocale('en');
  opened.length = 0;
  control.permission = { granted: false, status: 'denied' };
});
afterEach(() => { restore?.(); restore = null; resetControl(); setLocale('en'); });

const home = async (places: ScoredPlace[], weather: unknown = sky, over: Partial<typeof props> = {}) => {
  const s = server({ '/places': places, '/quests': { quests: [], progress: {} }, '/areas/koh-sichang/weather': weather });
  restore = s.restore;
  return mountScreen(h(HomeScreen, { ...props, ...over }));
};

describe('the place waiting for a visitor', () => {
  test('names the place, the days since anybody checked in, and opens it', async () => {
    const ui = await home([pier(30), beach(9), palace(4)]);
    assert.match(ui.text(), /Waiting for a visitor/);
    assert.match(ui.text(), /No one has checked in here for 9 days/);
    await ui.press(/^Tham Phang Beach, No one has checked in/);
    assert.deepEqual(opened, ['sc-thamphang']);
    ui.unmount();
  });

  test('is not offered a second time in the list under it', async () => {
    const ui = await home([pier(0), beach(9), palace(1)]);
    const rows = [...new Set(ui.labels().filter((l) => /Healthy Score/.test(l)))];
    assert.ok(!rows.some((l) => /Tham Phang/.test(l)), rows.join(' | '));
    assert.equal(rows.length, 2);
    ui.unmount();
  });

  test('says so when nobody ever has, with no number', async () => {
    const ui = await home([beach(null), palace(40)]);
    assert.match(ui.text(), /No one has checked in here with ChivarGo yet/);
    assert.doesNotMatch(ui.text(), /for \d+ days/);
    ui.unmount();
  });

  test('a place with a gate says to check its hours, and a beach does not', async () => {
    const gate = await home([palace(9)]);
    assert.match(gate.text(), /Check the opening hours/);
    gate.unmount(); restore?.();
    const open = await home([beach(9)]);
    assert.doesNotMatch(open.text(), /opening hours/);
    open.unmount();
  });

  test('carries the place\'s own warning, seen and spoken, before anybody sets out', async () => {
    const cliff = {
      ...sichang('sc-chong-khao-khat', 'Chong Khao Khat', 'Viewpoint · Official coordinates', 9),
      safetyLabel: { en: 'Cliff edge, keep back', th: 'ริมหน้าผา ควรอยู่ห่างขอบ' },
    };
    const ui = await home([cliff]);
    assert.match(ui.text(), /Cliff edge, keep back/);
    assert.ok(ui.labels().some((l) => /^Chong Khao Khat, .*Cliff edge, keep back/.test(l)));
    ui.unmount();
  });

  test('reads as one Thai sentence', async () => {
    setLocale('th');
    const ui = await home([beach(9)]);
    assert.match(ui.text(), /ที่นี่ยังไม่มีใครเช็กอินมา 9 วัน/);
    ui.unmount();
  });
});

describe('when Home does not ask', () => {
  const quietOn = async (why: string, places: ScoredPlace[], weather: unknown = sky, over: Partial<typeof props> = {}) => {
    const ui = await home(places, weather, over);
    assert.doesNotMatch(ui.text(), /Waiting for a visitor/, why);
    assert.match(ui.text(), /Places in this area/, 'the list went with it');
    ui.unmount();
  };

  test('everywhere has been visited this week', () => quietOn('two days is not a wait', [beach(2), palace(0)]));
  test('the server is older than the count', () => quietOn('unknown was read as never', [beach(undefined)]));
  test('the warnings could not be checked', () =>
    quietOn('nobody knew if a warning was out', [beach(9)], { ...sky, officialAlertStatus: 'unavailable' }));
  test('the weather could not be read', () => quietOn('sent somebody out blind', [beach(9)], offline()));
  test('a weather warning is out', () => quietOn('sent somebody out in a warning', [beach(9)], warned));
  test('the area is a campus', async () => {
    __setAreaForTests('rmutt');
    const park = { ...beach(9), id: 'rmutt-park', meta: 'Park · Shade', province: 'TH-13', lat: 14.0366, lng: 100.7285 };
    const s = server({ '/places': [park], '/quests': { quests: [], progress: {} }, '/areas/rmutt/weather': sky }); restore = s.restore;
    const ui = await mountScreen(h(HomeScreen, props));
    assert.ok(ui.labels().some((l) => /Tham Phang Beach.*Healthy Score/.test(l)), 'the place is not on this campus, so this proves nothing');
    assert.doesNotMatch(ui.text(), /Waiting for a visitor/);
    ui.unmount();
  });
  test('it is after dark', () => quietOn('sent somebody to a beach at night', [beach(9)], sky, { now: new Date('2026-12-26T14:00:00Z') }));
});
