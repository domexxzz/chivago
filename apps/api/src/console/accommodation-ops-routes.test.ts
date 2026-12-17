import { strict as assert } from 'node:assert';
import { beforeEach, describe, test } from 'node:test';

import { openTestDb, type DB } from '../db-node.ts';
import { hashApiKey, resolveSession, SESSION_COOKIE } from '../host-auth.ts';
import { consoleRoutes, __csrfFor } from './routes.ts';
import * as svc from '../accommodation-service.ts';
import { reservationLedger } from '../accommodation-desk.ts';
import { roomBoard, roomsOf } from '../accommodation-rooms.ts';
import { paymentSummary } from '../accommodation-payments.ts';
import { OPS_VIEWS } from './accommodation-ops.ts';
import { hotelFixture } from '../accommodation-fixture.ts';

/*
  THE OPERATIONS SCREENS OVER THE WIRE.

  accommodation-operations.test.ts proves the rules; this proves the console
  can reach them. Two things only the console gets wrong, and both of them
  silently: a view that throws renders a broken page rather than a wrong
  number, and a POST path missing from the operator allowlist in routes.ts
  renders a button that answers 403 when a desk presses it. A page that lists
  seven screens and 403s on three is worse than one that lists four.
*/

let db: DB;
let app: ReturnType<typeof consoleRoutes>;
let cookie = '';
let csrf = '';
let propertyId = '';
let roomId = '';

const KEY = 'chv_OPSAA-OPSBB-OPSCC-OPSDD';
const ahead = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

const get = (path: string) =>
  app.request(path, { headers: { cookie: `${SESSION_COOKIE}=${cookie}` } });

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
  const session = resolveSession(db, cookie);
  assert.ok(session);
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
  svc.addRoomNumbers(db, 'op-stay', propertyId, { roomTypeId: roomId, floors: 1, perFloor: 3 });
});

const booking = () => svc.createReservation(db, 'op-stay', propertyId, {
  roomTypeId: roomId, guestName: 'Pim Srisai', guestPhone: '0899998888',
  checkInDate: ahead(0), checkOutDate: ahead(2), rooms: 1, adults: 2, children: 0,
});

const priced = (totalTHB: number) => {
  const made = booking();
  db.prepare('UPDATE accommodation_reservations SET total_thb=? WHERE id=?').run(totalTHB, made.id);
  return made;
};

const units = () => svc.roomUnits(db, 'op-stay', propertyId);
const entryFor = (id: string) =>
  reservationLedger(db, 'op-stay', propertyId).find((entry) => entry.reservationId === id);

describe('every operations screen renders', () => {
  for (const view of OPS_VIEWS) {
    test(`${view} answers 200 with something on it`, async () => {
      booking();
      const res = await get(`/accommodations?id=${propertyId}&view=${view}`);
      assert.equal(res.status, 200, `${view} answered ${res.status}`);
      const page = await res.text();
      assert.ok(page.includes('class="ops-panel"'), `${view} rendered no operations panel`);
      assert.ok(page.includes('class="ops-nav"'), `${view} rendered no way back to the others`);
    });
  }

  test('a property with no bookings says so rather than failing', async () => {
    const res = await get(`/accommodations?id=${propertyId}&view=desk`);
    assert.equal(res.status, 200);
    assert.ok((await res.text()).includes('ไม่มีผู้เข้าพักในวันที่เลือก'));
  });

  test('a view name nobody recognises falls back to the step editor, not an error', async () => {
    const res = await get(`/accommodations?id=${propertyId}&view=nonsense`);
    assert.equal(res.status, 200);
    assert.ok(!(await res.text()).includes('class="ops-panel"'));
  });

  test('the step editor offers a way into the operations screens', async () => {
    const page = await (await get(`/accommodations?id=${propertyId}&step=1`)).text();
    assert.ok(page.includes(`view=dashboard`), 'the editor must link to the operations screens');
  });

  test('the desk screen shows the rooms a booking could go in', async () => {
    booking();
    const page = await (await get(`/accommodations?id=${propertyId}&view=desk`)).text();
    for (const unit of units()) {
      assert.ok(page.includes(`value="${unit.id}"`), `room ${unit.roomNumber} should be offerable`);
    }
  });

  test('the room board shows every room, and the grid a row each', async () => {
    const board = await (await get(`/accommodations?id=${propertyId}&view=rooms`)).text();
    const grid = await (await get(`/accommodations?id=${propertyId}&view=grid`)).text();
    for (const unit of units()) {
      assert.ok(board.includes(unit.roomNumber), `${unit.roomNumber} missing from the board`);
      assert.ok(grid.includes(unit.roomNumber), `${unit.roomNumber} missing from the grid`);
    }
  });

  test('a date carried in the query is the date the screen is built for', async () => {
    const page = await (await get(`/accommodations?id=${propertyId}&view=desk&opsDate=${ahead(30)}`)).text();
    assert.ok(page.includes(`value="${ahead(30)}"`), 'the picker must hold the date asked for');
  });
});

