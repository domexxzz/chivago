/**
 * LINE as a contact channel for every kind of business, not only a guide.
 *
 * The old column was `guide_line_id` and `saveShop` blanked it for anything
 * that was not a guide, which is backwards here: a rental shop or a homestay
 * answers LINE within the minute and lets the phone ring out. These tests pin
 * the three things that were wrong with that - the field exists for every
 * category, a pasted add-friend link is accepted, and an ID that cannot exist
 * is refused rather than stored.
 */

import { strict as assert } from 'node:assert';
import { test } from 'node:test';

process.env.CHIVAGO_DB = ':memory:';
const { app } = await import('./server-node.ts');

const parse = async (res: Response): Promise<any> => res.json();

const register = async (suffix: string) => {
  const res = await app.request('/auth/register', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      fullName: `Tester ${suffix}`,
      email: `${suffix}@example.com`,
      phone: `0810000${suffix.padStart(3, '0')}`,
      password: 'password123',
      accountType: 'operator',
      businessName: `Shop ${suffix}`,
    }),
  });
  const body = await parse(res);
  assert.equal(res.status, 200, JSON.stringify(body));
  return { 'x-chivago-device-key': body.data.deviceKey };
};

const request = (path: string, method: string, key: Record<string, string>, body?: unknown) =>
  app.request(path, {
    method,
    headers: { ...key, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

/*
  TWO ACCOUNTS FOR THE WHOLE FILE, not one per test. Registration is rate
  limited - correctly - and a test file that registers a fresh owner for every
  case fails on the eleventh for a reason that has nothing to do with what it
  was checking.
*/
const owner = await register('880');
const visitor = await register('881');

const shop = (over: Record<string, unknown> = {}) => ({
  name: 'Baan Suan',
  category: 'ที่พัก',
  areaKey: 'koh-sichang',
  description: 'Quiet rooms a minute from the pier, bicycles included',
  address: '44/2 Atsadang Road',
  lat: 13.1599,
  lng: 100.8096,
  phone: '0811111111',
  email: '',
  openingHours: '',
  amenities: [],
  active: true,
  ...over,
});

test('EVERY CATEGORY CAN GIVE A LINE ID, not only a guide', async () => {
  for (const category of ['ที่พัก', 'ร้านอาหาร', 'ร้านขายของ', 'เช่ารถ', 'เสริมสวย', 'ตัดผม', 'อื่นๆ']) {
    const created = await parse(await request('/shops', 'POST', owner, shop({
      category, name: `Shop ${category}`, lineId: 'baansuan',
    })));
    assert.equal(created.ok, true, `${category}: ${JSON.stringify(created)}`);
    assert.equal(created.data.lineId, 'baansuan', category);
  }
});

test('A GUIDE STILL HAS ONE, through the same field as everybody else', async () => {
  const created = await parse(await request('/shops', 'POST', owner, shop({
    category: 'ไกด์นำเที่ยว', serviceType: 'guide', address: '', lat: null, lng: null,
    guideLanguages: ['English'], lineId: 'somchai.guide',
  })));
  assert.equal(created.ok, true, JSON.stringify(created));
  assert.equal(created.data.lineId, 'somchai.guide');
});

test('A PASTED ADD-FRIEND LINK IS STORED AS THE ID INSIDE IT', async () => {
  /*
    What LINE's own share sheet puts on the clipboard, tracking tail and all.
    Refusing it would be refusing the easiest way to get this field right.
  */
  const created = await parse(await request('/shops', 'POST', owner, shop({
    lineId: 'https://line.me/R/ti/p/~BaanSuan?oat_content=url',
  })));
  assert.equal(created.ok, true, JSON.stringify(created));
  assert.equal(created.data.lineId, 'baansuan');
});

test('AN OFFICIAL ACCOUNT KEEPS ITS @, because it opens a different URL', async () => {
  const created = await parse(await request('/shops', 'POST', owner, shop({ lineId: '@baansuan' })));
  assert.equal(created.data.lineId, '@baansuan', JSON.stringify(created));
});

test('AN ID THAT CANNOT EXIST IS REFUSED, not quietly trimmed into one', async () => {
  for (const bad of ['has space', 'x', 'ไทย', 'x'.repeat(260)]) {
    const res = await request('/shops', 'POST', owner, shop({ lineId: bad }));
    assert.equal(res.status, 400, `${bad} should be refused`);
    assert.equal((await parse(res)).code, 'INVALID_LINE_ID', bad);
  }
});

test('A LINE LINK WITH NO ID IN IT IS REFUSED, and a broken one is not a server error', async () => {
  for (const lineId of ['https://line.me/ti/p/AbCdEf123_', 'https://line.me/ti/p/~50%off']) {
    const response = await request('/shops', 'POST', owner, shop({ lineId }));
    assert.equal(response.status, 400, lineId);
    assert.equal((await parse(response)).code, 'INVALID_LINE_ID', lineId);
  }
});

test('NO LINE ID IS NOT AN ERROR: plenty of shops only take phone calls', async () => {
  const created = await parse(await request('/shops', 'POST', owner, shop()));
  assert.equal(created.ok, true, JSON.stringify(created));
  assert.equal(created.data.lineId, '');
});

test('A TRAVELLER READING THE PROFILE SEES THE LINE ID', async () => {
  /*
    It is a contact channel, so it crosses the public boundary exactly as the
    phone number does. Nothing here is operator-only.
  */
  const created = await parse(await request('/shops', 'POST', owner, shop({ lineId: 'baansuan' })));
  const read = await parse(await request(`/shops/${created.data.id}`, 'GET', visitor));
  assert.equal(read.data.lineId, 'baansuan', JSON.stringify(read));
});

test('A LINE TAP IS COUNTED, and a view sent by a client still is not', async () => {
  const created = await parse(await request('/shops', 'POST', owner, shop({ lineId: 'baansuan' })));
  const id: string = created.data.id;

  assert.equal((await parse(await request(`/shops/${id}/tap`, 'POST', visitor, { kind: 'line' }))).ok, true);
  // The one kind a client may never report: it is the number a shop quotes.
  assert.equal((await request(`/shops/${id}/tap`, 'POST', visitor, { kind: 'view' })).status, 400);

  const stats = await parse(await request(`/shops/${id}/stats`, 'GET', owner));
  assert.equal(stats.data.totals.line, 1, JSON.stringify(stats));
});

test("THE OWNER'S OWN TAPS ARE NOT COUNTED, on LINE as on the phone", async () => {
  const created = await parse(await request('/shops', 'POST', owner, shop({ lineId: 'baansuan' })));
  const id: string = created.data.id;
  await request(`/shops/${id}/tap`, 'POST', owner, { kind: 'line' });
  const stats = await parse(await request(`/shops/${id}/stats`, 'GET', owner));
  assert.equal(stats.data.totals.line, 0, JSON.stringify(stats));
});
