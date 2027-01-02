import { strict as assert } from 'node:assert';
import { after, before, describe, test } from 'node:test';

/**
 * Booking a room over the wire.
 *
 * `accommodation-booking.test.ts` proves the rules. This proves the wiring a
 * phone sees: that a price cannot be chosen by the client, that one traveller
 * cannot touch another's booking, and that a room really does leave the
 * public room list the moment it is taken.
 */

delete process.env.CHIVAGO_OPEN_IDENTITY;
process.env.CHIVAGO_DB = ':memory:';
process.env.CHIVAGO_STAY_BOOKING = '1';
/*
  An online payment is settled by the provider's door, never by the traveller
  who owes the money (accommodation-booking.ts, `settledByTraveller`). There
  is no provider yet, so the team's own door stands in for one, and these
  tests need its secret to walk the happy path at all. A local string: it
  exists only inside this process.
*/
process.env.CHIVAGO_HOST_SECRET = 'test-host-secret-for-routes';

const { app, db } = await import('./server-node.ts');
const service = await import('./accommodation-service.ts');
const { openFixtureBookings } = await import('./accommodation-fixture.ts');
const { stopTakingBookings } = await import('./accommodation-opening.ts');

type Body = { ok: boolean; data?: any; code?: string; error?: string; meta?: any };
const json = async (res: Response) => (await res.json()) as Body;
const post = (path: string, body: unknown, key?: string) => app.request(path, {
  method: 'POST',
  headers: { 'content-type': 'application/json', ...(key ? { 'x-chivago-device-key': key } : {}) },
  body: JSON.stringify(body ?? {}),
});
const get = (path: string, key?: string) =>
  app.request(path, { headers: key ? { 'x-chivago-device-key': key } : {} });

const daysAhead = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const CHECK_IN = daysAhead(20);
const CHECK_OUT = daysAhead(22);

let ana: string;
let bo: string;
let propertyId = '';
let listingId = '';
let roomId = '';
let rateId = '';

before(async () => {
  ana = (await json(await post('/devices', { displayName: 'Ana', label: 'Ana' }))).data.deviceKey;
  bo = (await json(await post('/devices', { displayName: 'Bo', label: 'Bo' }))).data.deviceKey;
  db.prepare("INSERT INTO hosts (id,name,type) VALUES ('op-stay','Sichang Stay','operator')").run();

  const property = service.createProperty(db, 'op-stay', {
    nameTh: 'สีชังซีวิว', nameEn: 'Sichang Seaview', propertyType: 'resort',
    descriptionTh: 'รีสอร์ตริมทะเล', descriptionEn: 'A seaside resort.',
  });
  propertyId = property.id;
  service.updateLocation(db, 'op-stay', propertyId, {
    country: 'Thailand', province: 'Chonburi', district: 'Ko Sichang', subdistrict: 'Tha Thewawong',
    addressLine: '1 Seaside Road', postalCode: '20120', lat: 13.159, lng: 100.805,
    phone: '0812345678', email: 'stay@example.com',
  });
  service.updateFacilities(db, 'op-stay', propertyId, {
    checkInFrom: '14:00', checkInUntil: '23:00', checkOutUntil: '12:00', staffLanguages: 'ไทย',
    photoUrl: 'https://example.com/p.webp', photoCategory: 'exterior', photoAlt: 'Outside',
  });
  roomId = service.addRoomType(db, 'op-stay', propertyId, {
    name: 'Deluxe', internalName: 'DLX', externalCode: 'D1', totalRooms: 2,
    minRateTHB: 1500, maxRateTHB: 3500, maxAdults: 2, maxChildren: 1, freeChildren: 1,
    maxExtraBeds: 1, sizeSqm: 30, bathrooms: 1, bedType: 'King', bedCount: 1, viewName: 'Sea',
    photoUrl: 'https://example.com/r.webp', photoCategory: 'wide', photoAlt: 'Room',
  });
  rateId = service.addRatePlan(db, 'op-stay', propertyId, {
    roomTypeId: roomId, name: 'Breakfast', breakfastIncluded: '1', includedGuests: 2,
    cancellationPolicy: 'Free until 3 days before.', paymentPolicy: 'Pay at the property.',
    minAdvanceDays: 0, maxAdvanceDays: 365, minNights: 1, maxNights: 14,
  });
  service.setRateAndAvailability(db, 'op-stay', propertyId, {
    roomTypeId: roomId, ratePlanId: rateId, startDate: CHECK_IN, endDate: daysAhead(25),
    roomsForSale: 2, priceTHB: 1800, minStay: 1, maxStay: 7,
  });
  service.savePolicies(db, 'op-stay', propertyId, {
    cancellation: 'Free.', payment: 'At property.', children: 'Free under 6.',
    extraBed: 'THB 500.', pets: 'None.', smoking: 'None.', deposit: 'THB 1,000.',
  });
  listingId = service.publishProperty(db, 'op-stay', propertyId).listingId!;
  openFixtureBookings(db, 'op-stay', propertyId);
});

