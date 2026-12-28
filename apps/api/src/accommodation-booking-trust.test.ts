import { strict as assert } from 'node:assert';
import { before, describe, test } from 'node:test';

/**
 * Who may say a payment landed, and what stops a room being sold twice.
 *
 * `accommodation-booking.test.ts` proves the pricing and the flow;
 * `accommodation-booking-routes.test.ts` proves the wiring. This file is
 * about the two things that cost real money when they are wrong:
 *
 *   1. the app used to settle its OWN online payment. Anybody who could
 *      reach `/accommodation/payments/:id/settle` could post
 *      {outcome:'paid'} and get a confirmed booking, and the hotel's desk
 *      screens would report it as paid for. Nothing had been paid.
 *   2. a room held by one traveller must be gone for the next one, and must
 *      come back if the first walks away.
 *
 * Driven over the wire rather than against the services, because both are
 * properties of what an attacker can REACH, and a service call cannot tell
 * you which door is open.
 */

delete process.env.CHIVAGO_OPEN_IDENTITY;
process.env.CHIVAGO_DB = ':memory:';
process.env.CHIVAGO_STAY_BOOKING = '1';
process.env.CHIVAGO_HOST_SECRET = 'test-host-secret-for-trust';

const { app, db } = await import('./server-node.ts');
const service = await import('./accommodation-service.ts');
const { openFixtureBookings } = await import('./accommodation-fixture.ts');

type Body = { ok: boolean; data?: any; code?: string; error?: string };
const json = async (res: Response) => (await res.json()) as Body;
const post = (path: string, body: unknown, key?: string) => app.request(path, {
  method: 'POST',
  headers: { 'content-type': 'application/json', ...(key ? { 'x-chivago-device-key': key } : {}) },
  body: JSON.stringify(body ?? {}),
});

/** The seam a provider's webhook will replace. Reachable only with the team's secret. */
const asProvider = (paymentId: string, outcome: 'paid' | 'failed' = 'paid', secret?: string) => app.request(
  `/internal/accommodation/payments/${paymentId}/settle`,
  {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-host-secret': secret ?? process.env.CHIVAGO_HOST_SECRET ?? '',
    },
    body: JSON.stringify({ outcome }),
  },
);

const daysAhead = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

/*
  EACH GROUP BOOKS ITS OWN WEEK.

  There is one room, which is the whole point of the file, so a reservation
  one test leaves behind would read as "sold out" to the next and the failure
  would say nothing about what was being tested. Separate windows keep each
  group's story its own, and the half-open interval work in the last group
  still happens inside a single window.
*/
let CHECK_IN = daysAhead(40);
let CHECK_OUT = daysAhead(42);
let WEEK = 40;
const nextWeek = (): number => {
  WEEK += 5;
  CHECK_IN = daysAhead(WEEK);
  CHECK_OUT = daysAhead(WEEK + 2);
  return WEEK;
};

let ana = '';
let bo = '';
let roomId = '';
let rateId = '';

