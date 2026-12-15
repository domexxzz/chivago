import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';

import { CAPTION_MAX, captionParts, hasTag, toggleTag } from './caption.ts';
import { clipFromUrl, clipLink } from './link.ts';

describe('tags in a caption', () => {
  test('are found in Thai as well as English, vowels and tone marks included', () => {
    assert.deepEqual(captionParts('เช้านี้ที่ #หาดถ้ำพัง สวยมาก #sichang!'), [
      { text: 'เช้านี้ที่ ', tag: false },
      { text: '#หาดถ้ำพัง', tag: true },
      { text: ' สวยมาก ', tag: false },
      { text: '#sichang', tag: true },
      { text: '!', tag: false },
    ]);
    assert.deepEqual(captionParts(''), []);
    assert.deepEqual(captionParts('1 # 2'), [{ text: '1 # 2', tag: false }]);
  });

  test('a suggested tag goes on with one tap and off with another, and only itself', () => {
    const on = toggleTag('เรือเข้า', 'เกาะสีชัง');
    assert.equal(on, 'เรือเข้า #เกาะสีชัง');
    assert.equal(toggleTag(on, 'เกาะสีชัง'), 'เรือเข้า');
    assert.equal(toggleTag('', 'sichang'), '#sichang');
    assert.equal(hasTag('#sichangisland', 'sichang'), false);
    assert.equal(toggleTag('#Sichang pier', 'sichang'), ' pier'.trimEnd());
  });

  test('is left off when there is no room for it', () => {
    const full = 'a'.repeat(CAPTION_MAX - 2);
    assert.equal(toggleTag(full, 'sichang'), full);
  });
});

describe('the address of a clip', () => {
  test('is read back as the same clip', () => {
    const id = '4a890804-4d47-4add-bc0d-a5b062c7a9a8';
    assert.equal(clipLink(id, 'https://chivargo.com'), `https://chivargo.com/?clip=${id}`);
    assert.equal(clipFromUrl(new URL(clipLink(id, 'http://localhost:8080')).search), id);
    assert.equal(clipLink('a', 'file://'), 'https://chivargo.com/?clip=a');
  });

  test('anything not shaped like an id is ignored', () => {
    assert.equal(clipFromUrl('?clip=../../x'), null);
    assert.equal(clipFromUrl('?clip='), null);
    assert.equal(clipFromUrl('?place=pier'), null);
  });
});
