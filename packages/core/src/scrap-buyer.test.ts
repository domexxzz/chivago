/**
 * Somebody who buys what the island clears. CHV-33.
 *
 * Three refusals this file is here to keep:
 *
 *   A BUYER IS NOT A LISTING. Nothing here may reach a traveller. A glass
 *   merchant is not a thing to book, and the day one shows up in the
 *   marketplace is the day somebody tries to ask them about a room.
 *
 *   A PRICE IS A QUOTE ON A DATE, NOT A RATE. Scrap prices move. A number
 *   with no date on it reads as what the island will be paid, and somebody
 *   will carry a hundred kilos down to a pier on the strength of it.
 *
 *   CHIVAGO DOES NOT BUY, SELL, WEIGH OR PAY. The app introduces two people
 *   and gets out of the way, the same as it does with a boat.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import {
  BUYER_IS_NOT_A_SALE, BUYER_QUOTE_IS_DATED, QUOTE_FRESH_DAYS,
  SCRAP_BUYER_LIMITS, buyerQuoteStanding, sayQuote, scrapBuyerProblems,
  type ScrapBuyerInput,
} from './scrap-buyer.ts';
import type { Localised } from './types.ts';

const LANGS = ['en', 'th', 'zh'] as const;

/** `Localised.zh` is optional, so a loop over the three needs this. */
function said(sentence: Localised, lang: typeof LANGS[number]): string {
  const text = sentence[lang];
  assert.ok(text !== undefined && text !== '', `${lang} is missing`);
  return text;
}

/** The day these tests stand on. The fixture quotes a price stated on it. */
const TODAY = '2026-12-19';

const BUNROD: ScrapBuyerInput = {
  businessName: 'บุญรอด รับแก้ว',
  whereLabel: 'ศรีราชา',
  contactName: 'บุญรอด',
  contactPhone: '081 234 5678',
  contactEmail: null,
  note: null,
  quotes: [{ kind: 'glass', bahtPerKg: 2.5, statedOn: '2026-12-19' }],
};

describe('A BUYER HAS TO SAY WHAT THEY BUY', () => {
  test('an application that names no material is refused', () => {
    const problems = scrapBuyerProblems({ ...BUNROD, quotes: [] }, TODAY);
    assert.equal(problems.length, 1);
    assert.match(said(problems[0]!, 'en'), /what you buy|which materials/i);
  });

  test('the same material twice is refused, because two prices for one thing is no price', () => {
    const problems = scrapBuyerProblems({
      ...BUNROD,
      quotes: [
        { kind: 'glass', bahtPerKg: 2.5, statedOn: '2026-12-19' },
        { kind: 'glass', bahtPerKg: 3, statedOn: '2026-12-19' },
      ],
    }, TODAY);
    assert.ok(problems.some((p) => /twice|more than once/i.test(said(p, 'en'))));
  });

  test('a buyer who will not name a price is still a buyer', () => {
    const problems = scrapBuyerProblems({
      ...BUNROD,
      quotes: [{ kind: 'glass', bahtPerKg: null, statedOn: '2026-12-19' }],
    }, TODAY);
    assert.deepEqual(problems, [], 'refusing to quote is not a reason to refuse the application');
  });

  test('a negative price is refused, and so is one with no date', () => {
    assert.ok(scrapBuyerProblems({
      ...BUNROD, quotes: [{ kind: 'glass', bahtPerKg: -1, statedOn: '2026-12-19' }],
    }, TODAY).length > 0);
    assert.ok(scrapBuyerProblems({
      ...BUNROD, quotes: [{ kind: 'glass', bahtPerKg: 2.5, statedOn: 'soon' }],
    }, TODAY).length > 0);
  });

  /*
    Zero is NOT a refusal. "I will take it off your hands for nothing" is a
    real offer on this island and a useful one - somebody still has to move
    the glass off a beach. Banning zero would push that buyer into leaving
    the price blank, which says less.
  */
  /*
    A date in the future is one keystroke away on a date box, and there is no
    honest sentence for it: every branch of `sayQuote` is past tense, so a
    future date read as old would say a price given tomorrow was given "a
    while ago". Refused at the door instead.
  */
  test('a price dated in the future is refused', () => {
    const problems = scrapBuyerProblems({
      ...BUNROD, quotes: [{ kind: 'glass', bahtPerKg: 2.5, statedOn: '2027-06-01' }],
    }, TODAY);
    assert.equal(problems.length, 1);
    assert.match(said(problems[0]!, 'en'), /future/i);
  });

  test('today itself is not the future', () => {
    assert.deepEqual(scrapBuyerProblems(BUNROD, TODAY), []);
  });

  test('zero baht a kilo is an offer, not an error', () => {
    assert.deepEqual(scrapBuyerProblems({
      ...BUNROD, quotes: [{ kind: 'glass', bahtPerKg: 0, statedOn: '2026-12-19' }],
    }, TODAY), []);
  });

  test('the ordinary contact rules still apply', () => {
    const problems = scrapBuyerProblems({ ...BUNROD, businessName: '  ', contactPhone: '12' }, TODAY);
    assert.equal(problems.length, 2);
  });

  test('a field over its limit is refused rather than cut', () => {
    const problems = scrapBuyerProblems({
      ...BUNROD, businessName: 'x'.repeat(SCRAP_BUYER_LIMITS.businessName + 1),
    }, TODAY);
    assert.ok(problems.length > 0);
  });

  /*
    The refusal has to name the field the way the form does, in whatever
    language is being read. The first version of this interpolated the
    property name, so a shopkeeper in Si Racha was told to keep
    `businessName` shorter - a sentence about a variable, to somebody who has
    never seen one.
  */
  test('a field over its limit is named in words, in every language', () => {
    const [problem] = scrapBuyerProblems({
      ...BUNROD, contactPhone: '0'.repeat(SCRAP_BUYER_LIMITS.contactPhone + 1),
    }, TODAY);
    assert.ok(problem, 'a field over its limit was not refused at all');
    for (const lang of ['en', 'th', 'zh'] as const) {
      const sentence = said(problem, lang);
      assert.doesNotMatch(sentence, /contactPhone|businessName|whereLabel/,
        `the ${lang} refusal names the property instead of the field`);
      assert.match(sentence, new RegExp(String(SCRAP_BUYER_LIMITS.contactPhone)),
        `the ${lang} refusal does not say what the limit is`);
    }
    assert.match(said(problem, 'en'), /phone/i);
    assert.match(said(problem, 'th'), /เบอร์โทร/);
  });
});

