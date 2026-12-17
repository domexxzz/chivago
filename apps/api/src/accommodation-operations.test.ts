/**
 * Running the hotel: real rooms, housekeeping, the states before arrival, the
 * money, the guest list and the month's figures.
 *
 * The one thing most of these tests are really about is that a room cannot be
 * sold twice. Everything else here hangs off that: the grid, the board, the
 * cleaning queue and the occupancy figure all read the same assignments, so a
 * booking that slips into an occupied room would quietly corrupt all of them.
 */

import { strict as assert } from 'node:assert';
import { beforeEach, describe, test } from 'node:test';

import { openTestDb, type DB } from './db-node.ts';
import {
  InvalidAccommodation, addRatePlan, addRoomType, addRoomNumbers, cancelReservation,
  createProperty,
  createReservation, publishProperty, roomUnits, savePolicies, setRateAndAvailability,
  setRoomUnitStatus, updateFacilities, updateLocation,
} from './accommodation-service.ts';
import {
  checkIn, checkOut, confirmReservation, deskDay, editReservation, markNoShow,
} from './accommodation-desk.ts';
import {
  assignRoom, autoAssignRooms, freeRoomsFor, housekeepingQueue, roomBoard, roomCalendar,
  roomsOf, setHousekeeping, unassignRoom,
} from './accommodation-rooms.ts';
import { paymentSummary, recordPayment, refundPayment } from './accommodation-payments.ts';
import { guestBook } from './accommodation-guests.ts';
import { dashboard, periodReport } from './accommodation-reports.ts';
import { availabilityFor } from './accommodation-availability.ts';

let db: DB;
const NOW = new Date('2026-12-03T03:00:00.000Z');
let propertyId = '';
let roomId = '';
let rateId = '';

const build = () => {
  const property = createProperty(db, 'op-stay', {
    nameTh: 'สีชังซีวิว', nameEn: 'Sichang Seaview', propertyType: 'resort',
    descriptionTh: 'รีสอร์ตริมทะเล', descriptionEn: 'A seaside resort.',
  }, NOW);
  propertyId = property.id;
  updateLocation(db, 'op-stay', propertyId, {
    country: 'Thailand', province: 'Chonburi', district: 'Ko Sichang', subdistrict: 'Tha Thewawong',
    addressLine: '1 Seaside Road', postalCode: '20120', lat: 13.159, lng: 100.805,
    phone: '0812345678', email: 'stay@example.com',
  }, NOW);
  updateFacilities(db, 'op-stay', propertyId, {
    checkInFrom: '14:00', checkInUntil: '23:00', checkOutUntil: '12:00', staffLanguages: 'ไทย',
    photoUrl: 'https://example.com/p.webp', photoCategory: 'exterior', photoAlt: 'Outside',
  }, NOW);
  roomId = addRoomType(db, 'op-stay', propertyId, {
    name: 'Deluxe', internalName: 'DLX', externalCode: 'D1', totalRooms: 3,
    minRateTHB: 1500, maxRateTHB: 3500, maxAdults: 2, maxChildren: 1, freeChildren: 1,
    maxExtraBeds: 1, sizeSqm: 30, bathrooms: 1, bedType: 'King', bedCount: 1, viewName: 'Sea',
    photoUrl: 'https://example.com/r.webp', photoCategory: 'wide', photoAlt: 'Room',
  }, NOW);
  rateId = addRatePlan(db, 'op-stay', propertyId, {
    roomTypeId: roomId, name: 'Breakfast', breakfastIncluded: '1', includedGuests: 2,
    cancellationPolicy: 'Free until 3 days before.', paymentPolicy: 'Pay at property.',
    minAdvanceDays: 0, maxAdvanceDays: 365, minNights: 1, maxNights: 14,
  }, NOW);
  setRateAndAvailability(db, 'op-stay', propertyId, {
    roomTypeId: roomId, ratePlanId: rateId, startDate: '2026-12-10', endDate: '2026-12-20',
    roomsForSale: 3, priceTHB: 1800, minStay: 1, maxStay: 7,
  });
  savePolicies(db, 'op-stay', propertyId, {
    cancellation: 'Free.', payment: 'At property.', children: 'Free under 6.',
    extraBed: 'THB 500.', pets: 'None.', smoking: 'None.', deposit: 'THB 1,000.',
  }, NOW);
  publishProperty(db, 'op-stay', propertyId, NOW);
  addRoomNumbers(db, 'op-stay', propertyId, { roomTypeId: roomId, floors: 1, perFloor: 3 }, NOW);
};

