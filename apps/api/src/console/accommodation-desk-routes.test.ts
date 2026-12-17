import { strict as assert } from 'node:assert';
import { beforeEach, describe, test } from 'node:test';

import { openTestDb, type DB } from '../db-node.ts';
import { hashApiKey, resolveSession, SESSION_COOKIE } from '../host-auth.ts';
import { consoleRoutes, __csrfFor } from './routes.ts';
import * as svc from '../accommodation-service.ts';
import { reservationLedger } from '../accommodation-desk.ts';

/*
  THE DESK OVER THE WIRE, FOR AN OPERATOR ACCOUNT.

  `accommodation-desk.ts` proves the rules. This proves the two things only
  the console can get wrong: that the CSRF token on each form is checked, and
  that an operator-scoped account is actually allowed down these paths.

  The second is not hypothetical - the operator allowlist in routes.ts is a
  list of regexes, and a route added without a line there renders a button
  that answers 403. These tests are that line's alarm.
*/

let db: DB;
let app: ReturnType<typeof consoleRoutes>;
let cookie = '';
let csrf = '';
let propertyId = '';
let roomId = '';

const KEY = 'chv_STAYA-STAYB-STAYC-STAYD';
const ahead = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

const post = (path: string, body: Record<string, string>) => app.request(path, {
  method: 'POST',
  headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: `${SESSION_COOKIE}=${cookie}` },
  body: new URLSearchParams(body),
  redirect: 'manual',
});

beforeEach(async () => {
  db = openTestDb();
  app = consoleRoutes(db);
  db.prepare('INSERT INTO hosts (id,name,type,api_key_hash,created_at) VALUES (?,?,?,?,?)')
    .run('op-stay', 'Sichang Seaview', 'operator', hashApiKey(KEY), new Date().toISOString());

  const login = await app.request('/login', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ key: KEY, reviewer: 'Desk' }),
  });
  cookie = /chivago_host=([^;]+)/.exec(login.headers.get('set-cookie') ?? '')?.[1] ?? '';
  assert.ok(cookie, `login failed: ${login.status}`);

  const page = await app.request('/accommodations', { headers: { cookie: `${SESSION_COOKIE}=${cookie}` } });
  assert.equal(page.status, 200, 'an operator must reach its own accommodation page');
  const session = resolveSession(db, cookie);
  assert.ok(session, 'the cookie must resolve to a session');
  csrf = __csrfFor(session);

  const property = svc.createProperty(db, 'op-stay', {
    nameTh: 'สีชังซีวิว', nameEn: 'Sichang Seaview', propertyType: 'resort',
    descriptionTh: 'รีสอร์ตริมทะเล', descriptionEn: 'A seaside resort.',
  });
  propertyId = property.id;
  roomId = svc.addRoomType(db, 'op-stay', propertyId, {
    name: 'Deluxe', internalName: 'DLX', externalCode: 'D1', totalRooms: 3,
    minRateTHB: 1500, maxRateTHB: 3500, maxAdults: 2, maxChildren: 1, freeChildren: 1,
    maxExtraBeds: 1, sizeSqm: 30, bathrooms: 1, bedType: 'King', bedCount: 1, viewName: 'Sea',
    photoUrl: 'https://example.com/r.webp', photoCategory: 'wide', photoAlt: 'Room',
  });
});

const booking = () => svc.createReservation(db, 'op-stay', propertyId, {
  roomTypeId: roomId, guestName: 'Pim Srisai', guestPhone: '0899998888',
  checkInDate: ahead(0), checkOutDate: ahead(2), rooms: 1, adults: 2, children: 0,
});

const statusOf = (id: string) =>
  reservationLedger(db, 'op-stay', propertyId).find((entry) => entry.reservationId === id)?.status;

