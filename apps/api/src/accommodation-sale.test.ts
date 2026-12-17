/**
 * Opening a room for sale, and counting how many there are.
 *
 * Both used to start over: pressing "put it on sale" again reopened nights an
 * operator had closed, and numbering a few rooms shrank the hotel to those.
 */

import { strict as assert } from 'node:assert';
import { beforeEach, describe, test } from 'node:test';

import {
  FIXTURE_NOW as NOW, FIXTURE_POLICY, addFixtureRoom, hotelFixture, type HotelFixture,
} from './accommodation-fixture.ts';
import { openForSale, roomSaleReadiness, setStopSell, shortNightsOf } from './accommodation-sale.ts';
import { availabilityFor, usableRooms } from './accommodation-availability.ts';
import { holdStay, quoteStay } from './accommodation-booking.ts';
import { assignRoom } from './accommodation-rooms.ts';
import {
  InvalidAccommodation, addRatePlan, addRoomNumbers, confirmRoomCount, ratePlansOf, removeRatePlan,
  removeRoomUnit, roomTypesOf, roomUnits, setRateAndAvailability, setRoomUnitStatus, updateRoomTypeBasics,
} from './accommodation-service.ts';

let hotel: HotelFixture;
beforeEach(() => { hotel = hotelFixture(); });

const night = (date: string) => hotel.db.prepare(`SELECT i.*,rr.price_thb price FROM accommodation_inventory i
  LEFT JOIN accommodation_room_rates rr ON rr.stay_date=i.stay_date AND rr.rate_plan_id=?
  WHERE i.room_type_id=? AND i.stay_date=?`).get(hotel.rateId, hotel.roomId, date) as Record<string, number | null>;
const open = (input: Record<string, unknown> = {}) => openForSale(
  hotel.db, hotel.operatorId, hotel.propertyId, { roomTypeId: hotel.roomId, ...input }, NOW,
);
const close = (startDate: string, endDate = startDate) => setStopSell(
  hotel.db, hotel.operatorId, hotel.propertyId, { roomTypeId: hotel.roomId, startDate, endDate, stopSell: '1' },
);
const total = (): number => roomTypesOf(hotel.db, hotel.operatorId, hotel.propertyId)
  .find((room) => room.id === hotel.roomId)!.totalRooms;
const confirmCount = (count: number, now = NOW) => confirmRoomCount(
  hotel.db, hotel.operatorId, hotel.propertyId, hotel.roomId, count, now,
);
const confirmed = () => roomTypesOf(hotel.db, hotel.operatorId, hotel.propertyId)
  .find((room) => room.id === hotel.roomId)!.roomCountVerified;
const number = (input: Record<string, unknown>) => addRoomNumbers(
  hotel.db, hotel.operatorId, hotel.propertyId, { roomTypeId: hotel.roomId, ...input }, NOW,
);
const unit = (roomNumber: string) => roomUnits(hotel.db, hotel.operatorId, hotel.propertyId)
  .find((entry) => entry.roomNumber === roomNumber)!;
const outOfService = (roomNumber: string, now = NOW) => setRoomUnitStatus(
  hotel.db, hotel.operatorId, hotel.propertyId, unit(roomNumber).id, 'out_of_service', 'Plumbing', now,
);
const unlist = (roomNumber: string) => removeRoomUnit(
  hotel.db, hotel.operatorId, hotel.propertyId, unit(roomNumber).id, NOW,
);

describe('pressing "put it on sale" again', () => {
  test('keeps a night the operator closed, its price and its rules', () => {
    setRateAndAvailability(hotel.db, hotel.operatorId, hotel.propertyId, {
      roomTypeId: hotel.roomId, ratePlanId: hotel.rateId, startDate: '2026-12-31', endDate: '2026-12-31',
      roomsForSale: 2, priceTHB: 5000, minStay: 3, closedToArrival: '1',
    });
    close('2026-12-31');
    const opened = open({ days: 60 });
    assert.equal(opened.stoppedNights, 1, 'and the caller is told one is still closed');
    const newYear = night('2026-12-31');
    assert.deepEqual(
      [newYear.stop_sell, newYear.price, newYear.min_stay, newYear.closed_to_arrival, newYear.rooms_for_sale],
      [1, 5000, 3, 1, 2],
    );
  });

  test('adds the nights that were missing, at the price on the room', () => {
    open({ days: 60 });
    const added = night('2027-01-15');
    assert.deepEqual([added.rooms_for_sale, added.stop_sell, added.price], [3, 0, 1500]);
  });

  test('a number of rooms typed in is used; a blank one changes nothing', () => {
    open({ days: 10, roomsForSale: '1' });
    assert.equal(night('2026-12-05').rooms_for_sale, 1);
    open({ days: 10, roomsForSale: '' });
    assert.equal(night('2026-12-05').rooms_for_sale, 1);
  });

  test('a room nobody confirmed the count of cannot be opened', () => {
    hotel.db.prepare('UPDATE accommodation_room_types SET room_count_verified=0').run();
    assert.throws(() => open(), /Confirm the physical room count/);
  });

  test('the terms written into a new plan are the property\'s own', () => {
    const policyOfPlan = (roomTypeId: string): string => {
      const { ratePlanId, ratePlanCreated } = open({ roomTypeId, days: 5 });
      assert.equal(ratePlanCreated, true);
      return ratePlansOf(hotel.db, hotel.operatorId, hotel.propertyId)
        .find((plan) => plan.id === ratePlanId)!.cancellationPolicy;
    };
    const room = (name: string) => addFixtureRoom(hotel.db, hotel.operatorId, hotel.propertyId, { name });
    assert.equal(policyOfPlan(room('Garden')), FIXTURE_POLICY);

    hotel.db.prepare('DELETE FROM accommodation_policies').run();
    assert.doesNotMatch(policyOfPlan(room('Loft')), /free/i, 'no refund is promised on a hotel\'s behalf');
  });
});

