import { strict as assert } from 'node:assert';
import { beforeEach, describe, test } from 'node:test';

import { InvalidBooking, cancelTravellerBooking } from './accommodation-booking.ts';
import { checkIn, checkOut, markNoShow, undoCheckIn } from './accommodation-desk.ts';
import { FIXTURE_NOW, hotelFixture, type HotelFixture } from './accommodation-fixture.ts';
import { InvalidAccommodation, cancelReservation } from './accommodation-service.ts';
import {
  InvalidInquiry, StayAlreadyStarted, answerInquiry, cancelBooking, confirmStay, inquiryById, recordBooking, sendInquiry,
} from './inquiry-service.ts';

/**
 * A stay agreed through an inquiry is written down twice: the booking on the
 * inquiry, and the reservation that holds the room. Whoever cancels, and from
 * whichever screen, the two must end together. Cancelling only the first left
 * the room taken for nobody; cancelling only the second left the guest looking
 * at a booking that was gone, and able to confirm it into a fee.
 */

let hotel: HotelFixture;
let inquiryId = '';
let reservationId = '';

const later = (minutes: number) => new Date(FIXTURE_NOW.getTime() + minutes * 60_000);
const ARRIVAL = new Date('2026-12-10T08:00:00.000Z');

interface Stay { status: string; cancelled_at: string | null; cancelled_by: string | null; cancelled_by_role: string | null; updated_at: string }
const reservation = (): Stay => {
  const found = hotel.db.prepare(`SELECT status,cancelled_at,cancelled_by,cancelled_by_role,updated_at
    FROM accommodation_reservations WHERE id=?`).get(reservationId) as unknown as Stay;
  return { ...found };
};
const booking = () => inquiryById(hotel.db, inquiryId, later(0))!.booking!;
const cancel = (by: 'operator' | 'traveller', now = later(5)) => cancelBooking(
  hotel.db, { inquiryId, by, actorId: by === 'operator' ? hotel.operatorId : 'ana' }, now,
);

beforeEach(() => {
  hotel = hotelFixture();
  const { db, operatorId, propertyId, roomId } = hotel;
  db.prepare("INSERT OR IGNORE INTO users (id,display_name,created_at) VALUES ('ana','Ana',?)")
    .run(FIXTURE_NOW.toISOString());
  const { listing_id: listingId } = db.prepare('SELECT listing_id FROM accommodation_properties WHERE id=?')
    .get(propertyId) as { listing_id: string };
  inquiryId = sendInquiry(db, {
    listingId, userId: 'ana', forDate: '2026-12-10', partySize: 2, message: 'Are three rooms free?',
  }, FIXTURE_NOW).id;
  answerInquiry(db, { operatorId, inquiryId, answer: 'Yes, all three.', quoteTHB: 10800 }, FIXTURE_NOW);
  recordBooking(db, {
    operatorId, inquiryId, agreedTHB: 10800, roomTypeId: roomId,
    checkInDate: '2026-12-10', checkOutDate: '2026-12-12', rooms: 3, adults: 2, children: 0,
  }, FIXTURE_NOW);
  reservationId = (db.prepare('SELECT reservation_id FROM bookings WHERE inquiry_id=?')
    .get(inquiryId) as { reservation_id: string }).reservation_id;
});

