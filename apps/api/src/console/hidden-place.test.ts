/**
 * Hiding or editing a place from the console, and what a traveller sees next.
 *
 * `server.ts` hands the console a function that returns the database, so the
 * console holds a forwarding Proxy and not the handle `/places` reads with.
 * The place list is kept a minute per handle, and clearing it through the
 * Proxy used to clear nothing: a hidden place stayed in the app for the rest
 * of the minute.
 */
import { strict as assert } from 'node:assert';
import { beforeEach, test } from 'node:test';

import { openTestDb, type DB } from '../db-node.ts';
import { hashApiKey, resolveSession, SESSION_COOKIE } from '../host-auth.ts';
import { listScoredPlaces } from '../repo.ts';
import type { AirReading } from '../air.ts';
import { consoleRoutes, __csrfFor } from './routes.ts';

const KEY = 'chv_PLACE-PLACF-PLACG-PLACH';
const NOW = Date.parse('2026-12-23T03:00:00.000Z');

let db: DB;
let submit: (path: string, fields: Record<string, string>) => Promise<Response>;

const air = async (_db: unknown, _lat: number, _lng: number, aqi: number): Promise<AirReading> =>
  ({ aqi, pm25: null, provenance: 'live', source: 'test', observedAt: new Date(NOW).toISOString() });
/** Always the same instant, so only clearing the list can change the answer. */
const pier = async () => (await listScoredPlaces(db, 'u', undefined, { now: NOW, air })).find((p) => p.id === 'pier');

beforeEach(async () => {
  db = openTestDb();
  const app = consoleRoutes(() => db);
  const now = new Date().toISOString();
  db.prepare("INSERT INTO hosts (id,name,type,role,api_key_hash,created_at) VALUES ('team','Team','platform','admin',?,?)")
    .run(hashApiKey(KEY), now);
  db.prepare("INSERT INTO users (id,display_name,created_at) VALUES ('u','u',?)").run(now);
  db.prepare(`INSERT INTO places (id,name_en,name_th,short,layer,province,lat,lng,meta,blurb_en,blurb_th,tags,
    safety_label_en,safety_label_th,crowd_density,aqi,safety_index,walkability)
    VALUES ('pier','Pier','ท่าเรือ','Pier','culture','Chonburi',13.15,100.81,'m','b','b','[]','safe','safe',0,40,80,70)`).run();

  const post = (path: string, fields: Record<string, string>, cookie = '') => app.request(path, {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', cookie }, body: new URLSearchParams(fields),
  });
  const signedIn = await post('/login', { key: KEY, reviewer: 'Nok', username: 'team' });
  const token = /chivago_host=([^;]+)/.exec(signedIn.headers.get('set-cookie') ?? '')![1]!;
  const csrf = __csrfFor(resolveSession(db, token)!);
  submit = async (path, fields) => post(path, { csrf, ...fields }, `${SESSION_COOKIE}=${token}`);
});

test('a place the team hides is gone from the next read, and comes back when shown again', async () => {
  assert.ok(await pier());
  assert.equal((await submit('/admin/places/pier/visibility', { hidden: '1' })).status, 303);
  assert.equal(await pier(), undefined);
  assert.equal((await submit('/admin/places/pier/visibility', { hidden: '0' })).status, 303);
  assert.ok(await pier());
});

test('a new name is on the next read', async () => {
  assert.equal((await pier())?.name.en, 'Pier');
  const saved = await submit('/admin/places', {
    id: 'pier', nameEn: 'Old Pier', nameTh: 'ท่าเรือเก่า', layer: 'culture', province: 'Chonburi', lat: '13.15', lng: '100.81',
  });
  assert.equal(saved.status, 303);
  assert.equal((await pier())?.name.en, 'Old Pier');
});