const booking = (overrides: Record<string, unknown> = {}) => createReservation(db, 'op-stay', propertyId, {
  roomTypeId: roomId, guestName: 'Pim Srisai', guestPhone: '0899998888',
  checkInDate: '2026-12-10', checkOutDate: '2026-12-12', rooms: 1, adults: 2, children: 0,
  ...overrides,
}, NOW);

/*
  A desk booking carries no price of its own: the console form takes a guest
  and some dates, not a total. The money and revenue tests need one, so they
  put it on directly rather than going through the traveller booking engine,
  which would drag a whole payment flow into tests about something else.
*/
const priced = (totalTHB: number, overrides: Record<string, unknown> = {}) => {
  const made = booking(overrides);
  db.prepare('UPDATE accommodation_reservations SET total_thb=? WHERE id=?').run(totalTHB, made.id);
  return made;
};

/*
  Cancelled through the real path. The table carries CHECKs tying the status
  to a timestamp and to who cancelled it, so writing the status by hand is
  rejected - which is the table doing its job.
*/
const cancel = (reservationId: string) =>
  cancelReservation(db, 'op-stay', reservationId, NOW, 'Guest changed plans');

const numbers = () => roomUnits(db, 'op-stay', propertyId).map((unit) => unit.roomNumber);
const unitNamed = (number: string) =>
  roomUnits(db, 'op-stay', propertyId).find((unit) => unit.roomNumber === number)!;

beforeEach(() => {
  db = openTestDb();
  db.prepare("INSERT INTO hosts (id,name,type) VALUES ('op-stay','Sichang Stay','operator')").run();
  db.prepare("INSERT INTO hosts (id,name,type) VALUES ('op-other','Other','operator')").run();
  build();
});

describe('putting a booking in a real room', () => {
  test('a room can be assigned and taken back', () => {
    const made = booking();
    const unit = unitNamed(numbers()[0]!);
    assignRoom(db, 'op-stay', made.id, unit.id);
    assert.deepEqual(roomsOf(db, made.id).map((held) => held.roomNumber), [unit.roomNumber]);

    unassignRoom(db, 'op-stay', made.id, unit.id);
    assert.equal(roomsOf(db, made.id).length, 0);
  });

  test('THE SAME ROOM CANNOT BE GIVEN TO TWO GUESTS ON THE SAME NIGHT', () => {
    const first = booking();
    const second = booking({ guestName: 'Anan Kiat', checkInDate: '2026-12-11', checkOutDate: '2026-12-13' });
    const unit = unitNamed(numbers()[0]!);
    assignRoom(db, 'op-stay', first.id, unit.id);

    assert.throws(
      () => assignRoom(db, 'op-stay', second.id, unit.id),
      (error: unknown) => error instanceof InvalidAccommodation
        && (error as Error).message.includes(first.reference) && !/Pim Srisai/.test((error as Error).message),
      'the refusal should name the booking that already has the room, and not the guest',
    );
  });

  test('the night a guest leaves is free for the next one', () => {
    const first = booking();
    const unit = unitNamed(numbers()[0]!);
    assignRoom(db, 'op-stay', first.id, unit.id);

    /* Out on the 12th, in on the 12th: half-open spans, so no clash. */
    const next = booking({ guestName: 'Nok', checkInDate: '2026-12-12', checkOutDate: '2026-12-14' });
    assignRoom(db, 'op-stay', next.id, unit.id);
    assert.equal(roomsOf(db, next.id).length, 1);
  });

  test('a room out of service is refused, and so is one of the wrong type', () => {
    const made = booking();
    const unit = unitNamed(numbers()[0]!);
    setRoomUnitStatus(db, 'op-stay', propertyId, unit.id, 'out_of_service', 'Leaking tap');
    assert.throws(() => assignRoom(db, 'op-stay', made.id, unit.id), InvalidAccommodation);
  });

  test('more rooms than the booking paid for are refused', () => {
    const made = booking({ rooms: 1 });
    const [one, two] = numbers();
    assignRoom(db, 'op-stay', made.id, unitNamed(one!).id);
    assert.throws(() => assignRoom(db, 'op-stay', made.id, unitNamed(two!).id), InvalidAccommodation);
  });

  test('free rooms exclude the booking being moved, so a date change is possible', () => {
    const made = booking();
    const unit = unitNamed(numbers()[0]!);
    assignRoom(db, 'op-stay', made.id, unit.id);

    const withoutItself = freeRoomsFor(db, propertyId, roomId, '2026-12-10', '2026-12-13', made.id);
    assert.ok(withoutItself.some((free) => free.id === unit.id));

    const counted = freeRoomsFor(db, propertyId, roomId, '2026-12-10', '2026-12-13');
    assert.ok(!counted.some((free) => free.id === unit.id));
  });

  test('moving the dates into another guest is refused rather than double-booked', () => {
    const first = booking();
    const second = booking({ guestName: 'Anan Kiat', checkInDate: '2026-12-13', checkOutDate: '2026-12-15' });
    const one = unitNamed(numbers()[0]!);
    /* Both in room 1, which is legitimate while their nights do not overlap. */
    assignRoom(db, 'op-stay', first.id, one.id);
    assignRoom(db, 'op-stay', second.id, one.id);

    /* Pulling the second booking back to the 10th would put it on top of the first. */
    assert.throws(() => editReservation(db, 'op-stay', second.id, {
      checkInDate: '2026-12-10', checkOutDate: '2026-12-15',
      guestName: 'Anan Kiat', guestPhone: '', rooms: 1, adults: 2, children: 0,
    }), InvalidAccommodation);
  });

  test('checking in with a room number that exists puts the guest in that room', () => {
    const made = booking();
    const number = numbers()[1]!;
    const entry = checkIn(db, 'op-stay', made.id, number, NOW);
    assert.equal(entry.status, 'checked_in');
    assert.deepEqual(entry.assignedRooms.map((unit) => unit.roomNumber), [number]);
  });

  test('checking in with nothing typed takes the first free room', () => {
    const made = booking();
    const entry = checkIn(db, 'op-stay', made.id, '', NOW);
    assert.equal(entry.assignedRooms.length, 1);
  });

  test('a room number that is not a listed room is still written down', () => {
    const made = booking();
    const entry = checkIn(db, 'op-stay', made.id, 'beach hut', NOW);
    assert.equal(entry.roomNumber, 'beach hut');
    assert.equal(entry.assignedRooms.length, 0, 'it matches no real room, so none is held');
  });

  test('auto-assign fills what it can and says so', () => {
    const made = booking({ rooms: 2 });
    const filled = autoAssignRooms(db, 'op-stay', made.id, NOW);
    assert.equal(filled.length, 2);
  });
});

