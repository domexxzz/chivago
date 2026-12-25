/**
 * Asking for the whole boat, the owner answering, and either calling it off.
 *
 * The API tests prove the database will not sell a boat twice. These prove
 * the SCREENS do not promise otherwise: the traveller's button says "ask",
 * the line under it says nothing is booked until the boat answers, only days
 * and sailings still to come are offered, and the answer is on the page.
 *
 * WORDS IN THE READER'S LANGUAGE. A refusal is shown in the app's own
 * translation of its code. The server writes its sentences in English, and a
 * Thai traveller was being shown them.
 */
import { afterEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';

import { islandDateKey, type BoatCrossing } from '@chivago/core';
import { BoatDeskScreen } from '../src/screens/BoatDeskScreen.tsx';
import { BoatScreen } from '../src/screens/BoatScreen.tsx';
import { CharterAsk } from '../src/screens/boat/CharterAsk.tsx';
import { dayLabel } from '../src/screens/ask/days.ts';
import { __setLocaleForTests } from '../src/i18n/locale.ts';
import { __setAreaForTests } from '../src/state/area.ts';
import { mountScreen, refuses, server } from './interact.ts';

const noop = () => {};
let restore = noop;
afterEach(() => { restore(); restore = noop; __setLocaleForTests('en'); });

/** An island day this many days from now, so no run of this file is ever after the sailing. */
const dayFromNow = (days: number): string => islandDateKey(new Date(Date.now() + days * 86_400_000));
const TOMORROW = dayFromNow(1);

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

/** A registered boat's crossing carries its id, and the app only knows it by the full shape. */
const B1 = '11111111-1111-4111-8111-111111111111';

const ASK = {
  id: 'c-1', boatId: 'b-1', boatName: 'เรือเร็วสีชัง', boatChecked: true, direction: 'back',
  fromPierId: 'pier-tha-lang', toPierId: 'pier-ko-loy', departDate: TOMORROW, departTime: '10:00',
  people: 4, quotedThb: 1800, note: null, status: 'asked', cancelledBy: null,
  askedAt: '2026-12-24T01:00:00Z', decidedAt: null, decidedBecause: null,
};

const stated = <T,>(value: T) => ({ value, saidBy: 'operator' as const, readOn: '2026-12-20', source: 'test' });
/** One way of a registered boat. A sailing at 00:00 has always left today. */
const crossing = (over: Partial<BoatCrossing> = {}): BoatCrossing => ({
  id: `boat-${B1}-out`, operatorId: `boat-${B1}`, fromPierId: 'pier-ko-loy', toPierId: 'pier-tha-lang', area: 'koh-sichang',
  departures: { kind: 'stated', sailings: ['00:00', '23:59'].map((at) => ({ at, days: 'daily', saidBy: 'operator', readOn: '2026-12-20', note: null })) },
  crossingMinutes: stated(15), seats: stated(8), fare: stated({ adultThb: 300, childThb: null, wholeBoatThb: 1800, excludes: null }),
  source: 'test', ...over,
});

/** The traveller's form, opened, on a boat that hires out whole. */
async function sheet(over: Record<string, unknown> = {}, opener: string | RegExp = /Hire the whole boat/) {
  const api = server(over);
  restore = api.restore;
  const said: string[] = [];
  const told = { sent: 0, stale: 0 };
  const ui = await mountScreen(h(CharterAsk, {
    crossing: crossing(), wholeBoatThb: 1800, onToast: (m: string) => said.push(m),
    onSent: () => { told.sent += 1; }, onStale: () => { told.stale += 1; },
  }));
  await ui.press(opener);
  return { ui, calls: api.calls, said, told };
}

/* ------------------------------------------------------- the traveller asks */

describe('asking for the whole boat', () => {
  test('THE FORM SAYS ASKING IS NOT BOOKING, BEFORE ANYTHING IS SENT', async () => {
    const { ui } = await sheet();
    assert.match(ui.text(), /Asking holds nothing/);
    assert.match(ui.text(), /ChivarGo never takes the money/);
    assert.match(ui.text(), /฿1800 for one sailing, one way/);
    assert.match(ui.text(), /takes 8/, 'how many it takes is said before they are refused for it');
    ui.unmount();
  });

  test('A SAILING THAT HAS LEFT IS NOT OFFERED, AND TOMORROW\'S IS', async () => {
    const { ui } = await sheet();
    await ui.press(dayLabel(dayFromNow(0), true));
    assert.equal(ui.find('The 00:00 boat'), undefined, 'it left at midnight');
    await ui.press(dayLabel(TOMORROW, true));
    assert.ok(ui.find('The 00:00 boat'));
    ui.unmount();
  });

  test('IT SENDS THE WAY, THE DAY AND THE PRICE THAT WERE ON THE SCREEN', async () => {
    const { ui, calls, told } = await sheet({ [`POST /boats/${B1}/charter`]: ASK });
    await ui.press(dayLabel(TOMORROW, true));
    await ui.press('The 00:00 boat');
    await ui.press('Ask for this boat');

    const sent = calls.filter((c) => c.method === 'POST' && c.path === `/boats/${B1}/charter`);
    assert.equal(sent.length, 1, 'one ask, not two');
    assert.deepEqual(sent[0].body, {
      direction: 'out', departDate: TOMORROW, departTime: '00:00', people: 2, expectedThb: 1800,
    });
    assert.deepEqual(told, { sent: 1, stale: 0 });
    ui.unmount();
  });

  test('the party stops at what the boat takes', async () => {
    const { ui, calls } = await sheet({ [`POST /boats/${B1}/charter`]: ASK });
    for (let i = 0; i < 10; i++) await ui.press('More people');
    await ui.press('Ask for this boat');
    assert.equal((calls.find((c) => c.method === 'POST')!.body as { people: number }).people, 8);
    ui.unmount();
  });

  test('A REFUSAL IS READ IN THAI BY A THAI READER, NOT IN THE SERVER\'S ENGLISH', async () => {
    __setLocaleForTests('th');
    const { ui, said, told } = await sheet({ [`POST /boats/${B1}/charter`]: refuses('CHARTER_TAKEN', 'This boat is already hired out.') }, /^เหมาลำ · 1800 บาท/);
    await ui.press('ส่งคำขอเหมาลำ');
    assert.match(said[0], /มีคนเหมารอบนี้ไปแล้ว/);
    assert.equal(told.stale, 0, 'the form stays open to pick another sailing');
    ui.unmount();
  });

  test('a price that moved while they read it makes the page read the boat again', async () => {
    const { ui, said, told } = await sheet({ [`POST /boats/${B1}/charter`]: refuses('CHARTER_PRICE_CHANGED', 'x') });
    await ui.press('Ask for this boat');
    assert.match(said[0], /changed its price/);
    assert.equal(told.stale, 1);
    ui.unmount();
  });
});

/* --------------------------------------------- the traveller reads the answer */

describe('what the boat answered, on the traveller\'s page', () => {
  const page = async (hire: Record<string, unknown>, over: Record<string, unknown> = {}) => {
    __setAreaForTests('koh-sichang');
    const api = server({
      '/areas/koh-sichang/boats': { piers: PIERS, crossings: [] }, '/boats/holds': { holds: [] },
      '/boats/chats': { chats: [] }, '/boats/charter': { requests: [{ ...ASK, ...hire }] }, ...over,
    });
    restore = api.restore;
    const said: string[] = [];
    const ui = await mountScreen(h(BoatScreen, { onBack: noop, onToast: (m: string) => said.push(m) }));
    return { ui, calls: api.calls, said };
  };

  test('A YES IS THERE EVEN WHEN THE BOAT IS NO LONGER IN THE LIST', async () => {
    const { ui } = await page({ status: 'accepted', decidedAt: '2026-12-24T02:00:00Z' });
    assert.match(ui.text(), /The boat said yes/);
    assert.match(ui.text(), /Tha Lang.*→.*Ko Loy/, 'which pier to stand on');
    assert.ok(ui.find('Message the boat'));
    assert.doesNotMatch(ui.text(), /checking this boat again/);
    ui.unmount();
  });

  test('A HIRED BOAT BACK WITH THE TEAM SAYS NOT TO SEND MONEY YET', async () => {
    const { ui } = await page({ status: 'accepted', boatChecked: false });
    assert.match(ui.text(), /checking this boat again/);
    assert.ok(ui.find('Message the boat'), 'and they can still ask');
    ui.unmount();
  });

  test('an unanswered ask can be taken back in one press', async () => {
    const { ui, calls } = await page({}, { 'DELETE /boats/charter/c-1': { ...ASK, status: 'withdrawn' } });
    assert.match(ui.text(), /has not answered yet/);
    await ui.press('Take it back');
    assert.equal(calls.filter((c) => c.method === 'DELETE' && c.path === '/boats/charter/c-1').length, 1);
    ui.unmount();
  });

  test('CALLING OFF A YES TAKES TWO PRESSES', async () => {
    const { ui, calls, said } = await page({ status: 'accepted' }, { 'DELETE /boats/charter/c-1': { ...ASK, status: 'cancelled', cancelledBy: 'traveller' } });
    await ui.press('Call it off');
    assert.equal(calls.filter((c) => c.method === 'DELETE').length, 0, 'the first press only asks');
    await ui.press('Yes, call it off');
    assert.equal(calls.filter((c) => c.method === 'DELETE').length, 1);
    assert.match(said[0], /boat has been told/);
    ui.unmount();
  });

  test('"said no" and "had said yes" are not the same sentence, and both give the reason', async () => {
    const no = await page({ status: 'declined', decidedBecause: 'คลื่นแรง' });
    assert.match(no.ui.text(), /The boat said no/);
    assert.match(no.ui.text(), /They wrote: คลื่นแรง/);
    no.ui.unmount(); restore();

    const off = await page({ status: 'cancelled', cancelledBy: 'owner', decidedBecause: 'เครื่องเสีย' });
    assert.match(off.ui.text(), /had said yes and has now called it off/);
    assert.match(off.ui.text(), /เครื่องเสีย/);
    assert.equal(off.ui.find('Call it off'), undefined);
    off.ui.unmount();
  });

  test('a sailing that went without an answer offers nothing to press', async () => {
    const { ui } = await page({ departDate: dayFromNow(-1) });
    assert.match(ui.text(), /never answered/);
    assert.equal(ui.find('Take it back'), undefined);
    ui.unmount();
  });

  test('what they undid themselves is not brought up again', async () => {
    const { ui } = await page({ status: 'withdrawn' });
    assert.doesNotMatch(ui.text(), /Boats you asked to hire/);
    ui.unmount();
  });

  test('a registered boat says what sort it is and how long it takes', async () => {
    const { ui } = await page({ status: 'withdrawn' }, {
      '/areas/koh-sichang/boats': { piers: PIERS, crossings: [{
        crossing: crossing(), next: null, seatsLeft: null, bookability: 'reservable', operator: null,
        says: { departures: { en: 'x', th: 'x', zh: 'x' }, holding: { en: 'x', th: 'x', zh: 'x' } },
        boat: { name: 'เรือเร็วสีชัง', pays: ['cash'], contact: null, id: B1, kind: 'speedboat', wholeBoatThb: 1800 },
      }] },
    });
    assert.match(ui.text(), /Speedboat · about 15 minutes, says the boat's owner/);
    assert.ok(ui.find(/Hire the whole boat/));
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

    assert.ok(ui.text().includes(dayLabel(TOMORROW)));
    assert.match(ui.text(), /4 people/);
    assert.match(ui.text(), /Tha Lang.*→.*Ko Loy/, 'which way, by the names of the piers');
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

  test('a boat already hired out that sailing is told so in the owner\'s language', async () => {
    const said: string[] = [];
    const api = desk([ASK], { 'POST /boat-desk/charter/c-1': refuses('CHARTER_TAKEN', 'already hired out') });
    restore = api.restore;
    __setLocaleForTests('th');
    const ui = await mountScreen(h(BoatDeskScreen, { onBack: noop, onToast: (m: string) => said.push(m) }));
    await ui.press(/รับงาน · 1800 บาท/);
    assert.match(said[0], /มีคนเหมารอบนี้ไปแล้ว/);
    ui.unmount();
  });

  test('CALLING OFF A YES WAITS FOR A REASON, AND SENDS IT', async () => {
    const api = desk([{ ...ASK, status: 'accepted' }], { 'POST /boat-desk/charter/c-1/cancel': { ...ASK, status: 'cancelled', cancelledBy: 'owner' } });
    restore = api.restore;
    const ui = await mountScreen(h(BoatDeskScreen, { onBack: noop, onToast: noop }));
    assert.match(ui.text(), /sells no seats/);

    await ui.press('Call off this hire');
    assert.equal(ui.find('Call it off')!.props.disabled, true, 'no reason, no button');
    await ui.type('เครื่องเสีย', /Why you are calling it off/);
    await ui.press('Call it off');
    assert.deepEqual(api.calls.find((c) => c.path === '/boat-desk/charter/c-1/cancel')?.body, { because: 'เครื่องเสีย' });
    ui.unmount();
  });

  test('A BOAT BACK WITH THE TEAM STILL SHOWS WHO IS WAITING, AND CANNOT SAY YES', async () => {
    const api = desk([ASK], { '/boat-desk': { boat: { ...BOAT, status: 'pending', verifiedAt: null }, piers: PIERS, suggestedName: 'x' } });
    restore = api.restore;
    const ui = await mountScreen(h(BoatDeskScreen, { onBack: noop, onToast: noop }));
    assert.match(ui.text(), /once the ChivarGo team has checked your boat/);
    assert.equal(ui.find(/^Accept/), undefined);
    assert.ok(ui.find('Decline'));
    ui.unmount();
  });

  test('a second ask for a sailing already taken offers only a no', async () => {
    const api = desk([{ ...ASK, id: 'c-2' }, { ...ASK, status: 'accepted' }]);
    restore = api.restore;
    const ui = await mountScreen(h(BoatDeskScreen, { onBack: noop, onToast: noop }));
    assert.match(ui.text(), /already took another hire/);
    assert.equal(ui.find(/^Accept/), undefined);
    ui.unmount();
  });
});
