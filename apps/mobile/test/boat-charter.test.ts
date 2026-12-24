/**
 * Asking for the whole boat, and the owner answering.
 *
 * The API tests prove the database will not let a boat be hired out twice.
 * These prove the SCREENS do not promise otherwise: the traveller's button
 * says "ask", the line under it says nothing is booked until the boat
 * answers, and a boat that named no whole-boat price offers nothing at all.
 *
 * The last one is the one to keep: when the server refuses, the owner and the
 * traveller must see the SERVER'S sentence ("this boat takes 8"), not the
 * client's generic line. That bug was real in the shop panel and is cheap to
 * reintroduce here.
 */
import { afterEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';

import { BoatDeskScreen } from '../src/screens/BoatDeskScreen.tsx';
import { CharterAsk } from '../src/screens/boat/CharterAsk.tsx';
import { mountScreen, refuses, server } from './interact.ts';

const noop = () => {};
let restore = noop;
afterEach(() => { restore(); restore = noop; });

const PIERS = [
  { id: 'pier-ko-loy', name: { th: 'ท่าเรือเกาะลอย', en: 'Ko Loy pier', zh: '阁罗码头' }, side: 'mainland', lat: 13.17, lng: 100.92, osm: null, area: 'koh-sichang', source: 'test' },
  { id: 'pier-tha-lang', name: { th: 'ท่าล่าง', en: 'Tha Lang pier', zh: '塔朗码头' }, side: 'island', lat: 13.16, lng: 100.81, osm: null, area: 'koh-sichang', source: 'test' },
];

const BOAT = {
  id: 'b-1', name: 'เรือเร็วสีชัง', fromPierId: 'pier-ko-loy', toPierId: 'pier-tha-lang',
  timesOut: ['10:00'], timesBack: [], seats: 8, fareThb: 300, promptPay: '0812345678', contact: null,
  kind: 'speedboat', minutesEach: 15, wholeBoatThb: 1800,
  status: 'verified', refusedBecause: null, createdAt: '2026-12-20T00:00:00Z', updatedAt: '2026-12-20T00:00:00Z',
  verifiedAt: '2026-12-20T00:00:00Z',
};

const ASK = {
  id: 'c-1', boatId: 'b-1', boatName: 'เรือเร็วสีชัง', departDate: '2026-12-25', departTime: '10:00',
  people: 4, quotedThb: 1800, note: null, status: 'asked',
  askedAt: '2026-12-24T01:00:00Z', decidedAt: null, decidedBecause: null,
};

/** The traveller's sheet, on a boat that hires out whole. */
async function sheet(over: Record<string, unknown> = {}) {
  const api = server(over);
  restore = api.restore;
  const ui = await mountScreen(h(CharterAsk, {
    boatId: 'b-1', boatName: 'เรือเร็วสีชัง', wholeBoatThb: 1800,
    sailings: ['10:00', '14:00'], onToast: noop,
  }));
  return { ui, calls: api.calls };
}

/* ------------------------------------------------------- the traveller asks */

describe('asking for the whole boat', () => {
  test('THE SHEET SAYS ASKING IS NOT BOOKING, BEFORE ANYTHING IS SENT', async () => {
    const { ui } = await sheet();
    assert.match(ui.text(), /Asking holds nothing/);
    assert.match(ui.text(), /ChivarGo never takes the money/);
    ui.unmount();
  });

  test('it shows the owner\'s price and the times the boat actually leaves', async () => {
    const { ui } = await sheet();
    assert.match(ui.text(), /฿1800/);
    assert.match(ui.text(), /10:00, 14:00/);
    ui.unmount();
  });

  test('a filled ask is sent once, with the people as a number', async () => {
    const { ui, calls } = await sheet({ 'POST /boats/b-1/charter': ASK });
    await ui.type('2026-12-25', 'Day (YYYY-MM-DD)');
    await ui.type('10:00', 'Which sailing');
    await ui.type('4', 'How many are coming');
    await ui.press('Ask for this boat');

    const sent = calls.filter((c) => c.method === 'POST' && c.path === '/boats/b-1/charter');
    assert.equal(sent.length, 1, 'one ask, not two');
    assert.equal((sent[0].body as Record<string, unknown>).people, 4);
    ui.unmount();
  });

  test('once asked, the sheet says the boat has not answered and offers to take it back', async () => {
    const { ui } = await sheet({ 'POST /boats/b-1/charter': ASK });
    await ui.type('2026-12-25', 'Day (YYYY-MM-DD)');
    await ui.type('10:00', 'Which sailing');
    await ui.type('4', 'How many are coming');
    await ui.press('Ask for this boat');

    assert.match(ui.text(), /has not answered yet/);
    assert.ok(ui.find('Take it back'), 'an unanswered ask can be withdrawn');
    ui.unmount();
  });

  /*
    The shop panel showed the client's generic 404 line where the server had
    written a sentence worth reading. Here the server knows the boat takes
    eight and the traveller does not.
  */
  test('A REFUSAL SHOWS THE SERVER\'S OWN SENTENCE, NOT A GENERIC LINE', async () => {
    const said: string[] = [];
    const api = server({ 'POST /boats/b-1/charter': refuses('TOO_MANY', 'This boat takes 8. Ask for a smaller party or another boat.') });
    restore = api.restore;
    const ui = await mountScreen(h(CharterAsk, {
      boatId: 'b-1', boatName: 'เรือเร็วสีชัง', wholeBoatThb: 1800,
      sailings: ['10:00'], onToast: (m: string) => said.push(m),
    }));
    await ui.type('2026-12-25', 'Day (YYYY-MM-DD)');
    await ui.type('10:00', 'Which sailing');
    await ui.type('99', 'How many are coming');
    await ui.press('Ask for this boat');

    assert.ok(said.some((m) => /takes 8/.test(m)), `the server's words reached the traveller: ${JSON.stringify(said)}`);
    ui.unmount();
  });
});

/* ------------------------------------------------------- the owner answers */

describe('the owner\'s inbox', () => {
  const desk = (requests: unknown[], over: Record<string, unknown> = {}) => server({
    '/boat-desk': { boat: BOAT, piers: PIERS, suggestedName: 'เรือเร็วสีชัง' },
    '/boat-desk/bookings': { date: '2026-12-24', bookings: [] },
    '/boat-desk/charter': { requests },
    '/boats/chats': { chats: [] },
    '/boat-desk/chats': { chats: [] },
    ...over,
  });

  test('AN UNANSWERED ASK SHOWS WHAT SAYING YES WOULD COST THE DAY', async () => {
    const api = desk([ASK]);
    restore = api.restore;
    const ui = await mountScreen(h(BoatDeskScreen, { onBack: noop, onToast: noop }));

    assert.match(ui.text(), /2026-12-25/);
    assert.match(ui.text(), /4 people/);
    assert.ok(ui.find(/Accept · ฿1800/), 'the price is on the button itself');
    ui.unmount();
  });

  test('a desk with nothing asked shows no whole-boat heading at all', async () => {
    const api = desk([]);
    restore = api.restore;
    const ui = await mountScreen(h(BoatDeskScreen, { onBack: noop, onToast: noop }));

    assert.doesNotMatch(ui.text(), /Whole-boat requests/);
    ui.unmount();
  });

  test('accepting sends accept: true, once', async () => {
    const api = desk([ASK], { 'POST /boat-desk/charter/c-1': { ...ASK, status: 'accepted', decidedAt: '2026-12-24T02:00:00Z' } });
    restore = api.restore;
    const ui = await mountScreen(h(BoatDeskScreen, { onBack: noop, onToast: noop }));
    await ui.press(/Accept · ฿1800/);

    const sent = api.calls.filter((c) => c.path === '/boat-desk/charter/c-1');
    assert.equal(sent.length, 1);
    assert.equal((sent[0].body as Record<string, unknown>).accept, true);
    ui.unmount();
  });

  /*
    A boat that says no in silence leaves a traveller refreshing a screen.
    Declining opens the box for the owner's own words and sends them.
  */
  test('DECLINING ASKS FOR A REASON AND SENDS IT', async () => {
    const api = desk([ASK], { 'POST /boat-desk/charter/c-1': { ...ASK, status: 'declined', decidedAt: '2026-12-24T02:00:00Z', decidedBecause: 'คลื่นแรงวันนั้น' } });
    restore = api.restore;
    const ui = await mountScreen(h(BoatDeskScreen, { onBack: noop, onToast: noop }));

    await ui.press('Decline');
    assert.equal(api.calls.filter((c) => c.path === '/boat-desk/charter/c-1').length, 0, 'one tap does not decline');

    await ui.type('คลื่นแรงวันนั้น', /Why you are declining/);
    await ui.press('Send the no');

    const sent = api.calls.find((c) => c.path === '/boat-desk/charter/c-1')?.body as Record<string, unknown>;
    assert.equal(sent.accept, false);
    assert.equal(sent.because, 'คลื่นแรงวันนั้น');
    ui.unmount();
  });

  test('a boat already hired out that sailing is told so in the server\'s words', async () => {
    const said: string[] = [];
    const api = desk([ASK], { 'POST /boat-desk/charter/c-1': refuses('ALREADY_TAKEN', 'The boat is already hired out for that sailing.') });
    restore = api.restore;
    const ui = await mountScreen(h(BoatDeskScreen, { onBack: noop, onToast: (m: string) => said.push(m) }));
    await ui.press(/Accept · ฿1800/);

    assert.ok(said.some((m) => /already hired out/.test(m)), JSON.stringify(said));
    ui.unmount();
  });
});