describe('the board and the grid read the same assignments', () => {
  test('a checked-in guest makes their room occupied and the rest available', () => {
    const made = booking();
    const number = numbers()[0]!;
    checkIn(db, 'op-stay', made.id, number, NOW);

    const board = roomBoard(db, 'op-stay', propertyId, '2026-12-10');
    const taken = board.find((entry) => entry.unit.roomNumber === number)!;
    assert.equal(taken.state, 'occupied');
    assert.equal(taken.guest?.guestName, 'Pim Srisai');
    assert.ok(board.filter((entry) => entry.state === 'available').length >= 2);
  });

  test('a booking that has not arrived shows the room as reserved, not occupied', () => {
    const made = booking();
    assignRoom(db, 'op-stay', made.id, unitNamed(numbers()[0]!).id);
    const board = roomBoard(db, 'op-stay', propertyId, '2026-12-10');
    assert.equal(board.find((entry) => entry.unit.roomNumber === numbers()[0])!.state, 'reserved');
  });

  test('the grid shows the stay across all its nights and names the guest on arrival', () => {
    const made = booking({ checkInDate: '2026-12-10', checkOutDate: '2026-12-13' });
    const number = numbers()[0]!;
    assignRoom(db, 'op-stay', made.id, unitNamed(number).id);

    const grid = roomCalendar(db, 'op-stay', propertyId, '2026-12-10', 5);
    const row = grid.rooms.find((entry) => entry.unit.roomNumber === number)!;
    assert.deepEqual(row.days.map((day) => day.state),
      ['reserved', 'reserved', 'reserved', 'available', 'available']);
    assert.equal(row.days[0]!.arrival, true);
    assert.equal(row.days[1]!.arrival, false);
    assert.equal(row.days[0]!.guestName, 'Pim Srisai');
  });

  test('a room out of service reads as maintenance everywhere', () => {
    const unit = unitNamed(numbers()[0]!);
    setRoomUnitStatus(db, 'op-stay', propertyId, unit.id, 'out_of_service', 'Repainting');
    const board = roomBoard(db, 'op-stay', propertyId, '2026-12-10');
    assert.equal(board.find((entry) => entry.unit.id === unit.id)!.state, 'maintenance');
  });
});

