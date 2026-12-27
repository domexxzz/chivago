/** Thai is written without spaces, and a browser cuts the words it does not know in half. */
import { strict as assert } from 'node:assert';
import { afterEach, describe, test } from 'node:test';

import { wholeWords } from '../src/i18n/thai-words.ts';
import { Body, Heading, Label } from '../src/components/Type.tsx';
import { __setLocaleForTests } from '../src/i18n/locale.ts';
import { h, html, seen } from './render.ts';

const JOINED = 'เช็\u2060ก\u2060อิ\u2060น';

afterEach(() => { __setLocaleForTests('en'); });

describe('a word the browser does not know', () => {
  test('is held together, and what is read does not change', () => {
    const said = 'แล้วกดเช็กอินที่นั่น';
    assert.equal(seen(wholeWords(said)), said);
    assert.ok(wholeWords(said).includes(JOINED));
  });

  test('may start a new line, so the words beside it are not cut instead', () => {
    assert.equal(wholeWords('แล้วกดเช็กอินที่นั่น'), `แล้วกด\u200b${JOINED}\u200bที่นั่น`);
  });

  test('is not parted from a quote mark, a space or the end of the line', () => {
    assert.equal(wholeWords('กด “เช็กอิน”'), `กด “${JOINED}”`);
    assert.equal(wholeWords('เช็กอิน'), JOINED);
    assert.equal(wholeWords('เช็กอินๆ'), `${JOINED}ๆ`);
  });

  test('is found every time it is said', () => {
    assert.equal(wholeWords('เช็กอิน เช็กอิน').split(JOINED).length - 1, 2);
  });

  test('names a trip, a traveller and a business without parting them', () => {
    const HOLD = '\u2060';
    assert.ok(wholeWords('และการเดินทางที่ปลอดภัย').includes(`เดิน${HOLD}ทาง`));
    assert.ok(wholeWords('สำหรับนักท่องเที่ยวและผู้ประกอบการ').includes(`ผู้${HOLD}ประกอบ${HOLD}การ`));
  });

  test('names a date without parting the day from the rest of it', () => {
    assert.ok(wholeWords('ส่วนวันที่และสถานที่').includes('วัน\u2060ที่'));
    assert.equal(wholeWords('อากาศและทะเลวันนี้'), 'อากาศและทะเล\u200bวัน\u2060นี้');
  });

  test('is not taken for a shorter word it begins with', () => {
    // A break offered after "เควส" inside "เควสต์" would leave its last letter alone on a line.
    const breaks = (said: string) => wholeWords(said).replace(/\u2060/g, '').split('\u200b');
    assert.deepEqual(breaks('ดูเควสต์นี้'), ['ดู', 'เควสต์', 'นี้']);
    assert.deepEqual(breaks('ดูเควสนี้'), ['ดู', 'เควส', 'นี้']);
    // "Check the internet", which begins with the letters of "check in".
    assert.deepEqual(breaks('ยังไม่มีนักเดินทาง'), ['ยังไม่มี', 'นักเดินทาง']);
    assert.deepEqual(breaks('และการเดินทางที่ปลอดภัย'), ['และ', 'การเดินทาง', 'ที่ปลอดภัย']);
    assert.deepEqual(breaks('ลองเช็กอินเทอร์เน็ต'), ['ลอง', 'เช็กอินเทอร์เน็ต']);
  });

  test('text without one is handed back as it came', () => {
    for (const text of ['', 'Check in here', 'เดินแทนนั่งรถ', '签到']) assert.equal(wholeWords(text), text);
  });
});

describe('the text the app draws', () => {
  test('headings, paragraphs and labels all hold the word together', () => {
    __setLocaleForTests('th');
    for (const Text of [Heading, Body, Label]) assert.ok(html(h(Text, null, 'เช็กอินที่นี่')).includes(JOINED));
  });

  test('a sentence built from parts does too, and a part that is not text is left alone', () => {
    const drawn = html(h(Body, null, 'เช็กอิน ', 3, h(Label, null, 'ครั้ง')));
    assert.ok(drawn.includes(JOINED));
    assert.match(seen(drawn), /เช็กอิน .*3.*ครั้ง/);
  });
});
