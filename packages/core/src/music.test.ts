import { strict as assert } from 'node:assert';
import { test } from 'node:test';

import { isSoundKey } from './clip-sounds.ts';
import { musicOfSound, musicSoundKey } from './music.ts';
import { SONGS } from './songs.ts';

const TRACK = '6aZ1kq9Xb2-Lw_3';

test('a track of Epidemic Sound\'s is written with its id, and read back to it', () => {
  assert.equal(musicSoundKey(TRACK), `es:${TRACK}`);
  assert.equal(musicOfSound(musicSoundKey(TRACK)), TRACK);
});

test('a song of ours, a clip sound and anything that is not a track are not music', () => {
  for (const key of [SONGS[0]!.key, 'clip:abc', 'es:', 'es:has space', `es:${'a'.repeat(65)}`, 'es:a/b', 'xes:abc', null, 7]) {
    assert.equal(musicOfSound(key), null, String(key));
  }
});

test('a clip may keep a track of Epidemic Sound\'s as the sound it was filmed to', () => {
  assert.equal(isSoundKey(musicSoundKey(TRACK)), true);
  assert.equal(isSoundKey('es:'), false);
});