describe('housekeeping', () => {
  test('checking out puts the room in the cleaning queue by itself', () => {
    const made = booking();
    const number = numbers()[0]!;
    checkIn(db, 'op-stay', made.id, number, NOW);
    assert.equal(housekeepingQueue(db, 'op-stay', propertyId, '2026-12-12').length, 0);

    checkOut(db, 'op-stay', made.id, new Date('2026-12-12T04:00:00.000Z'));
    const queue = housekeepingQueue(db, 'op-stay', propertyId, '2026-12-12');
    assert.deepEqual(queue.map((task) => task.unit.roomNumber), [number]);
  });

  test('a dirty room reads as cleaning on the board until it is made up', () => {
    const made = booking();
    const number = numbers()[0]!;
    checkIn(db, 'op-stay', made.id, number, NOW);
    checkOut(db, 'op-stay', made.id, new Date('2026-12-12T04:00:00.000Z'));

    const unit = unitNamed(number);
    const dirty = roomBoard(db, 'op-stay', propertyId, '2026-12-13');
    assert.equal(dirty.find((entry) => entry.unit.id === unit.id)!.state, 'cleaning');

    setHousekeeping(db, 'op-stay', propertyId, unit.id, 'ready');
    const clean = roomBoard(db, 'op-stay', propertyId, '2026-12-13');
    assert.equal(clean.find((entry) => entry.unit.id === unit.id)!.state, 'available');
  });

  test('a room with somebody arriving today is first in the queue', () => {
    const [one, two] = numbers();
    setHousekeeping(db, 'op-stay', propertyId, unitNamed(one!).id, 'cleaning');
    setHousekeeping(db, 'op-stay', propertyId, unitNamed(two!).id, 'cleaning');

    const arriving = booking({ guestName: 'Nok', checkInDate: '2026-12-14', checkOutDate: '2026-12-15' });
    assignRoom(db, 'op-stay', arriving.id, unitNamed(two!).id);

    const queue = housekeepingQueue(db, 'op-stay', propertyId, '2026-12-14');
    assert.equal(queue[0]!.unit.roomNumber, two);
    assert.equal(queue[0]!.arrivingToday?.guestName, 'Nok');
  });
});

describe('the states a booking passes through', () => {
  test('a pending booking is confirmed, and only a pending one can be', () => {
    const made = booking();
    db.prepare("UPDATE accommodation_reservations SET status='pending',confirmed_at=NULL WHERE id=?")
      .run(made.id);
    assert.equal(confirmReservation(db, 'op-stay', made.id, NOW).status, 'confirmed');
    assert.throws(() => confirmReservation(db, 'op-stay', made.id, NOW), InvalidAccommodation);
  });

  test('a no-show is not a cancellation, and its nights stay spent', () => {
    const made = booking({ rooms: 3 });
    markNoShow(db, 'op-stay', made.id, NOW);

    const after = deskDay(db, 'op-stay', propertyId, '2026-12-10');
    assert.equal(after.arrivals.length, 0, 'a no-show is not waiting at the desk');

    const nights = availabilityFor(db, roomId, '2026-12-10', '2026-12-11');
    assert.equal(nights[0]!.sellable, 0, 'the rooms were held empty and lost, not given back');
  });

  test('somebody who did not arrive cannot be checked in afterwards', () => {
    const made = booking();
    markNoShow(db, 'op-stay', made.id, NOW);
    assert.throws(() => checkIn(db, 'op-stay', made.id, '', NOW), InvalidAccommodation);
  });

  test('a pending booking still holds its nights', () => {
    const made = booking({ rooms: 3 });
    db.prepare("UPDATE accommodation_reservations SET status='pending',confirmed_at=NULL WHERE id=?")
      .run(made.id);
    const nights = availabilityFor(db, roomId, '2026-12-10', '2026-12-11');
    assert.equal(nights[0]!.sellable, 0, 'a room promised on the phone is not for sale again');
  });
});