before(async () => {
  ana = (await json(await post('/devices', { displayName: 'Ana', label: 'Ana' }))).data.deviceKey;
  bo = (await json(await post('/devices', { displayName: 'Bo', label: 'Bo' }))).data.deviceKey;
  db.prepare("INSERT INTO hosts (id,name,type) VALUES ('op-trust','Trust Stay','operator')").run();

  const property = service.createProperty(db, 'op-trust', {
    nameTh: 'สีชังทรัสต์', nameEn: 'Sichang Trust', propertyType: 'resort',
    descriptionTh: 'ที่พักสำหรับทดสอบ', descriptionEn: 'A property for tests.',
  });
  const propertyId = property.id;
  service.updateLocation(db, 'op-trust', propertyId, {
    country: 'Thailand', province: 'Chonburi', district: 'Ko Sichang', subdistrict: 'Tha Thewawong',
    addressLine: '2 Seaside Road', postalCode: '20120', lat: 13.159, lng: 100.805,
    phone: '0812345679', email: 'trust@example.com',
  });
  service.updateFacilities(db, 'op-trust', propertyId, {
    checkInFrom: '14:00', checkInUntil: '23:00', checkOutUntil: '12:00', staffLanguages: 'ไทย',
    photoUrl: 'https://example.com/p.webp', photoCategory: 'exterior', photoAlt: 'Outside',
  });
  /* ONE room, so "the last room" is a real situation and not a contrivance. */
  roomId = service.addRoomType(db, 'op-trust', propertyId, {
    name: 'The only room', internalName: 'ONE', externalCode: 'O1', totalRooms: 1,
    minRateTHB: 1000, maxRateTHB: 3000, maxAdults: 2, maxChildren: 1, freeChildren: 1,
    maxExtraBeds: 0, sizeSqm: 24, bathrooms: 1, bedType: 'Queen', bedCount: 1, viewName: 'Sea',
    photoUrl: 'https://example.com/r.webp', photoCategory: 'wide', photoAlt: 'Room',
  });
  rateId = service.addRatePlan(db, 'op-trust', propertyId, {
    roomTypeId: roomId, name: 'Standard', breakfastIncluded: '0', includedGuests: 2,
    cancellationPolicy: 'Free until 3 days before.', paymentPolicy: 'Pay at the property.',
    minAdvanceDays: 0, maxAdvanceDays: 365, minNights: 1, maxNights: 14,
  });
  service.setRateAndAvailability(db, 'op-trust', propertyId, {
    roomTypeId: roomId, ratePlanId: rateId, startDate: daysAhead(40), endDate: daysAhead(220),
    roomsForSale: 1, priceTHB: 1200, minStay: 1, maxStay: 7,
  });
  service.savePolicies(db, 'op-trust', propertyId, {
    cancellation: 'Free.', payment: 'At property.', children: 'Free under 6.',
    extraBed: 'None.', pets: 'None.', smoking: 'None.', deposit: 'None.',
  });
  service.publishProperty(db, 'op-trust', propertyId);
  openFixtureBookings(db, 'op-trust', propertyId);
});

const stay = (extra: Record<string, unknown> = {}) => ({
  roomTypeId: roomId, ratePlanId: rateId, checkIn: CHECK_IN, checkOut: CHECK_OUT,
  rooms: 1, adults: 2, children: 0, guestName: 'A Guest', guestPhone: '0899998888',
  ...extra,
});

/** Take the room and ask to pay for it. Hands back the payment id. */
const holdAndStartPaying = async (key: string, method: string, extra: Record<string, unknown> = {}) => {
  const hold = await json(await post('/accommodation/holds', stay(extra), key));
  assert.ok(hold.ok, hold.error);
  const payment = await json(await post(`/accommodation/holds/${hold.data.id}/payment`, { method }, key));
  assert.ok(payment.ok, payment.error);
  return { holdId: hold.data.id as string, paymentId: payment.data.id as string };
};

/**
 * Let go of whatever is being held, and move the clock on.
 *
 * The holds are AGED rather than deleted: one person may only take so many
 * rooms an hour (`assertMayHold`), and a file this size would trip that limit
 * long before it finished. Pushing `created_at` back two hours is what the
 * passage of time would do, and it leaves the history where it is - deleting
 * the rows would quietly disable a rule these tests are not here to disable.
 */
const letGo = () => {
  const old = new Date(Date.now() - 2 * 60 * 60_000).toISOString();
  db.prepare("UPDATE accommodation_payments SET status='failed' WHERE status='pending'").run();
  db.prepare("UPDATE accommodation_booking_holds SET status='abandoned' WHERE status='pending'").run();
  db.prepare('UPDATE accommodation_booking_holds SET created_at=?').run(old);
};

