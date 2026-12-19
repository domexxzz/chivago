import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';

import { BOAT_CHAT_MAX_LENGTH, BOAT_CHAT_PROBLEM, chatPreview, readChatBody } from './boat-chat.ts';

describe('what a typed boat message becomes', () => {
  test('trims the ends and keeps the lines in between', () => {
    assert.deepEqual(readChatBody('  08:00 full\r\n10:30 six seats  '), { body: '08:00 full\n10:30 six seats' });
  });

  test('nothing, spaces, or not text at all is an empty message', () => {
    for (const raw of ['', '   \n  ', undefined, null, 42, {}]) {
      assert.deepEqual(readChatBody(raw), { problem: 'empty' }, String(raw));
    }
  });

  test('drops control characters but not tabs or newlines', () => {
    assert.deepEqual(readChatBody('a\u0000b\u0007c\td\ne'), { body: 'abc\td\ne' });
  });

  test('counts an emoji or a Thai character as one, the way the database does', () => {
    const atLimit = '🚤'.repeat(BOAT_CHAT_MAX_LENGTH);
    assert.deepEqual(readChatBody(atLimit), { body: atLimit });
    assert.deepEqual(readChatBody(`${atLimit}ก`), { problem: 'too-long' });
  });

  test('every problem has words in three languages', () => {
    for (const words of Object.values(BOAT_CHAT_PROBLEM)) {
      assert.ok(words.en && words.th && words.zh);
    }
  });
});

describe('a message in a list row', () => {
  test('short messages are shown whole, on one line', () => {
    assert.equal(chatPreview('room for\nsix?'), 'room for six?');
  });

  test('long ones are cut on a character, not half an emoji', () => {
    const cut = chatPreview('🚤'.repeat(100), 10);
    assert.equal(Array.from(cut).length, 10);
    assert.ok(cut.endsWith('…'));
    assert.ok(!cut.includes('�'));
  });
});
