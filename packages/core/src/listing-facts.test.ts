import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_DURATION_MINUTES, MAX_GROUP_SIZE, MAX_INCLUDES_LENGTH, MIN_DURATION_MINUTES,
  isDepartureTime, listingFacts, type ListingFactsSource,
} from './listing-facts.ts';

/**
 * The few facts a traveller reads before a price: how long, when it leaves,
 * what comes with it, how many it takes. UX review item 4.
 *
 * Every one is the operator's own and every one is optional. A listing that
 * states none of them shows none, rather than a row of dashes or a guess.
 */

const none: ListingFactsSource = {
  durationMinutes: null, departsAt: null, includes: null, maxParty: null,
};

const en = (facts: ReturnType<typeof listingFacts>) => facts.map((f) => f.text.en);
const th = (facts: ReturnType<typeof listingFacts>) => facts.map((f) => f.text.th);

describe('the facts on a listing card', () => {
  test('NOTHING STATED, NOTHING SHOWN', () => {
    assert.deepEqual(listingFacts(none), []);
  });

  test('all four, in the order a traveller asks them', () => {
    const facts = listingFacts({
      durationMinutes: 480, departsAt: '08:00',
      includes: { en: 'Lunch on board', th: 'อาหารกลางวันบนเรือ' }, maxParty: 12,
    });
    assert.deepEqual(facts.map((f) => f.kind), ['duration', 'departs', 'includes', 'group']);
    assert.deepEqual(en(facts), ['8 hr', 'Departs 08:00', 'Lunch on board', 'Up to 12 people']);
    assert.deepEqual(th(facts), ['8 ชม.', 'ออก 08:00', 'อาหารกลางวันบนเรือ', 'สูงสุด 12 คน']);
    for (const f of facts) assert.ok(f.text.zh, `${f.kind} has no Chinese`);
  });

  test('a duration reads as hours, minutes, or both', () => {
    const say = (m: number) => listingFacts({ ...none, durationMinutes: m })[0]!.text;
    assert.deepEqual([say(45).en, say(45).th], ['45 min', '45 นาที']);
    assert.deepEqual([say(60).en, say(60).th], ['1 hr', '1 ชม.']);
    assert.deepEqual([say(90).en, say(90).th], ['1 hr 30 min', '1 ชม. 30 นาที']);
  });

  test('one person is not "people"', () => {
    assert.equal(listingFacts({ ...none, maxParty: 1 })[0]!.text.en, 'Up to 1 person');
  });

  test('what is included is the operator’s own words, both languages as written', () => {
    const [fact] = listingFacts({ ...none, includes: { en: 'Snorkel gear', th: 'อุปกรณ์ดำน้ำตื้น' } });
    assert.deepEqual([fact!.text.en, fact!.text.th], ['Snorkel gear', 'อุปกรณ์ดำน้ำตื้น']);
    assert.equal(fact!.text.zh, 'Snorkel gear', 'a Chinese reader gets the English, not an unchecked translation');
  });

  test('copy the app writes itself can say it in Chinese too', () => {
    const [fact] = listingFacts({ ...none, includes: { en: 'Life jackets', th: 'เสื้อชูชีพ', zh: '救生衣' } });
    assert.equal(fact!.text.zh, '救生衣');
  });
});

describe('a departure time', () => {
  test('is a 24-hour clock time and nothing else', () => {
    for (const ok of ['00:00', '08:00', '16:30', '23:59']) assert.ok(isDepartureTime(ok), ok);
    for (const bad of ['8:00', '24:00', '08:60', '8am', '08:00:00', ' 08:00', '']) {
      assert.ok(!isDepartureTime(bad), bad);
    }
  });
});

describe('the limits', () => {
  test('are the ones the console and the service both hold to', () => {
    assert.equal(MIN_DURATION_MINUTES, 15);
    assert.equal(MAX_DURATION_MINUTES, 24 * 60);
    assert.equal(MAX_INCLUDES_LENGTH, 80);
    assert.equal(MAX_GROUP_SIZE, 200);
  });
});
