import { strict as assert } from 'node:assert';
import { after, before, beforeEach, describe, test } from 'node:test';

import {
  InvalidBooking, holdStay, openHolds, quoteStay, settlePayment, startPayment, travellerBookings,
} from './accommodation-booking.ts';
import { bookingOpenFor, closeToBookings, propertyTakesBookings } from './accommodation-booking-policy.ts';
import { FIXTURE_NOW, hotelFixture, type HotelFixture } from './accommodation-fixture.ts';
import { BOOKING_PROMISES, startTakingBookings, stopTakingBookings } from './accommodation-opening.ts';
import { InvalidAccommodation, propertyOf, publicAccommodationDetail, publishProperty, unpublishProperty } from './accommodation-service.ts';
import { answerInquiry, recordBooking, sendInquiry } from './inquiry-service.ts';

/**
 * PUBLISHED MEANS SELLABLE, and stopping is the thing a property decides.
 *
 * It was the other way round: a hotel finished its listing, went out to
 * travellers with prices on every room, and still took no booking until
 * somebody found a second screen and ticked three promises. Every property
 * in the system stopped there, and none of their screens said so. So the
 * rule is inverted - publishing, which already refuses until the rooms,
 * prices, nights, photographs and policies are all in, is the decision - and
 * what is left here is the stop: a hotel that is full, or short-staffed,
 * keeping its listing up while it sells nothing.
 */

let hotel: HotelFixture;
const later = (minutes: number) => new Date(FIXTURE_NOW.getTime() + minutes * 60_000);
const promises = Object.fromEntries(BOOKING_PROMISES.map((key) => [key, '1']));
const start = (confirmed: Record<string, unknown> = promises, operatorId = hotel.operatorId) =>
  startTakingBookings(hotel.db, operatorId, hotel.propertyId, confirmed, later(0));
const stop = () => stopTakingBookings(hotel.db, hotel.operatorId, hotel.propertyId, later(5));
const closed = (error: unknown) => error instanceof InvalidBooking && error.code === 'BOOKING_CLOSED';

const switchBefore = process.env.CHIVAGO_STAY_BOOKING;
before(() => { process.env.CHIVAGO_STAY_BOOKING = '1'; });
after(() => {
  if (switchBefore === undefined) delete process.env.CHIVAGO_STAY_BOOKING;
  else process.env.CHIVAGO_STAY_BOOKING = switchBefore;
});

beforeEach(() => {
  hotel = hotelFixture();
  // The shared hotel is published, so it sells. The first group stops it.
  hotel.db.prepare('UPDATE accommodation_properties SET bookings_closed_at=?')
    .run(FIXTURE_NOW.toISOString());
});

describe('a property that has stopped taking bookings', () => {
  test('is published, priced, and cannot be booked', () => {
    assert.throws(() => quoteStay(hotel.db, hotel.stay(), FIXTURE_NOW), closed);
    assert.throws(() => holdStay(hotel.db, 'ana', hotel.stay(), FIXTURE_NOW), closed);
    const { listingId } = propertyOf(hotel.db, hotel.operatorId, hotel.propertyId);
    const page = publicAccommodationDetail(hotel.db, listingId!, { checkIn: '2026-12-10', checkOut: '2026-12-12' });
    assert.equal(page.bookingOpen, false);
    assert.equal(page.rooms[0]!.rates[0]!.nightlyPriceTHB, 1800);
  });

  test('can still agree a stay with somebody who asked', () => {
    hotel.db.prepare("INSERT OR IGNORE INTO users (id,display_name,created_at) VALUES ('ana','Ana',?)")
      .run(FIXTURE_NOW.toISOString());
    const { listingId } = propertyOf(hotel.db, hotel.operatorId, hotel.propertyId);
    const { id: inquiryId } = sendInquiry(hotel.db, {
      listingId: listingId!, userId: 'ana', forDate: '2026-12-10', partySize: 2, message: 'Is a room free?',
    }, FIXTURE_NOW);
    answerInquiry(hotel.db, { operatorId: hotel.operatorId, inquiryId, answer: 'Yes', quoteTHB: 3600 }, FIXTURE_NOW);
    recordBooking(hotel.db, {
      operatorId: hotel.operatorId, inquiryId, agreedTHB: 3600, roomTypeId: hotel.roomId,
      checkInDate: '2026-12-10', checkOutDate: '2026-12-12', rooms: 1, adults: 2, children: 0,
    }, FIXTURE_NOW);
    assert.equal(travellerBookings(hotel.db, 'ana').length, 1);
  });
});

