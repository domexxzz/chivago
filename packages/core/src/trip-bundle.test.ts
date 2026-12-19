import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  BUNDLE_CANCELS_NEITHER_HALF, BUNDLE_IS_NOT_A_BOOKING, HALF_LABEL,
  boatStanding, bundleProblems, bundleState, bundleView, sayBundle, stayStanding,
  type BundleProblem,
} from './trip-bundle.ts';
import type { Localised } from './types.ts';

const LANGS = ['en', 'th', 'zh'] as const;

/**
 * One language of a sentence, failing loudly when it is missing.
 *
 * `Localised.zh` is optional on the shared wire type, so reading it with a
 * `?? ''` would turn every "does not say X" assertion below into one that
 * passes because there is nothing to say. This asserts first, then narrows.
 */
function said(sentence: Localised, lang: typeof LANGS[number]): string {
  const text = sentence[lang];
  assert.ok(text !== undefined && text !== '', `${lang} is missing`);
  return text;
}

describe('WHICH HALF IS STILL STANDING', () => {
  it('a cancelled hold has ended and an open one has not', () => {
    assert.equal(boatStanding({ status: 'open' }), 'standing');
    assert.equal(boatStanding({ status: 'cancelled' }), 'ended');
  });

  it('a question still being asked, or answered, or stayed, is standing', () => {
    for (const state of ['sent', 'answered', 'booked'] as const) {
      assert.equal(stayStanding(state), 'standing', `${state} should still be standing`);
    }
  });

  it('a question nobody will answer any more has ended', () => {
    for (const state of ['declined', 'withdrawn', 'expired', 'cancelled'] as const) {
      assert.equal(stayStanding(state), 'ended', `${state} should have ended`);
    }
  });

  it('expired counts as ended without anybody having touched the package', () => {
    // The whole reason the state is derived: an operator who never answers
    // ends the stay half by doing nothing, and the traveller still has a boat.
    assert.equal(bundleState('standing', stayStanding('expired')), 'boat-only');
  });

  it('names the four ways a package can stand', () => {
    assert.equal(bundleState('standing', 'standing'), 'both');
    assert.equal(bundleState('standing', 'ended'), 'boat-only');
    assert.equal(bundleState('ended', 'standing'), 'stay-only');
    assert.equal(bundleState('ended', 'ended'), 'neither');
  });
});

describe('HALF A PACKAGE CAN BE CANCELLED, AND THE MODEL SAYS WHICH HALF IS LEFT', () => {
  it('tells the traveller the boat is still theirs when the stay fell through', () => {
    const sentence = sayBundle('boat-only', { stayName: 'Sichang View' });
    for (const lang of LANGS) said(sentence, lang);
    // "Crossing" is this codebase's word for it (`BOAT_CROSSINGS`), and the
    // half still standing has to be named, not merely implied.
    assert.match(sentence.en, /crossing/i, 'the half still standing is not named in English');
    assert.match(sentence.th, /เรือ/, 'the half still standing is not named in Thai');
  });

  it('tells the traveller the room is still being asked about when the boat went', () => {
    const sentence = sayBundle('stay-only', { stayName: 'Sichang View' });
    assert.match(sentence.en, /Sichang View/, 'the operator being asked is not named');
    assert.match(sentence.th, /Sichang View/, 'the operator being asked is not named in Thai');
  });

  it('never tells the traveller that cancelling one half cancelled the other', () => {
    for (const state of ['both', 'boat-only', 'stay-only', 'neither'] as const) {
      const sentence = sayBundle(state, { stayName: 'Sichang View' });
      for (const lang of LANGS) {
        assert.doesNotMatch(
          said(sentence, lang),
          /cancelled both|both cancelled|ยกเลิกทั้งคู่|ยกเลิกทั้งสอง|ยกเลิกให้ทั้งหมด/i,
          `${lang} on ${state} claims one cancellation reached both halves`,
        );
      }
    }
  });

  it('says plainly that untying a package cancels neither half', () => {
    for (const lang of LANGS) said(BUNDLE_CANCELS_NEITHER_HALF, lang);
    assert.match(BUNDLE_CANCELS_NEITHER_HALF.en, /cancel/i);
    assert.match(BUNDLE_CANCELS_NEITHER_HALF.th, /ยกเลิก/);
  });
});

describe('A PACKAGE OF TWO REQUESTS IS STILL TWO REQUESTS', () => {
  it('refuses the word reservation and the idea of a price', () => {
    for (const lang of LANGS) {
      assert.doesNotMatch(
        said(BUNDLE_IS_NOT_A_BOOKING, lang),
        /\bTHB\b|\bbaht\b|บาท|泰铢/i,
        `${lang} puts a price on a package`,
      );
    }
    assert.match(BUNDLE_IS_NOT_A_BOOKING.en, /not a booking|nothing is reserved/i);
    assert.match(BUNDLE_IS_NOT_A_BOOKING.th, /ไม่ใช่การจอง/);
  });

  it('no sentence in the module promises a discount for tying two halves', () => {
    const everything = [
      BUNDLE_IS_NOT_A_BOOKING, BUNDLE_CANCELS_NEITHER_HALF,
      ...(['both', 'boat-only', 'stay-only', 'neither'] as const).map(
        (s) => sayBundle(s, { stayName: 'Sichang View' })),
      ...Object.values(HALF_LABEL),
    ];
    for (const sentence of everything) {
      for (const lang of LANGS) {
        const text = said(sentence, lang);
        assert.doesNotMatch(
          text,
          /discount|cheaper|save \d|deal|ส่วนลด|ถูกกว่า|ประหยัด|优惠|折扣/i,
          `${lang} offers something this app cannot price: ${text}`,
        );
      }
    }
  });
});

