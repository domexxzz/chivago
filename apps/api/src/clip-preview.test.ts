import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { beforeEach, describe, test } from 'node:test';

import type { BlobStore } from './blob-store.ts';
import { clipInAddress, clipPreview, withClipPreview, type ClipPreview } from './clip-preview.ts';
import { deleteOwnPost } from './community-clips.ts';
import { createCommunityPost } from './community-service.ts';
import { openTestDb, type DB } from './db-node.ts';

const SITE = 'https://chivargo.com';
const PAGE = readFileSync(new URL('../../mobile/public/index.html', import.meta.url), 'utf8');

let db: DB;
let objects: Map<string, Uint8Array>;
const now = new Date('2026-12-16T04:00:00.000Z');
/** A JPEG of a given size, with just enough in it for the server to accept and clean. */
const jpeg = (width: number, height: number) => Buffer.from([
  0xff, 0xd8,
  0xff, 0xc0, 0x00, 0x0b, 0x08, height >> 8, height & 0xff, width >> 8, width & 0xff, 1, 1, 0x11, 0,
  0xff, 0xda, 0x00, 0x08, 1, 1, 0, 0, 0x3f, 0, 0x12, 0x34, 0xff, 0xd9,
]);
const webm = () => Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3, 4]);
const store = (): BlobStore => ({
  put: async (key, bytes) => { objects.set(key, new Uint8Array(bytes)); },
  get: async (key) => objects.get(key) ?? null,
  delete: async (key) => { objects.delete(key); },
});
const post = (extra: Partial<Parameters<typeof createCommunityPost>[2]> = {}) =>
  createCommunityPost(db, 'ana', { body: 'ทะเลวันนี้', media: webm(), ...extra }, now, store());

/** What a link preview reads: each tag's content, first one first. */
const tags = (html: string, name: string): string[] =>
  [...html.matchAll(new RegExp(`<meta (?:property|name)="${name}" content="([^"]*)"`, 'g'))].map((m) => m[1]!);

beforeEach(() => {
  db = openTestDb();
  objects = new Map();
  db.prepare('INSERT INTO users(id,display_name,created_at) VALUES(?,?,?)').run('ana', 'Ana', now.toISOString());
  db.prepare(`INSERT INTO places(id,name_en,name_th,short,layer,lat,lng,meta,blurb_en,blurb_th,
      safety_label_en,safety_label_th,crowd_density,aqi,safety_index,walkability)
    VALUES('tham-phang','Tham Phang Beach','หาดถ้ำพัง','','beach',13.1454,100.8068,'','','','','',0,0,0,0)`).run();
});

describe('which address is a clip', () => {
  const at = (path: string) => clipInAddress(new URL(path, SITE));
  test('the one the app shares, and no other', () => {
    assert.equal(at('/?clip=3f2a-91'), '3f2a-91');
    assert.equal(at('/?utm_source=line&clip=3f2a-91'), '3f2a-91');
    for (const other of ['/', '/?clip=', '/?clip=UPPER', '/?clip=a"b', `/?clip=${'a'.repeat(65)}`, '/th/?clip=a', '/?screen=map']) {
      assert.equal(at(other), null, other);
    }
  });
});

