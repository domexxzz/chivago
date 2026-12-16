import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';

import { SONGS, songCredit, songOf } from './songs.ts';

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
      for (const part of [song.title, song.artist, song.site, song.licence.name, song.licence.url]) {
        assert.ok(credit.includes(part), `${song.key} does not say ${part}`);
      }
      assert.ok(new URL(song.page).hostname.endsWith(song.site));
    }
  });

  test('each is under a licence that lets a business use it and a clip cut it', () => {
    for (const { key, licence } of SONGS) {
      assert.match(licence.short, /^(CC BY|CC0) \d\.0$/, `${key} is under ${licence.short}`);
      assert.equal(new URL(licence.url).hostname, 'creativecommons.org');
      assert.equal(licence.mustName, licence.short.startsWith('CC BY'), `${key} says the wrong thing about naming who made it`);
    }
  });

  test('a recording given away for anything is not said to be under the licence of the others', () => {
    const nocturne = songOf('chopin-nocturne')!;
    assert.equal(nocturne.licence.short, 'CC0 1.0');
    assert.match(songCredit(nocturne), /CC0 1\.0/);
    assert.doesNotMatch(songCredit(nocturne), /Attribution/);
    for (const key of ['jingle-bells', 'scheming-weasel']) assert.equal(songOf(key)?.licence.short, 'CC BY 4.0');
  });
});
