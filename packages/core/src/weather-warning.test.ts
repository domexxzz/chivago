/** An official warning, short enough to read at a glance, and never saying less than it did. */
import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';

import { shortWarning } from './weather-warning.ts';

/** Word for word what TMD answered on 27 December 2026. */
const REAL = 'อากาศหนาวเย็นบริเวณประเทศไทยตอนบน และคลื่นลมแรงบริเวณอ่าวไทย (มีผลกระทบจนถึงวันที่ 29 ธันวาคม 2569) ฉบับที่ 8 (369/2569)';

describe('a warning whose every word is known', () => {
  test('puts the sea first where people board boats, and keeps the rest', () => {
    const short = shortWarning(REAL, { sea: true });
    assert.deepEqual(short.parts?.map((p) => p.whole.th), ['คลื่นลมแรงบริเวณอ่าวไทย', 'อากาศหนาวเย็นบริเวณประเทศไทยตอนบน']);
    assert.deepEqual(short.parts?.map((p) => p.brief.th), ['คลื่นลมแรง (อ่าวไทย)', 'อากาศหนาวเย็น (ไทยตอนบน)']);
  });

  test('puts it last where there is no sea', () => {
    assert.deepEqual(shortWarning(REAL, { sea: false }).parts?.map((p) => p.brief.en), ['Cold weather (upper Thailand)', 'Rough seas (the Gulf of Thailand)']);
  });

  test('is said in English and Chinese too, with the place', () => {
    const [sea] = shortWarning(REAL, { sea: true }).parts!;
    assert.equal(sea!.whole.en, 'Rough seas in the Gulf of Thailand');
    assert.equal(sea!.whole.zh, '泰国湾风大浪高');
    assert.equal(sea!.brief.zh, '风大浪高（泰国湾）');
  });

  test('covers two places in one breath, and the word "and" between two hazards', () => {
    const short = shortWarning('ฝนตกหนักถึงหนักมากบริเวณภาคใต้และคลื่นลมแรงบริเวณทะเลอันดามันและอ่าวไทยตอนบน ฉบับที่ 3 (210/2569)', { sea: true });
    assert.deepEqual(short.parts?.map((p) => p.whole.en), [
      'Rough seas in the Andaman Sea and the upper Gulf of Thailand', 'Heavy to very heavy rain in the South',
    ]);
  });

  test('a storm comes before everything, under the name it was given', () => {
    const short = shortWarning('ฝนตกหนักบริเวณภาคตะวันออก และพายุโซนร้อน “วิภา” ฉบับที่ 1 (1/2570)', { sea: true });
    assert.equal(short.parts?.[0]?.whole.th, 'พายุโซนร้อน “วิภา”');
    assert.equal(short.parts?.[0]?.whole.en, 'Tropical storm');
  });

  test('a storm is called neither more nor less than TMD called it', () => {
    const called = (storm: string) => shortWarning(`${storm} “วิภา”`, { sea: true }).parts?.[0]?.whole.en;
    assert.equal(called('พายุดีเปรสชัน'), 'Tropical depression');
    assert.equal(called('พายุโซนร้อนกำลังแรง'), 'Severe tropical storm');
    assert.equal(called('พายุไต้ฝุ่น'), 'Typhoon');
  });
});

describe('a warning with a word nobody taught it', () => {
  test('is not shortened: leaving a danger out would be worse than a long line', () => {
    const short = shortWarning('คลื่นลมแรงบริเวณอ่าวไทย และน้ำทะเลหนุนสูง (มีผลกระทบจนถึงวันที่ 5 มกราคม 2570) ฉบับที่ 2 (4/2570)', { sea: true });
    assert.equal(short.parts, null);
    assert.equal(short.official, 'คลื่นลมแรงบริเวณอ่าวไทย และน้ำทะเลหนุนสูง');
  });

  test('a place it does not know counts as such a word', () => {
    assert.equal(shortWarning('คลื่นลมแรงบริเวณช่องแคบมะละกา', { sea: true }).parts, null);
  });

  test('nor is one with something to say in brackets', () => {
    for (const title of [
      'ฝนตกหนักบริเวณภาคใต้ (ระวังน้ำท่วมฉับพลันและน้ำป่าไหลหลาก)',
      'ฝนตกหนักบริเวณประเทศไทย (เว้นภาคใต้)',
      'ฝนตกหนักบริเวณภาคใต้ (มีผลกระทบจนถึงวันที่ 29 ธันวาคม 2569 และระวังน้ำท่วม)',
    ]) {
      const short = shortWarning(`${title} ฉบับที่ 2 (4/2570)`, { sea: true });
      assert.equal(short.parts, null, title);
      assert.equal(short.official, title);
    }
  });

  test('a title that is all brackets is handed back whole', () => {
    assert.equal(shortWarning('(ฉบับที่ 4)', { sea: true }).official, '(ฉบับที่ 4)');
  });
});

describe('the last day it covers', () => {
  const until = (title: string) => shortWarning(title, { sea: true }).until?.slice(0, 10) ?? null;

  test('is read from the title, which is what the public is told', () => {
    assert.equal(until(REAL), '2026-12-29');
    assert.equal(until('คลื่นลมแรง (มีผลกระทบในช่วงวันที่ 27-29 ธันวาคม 2569)'), '2026-12-29');
    assert.equal(until('คลื่นลมแรง (มีผลกระทบตั้งแต่วันที่ 30 ธันวาคม 2569 ถึง 2 มกราคม 2570)'), '2027-01-02');
  });

  test('is the later one when it names two, so no danger is said to end early', () => {
    assert.equal(until('คลื่นลมแรง (มีผลกระทบจนถึงวันที่ 28 ธันวาคม 2569) ฝนตกหนัก (มีผลกระทบจนถึงวันที่ 30 ธันวาคม 2569)'), '2026-12-30');
    assert.equal(until('คลื่นลมแรง (มีผลกระทบจนถึงวันที่ 31 ธันวาคม 2569 ถึง 2 มกราคม 2570)'), '2027-01-02');
  });

  test('is not guessed when the title gives only a first day, or a day that does not exist', () => {
    assert.equal(until('คลื่นลมแรง (มีผลกระทบตั้งแต่วันที่ 27 ธันวาคม 2569)'), null);
    assert.equal(until('คลื่นลมแรง (มีผลกระทบจนถึงวันที่ 31 กุมภาพันธ์ 2569)'), null);
    assert.equal(until('คลื่นลมแรง'), null);
  });
});