describe('an operator account may work its own desk', () => {
  test('checking in from the guest book writes the room number', async () => {
    const made = booking();
    const res = await post(`/accommodations/reservations/${made.id}/check-in`,
      { csrf, propertyId, guestDate: ahead(0), roomNumber: '301' });
    assert.equal(res.status, 303, `the desk answered ${res.status}`);
    assert.equal(statusOf(made.id), 'checked_in');
    assert.equal(reservationLedger(db, 'op-stay', propertyId)
      .find((entry) => entry.reservationId === made.id)?.roomNumber, '301');
  });

  test('checking out, and undoing a check-in, are reachable too', async () => {
    const made = booking();
    await post(`/accommodations/reservations/${made.id}/check-in`, { csrf, propertyId, roomNumber: '301' });
    assert.equal((await post(`/accommodations/reservations/${made.id}/undo-check-in`, { csrf, propertyId })).status, 303);
    assert.equal(statusOf(made.id), 'confirmed');
    await post(`/accommodations/reservations/${made.id}/check-in`, { csrf, propertyId, roomNumber: '301' });
    assert.equal((await post(`/accommodations/reservations/${made.id}/check-out`, { csrf, propertyId })).status, 303);
    assert.equal(statusOf(made.id), 'checked_out');
  });

  test('a correction to the guest name goes through', async () => {
    const made = booking();
    const res = await post(`/accommodations/reservations/${made.id}/edit`,
      { csrf, propertyId, guestName: 'Pim Srisaai' });
    assert.equal(res.status, 303);
    assert.equal(reservationLedger(db, 'op-stay', propertyId)
      .find((entry) => entry.reservationId === made.id)?.guestName, 'Pim Srisaai');
  });

  test('the day at the desk is readable as JSON', async () => {
    booking();
    const res = await app.request(`/accommodations/${propertyId}/desk?date=${ahead(0)}`,
      { headers: { cookie: `${SESSION_COOKIE}=${cookie}` } });
    assert.equal(res.status, 200, `the desk feed answered ${res.status}`);
    const day = await res.json() as { arrivals: unknown[]; awaitingCheckIn: number };
    assert.equal(day.arrivals.length, 1);
    assert.equal(day.awaitingCheckIn, 1);
  });

  test('taking a room type out of the catalogue is reachable', async () => {
    const res = await post(`/accommodations/${propertyId}/room-types/${roomId}/remove`, { csrf });
    assert.equal(res.status, 303, `removal answered ${res.status}`);
    assert.equal(svc.roomTypesOf(db, 'op-stay', propertyId).length, 0);
  });

  test('closing nights without touching prices is reachable', async () => {
    const res = await post(`/accommodations/${propertyId}/stop-sell`,
      { csrf, roomTypeId: roomId, startDate: ahead(1), endDate: ahead(3), stopSell: '1' });
    assert.equal(res.status, 303, `stop-sell answered ${res.status}`);
  });
});

describe('what the desk refuses', () => {
  test('a form with no CSRF token is refused, and nothing happens', async () => {
    const made = booking();
    const res = await post(`/accommodations/reservations/${made.id}/check-in`,
      { propertyId, roomNumber: '301' });
    assert.equal(res.status, 403);
    assert.equal(statusOf(made.id), 'confirmed');
  });

  test('a signed-out request is sent to the login page', async () => {
    const made = booking();
    const res = await app.request(`/accommodations/reservations/${made.id}/check-in`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ csrf, propertyId }),
      redirect: 'manual',
    });
    assert.equal(res.headers.get('location'), '/console/login');
    assert.equal(statusOf(made.id), 'confirmed');
  });
});

describe('where the desk sends you back to', () => {
  /*
    The guest book lives on the list page. An `id` in the query opens the
    six-step property editor instead, so a redirect carrying one drops a
    receptionist into the wizard mid-shift - which is exactly what the first
    version of these routes did.
  */
  test('a check-in returns to the guest book, not the property editor', async () => {
    const made = booking();
    const res = await post(`/accommodations/reservations/${made.id}/check-in`,
      { csrf, propertyId, guestDate: ahead(0), roomNumber: '301' });
    const back = res.headers.get('location') ?? '';
    assert.ok(back.includes('guestDate='), `lost the day: ${back}`);
    assert.ok(!/[?&]id=/.test(back), `sent to the editor instead of the desk: ${back}`);
  });
});

