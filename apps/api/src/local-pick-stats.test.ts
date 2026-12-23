/**
 * Counting taps on the Local Picks list.
 *
 * The plan sells a shop its numbers, and until this the most visible place a
 * shop stands - the island's list - counted nothing at all. Three rules here
 * are worth more than the arithmetic:
 *
 *   1. A visitor who never signed up is counted. That is most of an island's
 *      visitors, and a number without them is a number that says nobody came.
 *   2. The door is open, so it takes only ids and kinds that exist. An open
 *      counter that accepted any id would be an open way to fill the one
 *      database this product has.
 *   3. Only the team says which shop a card belongs to. If an operator could
 *      say so, any operator could read a competitor's numbers.
 */

import { strict as assert } from 'node:assert';
import { test } from 'node:test';

import { KONIIX_PICK_ID, SICHANG_PICKS, localPickIds, localPickName } from '@chivago/core';

process.env.CHIVAGO_DB = ':memory:';
process.env.CHIVAGO_HOST_SECRET = 'local-pick-test-secret';
const { app, db } = await import('./server-node.ts');

const parse = async (res: Response): Promise<any> => res.json();
const PICK = SICHANG_PICKS[0]!.id;
const OTHER_PICK = SICHANG_PICKS[1]!.id;
const TEAM = { 'x-host-secret': 'local-pick-test-secret' };