describe('a traveller cannot say their own online payment landed', () => {
  test('posting {outcome:paid} for a PromptPay payment is refused', async () => {
    nextWeek();
    const { paymentId } = await holdAndStartPaying(ana, 'promptpay');
    const forged = await post(`/accommodation/payments/${paymentId}/settle`, { outcome: 'paid' }, ana);
    const body = await json(forged);
    assert.equal(body.ok, false);
    assert.equal(body.code, 'PAYMENT_NOT_CONFIRMED_HERE');
    letGo();
  });

  test('a card payment is refused the same way', async () => {
    nextWeek();
    const { paymentId } = await holdAndStartPaying(ana, 'card');
    const body = await json(await post(`/accommodation/payments/${paymentId}/settle`, { outcome: 'paid' }, ana));
    assert.equal(body.ok, false);
    assert.equal(body.code, 'PAYMENT_NOT_CONFIRMED_HERE');
    letGo();
  });

  test('the refusal writes NO reservation - not a pending one, not any', async () => {
    nextWeek();
    const before = db.prepare('SELECT count(*) n FROM accommodation_reservations').get() as { n: number };
    const { paymentId } = await holdAndStartPaying(ana, 'promptpay');
    await post(`/accommodation/payments/${paymentId}/settle`, { outcome: 'paid' }, ana);
    const after = db.prepare('SELECT count(*) n FROM accommodation_reservations').get() as { n: number };
    assert.equal(after.n, before.n, 'a refused forgery must leave nothing behind');
    letGo();
  });

  test('and the payment is still pending afterwards, not marked paid', async () => {
    nextWeek();
    const { paymentId } = await holdAndStartPaying(ana, 'promptpay');
    await post(`/accommodation/payments/${paymentId}/settle`, { outcome: 'paid' }, ana);
    const payment = db.prepare('SELECT status,paid_at FROM accommodation_payments WHERE id=?')
      .get(paymentId) as { status: string; paid_at: string | null };
    assert.equal(payment.status, 'pending');
    assert.equal(payment.paid_at, null);
    letGo();
  });

  test('giving UP is still theirs to do, whatever the method', async () => {
    nextWeek();
    /*
      Walking away from a card form claims nothing about money. Refusing it
      would strand the hold until it timed out, with the room off sale for
      somebody who had already left.
    */
    const { paymentId } = await holdAndStartPaying(ana, 'promptpay');
    const body = await json(await post(`/accommodation/payments/${paymentId}/settle`, { outcome: 'failed' }, ana));
    assert.equal(body.ok, false);
    assert.equal(body.code, 'PAYMENT_DECLINED', 'a declined payment, not a trust refusal');
    letGo();
  });

  test('paying AT THE PROPERTY is theirs to confirm, because it claims no money', async () => {
    nextWeek();
    /*
      The honest path, and the one that makes booking work without a payment
      rail: the row is worth zero, the balance stays owing on the
      reservation, and the desk is handed the cash.
    */
    const { paymentId } = await holdAndStartPaying(ana, 'cash_on_arrival');
    const body = await json(await post(`/accommodation/payments/${paymentId}/settle`, { outcome: 'paid' }, ana));
    assert.ok(body.ok, body.error);
    assert.ok(body.data.reference, 'a real booking with a real reference');
    await post(`/accommodation/bookings/${body.data.reservationId}/cancel`, {}, ana);
    letGo();
  });
});

describe('the door that stands in for a payment provider', () => {
  test('it settles an online payment, which the traveller could not', async () => {
    nextWeek();
    const { paymentId } = await holdAndStartPaying(ana, 'promptpay');
    const refused = await json(await post(`/accommodation/payments/${paymentId}/settle`, { outcome: 'paid' }, ana));
    assert.equal(refused.ok, false, 'the traveller is refused');
    const settled = await json(await asProvider(paymentId, 'paid'));
    assert.ok(settled.ok, settled.error);
    assert.ok(settled.data.reference);
    await post(`/accommodation/bookings/${settled.data.reservationId}/cancel`, {}, ana);
    letGo();
  });

  test('without the secret it is just closed', async () => {
    nextWeek();
    const { paymentId } = await holdAndStartPaying(ana, 'promptpay');
    const body = await json(await asProvider(paymentId, 'paid', 'not-the-secret'));
    assert.equal(body.ok, false);
    assert.equal(body.code, 'FORBIDDEN');
    letGo();
  });

  test('an unknown payment id is a 404, not a way to probe', async () => {
    nextWeek();
    const body = await json(await asProvider('no-such-payment', 'paid'));
    assert.equal(body.ok, false);
    assert.equal(body.code, 'PAYMENT_NOT_FOUND');
  });

  test('settling twice hands back the SAME booking, not a second one', async () => {
    nextWeek();
    /*
      A provider that delivers its webhook twice must not produce two
      reservations for one room. The hold carries the reservation it already
      wrote, and the second settlement reads it back.
    */
    const { paymentId } = await holdAndStartPaying(ana, 'promptpay');
    const first = await json(await asProvider(paymentId, 'paid'));
    assert.ok(first.ok, first.error);
    const again = await json(await asProvider(paymentId, 'paid'));
    assert.ok(again.ok, again.error);
    assert.equal(again.data.reservationId, first.data.reservationId, 'one room, one reservation');
    const count = db.prepare('SELECT count(*) n FROM accommodation_reservations WHERE id=?')
      .get(first.data.reservationId) as { n: number };
    assert.equal(count.n, 1);
    await post(`/accommodation/bookings/${first.data.reservationId}/cancel`, {}, ana);
    letGo();
  });
});

