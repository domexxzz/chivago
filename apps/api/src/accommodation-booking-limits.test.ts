/**
 * What stops the app promising rooms it should not.
 *
 * Found reading the first version of in-app booking before it went live: a
 * declined payment came back as a booking, one person could hold a whole
 * hotel, and nothing let anybody switch the thing off.
 */

import { strict as assert } from 'node:assert';
import { beforeEach, describe, test } from 'node:test';

import { FIXTURE_NOW as NOW, hotelFixture, type HotelFixture } from './accommodation-fixture.ts';
import {
  MAX_HOLDS_PER_HOUR, MAX_ROOMS_PER_BOOKING, MAX_UPCOMING_BOOKINGS, STALE_HOLD_DAYS,
  purgeStaleHolds, bookingConfigProblems, stayBookingIsOpen,
} from './accommodation-booking-policy.ts';
import {
  HOLD_MINUTES, InvalidBooking, cancelTravellerBooking, holdStay, openHolds, quoteStay, settlePayment,
  startPayment, travellerBookings,
} from './accommodation-booking.ts';
import { setRateAndAvailability } from './accommodation-service.ts';

let hotel: HotelFixture;
beforeEach(() => { hotel = hotelFixture(); });

const refusedWith = (code: string) => (error: unknown) =>
  error instanceof InvalidBooking && error.code === code;
const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);
const statusOf = (table: 'payments' | 'booking_holds', id: string): string => (hotel.db.prepare(
  `SELECT status FROM accommodation_${table} WHERE id=?`,
).get(id) as { status: string }).status;
const bookingsWritten = (): number => (hotel.db.prepare(
  'SELECT COUNT(*) n FROM accommodation_reservations',
).get() as { n: number }).n;

describe('booking is a decision, not a default', () => {
  test('nothing set means closed', () => {
    assert.equal(stayBookingIsOpen({}), false);
    assert.equal(stayBookingIsOpen({ CHIVAGO_STAY_BOOKING: '0' }), false);
    assert.equal(stayBookingIsOpen({ CHIVAGO_STAY_BOOKING: 'true' }), false, 'one spelling, so nobody opens it by accident');
    assert.equal(stayBookingIsOpen({ CHIVAGO_STAY_BOOKING: '1' }), true);
  });
});

describe('a payment that did not go through is never a booking', () => {
  test('declined: thrown, marked, and the hold is still there to try again', () => {
    const hold = holdStay(hotel.db, 'ana', hotel.stay(), NOW);
    const payment = startPayment(hotel.db, 'ana', hold.id, 'card', NOW);
    assert.throws(() => settlePayment(hotel.db, 'ana', payment.id, 'failed', NOW), refusedWith('PAYMENT_DECLINED'));
    assert.equal(statusOf('payments', payment.id), 'failed');
    assert.equal(statusOf('booking_holds', hold.id), 'pending');
    assert.equal(bookingsWritten(), 0);
  });

  test('a closed payment cannot be paid afterwards', () => {
    const hold = holdStay(hotel.db, 'ana', hotel.stay(), NOW);
    const payment = startPayment(hotel.db, 'ana', hold.id, 'card', NOW);
    assert.throws(() => settlePayment(hotel.db, 'ana', payment.id, 'failed', NOW));
    assert.throws(() => settlePayment(hotel.db, 'ana', payment.id, 'paid', NOW), refusedWith('PAYMENT_CLOSED'));
    assert.equal(bookingsWritten(), 0);
  });

  test('out of time: the marks outlive the refusal', () => {
    const hold = holdStay(hotel.db, 'ana', hotel.stay(), NOW);
    const payment = startPayment(hotel.db, 'ana', hold.id, 'promptpay', NOW);
    assert.throws(
      () => settlePayment(hotel.db, 'ana', payment.id, 'paid', later(HOLD_MINUTES + 1)),
      refusedWith('HOLD_EXPIRED'),
    );
    assert.equal(statusOf('payments', payment.id), 'failed');
    assert.equal(statusOf('booking_holds', hold.id), 'expired');
  });

  test('choosing another method closes the first one, so one hold is paid once', () => {
    const hold = holdStay(hotel.db, 'ana', hotel.stay(), NOW);
    const card = startPayment(hotel.db, 'ana', hold.id, 'card', NOW);
    const promptpay = startPayment(hotel.db, 'ana', hold.id, 'promptpay', NOW);
    assert.equal(statusOf('payments', card.id), 'failed');
    assert.equal(
      startPayment(hotel.db, 'ana', hold.id, 'promptpay', NOW).id, promptpay.id,
      'a second tap is the same payment',
    );
  });
});