let address = 0;
/** Each call stands at its own address unless the test says otherwise. */
const request = (path: string, method: string, headers: Record<string, string> = {}, body?: unknown) =>
  app.request(path, {
    method,
    headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.0.0.${address += 1}`, ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const tap = (id: string, kind: unknown, headers: Record<string, string> = {}) =>
  request(`/shops/picks/${id}/tap`, 'POST', headers, { kind });

const register = async (suffix: string, accountType: 'operator' | 'traveller') => {
  const res = await request('/auth/register', 'POST', {}, {
    fullName: `Pick ${suffix}`, email: `pick${suffix}@example.com`, phone: `0830000${suffix}`,
    password: 'password123', accountType,
    businessName: accountType === 'operator' ? `Pick Shop ${suffix}` : undefined,
  });
  const body = await parse(res);
  assert.equal(res.status, 200, JSON.stringify(body));
  return { 'x-chivago-device-key': body.data.deviceKey as string };
};
const makeShop = async (owner: Record<string, string>, name: string) => {
  const created = await parse(await request('/shops', 'POST', owner, {
    name, category: 'ร้านอาหาร', areaKey: 'koh-sichang', description: 'counted', address: 'Tha Lang',
    lat: 13.1599, lng: 100.8096, phone: '0811111111', email: 'pick@example.com',
    openingHours: '09:00-18:00', amenities: [], active: true,
  }));
  assert.equal(created.ok, true, JSON.stringify(created));
  return created.data.id as string;
};
const teamList = async () => (await parse(await request('/internal/local-picks', 'GET', TEAM))).data;
const totalsOf = async (id: string) =>
  (await teamList()).picks.find((p: { pickId: string }) => p.pickId === id)?.taps;

test('every pick has one id and a name, and an unknown id has none', () => {
  const ids = localPickIds();
  assert.equal(new Set(ids).size, SICHANG_PICKS.length + 2, 'the survey and the two fixed cards');
  for (const id of ids) assert.ok(localPickName(id)?.trim(), id);
  assert.equal(localPickName('constructor'), null);
});

test('a visitor with no account is counted, per kind', async () => {
  // An account exists, so a route that needs a key would answer 401 here.
  await register('901', 'traveller');
  assert.equal((await tap(PICK, 'route')).status, 200);
  assert.equal((await tap(PICK, 'route')).status, 200);
  assert.equal((await tap(PICK, 'phone')).status, 200);
  assert.equal((await tap(KONIIX_PICK_ID, 'route')).status, 200);
  assert.deepEqual(await totalsOf(PICK), { phone: 1, route: 2, page: 0 });
  assert.deepEqual(await totalsOf(KONIIX_PICK_ID), { phone: 0, route: 1, page: 0 });
});

test('an id or a kind nobody wrote down is refused and stores nothing', async () => {
  const before = db.prepare('SELECT COUNT(*) AS n FROM local_pick_daily_stats').get() as { n: number };
  assert.equal((await tap('sc-not-a-place', 'phone')).status, 404);
  assert.equal((await tap('constructor', 'phone')).status, 404);
  for (const kind of ['view', 'line', 'drop-table', undefined, 7]) assert.equal((await tap(PICK, kind)).status, 400, String(kind));
  assert.equal((await app.request(`/shops/picks/${PICK}/tap`, { method: 'POST', headers: { 'x-forwarded-for': '10.1.1.1' }, body: 'not json' })).status, 400);
  assert.deepEqual(db.prepare('SELECT COUNT(*) AS n FROM local_pick_daily_stats').get(), before);
});

test('one address leaning on one button stops counting after five, and nobody else is affected', async () => {
  // `x-forwarded-for` starts with whatever the caller wrote, so a new one each
  // time must not buy a new allowance: Cloudflare's own header is what counts.
  const answers: number[] = [];
  for (let i = 0; i < 8; i += 1) {
    answers.push((await tap(OTHER_PICK, 'page', { 'cf-connecting-ip': '10.9.9.9', 'x-forwarded-for': `10.8.8.${i}` })).status);
  }
  assert.deepEqual(answers, [200, 200, 200, 200, 200, 429, 429, 429]);
  assert.equal((await tap(OTHER_PICK, 'phone', { 'cf-connecting-ip': '10.9.9.9' })).status, 200, 'another button is another allowance');
  assert.equal((await tap(OTHER_PICK, 'page', { 'cf-connecting-ip': '10.9.9.10' })).status, 200);
  assert.deepEqual(await totalsOf(OTHER_PICK), { phone: 1, route: 0, page: 6 });
});

test('one address walking the whole list is stopped at sixty a minute', async () => {
  const answers: number[] = [];
  for (const id of localPickIds().slice(5, 66)) answers.push((await tap(id, 'page', { 'cf-connecting-ip': '10.7.7.7' })).status);
  assert.equal(answers.filter((s) => s === 200).length, 60);
  assert.equal(answers.at(-1), 429);
});

test('only the team lists the numbers or says whose card it is', async () => {
  const owner = await register('902', 'operator');
  const shop = await makeShop(owner, 'Not Yet Linked');
  const outsiders: Record<string, string>[] = [{}, owner, { 'x-host-secret': 'wrong' }];
  for (const headers of outsiders) {
    assert.equal((await request('/internal/local-picks', 'GET', headers)).status, 403);
    assert.equal((await request(`/internal/local-picks/${PICK}/shop`, 'POST', headers, { shopId: shop })).status, 403);
  }
  const stats = await parse(await request(`/shops/${shop}/stats`, 'GET', owner));
  assert.equal(stats.data.localPicks, null, 'a shop nobody linked is told nothing, not zero');
});

test('a linked owner sees the card\'s numbers apart from the profile\'s, and their own taps do not count', async () => {
  const owner = await register('903', 'operator');
  const stranger = await register('904', 'operator');
  const shop = await makeShop(owner, 'Linked Cafe');
  const waiting = async () => (await teamList()).untiedShops.map((s: { id: string }) => s.id);
  assert.ok((await waiting()).includes(shop), 'the team can find the id it has to type');
  const linked = await request(`/internal/local-picks/${PICK}/shop`, 'POST', TEAM, { shopId: shop });
  assert.ok(!(await waiting()).includes(shop));
  assert.equal(linked.status, 200, JSON.stringify(await linked.clone().json()));

  const read = async () => (await parse(await request(`/shops/${shop}/stats`, 'GET', owner))).data;
  assert.deepEqual((await read()).localPicks, { phone: 1, route: 2, page: 0 }, 'counted before the owner ever signed up');
  assert.deepEqual((await read()).totals, { view: 0, phone: 0, route: 0, line: 0 }, 'the profile\'s own numbers are untouched');

  assert.equal((await tap(PICK, 'phone', owner)).status, 200);
  assert.equal((await read()).localPicks.phone, 1, 'the owner trying their own button is not a customer');
  assert.equal((await tap(PICK, 'phone', stranger)).status, 200);
  assert.equal((await read()).localPicks.phone, 2);
  assert.equal((await request(`/shops/${shop}/stats`, 'GET', stranger)).status, 403);

  const row = (await teamList()).picks.find((p: { pickId: string }) => p.pickId === PICK);
  assert.deepEqual([row.shopId, row.shopName, row.name], [shop, 'Linked Cafe', localPickName(PICK)]);
});

test('one card, one shop: a second tie is refused until the first is undone', async () => {
  const owner = await register('905', 'operator');
  const shop = await makeShop(owner, 'Second Cafe');
  const link = (pick: string, shopId: unknown) => request(`/internal/local-picks/${pick}/shop`, 'POST', TEAM, { shopId });

  assert.equal((await link(PICK, shop)).status, 409, 'the card already belongs to Linked Cafe');
  assert.equal((await link('sc-not-a-place', shop)).status, 404);
  assert.equal((await link(OTHER_PICK, 'no-such-shop')).status, 404);
  assert.equal((await link(OTHER_PICK, undefined)).status, 400, 'a missing shop id must not read as "undo"');
  assert.equal((await link(OTHER_PICK, shop)).status, 200);
  assert.equal((await link(OTHER_PICK, shop)).status, 200, 'saying the same thing twice is not an error');
  assert.equal((await link(KONIIX_PICK_ID, shop)).status, 409, 'and the shop already has a card');

  assert.equal((await link(OTHER_PICK, null)).status, 200);
  assert.equal((await parse(await request(`/shops/${shop}/stats`, 'GET', owner))).data.localPicks, null);
  assert.equal((await totalsOf(OTHER_PICK)).page, 6, 'undoing a tie loses no count');
});

test('a card that left the list can still be seen and untied, so its shop can have another', async () => {
  // Ids come from the business's name in the survey. Correct the name and the
  // id moves, with the shop still tied to the one nobody can type any more.
  const owner = await register('907', 'operator');
  const shop = await makeShop(owner, 'Renamed Cafe');
  db.prepare('INSERT INTO local_pick_shops(pick_id, shop_id, linked_at) VALUES(?, ?, ?)')
    .run('sc-the-old-name', shop, new Date().toISOString());
  const stale = (await teamList()).picks.find((p: { pickId: string }) => p.pickId === 'sc-the-old-name');
  assert.deepEqual([stale?.shopId, stale?.name], [shop, null]);

  assert.equal((await request('/internal/local-picks/sc-the-old-name/shop', 'POST', TEAM, { shopId: null })).status, 200);
  const again = SICHANG_PICKS[2]!.id;
  assert.equal((await request(`/internal/local-picks/${again}/shop`, 'POST', TEAM, { shopId: shop })).status, 200);
});

test('the team reads Thai names, in the PowerShell the team has', async () => {
  // Windows PowerShell 5.1 reads JSON as Latin-1 unless the answer says otherwise.
  const res = await request('/internal/local-picks', 'GET', TEAM);
  assert.match(res.headers.get('content-type') ?? '', /application\/json;\s*charset=utf-8/i);
});

test('a deleted shop takes its tie with it and leaves the count', async () => {
  const owner = await register('906', 'operator');
  const shop = await makeShop(owner, 'Closing Cafe');
  await request(`/internal/local-picks/${KONIIX_PICK_ID}/shop`, 'POST', TEAM, { shopId: shop });
  assert.equal((await request(`/shops/${shop}`, 'DELETE', owner)).status, 200);
  const row = (await teamList()).picks.find((p: { pickId: string }) => p.pickId === KONIIX_PICK_ID);
  assert.equal(row.shopId, null);
  assert.equal(row.taps.route, 1);
});

test('counts older than the window are left out, and nothing says who tapped', async () => {
  const { recordLocalPickTap } = await import('./local-pick-service.ts');
  const before = await totalsOf(PICK);
  recordLocalPickTap(db, { pickId: PICK, kind: 'page' }, null, new Date(Date.now() - 45 * 86_400_000));
  assert.deepEqual(await totalsOf(PICK), before);
  const columns = db.prepare("SELECT name FROM pragma_table_info('local_pick_daily_stats')").all() as { name: string }[];
  assert.deepEqual(columns.map((c) => c.name).sort(), ['count', 'day', 'kind', 'pick_id']);
});
