/**
 * Reading a business type out of a business name.
 *
 * The names here are the kind the sign-up form actually meets: Thai shop
 * signs, transliterations, and the mixed Thai-English that most businesses
 * on the island put on a banner. A guess that is wrong costs one tap, so
 * what these pin is not cleverness but the two rules that decide whether
 * the guess helps or gets in the way - that a name saying nothing produces
 * no guess at all, and that the first thing a name says is what it is.
 */

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { guessBusinessType } from '../src/screens/register/business-type.ts';

describe('guessing a business type from its name', () => {
  test('reads the kinds off a Thai sign', () => {
    const cases: readonly (readonly [string, string])[] = [
      ['บ้านสวนสีชัง รีสอร์ท', 'accommodation'],
      ['โรงแรมสีชัง พาเลซ', 'accommodation'],
      ['สีชัง โฮมสเตย์', 'accommodation'],
      ['ร้านอาหารลุงหนวด', 'restaurant'],
      ['คาเฟ่ริมทะเล', 'restaurant'],
      ['สีชัง สปีดโบ๊ท ทัวร์', 'tour'],
      ['เกาะสีชัง นำเที่ยว', 'tour'],
      ['สมชายรถเช่า', 'transport'],
      ['ร้านของฝากป้าแดง', 'retail'],
      ['สีชัง สปา แอนด์ นวดแผนไทย', 'activity'],
    ];
    for (const [name, expected] of cases) {
      assert.equal(guessBusinessType(name), expected, name);
    }
  });

  test('reads them off an English or mixed sign too', () => {
    assert.equal(guessBusinessType('Sichang Beach Resort'), 'accommodation');
    assert.equal(guessBusinessType('Blue Ocean Seafood Restaurant'), 'restaurant');
    assert.equal(guessBusinessType('Koh Sichang Diving Tours'), 'tour');
    assert.equal(guessBusinessType('Sichang Motorbike Rental'), 'transport');
    assert.equal(guessBusinessType('Island Souvenir Shop'), 'retail');
    assert.equal(guessBusinessType('Sunset Yoga Studio'), 'activity');
  });

  test('SAYS NOTHING WHEN THE NAME SAYS NOTHING', () => {
    /*
      Null, not 'other'. An empty answer leaves the chips alone so somebody
      can pick; answering 'other' would quietly file a real hotel under
      "other services" because its owner named it after their mother.
    */
    assert.equal(guessBusinessType(''), null);
    assert.equal(guessBusinessType('   '), null);
    assert.equal(guessBusinessType('สมหมาย'), null);
    assert.equal(guessBusinessType('Chanthana'), null);
    assert.equal(guessBusinessType('123'), null);
  });

  test('THE FIRST THING THE NAME SAYS IS WHAT IT IS', () => {
    /*
      Both of these contain words from two tables. The one that comes first
      in the name wins, because that is how a person reads a sign: a
      restaurant called Baan Suan is a restaurant, and a resort with a cafe
      in it is still a resort.
    */
    assert.equal(guessBusinessType('ร้านอาหารบ้านสวน'), 'restaurant');
    assert.equal(guessBusinessType('รีสอร์ทและคาเฟ่ริมหาด'), 'accommodation');
    assert.equal(guessBusinessType('Seafood Restaurant at Sichang Resort'), 'restaurant');
  });

  test('a longer word beats the shorter one inside it', () => {
    /* 'ร้านอาหาร' starts where 'ร้าน' does, and must not read as a shop. */
    assert.equal(guessBusinessType('ร้านอาหารทะเลสด'), 'restaurant');
    assert.equal(guessBusinessType('ร้านค้าชุมชน'), 'retail');
  });

  test('"ร้าน" SAYS A BUSINESS EXISTS, NOT WHAT IT SELLS', () => {
    /*
      It opens the name of almost every small business in Thailand and sits
      one character earlier than the word that means something. Read at face
      value it would make every cafe a shop, so it is only read when nothing
      else in the name was.
    */
    assert.equal(guessBusinessType('ร้านกาแฟริมทะเล'), 'restaurant');
    assert.equal(guessBusinessType('ร้านนวดแผนไทย'), 'activity');
    assert.equal(guessBusinessType('ร้านเช่ารถสีชัง'), 'transport');
    /* Nothing else to go on: then it really is a shop. */
    assert.equal(guessBusinessType('ร้านป้าหมวย'), 'retail');
  });

  test('THE NAMES ON THE ISLAND, NOT JUST THE TIDY ONES', () => {
    /*
      Every one of these returned nothing on the first cut, which is what a
      shopkeeper would have met: a name typed, and no chip lighting up. A
      word missing here is a silent wrong answer, so these are the cases the
      list is kept wide for.
    */
    const cases: readonly (readonly [string, string])[] = [
      ['บ้านสวนสีชัง', 'accommodation'],
      ['บังกะโลลุงดำ', 'accommodation'],
      ['ครัวคุณยาย', 'restaurant'],
      ['สีชังซีฟู้ด', 'restaurant'],
      ['สีชัง ไดฟ์วิ่ง', 'tour'],
      ['เรือเช่าเหมาลำ', 'transport'],
      ['มอไซค์รับจ้าง', 'transport'],
      ['ท่าเรือสีชัง', 'transport'],
      ['แพลอยน้ำ', 'transport'],
      ['ของฝากเกาะสีชัง', 'retail'],
    ];
    for (const [name, expected] of cases) {
      assert.equal(guessBusinessType(name), expected, name);
    }
  });

  test('a name that is only a brand still says nothing, and should', () => {
    /*
      "Novotel" sells no category. Guessing here would file a hotel under
      whatever word happened to be nearest; the screen says it could not
      tell and asks, which is the honest answer.
    */
    assert.equal(guessBusinessType('Novotel Koh Si Chang'), null);
    assert.equal(guessBusinessType('ChivarGo'), null);
  });

  test('ignores case and surrounding space', () => {
    assert.equal(guessBusinessType('  SICHANG HOTEL  '), 'accommodation');
    assert.equal(guessBusinessType('sichang hotel'), 'accommodation');
  });
});
