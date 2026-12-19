/**
 * A boat registering itself, its seller confirming who paid, and the
 * traveller's side of the same booking: the pay choice and the ticket.
 *
 * The API tests prove who may say "paid". These prove the screens send what
 * the owner and the seller meant, and that a traveller paying by PromptPay
 * is shown the boat's own code with the fare in it - never ChivarGo's.
 */
import { afterEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';

import { islandDateKey, promptPayPayload, ticketQrText, type CrossingToday, type SeatHold } from '@chivago/core';
import { BoatDeskScreen } from '../src/screens/BoatDeskScreen.tsx';
import { BoatScreen } from '../src/screens/BoatScreen.tsx';
import { __setAreaForTests } from '../src/state/area.ts';
import { mountScreen, server } from './interact.ts';

const noop = () => {};
let restore = noop;
afterEach(() => { restore(); restore = noop; });

const PIERS = [
  { id: 'pier-ko-loy', name: { th: 'ท่าเรือเกาะลอย', en: 'Ko Loy pier', zh: '阁罗码头' }, side: 'mainland', lat: 13.17, lng: 100.92, osm: null, area: 'koh-sichang', source: 'test' },
  { id: 'pier-tha-lang', name: { th: 'ท่าล่าง', en: 'Tha Lang pier', zh: '塔朗码头' }, side: 'island', lat: 13.16, lng: 100.81, osm: null, area: 'koh-sichang', source: 'test' },
];

const BOAT = {
  id: 'b-1', name: 'เรือสีชังทัวร์', fromPierId: 'pier-ko-loy', toPierId: 'pier-tha-lang',
  timesOut: ['10:00'], timesBack: [], seats: 30, fareThb: 60, promptPay: '0812345678', contact: null,
  status: 'verified', refusedBecause: null, createdAt: '2026-12-20T00:00:00Z', updatedAt: '2026-12-20T00:00:00Z',
  verifiedAt: '2026-12-20T00:00:00Z',
};

const booking = (over: Record<string, unknown> = {}) => ({
  holdId: 'h-1', direction: 'out', departDate: '2026-12-20', departTime: '10:00', seats: 2,
  guestName: 'Ana', pay: 'cash', amountThb: 120, ticket: 'ACDEFH', status: 'open', confirmedAt: null,
  createdAt: '2026-12-20T00:00:00Z', ...over,
});

describe('registering a boat', () => {
  test('A NEW OWNER IS OFFERED THE FORM, WITH THE NAME FROM SIGN-UP ALREADY IN IT', async () => {
    const api = server({ '/boat-desk': { boat: null, piers: PIERS, suggestedName: 'เรือลุงชัย' } });
    restore = api.restore;
    const ui = await mountScreen(h(BoatDeskScreen, { onBack: noop, onToast: noop }));
    assert.match(ui.text(), /Register your boat/);
    assert.ok(ui.find('Boat name')?.props.value === 'เรือลุงชัย');
    ui.unmount();
  });

  test('a form with problems names them and sends nothing', async () => {
    const api = server({ '/boat-desk': { boat: null, piers: PIERS, suggestedName: 'เรือลุงชัย' } });
    restore = api.restore;
    const ui = await mountScreen(h(BoatDeskScreen, { onBack: noop, onToast: noop }));
    await ui.press('Register my boat');
    assert.match(ui.text(), /at least one sailing time/);
    assert.match(ui.text(), /Seats must be a whole number/);
    assert.equal(api.calls.filter((c) => c.method === 'PUT').length, 0);
    ui.unmount();
  });

  test('a good form is sent once, with numbers as numbers', async () => {
    const api = server({
      '/boat-desk': { boat: null, piers: PIERS, suggestedName: 'เรือลุงชัย' },
      'PUT /boat-desk/boat': { boat: { ...BOAT, status: 'pending' } },
    });
    restore = api.restore;
    const ui = await mountScreen(h(BoatDeskScreen, { onBack: noop, onToast: noop }));
    await ui.type('08:00, 13:00', 'Sailing times out');
    await ui.type('30', 'Seats per trip');
    await ui.type('60', 'Fare per person (฿)');
    await ui.type('081-234-5678', 'PromptPay (optional)');
    await ui.press('Register my boat');
    const sent = api.calls.find((c) => c.method === 'PUT')?.body as Record<string, unknown>;
    assert.equal(sent.seats, 30);
    assert.equal(sent.fareThb, 60);
    assert.equal(sent.timesOut, '08:00, 13:00');
    assert.equal(sent.fromPierId, 'pier-ko-loy');
    ui.unmount();
  });

  test('a boat waiting for the team says so, and shows no bookings yet', async () => {
    restore = server({ '/boat-desk': { boat: { ...BOAT, status: 'pending', verifiedAt: null }, piers: PIERS, suggestedName: '' } }).restore;
    const ui = await mountScreen(h(BoatDeskScreen, { onBack: noop, onToast: noop }));
    assert.match(ui.text(), /Waiting for the ChivarGo team/);
    assert.doesNotMatch(ui.text(), /Scan a ticket/);
    ui.unmount();
  });
});

describe('the seller confirms', () => {
  const today = islandDateKey(new Date());

  test('ONE TAP ON A LINE SAYS IT WAS PAID IN CASH', async () => {
    const api = server({
      '/boat-desk': { boat: BOAT, piers: PIERS, suggestedName: '' },
      [`/boat-desk/bookings?date=${today}`]: { date: today, bookings: [booking()] },
      'POST /boat-desk/bookings/h-1/confirm': { booking: booking({ confirmedAt: '2026-12-20T02:00:00Z' }), alreadyConfirmed: false },
    });
    restore = api.restore;
    const ui = await mountScreen(h(BoatDeskScreen, { onBack: noop, onToast: noop }));
    assert.match(ui.text(), /Ana/);
    assert.match(ui.text(), /1 booked · 2 seats · ฿0 confirmed/);
    await ui.press('Cash received');
    const sent = api.calls.find((c) => c.path === '/boat-desk/bookings/h-1/confirm');
    assert.deepEqual(sent?.body, { method: 'cash' });
    assert.match(ui.text(), /Confirmed Ana, 2 seats on the 10:00/);
    ui.unmount();
  });

  test('a scanned ticket is sent as read, once', async () => {
    const api = server({
      '/boat-desk': { boat: BOAT, piers: PIERS, suggestedName: '' },
      [`/boat-desk/bookings?date=${today}`]: { date: today, bookings: [booking()] },
      'POST /boat-desk/tickets': { booking: booking({ confirmedAt: '2026-12-20T02:00:00Z' }), alreadyConfirmed: false },
    });
    restore = api.restore;
    const ui = await mountScreen(h(BoatDeskScreen, { onBack: noop, onToast: noop }));
    await ui.press('Scan a ticket');
    const camera = ui.root.findAll((n) => (n.type as unknown) === 'CameraView')[0];
    assert.ok(camera, 'the camera opened');
    camera.props.onBarcodeScanned({ data: ticketQrText('ACDEFH') });
    camera.props.onBarcodeScanned({ data: ticketQrText('ACDEFH') });
    await new Promise((r) => setTimeout(r, 20));
    const sent = api.calls.filter((c) => c.path === '/boat-desk/tickets');
    assert.equal(sent.length, 1, 'a camera firing twice confirms once');
    assert.deepEqual(sent[0]?.body, { ticket: 'CHIVARGO-BOAT:ACDEFH' });
    ui.unmount();
  });

  test('the "transfer received" button is only there for a boat that takes PromptPay', async () => {
    restore = server({
      '/boat-desk': { boat: { ...BOAT, promptPay: null }, piers: PIERS, suggestedName: '' },
      [`/boat-desk/bookings?date=${today}`]: { date: today, bookings: [booking()] },
    }).restore;
    const ui = await mountScreen(h(BoatDeskScreen, { onBack: noop, onToast: noop }));
    assert.ok(ui.find('Cash received'));
    assert.equal(ui.find('Transfer received'), undefined);
    ui.unmount();
  });
});

describe('the traveller books a registered boat', () => {
  const crossing: CrossingToday = {
    crossing: {
      id: 'boat-b-1-out', operatorId: 'boat-b-1', fromPierId: 'pier-ko-loy', toPierId: 'pier-tha-lang', area: 'koh-sichang',
      departures: { kind: 'stated', sailings: [{ at: '23:30', days: 'daily', saidBy: 'operator', readOn: '2026-12-20', note: null }] },
      crossingMinutes: null,
      seats: { value: 30, saidBy: 'operator', readOn: '2026-12-20', source: 'registered' },
      fare: { value: 60, saidBy: 'operator', readOn: '2026-12-20', source: 'registered' },
      source: 'registered',
    },
    next: { at: '23:30', days: 'daily', saidBy: 'operator', readOn: '2026-12-20', note: null },
    seatsLeft: 30,
    bookability: 'reservable',
    says: {
      departures: { en: 'Next boat 23:30.', th: 'เรือรอบถัดไป 23:30', zh: '下一班 23:30。' },
      holding: { en: 'Book here. Pay cash or the boat\'s PromptPay.', th: 'จองที่นี่', zh: '在此预订。' },
    },
    boat: { name: 'เรือสีชังทัวร์', pays: ['cash', 'promptpay'], contact: null },
  };

  const held = (over: Partial<SeatHold> = {}): SeatHold => ({
    id: 'h-1', crossingId: 'boat-b-1-out', departDate: '2026-12-20', departTime: '23:30', seats: 2,
    wasCounted: true, status: 'open', createdAt: '2026-12-20T00:00:00Z', cancelledAt: null, cancelledBy: null,
    pay: 'promptpay', amountThb: 120, ticket: 'ACDEFH', confirmedAt: null,
    boat: { name: 'เรือสีชังทัวร์', promptPay: '0812345678', contact: null },
    ...over,
  });

  test('THE PAY CHOICE IS SENT WITH THE BOOKING', async () => {
    __setAreaForTests('koh-sichang');
    const api = server({
      '/areas/koh-sichang/boats': { crossings: [crossing], piers: PIERS },
      '/boats/holds': { holds: [] },
      'POST /boats/boat-b-1-out/holds': { hold: held(), because: null, says: crossing.says.holding },
    });
    restore = api.restore;
    const ui = await mountScreen(h(BoatScreen, { onBack: noop, onToast: noop }));
    assert.match(ui.text(), /เรือสีชังทัวร์/);
    await ui.press('PromptPay to the boat');
    await ui.press('Hold a seat on the 23:30');
    const sent = api.calls.find((c) => c.method === 'POST' && c.path === '/boats/boat-b-1-out/holds');
    assert.equal((sent?.body as { pay?: string }).pay, 'promptpay');
    ui.unmount();
  });

  test('A PROMPTPAY BOOKING SHOWS THE BOAT\'S OWN CODE WITH THE FARE, AND THE TICKET', async () => {
    __setAreaForTests('koh-sichang');
    restore = server({
      '/areas/koh-sichang/boats': { crossings: [crossing], piers: PIERS },
      '/boats/holds': { holds: [held()] },
    }).restore;
    const ui = await mountScreen(h(BoatScreen, { onBack: noop, onToast: noop }));
    const qrs = ui.root.findAll((n) => (n.type as unknown) === 'QRCode').map((n) => n.props.value as string);
    assert.ok(qrs.includes(promptPayPayload('0812345678', 120)), 'the boat\'s PromptPay with ฿120 in it');
    assert.ok(qrs.includes(ticketQrText('ACDEFH')), 'and the ticket the seller scans');
    assert.match(ui.text(), /ChivarGo does not receive the money/);
    assert.match(ui.text(), /If you already transferred, talk to the seller/, 'giving seats back says the money does not come back with them');
    ui.unmount();
  });

  test('once the seller confirms, the pay code goes and the seats cannot be given back from the phone', async () => {
    __setAreaForTests('koh-sichang');
    restore = server({
      '/areas/koh-sichang/boats': { crossings: [crossing], piers: PIERS },
      '/boats/holds': { holds: [held({ confirmedAt: '2026-12-20T02:00:00Z' })] },
    }).restore;
    const ui = await mountScreen(h(BoatScreen, { onBack: noop, onToast: noop }));
    const qrs = ui.root.findAll((n) => (n.type as unknown) === 'QRCode').map((n) => n.props.value as string);
    assert.equal(qrs.length, 1, 'only the ticket is left');
    assert.match(ui.text(), /has confirmed your seats/);
    assert.equal(ui.find('Cancel the 23:30 on 2026-12-20'), undefined);
    ui.unmount();
  });
});