const stay = (extra: Record<string, unknown> = {}) => ({
  roomTypeId: roomId, ratePlanId: rateId, checkIn: CHECK_IN, checkOut: CHECK_OUT,
  rooms: 1, adults: 2, children: 0, guestName: 'Ana Traveller', guestPhone: '0899998888',
  ...extra,
});

/** The whole flow, as the app walks it. */
const book = async (key: string, extra: Record<string, unknown> = {}) => {
  const hold = await json(await post('/accommodation/holds', stay(extra), key));
  assert.ok(hold.ok, hold.error);
  const payment = await json(await post(
    `/accommodation/holds/${hold.data.id}/payment`, { method: 'promptpay' }, key,
  ));
  assert.ok(payment.ok, payment.error);
  const settled = await json(await asProvider(payment.data.id, 'paid'));
  assert.ok(settled.ok, settled.error);
  return settled.data;
};

/** The seam a payment provider's webhook will replace. See server.ts. */
const asProvider = (paymentId: string, outcome: 'paid' | 'failed' = 'paid') => app.request(
  `/internal/accommodation/payments/${paymentId}/settle`,
  {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-host-secret': process.env.CHIVAGO_HOST_SECRET ?? '' },
    body: JSON.stringify({ outcome }),
  },
);

describe('quoting over the wire', () => {
  test('the price comes back priced from the rates', async () => {
    const res = await json(await post('/accommodation/quote', stay(), ana));
    assert.ok(res.ok, res.error);
    assert.equal(res.data.nights, 2);
    assert.equal(res.data.totalTHB, 3600);
  });

  test('a price in the request body is ignored', async () => {
    const res = await json(await post('/accommodation/quote', { ...stay(), totalTHB: 1 }, ana));
    assert.equal(res.data.totalTHB, 3600);
  });

  test('a stay nobody opened is refused with a reason', async () => {
    const res = await json(await post('/accommodation/quote', stay({
      checkIn: daysAhead(300), checkOut: daysAhead(302),
    }), ana));
    assert.equal(res.ok, false);
    assert.equal(res.code, 'NO_INVENTORY');
  });
});

describe('booking over the wire', () => {
  test('a booking arrives with a reference and a demo payment', async () => {
    const booking = await book(ana);
    assert.equal(booking.status, 'confirmed');
    assert.equal(booking.totalTHB, 3600);
    assert.match(booking.reference, /^CHV-/);
    assert.equal(booking.payment.demo, true);
  });

  test('the room has left the public room list', async () => {
    // Two rooms exist; one is already booked by the test above.
    const before = await json(await get(
      `/listings/${listingId}/accommodation?checkIn=${CHECK_IN}&checkOut=${CHECK_OUT}`, ana,
    ));
    assert.equal(before.data.rooms[0].rates[0].availableRooms, 1);
    await book(bo, { guestName: 'Bo Traveller' });
    const after = await json(await get(
      `/listings/${listingId}/accommodation?checkIn=${CHECK_IN}&checkOut=${CHECK_OUT}`, ana,
    ));
    assert.equal(after.data.rooms[0].rates[0].availableRooms, 0);
    assert.equal(after.data.rooms[0].rates[0].available, false);
    assert.equal(after.data.rooms[0].rates[0].unavailableReason, 'sold_out');
  });

  test('a declined payment answers 402 and books nothing', async () => {
    // Nights of their own, so the rooms above are not in the way.
    const hold = await json(await post('/accommodation/holds', stay({
      checkIn: daysAhead(23), checkOut: daysAhead(24),
    }), bo));
    assert.ok(hold.ok, hold.error);
    const payment = await json(await post(`/accommodation/holds/${hold.data.id}/payment`, { method: 'card' }, bo));
    const res = await post(`/accommodation/payments/${payment.data.id}/settle`, { outcome: 'failed' }, bo);
    assert.equal(res.status, 402);
    assert.equal((await json(res)).code, 'PAYMENT_DECLINED');
    assert.equal((await json(await get('/accommodation/bookings', bo))).data.length, 1);
  });

  test('the sold-out room answers 409, not 400', async () => {
    const res = await post('/accommodation/holds', stay({ guestName: 'Too Late' }), ana);
    assert.equal(res.status, 409);
    assert.equal((await json(res)).code, 'SOLD_OUT');
  });
});

