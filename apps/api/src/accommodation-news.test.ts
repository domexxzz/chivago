import { strict as assert } from 'node:assert';
import { beforeEach, describe, test } from 'node:test';

import { cancelTravellerBooking, holdStay, settlePayment, startPayment } from './accommodation-booking.ts';
import { checkIn, editReservation } from './accommodation-desk.ts';
import { ERASED_GUEST, eraseStaysOf } from './accommodation-erasure.ts';
import { FIXTURE_NOW, hotelFixture, type HotelFixture } from './accommodation-fixture.ts';
import {
  NEWS_SHOWN, NEWS_SUMMARY_SQL, bookingNewsOf, bookingNewsSummary, markBookingNewsSeen,
} from './accommodation-news.ts';
import { InvalidAccommodation, cancelReservation } from './accommodation-service.ts';

/**
 * What a property hears about: a booking made in the app, and one the guest
 * took back. Each reaches it once, stays until somebody says they have seen
 * it, and a booking that lands while the page is open is not ticked off with
 * the ones on the screen.
 */

let hotel: HotelFixture;
beforeEach(() => { hotel = hotelFixture(); });

const later = (minutes: number) => new Date(FIXTURE_NOW.getTime() + minutes * 60_000);
const news = () => bookingNewsOf(hotel.db, hotel.operatorId, hotel.propertyId);
const count = () => bookingNewsSummary(hotel.db, hotel.operatorId).count;
const seen = (upTo: unknown = news().seenUpTo, now = later(600)) =>
  markBookingNewsSeen(hotel.db, hotel.operatorId, hotel.propertyId, upTo, now);

describe('a booking made in the app', () => {
  test('is news, with what the desk needs to expect somebody', () => {
    const made = hotel.book('ana');
    const { total, items } = news();
    assert.equal(total, 1);
    assert.equal(count(), 1);
    assert.deepEqual(items, [{
      reservationId: made.reservationId, kind: 'booked', at: FIXTURE_NOW.toISOString(),
      reference: made.reference, guestName: 'Pim Srisai', roomTypeName: 'Deluxe',
      checkInDate: '2026-12-10', checkOutDate: '2026-12-12', rooms: 1, cancelledReason: '',
    }]);
  });

  test('is told once when the phone sends the payment twice', () => {
    const hold = holdStay(hotel.db, 'ana', hotel.stay(), FIXTURE_NOW);
    const payment = startPayment(hotel.db, 'ana', hold.id, 'promptpay', FIXTURE_NOW);
    settlePayment(hotel.db, 'ana', payment.id, 'paid', FIXTURE_NOW);
    settlePayment(hotel.db, 'ana', payment.id, 'paid', later(1));
    assert.equal(count(), 1);
  });

  test('a payment that was declined is not news, because nothing was booked', () => {
    const hold = holdStay(hotel.db, 'ana', hotel.stay(), FIXTURE_NOW);
    const payment = startPayment(hotel.db, 'ana', hold.id, 'promptpay', FIXTURE_NOW);
    assert.throws(() => settlePayment(hotel.db, 'ana', payment.id, 'failed', FIXTURE_NOW));
    assert.equal(count(), 0);
  });

  test('nor is a booking the desk wrote itself', () => {
    hotel.deskBooking();
    assert.equal(count(), 0);
  });

  test('stops being news once the desk has checked the guest in', () => {
    const made = hotel.book('ana');
    checkIn(hotel.db, hotel.operatorId, made.reservationId, '', new Date('2026-12-10T08:00:00.000Z'));
    assert.equal(count(), 0);
  });
});

describe('a booking taken back', () => {
  test('is news again after the booking itself was seen', () => {
    const made = hotel.book('ana');
    seen();
    cancelTravellerBooking(hotel.db, 'ana', made.reservationId, 'Boat is not running', later(30));
    cancelTravellerBooking(hotel.db, 'ana', made.reservationId, 'again', later(31));
    const { total, items } = news();
    assert.equal(total, 1);
    assert.equal(items[0]!.kind, 'cancelled');
    assert.equal(items[0]!.at, later(30).toISOString());
    assert.equal(items[0]!.cancelledReason, 'Boat is not running');
  });

  test('before anybody looked is one line, not a booking to prepare for and a cancellation', () => {
    const made = hotel.book('ana');
    cancelTravellerBooking(hotel.db, 'ana', made.reservationId, '', later(5));
    assert.deepEqual(news().items.map((item) => item.kind), ['cancelled']);
  });

  test('by the property is not news to the property', () => {
    const made = hotel.book('ana');
    seen();
    cancelReservation(hotel.db, hotel.operatorId, made.reservationId, later(30));
    assert.equal(count(), 0);
  });

  test('by deleting the account says so without saying who it was', () => {
    hotel.book('ana');
    seen();
    eraseStaysOf(hotel.db, 'ana', later(30));
    const { items } = news();
    assert.equal(items.length, 1);
    assert.equal(items[0]!.kind, 'cancelled');
    assert.equal(items[0]!.guestName, ERASED_GUEST);
    assert.doesNotMatch(JSON.stringify(items), /Pim|0899998888/);
  });
});

