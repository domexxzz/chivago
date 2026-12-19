import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { BOAT_CROSSINGS, type BoatCrossing, type SeatHold } from './boat.ts';
import type { InquiryState, InquiryView } from './inquiry.ts';
import {
  CHECK_WHERE_THE_STAY_IS, TRIP_PAYS_TWO_SELLERS, draftStayMessage, goesToIsland, hasLeft, sailingsOn,
  sayAgreed, sayBoatHalf, sayStayHalf,
} from './trip-ask.ts';
import { bundleView } from './trip-bundle.ts';

const LANGS = ['en', 'th', 'zh'] as const;
const WHO = 'Sichang View';

const hold = (over: Partial<SeatHold> = {}): SeatHold => ({
  id: 'h', crossingId: 'boat-1-out', departDate: '2027-01-19', departTime: '10:00', seats: 2, wasCounted: true,
  status: 'open', createdAt: '2027-01-10T03:00:00.000Z', cancelledAt: null, cancelledBy: null,
  pay: 'cash', amountThb: 120, ticket: 'ABC', confirmedAt: null,
  boat: { name: 'Sichang Star', promptPay: null, contact: null }, ...over,
});
const stay = (now: InquiryState, over: Partial<InquiryView> = {}): InquiryView => ({
  id: 'i', listingId: 'l', userId: 'ana', forDate: '2027-01-19', partySize: 2, message: 'A room?',
  state: 'sent', sentAt: '2027-01-10T03:00:00.000Z', answeredAt: null, answer: null, quoteTHB: null,
  now, booking: null, ...over,
});

describe('which boats can start a trip', () => {
  it('takes the ferry to the island and not the one that leaves it', () => {
    const to = BOAT_CROSSINGS.filter((c) => goesToIsland(c)).map((c) => c.toPierId);
    assert.deepEqual([...new Set(to)], ['pier-tha-lang']);
    assert.ok(BOAT_CROSSINGS.some((c) => !goesToIsland(c)), 'there is a way home in the catalogue to refuse');
  });

  const crossing = {
    id: 'x', operatorId: 'o', fromPierId: 'a', toPierId: 'b', area: 'koh-sichang',
    departures: {
      kind: 'stated',
      sailings: [
        { at: '14:00', days: 'daily', saidBy: 'sign', readOn: '2026-12-19', note: null },
        { at: '08:00', days: 'daily', saidBy: 'sign', readOn: '2026-12-19', note: null },
        { at: '11:00', days: ['sat'], saidBy: 'sign', readOn: '2026-12-19', note: null },
      ],
    },
    crossingMinutes: null, seats: null, fare: null, source: 'test',
  } as unknown as BoatCrossing;
  const NOW = new Date('2027-01-18T03:00:00.000Z'); // Monday, 10:00 on the island
  const at = (date: string) => sailingsOn(crossing, date, NOW).map((s) => s.at);

  it('offers only what is still to leave today, and the whole day after that', () => {
    assert.deepEqual(at('2027-01-18'), ['14:00']);
    assert.deepEqual(at('2027-01-19'), ['08:00', '14:00']);
    assert.deepEqual(at('2027-01-23'), ['08:00', '11:00', '14:00'], 'Saturday has its own sailing');
  });
  it('a boat leaving this minute has not left', () => {
    assert.equal(hasLeft('2027-01-18', '10:00', NOW), false);
    assert.equal(hasLeft('2027-01-18', '09:59', NOW), true);
    assert.equal(hasLeft('2027-01-19', '00:10', NOW), false);
  });
  it('offers nothing for a day gone by, or a day that is not one', () => {
    assert.deepEqual(at('2027-01-17'), []);
    assert.deepEqual(at('2027-02-31'), []);
  });
});

