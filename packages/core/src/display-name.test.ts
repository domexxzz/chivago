import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';

import { DISPLAY_NAME_MAX, UNNAMED, cleanDisplayName } from './display-name.ts';

describe('the name other people see', () => {
  test('keeps a name in any of the three languages, without the spaces around it', () => {
    assert.equal(cleanDisplayName('  โดม เกาะสีชัง '), 'โดม เกาะสีชัง');
    assert.equal(cleanDisplayName('Ana  Lee'), 'Ana Lee');
    assert.equal(cleanDisplayName('小林'), '小林');
  });

  test('puts a name on one line', () => {
    assert.equal(cleanDisplayName('Ana\n\tLee'), 'Ana Lee');
  });

  test('takes out characters nobody can see, which could turn the words after it around', () => {
    assert.equal(cleanDisplayName('\u202eAna\u200b'), 'Ana');
  });

  test('keeps an emoji made of several joined together', () => {
    assert.equal(cleanDisplayName('Ana 👩‍🚀'), 'Ana 👩‍🚀');
  });

  test('refuses a name with nothing in it to read', () => {
    for (const raw of ['', '   ', 'a', '\u200b\u200b\u200b', '...', '\u200d\u200d\u200d', '\u3164\u3164']) {
      assert.equal(cleanDisplayName(raw), null, JSON.stringify(raw));
    }
  });

  test('the stand-in for a name is not a name', () => {
    assert.equal(cleanDisplayName(UNNAMED), null);
    assert.equal(cleanDisplayName('Traveller Ana'), 'Traveller Ana');
  });

  test('refuses what is not words, and a name longer than the limit', () => {
    for (const raw of [undefined, null, 12, {}, ['Ana']]) assert.equal(cleanDisplayName(raw), null);
    assert.equal(cleanDisplayName('ก'.repeat(DISPLAY_NAME_MAX))?.length, DISPLAY_NAME_MAX);
    assert.equal(cleanDisplayName('ก'.repeat(DISPLAY_NAME_MAX + 1)), null);
  });
});
