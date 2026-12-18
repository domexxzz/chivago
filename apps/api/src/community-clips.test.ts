import { strict as assert } from 'node:assert';
import { beforeEach, describe, test } from 'node:test';

import { openTestDb, type DB } from './db-node.ts';
import type { BlobStore } from './blob-store.ts';
import {
  COMMUNITY_MEDIA_PER_DAY, CommunityPostNotFound, CommunityQuotaReached, InvalidCommunityMedia,
  InvalidCommunityPost, SoundUnavailable, createCommunityPost, listCommunityFeed, locateCommunityMedia,
} from './community-service.ts';
import {
  clipAuthor, clipById, deleteOwnPost, listClips, reportPost, toggleFollow, toggleSave,
} from './community-clips.ts';
import { adminPosts } from './admin-service.ts';
import { drainMediaDeletions } from './media-store.ts';
import { UnknownPlace } from './story-service.ts';

let db: DB;
let objects: Map<string, Uint8Array>;
const now = new Date('2026-12-15T04:00:00.000Z');
const at = (minutes: number) => new Date(now.getTime() + minutes * 60_000);
const SCAN = [0xff, 0xda, 0x00, 0x08, 1, 1, 0, 0, 0x3f, 0, 0x12, 0x34, 0xff, 0xd9];
const jpeg = () => Buffer.from([0xff, 0xd8, ...SCAN]);
const located = () => {
  const exif = Buffer.from('Exif\0\0GPS-13.16N-100.81E');
  return Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0x00, exif.length + 2]), exif, Buffer.from(SCAN)]);
};
/** A WebM by its first four bytes: the service stores one as it arrives. */
const webm = () => Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3, 4]);
const store = (): BlobStore => ({
  put: async (key, bytes) => { objects.set(key, new Uint8Array(bytes)); },
  get: async (key) => objects.get(key) ?? null,
  delete: async (key) => { objects.delete(key); },
});
const post = (author: string, minutes: number, extra: Partial<Parameters<typeof createCommunityPost>[2]> = {}) =>
  createCommunityPost(db, author, { body: `by ${author}`, media: webm(), ...extra }, at(minutes), store());
const ids = (posts: { id: string }[]) => posts.map((p) => p.id);

beforeEach(() => {
  db = openTestDb();
  objects = new Map();
  for (const [id, name] of [['ana', 'Ana'], ['bo', 'Bo'], ['cho', 'Cho']]) {
    db.prepare('INSERT INTO users(id,display_name,created_at) VALUES(?,?,?)').run(id, name, now.toISOString());
  }
  db.prepare(`INSERT INTO places(id,name_en,name_th,short,layer,lat,lng,meta,blurb_en,blurb_th,
      safety_label_en,safety_label_th,crowd_density,aqi,safety_index,walkability)
    VALUES('tham-phang','Tham Phang Beach','หาดถ้ำพัง','','beach',13.1454,100.8068,'','','','','',0,0,0,0)`).run();
});

