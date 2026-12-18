import { strict as assert } from 'node:assert';
import { test } from 'node:test';

import { clipOfSound, clipSoundKey, isSoundKey } from './clip-sounds.ts';
import { SONGS } from './songs.ts';

const ID = '3f2c8a1e-5b7d-4c9a-8e21-0d6b4f9a7c13';

test('a clip sound is written with the id of the clip it was first heard in, and read back to it', () => {
  assert.equal(clipSoundKey(ID), `clip:${ID}`);
  assert.equal(clipOfSound(clipSoundKey(ID)), ID);
});

test('a song of ours, a sound off the phone and anything else are not clip sounds', () => {
  for (const key of [SONGS[0]!.key, 'file:song.mp3:1234', 'waves', 'clip:', 'clip:UPPER', `clip:${ID} `, 'xclip:abc', null, 42]) {
    assert.equal(clipOfSound(key), null, String(key));
  }
});

test('a clip may keep a song of ours or another clip sound, and nothing else', () => {
  assert.equal(isSoundKey(SONGS[0]!.key), true);
  assert.equal(isSoundKey(clipSoundKey(ID)), true);
  for (const key of ['file:song.mp3:1234', 'waves', '', 'clip:', null, undefined]) assert.equal(isSoundKey(key), false, String(key));
});