/*
  THE PANEL THAT SAYS WHETHER ANYBODY CAN BOOK.

  This is the gap the whole feature closed: a property with four room types
  and one of them priced looked finished from inside the editor, sat in
  draft, and told travellers only "ยังจองไม่ได้". Every assertion below is a
  fact the operator could not previously see from the console.
*/
describe('the console says whether the property can be booked', () => {
  const openOne = async () => {
    /* The room already carries a price, so this is the one-press path. */
    const res = await post(`/accommodations/${propertyId}/open-for-sale`,
      { csrf, roomTypeId: roomId, days: '90' });
    assert.equal(res.status, 303, `open-for-sale answered ${res.status}`);
  };

  test('a draft with nothing set up says so, and does not claim to be bookable', async () => {
    const page = await (await get(`/accommodations?id=${propertyId}&step=1`)).text();
    assert.ok(page.includes('class="sale-status off"'), 'the panel must read as not-for-sale');
    assert.ok(page.includes('ยังจองไม่ได้'));
    assert.ok(page.includes('ยังเป็นฉบับร่าง'));
  });

  test('IT NAMES EVERY ROOM AND WHAT THAT ROOM IS STUCK ON', async () => {
    const page = await (await get(`/accommodations?id=${propertyId}&step=1`)).text();
    assert.ok(page.includes('Deluxe'), 'the room must be named');
    assert.ok(page.includes('ยังไม่มีแพ็กเกจราคาและวันเปิดขาย'),
      'and the panel must say what it is waiting for');
  });

  test('a room with a price gets a one-press button; one without is sent to add a price', async () => {
    const withPrice = await (await get(`/accommodations?id=${propertyId}&step=1`)).text();
    assert.ok(withPrice.includes('เปิดขาย 90 วัน'), 'a priced room is one press from being on sale');

    db.prepare('UPDATE accommodation_room_types SET min_rate_thb=NULL WHERE id=?').run(roomId);
    const without = await (await get(`/accommodations?id=${propertyId}&step=1`)).text();
    assert.ok(without.includes('ไปใส่ราคา'), 'an unpriced room must be sent to the price field');
    assert.ok(!without.includes('เปิดขาย 90 วัน'),
      'offering to open a room with no price would only produce a refusal');
  });

  test('pressing it from the panel actually puts the room on sale', async () => {
    await openOne();
    const page = await (await get(`/accommodations?id=${propertyId}&step=1`)).text();
    assert.ok(page.includes('90 คืน'), 'the nights it opened must be visible');
    assert.ok(!page.includes('ยังไม่มีแพ็กเกจราคาและวันเปิดขาย'),
      'it is no longer waiting on a rate plan');
  });

  test('a ready room still says the property itself is holding it back', async () => {
    await openOne();
    const page = await (await get(`/accommodations?id=${propertyId}&step=1`)).text();
    assert.ok(page.includes('ห้องพร้อมแล้ว แต่ที่พักยังไม่ได้เผยแพร่'),
      'the gate that caught everybody out must be named, not implied');
  });

  test('a room ready to sell does not say it is taking bookings while booking is off', async () => {
    const published = hotelFixture();
    const here = consoleRoutes(published.db);
    const page = async () => {
      published.db.prepare('UPDATE hosts SET api_key_hash=? WHERE id=?').run(hashApiKey(KEY), published.operatorId);
      const login = await here.request('/login', {
        method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ key: KEY, reviewer: 'Desk' }),
      });
      const session = /chivago_host=([^;]+)/.exec(login.headers.get('set-cookie') ?? '')?.[1] ?? '';
      const res = await here.request(`/accommodations?id=${published.propertyId}&step=1`, {
        headers: { cookie: `${SESSION_COOKIE}=${session}` },
      });
      return res.text();
    };
    published.db.prepare('UPDATE accommodation_inventory SET stay_date=date(stay_date,?)').run('+400 days');
    published.db.prepare('UPDATE accommodation_room_rates SET stay_date=date(stay_date,?)').run('+400 days');
    const before = process.env.CHIVAGO_STAY_BOOKING;
    try {
      delete process.env.CHIVAGO_STAY_BOOKING;
      assert.match(await page(), /รอเปิดระบบจองในแอป/);
      process.env.CHIVAGO_STAY_BOOKING = '1';
      assert.doesNotMatch(await page(), /รอเปิดระบบจองในแอป/);
    } finally {
      if (before === undefined) delete process.env.CHIVAGO_STAY_BOOKING;
      else process.env.CHIVAGO_STAY_BOOKING = before;
    }
  });

  test('a night can be closed from the page and opened again', async () => {
    await openOne();
    const closed = () => (db.prepare('SELECT COUNT(*) n FROM accommodation_inventory WHERE stop_sell=1')
      .get() as { n: number }).n;
    const set = (stopSell: string) => post(`/accommodations/${propertyId}/stop-sell`,
      { csrf, roomTypeId: roomId, startDate: ahead(5), endDate: ahead(6), stopSell });
    assert.equal((await set('1')).status, 303);
    assert.equal(closed(), 2);
    assert.equal((await set('')).status, 303);
    assert.equal(closed(), 0);
    assert.equal((await post(`/accommodations/${propertyId}/stop-sell`, { roomTypeId: roomId })).status, 403,
      'a forged post closed a night');
  });

  test('THE BLOCKERS ARE IN THAI, WITH A LINK TO THE STEP THAT CLEARS EACH', async () => {
    const page = await (await get(`/accommodations?id=${propertyId}&step=1`)).text();
    assert.ok(page.includes('กรอกนโยบายที่พักให้ครบ'), 'a Thai console must say it in Thai');
    assert.ok(!page.includes('Complete the property policies.'),
      'the English sentence must not leak through');
    assert.ok(page.includes(`id=${propertyId}&step=6`), 'and offer the way to fix it');
  });

  test('an English console gets the same blockers in English', async () => {
    const res = await app.request(`/accommodations?id=${propertyId}&step=1`, {
      headers: { cookie: `${SESSION_COOKIE}=${cookie}`, 'accept-language': 'en' },
    });
    const page = await res.text();
    assert.ok(page.includes('Complete the property policies.'));
    assert.ok(!page.includes('กรอกนโยบายที่พักให้ครบ'));
  });

  test('the count of sellable rooms is honest', async () => {
    const before = await (await get(`/accommodations?id=${propertyId}&step=1`)).text();
    assert.ok(before.includes('<b>0/1</b>'), 'nothing is on sale yet');
  });

  test('the panel is on the operations screens too, not only the editor', async () => {
    for (const view of ['dashboard', 'desk', 'reports']) {
      const page = await (await get(`/accommodations?id=${propertyId}&view=${view}`)).text();
      assert.ok(page.includes('class="sale-status'), `${view} lost the status panel`);
    }
  });

  test('STEP 5 KEEPS ONE FORM FOR OPENING A ROOM, NOT TWO', async () => {
    /*
      Step 5 used to carry a second, much longer form that also opened dates
      and set a price, and refused until the room count was confirmed. Two
      forms doing one job, one of them refusing, is how three of four room
      types sat unprepared without anybody noticing. The panel's per-room
      button is a shortcut to this same form's route, not a third way.
    */
    const page = await (await get(`/accommodations?id=${propertyId}&step=5`)).text();
    assert.ok(!page.includes('/availability"'), 'the per-date form must stay gone');
    assert.ok(!page.includes('เปิดขายและกำหนดราคารายวัน'), 'and so must its heading');
    assert.equal(page.split('class="stay-subpanel stay-quick-open"').length - 1, 1,
      'exactly one quick-open form belongs on the step');
    assert.ok(page.includes('เปิดขายแบบเร็ว'), 'and it must still be there');
  });

  test('the route behind the removed form is gone, not merely hidden', async () => {
    const res = await post(`/accommodations/${propertyId}/availability`,
      { csrf, roomTypeId: roomId, startDate: '2027-01-01', endDate: '2027-01-10' });
    /* 403, not 404: the operator allowlist refuses it before any route sees it. */
    assert.equal(res.status, 403, 'a form nobody can see must not stay reachable by hand');
  });

  test('the open-for-sale button on the panel is CSRF-checked like everything else', async () => {
    const res = await post(`/accommodations/${propertyId}/open-for-sale`,
      { roomTypeId: roomId, days: '90' });
    assert.equal(res.status, 403);
  });
});

