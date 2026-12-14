import { strict as assert } from 'node:assert';
import { test, describe, beforeEach, afterEach } from 'node:test';

import { openTestDb, type DB } from '../db-node.ts';
import { hashApiKey, resolveSession, SESSION_COOKIE } from '../host-auth.ts';
import { setBlobStore } from '../blob-store.ts';
import { addListing } from '../inquiry-service.ts';
import { consoleRoutes, __csrfFor } from './routes.ts';

/**
 * `/console/listings`: where an operator says what a traveller reads about a
 * tour before asking - one photograph and a few facts (UX review item 4).
 *
 * The rules are proved in listing-details.test.ts. This proves the wiring an
 * operator meets: the page is theirs, a photograph arrives as a multipart
 * upload, a refused field comes back as a sentence, and nobody reaches
 * somebody else's listing through the id in a path.
 */

let db: DB;
let app: ReturnType<typeof consoleRoutes>;
let objects: Map<string, Uint8Array>;

const OP_KEY = 'chv_OPERA-OPERB-OPERC-OPERD';
const OTHER_KEY = 'chv_OTHRA-OTHRB-OTHRC-OTHRD';
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);

beforeEach(() => {
  db = openTestDb();
  app = consoleRoutes(db);
  const now = new Date().toISOString();
  const host = db.prepare('INSERT INTO hosts (id,name,type,api_key_hash,created_at) VALUES (?,?,?,?,?)');
  host.run('op-boat', 'Thong Krut Boat Co-op', 'operator', hashApiKey(OP_KEY), now);
  host.run('op-other', 'Someone Else', 'operator', hashApiKey(OTHER_KEY), now);
  objects = new Map();
  setBlobStore({
    async put(key, bytes) { objects.set(key, new Uint8Array(bytes)); },
    async get(key) { return objects.get(key) ?? null; },
    async delete(key) { objects.delete(key); },
  });
});

afterEach(() => setBlobStore(null));

async function signIn(key: string): Promise<string> {
  const res = await app.request('/login', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ key, reviewer: 'Nok' }),
  });
  const token = /chivago_host=([^;]+)/.exec(res.headers.get('set-cookie') ?? '')?.[1];
  assert.ok(token, `login failed: ${res.status}`);
  return token;
}