describe('what a clip shows outside the app', () => {
  test('a video: its cover with its size, who made it, where', async () => {
    const made = await post({ cover: jpeg(720, 1280), placeId: 'tham-phang' });
    assert.deepEqual(await clipPreview(db, made.id, store()), {
      id: made.id, author: 'Ana', place: 'หาดถ้ำพัง',
      image: { path: `/community/media/${made.id}/cover`, width: 720, height: 1280 },
    });
  });

  test('a photo is its own cover, and no place is no place', async () => {
    const made = await post({ media: jpeg(1080, 810) });
    assert.deepEqual(await clipPreview(db, made.id, store()), {
      id: made.id, author: 'Ana', place: null,
      image: { path: `/community/media/${made.id}`, width: 1080, height: 810 },
    });
  });

  test('a video with no cover, or a cover the store has lost, has no picture', async () => {
    assert.equal((await clipPreview(db, (await post()).id, store()))?.image, null);
    const lost = await post({ cover: jpeg(720, 1280) });
    objects.clear();
    assert.equal((await clipPreview(db, lost.id, store()))?.image, null);
  });

  test('a store that fails costs the size and not the preview', async () => {
    const made = await post({ cover: jpeg(720, 1280) });
    const broken: BlobStore = { ...store(), get: async () => { throw new Error('R2 is away'); } };
    assert.deepEqual((await clipPreview(db, made.id, broken))?.image, {
      path: `/community/media/${made.id}/cover`, width: null, height: null,
    });
  });

  test('nothing once it is hidden or deleted, for words alone, or for an id nobody has', async () => {
    const hidden = await post({ cover: jpeg(720, 1280) });
    db.prepare('UPDATE community_posts SET hidden_at=? WHERE id=?').run(now.toISOString(), hidden.id);
    const gone = await post({ cover: jpeg(720, 1280) });
    deleteOwnPost(db, gone.id, 'ana');
    const words = await createCommunityPost(db, 'ana', { body: 'only words' }, now, store());
    for (const id of [hidden.id, gone.id, words.id, 'nobody']) assert.equal(await clipPreview(db, id, store()), null, id);
  });

  test('a place an admin hid is not named', async () => {
    const made = await post({ placeId: 'tham-phang' });
    db.prepare("UPDATE places SET admin_hidden_at=? WHERE id='tham-phang'").run(now.toISOString());
    assert.equal((await clipPreview(db, made.id, store()))?.place, null);
  });
});

describe('the page a shared link opens', () => {
  const clip: ClipPreview = {
    id: '3f2a-91', author: 'Ana', place: 'หาดถ้ำพัง',
    image: { path: '/community/media/3f2a-91/cover', width: 720, height: 1280 },
  };

  test('the app’s own page carries the site’s card, whole and once', () => {
    assert.deepEqual(tags(PAGE, 'og:image'), [`${SITE}/th/img/og.jpg`]);
    assert.deepEqual([tags(PAGE, 'og:image:width'), tags(PAGE, 'og:image:height')], [['1200'], ['630']]);
    assert.equal(tags(PAGE, 'og:title').length, 1);
    assert.equal(tags(PAGE, 'og:description').length, 1);
    // Every screen is a query on this page, and a Facebook post goes where og:url says.
    assert.deepEqual(tags(PAGE, 'og:url'), []);
  });

  test('a clip’s card takes its place, with addresses a server elsewhere can fetch', () => {
    const html = withClipPreview(PAGE, clip, SITE);
    assert.deepEqual(tags(html, 'og:title'), ['Ana · หาดถ้ำพัง']);
    assert.deepEqual(tags(html, 'og:image'), [`${SITE}/community/media/3f2a-91/cover`]);
    assert.deepEqual([tags(html, 'og:image:width'), tags(html, 'og:image:height')], [['720'], ['1280']]);
    assert.deepEqual(tags(html, 'og:url'), [`${SITE}/?clip=3f2a-91`]);
    assert.equal(tags(html, 'og:description').length, 1);
  });

  test('nothing else on the page moves', () => {
    const outside = (html: string) => html.replace(/<!-- share-card -->[\s\S]*<!-- \/share-card -->/, '');
    assert.notEqual(outside(PAGE), PAGE);
    assert.equal(outside(withClipPreview(PAGE, clip, SITE)), outside(PAGE));
  });

  test('with no picture it keeps the site’s, and with no size it claims none', () => {
    const bare = withClipPreview(PAGE, { ...clip, place: null, image: null }, SITE);
    assert.deepEqual(tags(bare, 'og:title'), ['Ana · ChivarGo']);
    assert.deepEqual(tags(bare, 'og:image'), [`${SITE}/th/img/og.jpg`]);
    assert.deepEqual(tags(bare, 'og:image:width'), ['1200']);
    const unsized = withClipPreview(PAGE, { ...clip, image: { ...clip.image!, width: null, height: null } }, SITE);
    assert.deepEqual(tags(unsized, 'og:image:width'), []);
  });

  test('a name is text, whatever is in it', () => {
    const html = withClipPreview(PAGE, { ...clip, author: `"><script>alert(1)</script>$&$'` }, SITE);
    assert.ok(!html.includes('<script>alert(1)'));
    assert.deepEqual(tags(html, 'og:title'), ['&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;$&amp;$&#39; · หาดถ้ำพัง']);
  });

  test('a page without the marks is left as it is', () => {
    assert.equal(withClipPreview('<html><head></head></html>', clip, SITE), '<html><head></head></html>');
  });
});
