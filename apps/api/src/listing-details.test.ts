import { strict as assert } from 'node:assert';
import { test, describe, beforeEach } from 'node:test';

import { openTestDb, type DB } from './db-node.ts';
import type { BlobStore } from './blob-store.ts';
import { addListing, listingCards, listingsOf } from './inquiry-service.ts';
import {
  readListingPhoto, removeListingPhoto, setListingDetails, setListingPhoto,
} from './listing-details.ts';
import { UnsupportedUpload } from './uploads.ts';

/**
 * What an operator says about a listing beyond its title and price: one
 * photograph, how long it takes, when it leaves, what comes with it and how
 * many it takes. UX review item 4: a boat trip was a compass icon on grey.
 *
 * What carries weight: every fact is the operator's own or absent (nothing is
 * filled in for them), each is checked where it is written, a photograph is
 * judged by its bytes and not its name, a replaced or removed photograph is
 * queued for deletion rather than left in the bucket, and nobody edits a
 * listing that is not theirs.
 */

let db: DB;
let objects: Map<string, Uint8Array>;
let store: BlobStore;
const NOW = new Date('2026-10-01T03:00:00.000Z');
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const boat = () => addListing(db, {
  operatorId: 'op-boat', kind: 'tour', titleEn: 'Longtail to Koh Taen', titleTh: 'เรือหางยาวไปเกาะแตน',
  whereLabel: 'Thong Krut pier', licenceNo: '31/01234',
}, NOW);

const facts = (over: Record<string, unknown> = {}) => ({
  durationMinutes: 240, departsAt: '08:00', includesEn: 'Snorkel gear', includesTh: 'อุปกรณ์ดำน้ำตื้น',
  maxParty: 8, ...over,
});

const card = (id: string) => listingCards(db).find((l) => l.id === id)!;
const queued = () => (db.prepare('SELECT key FROM media_deletions ORDER BY key').all() as { key: string }[])
  .map((r) => r.key);

beforeEach(() => {
  db = openTestDb();
  db.prepare("INSERT INTO hosts (id,name,type) VALUES ('op-boat','Thong Krut Boat Co-op','company')").run();
  db.prepare("INSERT INTO hosts (id,name,type) VALUES ('op-other','Someone Else','company')").run();
  objects = new Map();
  store = {
    async put(key, bytes) { objects.set(key, new Uint8Array(bytes)); },
    async get(key) { return objects.get(key) ?? null; },
    async delete(key) { objects.delete(key); },
  };
});

describe('the facts on a listing', () => {
  test('A NEW LISTING STATES NONE OF THEM: NOTHING IS FILLED IN', () => {
    const l = card(boat().id);
    assert.equal(l.photoUrl, null);
    assert.equal(l.durationMinutes, null);
    assert.equal(l.departsAt, null);
    assert.equal(l.includes, null);
    assert.equal(l.maxParty, null);
  });

  test('an operator states them, and the traveller’s card carries them', () => {
    const { id } = boat();
    setListingDetails(db, 'op-boat', id, facts());
    const l = card(id);
    assert.equal(l.durationMinutes, 240);
    assert.equal(l.departsAt, '08:00');
    assert.deepEqual(l.includes, { en: 'Snorkel gear', th: 'อุปกรณ์ดำน้ำตื้น' });
    assert.equal(l.maxParty, 8);
    assert.equal(listingsOf(db, 'op-boat')[0]!.durationMinutes, 240, 'the operator sees what they said');
  });

  test('saying nothing again clears what was said', () => {
    const { id } = boat();
    setListingDetails(db, 'op-boat', id, facts());
    setListingDetails(db, 'op-boat', id, {
      durationMinutes: null, departsAt: null, includesEn: '', includesTh: '  ', maxParty: null,
    });
    const l = card(id);
    assert.deepEqual([l.durationMinutes, l.departsAt, l.includes, l.maxParty], [null, null, null, null]);
  });

  test('each is checked where it is written, with a sentence', () => {
    const { id } = boat();
    const refuse = (over: Record<string, unknown>, said: RegExp) =>
      assert.throws(() => setListingDetails(db, 'op-boat', id, facts(over)), said);
    refuse({ durationMinutes: 10 }, /between 15 minutes and 24 hours/);
    refuse({ durationMinutes: 24 * 60 + 1 }, /between 15 minutes and 24 hours/);
    refuse({ durationMinutes: 90.5 }, /between 15 minutes and 24 hours/);
    refuse({ departsAt: '8am' }, /24-hour time/);
    refuse({ includesTh: '' }, /both languages/);
    refuse({ includesEn: 'x'.repeat(81) }, /80 characters/);
    refuse({ maxParty: 0 }, /between 1 and 200/);
    refuse({ maxParty: 201 }, /between 1 and 200/);
    assert.equal(card(id).durationMinutes, null, 'a refused write leaves nothing behind');
  });

  test('NOBODY STATES FACTS ABOUT SOMEBODY ELSE’S LISTING', () => {
    const { id } = boat();
    assert.throws(() => setListingDetails(db, 'op-other', id, facts()), /not your listing/);
  });
});