describe('where each half stands', () => {
  it('a boat with nobody behind it is never waited for', () => {
    const said = sayBoatHalf(hold({ boat: null, amountThb: null }));
    assert.match(said.en, /at the pier/);
    assert.doesNotMatch(said.en, /waiting|confirmed/i);
  });
  it('says when the boat is still to answer, and when it has', () => {
    assert.match(sayBoatHalf(hold()).en, /Waiting for Sichang Star.*120 THB, paid to the boat/);
    assert.match(sayBoatHalf(hold({ confirmedAt: '2027-01-12T03:00:00.000Z' })).en, /confirmed your ticket/);
  });
  it('tells the boat cancelling from the traveller giving seats back', () => {
    assert.match(sayBoatHalf(hold({ status: 'cancelled', cancelledBy: 'operator' })).en, /boat cancelled/);
    assert.match(sayBoatHalf(hold({ status: 'cancelled', cancelledBy: 'traveller' })).en, /You gave/);
  });
  it('a quote is the property’s, and is not yet a room', () => {
    const said = sayStayHalf(stay('answered', { quoteTHB: 1800 }), WHO).en;
    assert.match(said, /Sichang View answered and quotes 1,800 THB/);
    assert.match(said, /not yours until you agree/);
  });
  it('has words in all three languages for every state of a question', () => {
    const states: InquiryState[] = ['sent', 'answered', 'booked', 'declined', 'withdrawn', 'expired', 'cancelled'];
    for (const s of states) for (const lang of LANGS) assert.ok(sayStayHalf(stay(s), WHO)[lang], `${s} ${lang}`);
  });
});

describe('somebody said yes', () => {
  const bundle = { id: 'b', userId: 'ana', holdId: 'h', inquiryId: 'i', createdAt: '2027-01-10T03:00:00.000Z', untiedAt: null };
  const view = (h: SeatHold, i: InquiryView) => bundleView({ bundle, boat: h, stay: i, stayName: WHO });
  const CONFIRMED = { confirmedAt: '2027-01-12T03:00:00.000Z' };

  it('one yes is never told as two', () => {
    const boatOnly = view(hold(CONFIRMED), stay('sent')).says.en;
    assert.match(boatOnly, /has not yet/);
    const stayOnly = view(hold(), stay('booked')).says.en;
    assert.match(stayOnly, /boat has not confirmed/);
  });
  it('two yeses no longer say nothing is reserved, and stay two bookings', () => {
    const said = view(hold(CONFIRMED), stay('booked')).says.en;
    assert.doesNotMatch(said, /Neither is reserved/);
    assert.match(said, /two separate bookings/);
  });
  it('a confirmed ticket outlives the room, and is not the app’s to give back', () => {
    assert.match(view(hold(CONFIRMED), stay('declined')).says.en, /ticket still stands.*talk to the seller/);
  });
  it('a booked room outlives the seats, and is not called a question', () => {
    const said = view(hold({ status: 'cancelled', cancelledBy: 'operator' }), stay('booked')).says.en;
    assert.match(said, /room with Sichang View still stands/);
  });
  it('a ticket given back is not counted as a yes', () => {
    assert.equal(sayAgreed('both', { boat: false, stay: false }, WHO), null);
    const said = view(hold({ ...CONFIRMED, status: 'cancelled', cancelledBy: 'operator' }), stay('sent')).says.en;
    assert.doesNotMatch(said, /ticket/);
  });
});

describe('what the form says', () => {
  it('drafts the nights and the sailing into the question, and one person is one', () => {
    const one = draftStayMessage({ partySize: 1, nights: 1, sailsAt: '10:00' });
    assert.match(one.en, /1 person, 1 night\?.*10:00 boat/);
    for (const lang of LANGS) assert.match(draftStayMessage({ partySize: 3, nights: 2, sailsAt: '08:00' })[lang], /3.*2.*08:00/);
  });
  it('never offers one price or a discount for the pair', () => {
    for (const lang of LANGS) {
      assert.doesNotMatch(TRIP_PAYS_TWO_SELLERS[lang], /\d|discount|ส่วนลด|优惠/i);
      assert.ok(CHECK_WHERE_THE_STAY_IS[lang]);
    }
    assert.match(TRIP_PAYS_TWO_SELLERS.en, /takes no payment/);
  });
});