describe('whether a room can be sold', () => {
  const readiness = () => roomSaleReadiness(hotel.db, hotel.operatorId, hotel.propertyId, '2026-12-10')
    .find((entry) => entry.roomTypeId === hotel.roomId)!;

  test('reads the price a guest pays, not the one on the card', () => {
    assert.equal(readiness().fromTHB, 1800);
    assert.equal(readiness().sellable, true);
  });

  test('nights with no price are not open', () => {
    hotel.db.prepare('DELETE FROM accommodation_room_rates').run();
    assert.equal(readiness().openNights, 0);
    assert.equal(readiness().sellable, false);
  });

  test('nights closed on purpose are counted apart from nights never opened', () => {
    close('2026-12-10', '2026-12-31');
    assert.equal(readiness().needsOpenNights, true);
    assert.equal(readiness().stoppedNights, 22);
  });

  test('every room out of service is its own answer', () => {
    number({ numbers: '101 102 103' });
    for (const roomNumber of ['101', '102', '103']) outOfService(roomNumber);
    assert.equal(usableRooms(hotel.db, hotel.roomId), 0);
    assert.equal(readiness().allOutOfService, true);
    assert.equal(readiness().sellable, false);
    assert.throws(() => quoteStay(hotel.db, hotel.stay(), NOW));
  });
});