describe('every button on those screens is reachable', () => {
  test('assigning and unassigning a room', async () => {
    const made = booking();
    const unit = units()[0]!;
    const on = await post(`/accommodations/reservations/${made.id}/assign`,
      { csrf, propertyId, view: 'desk', opsDate: ahead(0), unitId: unit.id });
    assert.equal(on.status, 303, `assign answered ${on.status}`);
    assert.equal(roomsOf(db, made.id).length, 1);
    assert.ok(on.headers.get('location')?.includes('view=desk'), 'it must land back on the desk');

    const off = await post(`/accommodations/reservations/${made.id}/unassign`,
      { csrf, propertyId, view: 'desk', opsDate: ahead(0), unitId: unit.id });
    assert.equal(off.status, 303);
    assert.equal(roomsOf(db, made.id).length, 0);
  });

  test('confirming a booking and marking a no-show', async () => {
    const pending = booking();
    db.prepare("UPDATE accommodation_reservations SET status='pending',confirmed_at=NULL WHERE id=?")
      .run(pending.id);
    assert.equal((await post(`/accommodations/reservations/${pending.id}/confirm`,
      { csrf, propertyId, view: 'desk' })).status, 303);
    assert.equal(entryFor(pending.id)?.status, 'confirmed');

    const missed = booking();
    assert.equal((await post(`/accommodations/reservations/${missed.id}/no-show`,
      { csrf, propertyId, view: 'desk' })).status, 303);
    assert.equal(entryFor(missed.id)?.status, 'no_show');
  });

  test('taking a payment and giving part of it back', async () => {
    const made = priced(3600);
    assert.equal((await post(`/accommodations/reservations/${made.id}/payment`,
      { csrf, propertyId, view: 'desk', method: 'cash_on_arrival', amountTHB: '1000' })).status, 303);
    assert.equal(paymentSummary(db, 'op-stay', made.id).paidTHB, 1000);

    assert.equal((await post(`/accommodations/reservations/${made.id}/refund`,
      { csrf, propertyId, view: 'desk', amountTHB: '400' })).status, 303);
    assert.equal(paymentSummary(db, 'op-stay', made.id).paidTHB, 600);
  });

  test('a payment the app pretended is named as pretend, beside what is really owed', async () => {
    const made = priced(3600);
    const payment = db.prepare(`INSERT INTO accommodation_payments
      (id,reservation_id,method,amount_thb,status,reference,demo,created_at,paid_at)
      VALUES ('demo-1',?,'promptpay',3600,'paid','DEMO-1',1,?,?)`);
    const at = new Date().toISOString();
    payment.run(made.id, at, at);
    const page = await (await get(`/accommodations?id=${propertyId}&view=desk&opsDate=${ahead(0)}`)).text();
    assert.match(page, /แอปจำลองการจ่าย ฿3,600 ยังไม่ได้รับเงินจริง/);
    assert.match(page, /class="ops-pay due"/);
    assert.doesNotMatch(page, /class="ops-pay ok"/);
  });

  test('shutting a room on a full night says which night is now short', async () => {
    const stay = { roomTypeId: roomId, guestName: 'Pim', guestPhone: '0811112222', rooms: '3', adults: '3', children: '0',
      checkInDate: ahead(2), checkOutDate: ahead(3) };
    svc.createReservation(db, 'op-stay', propertyId, stay);
    const step = async () => (await get(`/accommodations?id=${propertyId}&step=4`)).text();
    assert.doesNotMatch(await step(), /class="stay-unit-short"/);
    const unitId = units()[0]!.id;
    assert.equal((await post(`/accommodations/${propertyId}/rooms/${unitId}/status`,
      { csrf, status: 'out_of_service' })).status, 303);
    assert.match(await step(), new RegExp(`${ahead(2)} มีคนจองไว้ 3 ห้อง แต่ใช้ได้ 2 ห้อง`));
  });

  test('marking a room clean', async () => {
    const unit = units()[0]!;
    db.prepare("UPDATE accommodation_room_units SET housekeeping='cleaning' WHERE id=?").run(unit.id);
    const res = await post(`/accommodations/${propertyId}/rooms/${unit.id}/housekeeping`,
      { csrf, propertyId, view: 'housekeeping', state: 'ready' });
    assert.equal(res.status, 303, `housekeeping answered ${res.status}`);
    const board = roomBoard(db, 'op-stay', propertyId, ahead(0));
    assert.equal(board.find((entry) => entry.unit.id === unit.id)?.unit.housekeeping, 'ready');
  });

  test('checking in from the room board comes back to the room board', async () => {
    const made = booking();
    const res = await post(`/accommodations/reservations/${made.id}/check-in`,
      { csrf, propertyId, view: 'rooms', opsDate: ahead(0), roomNumber: '' });
    assert.equal(res.status, 303);
    assert.ok(res.headers.get('location')?.includes('view=rooms'),
      'a desk must not be thrown onto a list it was not looking at');
  });

  test('a refusal comes back as a sentence on the page, not a crash', async () => {
    const first = booking();
    const second = booking();
    const unit = units()[0]!;
    await post(`/accommodations/reservations/${first.id}/assign`,
      { csrf, propertyId, view: 'desk', unitId: unit.id });
    const clash = await post(`/accommodations/reservations/${second.id}/assign`,
      { csrf, propertyId, view: 'desk', unitId: unit.id });
    assert.equal(clash.status, 303);
    assert.ok(clash.headers.get('location')?.includes('error='), 'the reason must travel back');
  });

  test('WITHOUT A CSRF TOKEN NOTHING HERE WORKS', async () => {
    const made = booking();
    for (const path of ['confirm', 'no-show', 'assign', 'unassign', 'payment', 'refund']) {
      const res = await post(`/accommodations/reservations/${made.id}/${path}`, { propertyId, view: 'desk' });
      assert.equal(res.status, 403, `${path} accepted a forged post`);
    }
    const room = await post(`/accommodations/${propertyId}/rooms/${units()[0]!.id}/housekeeping`,
      { propertyId, state: 'ready' });
    assert.equal(room.status, 403, 'housekeeping accepted a forged post');
  });
});
