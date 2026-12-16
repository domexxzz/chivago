import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';

import { SONGS, SONG_LICENCE, songCredit, songOf } from './songs.ts';

describe('the songs people film to', () => {
  test('each has its own key, and one that is safe in an address and in a file name', () => {
    assert.equal(new Set(SONGS.map(({ key }) => key)).size, SONGS.length);
    for (const { key } of SONGS) assert.match(key, /^[a-z0-9-]{3,40}$/);
  });

  test('a key finds its song, and anything else finds none', () => {
    assert.equal(songOf('sneaky-snitch')?.title, 'Sneaky Snitch');
    for (const not of ['waves', 'file:a.mp3:12', '', 'toString', null, undefined, 7, {}]) assert.equal(songOf(not), null);
  });

  test('the credit says what the licence asks for: the song, who made it, the licence, and where it can be read', () => {
    for (const song of SONGS) {
      const credit = songCredit(song);
      for (const part of [song.title, song.artist, song.site, SONG_LICENCE.name, SONG_LICENCE.url]) {
        assert.ok(credit.includes(part), `${song.key} does not say ${part}`);
      }
      assert.ok(new URL(song.page).hostname.endsWith(song.site));
    }
  });
});
