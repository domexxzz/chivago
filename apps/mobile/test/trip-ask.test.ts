/**
 * One page for the boat and the bed. What is guarded: one press sends one
 * request with both halves in it, nothing on the page adds the two prices, and
 * a refusal says that neither side was asked.
 */
import { afterEach, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { act } from 'react-test-renderer';

import { BOAT_CROSSINGS, BOAT_PIERS, islandDateKey } from '@chivago/core';
import { TripPackagesScreen } from '../src/screens/TripPackagesScreen.tsx';
import { __setLocaleForTests } from '../src/i18n/locale.ts';
import { __resetServerConfig } from '../src/state/server-config.ts';
import { mountScreen, offline, refuses, server } from './interact.ts';

const words = (en: string) => ({ en, th: en, zh: en });
const today = (crossing: (typeof BOAT_CROSSINGS)[number]) => ({
  crossing, next: null, seatsLeft: null, bookability: 'request-only', operator: null, boat: null,
  says: { departures: words('Sails daily'), fare: words('Fare ฿60'), holding: words('Buy at the pier') },
});
const FERRY = BOAT_CROSSINGS.find((c) => c.toPierId === 'pier-tha-lang')!;
const listing = (id: string, kind: string, name: string) => ({
  id, operatorId: `op-${id}`, operatorName: name, kind, title: { en: `${name} rooms`, th: name }, whereLabel: 'Tha Lang',
  fromTHB: 900, licenceNo: '31/1', active: true, responseHours: null, photoUrl: null, durationMinutes: null,
  departsAt: null, includes: null, maxParty: null,
});
const TOMORROW = islandDateKey(new Date(Date.now() + 86_400_000));
const hold = (id: string, over: Record<string, unknown> = {}) => ({
  id, crossingId: FERRY.id, departDate: TOMORROW, departTime: '10:00', seats: 3, wasCounted: false, status: 'open',
  createdAt: '2027-01-10T03:00:00.000Z', cancelledAt: null, cancelledBy: null, pay: null, amountThb: null,
  ticket: null, confirmedAt: null, boat: null, ...over,
});
const question = (id: string, name: string) => ({
  id, listingId: 'l', userId: 'u', forDate: TOMORROW, partySize: 2, message: 'A room?', state: 'sent', now: 'sent',
  sentAt: '2027-01-10T03:00:00.000Z', answeredAt: null, answer: null, quoteTHB: null, booking: null,
  listing: { title: words(name), operatorName: name, kind: 'stay', whereLabel: 'Tha Lang' },
});

let restore: () => void = () => {};
const open = async (routes: Record<string, unknown> = {}) => {
  const s = server({
    'GET /trip-packages': { packages: [] }, 'GET /boats/holds': { holds: [] }, 'GET /inquiries': [],
    'GET /areas/koh-sichang/boats': { crossings: BOAT_CROSSINGS.map(today), piers: BOAT_PIERS },
    'GET /listings': [listing('s1', 'stay', 'Sichang View'), listing('s2', 'stay', 'Hilltop'), listing('t1', 'tour', 'Squid Tour')],
    'POST /trip-packages/ask': { tied: {}, says: words('Asking is not a booking') },
    ...routes,
  } as Parameters<typeof server>[0]);
  restore = s.restore;
  const ui = await mountScreen(h(TripPackagesScreen, { onBack: () => {}, onToast: () => {}, onOpenStays: () => {} }));
  return { ui, asked: () => s.calls.filter((c) => c.method === 'POST') };
};

beforeEach(() => { __setLocaleForTests('en'); __resetServerConfig(); });
afterEach(() => { restore(); restore = () => {}; });

describe('asking for a boat and a room in one press', () => {
  test('offers the boat out and the places to sleep, and nothing else', async () => {
    const { ui } = await open();
    await ui.press(/Ask for a boat and a room/);
    const radios = ui.labels();
    assert.ok(radios.some((l) => l.startsWith('Sichang View rooms')));
    assert.ok(!radios.some((l) => /Squid/.test(l)), 'a tour was offered as a bed');
    assert.equal(new Set(radios.filter((l) => /Buy at the pier/.test(l))).size, 1, 'the boat home was offered too');
  });

  test('sends nothing until a place is picked, then both halves at once', async () => {
    const { ui, asked } = await open();
    await ui.press(/Ask for a boat and a room/);
    await ui.press('Ask the boat and the property').catch(() => {});
    assert.equal(asked().length, 0);

    await ui.press(/^Hilltop rooms/);
    await ui.press('One night more');
    await ui.press('Ask the boat and the property');
    assert.equal(asked().length, 1, 'one press is one request');
    const body = asked()[0]!.body as any;
    assert.equal(body.boat.crossingId, FERRY.id);
    assert.equal(body.boat.departDate, TOMORROW);
    assert.equal(body.boat.seats, 2);
    assert.equal(body.stay.listingId, 's2');
    assert.equal(body.stay.forDate, TOMORROW);
    assert.equal(body.stay.partySize, 2);
    assert.match(body.stay.message, /2 people, 2 nights/);
    assert.ok(body.stay.message.includes(body.boat.departTime));
    assert.ok(!ui.labels().includes('Ask the boat and the property'), 'the form stayed open');
    assert.match(ui.text(), /not a booking/);
  });

  test('says two sellers are paid, and never a total', async () => {
    const { ui } = await open();
    await ui.press(/Ask for a boat and a room/);
    assert.match(ui.text(), /pay the boat and the property separately/);
    assert.match(ui.text(), /Check where the place is/);
    assert.doesNotMatch(ui.text(), /total|discount|1,?020|960/i);
  });

  test('a refusal stays on the page and says neither side was asked', async () => {
    const { ui } = await open({ 'POST /trip-packages/ask': refuses('SAILING_FULL', 'full') });
    await ui.press(/Ask for a boat and a room/);
    await ui.press(/^Sichang View rooms/);
    await ui.press('Ask the boat and the property');
    assert.match(ui.text(), /Neither request was sent/);
    assert.ok(ui.labels().includes('Ask the boat and the property'), 'the form was lost');
  });

  test('no reply is not told as not sent', async () => {
    const { ui } = await open({ 'POST /trip-packages/ask': offline() });
    await ui.press(/Ask for a boat and a room/);
    await ui.press(/^Sichang View rooms/);
    await ui.press('Ask the boat and the property');
    assert.match(ui.text(), /cannot tell if it was sent/);
    assert.doesNotMatch(ui.text(), /Neither request was sent/);
    await ui.press('One night more');
    assert.doesNotMatch(ui.text(), /cannot tell if it was sent/, 'an old refusal stayed on a changed form');
  });

  test('their own words are kept, with a warning once the trip moves under them', async () => {
    const { ui, asked } = await open();
    await ui.press(/Ask for a boat and a room/);
    await ui.press(/^Hilltop rooms/);
    const box = ui.root.findAll((n) => n.props.accessibilityLabel === 'Your message to them' && n.props.onChangeText)[0]!;
    await act(async () => { box.props.onChangeText('Two of us, late check-in please'); });
    assert.doesNotMatch(ui.text(), /You changed the trip/);
    await ui.press('One night more');
    assert.match(ui.text(), /You changed the trip after writing this/);
    await ui.press('Ask the boat and the property');
    assert.equal((asked()[0]!.body as any).stay.message, 'Two of us, late check-in please');
  });

  test('seats already asked for are reused, with their own day and party', async () => {
    const { ui, asked } = await open({ 'GET /boats/holds': { holds: [hold('h9')] } });
    await ui.press(/Ask for a boat and a room/);
    await ui.press(/Seats you already asked for/);
    await ui.press(/^Sichang View rooms/);
    await ui.press('Ask the boat and the property');
    const body = asked()[0]!.body as any;
    assert.deepEqual(body.boat, { holdId: 'h9' });
    assert.equal(body.stay.partySize, 3);
  });
});

describe('tying two that were asked for separately', () => {
  test('either seat and either question can be chosen', async () => {
    const { ui, asked } = await open({
      'GET /boats/holds': { holds: [hold('h1'), hold('h2', { departTime: '14:00' })] },
      'GET /inquiries': [question('i1', 'Sichang View'), question('i2', 'Hilltop')],
      'POST /trip-packages': { tied: null, because: null, problems: [], says: words('ok') },
    });
    await ui.press(/14:00/);
    await ui.press(/^Hilltop/);
    await ui.press(/^Tie the crossing/);
    assert.deepEqual(asked()[0]!.body, { holdId: 'h2', inquiryId: 'i2' });
  });

  test('seats on the way home, sailed or given back are not offered', async () => {
    const home = BOAT_CROSSINGS.find((c) => c.fromPierId === 'pier-tha-lang')!;
    const { ui } = await open({
      'GET /boats/holds': { holds: [
        hold('a', { crossingId: home.id }), hold('b', { departDate: '2026-01-01' }), hold('c', { status: 'cancelled' }),
        hold('d', { crossingId: 'boat-11111111-2222-3333-4444-555555555555-back' }),
      ] },
      'GET /inquiries': [question('i1', 'Sichang View')],
    });
    assert.ok(!ui.labels().some((l) => /^Tie the crossing/.test(l)));
  });
});
