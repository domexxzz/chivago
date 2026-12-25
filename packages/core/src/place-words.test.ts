import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';

import { placeWords, safetyWords } from './place-words.ts';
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
