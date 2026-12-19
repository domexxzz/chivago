/**
 * The boat back: the screen must give the time to leave, and must never leave
 * somebody believing in a boat nobody stated.
 */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, mock, test } from 'node:test';
import { createElement as h } from 'react';
import { Linking, Platform } from 'react-native';

import { BOAT_CROSSINGS, BOAT_PIERS, planBack, wayBack } from '@chivago/core';
import { cancelBoatAlerts, setBoatAlerts } from '../src/notifications/boat-alerts.ts';
import { BoatBackScreen } from '../src/screens/BoatBackScreen.tsx';
import { BackDoor } from '../src/screens/boat/BackDoor.tsx';
import { __setAreaForTests } from '../src/state/area.ts';
import { __setLocaleForTests } from '../src/i18n/locale.ts';
import { __resetServerConfig } from '../src/state/server-config.ts';
import { mountScreen, server } from './interact.ts';
import { control, resetControl } from './stubs/native.mjs';

let restore: () => void = () => {};
const realOS = Platform.OS;
const realOpen = Linking.openURL;
let opened: string[] = [];

/** No routes: every test here runs with the server out of reach, as on a far beach. */
const mountAt = async (hhmm: string) => {
  mock.timers.reset();
  mock.timers.enable({ apis: ['Date'], now: new Date(`2026-12-19T${hhmm}:00+07:00`) });
  restore();
  restore = server({}).restore;
  return mountScreen(h(BoatBackScreen, { onBack: () => {}, onToast: () => {} }));
};

beforeEach(() => {
  __setAreaForTests('koh-sichang'); __setLocaleForTests('en'); __resetServerConfig(); resetControl();
  control.permission = { granted: false, status: 'denied' };
  opened = [];
  Linking.openURL = (async (url: string) => { opened.push(url); }) as typeof Linking.openURL;
});
afterEach(() => {
  mock.timers.reset(); restore(); restore = () => {}; resetControl();
  __setLocaleForTests('en'); Linking.openURL = realOpen; Platform.OS = realOS;
});

describe('when to leave for the boat back', () => {
  test('it opens on the last boat and gives the time to leave, without the server', async () => {
    const ui = await mountAt('15:00');
    // 18:00, less 30 minutes of travel nobody has set yet, less our 15.
    assert.match(ui.text(), /You have time\. Leave here by/);
    assert.match(ui.text(), /17:15/);
    assert.match(ui.text(), /set this yourself/);
    assert.match(ui.text(), /2026-12-19/);
    ui.unmount();
  });

  test('a longer way there moves the time to leave', async () => {
    const ui = await mountAt('15:00');
    await ui.press('5 minutes more');
    assert.match(ui.text(), /17:10/);
    assert.match(ui.text(), /Your own number/);
    ui.unmount();
  });

  test('an earlier boat that is out of reach offers the next one', async () => {
    const ui = await mountAt('16:40');
    await ui.press('17:00');
    assert.match(ui.text(), /30 min to the pier is too long for the 17:00/);
    await ui.press('Change to the 18:00');
    assert.match(ui.text(), /Get ready/);
    ui.unmount();
  });

  test('after the last boat it says tomorrow and rings the operator, with no directions', async () => {
    const ui = await mountAt('19:00');
    assert.match(ui.text(), /The 18:00 has left/);
    assert.match(ui.text(), /06:30/);
    assert.match(ui.text(), /tomorrow/);
    assert.ok(!ui.labels().some((l) => /^Directions/.test(l)));
    await ui.press('Ring the boat 062-629-8915');
    assert.deepEqual(opened, ['tel:062-629-8915']);
    ui.unmount();
  });

  test('a position on the island gives a walk, and one elsewhere does not', async () => {
    control.permission = { granted: true, status: 'granted' };
    control.position = { coords: { latitude: 13.1515, longitude: 100.8104, accuracy: 12 } };
    const near = await mountAt('15:00');
    assert.match(near.text(), /A rough walk from where you are/);
    near.unmount();
    control.position = { coords: { latitude: 13.7563, longitude: 100.5018, accuracy: 12 } };
    const bangkok = await mountAt('15:00');
    assert.match(bangkok.text(), /set this yourself/);
    bangkok.unmount();
  });
});