describe('the guest book after a check-in', () => {
  /*
    The page filtered its guest book to `status==='confirmed'`, which was
    right until a guest could be checked in. After that it meant the desk
    checked somebody in and watched them disappear from the day.
  */
  test('a checked-in guest is still on the day they are staying', async () => {
    const made = booking();
    await post(`/accommodations/reservations/${made.id}/check-in`, { csrf, propertyId, roomNumber: '301' });
    const page = await app.request(`/accommodations?guestDate=${ahead(0)}`,
      { headers: { cookie: `${SESSION_COOKIE}=${cookie}` } });
    const html = await page.text();
    assert.ok(html.includes(made.reference), 'the guest left their own guest book');
    assert.ok(html.includes('301'), 'the room number the desk just gave is not shown');
  });

  test('a cancelled guest is not', async () => {
    const made = booking();
    await post(`/accommodations/reservations/${made.id}/cancel`, { csrf, reason: 'Plans changed' });
    const page = await app.request(`/accommodations?guestDate=${ahead(0)}`,
      { headers: { cookie: `${SESSION_COOKIE}=${cookie}` } });
    const html = await page.text();
    const book = html.slice(html.indexOf('stay-daily-list'), html.indexOf('stay-history'));
    assert.ok(!book.includes(made.reference), 'a cancelled stay is still on the day');
  });
});

describe('the console says which rooms can be sold', () => {
  test('a room with a price but no rate plan is tagged, not left looking finished', async () => {
    const page = await app.request(`/accommodations?id=${propertyId}&step=4`,
      { headers: { cookie: `${SESSION_COOKIE}=${cookie}` } });
    const html = await page.text();
    assert.ok(html.includes('ไปสร้างราคาและวันว่าง →'),
      'a room nobody can book must say what it is missing');
    assert.ok(!html.includes('ขายได้ ·'), 'nothing is on sale yet');
  });

  test('once it has a rate and open nights the tag turns over', async () => {
    const plan = svc.addRatePlan(db, 'op-stay', propertyId, {
      roomTypeId: roomId, name: 'Room only', includedGuests: 2,
      cancellationPolicy: 'Free.', paymentPolicy: 'At the property.',
      minAdvanceDays: 0, minNights: 1,
    });
    svc.setRateAndAvailability(db, 'op-stay', propertyId, {
      roomTypeId: roomId, ratePlanId: plan, startDate: ahead(0), endDate: ahead(6),
      roomsForSale: 3, priceTHB: 1800, minStay: 1, maxStay: 7,
    });
    const page = await app.request(`/accommodations?id=${propertyId}&step=4`,
      { headers: { cookie: `${SESSION_COOKIE}=${cookie}` } });
    const html = await page.text();
    /*
      This fixture never publishes, so the room is priced and open and still
      cannot be sold. That used to read "on sale", which was the console
      repeating the lie the app's Book button told. The honest tag names the
      one step left, and leads to it.
    */
    assert.ok(html.includes('ต้องเผยแพร่ที่พักก่อน'),
      'a priced room on a draft must ask to be published, not claim to be on sale');
    assert.ok(!html.includes('ไปสร้างราคาและวันว่าง →'), 'the price is no longer missing');
    assert.ok(html.includes('step=6'), 'and the tag must lead to the publish step');
  });
});