describe('the clip feed', () => {
  test('holds posts with a picture or a clip, newest first, and not words alone', async () => {
    const first = await post('ana', 0);
    await createCommunityPost(db, 'ana', { body: 'only words' }, at(1), store());
    const photo = await post('bo', 2, { media: jpeg() });
    assert.deepEqual(ids(listClips(db, 'cho').clips), [photo.id, first.id]);
  });

  test('pages without repeating or skipping, even when two were posted in the same instant', async () => {
    const made = [await post('ana', 0), await post('bo', 0), await post('ana', 1), await post('bo', 2)];
    const page1 = listClips(db, 'cho', { limit: 3 });
    const page2 = listClips(db, 'cho', { limit: 3, before: page1.next });
    assert.equal(page1.clips.length, 3);
    assert.equal(page2.next, null);
    assert.deepEqual([...ids(page1.clips), ...ids(page2.clips)].sort(), ids(made).sort());
  });

  test('a cursor that is not one starts from the top instead of failing', async () => {
    const only = await post('ana', 0);
    assert.deepEqual(ids(listClips(db, 'cho', { before: "x' OR 1=1" }).clips), [only.id]);
  });

  test('a clip carries its cover and the place it was tagged with', async () => {
    const made = await post('ana', 0, { cover: located(), placeId: 'tham-phang' });
    const clip = clipById(db, 'bo', made.id);
    assert.equal(clip.media?.cover, `/community/media/${made.id}/cover`);
    assert.deepEqual(clip.place, { id: 'tham-phang', name: { en: 'Tham Phang Beach', th: 'หาดถ้ำพัง' } });
    const cover = locateCommunityMedia(db, made.id, 'cover')!;
    assert.equal(cover.mime, 'image/jpeg');
    assert.deepEqual(Buffer.from(objects.get(cover.key!)!), jpeg(), 'the cover is stored without its position');
  });

  test('a clip filmed to one of our songs says which, on every list it is in', async () => {
    const made = await post('ana', 0, { sound: 'sneaky-snitch' });
    const plain = await post('ana', 1);
    assert.equal(made.sound, 'sneaky-snitch');
    assert.equal(clipById(db, 'bo', made.id).sound, 'sneaky-snitch');
    assert.deepEqual(listClips(db, 'bo').clips.map((clip) => clip.sound), [null, 'sneaky-snitch']);
    assert.equal(listCommunityFeed(db, 'bo').find((one) => one.id === plain.id)?.sound, null);
  });

  test('a song nobody has heard of is refused before anything is stored, and a photograph has none', async () => {
    await assert.rejects(post('ana', 0, { sound: 'a-hit-of-the-summer' }), SoundUnavailable);
    assert.equal(objects.size, 0);
    assert.equal((await post('ana', 0, { media: jpeg(), sound: 'sneaky-snitch' })).sound, null);
  });

  test('a photograph needs no cover, so one sent with it is not kept', async () => {
    const made = await post('ana', 0, { media: jpeg(), cover: jpeg() });
    assert.equal(made.media?.cover, null);
    assert.equal(objects.size, 1);
  });

  test('a cover that is not a JPEG, or a place nobody has heard of, is refused before anything is stored', async () => {
    await assert.rejects(post('ana', 0, { cover: Buffer.from('<svg/>') }), InvalidCommunityMedia);
    await assert.rejects(post('ana', 0, { placeId: 'atlantis' }), UnknownPlace);
    assert.equal(objects.size, 0);
  });

  test('a day of media has a ceiling, and words do not count towards it', async () => {
    for (let i = 0; i < COMMUNITY_MEDIA_PER_DAY; i += 1) await post('ana', i);
    await assert.rejects(post('ana', 60), CommunityQuotaReached);
    await createCommunityPost(db, 'ana', { body: 'still allowed' }, at(60), store());
    await post('bo', 60);
    await post('ana', 25 * 60);
  });

  test('uploads sent together cannot pass the ceiling between them, and leave no bytes behind', async () => {
    for (let i = 0; i < COMMUNITY_MEDIA_PER_DAY - 1; i += 1) await post('ana', i);
    const tried = await Promise.allSettled([post('ana', 60), post('ana', 60), post('ana', 60)]);
    assert.equal(tried.filter((one) => one.status === 'fulfilled').length, 1);
    assert.equal(objects.size, COMMUNITY_MEDIA_PER_DAY);
  });
});

