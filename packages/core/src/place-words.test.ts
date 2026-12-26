import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';

import { placeLine, placeWords, safetyWords } from './place-words.ts';
import { SAFETY_PHRASES, SEED_PLACES } from './seed.ts';

const THAI = /[฀-๿]/;
const HAN = /[㐀-鿿]/;

describe('the short words stored in English beside a place', () => {
  test('every tag in the seed can be read in Thai and in Chinese', () => {
    const tags = [...new Set(SEED_PLACES.flatMap((p) => p.tags))];
    assert.ok(tags.length > 40, 'the seed has no tags, so this proves nothing');
    assert.deepEqual(tags.filter((tag) => !THAI.test(placeWords(tag).th)), []);
    assert.deepEqual(tags.filter((tag) => !HAN.test(placeWords(tag).zh ?? '')), []);
  });

  test('a word nobody has translated is shown as it was written, never blank', () => {
    assert.equal(placeWords('Brand new tag').en, 'Brand new tag');
    assert.equal(placeWords('Brand new tag').th, 'Brand new tag');
    assert.equal(placeWords('constructor').th, 'constructor', 'an inherited name was read as a translation');
  });
});

describe('the one line under a place, stored in English', () => {
  test('every part of every line in the seed can be read in Thai and in Chinese', () => {
    const parts = [...new Set(SEED_PLACES.flatMap((p) => p.meta.split(' · ')))];
    assert.ok(parts.length > 30, 'the seed has no lines, so this proves nothing');
    assert.deepEqual(parts.filter((part) => !THAI.test(placeWords(part).th)), []);
    assert.deepEqual(parts.filter((part) => !HAN.test(placeWords(part).zh ?? '')), []);
  });

  test('the line keeps its order and its dots', () => {
    assert.deepEqual(placeLine('Ferry pier · Outdoor · Air modelled'), {
      en: 'Ferry pier · Outdoor · Air modelled',
      th: 'ท่าเรือเฟอร์รี · กลางแจ้ง · อากาศจากแบบจำลอง',
      zh: '渡轮码头 · 户外 · 空气为模型估算',
    });
  });

  test('a part nobody has translated stays as it was written, and a place with no line has none', () => {
    assert.equal(placeLine('Ferry pier · Open till late').th, 'ท่าเรือเฟอร์รี · Open till late');
    for (const none of ['', null, undefined]) assert.deepEqual(placeLine(none), { en: '', th: '', zh: '' });
  });
});

describe('what to know before going', () => {
  test('the words the place carries win over the table', () => {
    const said = safetyWords({ en: 'Patrolled', th: 'มีเจ้าหน้าที่เดินตรวจ' }, 'Patrolled');
    assert.equal(said.th, 'มีเจ้าหน้าที่เดินตรวจ');
    assert.equal(said.zh, SAFETY_PHRASES['chaweng']!.zh, 'the Chinese the server does not send was not filled in');
  });

  test('a snapshot with no label still gets its Thai from the phrase in the score', () => {
    assert.equal(safetyWords(undefined, 'No lifeguard claimed').th, 'ไม่ได้ยืนยันว่ามีไลฟ์การ์ด');
    assert.equal(safetyWords(undefined, '8.1 / 10').th, '8.1 / 10', 'a number has to pass through');
  });
});