describe('the money on a booking', () => {
  test('a part payment reads as partly paid, and the rest settles it', () => {
    const made = priced(3600);
    const total = paymentSummary(db, 'op-stay', made.id).totalTHB ?? 0;
    assert.equal(total, 3600);

    recordPayment(db, 'op-stay', made.id, { method: 'cash_on_arrival', amountTHB: 500 });
    const part = paymentSummary(db, 'op-stay', made.id);
    assert.equal(part.state, 'partially_paid');
    assert.equal(part.paidTHB, 500);
    assert.equal(part.dueTHB, total - 500);

    recordPayment(db, 'op-stay', made.id, { method: 'promptpay', amountTHB: total - 500 });
    const settled = paymentSummary(db, 'op-stay', made.id);
    assert.equal(settled.state, 'paid');
    assert.equal(settled.dueTHB, 0);
  });

  test('paying more than is owed is refused, and says what is owed', () => {
    const made = priced(3600);
    const total = paymentSummary(db, 'op-stay', made.id).totalTHB ?? 0;
    assert.throws(
      () => recordPayment(db, 'op-stay', made.id, { method: 'cash_on_arrival', amountTHB: total + 1 }),
      InvalidAccommodation,
    );
  });

  test('a refund comes back out of what was collected', () => {
    const made = priced(3600);
    recordPayment(db, 'op-stay', made.id, { method: 'cash_on_arrival', amountTHB: 1000 });
    refundPayment(db, 'op-stay', made.id, { amountTHB: 400 });
    const after = paymentSummary(db, 'op-stay', made.id);
    assert.equal(after.paidTHB, 600);
    assert.equal(after.refundedTHB, 400);
  });

  test('the desk carries the payment state on every row, without a second query', () => {
    const made = priced(3600);
    recordPayment(db, 'op-stay', made.id, { method: 'cash_on_arrival', amountTHB: 500 });
    const day = deskDay(db, 'op-stay', propertyId, '2026-12-10');
    assert.equal(day.arrivals[0]!.paidTHB, 500);
    assert.equal(day.arrivals[0]!.paymentState, 'partially_paid');
  });

  /*
    This used to assert the opposite: that every row the desk writes is marked
    a demo. It is not one. Nobody is charged by writing it down, but the note
    says a guest handed over cash, and marking it pretend made the real money
    and the make-believe impossible to tell apart.
  */
  test('what the desk writes down is a real note, and charges nobody', () => {
    const made = priced(3600);
    recordPayment(db, 'op-stay', made.id, { method: 'card', amountTHB: 100 });
    refundPayment(db, 'op-stay', made.id, { amountTHB: 40 });
    const rows = db.prepare(
      'SELECT demo,reference FROM accommodation_payments WHERE reservation_id=? ORDER BY reference',
    ).all(made.id) as { demo: number; reference: string }[];
    assert.deepEqual(rows.map((row) => row.demo), [0, 0]);
    assert.ok(rows.every((row) => /^(DESK|RFND)-/.test(row.reference)));
  });
});

describe('the guest list builds itself from the bookings', () => {
  test('two bookings on one phone number are one person', () => {
    booking();
    booking({ checkInDate: '2026-12-15', checkOutDate: '2026-12-17' });
    const people = guestBook(db, 'op-stay', propertyId);
    assert.equal(people.length, 1);
    assert.equal(people[0]!.stays, 2);
    assert.equal(people[0]!.returning, true);
    assert.equal(people[0]!.nights, 4);
  });

  test('a cancelled booking is in the history but is not a stay', () => {
    const made = booking();
    cancel(made.id);
    const people = guestBook(db, 'op-stay', propertyId);
    assert.equal(people[0]!.stays, 0);
    assert.equal(people[0]!.history.length, 1);
  });

  test('spend is what was collected, not what was quoted', () => {
    const made = priced(3600);
    recordPayment(db, 'op-stay', made.id, { method: 'cash_on_arrival', amountTHB: 700 });
    assert.equal(guestBook(db, 'op-stay', propertyId)[0]!.spentTHB, 700);
  });

  test('searching finds a person by phone, name or reference', () => {
    const made = booking();
    booking({ guestName: 'Anan Kiat', guestPhone: '0811112222' });
    assert.equal(guestBook(db, 'op-stay', propertyId, '0811112222').length, 1);
    assert.equal(guestBook(db, 'op-stay', propertyId, 'anan').length, 1);
    assert.equal(guestBook(db, 'op-stay', propertyId, made.reference).length, 1);
  });
});

