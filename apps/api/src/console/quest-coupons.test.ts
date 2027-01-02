/** The page where the team ties a quest to a shop's reward: who may open it, what it refuses, what it says. */
import { strict as assert } from 'node:assert';
import { beforeEach, describe, test } from 'node:test';

import { openTestDb, type DB } from '../db-node.ts';
import { hashApiKey, resolveSession, SESSION_COOKIE } from '../host-auth.ts';
import { questCouponsFor } from '../quest-coupon-service.ts';
import { consoleRoutes, __csrfFor } from './routes.ts';

let db: DB;
let app: ReturnType<typeof consoleRoutes>;
const questId = 'q-sg-trash-hero';
const KEY = { team: 'chv_TEAMA-TEAMB-TEAMC-TEAMD', host: 'chv_HOSTA-HOSTB-HOSTC-HOSTD' };
const NOW = new Date().toISOString();

beforeEach(() => {
  db = openTestDb();
  app = consoleRoutes(db);
  const add = (id: string, role: string, key: string) =>
    db.prepare('INSERT INTO hosts (id,name,type,role,api_key_hash,created_at) VALUES (?,?,?,?,?,?)')
      .run(id, id, 'community', role, hashApiKey(key), NOW);
  add('h-team', 'moderator', KEY.team);
  add('h-plain', 'host', KEY.host);
  db.prepare("INSERT INTO users(id,display_name,created_at) VALUES('owner','Owner',?)").run(NOW);
  db.prepare(`INSERT INTO local_shops(id,owner_id,name,category,area_key,lat,lng,active,created_at,updated_at)
    VALUES('shop1','owner','Bird''s <Cafe>','ร้านอาหาร','koh-sichang',13.16,100.81,1,?,?)`).run(NOW, NOW);
  db.prepare(`INSERT INTO offers(id,category,name,merchant,merchant_short,cost_points,currency,available,value_thb,shop_id)
    VALUES('r1','local','Iced coffee','Bird','Bird',100,'trip',1,45,'shop1')`).run();
  db.prepare(`INSERT INTO quests(id,code,name_en,name_th,where_label,duration,reward_points,reward_currency,host_id,kind,lat,lng,geofence_radius_m)
    VALUES(?,'SG-03','Trash Hero','ฮีโร่เก็บขยะ','Beach','1h',0,'trip','h-team','today',13.15,100.8,100)`).run(questId);
});

async function signIn(key: string): Promise<string> {
  const res = await app.request('/login', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ key, reviewer: 'Nok' }),
  });
  const token = /chivago_host=([^;]+)/.exec(res.headers.get('set-cookie') ?? '')?.[1];
  assert.ok(token, `login failed: ${res.status}`);
  return token;
}
const cookie = (token: string, lang = 'en') => `${SESSION_COOKIE}=${token}; chivago_lang=${lang}`;
const page = async (token: string, lang?: string) =>
  (await app.request('/quest-coupons', { headers: { cookie: cookie(token, lang) } })).text();