describe('THE TWO HALVES HAVE TO BE ONE TRIP', () => {
  const ok = { departDate: '2027-01-19', forDate: '2027-01-19', boat: 'standing', stay: 'standing' } as const;

  it('accepts a room asked about for the day the boat sails', () => {
    assert.deepEqual(bundleProblems(ok), []);
  });

  it('accepts a room asked about for a night after the crossing', () => {
    assert.deepEqual(bundleProblems({ ...ok, forDate: '2027-01-21' }), []);
  });

  it('refuses a room on the island before the boat that takes you there', () => {
    assert.deepEqual(bundleProblems({ ...ok, forDate: '2027-01-18' }), ['stay-before-sailing']);
  });

  it('refuses to tie a half that has already ended', () => {
    assert.deepEqual(bundleProblems({ ...ok, boat: 'ended' }), ['boat-ended']);
    assert.deepEqual(bundleProblems({ ...ok, stay: 'ended' }), ['stay-ended']);
  });

  it('reports every problem at once rather than the first', () => {
    const problems = bundleProblems({ departDate: '2027-01-19', forDate: '2027-01-18', boat: 'ended', stay: 'ended' });
    for (const expected of ['stay-before-sailing', 'boat-ended', 'stay-ended'] satisfies BundleProblem[]) {
      assert.ok(problems.includes(expected), `${expected} was not reported`);
    }
  });

  it('refuses a date that is not a date rather than comparing strings', () => {
    assert.deepEqual(bundleProblems({ ...ok, forDate: 'tomorrow' }), ['stay-date-format']);
    assert.deepEqual(bundleProblems({ ...ok, forDate: '2027-02-31' }), ['stay-date-format']);
  });
});

describe('THE VIEW DERIVES THE STATE AND THE SENTENCE IN ONE PLACE', () => {
  const bundle = {
    id: 'b-1', userId: 'ana', holdId: 'h-1', inquiryId: 'i-1',
    createdAt: '2027-01-10T03:00:00.000Z', untiedAt: null,
  };
  const hold = {
    id: 'h-1', crossingId: 'x-sichang', departDate: '2027-01-19', departTime: '07:30',
    seats: 2, wasCounted: false, status: 'open' as const,
    createdAt: '2027-01-10T03:00:00.000Z', cancelledAt: null, cancelledBy: null,
    pay: null, amountThb: null, ticket: null, confirmedAt: null, boat: null,
  };
  const inquiry = {
    id: 'i-1', listingId: 'l-1', userId: 'ana', forDate: '2027-01-19', partySize: 2,
    message: 'two of us', state: 'sent' as const, sentAt: '2027-01-10T03:00:00.000Z',
    answeredAt: null, answer: null, quoteTHB: null, now: 'sent' as const, booking: null,
  };

  it('carries both halves whole, with the state read off them', () => {
    const view = bundleView({ bundle, boat: hold, stay: inquiry, stayName: 'Sichang View' });
    assert.equal(view.state, 'both');
    assert.deepEqual(view.standing, { boat: 'standing', stay: 'standing' });
    assert.equal(view.boat.departDate, '2027-01-19');
    assert.equal(view.stay.id, 'i-1');
    assert.equal(view.says.en, sayBundle('both', { stayName: 'Sichang View' }).en);
  });

  it('a cancelled hold leaves the question standing, and the sentence says so', () => {
    const view = bundleView({
      bundle,
      boat: { ...hold, status: 'cancelled', cancelledAt: '2027-01-11T03:00:00.000Z', cancelledBy: 'traveller' },
      stay: inquiry,
      stayName: 'Sichang View',
    });
    assert.equal(view.state, 'stay-only');
    assert.match(view.says.en, /still being asked/i);
  });

  it('an unanswered question that ran out of time leaves the seats standing', () => {
    const view = bundleView({
      bundle, boat: hold, stay: { ...inquiry, now: 'expired' }, stayName: 'Sichang View',
    });
    assert.equal(view.state, 'boat-only');
    assert.match(view.says.en, /seats on the crossing are still/i);
  });

  it('the view never carries a price of its own', () => {
    const view = bundleView({ bundle, boat: hold, stay: inquiry, stayName: 'Sichang View' });
    assert.ok(!('priceTHB' in view), 'a package grew a price');
    assert.ok(!('totalTHB' in view), 'a package grew a total');
  });
});