describe('cancelling on the inquiry', () => {
  for (const by of ['traveller', 'operator'] as const) {
    test(`by the ${by} puts the rooms back on sale`, () => {
      assert.throws(() => hotel.book('bo'), InvalidBooking, 'all three rooms are taken to begin with');
      cancel(by);
      assert.deepEqual(reservation(), {
        status: 'cancelled', cancelled_at: later(5).toISOString(),
        cancelled_by: by === 'operator' ? hotel.operatorId : 'ana', cancelled_by_role: by,
        updated_at: later(5).toISOString(),
      });
      assert.equal(hotel.book('bo', { rooms: 3 }).status, 'confirmed');
    });
  }

  test('twice moves nothing the second time', () => {
    cancel('traveller');
    const first = reservation();
    cancel('operator', later(90));
    assert.deepEqual(reservation(), first);
    assert.equal(booking().cancelledAt, later(5).toISOString());
  });

  test('is refused once the guest is in the room, and possible again if that was a mistake', () => {
    checkIn(hotel.db, hotel.operatorId, reservationId, '', ARRIVAL);
    for (const by of ['traveller', 'operator'] as const) {
      assert.throws(() => cancel(by, ARRIVAL), StayAlreadyStarted);
    }
    assert.equal(reservation().status, 'checked_in');
    assert.equal(booking().cancelledAt, null, 'neither half is cancelled when one cannot be');
    undoCheckIn(hotel.db, hotel.operatorId, reservationId, ARRIVAL);
    cancel('operator', ARRIVAL);
    assert.equal(reservation().status, 'cancelled');
  });

  test('is refused once the guest has stayed and left', () => {
    checkIn(hotel.db, hotel.operatorId, reservationId, '', ARRIVAL);
    checkOut(hotel.db, hotel.operatorId, reservationId, new Date('2026-12-12T04:00:00.000Z'));
    assert.throws(() => cancel('operator', new Date('2026-12-12T05:00:00.000Z')), InvalidInquiry);
    assert.equal(reservation().status, 'checked_out');
  });

  test('leaves a no-show written down as a no-show', () => {
    markNoShow(hotel.db, hotel.operatorId, reservationId, ARRIVAL);
    cancel('operator', ARRIVAL);
    assert.equal(reservation().status, 'no_show');
    assert.equal(booking().cancelledAt, ARRIVAL.toISOString());
  });

  test('still works for a listing with no rooms behind it', () => {
    hotel.db.prepare('UPDATE bookings SET reservation_id=NULL').run();
    cancel('traveller');
    assert.equal(booking().cancelledBy, 'traveller');
    assert.equal(reservation().status, 'confirmed', 'an unlinked reservation is not touched');
  });
});

describe('cancelling the reservation instead', () => {
  test('at the desk cancels the booking the guest sees, so it cannot be confirmed into a fee', () => {
    cancelReservation(hotel.db, hotel.operatorId, reservationId, later(5));
    assert.equal(booking().cancelledAt, later(5).toISOString());
    assert.equal(booking().cancelledBy, 'operator');
    assert.throws(() => confirmStay(hotel.db, 'ana', inquiryId, later(6)), InvalidInquiry);
  });

  test('is refused while the guest is in the room, whatever an old page still offers', () => {
    checkIn(hotel.db, hotel.operatorId, reservationId, '', ARRIVAL);
    assert.throws(() => cancelReservation(hotel.db, hotel.operatorId, reservationId, ARRIVAL), InvalidAccommodation);
    checkOut(hotel.db, hotel.operatorId, reservationId, new Date('2026-12-12T04:00:00.000Z'));
    assert.throws(
      () => cancelReservation(hotel.db, hotel.operatorId, reservationId, new Date('2026-12-12T05:00:00.000Z')),
      InvalidAccommodation,
    );
    assert.equal(reservation().status, 'checked_out');
    assert.equal(booking().cancelledAt, null);
  });

  test('from the guest’s own list of bookings does the same', () => {
    cancelTravellerBooking(hotel.db, 'ana', reservationId, 'Changed plans', later(5));
    assert.equal(booking().cancelledAt, later(5).toISOString());
    assert.equal(booking().cancelledBy, 'traveller');
  });

  test('is refused once the guest has confirmed the stay, as it is on the inquiry', () => {
    confirmStay(hotel.db, 'ana', inquiryId, later(1));
    assert.throws(() => cancel('operator'), InvalidInquiry);
    assert.throws(() => cancelReservation(hotel.db, hotel.operatorId, reservationId, later(5)), InvalidAccommodation);
    assert.throws(() => cancelTravellerBooking(hotel.db, 'ana', reservationId, '', later(5)), InvalidBooking);
    assert.equal(reservation().status, 'confirmed');
  });

  test('leaves every other inquiry alone', () => {
    const desk = hotel.db.prepare("SELECT COUNT(*) n FROM bookings WHERE cancelled_at IS NOT NULL");
    cancel('traveller');
    const made = hotel.book('bo');
    cancelTravellerBooking(hotel.db, 'bo', made.reservationId, '', later(10));
    assert.equal((desk.get() as { n: number }).n, 1);
  });
});