describe('saying it has been seen', () => {
  test('clears what was on the page and nothing that arrived after it was drawn', () => {
    hotel.book('ana');
    const drawn = news().seenUpTo;
    const second = hotel.book('bo', {}, 'promptpay', later(10));
    seen(drawn);
    assert.deepEqual(news().items.map((item) => item.reservationId), [second.reservationId]);
  });

  test('a change the desk makes later does not bring it back', () => {
    const made = hotel.book('ana');
    seen();
    editReservation(hotel.db, hotel.operatorId, made.reservationId, {
      checkInDate: '2026-12-10', checkOutDate: '2026-12-12', adults: 1,
    }, later(60));
    assert.equal(count(), 0);
  });

  test('an older page sent late does not turn the clock back', () => {
    hotel.book('ana');
    const old = news().seenUpTo;
    hotel.book('bo', {}, 'promptpay', later(10));
    seen();
    seen(old);
    assert.equal(count(), 0);
  });

  test('a time from the future is cut to now, so it cannot hide tomorrow', () => {
    seen('2099-01-01T00:00:00.000Z', later(5));
    hotel.book('ana', {}, 'promptpay', later(10));
    assert.equal(count(), 1);
  });

  test('anything that is not a time is refused', () => {
    for (const bad of ['', 'yesterday', "' OR 1=1", undefined, '2026-12-03']) {
      assert.throws(() => seen(bad ?? null), InvalidAccommodation);
    }
  });

  test('is for the property that owns it', () => {
    hotel.book('ana');
    hotel.db.prepare("INSERT INTO hosts (id,name,type) VALUES ('other','Other','operator')").run();
    assert.equal(bookingNewsSummary(hotel.db, 'other').count, 0);
    assert.throws(() => bookingNewsOf(hotel.db, 'other', hotel.propertyId), InvalidAccommodation);
    assert.throws(
      () => markBookingNewsSeen(hotel.db, 'other', hotel.propertyId, later(1).toISOString(), later(2)),
      InvalidAccommodation,
    );
    assert.equal(count(), 1);
  });
});

describe('a busy day', () => {
  const fill = (n: number) => {
    const insert = hotel.db.prepare(`INSERT INTO accommodation_reservations
      (id,property_id,room_type_id,reference,guest_name,check_in_date,check_out_date,adults,children,rooms,
       status,source,created_at,updated_at)
      VALUES (?,?,?,?,'G','2026-12-10','2026-12-12',1,0,1,'confirmed','traveller',?,?)`);
    for (let i = 0; i < n; i += 1) {
      const at = later(i).toISOString();
      insert.run(`r${i}`, hotel.propertyId, hotel.roomId, `CHV-${i}`, at, at);
    }
  };

  test('shows the oldest first, so ticking a full page leaves the rest to read', () => {
    fill(NEWS_SHOWN + 5);
    const first = news();
    assert.equal(first.total, NEWS_SHOWN + 5);
    assert.equal(first.items.length, NEWS_SHOWN);
    assert.equal(first.items[0]!.reference, 'CHV-0');
    seen(first.seenUpTo);
    assert.equal(count(), 5);
  });

  test('does not tick off one that happened in the same instant but did not fit', () => {
    fill(NEWS_SHOWN + 1);
    const tie = later(NEWS_SHOWN - 1).toISOString();
    hotel.db.prepare('UPDATE accommodation_reservations SET created_at=?,updated_at=? WHERE id=?')
      .run(tie, tie, `r${NEWS_SHOWN}`);
    seen();
    assert.equal(count(), 2, 'both of the pair come back');
    seen();
    assert.equal(count(), 0);
  });

  test('says when the newest of them was, for the page that is asking every minute', () => {
    assert.deepEqual(bookingNewsSummary(hotel.db, hotel.operatorId), { count: 0, newest: '' });
    fill(3);
    assert.deepEqual(bookingNewsSummary(hotel.db, hotel.operatorId), { count: 3, newest: later(2).toISOString() });
  });

  test('is counted from an index, not by reading every booking the hotel ever had', () => {
    const plan = hotel.db.prepare(`EXPLAIN QUERY PLAN ${NEWS_SUMMARY_SQL}`).all(hotel.operatorId);
    assert.match(JSON.stringify(plan), /SEARCH r USING INDEX idx_accommodation_reservations_news/);
  });
});
