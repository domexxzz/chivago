import { strict as assert } from 'node:assert';
import { beforeEach, describe, test } from 'node:test';

import { openTestDb, type DB } from './db-node.ts';
import {
  accommodationCalendar, addRatePlan, addRoomType, createProperty, createReservation,
  publicAccommodationDetail, publishProperty, savePolicies, setRateAndAvailability,
  updateFacilities, updateLocation,
} from './accommodation-service.ts';
import { openFixtureBookings } from './accommodation-fixture.ts';
import {
  HOLD_MINUTES, InvalidBooking, cancelTravellerBooking, expireHolds, holdStay, openHolds,
  quoteStay, settlePayment, startPayment, travellerBookings, type BookingView,
} from './accommodation-booking.ts';

let db: DB;
const NOW = new Date('2026-12-03T03:00:00.000Z');
const LATER = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);

let propertyId = '';
let roomId = '';
let rateId = '';

beforeEach(() => {
  db = openTestDb();
  db.prepare("INSERT INTO hosts (id,name,type) VALUES ('op-stay','Sichang Stay','operator')").run();
  const property = createProperty(db, 'op-stay', {
    nameTh: 'สีชังซีวิว', nameEn: 'Sichang Seaview', propertyType: 'resort',
    descriptionTh: 'รีสอร์ตขนาดเล็กริมทะเล', descriptionEn: 'A small seaside resort.',
  }, NOW);
  propertyId = property.id;
  updateLocation(db, 'op-stay', propertyId, {
    country: 'Thailand', province: 'Chonburi', district: 'Ko Sichang',
    subdistrict: 'Tha Thewawong', addressLine: '1 Seaside Road', postalCode: '20120',
    lat: 13.159, lng: 100.805, phone: '0812345678', email: 'stay@example.com',
  }, NOW);
  updateFacilities(db, 'op-stay', propertyId, {
    checkInFrom: '14:00', checkInUntil: '23:00', checkOutUntil: '12:00',
    staffLanguages: 'ไทย, English', amenity_wifi: '1',
    photoUrl: 'https://example.com/property.webp', photoCategory: 'exterior', photoAlt: 'Outside',
  }, NOW);
  roomId = addRoomType(db, 'op-stay', propertyId, {
    name: 'Deluxe Sea View', internalName: 'DLX-SV', externalCode: 'D01', totalRooms: 3,
    minRateTHB: 1500, maxRateTHB: 3500, maxAdults: 2, maxChildren: 1, freeChildren: 1,
    maxExtraBeds: 1, sizeSqm: 32, bathrooms: 1, bedType: 'King', bedCount: 1, viewName: 'Sea',
    photoUrl: 'https://example.com/deluxe.webp', photoCategory: 'wide', photoAlt: 'Room',
  }, NOW);
  rateId = addRatePlan(db, 'op-stay', propertyId, {
    roomTypeId: roomId, name: 'Breakfast included', breakfastIncluded: '1', includedGuests: 2,
    cancellationPolicy: 'Free cancellation until 3 days before arrival.',
    paymentPolicy: 'Pay at the property.', minAdvanceDays: 0, maxAdvanceDays: 365,
    minNights: 1, maxNights: 14,
  }, NOW);
  setRateAndAvailability(db, 'op-stay', propertyId, {
    roomTypeId: roomId, ratePlanId: rateId, startDate: '2026-12-10', endDate: '2026-12-12',
    roomsForSale: 3, priceTHB: 1800, minStay: 1, maxStay: 7,
  });
  savePolicies(db, 'op-stay', propertyId, {
    cancellation: 'Free until 3 days before arrival.', payment: 'Pay at property.',
    children: 'Under 6 free.', extraBed: 'THB 500.', pets: 'No pets.',
    smoking: 'No smoking.', deposit: 'THB 1,000.',
  }, NOW);
  publishProperty(db, 'op-stay', propertyId, NOW);
  openFixtureBookings(db, 'op-stay', propertyId);
});

const stay = (overrides: Record<string, unknown> = {}) => ({
  roomTypeId: roomId, ratePlanId: rateId,
  checkIn: '2026-12-10', checkOut: '2026-12-12',
  rooms: 1, adults: 2, children: 0, guestName: 'Pim Srisai', guestPhone: '0899998888',
  ...overrides,
});


/** Rooms left, with a sold-out refusal read as the zero it means. */
const roomsLeft = (overrides: Record<string, unknown> = {}, now = NOW): number => {
  try {
    return quoteStay(db, stay(overrides) as never, now).availableRooms;
  } catch (error) {
    if (error instanceof InvalidBooking && error.code === 'SOLD_OUT') return 0;
    throw error;
  }
};