describe('how many rooms there are', () => {
  test('numbering one floor does not shrink a confirmed count', () => {
    confirmCount(30);
    assert.equal(number({ floors: 1, perFloor: 5 }).totalRooms, 30);
    assert.equal(total(), 30);
  });

  test('a list that covers a count nobody confirmed becomes the count, and confirms it', () => {
    hotel.db.prepare('UPDATE accommodation_room_types SET total_rooms=4,room_count_verified=0').run();
    number({ floors: 1, perFloor: 5 });
    assert.equal(total(), 5);
    assert.equal(confirmed(), true);
  });

  test('a list shorter than a count nobody confirmed settles nothing, so it is not sold', () => {
    hotel.db.prepare('UPDATE accommodation_room_types SET total_rooms=30,room_count_verified=0').run();
    number({ floors: 1, perFloor: 5 });
    assert.equal(total(), 30);
    assert.equal(confirmed(), false);
    assert.throws(() => openForSale(hotel.db, hotel.operatorId, hotel.propertyId, { roomTypeId: hotel.roomId }, NOW),
      InvalidAccommodation);
    confirmCount(5);
    assert.equal(total(), 5);
    assert.equal(confirmed(), true);
  });

  test('a room can break on a full night, and the night it leaves short is named', () => {
    const short = () => shortNightsOf(hotel.db, hotel.operatorId, hotel.propertyId, NOW);
    number({ numbers: '101 102 103' });
    hotel.deskBooking({ rooms: 3, adults: 6 });
    assert.deepEqual(short(), {});
    outOfService('102');
    assert.deepEqual(short()[hotel.roomId], { date: '2026-12-10', promised: 3, rooms: 2 });
    setRoomUnitStatus(hotel.db, hotel.operatorId, hotel.propertyId, unit('102').id, 'active', '', NOW);
    assert.deepEqual(short(), {});
  });

  test('rooms sold on another channel fill a night too', () => {
    number({ numbers: '101 102 103' });
    hotel.deskBooking({ rooms: 2, adults: 4 });
    hotel.db.prepare("UPDATE accommodation_inventory SET rooms_booked=1 WHERE stay_date='2026-12-10'").run();
    outOfService('103');
    assert.deepEqual(shortNightsOf(hotel.db, hotel.operatorId, hotel.propertyId, NOW)[hotel.roomId],
      { date: '2026-12-10', promised: 3, rooms: 2 });
  });

  test('a room out of service does not count towards the rooms that cover the bookings', () => {
    confirmCount(5);
    number({ numbers: '101 102' });
    hotel.deskBooking({ rooms: 3, adults: 6 });
    outOfService('101');
    assert.throws(() => confirmCount(3), /already booked/);
    confirmCount(4);
    assert.equal(total(), 4);
  });

  test('deleting a number cannot take away a room that is booked', () => {
    number({ numbers: '101 102 103' });
    hotel.deskBooking({ rooms: 3, adults: 6 });
    assert.throws(() => unlist('103'), /already booked/);
    assert.equal(unit('103').roomNumber, '103', 'the refusal must leave the number where it was');
    assert.equal(total(), 3);
  });

  test('a room out of service stays in the count and comes off the nights', () => {
    number({ numbers: '101 102 103' });
    outOfService('102');
    assert.equal(total(), 3);
    const tenth = availabilityFor(hotel.db, hotel.roomId, '2026-12-10', '2026-12-11', { now: NOW })[0]!;
    assert.equal(tenth.physical, 2);
  });

  test('a typing mistake comes off a full list, and not off a part of one', () => {
    number({ numbers: '101 102 103 999' });
    assert.equal(total(), 4);
    unlist('999');
    assert.equal(total(), 3);

    confirmCount(30);
    unlist('103');
    assert.equal(total(), 30);
  });

  test('a room somebody was given cannot be closed or deleted under them', () => {
    number({ numbers: '101 102 103' });
    const booking = hotel.deskBooking();
    assignRoom(hotel.db, hotel.operatorId, booking.id, unit('101').id);
    const named = new RegExp(booking.reference);
    assert.throws(() => outOfService('101'), named);
    assert.throws(() => unlist('101'), named);
    // Once they have gone home it is an ordinary room again.
    assert.equal(outOfService('101', new Date('2026-12-20T03:00:00.000Z')).status, 'out_of_service');
  });

  test('the count cannot go below guests still to come, and past ones do not hold it up', () => {
    hotel.deskBooking({ rooms: 3, adults: 6 });
    hotel.db.prepare("UPDATE accommodation_reservations SET status='pending'").run();
    const saveBasics = (now: Date) => updateRoomTypeBasics(
      hotel.db, hotel.operatorId, hotel.propertyId, hotel.roomId,
      { name: 'Deluxe', totalRooms: 2, minRateTHB: 1500 }, now,
    );
    assert.throws(() => confirmCount(2), /already booked/);
    assert.throws(() => saveBasics(NOW), /already booked/);
    saveBasics(new Date('2027-01-20T03:00:00.000Z'));
    assert.equal(total(), 2);
  });

  test('a list as long as a novel is refused', () => {
    const tooMany = Array.from({ length: 2001 }, (_, n) => `R${n}`).join(' ');
    assert.throws(() => number({ numbers: tooMany }), /2,000 rooms/);
    assert.throws(() => number({ numbers: 'x'.repeat(21) }), /20 characters/);
  });
});

describe('taking a rate away', () => {
  const spareRate = (): string => {
    const id = addRatePlan(hotel.db, hotel.operatorId, hotel.propertyId, {
      roomTypeId: hotel.roomId, name: 'Room only', includedGuests: 2, cancellationPolicy: 'None.',
      paymentPolicy: 'At the property.', minAdvanceDays: 0, minNights: 1,
    }, NOW);
    setRateAndAvailability(hotel.db, hotel.operatorId, hotel.propertyId, {
      roomTypeId: hotel.roomId, ratePlanId: id, startDate: '2026-12-10', endDate: '2026-12-12',
      roomsForSale: 3, priceTHB: 1200, minStay: 1,
    });
    return id;
  };
  const remove = (ratePlanId: string, now: Date) =>
    removeRatePlan(hotel.db, hotel.operatorId, hotel.propertyId, ratePlanId, now);

  test('a basket somebody walked away from does not block it', () => {
    const ratePlanId = spareRate();
    holdStay(hotel.db, 'ana', hotel.stay({ ratePlanId }), NOW);
    assert.equal(remove(ratePlanId, new Date(NOW.getTime() + 3_600_000)), 'deleted');
  });

  test('a basket somebody is paying for does', () => {
    const ratePlanId = spareRate();
    holdStay(hotel.db, 'ana', hotel.stay({ ratePlanId }), NOW);
    assert.equal(remove(ratePlanId, NOW), 'retired');
  });
});

test('another operator cannot close your nights or open your rooms', () => {
  hotel.db.prepare("INSERT INTO hosts (id,name,type) VALUES ('op-other','Other','operator')").run();
  assert.throws(() => setStopSell(hotel.db, 'op-other', hotel.propertyId, {}), InvalidAccommodation);
  assert.throws(() => openForSale(hotel.db, 'op-other', hotel.propertyId, {}, NOW), InvalidAccommodation);
});