/*
  THE THREE BUGS THAT TAUGHT THIS FILE ITS JOB were all of one kind: code that
  typechecked, had passing service tests, and did the wrong thing the moment a
  browser touched it. The room numbers and the one-step open are new buttons on
  new routes, which is exactly that shape again.
*/
describe('listing room numbers from the console', () => {
  test('a floor pattern posts and comes back as chips on the page', async () => {
    const made = await app.request(`/accommodations/${propertyId}/rooms`, {
      method: 'POST',
      headers: { cookie: `${SESSION_COOKIE}=${cookie}`, 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ csrf, roomTypeId: roomId, floors: '2', perFloor: '3', firstFloor: '1' }),
      redirect: 'manual',
    });
    assert.equal(made.status, 303, 'a plain form post redirects, it does not render');
    const page = await (await app.request(`/accommodations?id=${propertyId}&step=4`,
      { headers: { cookie: `${SESSION_COOKIE}=${cookie}` } })).text();
    for (const number of ['101', '102', '103', '201', '202', '203']) {
      assert.ok(page.includes(`>${number}</button>`), `room ${number} must be on the page`);
    }
    assert.ok(page.includes('/rooms/'), 'each chip posts to its own room');
  });

  test('clicking a number takes that room out of service and back', async () => {
    await app.request(`/accommodations/${propertyId}/rooms`, {
      method: 'POST',
      headers: { cookie: `${SESSION_COOKIE}=${cookie}`, 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ csrf, roomTypeId: roomId, numbers: '301 302' }),
      redirect: 'manual',
    });
    const unit = svc.roomUnits(db, 'op-stay', propertyId).find((u) => u.roomNumber === '301')!;
    await app.request(`/accommodations/${propertyId}/rooms/${unit.id}/status`, {
      method: 'POST',
      headers: { cookie: `${SESSION_COOKIE}=${cookie}`, 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ csrf, status: 'out_of_service' }),
      redirect: 'manual',
    });
    assert.equal(svc.roomUnits(db, 'op-stay', propertyId).find((u) => u.id === unit.id)!.status,
      'out_of_service');
    const page = await (await app.request(`/accommodations?id=${propertyId}&step=4`,
      { headers: { cookie: `${SESSION_COOKIE}=${cookie}` } })).text();
    assert.ok(page.includes('stay-unit-chip out_of_service'), 'the page must show it is closed');
  });

  test('the room-number routes are on the operator allowlist', async () => {
    /*
      A route missing from OPERATOR_PATHS in routes.ts renders a button that
      answers 403. That is bug 2, and this is its alarm for these routes.
    */
    for (const path of [`/accommodations/${propertyId}/rooms`, `/accommodations/${propertyId}/open-for-sale`]) {
      const answer = await app.request(path, {
        method: 'POST',
        headers: { cookie: `${SESSION_COOKIE}=${cookie}`, 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ csrf, roomTypeId: roomId, priceTHB: '1500', days: '30', numbers: '401' }),
        redirect: 'manual',
      });
      assert.notEqual(answer.status, 403, `${path} must not be refused to its own operator`);
    }
  });
});

describe('putting a room on sale from the console', () => {
  test('one form clears the pricing step and leaves only publishing', async () => {
    const before = await (await app.request(`/accommodations?id=${propertyId}&step=4`,
      { headers: { cookie: `${SESSION_COOKIE}=${cookie}` } })).text();
    assert.ok(before.includes('ไปสร้างราคาและวันว่าง →'), 'nothing is on sale yet');

    const opened = await app.request(`/accommodations/${propertyId}/open-for-sale`, {
      method: 'POST',
      headers: { cookie: `${SESSION_COOKIE}=${cookie}`, 'content-type': 'application/x-www-form-urlencoded' },
      // No price here on purpose: the form no longer has that field.
      body: new URLSearchParams({ csrf, roomTypeId: roomId, days: '60' }),
      redirect: 'manual',
    });
    assert.equal(opened.status, 303);

    const after = await (await app.request(`/accommodations?id=${propertyId}&step=4`,
      { headers: { cookie: `${SESSION_COOKIE}=${cookie}` } })).text();
    assert.ok(!after.includes('ไปสร้างราคาและวันว่าง →'), 'the pricing step is done');
    assert.ok(after.includes('ต้องเผยแพร่ที่พักก่อน'),
      'one form did the pricing; publishing is what is left, and it must say so');
    /*
      The on-sale tag itself needs a property complete enough to publish,
      which this fixture deliberately is not. It is covered in
      accommodation-desk.test.ts, whose fixture publishes.
    */
  });

  test('a refusal comes back as a sentence on the page, not a crash', async () => {
    const answer = await app.request(`/accommodations/${propertyId}/open-for-sale`, {
      method: 'POST',
      headers: { cookie: `${SESSION_COOKIE}=${cookie}`, 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ csrf, roomTypeId: roomId, priceTHB: '1500', days: '5000' }),
      redirect: 'manual',
    });
    assert.ok(answer.status < 500, 'a bad number is the operator being human, not a server fault');
  });
});

describe('the open-for-sale form asks for a price only once', () => {
  test('the form has no price field, and names the price it will use', async () => {
    const page = await (await app.request(`/accommodations?id=${propertyId}&step=5`,
      { headers: { cookie: `${SESSION_COOKIE}=${cookie}` } })).text();
    const form = page.slice(page.indexOf('/open-for-sale'), page.indexOf('/rate-plans'));
    assert.ok(!form.includes('name="priceTHB"'),
      'the price is on the room card; asking again is the confusion this removed');
    assert.ok(form.includes('฿1,500'), 'the dropdown must show what it will sell at');
  });
});