/** Walk the whole flow the way the app does, and hand back the booking. */
const bookOne = (user: string, overrides: Record<string, unknown> = {}, now = NOW): BookingView => {
  const hold = holdStay(db, user, stay(overrides) as never, now);
  const payment = startPayment(db, user, hold.id, 'promptpay', now);
  const settled = settlePayment(db, user, payment.id, 'paid', now);
  assert.ok('reservationId' in settled, 'a paid payment should return the booking');
  return settled as BookingView;
};

describe('quoting a stay', () => {
  test('the price is the sum of the nights, times the rooms', () => {
    const quote = quoteStay(db, stay() as never, NOW);
    assert.equal(quote.nights, 2);
    assert.equal(quote.roomTotalTHB, 3600);
    assert.equal(quote.totalTHB, 3600);
    assert.equal(quote.availableRooms, 3);
  });

  test('two rooms cost twice as much', () => {
    assert.equal(quoteStay(db, stay({ rooms: 2, adults: 4 }) as never, NOW).totalTHB, 7200);
  });

  test('the client cannot choose the price', () => {
    // There is no price field on the request at all; this is the guard that
    // notices if one is ever added and trusted.
    const quote = quoteStay(db, { ...stay(), totalTHB: 1, priceTHB: 1 } as never, NOW);
    assert.equal(quote.totalTHB, 3600);
  });

  test('a date in the past is refused', () => {
    assert.throws(
      () => quoteStay(db, stay({ checkIn: '2026-12-01', checkOut: '2026-12-02' }) as never, NOW),
      (error: InvalidBooking) => error.code === 'INVALID_DATES',
    );
  });

  test('a night the operator never opened is refused', () => {
    assert.throws(
      () => quoteStay(db, stay({ checkIn: '2026-12-10', checkOut: '2026-12-14' }) as never, NOW),
      (error: InvalidBooking) => error.code === 'NO_INVENTORY',
    );
  });

  test('more guests than the room takes is refused', () => {
    assert.throws(
      () => quoteStay(db, stay({ adults: 5 }) as never, NOW),
      (error: InvalidBooking) => error.code === 'TOO_MANY_GUESTS',
    );
  });

  test('a draft property cannot be quoted', () => {
    db.prepare("UPDATE accommodation_properties SET status='draft' WHERE id=?").run(propertyId);
    assert.throws(
      () => quoteStay(db, stay() as never, NOW),
      (error: InvalidBooking) => error.code === 'NOT_BOOKABLE',
    );
  });
});

describe('holding a room while paying', () => {
  test('a hold takes the room out of what anybody else can buy', () => {
    assert.equal(roomsLeft(), 3);
    holdStay(db, 'traveller-a', stay({ rooms: 2 }) as never, NOW);
    assert.equal(roomsLeft(), 1);
  });

  test('the last room cannot be held twice', () => {
    holdStay(db, 'traveller-a', stay({ rooms: 3, adults: 6 }) as never, NOW);
    assert.throws(
      () => holdStay(db, 'traveller-b', stay() as never, NOW),
      (error: InvalidBooking) => error.code === 'SOLD_OUT',
    );
  });

  test('an expired hold gives the room back', () => {
    holdStay(db, 'traveller-a', stay({ rooms: 3, adults: 6 }) as never, NOW);
    assert.equal(roomsLeft(), 0);
    const after = LATER(HOLD_MINUTES + 1);
    assert.equal(roomsLeft({}, after), 3);
  });

  test('an expired hold is marked, not left looking pending', () => {
    holdStay(db, 'traveller-a', stay() as never, NOW);
    assert.equal(openHolds(db, 'traveller-a', NOW).length, 1);
    assert.equal(expireHolds(db, LATER(HOLD_MINUTES + 1)), 1);
    assert.equal(openHolds(db, 'traveller-a', LATER(HOLD_MINUTES + 1)).length, 0);
  });

  test('paying after the window has closed is refused', () => {
    const hold = holdStay(db, 'traveller-a', stay() as never, NOW);
    assert.throws(
      () => startPayment(db, 'traveller-a', hold.id, 'promptpay', LATER(HOLD_MINUTES + 1)),
      (error: InvalidBooking) => error.code === 'HOLD_EXPIRED',
    );
  });

  test('somebody else cannot pay for your hold', () => {
    const hold = holdStay(db, 'traveller-a', stay() as never, NOW);
    assert.throws(
      () => startPayment(db, 'traveller-b', hold.id, 'promptpay', NOW),
      (error: InvalidBooking) => error.code === 'HOLD_NOT_FOUND',
    );
  });
});