describe('saving and following', () => {
  test('a saved clip is in the saver\'s list and nobody else\'s, and a second tap takes it out', async () => {
    const made = await post('ana', 0);
    await post('ana', 1);
    assert.deepEqual(toggleSave(db, made.id, 'bo', now), { saved: true });
    assert.deepEqual(ids(listClips(db, 'bo', { tab: 'saved' }).clips), [made.id]);
    assert.equal(clipById(db, 'bo', made.id).savedByMe, true);
    assert.deepEqual(listClips(db, 'cho', { tab: 'saved' }).clips, []);
    assert.deepEqual(toggleSave(db, made.id, 'bo', now), { saved: false });
    assert.deepEqual(listClips(db, 'bo', { tab: 'saved' }).clips, []);
  });

  test('following fills the following tab, and following yourself is refused', async () => {
    const fromAna = await post('ana', 0);
    await post('bo', 1);
    assert.deepEqual(toggleFollow(db, 'ana', 'cho', now), { following: true, followerCount: 1 });
    assert.deepEqual(ids(listClips(db, 'cho', { tab: 'following' }).clips), [fromAna.id]);
    assert.equal(clipById(db, 'cho', fromAna.id).followingAuthor, true);
    assert.deepEqual(toggleFollow(db, 'ana', 'cho', now), { following: false, followerCount: 0 });
    assert.throws(() => toggleFollow(db, 'ana', 'ana', now), InvalidCommunityPost);
    assert.throws(() => toggleFollow(db, 'nobody', 'ana', now), CommunityPostNotFound);
  });

  test('an author page counts what is really there', async () => {
    const one = await post('ana', 0);
    await post('bo', 1);
    toggleFollow(db, 'ana', 'bo', now);
    const page = clipAuthor(db, 'bo', 'ana');
    assert.equal(page.author.displayName, 'Ana');
    assert.deepEqual([page.clipCount, page.followerCount, page.followingCount, page.following, page.mine], [1, 1, 0, true, false]);
    assert.deepEqual(ids(listClips(db, 'bo', { author: 'ana' }).clips), [one.id]);
    assert.equal(clipAuthor(db, 'ana', 'ana').mine, true);
    assert.deepEqual(ids(listClips(db, 'ana', { tab: 'mine' }).clips), [one.id]);
  });
});

describe('taking a clip down', () => {
  test('only its author can delete it, and the bytes and the cover go with it', async () => {
    const made = await post('ana', 0, { cover: jpeg() });
    assert.throws(() => deleteOwnPost(db, made.id, 'bo'), CommunityPostNotFound);
    assert.equal(objects.size, 2);
    deleteOwnPost(db, made.id, 'ana');
    assert.throws(() => clipById(db, 'ana', made.id), CommunityPostNotFound);
    await drainMediaDeletions(db, { store: store() });
    assert.equal(objects.size, 0, 'nothing is left in the object store');
  });

  test('a report hides it from the person who reported, keeps it for others, and reaches the admin first', async () => {
    const bad = await post('ana', 0);
    const fine = await post('ana', 1);
    reportPost(db, bad.id, 'bo', 'danger', now);
    reportPost(db, bad.id, 'bo', 'privacy', now);
    assert.deepEqual(ids(listClips(db, 'bo').clips), [fine.id]);
    assert.deepEqual(ids(listCommunityFeed(db, 'bo')), [fine.id]);
    assert.deepEqual(ids(listClips(db, 'cho').clips), [fine.id, bad.id]);
    const [first] = adminPosts(db);
    assert.equal(first!.id, bad.id, 'a reported post is above newer ones');
    assert.equal(first!.reports, 1, 'one person is one report however often they press');
    assert.equal(first!.mediaUrl, `/community/media/${bad.id}`, 'a report cannot be judged without seeing the clip');
    assert.throws(() => reportPost(db, fine.id, 'bo', 'because', now), InvalidCommunityPost);
    assert.throws(() => reportPost(db, fine.id, 'ana', 'danger', now), InvalidCommunityPost);
  });

  test('a hidden clip is gone from every list and its bytes stop being served', async () => {
    const made = await post('ana', 0, { cover: jpeg() });
    toggleSave(db, made.id, 'bo', now);
    db.prepare('UPDATE community_posts SET hidden_at=? WHERE id=?').run(now.toISOString(), made.id);
    assert.deepEqual(listClips(db, 'bo', { tab: 'saved' }).clips, []);
    assert.equal(locateCommunityMedia(db, made.id, 'media'), null);
    assert.equal(locateCommunityMedia(db, made.id, 'cover'), null);
  });
});
