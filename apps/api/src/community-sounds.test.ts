/** Filming to another clip's own sound, and the sounds most filmed to. */

import { strict as assert } from 'node:assert';
import { beforeEach, describe, test } from 'node:test';
import { SONGS, clipSoundKey } from '@chivago/core';

import { openTestDb, type DB } from './db-node.ts';
import type { BlobStore } from './blob-store.ts';
import { SoundUnavailable, communityPost, createCommunityPost } from './community-service.ts';
import { reportPost } from './community-clips.ts';
import { POPULAR_SOUND_DAYS, popularSounds } from './community-sounds.ts';
import { migrate } from './migrations.ts';

let db: DB;
const now = new Date('2026-12-18T04:00:00.000Z');
const at = (minutes: number) => new Date(now.getTime() + minutes * 60_000);
const webm = () => Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3, 4]);
const jpeg = () => Buffer.from([0xff, 0xd8, 0xff, 0xda, 0x00, 0x08, 1, 1, 0, 0, 0x3f, 0, 0x12, 0x34, 0xff, 0xd9]);
const store = (): BlobStore => ({ put: async () => {}, get: async () => null, delete: async () => {} });
const clip = (author: string, sound: string | null = null, minutes = 0, media = webm()) =>
  createCommunityPost(db, author, { body: `by ${author}`, media, sound }, at(minutes), store());
const hide = (id: string) => db.prepare('UPDATE community_posts SET hidden_at=? WHERE id=?').run(now.toISOString(), id);
const SONG = SONGS[0]!;

beforeEach(() => {
  db = openTestDb();
  for (const [id, name] of [['ana', 'Ana'], ['bo', 'Bo'], ['cho', 'Cho'], ['dee', 'Dee']]) {
    db.prepare('INSERT INTO users(id,display_name,created_at) VALUES(?,?,?)').run(id, name, now.toISOString());
  }
});

describe('filming to a clip sound', () => {
  test('keeps the sound of the clip it was filmed to', async () => {
    const hers = await clip('ana');
    const mine = await clip('bo', clipSoundKey(hers.id));
    assert.equal(mine.sound, clipSoundKey(hers.id));
  });

  test('a clip filmed to a clip that was filmed to a sound keeps the first one, so every clip counts towards it', async () => {
    const first = await clip('ana');
    const second = await clip('bo', clipSoundKey(first.id), 1);
    const third = await clip('cho', clipSoundKey(second.id), 2);
    assert.equal(third.sound, clipSoundKey(first.id));
  });

  test('a clip that was filmed to a song of ours passes the song on, with its name', async () => {
    const sung = await clip('ana', SONG.key);
    const mine = await clip('bo', clipSoundKey(sung.id));
    assert.equal(mine.sound, SONG.key);
  });

  test('is refused when the sound has gone: a hidden clip, a deleted one, or a clip filmed to one that was', async () => {
    const hidden = await clip('ana');
    hide(hidden.id);
    await assert.rejects(clip('bo', clipSoundKey(hidden.id)), SoundUnavailable);
    await assert.rejects(clip('bo', clipSoundKey('no-such-clip')), SoundUnavailable);
    const first = await clip('ana', null, 1);
    const second = await clip('bo', clipSoundKey(first.id), 2);
    hide(first.id);
    await assert.rejects(clip('cho', clipSoundKey(second.id), 3), SoundUnavailable);
  });

  test('is refused for a photo or words, which have no sound to film to', async () => {
    const photo = await clip('ana', null, 0, jpeg());
    await assert.rejects(clip('bo', clipSoundKey(photo.id)), SoundUnavailable);
    const words = await createCommunityPost(db, 'ana', { body: 'only words' }, at(1), store());
    await assert.rejects(clip('bo', clipSoundKey(words.id)), SoundUnavailable);
  });

  test('anything that is neither a song of ours nor a clip sound is still refused', async () => {
    await assert.rejects(clip('bo', 'file:song.mp3:1234'), SoundUnavailable);
  });
});