describe('one room cannot go to two people', () => {
  test('a room held by one traveller is already gone for the next', async () => {
    nextWeek();
    await holdAndStartPaying(ana, 'promptpay');
    const second = await json(await post('/accommodation/holds', stay(), bo));
    assert.equal(second.ok, false, 'the last room was already claimed');
    assert.equal(second.code, 'SOLD_OUT');
    letGo();
  });

  test('a booked room is gone for everybody, not only for the next hold', async () => {
    nextWeek();
    const { paymentId } = await holdAndStartPaying(ana, 'promptpay');
    const booked = await json(await asProvider(paymentId, 'paid'));
    assert.ok(booked.ok, booked.error);
    const second = await json(await post('/accommodation/holds', stay(), bo));
    assert.equal(second.ok, false);
    assert.equal(second.code, 'SOLD_OUT');
    await post(`/accommodation/bookings/${booked.data.reservationId}/cancel`, {}, ana);
    letGo();
  });

  test('letting go of a hold gives the room back', async () => {
    nextWeek();
    const { holdId } = await holdAndStartPaying(ana, 'promptpay');
    assert.ok(holdId);
    letGo();
    const second = await json(await post('/accommodation/holds', stay(), bo));
    assert.ok(second.ok, 'the room came back when the first traveller let go');
    letGo();
  });

  test('an EXPIRED hold stops counting, so the room returns by itself', async () => {
    nextWeek();
    /*
      Availability filters on `expires_at` rather than on the status, so a
      window that has closed frees the room whether or not the sweep has run
      yet. Without that a crash between the two would take a room off sale
      for good.
    */
    const { holdId } = await holdAndStartPaying(ana, 'promptpay');
    db.prepare('UPDATE accommodation_booking_holds SET expires_at=? WHERE id=?')
      .run(new Date(Date.now() - 60_000).toISOString(), holdId);
    const second = await json(await post('/accommodation/holds', stay(), bo));
    assert.ok(second.ok, 'the window had closed, so the room was free');
    letGo();
  });

  test('a stay that only OVERLAPS the held nights is refused too', async () => {
    nextWeek();
    /*
      The bug this guards is an off-by-one on the half-open interval: a
      booking that checks out on the day another checks in shares no night
      and must be allowed, while one that straddles a held night must not.
    */
    await holdAndStartPaying(ana, 'promptpay');
    const straddling = await json(await post('/accommodation/holds', stay({
      checkIn: daysAhead(WEEK + 1), checkOut: daysAhead(WEEK + 3), guestName: 'Bo Traveller',
    }), bo));
    assert.equal(straddling.ok, false, 'it shares the second night');
    assert.equal(straddling.code, 'SOLD_OUT');
    letGo();
  });

  test('a stay that only TOUCHES it, sharing no night, is allowed', async () => {
    nextWeek();
    await holdAndStartPaying(ana, 'promptpay');
    const after = await json(await post('/accommodation/holds', stay({
      checkIn: CHECK_OUT, checkOut: daysAhead(WEEK + 4), guestName: 'Bo Traveller',
    }), bo));
    assert.ok(after.ok, 'checking in the day the other leaves shares no night');
    letGo();
  });
});