describe('the reminder', () => {
  test('a web page promises none and gives the time for an alarm', async () => {
    const ui = await mountAt('15:00');
    assert.match(ui.text(), /Set an alarm for 17:15/);
    ui.unmount();
  });

  test('on a phone it is set for the chosen boat, and is still for that boat on coming back', async () => {
    Platform.OS = 'android';
    control.permission = { granted: true, status: 'granted' };
    control.position = { coords: { latitude: 13.7563, longitude: 100.5018, accuracy: 12 } };
    const first = await mountAt('15:00');
    assert.equal(control.push.asked, 0, 'it asked before anybody tapped');
    await first.press('17:00');
    await first.press('Remind me to leave');
    const due = () => [...control.scheduled.values()].map((n) => (n as { trigger: { date: Date } }).trigger.date.toISOString());
    // 16:15 and half an hour before it, island time.
    assert.deepEqual(due(), ['2026-12-19T08:45:00.000Z', '2026-12-19T09:15:00.000Z']);
    first.unmount();

    const again = await mountAt('15:10');
    assert.match(again.text(), /for the 17:00 boat/);
    assert.match(again.text(), /Set for 15:45 · 16:15/);
    assert.deepEqual(due(), ['2026-12-19T08:45:00.000Z', '2026-12-19T09:15:00.000Z']);
    await again.press('Remind me to leave');
    assert.equal(control.scheduled.size, 0, 'turning it off left a reminder behind');
    again.unmount();
  });

  test('a way there that grows past the time to leave takes the old reminder with it', async () => {
    Platform.OS = 'android';
    control.permission = { granted: true, status: 'granted' };
    control.position = { coords: { latitude: 13.7563, longitude: 100.5018, accuracy: 12 } };
    const ui = await mountAt('17:00');
    await ui.press('Remind me to leave');
    assert.equal(control.scheduled.size, 1);
    await ui.press('5 minutes more'); await ui.press('5 minutes more'); await ui.press('5 minutes more');
    assert.match(ui.text(), /Set off now/);
    assert.equal(control.scheduled.size, 0, 'a reminder is still waiting for a time that is too late');
    await ui.press('5 minutes less');
    assert.match(ui.text(), /Set for 17:05/);
    assert.equal(control.scheduled.size, 1);
    ui.unmount();
  });

  test('turning it off while the phone is still asking wins', async () => {
    Platform.OS = 'android';
    const now = new Date('2026-12-19T15:00:00+07:00');
    const back = wayBack(BOAT_CROSSINGS, BOAT_PIERS, now)!;
    let answer: (v: { granted: boolean; status: string }) => void = () => {};
    control.permission = new Promise((resolve) => { answer = resolve; }) as never;
    const setting = setBoatAlerts(planBack(back.sailings.at(-1)!, back.sailings, 30, now), 'the pier', now);
    const off = cancelBoatAlerts();
    answer({ granted: true, status: 'granted' });
    assert.equal(await setting, true);
    await off;
    assert.equal(control.scheduled.size, 0);
  });

  test('a phone that refuses is said to have refused', async () => {
    Platform.OS = 'android';
    const ui = await mountAt('15:00');
    await ui.press('Remind me to leave');
    assert.match(ui.text(), /not letting the app send reminders/);
    assert.equal(control.scheduled.size, 0);
    ui.unmount();
  });
});

test('the door is drawn only where a boat back has been stated', async () => {
  let went = 0;
  const island = await mountScreen(h(BackDoor, { areaKey: 'koh-sichang', onOpen: () => { went += 1; } }));
  await island.press('Do not miss the boat back');
  assert.equal(went, 1);
  island.unmount();
  const samui = await mountScreen(h(BackDoor, { areaKey: 'samui', onOpen: () => {} }));
  assert.ok(!samui.labels().includes('Do not miss the boat back'));
  samui.unmount();
});