describe('what is still owed', () => {
  test('a demo payment leaves the whole price owed at the property', () => {
    const booking = hotel.book('ana');
    assert.equal(booking.payment?.demo, true);
    assert.equal(booking.totalTHB, 3600);
    assert.equal(booking.dueTHB, 3600);
  });

  test('paying on arrival is not a demo: nothing was pretended', () => {
    const booking = hotel.book('ana', {}, 'cash_on_arrival');
    assert.equal(booking.payment?.demo, false);
    assert.equal(booking.payment?.amountTHB, 0);
    assert.equal(booking.dueTHB, 3600);
  });

  test('with demo payments off, only paying at the property is offered', () => {
    const before = process.env.CHIVAGO_DEMO_PAYMENTS;
    process.env.CHIVAGO_DEMO_PAYMENTS = '0';
    try {
      const hold = holdStay(hotel.db, 'ana', hotel.stay(), NOW);
      assert.throws(
        () => startPayment(hotel.db, 'ana', hold.id, 'card', NOW), refusedWith('PAYMENT_UNAVAILABLE'),
      );
      const cash = startPayment(hotel.db, 'ana', hold.id, 'cash_on_arrival', NOW);
      assert.equal(settlePayment(hotel.db, 'ana', cash.id, 'paid', NOW).status, 'confirmed');
    } finally {
      if (before === undefined) delete process.env.CHIVAGO_DEMO_PAYMENTS;
      else process.env.CHIVAGO_DEMO_PAYMENTS = before;
    }
  });
});

describe('one person cannot close a hotel', () => {
  test('a new hold replaces the old one', () => {
    const first = holdStay(hotel.db, 'ana', hotel.stay(), NOW);
    const second = holdStay(hotel.db, 'ana', hotel.stay(), NOW);
    assert.equal(statusOf('booking_holds', first.id), 'abandoned');
    assert.equal(statusOf('booking_holds', second.id), 'pending');
    assert.equal(quoteStay(hotel.db, hotel.stay(), NOW).availableRooms, 2, 'one room is claimed, not two');
  });

  test('somebody else is not affected by it', () => {
    const ana = holdStay(hotel.db, 'ana', hotel.stay(), NOW);
    holdStay(hotel.db, 'ben', hotel.stay(), NOW);
    assert.equal(statusOf('booking_holds', ana.id), 'pending');
  });

  test('a handful an hour, then a wait', () => {
    for (let n = 0; n < MAX_HOLDS_PER_HOUR; n += 1) holdStay(hotel.db, 'ana', hotel.stay(), later(n));
    assert.throws(() => holdStay(hotel.db, 'ana', hotel.stay(), later(10)), refusedWith('TOO_MANY_HOLDS'));
    assert.ok(holdStay(hotel.db, 'ana', hotel.stay(), later(90)).id);
  });

  test('a ceiling on bookings still to come, which cancelling frees', () => {
    const made = Array.from({ length: MAX_UPCOMING_BOOKINGS }, (_, index) => hotel.book('ana', {
      checkIn: `2026-12-${10 + index}`, checkOut: `2026-12-${11 + index}`,
    }, 'promptpay', later(index * 61)));
    const at = later(600);
    assert.throws(() => holdStay(hotel.db, 'ana', hotel.stay(), at), refusedWith('TOO_MANY_BOOKINGS'));
    cancelTravellerBooking(hotel.db, 'ana', made[0]!.reservationId, '', at);
    assert.ok(holdStay(hotel.db, 'ana', hotel.stay(), at).id);
  });

  test('a bus full of people is a conversation', () => {
    assert.throws(
      () => quoteStay(hotel.db, hotel.stay({ rooms: MAX_ROOMS_PER_BOOKING + 1 }), NOW),
      refusedWith('TOO_MANY_ROOMS'),
    );
  });
});

describe('coming back to a hold', () => {
  test('holding the last rooms does not make your own hold look sold out', () => {
    const hold = holdStay(hotel.db, 'ana', hotel.stay({ rooms: 3, adults: 6 }), NOW);
    const mine = openHolds(hotel.db, 'ana', later(1));
    assert.deepEqual(mine.map((entry) => entry.id), [hold.id]);
    assert.equal(mine[0]!.quote.totalTHB, 10_800);
  });

  test('the price agreed is the price shown, even when the operator changed it', () => {
    holdStay(hotel.db, 'ana', hotel.stay(), NOW);
    setRateAndAvailability(hotel.db, hotel.operatorId, hotel.propertyId, {
      roomTypeId: hotel.roomId, ratePlanId: hotel.rateId, startDate: '2026-12-10', endDate: '2026-12-12',
      roomsForSale: 3, priceTHB: 9900, minStay: 1,
    });
    assert.equal(openHolds(hotel.db, 'ana', later(1))[0]!.quote.totalTHB, 3600);
  });

  test('a hold nobody can stay in any more is left out, not an error page', () => {
    holdStay(hotel.db, 'ana', hotel.stay(), NOW);
    hotel.db.prepare('UPDATE accommodation_properties SET status=?').run('draft');
    assert.deepEqual(openHolds(hotel.db, 'ana', later(1)), []);
  });
});