describe('paying', () => {
  test('every payment this build writes is marked demo', () => {
    const booking = bookOne('traveller-a');
    assert.equal(booking.payment?.demo, true);
    assert.match(booking.payment!.reference, /^DEMO-/);
    assert.match(booking.payment!.instruction, /DEMO/);
  });

  test('no instruction carries anything scannable', () => {
    const hold = holdStay(db, 'traveller-a', stay() as never, NOW);
    for (const method of ['promptpay', 'card', 'cash_on_arrival'] as const) {
      db.prepare('DELETE FROM accommodation_payments').run();
      const payment = startPayment(db, 'traveller-a', hold.id, method, NOW);
      // An EMVCo PromptPay payload starts '000201' and is a long digit run.
      assert.ok(!/\d{20,}/.test(payment.instruction), `${method} instruction looks like a payload`);
      assert.ok(!payment.instruction.startsWith('000201'));
    }
  });

  test('paying writes the reservation, and only then', () => {
    const hold = holdStay(db, 'traveller-a', stay() as never, NOW);
    const before = db.prepare('SELECT COUNT(*) n FROM accommodation_reservations').get() as { n: number };
    assert.equal(before.n, 0, 'a hold must not create a reservation');
    const payment = startPayment(db, 'traveller-a', hold.id, 'promptpay', NOW);
    const booking = settlePayment(db, 'traveller-a', payment.id, 'paid', NOW) as BookingView;
    assert.equal(booking.status, 'confirmed');
    assert.equal(booking.source, 'traveller');
    assert.equal(booking.totalTHB, 3600);
    assert.match(booking.reference, /^CHV-[2-9A-Z]{6}$/);
  });

  test('a failed payment keeps the hold so another method can be tried', () => {
    const hold = holdStay(db, 'traveller-a', stay() as never, NOW);
    const first = startPayment(db, 'traveller-a', hold.id, 'card', NOW);
    // Refused out loud: the app once read a declined payment as a booking.
    assert.throws(
      () => settlePayment(db, 'traveller-a', first.id, 'failed', NOW),
      (error: InvalidBooking) => error.code === 'PAYMENT_DECLINED',
    );
    assert.equal((db.prepare('SELECT status FROM accommodation_payments WHERE id=?')
      .get(first.id) as { status: string }).status, 'failed', 'the refusal must not undo the note of it');
    assert.equal((db.prepare('SELECT COUNT(*) n FROM accommodation_reservations').get() as { n: number }).n, 0);
    const second = startPayment(db, 'traveller-a', hold.id, 'promptpay', NOW);
    const booking = settlePayment(db, 'traveller-a', second.id, 'paid', NOW) as BookingView;
    assert.equal(booking.status, 'confirmed');
  });

  test('settling twice does not book the room twice', () => {
    const hold = holdStay(db, 'traveller-a', stay() as never, NOW);
    const payment = startPayment(db, 'traveller-a', hold.id, 'promptpay', NOW);
    const first = settlePayment(db, 'traveller-a', payment.id, 'paid', NOW) as BookingView;
    const again = settlePayment(db, 'traveller-a', payment.id, 'paid', NOW) as BookingView;
    assert.equal(again.reservationId, first.reservationId);
    assert.equal((db.prepare('SELECT COUNT(*) n FROM accommodation_reservations').get() as { n: number }).n, 1);
  });

  test('cash on arrival takes nothing online but still books the room', () => {
    const hold = holdStay(db, 'traveller-a', stay() as never, NOW);
    const payment = startPayment(db, 'traveller-a', hold.id, 'cash_on_arrival', NOW);
    assert.equal(payment.amountTHB, 0);
    const booking = settlePayment(db, 'traveller-a', payment.id, 'paid', NOW) as BookingView;
    assert.equal(booking.status, 'confirmed');
    assert.equal(booking.totalTHB, 3600, 'what is owed stays on the booking');
  });

  test('rooms withdrawn mid-payment fail the payment rather than overselling', () => {
    const hold = holdStay(db, 'traveller-a', stay() as never, NOW);
    const payment = startPayment(db, 'traveller-a', hold.id, 'promptpay', NOW);
    // The operator takes every room out of service while the guest is paying.
    db.prepare('UPDATE accommodation_inventory SET rooms_closed=3 WHERE room_type_id=?').run(roomId);
    assert.throws(
      () => settlePayment(db, 'traveller-a', payment.id, 'paid', NOW),
      (error: InvalidBooking) => error.code === 'SOLD_OUT',
    );
    assert.equal((db.prepare('SELECT COUNT(*) n FROM accommodation_reservations').get() as { n: number }).n, 0);
  });
});