describe('saying yes', () => {
  test('opens this property and records when', () => {
    start();
    assert.equal(propertyOf(hotel.db, hotel.operatorId, hotel.propertyId).takesBookingsSince, later(0).toISOString());
    assert.equal(hotel.book('ana').status, 'confirmed');
  });

  /*
    The promises used to be a gate here, and a caller that left one out was
    refused. They are not a gate any more - the console still asks them, and
    nothing is refused for leaving them out, because publishing was the
    decision. This is the test that USED to prove the gate, kept pointing at
    what replaced it so the change is visible rather than silently gone.
  */
  test('no longer turns on a missing promise, because there is no gate left', () => {
    start({});
    assert.equal(propertyTakesBookings(hotel.db, hotel.propertyId), true, 'one press, nothing to tick');
    assert.equal(hotel.book('ana').status, 'confirmed');
  });

  test('a published property that was never stopped is already selling', () => {
    const fresh = hotelFixture();
    assert.equal(propertyTakesBookings(fresh.db, fresh.propertyId), true);
    assert.equal(fresh.book('cal').status, 'confirmed');
  });

  test('twice keeps the first date', () => {
    start();
    startTakingBookings(hotel.db, hotel.operatorId, hotel.propertyId, promises, later(600));
    assert.equal(propertyOf(hotel.db, hotel.operatorId, hotel.propertyId).takesBookingsSince, later(0).toISOString());
  });

  test('is for the property’s own operator, and for a published one', () => {
    hotel.db.prepare("INSERT INTO hosts (id,name,type) VALUES ('other','Other','operator')").run();
    assert.throws(() => start(promises, 'other'), InvalidAccommodation);
    assert.throws(() => stopTakingBookings(hotel.db, 'other', hotel.propertyId), InvalidAccommodation);
    unpublishProperty(hotel.db, hotel.operatorId, hotel.propertyId, later(0));
    assert.throws(() => start(), InvalidAccommodation);
    assert.equal(propertyTakesBookings(hotel.db, hotel.propertyId), false);
  });

  test('does not open anything while ChivarGo itself is closed', () => {
    start();
    assert.equal(bookingOpenFor(hotel.db, hotel.propertyId, { CHIVAGO_STAY_BOOKING: '0' }), false);
    assert.equal(bookingOpenFor(hotel.db, hotel.propertyId, { CHIVAGO_STAY_BOOKING: '1' }), true);
    assert.equal(bookingOpenFor(hotel.db, 'nobody', { CHIVAGO_STAY_BOOKING: '1' }), false);
  });
});

describe('stopping', () => {
  beforeEach(() => { start(); });

  test('takes no new booking and keeps the ones there are', () => {
    hotel.book('ana');
    stop();
    assert.throws(() => holdStay(hotel.db, 'bo', hotel.stay(), later(6)), closed);
    assert.equal(travellerBookings(hotel.db, 'ana')[0]!.status, 'confirmed');
    stop();
    assert.equal(propertyTakesBookings(hotel.db, hotel.propertyId), false, 'twice is not an error');
  });

  test('reaches somebody who was about to choose how to pay', () => {
    const hold = holdStay(hotel.db, 'ana', hotel.stay(), later(1));
    stop();
    assert.throws(() => startPayment(hotel.db, 'ana', hold.id, 'promptpay', later(6)), closed);
    assert.deepEqual(openHolds(hotel.db, 'ana', later(6)), [], 'nothing left to go back to');
  });

  test('reaches somebody in the middle of paying, and lets the room go', () => {
    const hold = holdStay(hotel.db, 'ana', hotel.stay(), later(1));
    const payment = startPayment(hotel.db, 'ana', hold.id, 'promptpay', later(2));
    stop();
    assert.throws(() => settlePayment(hotel.db, 'ana', payment.id, 'paid', later(6)), closed);
    assert.deepEqual(travellerBookings(hotel.db, 'ana'), []);
    const left = hotel.db.prepare('SELECT status FROM accommodation_booking_holds WHERE id=?').get(hold.id) as { status: string };
    assert.equal(left.status, 'abandoned');
    const paid = hotel.db.prepare('SELECT status FROM accommodation_payments WHERE id=?').get(payment.id) as { status: string };
    assert.equal(paid.status, 'failed', 'nothing is left looking as though it might still go through');
  });

  test('gives a held room back at once, not when the hold runs out', () => {
    holdStay(hotel.db, 'ana', hotel.stay({ rooms: 3, adults: 3 }), later(1));
    stop();
    startTakingBookings(hotel.db, hotel.operatorId, hotel.propertyId, promises, later(6));
    assert.equal(holdStay(hotel.db, 'bo', hotel.stay({ rooms: 3, adults: 3 }), later(7)).status, 'pending');
  });

  test('touches no other property’s holds', () => {
    const other = hotelFixture();
    const hold = holdStay(other.db, 'ana', other.stay(), later(1));
    closeToBookings(other.db, 'somewhere-else', later(2));
    assert.equal(openHolds(other.db, 'ana', later(3))[0]!.id, hold.id);
  });

  /*
    Unpublishing still stops everything, holds included. What changed is the
    far side: publishing again SELLS again, because publishing is the
    decision now. The hold is still gone - it was let go when the listing
    came down, and the room went back on sale for everybody.
  */
  test('happens by itself when the property is unpublished, and publishing again sells again', () => {
    const hold = holdStay(hotel.db, 'ana', hotel.stay(), later(1));
    unpublishProperty(hotel.db, hotel.operatorId, hotel.propertyId, later(2));
    assert.equal(propertyTakesBookings(hotel.db, hotel.propertyId), false);
    assert.throws(() => startPayment(hotel.db, 'ana', hold.id, 'promptpay', later(3)), closed);

    publishProperty(hotel.db, hotel.operatorId, hotel.propertyId, later(4));
    assert.equal(propertyTakesBookings(hotel.db, hotel.propertyId), true);
    assert.throws(
      () => startPayment(hotel.db, 'ana', hold.id, 'promptpay', later(5)),
      (error: unknown) => error instanceof InvalidBooking && error.code === 'HOLD_CLOSED',
      'the old hold does not come back with the listing',
    );
    assert.equal(hotel.book('bo').status, 'confirmed', 'but the room is sellable again');
  });

  test('does not lose a booking that was already paid for', () => {
    const hold = holdStay(hotel.db, 'ana', hotel.stay(), later(1));
    const payment = startPayment(hotel.db, 'ana', hold.id, 'promptpay', later(2));
    const made = settlePayment(hotel.db, 'ana', payment.id, 'paid', later(3));
    stop();
    assert.equal(settlePayment(hotel.db, 'ana', payment.id, 'paid', later(6)).reservationId, made.reservationId);
  });
});