describe("the island's calendar, not London's", () => {
  test('at one in the morning on the island, yesterday is already over', () => {
    // 18:00 UTC on the 9th is 01:00 on the 10th in Thailand.
    const smallHours = new Date('2026-12-09T18:00:00.000Z');
    assert.throws(
      () => quoteStay(hotel.db, hotel.stay({ checkIn: '2026-12-09', checkOut: '2026-12-10' }), smallHours),
      (error: unknown) => error instanceof InvalidBooking,
    );
    assert.equal(quoteStay(hotel.db, hotel.stay(), smallHours).nights, 2);
  });

  test('no check-out on the 12th stops people leaving on the 12th, and nobody else', () => {
    hotel.db.prepare(
      "UPDATE accommodation_inventory SET closed_to_departure=1 WHERE stay_date='2026-12-12'",
    ).run();
    assert.throws(() => quoteStay(hotel.db, hotel.stay(), NOW), refusedWith('STAY_RULE'));
    assert.equal(quoteStay(hotel.db, hotel.stay({ checkOut: '2026-12-13' }), NOW).nights, 3);
  });
});

describe('what an unfinished booking leaves behind', () => {
  test('the name and phone go after a month, and a real booking stays', () => {
    const abandoned = holdStay(hotel.db, 'ana', hotel.stay(), NOW);
    startPayment(hotel.db, 'ana', abandoned.id, 'card', NOW);
    const kept = hotel.book('ben');
    assert.equal(purgeStaleHolds(hotel.db, later(60 * 24)), 0, 'not the next day');

    assert.equal(purgeStaleHolds(hotel.db, later(60 * 24 * (STALE_HOLD_DAYS + 1))), 1);
    assert.equal((hotel.db.prepare('SELECT COUNT(*) n FROM accommodation_booking_holds WHERE id=?')
      .get(abandoned.id) as { n: number }).n, 0);
    const mine = travellerBookings(hotel.db, 'ben')[0]!;
    assert.equal(mine.reservationId, kept.reservationId);
    assert.ok(mine.payment, 'how it was paid is still known');
  });
});

describe('what a deployment is told about its own booking settings', () => {
  /*
    These two settings disagree quietly, and in opposite directions, and both
    disagreements only become visible at the moment a guest tries to pay. The
    check runs at startup (server-node.ts) so the console says it first.
  */
  test('a closed deployment has nothing to warn about', () => {
    assert.deepEqual(bookingConfigProblems({}), []);
    assert.deepEqual(bookingConfigProblems({ CHIVAGO_DEMO_PAYMENTS: '1', NODE_ENV: 'production' }), []);
  });

  test('booking open with demo payments IN PRODUCTION is the dangerous one', () => {
    const problems = bookingConfigProblems({
      CHIVAGO_STAY_BOOKING: '1', CHIVAGO_DEMO_PAYMENTS: '1', NODE_ENV: 'production',
    });
    assert.equal(problems.length, 1);
    assert.match(problems[0]!, /production/);
    assert.match(problems[0]!, /pretend/, 'it must say what actually happens to the money');
  });

  test('CHIVAGO_ENV counts as production too, not only NODE_ENV', () => {
    const problems = bookingConfigProblems({ CHIVAGO_STAY_BOOKING: '1', CHIVAGO_ENV: 'production' });
    assert.match(problems[0]!, /production/);
  });

  test('a pilot is told its payments are pretend, without being called broken', () => {
    const problems = bookingConfigProblems({ CHIVAGO_STAY_BOOKING: '1' });
    assert.equal(problems.length, 1);
    assert.match(problems[0]!, /DEMO/);
    assert.doesNotMatch(problems[0]!, /production/);
  });

  test('demo off with no provider is reported as a dead end, not a danger', () => {
    const problems = bookingConfigProblems({ CHIVAGO_STAY_BOOKING: '1', CHIVAGO_DEMO_PAYMENTS: '0' });
    assert.equal(problems.length, 1);
    assert.match(problems[0]!, /pay-at-property/);
  });
});