describe('one room cannot be sold twice', () => {
  test("a traveller's booking is visible to the operator's calendar", () => {
    bookOne('traveller-a', { rooms: 2, adults: 4 });
    const calendar = accommodationCalendar(db, 'op-stay', propertyId, '2026-12-10', 3);
    const tenth = calendar.rooms[0]!.days.find((day) => day.date === '2026-12-10')!;
    assert.equal(tenth.manualBooked, 2);
    assert.equal(tenth.available, 1);
  });

  test("a desk reservation is visible to the traveller's room list", () => {
    createReservation(db, 'op-stay', propertyId, {
      roomTypeId: roomId, guestName: 'Walk In', checkInDate: '2026-12-10',
      checkOutDate: '2026-12-12', rooms: 3, adults: 2, children: 0,
    }, NOW);
    // THE ORIGINAL BUG: this used to still answer 3.
    assert.equal(roomsLeft(), 0);
    const detail = publicAccommodationDetail(db, (db.prepare(
      'SELECT listing_id id FROM accommodation_properties WHERE id=?',
    ).get(propertyId) as { id: string }).id, { checkIn: '2026-12-10', checkOut: '2026-12-12' });
    assert.equal(detail.rooms[0]!.rates[0]!.available, false);
    assert.equal(detail.rooms[0]!.rates[0]!.unavailableReason, 'sold_out');
  });

  test('the desk cannot write over a room a traveller already booked', () => {
    bookOne('traveller-a', { rooms: 3, adults: 6 });
    assert.throws(() => createReservation(db, 'op-stay', propertyId, {
      roomTypeId: roomId, guestName: 'Walk In', checkInDate: '2026-12-10',
      checkOutDate: '2026-12-12', rooms: 1, adults: 2, children: 0,
    }, NOW), /Not enough physical rooms on 2026-12-10/);
  });

  test('the night a guest checks out is free again that same day', () => {
    bookOne('traveller-a', { rooms: 3, adults: 6, checkIn: '2026-12-10', checkOut: '2026-12-11' });
    assert.equal(roomsLeft({ checkIn: '2026-12-10', checkOut: '2026-12-11' }), 0);
    assert.equal(roomsLeft({ checkIn: '2026-12-11', checkOut: '2026-12-12' }), 3);
  });
});

describe('the traveller cancels', () => {
  test('cancelling gives the room back', () => {
    const booking = bookOne('traveller-a', { rooms: 3, adults: 6 });
    assert.equal(roomsLeft(), 0);
    const cancelled = cancelTravellerBooking(db, 'traveller-a', booking.reservationId, 'Plans changed', NOW);
    assert.equal(cancelled.status, 'cancelled');
    assert.equal(cancelled.cancelledReason, 'Plans changed');
    assert.equal(roomsLeft(), 3);
  });

  test('the operator is told what the policy said, not what the refund is', () => {
    const booking = bookOne('traveller-a');
    assert.equal(booking.cancellationPolicy, 'Free cancellation until 3 days before arrival.');
  });

  test('somebody else cannot cancel your booking', () => {
    const booking = bookOne('traveller-a');
    assert.throws(
      () => cancelTravellerBooking(db, 'traveller-b', booking.reservationId, '', NOW),
      (error: InvalidBooking) => error.code === 'NOT_FOUND',
    );
  });

  test('a stay that has begun is the property\'s conversation', () => {
    const booking = bookOne('traveller-a');
    assert.throws(
      () => cancelTravellerBooking(db, 'traveller-a', booking.reservationId, '', new Date('2026-12-11T02:00:00Z')),
      (error: InvalidBooking) => error.code === 'ALREADY_STARTED',
    );
  });

  test('cancelling twice is not an error', () => {
    const booking = bookOne('traveller-a');
    cancelTravellerBooking(db, 'traveller-a', booking.reservationId, '', NOW);
    assert.equal(cancelTravellerBooking(db, 'traveller-a', booking.reservationId, '', NOW).status, 'cancelled');
  });
});

describe('what a traveller can see', () => {
  test('their own bookings, and nobody else\'s', () => {
    bookOne('traveller-a');
    bookOne('traveller-b');
    assert.equal(travellerBookings(db, 'traveller-a').length, 1);
    assert.equal(travellerBookings(db, 'traveller-b').length, 1);
    assert.equal(travellerBookings(db, '').length, 0);
  });

  test('a desk reservation belongs to nobody in the app', () => {
    createReservation(db, 'op-stay', propertyId, {
      roomTypeId: roomId, guestName: 'Walk In', checkInDate: '2026-12-10',
      checkOutDate: '2026-12-12', rooms: 1, adults: 2, children: 0,
    }, NOW);
    assert.equal(travellerBookings(db, 'traveller-a').length, 0);
  });
});