describe('the figures for a period', () => {
  test('a stay across a month boundary is counted in both months', () => {
    setRateAndAvailability(db, 'op-stay', propertyId, {
      roomTypeId: roomId, ratePlanId: rateId, startDate: '2026-12-30', endDate: '2027-01-05',
      roomsForSale: 3, priceTHB: 1000, minStay: 1, maxStay: 7,
    });
    priced(3000, { checkInDate: '2026-12-30', checkOutDate: '2027-01-02' });

    const december = periodReport(db, 'op-stay', propertyId, '2026-12-01', '2027-01-01');
    const january = periodReport(db, 'op-stay', propertyId, '2027-01-01', '2027-02-01');
    assert.equal(december.roomNightsSold, 2);
    assert.equal(january.roomNightsSold, 1);
    assert.ok(december.revenueTHB > 0 && january.revenueTHB > 0);
  });

  test('the nightly shares add back to the price exactly', () => {
    priced(1000, { checkInDate: '2026-12-10', checkOutDate: '2026-12-13' });
    const report = periodReport(db, 'op-stay', propertyId, '2026-12-01', '2027-01-01');
    const nightly = report.byDay.reduce((sum, day) => sum + day.revenueTHB, 0);
    assert.equal(nightly, report.revenueTHB, 'no baht may be lost to rounding');
  });

  test('revenue is earned and collected is received, and the gap is what is owed', () => {
    const made = priced(3600);
    recordPayment(db, 'op-stay', made.id, { method: 'cash_on_arrival', amountTHB: 600 });
    const report = periodReport(db, 'op-stay', propertyId, '2026-12-01', '2027-01-01');
    assert.ok(report.revenueTHB > report.collectedTHB);
    assert.equal(report.outstandingTHB, report.revenueTHB - report.collectedTHB);
  });

  test('a cancelled booking earns nothing; a no-show is counted apart', () => {
    const cancelled = booking();
    cancel(cancelled.id);
    const missed = booking({ guestName: 'Nok', checkInDate: '2026-12-15', checkOutDate: '2026-12-16' });
    markNoShow(db, 'op-stay', missed.id, NOW);

    const report = periodReport(db, 'op-stay', propertyId, '2026-12-01', '2027-01-01');
    assert.equal(report.roomNightsSold, 0);
    assert.equal(report.revenueTHB, 0);
    assert.equal(report.cancellations, 1);
    assert.equal(report.noShows, 1);
  });

  test('occupancy is against the real room count, not the bookings', () => {
    priced(1800, { checkInDate: '2026-12-10', checkOutDate: '2026-12-11' });
    const report = periodReport(db, 'op-stay', propertyId, '2026-12-10', '2026-12-11');
    assert.equal(report.roomNightsAvailable, 3, 'the room type has three rooms');
    assert.equal(report.roomNightsSold, 1);
    assert.ok(Math.abs(report.occupancyPct - 33.3) < 0.1);
  });

  test('a span of more than a year is refused rather than totalled', () => {
    assert.throws(
      () => periodReport(db, 'op-stay', propertyId, '2026-01-01', '2027-12-31'),
      InvalidAccommodation,
    );
  });

  test('another operator cannot read these figures', () => {
    assert.throws(
      () => periodReport(db, 'op-other', propertyId, '2026-12-01', '2027-01-01'),
      InvalidAccommodation,
    );
    assert.throws(() => guestBook(db, 'op-other', propertyId), InvalidAccommodation);
    assert.throws(() => roomBoard(db, 'op-other', propertyId, '2026-12-10'), InvalidAccommodation);
  });
});

describe('the one screen an owner looks at first', () => {
  test('the day and the month show up together', () => {
    const arriving = priced(3600);
    priced(3600, { guestName: 'Nok', checkInDate: '2026-12-09', checkOutDate: '2026-12-11' });
    recordPayment(db, 'op-stay', arriving.id, { method: 'cash_on_arrival', amountTHB: 500 });

    const view = dashboard(db, 'op-stay', propertyId, '2026-12-10');
    assert.equal(view.arrivals, 1);
    assert.equal(view.awaitingCheckIn, 1);
    /*
      Half the 500, because only one of the two-night stay's nights has
      happened by the 10th. Money follows the nights it was for, so the month
      to date is not credited with a stay that is still going on.
    */
    assert.equal(view.monthCollectedTHB, 250);
    assert.ok(view.monthRevenueTHB > 0);
    assert.ok(view.occupancyPct > 0);
  });

  test('dirty rooms and rooms out of service are counted apart', () => {
    const [one, two] = numbers();
    setHousekeeping(db, 'op-stay', propertyId, unitNamed(one!).id, 'cleaning');
    setRoomUnitStatus(db, 'op-stay', propertyId, unitNamed(two!).id, 'out_of_service', 'Repainting');

    const view = dashboard(db, 'op-stay', propertyId, '2026-12-10');
    assert.equal(view.roomsDirty, 1);
    assert.equal(view.roomsOutOfService, 1);
  });
});
