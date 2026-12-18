import { strict as assert } from 'node:assert';
import { after, beforeEach, describe, test } from 'node:test';

import { hashApiKey, resolveSession, SESSION_COOKIE } from '../host-auth.ts';
import { hotelFixture, type HotelFixture } from '../accommodation-fixture.ts';
import { BOOKING_PROMISES } from '../accommodation-opening.ts';
import { propertyOf } from '../accommodation-service.ts';
import { consoleRoutes, __csrfFor } from './routes.ts';

/**
 * The property's own switch, over the wire. accommodation-opening.test.ts has
 * the rules; this is the button: that an operator can reach it, what it says
 * first, and what the panel says after.
 */

const KEY = 'chv_OPENA-OPENB-OPENC-OPEND';
const switchBefore = process.env.CHIVAGO_STAY_BOOKING;

let hotel: HotelFixture;
let app: ReturnType<typeof consoleRoutes>;
let cookie = '';
let csrf = '';

const page = async (query = '') => (await app.request(`/accommodations?id=${hotel.propertyId}${query}`, {
  headers: { cookie: `${SESSION_COOKIE}=${cookie}` },
})).text();
const post = (path: string, body: Record<string, string>) => app.request(`/accommodations/${hotel.propertyId}/${path}`, {
  method: 'POST',
  headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: `${SESSION_COOKIE}=${cookie}` },
  body: new URLSearchParams(body),
  redirect: 'manual',
});
const all = Object.fromEntries(BOOKING_PROMISES.map((key) => [key, '1']));
const since = () => propertyOf(hotel.db, hotel.operatorId, hotel.propertyId).takesBookingsSince;

beforeEach(async () => {
  process.env.CHIVAGO_STAY_BOOKING = '1';
  hotel = hotelFixture();
  hotel.db.prepare('UPDATE accommodation_properties SET takes_bookings_since=NULL').run();
  hotel.db.prepare('UPDATE accommodation_inventory SET stay_date=date(stay_date,?)').run('+400 days');
  hotel.db.prepare('UPDATE accommodation_room_rates SET stay_date=date(stay_date,?)').run('+400 days');
  hotel.db.prepare('UPDATE hosts SET api_key_hash=? WHERE id=?').run(hashApiKey(KEY), hotel.operatorId);
  app = consoleRoutes(hotel.db);
  const login = await app.request('/login', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ key: KEY, reviewer: 'Desk' }),
  });
  cookie = /chivago_host=([^;]+)/.exec(login.headers.get('set-cookie') ?? '')?.[1] ?? '';
  csrf = __csrfFor(resolveSession(hotel.db, cookie)!);
});

after(() => {
  if (switchBefore === undefined) delete process.env.CHIVAGO_STAY_BOOKING;
  else process.env.CHIVAGO_STAY_BOOKING = switchBefore;
});

describe('the property’s own booking switch', () => {
  test('a property ready to sell is asked for its promises, and not told it is bookable', async () => {
    const html = await page();
    assert.doesNotMatch(html, /จองได้แล้ว/);
    assert.match(html, /คุณยังไม่ได้เปิดรับจอง/);
    for (const key of BOOKING_PROMISES) {
      assert.match(html, new RegExp(`<input type="checkbox" name="${key}" value="1" required>`));
    }
  });

  test('promising turns it on, and the panel says since when and how to stop', async () => {
    const res = await post('take-bookings', { csrf, ...all });
    assert.equal(res.status, 303);
    assert.doesNotMatch(res.headers.get('location') ?? '', /error=/);
    assert.ok(since());
    const html = await page('&view=desk');
    assert.match(html, /จองได้แล้ว/);
    assert.match(html, /\/stop-bookings"/);
    assert.doesNotMatch(html, /\/take-bookings"/);
  });

  test('a promise left out is refused, whatever the browser let through', async () => {
    const res = await post('take-bookings', { csrf, ...all, [BOOKING_PROMISES[1]!]: '' });
    assert.match(res.headers.get('location') ?? '', /error=/);
    assert.equal(since(), null);
  });

  test('stopping turns it off again', async () => {
    await post('take-bookings', { csrf, ...all });
    assert.equal((await post('stop-bookings', { csrf })).status, 303);
    assert.equal(since(), null);
  });

  test('neither button works without the form’s own token', async () => {
    assert.equal((await post('take-bookings', { csrf: 'wrong', ...all })).status, 403);
    assert.equal(since(), null);
    await post('take-bookings', { csrf, ...all });
    assert.equal((await post('stop-bookings', { csrf: 'wrong' })).status, 403);
    assert.ok(since());
  });

  test('a property can promise before ChivarGo opens, and is told it is waiting', async () => {
    process.env.CHIVAGO_STAY_BOOKING = '0';
    assert.match(await page(), /\/take-bookings"/);
    await post('take-bookings', { csrf, ...all });
    const html = await page();
    assert.match(html, /รอเปิดระบบจองในแอป/);
    assert.doesNotMatch(html, /จองได้แล้ว/);
  });

  test('a draft is asked to publish first', async () => {
    hotel.db.prepare("UPDATE accommodation_properties SET status='draft'").run();
    assert.doesNotMatch(await page(), /\/take-bookings"/);
  });
});