const post = (token: string, path: string, fields: Record<string, string> = {}, csrf?: string) => app.request(path, {
  method: 'POST',
  headers: { cookie: cookie(token), 'content-type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({ csrf: csrf ?? __csrfFor(resolveSession(db, token)!), ...fields }),
});
const fields = () => ({ questId, offerId: 'r1', limit: '50', expiresDays: '30', fundedByOrg: '', shopAgreed: 'yes' });

describe('tying a quest to a shop’s reward', () => {
  test('saved, shown with who set it, then stopped', async () => {
    const team = await signIn(KEY.team);
    assert.equal((await post(team, '/quest-coupons', fields())).status, 303);
    assert.equal(questCouponsFor(db).get(questId)!.left, 50);
    const shown = await page(team);
    assert.match(shown, /Trash Hero/);
    assert.match(shown, /0 \/ 50/);
    assert.match(shown, /Giving/);
    assert.match(shown, /Nok/);
    assert.equal((await post(team, `/quest-coupons/${questId}/stop`)).status, 303);
    assert.equal(questCouponsFor(db).size, 0);
    assert.match(await page(team), /Stopped/);
  });

  test('a refusal keeps what was typed and says why, in the reader’s language', async () => {
    const team = await signIn(KEY.team);
    const { shopAgreed: _, ...notAsked } = fields();
    const res = await post(team, '/quest-coupons', { ...notAsked, limit: '37' });
    assert.equal(res.status, 400);
    const shown = await res.text();
    assert.match(shown, /Ask the shop first/);
    assert.match(shown, /value="37"/);
    assert.match(shown, /value="r1" selected/);
    assert.equal(questCouponsFor(db).size, 0);
    assert.equal((await post(team, '/quest-coupons', { ...fields(), limit: '' })).status, 400, 'an empty box is not a zero');
  });

  test('a shop’s name is text on this page, once', async () => {
    const shown = await page(await signIn(KEY.team));
    assert.match(shown, /Bird&#39;s &lt;Cafe&gt; — Iced coffee · ฿45/);
    assert.doesNotMatch(shown, /<Cafe>|&amp;lt;|&amp;#39;/);
  });

  test('moderators only, and only from this page', async () => {
    const plain = await signIn(KEY.host);
    assert.equal((await app.request('/quest-coupons', { headers: { cookie: cookie(plain) } })).status, 404);
    assert.equal((await post(plain, '/quest-coupons', fields())).status, 404);
    assert.equal((await post(plain, `/quest-coupons/${questId}/stop`)).status, 404);
    assert.equal((await post(await signIn(KEY.team), '/quest-coupons', fields(), 'forged')).status, 403);
    assert.equal(questCouponsFor(db).size, 0);
    assert.equal((await app.request('/quest-coupons')).status, 303);
  });

  test('says, before the tie is saved, that the reward stops being sold for points', async () => {
    const team = await signIn(KEY.team);
    assert.match(await page(team), /can no longer be bought with Trip Points, even after you stop/);
    assert.match(await page(team, 'th'), /แลกด้วยแต้มทริปไม่ได้อีก แม้หยุดแจกแล้ว/);
  });

  test('says so when no shop has a reward up', async () => {
    db.prepare('UPDATE offers SET available = 0').run();
    assert.match(await page(await signIn(KEY.team), 'th'), /ยังไม่มีร้านไหนเปิดของรางวัล/);
  });
});

describe('the monthly file, shop by shop', () => {
  test('a moderator gets it, a plain host does not', async () => {
    const at = '2027-01-09T03:00:00.000Z';
    db.prepare("INSERT INTO users(id,display_name,created_at) VALUES('u_ana','Ana',?)").run(at);
    db.prepare("INSERT INTO quest_progress(user_id,quest_id,stage,joined_at,fence_enforced) VALUES('u_ana',?,'complete',?,1)").run(questId, at);
    db.prepare("INSERT INTO proofs(id,user_id,quest_id,photos,submitted_at,reviewed_at,approved) VALUES('p1','u_ana',?,'[]',?,?,1)").run(questId, at, at);
    db.prepare(`INSERT INTO vouchers(id,offer_id,user_id,merchant,code,cost_points,issued_at,expires_at,redeemed_at,status,source_kind,source_ref)
      VALUES('v1','r1','u_ana','Bird','CG-1',0,?,?,?,'redeemed','quest',?)`).run(at, '2027-03-01T00:00:00.000Z', at, `quest:${questId}`);
    const get = (token: string) => app.request('/quest-coupons/monthly.csv', { headers: { cookie: cookie(token) } });
    const res = await get(await signIn(KEY.team));
    assert.equal(res.status, 200);
    assert.match(res.headers.get('cache-control') ?? '', /no-store/);
    const text = await res.text();
    assert.match(text, /2027-01,Bird's <Cafe>,1,1/);
    assert.doesNotMatch(text, /Ana|CG-1/);
    assert.equal((await get(await signIn(KEY.host))).status, 404);
  });

  test('the page links to the file and to the page anybody can open', async () => {
    const shown = await page(await signIn(KEY.team));
    assert.match(shown, /href="\/console\/quest-coupons\/monthly\.csv"/);
    assert.match(shown, /href="\/results\/en"/);
    assert.match(await page(await signIn(KEY.team), 'th'), /href="\/results\/th"/);
  });
});
