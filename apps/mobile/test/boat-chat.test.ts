/**
 * Talking to a boat, from both ends.
 *
 * The API tests prove who may write to whom. These prove the screens send
 * what was typed to the right thread, keep it when the server says no, say a
 * chat is not a booking, and show the seller the traveller's bookings beside
 * what they said.
 */
import { afterEach, describe, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { act } from 'react-test-renderer';

import { islandDateKey, type BoatChatMessage, type CrossingToday } from '@chivago/core';
import { BoatDeskScreen } from '../src/screens/BoatDeskScreen.tsx';
import { BoatScreen } from '../src/screens/BoatScreen.tsx';
import { parseDeepLink } from '../src/notifications/push.ts';
import { BoatChat } from '../src/screens/boat/BoatChat.tsx';
import { TravellerThread } from '../src/screens/boat/Threads.tsx';
import { __setAreaForTests } from '../src/state/area.ts';
import { mountScreen, refuses, server, settle } from './interact.ts';

const noop = () => {};
let restore = noop;
afterEach(() => { restore(); restore = noop; });

const BOAT_ID = '11111111-2222-3333-4444-555555555555';

const PIERS = [
  { id: 'pier-ko-loy', name: { th: 'ท่าเรือเกาะลอย', en: 'Ko Loy pier', zh: '阁罗码头' }, side: 'mainland', lat: 13.17, lng: 100.92, osm: null, area: 'koh-sichang', source: 'test' },
  { id: 'pier-tha-lang', name: { th: 'ท่าล่าง', en: 'Tha Lang pier', zh: '塔朗码头' }, side: 'island', lat: 13.16, lng: 100.81, osm: null, area: 'koh-sichang', source: 'test' },
];

const crossing = (id: string, boat: CrossingToday['boat']): CrossingToday => ({
  crossing: {
    id, operatorId: id, fromPierId: 'pier-ko-loy', toPierId: 'pier-tha-lang', area: 'koh-sichang',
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
    holding: { en: 'Book here.', th: 'จองที่นี่', zh: '在此预订。' },
  },
  boat,
});

const REGISTERED = crossing(`boat-${BOAT_ID}-out`, { name: 'เรือสีชังทัวร์', pays: ['cash'], contact: null });

const message = (over: Partial<BoatChatMessage> = {}): BoatChatMessage => ({
  id: 'm-1', from: 'traveller', body: 'มีที่หกคนไหม', sentAt: '2026-12-20T01:00:00.000Z', readAt: null, mine: true, ...over,
});

const boatPage = (extra: Record<string, unknown> = {}) => {
  __setAreaForTests('koh-sichang');
  return server({
    '/areas/koh-sichang/boats': { crossings: [REGISTERED], piers: PIERS },
    '/boats/holds': { holds: [] },
    '/boats/chats': { chats: [] },
    ...extra,
  });
};

describe('the traveller writes to a boat', () => {
  test('A REGISTERED BOAT HAS A MESSAGE BUTTON; A CATALOGUE CROSSING HAS NOBODY TO ANSWER', async () => {
    __setAreaForTests('koh-sichang');
    restore = server({
      '/areas/koh-sichang/boats': { crossings: [REGISTERED, crossing('xing-ko-loy-to-sichang', null)], piers: PIERS },
      '/boats/holds': { holds: [] },
      '/boats/chats': { chats: [] },
    }).restore;
    const ui = await mountScreen(h(BoatScreen, { onBack: noop, onToast: noop }));
    // One button for the one boat with somebody to answer; a node can repeat its label, so count names.
    assert.deepEqual([...new Set(ui.labels().filter((l) => l.startsWith('Message ')))], ['Message เรือสีชังทัวร์']);
    assert.ok(ui.find('Message เรือสีชังทัวร์'));
    ui.unmount();
  });

  test('the thread says a chat is not a booking, and what is typed goes to that boat', async () => {
    const api = boatPage({
      [`GET /boats/${BOAT_ID}/chat`]: { boat: { id: BOAT_ID, name: 'เรือสีชังทัวร์', contact: 'LINE @sichang', open: true }, messages: [] },
      [`POST /boats/${BOAT_ID}/chat`]: (body: unknown) => ({ message: message({ body: (body as { body: string }).body }) }),
    });
    restore = api.restore;
    const ui = await mountScreen(h(BoatScreen, { onBack: noop, onToast: noop }));
    await ui.press('Message เรือสีชังทัวร์');
    await settle();
    assert.match(ui.text(), /A chat holds no seat/);
    assert.match(ui.text(), /LINE @sichang/, 'the boat\'s other way to reach it, from its registration');

    await ui.type('  มีที่หกคนไหม  ', 'Message');
    await ui.press('Send');
    const sent = api.calls.find((c) => c.method === 'POST' && c.path === `/boats/${BOAT_ID}/chat`);
    assert.deepEqual(sent?.body, { body: 'มีที่หกคนไหม' });
    assert.match(ui.text(), /มีที่หกคนไหม/);
    assert.equal(ui.find('Message')?.props.value, '', 'the box is cleared once it is sent');
    ui.unmount();
  });

  test('A REFUSED MESSAGE STAYS IN THE BOX, AND THE REASON IS SAID', async () => {
    const said: string[] = [];
    restore = boatPage({
      [`GET /boats/${BOAT_ID}/chat`]: { boat: { id: BOAT_ID, name: 'เรือสีชังทัวร์', contact: null, open: true }, messages: [] },
      [`POST /boats/${BOAT_ID}/chat`]: refuses('TOO_MANY_MESSAGES', 'That is a lot of messages.'),
    }).restore;
    const ui = await mountScreen(h(BoatScreen, { onBack: noop, onToast: (m: string) => { said.push(m); } }));
    await ui.press('Message เรือสีชังทัวร์');
    await settle();
    await ui.type('we are at the pier now, room 12 at Sichang Inn', 'Message');
    await ui.press('Send');
    assert.equal(ui.find('Message')?.props.value, 'we are at the pier now, room 12 at Sichang Inn');
    assert.equal(said.length, 1);
    ui.unmount();
  });

  test('a boat being checked again can be read but not written to', async () => {
    restore = boatPage({
      [`GET /boats/${BOAT_ID}/chat`]: { boat: { id: BOAT_ID, name: 'เรือสีชังทัวร์', contact: null, open: false }, messages: [message()] },
    }).restore;
    const ui = await mountScreen(h(BoatScreen, { onBack: noop, onToast: noop }));
    await ui.press('Message เรือสีชังทัวร์');
    await settle();
    assert.match(ui.text(), /มีที่หกคนไหม/);
    assert.equal(ui.find('Message'), undefined, 'no box to type into');
    assert.match(ui.text(), /being checked again/);
    ui.unmount();
  });

  test('the traveller\'s chats are listed with what is unread, and open the thread', async () => {
    const api = boatPage({
      '/boats/chats': { chats: [{ boatId: BOAT_ID, boatName: 'เรือสีชังทัวร์', last: { from: 'boat', body: 'มีครับ', sentAt: '2026-12-20T01:05:00.000Z' }, unread: 1 }] },
      [`GET /boats/${BOAT_ID}/chat`]: {
        boat: { id: BOAT_ID, name: 'เรือสีชังทัวร์', contact: null, open: true },
        messages: [message(), message({ id: 'm-2', from: 'boat', body: 'มีครับ', mine: false })],
      },
    });
    restore = api.restore;
    const ui = await mountScreen(h(BoatScreen, { onBack: noop, onToast: noop }));
    await ui.press('Chat with เรือสีชังทัวร์, 1 unread');
    await settle();
    assert.ok(api.calls.some((c) => c.path === `/boats/${BOAT_ID}/chat`));
    assert.match(ui.text(), /มีครับ/);
    ui.unmount();
  });
});

describe('the boat answers', () => {
  const BOAT = {
    id: BOAT_ID, name: 'เรือสีชังทัวร์', fromPierId: 'pier-ko-loy', toPierId: 'pier-tha-lang',
    timesOut: ['10:00'], timesBack: [], seats: 30, fareThb: 60, promptPay: null, contact: null,
    status: 'verified', refusedBecause: null, createdAt: '2026-12-20T00:00:00Z', updatedAt: '2026-12-20T00:00:00Z',
    verifiedAt: '2026-12-20T00:00:00Z',
  };

  test('THE SELLER SEES WHAT THE TRAVELLER BOOKED BESIDE WHAT THEY SAID, AND ANSWERS THEM', async () => {
    const today = islandDateKey(new Date());
    const api = server({
      '/boat-desk': { boat: BOAT, piers: PIERS, suggestedName: '' },
      [`/boat-desk/bookings?date=${today}`]: { date: today, bookings: [] },
      '/boat-desk/chats': { chats: [{ travellerId: 'u-ana', guestName: 'Ana', last: { from: 'traveller', body: 'โอนแล้วค่ะ', sentAt: '2026-12-20T01:00:00.000Z' }, unread: 2 }] },
      'GET /boat-desk/chats/u-ana': {
        travellerId: 'u-ana', guestName: 'Ana',
        messages: [message({ body: 'โอนแล้วค่ะ', mine: false })],
        bookings: [{
          holdId: 'h-1', direction: 'out', departDate: '2026-12-20', departTime: '10:00', seats: 2, guestName: 'Ana',
          pay: 'promptpay', amountThb: 120, ticket: 'ACDEFH', status: 'open', confirmedAt: null, createdAt: '2026-12-20T00:00:00Z',
        }],
      },
      'POST /boat-desk/chats/u-ana': (body: unknown) => ({ message: message({ id: 'm-9', from: 'boat', body: (body as { body: string }).body }) }),
    });
    restore = api.restore;
    const ui = await mountScreen(h(BoatDeskScreen, { onBack: noop, onToast: noop }));
    await ui.press('Chat with Ana, 2 unread');
    await settle();
    assert.match(ui.text(), /Their bookings on your boat/);
    assert.match(ui.text(), /2 seats · PromptPay ฿120 · not confirmed yet/);

    await ui.type('ได้รับแล้วครับ', 'Message');
    await ui.press('Send');
    const sent = api.calls.find((c) => c.method === 'POST' && c.path === '/boat-desk/chats/u-ana');
    assert.deepEqual(sent?.body, { body: 'ได้รับแล้วครับ' });
    ui.unmount();
  });

  test('a desk with no messages says where they will come from', async () => {
    const today = islandDateKey(new Date());
    restore = server({
      '/boat-desk': { boat: BOAT, piers: PIERS, suggestedName: '' },
      [`/boat-desk/bookings?date=${today}`]: { date: today, bookings: [] },
      '/boat-desk/chats': { chats: [] },
    }).restore;
    const ui = await mountScreen(h(BoatDeskScreen, { onBack: noop, onToast: noop }));
    assert.match(ui.text(), /Travellers can write to your boat from the boat page/);
    ui.unmount();
  });
});

describe('keeping a thread current', () => {
  test('IT ASKS AGAIN EVERY FIVE SECONDS, NOT ON EVERY RENDER, AND STOPS WHEN CLOSED', async () => {
    mock.timers.enable({ apis: ['setInterval'] });
    try {
      const api = server({
        [`GET /boats/${BOAT_ID}/chat`]: { boat: { id: BOAT_ID, name: 'เรือสีชังทัวร์', contact: null, open: true }, messages: [] },
      });
      restore = api.restore;
      const reads = () => api.calls.filter((c) => c.method === 'GET' && c.path === `/boats/${BOAT_ID}/chat`).length;
      const props = () => ({ boatId: BOAT_ID, boatName: 'เรือสีชังทัวร์', onBack: () => {}, onToast: () => {} });

      const ui = await mountScreen(h(TravellerThread, props()));
      assert.equal(reads(), 1);

      // The parent re-renders with fresh callbacks: polling must not start over.
      await act(async () => { ui.renderer.update(h(TravellerThread, props())); });
      await settle();
      assert.equal(reads(), 1, 'a re-render is not a reason to ask again');

      await act(async () => { mock.timers.tick(5_000); });
      await settle();
      assert.equal(reads(), 2);

      ui.unmount();
      await act(async () => { mock.timers.tick(15_000); });
      await settle();
      assert.equal(reads(), 2, 'a closed thread asks nothing');
    } finally {
      mock.timers.reset();
    }
  });

  test('A POLL THAT LEFT BEFORE A SEND CANNOT ERASE THE MESSAGE JUST SENT', async () => {
    let answerFirstPoll: (value: { ok: true; data: { messages: BoatChatMessage[] } }) => void = () => {};
    const load = () => new Promise<{ ok: true; data: { messages: BoatChatMessage[] } }>((resolve) => { answerFirstPoll = resolve; });
    const send = async (body: string) => ({ ok: true as const, data: { message: message({ id: 'm-new', body }) } });

    const ui = await mountScreen(h(BoatChat, { title: 'เรือ', load, send, onBack: () => {}, onToast: () => {} }));
    await ui.type('we are six', 'Message');
    await ui.press('Send');
    assert.match(ui.text(), /we are six/);

    // The poll that left before the send finally answers - without the message.
    await act(async () => { answerFirstPoll({ ok: true, data: { messages: [] } }); });
    await settle();
    assert.match(ui.text(), /we are six/, 'still there');
    ui.unmount();
  });
});

describe('a tap on the notification', () => {
  test('opens the page the thread is on, at either end', () => {
    assert.equal(parseDeepLink({ screen: 'boats' })?.screen, 'boats');
    assert.equal(parseDeepLink({ screen: 'boatDesk' })?.screen, 'boatDesk');
  });
});
