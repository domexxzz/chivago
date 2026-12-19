/**
 * Booking a seat on a boat, as the traveller sees it. CHV-30.
 *
 * The screen's whole job is to pass on what somebody checkable said without
 * improving it. Three things here would each be a person left at a pier:
 *
 *   - showing an empty list as "no boats" when it means "nobody has looked";
 *   - showing a seat nobody counted as a seat that is being held;
 *   - showing anything that reads like a paid ticket, which this app has no
 *     way to sell.
 *
 * So the tests below are mostly about WORDS, and about the screen rendering
 * the server's sentences rather than composing kinder ones of its own.
 */
import { afterEach, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';

import { SEATS_PER_HOLD_MAX, type CrossingToday, type SeatHold } from '@chivago/core';
import { BoatScreen } from '../src/screens/BoatScreen.tsx';
import { __setAreaForTests } from '../src/state/area.ts';
import { __setLocaleForTests } from '../src/i18n/locale.ts';
import { __resetServerConfig } from '../src/state/server-config.ts';
import { mountScreen, server } from './interact.ts';

const PIER = {
  id: 'pier-tha-lang',
  name: { th: 'ท่าเรือเกาะสีชัง (ท่าล่าง)', en: 'Tha Lang pier', zh: '塔朗码头' },
  side: 'island' as const,
  lat: 13.161443,
  lng: 100.810441,
  osm: 'way/40354093',
  area: 'koh-sichang' as const,
  source: 'OpenStreetMap way 40354093',
};

/** A crossing as the server sends it: counted seats unless told otherwise. */
const crossing = (over: Partial<CrossingToday> = {}): CrossingToday => ({
  crossing: {
    id: 'x-sichang', operatorId: 'op-1', fromPierId: 'pier-ko-loi', toPierId: 'pier-tha-lang',
    area: 'koh-sichang',
    departures: {
      kind: 'stated',
      sailings: [{ at: '16:00', days: 'daily', saidBy: 'sign', readOn: '2026-12-19', note: null }],
    },
    crossingMinutes: null, seats: null, fare: null, source: 'read at the pier',
  },
  next: { at: '16:00', days: 'daily', saidBy: 'sign', readOn: '2026-12-19', note: null },
  seatsLeft: null,
  bookability: 'request-only',
  says: {
    departures: {
      en: 'Next boat 16:00, from the sign at the pier.',
      th: 'เรือรอบถัดไป 16:00 จากป้ายที่ท่าเรือ',
      zh: '下一班 16:00，来自码头告示。',
    },
    holding: {
      en: 'Nobody has said how many this boat takes, so this is a request, not a reserved seat. Pay at the pier.',
      th: 'ยังไม่มีใครบอกว่าเรือลำนี้รับได้กี่คน นี่จึงเป็นคำขอ ไม่ใช่ที่นั่งที่กันไว้แล้ว จ่ายที่ท่าเรือ',
      zh: '无人说明此船可载多少人，因此这是请求而非已预留座位。请在码头付款。',
    },
  },
  ...over,
});

const hold = (over: Partial<SeatHold> = {}): SeatHold => ({
  id: 'h1', crossingId: 'x-sichang', departDate: '2026-12-19', departTime: '16:00',
  seats: 2, wasCounted: false, status: 'open', createdAt: '2026-12-19T05:00:00.000Z',
  cancelledAt: null, cancelledBy: null, ...over,
});

let restore: () => void = () => {};
const props = () => ({ onBack: () => {}, onToast: () => {} });

const mount = async (routes: Record<string, unknown>) => {
  const s = server({ 'GET /boats/holds': { holds: [] }, ...routes });
  restore = s.restore;
  const ui = await mountScreen(h(BoatScreen, props()));
  return { ui, calls: s.calls };
};

beforeEach(() => { __setAreaForTests('koh-sichang'); __setLocaleForTests('en'); __resetServerConfig(); });
afterEach(() => { restore(); restore = () => {}; __setLocaleForTests('en'); });

describe('AN EMPTY LIST MEANS NOBODY HAS LOOKED, NOT THAT THERE ARE NO BOATS', () => {
  test('it says the sailings have not been written down, and names the pier it does know', async () => {
    const { ui } = await mount({ 'GET /areas/koh-sichang/boats': { crossings: [], piers: [PIER] } });
    const said = ui.text();

    assert.match(said, /not been written down|nobody has/i);
    assert.doesNotMatch(
      said, /\bno boats\b|\bno sailings\b|\bnone\b/i,
      'an empty list was reported as a fact about the boats rather than about this app',
    );
    assert.match(said, /Tha Lang pier/, 'the one thing that has been surveyed was not shown');
  });

  test('and it offers nothing to press that would hold a seat', async () => {
    const { ui } = await mount({ 'GET /areas/koh-sichang/boats': { crossings: [], piers: [PIER] } });
    const holdish = ui.labels().filter((l) => /hold|book|reserve|จอง/i.test(l));
    assert.deepEqual(holdish, [], `nothing should be holdable yet, found: ${holdish.join(', ')}`);
  });

  test('an area with no pier at all is still not "no boats"', async () => {
    __setAreaForTests('samui');
    const { ui } = await mount({ 'GET /areas/samui/boats': { crossings: [], piers: [] } });
    assert.doesNotMatch(ui.text(), /\bno boats\b/i);
  });
});

describe('the fare and the seller, only when somebody stated them', () => {
  const routes = (today: CrossingToday) => ({ 'GET /areas/koh-sichang/boats': { crossings: [today], piers: [PIER] } });

  test('a stated fare is shown in the server’s words, with a number to ring', async () => {
    const base = crossing();
    const { ui } = await mount(routes(crossing({
      says: { ...base.says, fare: { en: 'Fare ฿60, according to the operator.', th: 'ค่าโดยสาร 60 บาท', zh: '票价 60 泰铢' } },
      operator: { name: { th: 'บริษัท เรือทดสอบ จำกัด', en: null }, contact: '02-000-0000' },
    })));
    assert.match(ui.text(), /Fare ฿60, according to the operator/);
    assert.match(ui.text(), /บริษัท เรือทดสอบ จำกัด/);
    assert.ok(ui.labels().some((l) => /^Call .*02-000-0000/.test(l)), 'there is no button to ring the seller');
  });

  test('an unstated fare and an unknown seller draw nothing', async () => {
    const { ui } = await mount(routes(crossing()));
    assert.doesNotMatch(ui.text(), /฿|fare/i);
    assert.ok(!ui.labels().some((l) => /^Call/.test(l)));
  });
});

describe('A SEAT NOBODY COUNTED IS A REQUEST, AND THE SCREEN SAYS SO IN THE SERVER’S WORDS', () => {
  test('the holding sentence is the server’s, not one the screen wrote', async () => {
    const { ui } = await mount({
      'GET /areas/koh-sichang/boats': { crossings: [crossing()], piers: [PIER] },
    });
    assert.match(ui.text(), /this is a request, not a reserved seat/);
    assert.match(ui.text(), /Pay at the pier/);
  });

  test('it never shows a seat count it was not given', async () => {
    const { ui } = await mount({
      'GET /areas/koh-sichang/boats': { crossings: [crossing()], piers: [PIER] },
    });
    // seatsLeft is null here. A "0 seats left" or "12 seats left" would both
    // be inventions - the honest line says nobody counted.
    assert.doesNotMatch(ui.text(), /\d+\s*(seats? left|ที่นั่งเหลือ)/i);
    assert.match(ui.text(), /nobody has said how many/i);
  });

  test('a counted boat does show the number, because that one was counted', async () => {
    const counted = crossing({
      seatsLeft: 37,
      bookability: 'reservable',
      says: {
        departures: crossing().says.departures,
        holding: { en: 'Seats can be held. Pay at the pier.', th: 'กันที่นั่งได้ จ่ายที่ท่าเรือ', zh: '可预留座位。请在码头付款。' },
      },
    });
    const { ui } = await mount({ 'GET /areas/koh-sichang/boats': { crossings: [counted], piers: [PIER] } });
    assert.match(ui.text(), /37/);
  });

  test('a crossing nobody has stated a sailing for cannot be held', async () => {
    const quiet = crossing({
      next: null,
      bookability: 'not-yet',
      says: {
        departures: { en: 'No sailing times have been published for this crossing.', th: 'ยังไม่มีการประกาศเวลารอบของเส้นทางนี้', zh: '此航线尚未公布班次。' },
        holding: { en: 'There is nothing to hold until somebody states a sailing.', th: 'ยังไม่มีรอบให้จอง', zh: '尚无班次可预订。' },
      },
    });
    const { ui } = await mount({ 'GET /areas/koh-sichang/boats': { crossings: [quiet], piers: [PIER] } });
    const holdish = ui.labels().filter((l) => /^Hold /i.test(l));
    assert.deepEqual(holdish, [], 'it offered to hold a seat on a crossing with no stated sailing');
    assert.match(ui.text(), /No sailing times have been published/);
  });
});

describe('THIS APP TAKES NO MONEY, AND THE SCREEN MUST NOT LOOK LIKE IT DOES', () => {
  test('no price, no total, no pay button, in any state', async () => {
    const { ui } = await mount({
      'GET /areas/koh-sichang/boats': { crossings: [crossing()], piers: [PIER] },
      'GET /boats/holds': { holds: [hold()] },
    });
    const said = ui.text();
    assert.doesNotMatch(said, /฿|THB|\bbaht\b|\btotal\b|\bcheckout\b|\bpay now\b/i);
    const paying = ui.labels().filter((l) => /\bpay\b|\bcheckout\b|\bcard\b/i.test(l) && !/pier/i.test(l));
    assert.deepEqual(paying, [], `found something that reads like paying: ${paying.join(', ')}`);
  });
});

describe('picking a seat on the plan', () => {
  const planned = () => crossing({ seatsPicked: ['L4C'] });
  const routes = {
    'GET /areas/koh-sichang/boats': { crossings: [planned()], piers: [PIER] },
    'POST /boats/x-sichang/holds': { hold: hold(), because: null, says: { en: 'Asked for.', th: 'ส่งแล้ว', zh: '已请求。' } },
  };

  test('the seats tapped are sent, on either deck, and say they are not reserved', async () => {
    const { ui, calls } = await mount(routes);
    await ui.press('One more person on the 16:00');
    await ui.press('Pick the seats you would like');
    assert.match(ui.text(), /not keeping these seats for you/);
    await ui.press('Lower deck 1A');
    await ui.press('Upper deck');
    await ui.press('Upper deck 2F');
    await ui.press('Hold 2 seats on the 16:00');
    const sent = calls.find((c) => c.path === '/boats/x-sichang/holds');
    assert.deepEqual((sent?.body as { seatIds: string[] }).seatIds, ['L1A', 'U2F']);
  });

  test('there are never more seats picked than people', async () => {
    const { ui, calls } = await mount(routes);
    await ui.press('Pick the seats you would like');
    await ui.press('Lower deck 1A');
    await ui.press('Lower deck 1B');
    await ui.press('Hold a seat on the 16:00');
    const sent = calls.find((c) => c.path === '/boats/x-sichang/holds');
    assert.deepEqual((sent?.body as { seatIds: string[] }).seatIds, ['L1B']);
  });

  test('a seat somebody picked says so, and a boat with no plan offers none', async () => {
    const { ui } = await mount(routes);
    await ui.press('Pick the seats you would like');
    assert.ok(ui.labels().includes('Lower deck 4C, taken'));
    assert.ok(!ui.labels().includes('Lower deck 4C'));
    restore();
    const other = await mount({ 'GET /areas/koh-sichang/boats': { crossings: [crossing()], piers: [PIER] } });
    assert.ok(!other.ui.labels().includes('Pick the seats you would like'));
  });

  test('a request that did not get through keeps the seats that were picked', async () => {
    const { ui, calls } = await mount({ 'GET /areas/koh-sichang/boats': { crossings: [planned()], piers: [PIER] } });
    await ui.press('Pick the seats you would like');
    await ui.press('Lower deck 1A');
    await ui.press('Hold a seat on the 16:00');
    await ui.press('Hold a seat on the 16:00');
    const sent = calls.filter((c) => c.path === '/boats/x-sichang/holds');
    assert.deepEqual(sent.map((c) => (c.body as { seatIds: string[] }).seatIds), [['L1A'], ['L1A']]);
  });

  /** Giving back another hold reloads the list, which is when the page learns what changed. */
  const afterReload = async (second: Record<string, unknown>) => {
    let reads = 0;
    const mounted = await mount({
      ...routes,
      'GET /areas/koh-sichang/boats': () => ({ crossings: [reads++ === 0 ? planned() : second], piers: [PIER] }),
      'GET /boats/holds': { holds: [hold()] },
      'DELETE /boats/holds/h1': { cancelled: true, because: null },
    });
    await mounted.ui.press('Pick the seats you would like');
    await mounted.ui.press('Lower deck 1A');
    await mounted.ui.press('Cancel the 16:00 on 2026-12-19');
    assert.equal(reads, 2, 'the list was not read again');
    return mounted;
  };

  test('a seat somebody else picked since shows as theirs and is not sent', async () => {
    const { ui, calls } = await afterReload(crossing({ seatsPicked: ['L4C', 'L1A'] }));
    // The list closes the plan when it is read again.
    await ui.press('Pick the seats you would like');
    assert.ok(ui.labels().includes('Lower deck 1A, taken'));
    await ui.press('Hold a seat on the 16:00');
    const sent = calls.find((c) => c.path === '/boats/x-sichang/holds');
    assert.deepEqual((sent?.body as { seatIds: string[] }).seatIds, []);
  });

  test('seats picked for one sailing are not carried to the next', async () => {
    const { ui, calls } = await afterReload(crossing({ seatsPicked: [], next: { ...crossing().next!, at: '17:00' } }));
    await ui.press('Hold a seat on the 17:00');
    const sent = calls.find((c) => c.path === '/boats/x-sichang/holds');
    assert.deepEqual((sent?.body as { seatIds: string[] }).seatIds, []);
  });

  test('the request lists the seats asked for', async () => {
    const { ui } = await mount({ ...routes, 'GET /boats/holds': { holds: [hold({ seatIds: ['L1A', 'U2F'] })] } });
    assert.match(ui.text(), /Seats you would like: ?Lower deck 1A · Upper deck 2F/);
  });
});

describe('holding and giving back', () => {
  test('a hold is sent for the stated sailing, and the server’s answer is what is shown', async () => {
    const { ui, calls } = await mount({
      'GET /areas/koh-sichang/boats': { crossings: [crossing()], piers: [PIER] },
      'POST /boats/x-sichang/holds': {
        hold: hold(), because: null,
        says: { en: 'Asked for. Pay at the pier.', th: 'ส่งคำขอแล้ว จ่ายที่ท่าเรือ', zh: '已请求。请在码头付款。' },
      },
    });
    await ui.press('Hold a seat on the 16:00');
    const sent = calls.find((c) => c.path === '/boats/x-sichang/holds');
    assert.ok(sent, 'nothing was sent');
    assert.equal((sent.body as { departTime: string }).departTime, '16:00');
    assert.equal((sent.body as { departDate: string }).departDate.length, 10, 'the date was not an island date key');
  });

  test('a refusal shows the server’s sentence rather than a generic failure', async () => {
    const { ui } = await mount({
      'GET /areas/koh-sichang/boats': { crossings: [crossing()], piers: [PIER] },
      'POST /boats/x-sichang/holds': {
        hold: null, because: 'already-held',
        says: { en: 'You already have seats on this sailing.', th: 'คุณจองที่นั่งรอบนี้ไว้แล้ว', zh: '你已预订此班次的座位。' },
      },
    });
    await ui.press('Hold a seat on the 16:00');
    assert.match(ui.text(), /You already have seats on this sailing/);
  });

  test('a held seat shows that it was a request when nobody had counted', async () => {
    const { ui } = await mount({
      'GET /areas/koh-sichang/boats': { crossings: [crossing()], piers: [PIER] },
      'GET /boats/holds': { holds: [hold({ wasCounted: false })] },
    });
    assert.match(ui.text(), /request/i, 'an uncounted hold was shown as though it were a reservation');
  });

  test('a cancelled hold is shown as cancelled, not hidden', async () => {
    const { ui } = await mount({
      'GET /areas/koh-sichang/boats': { crossings: [crossing()], piers: [PIER] },
      'GET /boats/holds': {
        holds: [hold({ status: 'cancelled', cancelledAt: '2026-12-19T06:00:00.000Z', cancelledBy: 'traveller' })],
      },
    });
    assert.match(ui.text(), /cancelled/i);
    const cancelish = ui.labels().filter((l) => /^Cancel /i.test(l));
    assert.deepEqual(cancelish, [], 'it offered to cancel a hold that is already cancelled');
  });

  test('giving seats back asks the server and then reloads', async () => {
    const { ui, calls } = await mount({
      'GET /areas/koh-sichang/boats': { crossings: [crossing()], piers: [PIER] },
      'GET /boats/holds': { holds: [hold()] },
      'DELETE /boats/holds/h1': { cancelled: true, because: null },
    });
    await ui.press('Cancel the 16:00 on 2026-12-19');
    assert.ok(calls.some((c) => c.method === 'DELETE' && c.path === '/boats/holds/h1'), 'nothing was cancelled');
  });
});

describe('the words are the traveller’s own language', () => {
  test('Thai reads Thai, including the sentence that says the app takes no money', async () => {
    __setLocaleForTests('th');
    const { ui } = await mount({
      'GET /areas/koh-sichang/boats': { crossings: [crossing()], piers: [PIER] },
    });
    assert.match(ui.text(), /จ่ายที่ท่าเรือ/);
    assert.match(ui.text(), /ไม่ใช่ที่นั่งที่กันไว้แล้ว/);
  });
});

describe('HOW MANY PEOPLE, AND THE TWELVE THAT IS NOT A CAPACITY', () => {
  /** A boat somebody HAS counted, with room to spare. */
  const counted = (left: number) => crossing({
    seatsLeft: left,
    bookability: 'reservable',
    says: {
      departures: crossing().says.departures,
      holding: { en: 'Seats can be held. Pay at the pier.', th: 'กันที่นั่งได้ จ่ายที่ท่าเรือ', zh: '可预留座位。请在码头付款。' },
    },
  });

  test('it starts at one, and one reads as "a seat" rather than "1 seats"', async () => {
    const { ui } = await mount({ 'GET /areas/koh-sichang/boats': { crossings: [crossing()], piers: [PIER] } });
    assert.ok(ui.find('Hold a seat on the 16:00'), 'the button did not start in the singular');
    assert.doesNotMatch(ui.text(), /\b1 seats\b/);
  });

  test('asking for more people sends that number, not one', async () => {
    const { ui, calls } = await mount({
      'GET /areas/koh-sichang/boats': { crossings: [crossing()], piers: [PIER] },
      'POST /boats/x-sichang/holds': {
        hold: hold({ seats: 3 }), because: null,
        says: { en: 'Asked for. Pay at the pier.', th: 'ส่งคำขอแล้ว จ่ายที่ท่าเรือ', zh: '已请求。请在码头付款。' },
      },
    });
    await ui.press('One more person on the 16:00');
    await ui.press('One more person on the 16:00');
    await ui.press('Hold 3 seats on the 16:00');
    const sent = calls.find((c) => c.path === '/boats/x-sichang/holds');
    assert.ok(sent, 'nothing was sent');
    assert.equal((sent.body as { seats: number }).seats, 3);
  });

  test('it will not go below one person', async () => {
    const { ui } = await mount({ 'GET /areas/koh-sichang/boats': { crossings: [crossing()], piers: [PIER] } });
    await ui.press('One fewer person on the 16:00');
    await ui.press('One fewer person on the 16:00');
    assert.ok(ui.find('Hold a seat on the 16:00'), 'it went below one');
  });

  test('IT STOPS AT TWELVE WITHOUT CLAIMING THE BOAT HOLDS TWELVE', async () => {
    const { ui } = await mount({ 'GET /areas/koh-sichang/boats': { crossings: [crossing()], piers: [PIER] } });
    // This boat is uncounted: seatsLeft is null. Twelve is how large a party
    // one person may ask for, and saying so as though it were the boat's
    // capacity would be the screen inventing the one number nobody has.
    for (let i = 0; i < 20; i += 1) await ui.press('One more person on the 16:00');
    assert.ok(ui.find(`Hold ${SEATS_PER_HOLD_MAX} seats on the 16:00`), 'it did not stop at the limit');
    const said = ui.text();
    assert.doesNotMatch(
      said, new RegExp(`${SEATS_PER_HOLD_MAX}\\s*(seats left|on this boat|places)`, 'i'),
      'the request limit was worded as the boat’s capacity',
    );
    assert.match(said, /ask for up to|at a time|per request/i, 'nothing said the limit is on the request');
  });

  test('on a counted boat it stops at the seats that are actually left', async () => {
    const { ui } = await mount({ 'GET /areas/koh-sichang/boats': { crossings: [counted(3)], piers: [PIER] } });
    for (let i = 0; i < 8; i += 1) await ui.press('One more person on the 16:00');
    assert.ok(ui.find('Hold 3 seats on the 16:00'), 'it offered to ask for more seats than the boat has left');
  });

  test('a counted boat with one seat left offers exactly that one', async () => {
    const { ui } = await mount({ 'GET /areas/koh-sichang/boats': { crossings: [counted(1)], piers: [PIER] } });
    await ui.press('One more person on the 16:00');
    assert.ok(ui.find('Hold a seat on the 16:00'), 'it went past the single seat left');
  });

  test('each crossing counts its own party', async () => {
    const other = crossing({
      crossing: { ...crossing().crossing, id: 'x-other' },
      next: { at: '09:30', days: 'daily', saidBy: 'sign', readOn: '2026-12-19', note: null },
    });
    const { ui } = await mount({
      'GET /areas/koh-sichang/boats': { crossings: [crossing(), other], piers: [PIER] },
    });
    await ui.press('One more person on the 16:00');
    assert.ok(ui.find('Hold 2 seats on the 16:00'), 'the raised count did not stick');
    assert.ok(ui.find('Hold a seat on the 09:30'), 'raising one crossing raised the other too');
  });
});