describe('the photograph on a listing', () => {
  test('it is stored by its bytes and served from a public address on the card', async () => {
    const { id } = boat();
    const url = await setListingPhoto(db, 'op-boat', id, JPEG, store);
    assert.match(url, /^\/listing-media\/[0-9a-f-]{36}\.jpg$/);
    assert.equal(card(id).photoUrl, url);
    const served = await readListingPhoto(db, url.split('/').pop()!, store);
    assert.equal(served?.mime, 'image/jpeg');
    assert.deepEqual(served?.bytes, new Uint8Array(JPEG));
  });

  test('A FILE THAT IS NOT A PHOTOGRAPH IS REFUSED, WHATEVER IT IS CALLED', async () => {
    const { id } = boat();
    await assert.rejects(setListingPhoto(db, 'op-boat', id, Buffer.from('<svg/>'), store), UnsupportedUpload);
    assert.equal(card(id).photoUrl, null);
    assert.equal(objects.size, 0);
  });

  test('A REPLACED PHOTOGRAPH IS QUEUED FOR DELETION, NOT LEFT IN THE BUCKET', async () => {
    const { id } = boat();
    const first = await setListingPhoto(db, 'op-boat', id, JPEG, store);
    const second = await setListingPhoto(db, 'op-boat', id, PNG, store);
    assert.notEqual(first, second);
    assert.match(second, /\.png$/);
    assert.equal(queued().length, 1);
    assert.match(queued()[0]!, new RegExp(`${first.split('/').pop()!.replace('.', '\\.')}$`));
    assert.equal(await readListingPhoto(db, first.split('/').pop()!, store), null, 'the old address serves nothing');
  });

  test('and so is a removed one', async () => {
    const { id } = boat();
    await setListingPhoto(db, 'op-boat', id, JPEG, store);
    removeListingPhoto(db, 'op-boat', id);
    assert.equal(card(id).photoUrl, null);
    assert.equal(queued().length, 1);
  });

  test('NOBODY PUTS A PHOTOGRAPH ON SOMEBODY ELSE’S LISTING', async () => {
    const { id } = boat();
    await assert.rejects(setListingPhoto(db, 'op-other', id, JPEG, store), /not your listing/);
    assert.equal(objects.size, 0, 'nothing was stored for a refused write');
    assert.throws(() => removeListingPhoto(db, 'op-other', id), /not your listing/);
  });

  test('only a file some listing holds is served', async () => {
    assert.equal(await readListingPhoto(db, '../../secret.jpg', store), null);
    assert.equal(await readListingPhoto(db, '00000000-0000-0000-0000-000000000000.jpg', store), null);
  });
});

describe('a stay with no photograph of its own', () => {
  const publishedStay = (photoUrl: string) => {
    const l = addListing(db, {
      operatorId: 'op-boat', kind: 'stay', titleEn: 'Sichang House', titleTh: 'บ้านสีชัง', whereLabel: 'Tha Lang',
    }, NOW);
    const at = NOW.toISOString();
    db.prepare(`INSERT INTO accommodation_properties
      (id, operator_id, listing_id, status, name_th, name_en, property_type, created_at, updated_at, published_at)
      VALUES ('prop-1','op-boat',?,'published','บ้านสีชัง','Sichang House','guesthouse',?,?,?)`).run(l.id, at, at, at);
    db.prepare(`INSERT INTO accommodation_property_photos (id, property_id, source_url, category, alt_text, sort_order)
      VALUES ('ph-2','prop-1','https://example.com/second.jpg','other','',1),
             ('ph-1','prop-1',?,'exterior','',0)`).run(photoUrl);
    return l;
  };

  test('shows the property’s first photograph, which the operator already put up', () => {
    const l = publishedStay('https://example.com/front.jpg');
    assert.equal(card(l.id).photoUrl, 'https://example.com/front.jpg');
  });

  test('but its own photograph comes first', async () => {
    const l = publishedStay('https://example.com/front.jpg');
    const own = await setListingPhoto(db, 'op-boat', l.id, JPEG, store);
    assert.equal(card(l.id).photoUrl, own);
  });
});