const withCookie = (token: string) => ({ cookie: `${SESSION_COOKIE}=${token}` });
const csrf = (token: string) => __csrfFor(resolveSession(db, token)!);
const page = async (token: string) => (await app.request('/listings', { headers: withCookie(token) })).text();
const post = (token: string, path: string, fields: Record<string, string>) => app.request(path, {
  method: 'POST',
  headers: { ...withCookie(token), 'content-type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({ csrf: csrf(token), ...fields }),
});
const upload = (token: string, path: string, fields: Record<string, string>, file?: Uint8Array<ArrayBuffer>) => {
  const form = new FormData();
  form.set('csrf', csrf(token));
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  if (file) form.set('photoFile', new File([file], 'boat.jpg', { type: 'image/jpeg' }));
  return app.request(path, { method: 'POST', headers: withCookie(token), body: form });
};
const boat = () => addListing(db, {
  operatorId: 'op-boat', kind: 'tour', titleEn: 'Longtail to Koh Taen', titleTh: 'เรือหางยาวไปเกาะแตน',
  whereLabel: 'Thong Krut pier', licenceNo: '31/01234',
});
const where = (res: Response) => decodeURIComponent(res.headers.get('location') ?? '');
const stored = (id: string) => db.prepare(
  'SELECT photo_key, duration_minutes, departs_at, includes_en, includes_th, max_party FROM listings WHERE id = ?',
).get(id) as Record<string, unknown>;

describe('the page', () => {
  test('an operator reaches it from its own nav, and a new tour says it states nothing yet', async () => {
    boat();
    const op = await signIn(OP_KEY);
    const html = await page(op);
    assert.match(html, /href="\/console\/listings" class="on"/);
    assert.match(html, /เรือหางยาวไปเกาะแตน/);
    assert.match(html, /31\/01234 · ตามที่คุณระบุ/);
    assert.match(html, /ยังไม่ได้ระบุรายละเอียด/);
    assert.match(html, /ยังไม่มีรูป/);
  });

  test('adding a listing lands on its card, where the photograph and facts go next', async () => {
    const op = await signIn(OP_KEY);
    const res = await post(op, '/listings', {
      kind: 'tour', titleEn: 'Longtail to Koh Taen', titleTh: 'เรือหางยาวไปเกาะแตน',
      whereLabel: 'Thong Krut pier', licenceNo: '31/01234', fromTHB: '',
    });
    assert.equal(res.status, 303);
    const id = (db.prepare("SELECT id FROM listings WHERE operator_id = 'op-boat'").get() as { id: string }).id;
    assert.equal(res.headers.get('location'), `/console/listings#listing-${id}`);
  });

  test('A STAY IS LEFT TO THE ACCOMMODATION WORKSPACE, WHICH ALREADY HOLDS ITS PHOTOGRAPHS', async () => {
    addListing(db, { operatorId: 'op-boat', kind: 'stay', titleEn: 'Sichang House', titleTh: 'บ้านสีชัง', whereLabel: 'Tha Lang' });
    const op = await signIn(OP_KEY);
    const html = await page(op);
    assert.doesNotMatch(html, /บ้านสีชัง/);
    assert.match(html, /href="\/console\/accommodations"/);
  });

  test('the inquiries page no longer carries the listings it hid', async () => {
    boat();
    const op = await signIn(OP_KEY);
    const html = await (await app.request('/inquiries', { headers: withCookie(op) })).text();
    assert.doesNotMatch(html, /id="listings"/);
    assert.match(html, /href="\/console\/listings"/, 'the nav still leads there');
  });
});

describe('saying what a traveller reads', () => {
  test('the facts are saved and shown as the app will show them', async () => {
    const { id } = boat();
    const op = await signIn(OP_KEY);
    const res = await upload(op, `/listings/${id}/details`, {
      durationHours: '4', durationMinutes: '', departsAt: '08:00',
      includesEn: 'Snorkel gear', includesTh: 'อุปกรณ์ดำน้ำตื้น', maxParty: '8',
    });
    assert.equal(res.status, 303);
    assert.equal(res.headers.get('location'), `/console/listings#listing-${id}`);
    assert.deepEqual(
      { ...stored(id) },
      { photo_key: null, duration_minutes: 240, departs_at: '08:00', includes_en: 'Snorkel gear', includes_th: 'อุปกรณ์ดำน้ำตื้น', max_party: 8 },
    );
    const html = await page(op);
    for (const chip of ['4 ชม.', 'ออก 08:00', 'อุปกรณ์ดำน้ำตื้น', 'สูงสุด 8 คน']) assert.match(html, new RegExp(`<li>${chip}</li>`));
    assert.match(html, /name="durationHours"[^>]*value="4"/, 'the form shows what was said');
    assert.match(html, /name="durationMinutes"[^>]*value=""/, 'a zero part reads as empty, not 0');
  });

  test('A REFUSED FIELD COMES BACK AS A SENTENCE, AND NOTHING IS WRITTEN', async () => {
    const { id } = boat();
    const op = await signIn(OP_KEY);
    for (const [fields, said] of [
      [{ durationHours: '1', durationMinutes: '75' }, /between 15 minutes and 24 hours/],
      [{ durationHours: '-1', durationMinutes: '90' }, /between 15 minutes and 24 hours/],
      [{ departsAt: '8am' }, /24-hour time/],
      [{ includesEn: 'Lunch', includesTh: '' }, /both languages/],
      [{ maxParty: '0' }, /between 1 and 200/],
    ] as const) {
      const res = await upload(op, `/listings/${id}/details`, fields);
      assert.match(where(res), said, JSON.stringify(fields));
    }
    assert.deepEqual(Object.values(stored(id)), [null, null, null, null, null, null]);
  });

  test('a photograph arrives as an upload and the card shows it', async () => {
    const { id } = boat();
    const op = await signIn(OP_KEY);
    const res = await upload(op, `/listings/${id}/details`, {}, JPEG);
    assert.doesNotMatch(where(res), /error=/);
    const key = stored(id).photo_key as string;
    assert.match(key, /^listing-photos\/.+\.jpg$/);
    assert.deepEqual(objects.get(key), JPEG);
    assert.match(await page(op), /<img class="listing-photo" src="\/listing-media\/[0-9a-f-]{36}\.jpg"/);
  });

  test('A FILE THAT IS NOT A PHOTOGRAPH IS REFUSED, BUT THE FACTS BESIDE IT ARE KEPT', async () => {
    const { id } = boat();
    const op = await signIn(OP_KEY);
    const res = await upload(op, `/listings/${id}/details`, { maxParty: '6' }, new TextEncoder().encode('<svg/>'));
    assert.match(where(res), /Only JPEG, PNG and WebP/);
    assert.equal(stored(id).photo_key, null);
    assert.equal(stored(id).max_party, 6);
    assert.equal(objects.size, 0);
  });

  test('taking the photograph down queues its bytes for deletion', async () => {
    const { id } = boat();
    const op = await signIn(OP_KEY);
    await upload(op, `/listings/${id}/details`, {}, JPEG);
    const key = stored(id).photo_key as string;
    await upload(op, `/listings/${id}/details`, { removePhoto: '1' });
    assert.equal(stored(id).photo_key, null);
    const queued = db.prepare('SELECT key FROM media_deletions').all() as { key: string }[];
    assert.deepEqual(queued.map((r) => r.key), [key]);
  });
});

describe('somebody else’s listing', () => {
  test('NOBODY SAVES FACTS OR A PHOTOGRAPH ON A LISTING THAT IS NOT THEIRS', async () => {
    const { id } = boat();
    const other = await signIn(OTHER_KEY);
    const res = await upload(other, `/listings/${id}/details`, { maxParty: '99' }, JPEG);
    assert.match(where(res), /not your listing/);
    assert.deepEqual(Object.values(stored(id)), [null, null, null, null, null, null]);
    assert.equal(objects.size, 0, 'nothing was stored for a refused write');
    assert.doesNotMatch(await page(other), /เรือหางยาวไปเกาะแตน/, 'and they do not see it');
  });

  test('a form without the session’s token is refused', async () => {
    const { id } = boat();
    const op = await signIn(OP_KEY);
    const form = new FormData();
    form.set('maxParty', '8');
    const res = await app.request(`/listings/${id}/details`, { method: 'POST', headers: withCookie(op), body: form });
    assert.equal(res.status, 403);
    assert.equal(stored(id).max_party, null);
  });
});
