/**
 * The console with its database held the way chivargo.com holds it.
 *
 * `server.ts` hands the console a function that returns the database, because
 * a Durable Object has none until after import. Every other console test passes
 * the database itself, on plain SQLite. So from 14 November to 23 December
 * nothing saw that on Cloudflare each console action that opens a transaction
 * answered 500: approving a proof, tying a coupon, acknowledging an SOS.
 */
import { strict as assert } from 'node:assert';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';

import { openDurableDatabase, transact } from '../db.ts';
import { standInStorage } from '../do-storage-stand-in.ts';
import { hashApiKey, resolveSession, SESSION_COOKIE } from '../host-auth.ts';
import { ensureWallet } from '../wallet-service.ts';
import { consoleRoutes, __csrfFor } from './routes.ts';

const KEY = 'chv_SICHA-NGHOS-TKEYS-AMPLE';

test('a reviewer approves a proof, and the reward is paid', async () => {
  const db = openDurableDatabase(standInStorage(new DatabaseSync(':memory:')));
  const app = consoleRoutes(() => db);
  const now = new Date().toISOString();
  transact(db, () => {
    db.prepare("INSERT INTO hosts (id,name,type,api_key_hash,created_at) VALUES ('h','Host','community',?,?)").run(hashApiKey(KEY), now);
    db.prepare("INSERT INTO users (id,display_name,created_at) VALUES ('u','u',?)").run(now);
    ensureWallet(db, 'u');
    db.prepare(
      `INSERT INTO quests (id,code,name_en,name_th,where_label,duration,reward_points,reward_currency,host_id,kind,lat,lng,geofence_radius_m)
       VALUES ('q','Q','Quest','ภารกิจ','Here','45 min',150,'green','h','today',13.15,100.81,120)`,
    ).run();
    db.prepare(
      `INSERT INTO quest_progress (user_id,quest_id,stage,joined_at,arrived_at,proof_submitted_at) VALUES ('u','q','host_verification',?,?,?)`,
    ).run(now, now, now);
    db.prepare("INSERT INTO proofs (id,user_id,quest_id,photos,weight_kg,submitted_at) VALUES ('p','u','q','[]',1,?)").run(now);
  });

  const post = (path: string, fields: Record<string, string>, cookie = '') => app.request(path, {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', cookie }, body: new URLSearchParams(fields),
  });
  const signedIn = await post('/login', { key: KEY, reviewer: 'Nok' });
  const token = /chivago_host=([^;]+)/.exec(signedIn.headers.get('set-cookie') ?? '')![1]!;
  const decided = await post(
    '/decide', { csrf: __csrfFor(resolveSession(db, token)!), proofId: 'p', decision: 'approve' }, `${SESSION_COOKIE}=${token}`,
  );

  assert.equal(decided.status, 303);
  assert.equal(db.prepare("SELECT stage FROM quest_progress WHERE user_id='u'").get()!.stage, 'complete');
  assert.equal(db.prepare("SELECT green_points AS n FROM wallets WHERE user_id='u'").get()?.n, 150);
});

test('wrong sign-ins are counted there too', async () => {
  const db = openDurableDatabase(standInStorage(new DatabaseSync(':memory:')));
  const app = consoleRoutes(() => db);
  const statuses: number[] = [];
  for (let i = 0; i < 11; i += 1) {
    const res = await app.request('/login', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', 'cf-connecting-ip': '203.0.113.60' },
      body: new URLSearchParams({ key: 'chv_WRONG-WRONG-WRONG-WRONG', reviewer: 'Nok' }),
    });
    statuses.push(res.status);
  }
  assert.deepEqual(statuses, [...Array(10).fill(401), 429]);
});