describe('whose booking is whose', () => {
  test('each traveller sees only their own', async () => {
    const mine = await json(await get('/accommodation/bookings', ana));
    const theirs = await json(await get('/accommodation/bookings', bo));
    assert.equal(mine.data.length, 1);
    assert.equal(theirs.data.length, 1);
    assert.notEqual(mine.data[0].reservationId, theirs.data[0].reservationId);
  });

  test('a traveller cannot cancel somebody else\'s booking', async () => {
    const theirs = (await json(await get('/accommodation/bookings', bo))).data[0];
    const res = await post(`/accommodation/bookings/${theirs.reservationId}/cancel`, {}, ana);
    assert.equal(res.status, 400);
    assert.equal((await json(res)).code, 'NOT_FOUND');
  });

  test('cancelling gives the room back to everybody else', async () => {
    const mine = (await json(await get('/accommodation/bookings', ana))).data[0];
    const res = await json(await post(
      `/accommodation/bookings/${mine.reservationId}/cancel`, { reason: 'Plans changed' }, ana,
    ));
    assert.ok(res.ok, res.error);
    assert.equal(res.data.status, 'cancelled');
    const after = await json(await get(
      `/listings/${listingId}/accommodation?checkIn=${CHECK_IN}&checkOut=${CHECK_OUT}`, ana,
    ));
    assert.equal(after.data.rooms[0].rates[0].availableRooms, 1);
  });
});

describe('with this property not taking bookings', () => {
  before(() => { stopTakingBookings(db, 'op-stay', propertyId); });
  after(() => { openFixtureBookings(db, 'op-stay', propertyId); });

  test('its rooms and prices still show, and it answers as a closed door would', async () => {
    const detail = await json(await get(
      `/listings/${listingId}/accommodation?checkIn=${CHECK_IN}&checkOut=${CHECK_OUT}`, ana,
    ));
    assert.equal(detail.data.bookingOpen, false);
    for (const path of ['/accommodation/quote', '/accommodation/holds']) {
      const res = await post(path, stay(), ana);
      assert.equal(res.status, 403, path);
      assert.equal((await json(res)).code, 'BOOKING_CLOSED', path);
    }
  });
});

describe('with booking switched off', () => {
  before(() => { delete process.env.CHIVAGO_STAY_BOOKING; });
  after(() => { process.env.CHIVAGO_STAY_BOOKING = '1'; });

  test('every step towards a new booking is refused, and says so', async () => {
    for (const path of [
      '/accommodation/quote', '/accommodation/holds',
      '/accommodation/holds/any/payment', '/accommodation/payments/any/settle',
    ]) {
      const res = await post(path, stay(), ana);
      assert.equal(res.status, 403, path);
      assert.equal((await json(res)).code, 'BOOKING_CLOSED', path);
    }
  });

  test('the room page tells the app not to offer it, and still shows the price', async () => {
    const res = await json(await get(
      `/listings/${listingId}/accommodation?checkIn=${CHECK_IN}&checkOut=${CHECK_OUT}`, ana,
    ));
    assert.equal(res.data.bookingOpen, false);
    assert.equal(res.data.rooms[0].rates[0].nightlyPriceTHB, 1800);
  });

  test('somebody who already has a room can still see it and let it go', async () => {
    const mine = (await json(await get('/accommodation/bookings', bo))).data[0];
    assert.equal(mine.status, 'confirmed');
    const res = await json(await post(`/accommodation/bookings/${mine.reservationId}/cancel`, {}, bo));
    assert.equal(res.data.status, 'cancelled');
  });
});
