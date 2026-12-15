import { strict as assert } from 'node:assert';
import { beforeEach, describe, test } from 'node:test';

import { openTestDb, type DB } from './db-node.ts';
import type { BlobStore } from './blob-store.ts';
import {
  InvalidCommunityMedia, InvalidCommunityPost, addCommunityComment, communityMediaMime,
  createCommunityPost, listCommunityFeed, readCommunityMedia, recordCommunityShare, toggleCommunityLike,
} from './community-service.ts';

let db: DB;
const now = new Date('2026-11-13T04:00:00.000Z');
/** A whole JPEG, as small as one gets: a scan header, two bytes of picture, the end. */
const SCAN = [0xff, 0xda, 0x00, 0x08, 1, 1, 0, 0, 0x3f, 0, 0x12, 0x34, 0xff, 0xd9];
const jpeg = () => Buffer.from([0xff, 0xd8, ...SCAN]);
/** The same picture as a phone hands it over, with the position written in. */
const located = () => {
  const exif = Buffer.from('Exif\0\0GPS-13.16N-100.81E');
  return Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0x00, exif.length + 2]), exif, Buffer.from(SCAN),
  ]);
};

/*
  A store in memory. Passed explicitly so a test never writes into the uploads
  directory, and so the assertions below can look at what was stored rather
  than trusting that something was.
*/
let objects: Map<string, Uint8Array>;
const store = (): BlobStore => ({
  put: async (key, bytes) => { objects.set(key, new Uint8Array(bytes)); },
  get: async (key) => objects.get(key) ?? null,
  delete: async (key) => { objects.delete(key); },
});

beforeEach(() => {
  db = openTestDb();
  objects = new Map();
  for (const [id, name] of [['ana', 'Ana'], ['bo', 'Bo']]) {
    db.prepare('INSERT INTO users(id,display_name,created_at) VALUES(?,?,?)').run(id, name, now.toISOString());
  }
});

describe('community posts', () => {
  test('lists real authors, text and media newest first', async () => {
    const first = await createCommunityPost(db, 'ana', { body: 'Hello island' }, now, store());
    const second = await createCommunityPost(db, 'bo', { body: '', media: jpeg() }, new Date(now.getTime() + 1000), store());
    const feed = listCommunityFeed(db, 'ana');
    assert.deepEqual(feed.map((p) => p.id), [second.id, first.id]);
    assert.equal(feed[1]?.author.displayName, 'Ana');
    assert.equal(feed[0]?.media?.kind, 'image');
    assert.deepEqual(Buffer.from((await readCommunityMedia(db, second.id, store()))!.bytes), jpeg());
  });

  /*
    THE POINT OF THE MOVE. A post may carry 25 MB and travellers write posts,
    so this was the fastest way the one Durable Object could reach its 10 GB
    ceiling - and SQLITE_FULL stops every write on the island, the SOS alert
    included. The bytes must be in the object store and NOT in the row.
  */
  test('the photograph goes to the object store, not into the row', async () => {
    const post = await createCommunityPost(db, 'bo', { body: '', media: jpeg() }, now, store());
    const stored = db.prepare(
      'SELECT media_storage_key AS key, length(media_bytes) AS size FROM community_posts WHERE id=?',
    ).get(post.id) as { key: string | null; size: number };
    assert.equal(stored.key, `community-media/${post.id}`);
    assert.equal(stored.size, 0, 'image bytes are still in the database');
    assert.deepEqual(Buffer.from(objects.get(stored.key!)!), jpeg());
  });

  /*
    A post written before the move holds its bytes and no key. It must keep
    serving until `migrateLegacyMedia` reaches it, or every photograph posted
    before the deploy becomes a 404.
  */
  test('a post from before the move still serves from the database', async () => {
    db.prepare(`INSERT INTO community_posts
      (id,author_id,body,media_mime,media_bytes,share_count,created_at,updated_at)
      VALUES ('legacy-1','ana','',?,?,0,?,?)`).run('image/jpeg', jpeg(), now.toISOString(), now.toISOString());
    const media = await readCommunityMedia(db, 'legacy-1', store());
    assert.ok(media, 'a post from before the move lost its photograph');
    assert.deepEqual(Buffer.from(media.bytes), jpeg());
    assert.equal(objects.size, 0, 'reading should not write to the store');
  });

  test('a text-only post stores nothing and has no key', async () => {
    const post = await createCommunityPost(db, 'ana', { body: 'Just words' }, now, store());
    const stored = db.prepare(
      'SELECT media_storage_key AS key, media_bytes AS bytes FROM community_posts WHERE id=?',
    ).get(post.id) as { key: string | null; bytes: Uint8Array | null };
    assert.equal(stored.key, null);
    assert.equal(stored.bytes, null, 'a post with no media must not look like a moved one');
    assert.equal(objects.size, 0);
    assert.equal(await readCommunityMedia(db, post.id, store()), null);
  });

  test('where a photograph was taken is gone before it is stored', async () => {
    const post = await createCommunityPost(db, 'bo', { body: '', media: located() }, now, store());
    const media = await readCommunityMedia(db, post.id, store());
    assert.ok(!Buffer.from(media!.bytes).includes('GPS-'), 'the position was published');
    assert.deepEqual(Buffer.from(media!.bytes), jpeg(), 'and the picture itself is unchanged');
  });

  test('a photograph that cannot be read is refused, never published unchecked', async () => {
    const broken = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(24, 1)]);
    await assert.rejects(
      () => createCommunityPost(db, 'bo', { body: '', media: broken }, now, store()), InvalidCommunityMedia,
    );
    assert.equal(objects.size, 0);
  });

  test('a row naming an object the store does not have answers nothing', async () => {
    const post = await createCommunityPost(db, 'bo', { body: '', media: jpeg() }, now, store());
    objects.clear();
    assert.equal(await readCommunityMedia(db, post.id, store()), null);
  });

  test('requires words or media and verifies bytes instead of trusting a filename', async () => {
    await assert.rejects(
      () => createCommunityPost(db, 'ana', { body: '   ' }, now, store()), InvalidCommunityPost,
    );
    assert.equal(communityMediaMime(jpeg()), 'image/jpeg');
    assert.throws(() => communityMediaMime(Buffer.from('%PDF')), InvalidCommunityMedia);
  });
});

describe('community conversations', () => {
  test('likes toggle once per person, comments retain authors, and shares are counted', async () => {
    const post = await createCommunityPost(db, 'ana', { body: 'Low tide walk' }, now, store());
    assert.deepEqual(toggleCommunityLike(db, post.id, 'bo', now), { liked: true, likeCount: 1 });
    assert.deepEqual(toggleCommunityLike(db, post.id, 'bo', now), { liked: false, likeCount: 0 });
    addCommunityComment(db, post.id, 'bo', 'Looks lovely', now);
    assert.equal(recordCommunityShare(db, post.id), 1);
    const refreshed = listCommunityFeed(db, 'ana')[0]!;
    assert.equal(refreshed.comments[0]?.author.displayName, 'Bo');
    assert.equal(refreshed.commentCount, 1);
    assert.equal(refreshed.shareCount, 1);
  });
});