describe('the original sound on a clip', () => {
  test('a clip with its own sound offers that sound, named for whoever filmed it', async () => {
    const hers = await clip('ana');
    assert.deepEqual(communityPost(db, hers.id, 'bo')!.originalSound, { clipId: hers.id, by: 'Ana', media: `/community/media/${hers.id}` });
  });

  test('a clip filmed to one offers the first clip, and its maker', async () => {
    const hers = await clip('ana');
    const mine = await clip('bo', clipSoundKey(hers.id), 1);
    assert.deepEqual(communityPost(db, mine.id, 'cho')!.originalSound, { clipId: hers.id, by: 'Ana', media: `/community/media/${hers.id}` });
  });

  test('none on a photo, on a clip filmed to a song of ours, or once the first clip has gone', async () => {
    const photo = await clip('ana', null, 0, jpeg());
    const sung = await clip('ana', SONG.key, 1);
    const hers = await clip('ana', null, 2);
    const mine = await clip('bo', clipSoundKey(hers.id), 3);
    hide(hers.id);
    for (const id of [photo.id, sung.id, mine.id]) assert.equal(communityPost(db, id, 'cho')!.originalSound, null, id);
  });
});

describe('the sounds most filmed to', () => {
  test('come with how many clips were filmed to each in the last weeks, most first, and none nobody has used', async () => {
    const quiet = await clip('ana');
    const loved = await clip('bo', null, 1);
    const liked = await clip('cho', null, 2);
    for (const [who, minutes] of [['ana', 3], ['cho', 4], ['dee', 5]] as const) await clip(who, clipSoundKey(loved.id), minutes);
    await clip('dee', clipSoundKey(liked.id), 6);
    const found = popularSounds(db, 'dee', at(10));
    assert.deepEqual(found.map(({ clipId, by, uses }) => ({ clipId, by, uses })), [
      { clipId: loved.id, by: 'Bo', uses: 3 },
      { clipId: liked.id, by: 'Cho', uses: 1 },
    ]);
    assert.ok(!found.some((sound) => sound.clipId === quiet.id));
    assert.equal(found[0]!.media, `/community/media/${loved.id}`);
  });

  test('leave out a sound taken down, clips taken down, and a sound the reader reported', async () => {
    const gone = await clip('ana');
    const reported = await clip('bo', null, 1);
    const kept = await clip('cho', null, 2);
    await clip('dee', clipSoundKey(gone.id), 3);
    await clip('dee', clipSoundKey(reported.id), 4);
    const hiddenUse = await clip('ana', clipSoundKey(kept.id), 5);
    await clip('bo', clipSoundKey(kept.id), 6);
    hide(gone.id);
    hide(hiddenUse.id);
    reportPost(db, reported.id, 'dee', 'copyright', at(7));
    assert.deepEqual(popularSounds(db, 'dee', at(10)).map(({ clipId, uses }) => ({ clipId, uses })), [{ clipId: kept.id, uses: 1 }]);
  });

  test(`count only clips from the last ${POPULAR_SOUND_DAYS} days`, async () => {
    const hers = await clip('ana');
    await clip('bo', clipSoundKey(hers.id), 1);
    const later = new Date(at(1).getTime() + (POPULAR_SOUND_DAYS * 24 + 1) * 3_600_000);
    assert.deepEqual(popularSounds(db, 'cho', later), []);
  });
});

test('a clip can be reported for using somebody else\'s music', async () => {
  const hers = await clip('ana');
  reportPost(db, hers.id, 'bo', 'copyright', at(1));
  const reason = db.prepare('SELECT reason FROM community_reports WHERE post_id=?').get(hers.id) as { reason: string };
  assert.equal(reason.reason, 'copyright');
});

test('a database made before keeps its reports, and takes the new reason, once migrated', async () => {
  const hers = await clip('ana');
  db.exec(`DROP TABLE community_reports;
    CREATE TABLE community_reports (
      post_id    TEXT NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
      user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      reason     TEXT NOT NULL CHECK (reason IN ('danger','harassment','privacy','nudity','spam','other')),
      created_at TEXT NOT NULL,
      PRIMARY KEY (post_id, user_id)
    );`);
  reportPost(db, hers.id, 'bo', 'spam', at(1));
  assert.throws(() => reportPost(db, hers.id, 'cho', 'copyright', at(2)));
  assert.ok(migrate(db).includes('community_reports.copyright'));
  reportPost(db, hers.id, 'cho', 'copyright', at(3));
  const kept = db.prepare('SELECT user_id,reason FROM community_reports ORDER BY user_id').all();
  assert.deepEqual(kept.map((r) => ({ ...r })), [{ user_id: 'bo', reason: 'spam' }, { user_id: 'cho', reason: 'copyright' }]);
  assert.ok(!migrate(db).includes('community_reports.copyright'), 'rebuilt a second time');
  db.prepare('DELETE FROM community_posts WHERE id=?').run(hers.id);
  assert.equal((db.prepare('SELECT COUNT(*) AS n FROM community_reports').get() as { n: number }).n, 0, 'reports outlived their clip');
});