describe('A PRICE IS A QUOTE ON A DATE, AND THE MODEL SAYS WHEN IT GOES QUIET', () => {
  test('a quote stated today is current', () => {
    assert.equal(
      buyerQuoteStanding({ statedOn: '2026-12-19' }, '2026-12-19'),
      'current',
    );
  });

  test('a quote still inside the window is current', () => {
    assert.equal(
      buyerQuoteStanding({ statedOn: '2026-12-19' }, '2027-01-10'),
      'current',
    );
  });

  test('past the window it is old — never silently still a price', () => {
    assert.equal(
      buyerQuoteStanding({ statedOn: '2026-09-01' }, '2026-12-19'),
      'old',
    );
  });

  test('the window is a judgement this file owns, not a number scattered about', () => {
    assert.ok(QUOTE_FRESH_DAYS > 0);
  });

  test('a date nobody can read is old, not current', () => {
    assert.equal(buyerQuoteStanding({ statedOn: 'last week' }, '2026-12-19'), 'old');
  });
});

describe('WHAT THE SENTENCES MAY AND MAY NOT SAY', () => {
  const current = sayQuote({ kind: 'glass', bahtPerKg: 2.5, statedOn: '2026-12-19' }, '2026-12-20');
  const old = sayQuote({ kind: 'glass', bahtPerKg: 2.5, statedOn: '2026-06-01' }, '2026-12-20');
  const quiet = sayQuote({ kind: 'glass', bahtPerKg: null, statedOn: '2026-12-19' }, '2026-12-20');

  test('a current quote says the price and the day it was said', () => {
    const en = said(current, 'en');
    assert.match(en, /2026-12-19/);
    assert.match(en, /2\.5/);
  });

  /*
    The sentence carries neither the buyer nor the material, because every
    screen that shows it already does: the name is bold on the line above and
    the material is the row header. Carrying them put the name on the page
    twice, two lines apart.
  */
  test('the sentence names neither the buyer nor the material', () => {
    for (const lang of ['en', 'th', 'zh'] as const) {
      for (const sentence of [current, old, quiet]) {
        const line = said(sentence, lang);
        assert.doesNotMatch(line, /บุญรอด/, `the ${lang} sentence names a buyer`);
        assert.doesNotMatch(line, /glass|ขวดแก้ว|玻璃/i,
          `the ${lang} sentence names the material its caller already labels`);
      }
    }
  });

  test('an old quote says it is old rather than repeating it as today’s price', () => {
    const en = said(old, 'en');
    assert.match(en, /a while ago|no longer|out of date/i,
      'an old quote carries no mark that it is old');
    assert.match(en, /2026-06-01/, 'the day it was said is what makes it old');
    assert.doesNotMatch(
      en, /will pay|pays \d|today/i,
      'an old quote was repeated as a price somebody can expect',
    );
  });

  test('a buyer who named no price is said to have named none, never zero', () => {
    const en = said(quiet, 'en');
    assert.match(en, /did not say|has not said|no price/i);
    assert.doesNotMatch(en, /\b0\b|free|นำไปฟรี/i);
  });

  test('every sentence exists in all three languages', () => {
    for (const sentence of [current, old, quiet, BUYER_IS_NOT_A_SALE, BUYER_QUOTE_IS_DATED]) {
      for (const lang of LANGS) assert.ok(said(sentence, lang).length > 0);
    }
  });

  test('no sentence promises that ChivaGo buys, sells, weighs or pays', () => {
    for (const sentence of [current, old, quiet, BUYER_IS_NOT_A_SALE, BUYER_QUOTE_IS_DATED]) {
      for (const lang of LANGS) {
        assert.doesNotMatch(
          said(sentence, lang),
          /ChivarGo (buys|sells|pays|weighs)|เรารับซื้อ|แอปรับซื้อ/i,
          'a sentence put the app on one side of the sale',
        );
      }
    }
  });

  test('the standing refusal says the app is not part of the sale', () => {
    assert.match(said(BUYER_IS_NOT_A_SALE, 'en'), /not a sale|no money/i);
  });
});
