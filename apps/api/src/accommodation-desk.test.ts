import { strict as assert } from 'node:assert';
import { beforeEach, describe, test } from 'node:test';

import { openTestDb, type DB } from './db-node.ts';
import {
  InvalidAccommodation, addRatePlan, addRoomType, createProperty, createReservation,
  publishProperty, ratePlansOf, removePhoto, removeRatePlan, removeRoomType, roomTypesOf,
  savePolicies, setRateAndAvailability, unpublishProperty, updateFacilities,
  updateLocation, propertyOf,
  addRoomNumbers, previewRoomNumbers, roomUnits, roomUnitCounts,
  setRoomUnitStatus, removeRoomUnit, updateRoomTypeBasics,
} from './accommodation-service.ts';
import { openFixtureBookings } from './accommodation-fixture.ts';
import {
  checkIn, checkOut, deskDay, editReservation, reservationLedger, undoCheckIn,
} from './accommodation-desk.ts';
import { quoteStay, InvalidBooking } from './accommodation-booking.ts';
import { openForSale, roomSaleReadiness, setStopSell } from './accommodation-sale.ts';
import { usableRooms } from './accommodation-availability.ts';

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
    roomTypeId: roomId, ratePlanId: rateId, startDate: '2026-12-10', endDate: '2026-12-14',
    roomsForSale: 3, priceTHB: 1800, minStay: 1, maxStay: 7,
  });
  savePolicies(db, 'op-stay', propertyId, {
    cancellation: 'Free.', payment: 'At property.', children: 'Free under 6.',
    extraBed: 'THB 500.', pets: 'None.', smoking: 'None.', deposit: 'THB 1,000.',
  }, NOW);
  publishProperty(db, 'op-stay', propertyId, NOW);
  openFixtureBookings(db, 'op-stay', propertyId);
};

const booking = (overrides: Record<string, unknown> = {}) => createReservation(db, 'op-stay', propertyId, {
  roomTypeId: roomId, guestName: 'Pim Srisai', guestPhone: '0899998888',
  checkInDate: '2026-12-10', checkOutDate: '2026-12-12', rooms: 1, adults: 2, children: 0,
  ...overrides,
}, NOW);

beforeEach(() => {
  db = openTestDb();
  db.prepare("INSERT INTO hosts (id,name,type) VALUES ('op-stay','Sichang Stay','operator')").run();
  db.prepare("INSERT INTO hosts (id,name,type) VALUES ('op-other','Other','operator')").run();
  build();
});

describe('the day at the desk', () => {
  test('an arrival, a stayover and a departure land in the right lists', () => {
    booking({ guestName: 'Arrives Today', checkInDate: '2026-12-11', checkOutDate: '2026-12-13' });
    booking({ guestName: 'Leaves Today', checkInDate: '2026-12-09', checkOutDate: '2026-12-11' });
    booking({ guestName: 'Staying On', checkInDate: '2026-12-10', checkOutDate: '2026-12-13' });
    const day = deskDay(db, 'op-stay', propertyId, '2026-12-11');
    assert.deepEqual(day.arrivals.map((e) => e.guestName), ['Arrives Today']);
    assert.deepEqual(day.departures.map((e) => e.guestName), ['Leaves Today']);
    assert.deepEqual(day.inHouse.map((e) => e.guestName).sort(), ['Arrives Today', 'Staying On']);
  });

  test('the to-do counts only count what is still to do', () => {
    const arriving = booking({ checkInDate: '2026-12-11', checkOutDate: '2026-12-13' });
    let day = deskDay(db, 'op-stay', propertyId, '2026-12-11');
    assert.equal(day.awaitingCheckIn, 1);
    checkIn(db, 'op-stay', arriving.id, '204', NOW);
    day = deskDay(db, 'op-stay', propertyId, '2026-12-11');
    assert.equal(day.awaitingCheckIn, 0);
  });

  test('a cancelled booking is on nobody\'s list', () => {
    const made = booking();
    db.prepare(`UPDATE accommodation_reservations SET status='cancelled',cancelled_at=?,
      cancelled_by_role='operator' WHERE id=?`).run(NOW.toISOString(), made.id);
    const day = deskDay(db, 'op-stay', propertyId, '2026-12-10');
    assert.equal(day.arrivals.length, 0);
    assert.equal(day.inHouse.length, 0);
  });

  test('another operator sees nothing', () => {
    assert.throws(() => deskDay(db, 'op-other', propertyId, '2026-12-10'), InvalidAccommodation);
  });
});

describe('checking in and out', () => {
  test('a room number can be given at the desk rather than at booking', () => {
    const made = booking();
    assert.equal(made.roomNumber, '');
    const entry = checkIn(db, 'op-stay', made.id, '204', NOW);
    assert.equal(entry.status, 'checked_in');
    assert.equal(entry.roomNumber, '204');
    assert.ok(entry.checkedInAt);
  });

  test('checking out needs a check-in first', () => {
    const made = booking();
    assert.throws(() => checkOut(db, 'op-stay', made.id, NOW), /Check the guest in/);
  });

  test('a finished stay still occupies the nights it used', () => {
    booking({ rooms: 3, adults: 2 });
    const made = reservationLedger(db, 'op-stay', propertyId)[0]!;
    checkIn(db, 'op-stay', made.reservationId, '201', NOW);
    checkOut(db, 'op-stay', made.reservationId, NOW);
    // The guest has gone, but the 10th and 11th are spent and must not come back.
    assert.throws(
      () => quoteStay(db, {
        roomTypeId: roomId, ratePlanId: rateId, checkIn: '2026-12-10', checkOut: '2026-12-12',
        rooms: 1, adults: 2, children: 0,
      }, NOW),
      (error: InvalidBooking) => error.code === 'SOLD_OUT',
    );
  });

  test('a check-in made by mistake can be undone', () => {
    const made = booking();
    checkIn(db, 'op-stay', made.id, '204', NOW);
    const back = undoCheckIn(db, 'op-stay', made.id, NOW);
    assert.equal(back.status, 'confirmed');
    assert.equal(back.checkedInAt, null);
  });

  test('checking in twice is not an error', () => {
    const made = booking();
    checkIn(db, 'op-stay', made.id, '204', NOW);
    assert.equal(checkIn(db, 'op-stay', made.id, '', NOW).status, 'checked_in');
  });

  test('another operator cannot check in your guest', () => {
    const made = booking();
    assert.throws(() => checkIn(db, 'op-other', made.id, '', NOW), InvalidAccommodation);
  });
});

describe('fixing a booking', () => {
  test('a name typed wrong can be corrected', () => {
    const made = booking({ guestName: 'Pmi Srisai' });
    assert.equal(editReservation(db, 'op-stay', made.id, { guestName: 'Pim Srisai' }, NOW).guestName, 'Pim Srisai');
  });

  test('keeping the same nights does not collide with the booking itself', () => {
    const made = booking({ rooms: 3, adults: 2 });
    // Every room is taken by this very booking; editing the name must not be
    // refused for lack of rooms.
    assert.equal(editReservation(db, 'op-stay', made.id, { guestName: 'Renamed' }, NOW).guestName, 'Renamed');
  });

  test('extending into a full night is refused, and names the night', () => {
    booking({ guestName: 'Blocker', rooms: 3, adults: 2, checkInDate: '2026-12-12', checkOutDate: '2026-12-13' });
    const made = booking({ guestName: 'Mover', checkInDate: '2026-12-10', checkOutDate: '2026-12-12' });
    assert.throws(
      () => editReservation(db, 'op-stay', made.id, { checkOutDate: '2026-12-13' }, NOW),
      /Not enough physical rooms on 2026-12-12/,
    );
  });

  test('shortening a stay gives the night back', () => {
    const made = booking({ rooms: 3, adults: 2, checkInDate: '2026-12-10', checkOutDate: '2026-12-13' });
    editReservation(db, 'op-stay', made.id, { checkOutDate: '2026-12-11' }, NOW);
    const quote = quoteStay(db, {
      roomTypeId: roomId, ratePlanId: rateId, checkIn: '2026-12-11', checkOut: '2026-12-13',
      rooms: 3, adults: 2, children: 0,
    }, NOW);
    assert.equal(quote.availableRooms, 3);
  });

  test('an arrived guest cannot have their arrival date moved', () => {
    const made = booking();
    checkIn(db, 'op-stay', made.id, '204', NOW);
    assert.throws(
      () => editReservation(db, 'op-stay', made.id, { checkInDate: '2026-12-11' }, NOW),
      /already arrived/,
    );
  });
});

describe('taking catalogue things away', () => {
  test('a rate nobody booked is deleted outright', () => {
    const spare = addRatePlan(db, 'op-stay', propertyId, {
      roomTypeId: roomId, name: 'Added by mistake', includedGuests: 2,
      cancellationPolicy: 'x', paymentPolicy: 'y', minAdvanceDays: 0, minNights: 1,
    }, NOW);
    assert.equal(removeRatePlan(db, 'op-stay', propertyId, spare), 'deleted');
    assert.equal(ratePlansOf(db, 'op-stay', propertyId).some((p) => p.id === spare), false);
  });

  test('a rate somebody booked is retired, not erased', () => {
    db.prepare(`UPDATE accommodation_reservations SET rate_plan_id=? WHERE id=?`)
      .run(rateId, booking().id);
    assert.equal(removeRatePlan(db, 'op-stay', propertyId, rateId), 'retired');
    assert.ok(db.prepare('SELECT 1 FROM accommodation_rate_plans WHERE id=?').get(rateId),
      'the plan a booking points at must still resolve');
  });

  test('a published property keeps at least one room type', () => {
    assert.throws(() => removeRoomType(db, 'op-stay', propertyId, roomId), /at least one room type/);
  });

  test('a room somebody booked is retired, and its rates go with it', () => {
    addRoomType(db, 'op-stay', propertyId, {
      name: 'Standard', internalName: 'STD', externalCode: 'S1', totalRooms: 2,
      minRateTHB: 900, maxRateTHB: 1800, maxAdults: 2, maxChildren: 0, freeChildren: 0,
      maxExtraBeds: 0, sizeSqm: 22, bathrooms: 1, bedType: 'Twin', bedCount: 2, viewName: 'Garden',
      photoUrl: 'https://example.com/s.webp', photoCategory: 'wide', photoAlt: 'Standard',
    }, NOW);
    booking();
    assert.equal(removeRoomType(db, 'op-stay', propertyId, roomId), 'retired');
    assert.equal(roomTypesOf(db, 'op-stay', propertyId).some((r) => r.id === roomId), false,
      'a retired room is off the catalogue');
    assert.equal(ratePlansOf(db, 'op-stay', propertyId).some((plan) => plan.id === rateId), false);
    // ...but the rows survive, so a booking that points at them still resolves.
    assert.equal((db.prepare('SELECT active FROM accommodation_room_types WHERE id=?')
      .get(roomId) as { active: number }).active, 0);
    assert.equal((db.prepare('SELECT active FROM accommodation_rate_plans WHERE id=?')
      .get(rateId) as { active: number }).active, 0);
  });

  test('unpublishing takes the listing off sale and keeps the bookings', () => {
    const made = booking();
    const back = unpublishProperty(db, 'op-stay', propertyId, NOW);
    assert.equal(back.status, 'draft');
    assert.equal((db.prepare('SELECT active FROM listings WHERE id=?')
      .get(back.listingId!) as { active: number }).active, 0);
    assert.equal(reservationLedger(db, 'op-stay', propertyId)
      .find((e) => e.reservationId === made.id)?.status, 'confirmed');
  });

  test('publishing again is the same button', () => {
    unpublishProperty(db, 'op-stay', propertyId, NOW);
    assert.equal(publishProperty(db, 'op-stay', propertyId, NOW).status, 'published');
  });

  test('a photo can be taken down', () => {
    const photo = db.prepare('SELECT id FROM accommodation_property_photos WHERE property_id=?')
      .get(propertyId) as { id: string };
    removePhoto(db, 'op-stay', propertyId, 'property', photo.id);
    assert.throws(() => removePhoto(db, 'op-stay', propertyId, 'property', photo.id), /not found/);
  });
});

describe('closing nights without touching prices', () => {
  test('stop-sell closes the nights and the price survives', () => {
    assert.equal(setStopSell(db, 'op-stay', propertyId, {
      roomTypeId: roomId, startDate: '2026-12-10', endDate: '2026-12-11', stopSell: '1',
    }), 2);
    assert.throws(
      () => quoteStay(db, {
        roomTypeId: roomId, ratePlanId: rateId, checkIn: '2026-12-10', checkOut: '2026-12-12',
        rooms: 1, adults: 2, children: 0,
      }, NOW),
      (error: InvalidBooking) => error.code === 'SOLD_OUT',
    );
    assert.equal((db.prepare(
      'SELECT price_thb p FROM accommodation_room_rates WHERE rate_plan_id=? AND stay_date=?',
    ).get(rateId, '2026-12-10') as { p: number }).p, 1800);
  });

  test('reopening puts them back on sale', () => {
    setStopSell(db, 'op-stay', propertyId, {
      roomTypeId: roomId, startDate: '2026-12-10', endDate: '2026-12-11', stopSell: '1',
    });
    setStopSell(db, 'op-stay', propertyId, {
      roomTypeId: roomId, startDate: '2026-12-10', endDate: '2026-12-11', stopSell: '',
    });
    assert.equal(quoteStay(db, {
      roomTypeId: roomId, ratePlanId: rateId, checkIn: '2026-12-10', checkOut: '2026-12-12',
      rooms: 1, adults: 2, children: 0,
    }, NOW).availableRooms, 3);
  });

  test('a night that was never opened is not invented, and the operator is told', () => {
    assert.throws(() => setStopSell(db, 'op-stay', propertyId, {
      roomTypeId: roomId, startDate: '2027-06-01', endDate: '2027-06-30', stopSell: '1',
    }), /nothing to change/);
    assert.equal((db.prepare(
      "SELECT COUNT(*) n FROM accommodation_inventory WHERE stay_date>='2027-06-01'",
    ).get() as { n: number }).n, 0);
  });
});

describe('why a room cannot be sold', () => {
  /*
    THE QUESTION AN OPERATOR ACTUALLY ASKS.

    A starting price typed into a room description is not a rate. An
    operator who typed one, saw it on the public page, and was then told the
    Book button was missing had nothing anywhere telling them which step
    they had skipped. These pin the three answers.
  */
  test('a room with a rate and open nights is on sale, and says how far ahead', () => {
    const ready = roomSaleReadiness(db, 'op-stay', propertyId, '2026-12-10')
      .find((entry) => entry.roomTypeId === roomId)!;
    assert.equal(ready.sellable, true);
    assert.equal(ready.openNights, 5);
    assert.equal(ready.openUntil, '2026-12-14');
  });

  test('a priced room with no rate plan is refused, and the price is not the reason', () => {
    const bare = addRoomType(db, 'op-stay', propertyId, {
      name: 'เทส', internalName: 'TEST', externalCode: 'T1', totalRooms: 100,
      minRateTHB: 499, maxRateTHB: 2000, maxAdults: 2, maxChildren: 0, freeChildren: 0,
      maxExtraBeds: 0, sizeSqm: 32, bathrooms: 1, bedType: 'Standard', bedCount: 4, viewName: '',
      photoUrl: 'https://example.com/t.webp', photoCategory: 'wide', photoAlt: 'Test',
    }, NOW);
    const ready = roomSaleReadiness(db, 'op-stay', propertyId, '2026-12-10')
      .find((entry) => entry.roomTypeId === bare)!;
    assert.equal(ready.sellable, false);
    assert.equal(ready.needsRatePlan, true);
    assert.equal(ready.needsOpenNights, false, 'nights are not the missing step while there is no plan to date');
    assert.equal(ready.openNights, 0);
  });

  test('a rate plan with no open nights is a different answer', () => {
    const room = addRoomType(db, 'op-stay', propertyId, {
      name: 'Garden', internalName: 'GDN', externalCode: 'G1', totalRooms: 2,
      minRateTHB: 900, maxRateTHB: 1800, maxAdults: 2, maxChildren: 0, freeChildren: 0,
      maxExtraBeds: 0, sizeSqm: 22, bathrooms: 1, bedType: 'Twin', bedCount: 2, viewName: 'Garden',
      photoUrl: 'https://example.com/g.webp', photoCategory: 'wide', photoAlt: 'Garden',
    }, NOW);
    addRatePlan(db, 'op-stay', propertyId, {
      roomTypeId: room, name: 'Room only', includedGuests: 2,
      cancellationPolicy: 'x', paymentPolicy: 'y', minAdvanceDays: 0, minNights: 1,
    }, NOW);
    const ready = roomSaleReadiness(db, 'op-stay', propertyId, '2026-12-10')
      .find((entry) => entry.roomTypeId === room)!;
    assert.equal(ready.sellable, false);
    assert.equal(ready.needsRatePlan, false);
    assert.equal(ready.needsOpenNights, true);
  });

  test('nights that are stopped do not count as open', () => {
    setStopSell(db, 'op-stay', propertyId, {
      roomTypeId: roomId, startDate: '2026-12-10', endDate: '2026-12-14', stopSell: '1',
    });
    const ready = roomSaleReadiness(db, 'op-stay', propertyId, '2026-12-10')
      .find((entry) => entry.roomTypeId === roomId)!;
    assert.equal(ready.sellable, false);
    assert.equal(ready.needsOpenNights, true);
  });

  test('nights already past do not count either', () => {
    const ready = roomSaleReadiness(db, 'op-stay', propertyId, '2026-12-20')
      .find((entry) => entry.roomTypeId === roomId)!;
    assert.equal(ready.sellable, false);
    assert.equal(ready.openNights, 0);
  });
});

describe('listing the rooms themselves', () => {
  test('a floor pattern makes the numbers a hotel actually uses', () => {
    assert.deepEqual(
      previewRoomNumbers({ floors: 2, perFloor: 3, firstFloor: 1 }),
      ['101', '102', '103', '201', '202', '203'],
    );
  });

  test('numbering can start at a floor that is not the first', () => {
    assert.deepEqual(previewRoomNumbers({ floors: 1, perFloor: 2, firstFloor: 7 }), ['701', '702']);
  });

  test('a prefix covers a wing or a building', () => {
    assert.deepEqual(previewRoomNumbers({ floors: 1, perFloor: 2, firstFloor: 1, prefix: 'A-' }),
      ['A-101', 'A-102']);
  });

  test('anything that is not a grid is typed out, and duplicates collapse', () => {
    assert.deepEqual(
      previewRoomNumbers({ numbers: 'Villa 1, Villa 2\nVilla 2  Beach House' }),
      ['Villa', '1', 'Villa', '2', 'Beach', 'House'].filter((v, i, a) => a.indexOf(v) === i),
    );
  });

  test('a list beats a pattern, so a half-filled form cannot make 1,000 rooms', () => {
    assert.deepEqual(previewRoomNumbers({ numbers: '301', floors: 9, perFloor: 99 }), ['301']);
  });

  test('a pattern with no rooms per floor is refused with a sentence', () => {
    assert.throws(() => previewRoomNumbers({ floors: 3 }), /how many rooms are on each floor/);
  });

  test('a preview that would be thousands of rooms is refused', () => {
    assert.throws(() => previewRoomNumbers({ floors: 50, perFloor: 50 }), /2,000 rooms/);
  });

  test('adding rooms sets the room count and marks it confirmed', () => {
    const made = addRoomNumbers(db, 'op-stay', propertyId,
      { roomTypeId: roomId, floors: 2, perFloor: 5, firstFloor: 1 }, NOW);
    assert.equal(made.added.length, 10);
    assert.equal(made.totalRooms, 10);
    const room = roomTypesOf(db, 'op-stay', propertyId).find((r) => r.id === roomId)!;
    assert.equal(room.totalRooms, 10, 'the count must follow the rooms that were named');
    assert.equal(room.roomCountVerified, true);
  });

  test('adding the same block twice adds nothing and says which were there', () => {
    addRoomNumbers(db, 'op-stay', propertyId, { roomTypeId: roomId, floors: 1, perFloor: 3 }, NOW);
    const again = addRoomNumbers(db, 'op-stay', propertyId,
      { roomTypeId: roomId, floors: 1, perFloor: 4 }, NOW);
    assert.deepEqual(again.added, ['104']);
    assert.deepEqual(again.skipped, ['101', '102', '103']);
    assert.equal(again.totalRooms, 4);
  });

  test('two room types cannot both claim 101', () => {
    const other = addRoomType(db, 'op-stay', propertyId, {
      name: 'Garden', internalName: 'GDN', externalCode: 'G1', totalRooms: 2,
      minRateTHB: 900, maxRateTHB: 1800, maxAdults: 2, maxChildren: 0, freeChildren: 0,
      maxExtraBeds: 0, sizeSqm: 22, bathrooms: 1, bedType: 'Twin', bedCount: 2, viewName: 'Garden',
      photoUrl: 'https://example.com/g.webp', photoCategory: 'wide', photoAlt: 'Garden',
    }, NOW);
    addRoomNumbers(db, 'op-stay', propertyId, { roomTypeId: roomId, floors: 1, perFloor: 2 }, NOW);
    const clash = addRoomNumbers(db, 'op-stay', propertyId,
      { roomTypeId: other, floors: 1, perFloor: 2 }, NOW);
    assert.deepEqual(clash.added, []);
    assert.deepEqual(clash.skipped, ['101', '102']);
  });

  test('the list reads in human order, not string order', () => {
    addRoomNumbers(db, 'op-stay', propertyId, { roomTypeId: roomId, numbers: '10 9 2 1' }, NOW);
    assert.deepEqual(roomUnits(db, 'op-stay', propertyId).map((u) => u.roomNumber),
      ['1', '2', '9', '10']);
  });

  test('a room out of service is still a room, and lowers what can be sold', () => {
    addRoomNumbers(db, 'op-stay', propertyId, { roomTypeId: roomId, floors: 1, perFloor: 4 }, NOW);
    const unit = roomUnits(db, 'op-stay', propertyId).find((u) => u.roomNumber === '103')!;
    setRoomUnitStatus(db, 'op-stay', propertyId, unit.id, 'out_of_service', 'Plumbing', NOW);
    assert.equal(usableRooms(db, roomId), 3, 'one fewer can be slept in');
    assert.equal(roomTypesOf(db, 'op-stay', propertyId).find((r) => r.id === roomId)!.totalRooms, 4,
      'the building did not lose a room');
    assert.equal(roomUnits(db, 'op-stay', propertyId).length, 4, 'the room still exists');
    setRoomUnitStatus(db, 'op-stay', propertyId, unit.id, 'active', '', NOW);
    assert.equal(usableRooms(db, roomId), 4);
  });

  test('the counts per room type are what the console shows', () => {
    addRoomNumbers(db, 'op-stay', propertyId, { roomTypeId: roomId, floors: 1, perFloor: 3 }, NOW);
    const unit = roomUnits(db, 'op-stay', propertyId)[0]!;
    setRoomUnitStatus(db, 'op-stay', propertyId, unit.id, 'out_of_service', '', NOW);
    assert.deepEqual(roomUnitCounts(db, 'op-stay', propertyId)[roomId], { listed: 3, active: 2 });
  });

  test('a number typed by mistake can be deleted', () => {
    addRoomNumbers(db, 'op-stay', propertyId, { roomTypeId: roomId, numbers: '101 102 999' }, NOW);
    const typo = roomUnits(db, 'op-stay', propertyId).find((u) => u.roomNumber === '999')!;
    removeRoomUnit(db, 'op-stay', propertyId, typo.id, NOW);
    assert.deepEqual(roomUnits(db, 'op-stay', propertyId).map((u) => u.roomNumber), ['101', '102']);
  });

  test('another operator cannot list or touch your rooms', () => {
    assert.throws(() => roomUnits(db, 'op-other', propertyId), InvalidAccommodation);
    assert.throws(
      () => addRoomNumbers(db, 'op-other', propertyId, { roomTypeId: roomId, floors: 1, perFloor: 1 }, NOW),
      InvalidAccommodation,
    );
  });
});

describe('putting a room on sale in one step', () => {
  test('a price and a number of days is enough', () => {
    const second = addRoomType(db, 'op-stay', propertyId, {
      name: 'Garden', internalName: 'GDN', externalCode: 'G1', totalRooms: 2,
      minRateTHB: 900, maxRateTHB: 1800, maxAdults: 2, maxChildren: 0, freeChildren: 0,
      maxExtraBeds: 0, sizeSqm: 22, bathrooms: 1, bedType: 'Twin', bedCount: 2, viewName: 'Garden',
      photoUrl: 'https://example.com/g.webp', photoCategory: 'wide', photoAlt: 'Garden',
    }, NOW);
    const opened = openForSale(db, 'op-stay', propertyId,
      { roomTypeId: second, priceTHB: 1200, days: 30, from: '2027-01-01' }, NOW);
    assert.equal(opened.ratePlanCreated, true);
    assert.equal(opened.from, '2027-01-01');
    assert.equal(opened.toInclusive, '2027-01-30');
    assert.equal(opened.roomsForSale, 2, 'every room goes on sale unless told otherwise');
    const ready = roomSaleReadiness(db, 'op-stay', propertyId, '2027-01-01')
      .find((entry) => entry.roomTypeId === second)!;
    assert.equal(ready.sellable, true);
    assert.equal(ready.openNights, 30);
  });

  test('a traveller can book what it opened', () => {
    const second = addRoomType(db, 'op-stay', propertyId, {
      name: 'Garden', internalName: 'GDN', externalCode: 'G1', totalRooms: 2,
      minRateTHB: 900, maxRateTHB: 1800, maxAdults: 2, maxChildren: 0, freeChildren: 0,
      maxExtraBeds: 0, sizeSqm: 22, bathrooms: 1, bedType: 'Twin', bedCount: 2, viewName: 'Garden',
      photoUrl: 'https://example.com/g.webp', photoCategory: 'wide', photoAlt: 'Garden',
    }, NOW);
    const opened = openForSale(db, 'op-stay', propertyId,
      { roomTypeId: second, priceTHB: 1200, days: 30, from: '2026-12-20' }, NOW);
    const quote = quoteStay(db, {
      roomTypeId: second, ratePlanId: opened.ratePlanId,
      checkIn: '2026-12-21', checkOut: '2026-12-23', rooms: 1, adults: 2, children: 0,
    }, NOW);
    assert.equal(quote.totalTHB, 2400);
    assert.equal(quote.availableRooms, 2);
  });

  test('a second call extends the calendar instead of growing a second plan', () => {
    const before = ratePlansOf(db, 'op-stay', propertyId).length;
    openForSale(db, 'op-stay', propertyId,
      { roomTypeId: roomId, priceTHB: 1900, days: 10, from: '2027-02-01' }, NOW);
    openForSale(db, 'op-stay', propertyId,
      { roomTypeId: roomId, priceTHB: 2100, days: 10, from: '2027-02-11' }, NOW);
    assert.equal(ratePlansOf(db, 'op-stay', propertyId).length, before,
      'the room already had a plan, so neither call made one');
    assert.equal(roomSaleReadiness(db, 'op-stay', propertyId, '2027-02-01')
      .find((entry) => entry.roomTypeId === roomId)!.openNights, 20);
  });

  test('more rooms than exist is refused, and the sentence says how many there are', () => {
    assert.throws(
      () => openForSale(db, 'op-stay', propertyId,
        { roomTypeId: roomId, priceTHB: 1200, days: 10, roomsForSale: 9 }, NOW),
      /has 3 rooms/,
    );
  });

  test('no price in the form is not a blank price - it is the room card price', () => {
    /*
      This test used to assert a refusal. It now asserts the opposite, because
      asking the operator for a price they had already typed on the room was
      the confusion worth removing. A room with no price anywhere is still
      refused - see 'one price, not two' below.
    */
    const opened = openForSale(db, 'op-stay', propertyId, { roomTypeId: roomId, days: 10 }, NOW);
    assert.equal(opened.priceTHB, 1500, 'the figure the fixture put on the room card');
  });

  test('a year is fine, a decade is not', () => {
    assert.throws(
      () => openForSale(db, 'op-stay', propertyId, { roomTypeId: roomId, priceTHB: 1200, days: 4000 }, NOW),
      /1 and 366/,
    );
  });
});

describe('one price, not two', () => {
  /*
    The operator's complaint, in a test: the room card already holds a price,
    so the open-for-sale form must not ask for it again.
  */
  const priced = (price: number | null) => addRoomType(db, 'op-stay', propertyId, {
    name: `Garden ${price ?? 'none'}`, internalName: 'GDN', externalCode: `G${price ?? 0}`,
    totalRooms: 2, minRateTHB: price, maxRateTHB: price === null ? null : price * 2,
    maxAdults: 2, maxChildren: 0, freeChildren: 0, maxExtraBeds: 0, sizeSqm: 22,
    bathrooms: 1, bedType: 'Twin', bedCount: 2, viewName: 'Garden',
    photoUrl: 'https://example.com/g.webp', photoCategory: 'wide', photoAlt: 'Garden',
  }, NOW);

  test('with no price in the request it sells at the room card price', () => {
    const roomTypeId = priced(890);
    const opened = openForSale(db, 'op-stay', propertyId,
      { roomTypeId, days: 5, from: '2027-04-01' }, NOW);
    assert.equal(opened.priceTHB, 890);
    const quote = quoteStay(db, {
      roomTypeId, ratePlanId: opened.ratePlanId,
      checkIn: '2027-04-01', checkOut: '2027-04-03', rooms: 1, adults: 2, children: 0,
    }, NOW);
    assert.equal(quote.totalTHB, 1780, 'two nights at the price the operator typed once');
  });

  test('a room with no price at all is refused by name, not by a blank field', () => {
    const roomTypeId = priced(null);
    assert.throws(
      () => openForSale(db, 'op-stay', propertyId, { roomTypeId, days: 5 }, NOW),
      /Garden none has no nightly price yet/,
    );
  });

  test('pressing again keeps the old price unless the operator asks for the new one', () => {
    const roomTypeId = priced(890);
    openForSale(db, 'op-stay', propertyId, { roomTypeId, days: 5, from: '2027-05-01' }, NOW);
    // The operator edits the price on the room card and saves it.
    updateRoomTypeBasics(db, 'op-stay', propertyId, roomTypeId, {
      name: 'Garden 890', totalRooms: 2, minRateTHB: 1290, maxRateTHB: 2580,
      maxAdults: 2, maxChildren: 0, sizeSqm: 22, bathrooms: 1,
      bedType: 'Twin', bedCount: 2, viewName: 'Garden',
    }, NOW);
    const quoted = (ratePlanId: string, checkIn: string, checkOut: string) => quoteStay(db, {
      roomTypeId, ratePlanId, checkIn, checkOut, rooms: 1, adults: 2, children: 0,
    }, NOW).totalTHB;

    const again = openForSale(db, 'op-stay', propertyId,
      { roomTypeId, days: 8, from: '2027-05-01' }, NOW);
    assert.equal(quoted(again.ratePlanId, '2027-05-01', '2027-05-02'), 890, 'a night already open is left alone');
    assert.equal(quoted(again.ratePlanId, '2027-05-07', '2027-05-08'), 1290, 'a new night takes the new price');

    openForSale(db, 'op-stay', propertyId, { roomTypeId, days: 8, from: '2027-05-01', reprice: '1' }, NOW);
    assert.equal(quoted(again.ratePlanId, '2027-05-01', '2027-05-02'), 1290, 'asked for, so it is done');
  });

  test('an explicit price still wins, so the seasonal case is not lost', () => {
    const roomTypeId = priced(890);
    const opened = openForSale(db, 'op-stay', propertyId,
      { roomTypeId, priceTHB: 2400, days: 5, from: '2027-06-01' }, NOW);
    assert.equal(opened.priceTHB, 2400);
  });
});

describe('a draft property offers nothing it cannot sell', () => {
  /*
    THE 400 THAT STARTED THIS. The app drew a Book button on a room with a
    rate and open nights, and quoteStay answered 400 NOT_BOOKABLE because the
    property was still a draft. Two readers disagreed about one rule again.
    The traveller-facing half of this is in accommodation-service.test.ts,
    where the shop-catalogue fixture lives.
  */
  test('readiness says the rooms are priced but the property is not published', () => {
    unpublishProperty(db, 'op-stay', propertyId);
    openForSale(db, 'op-stay', propertyId, { roomTypeId: roomId, days: 30, from: '2026-12-20' }, NOW);
    const ready = roomSaleReadiness(db, 'op-stay', propertyId, '2026-12-20')
      .find((entry) => entry.roomTypeId === roomId)!;
    assert.equal(ready.sellable, false, 'nothing can be sold from a draft');
    assert.equal(ready.needsPublish, true);
    assert.equal(ready.needsRatePlan, false, 'the price is not the problem');
    assert.equal(ready.needsOpenNights, false, 'the calendar is not the problem');
  });

  test('a published property with the same rooms is sellable', () => {
    openForSale(db, 'op-stay', propertyId, { roomTypeId: roomId, days: 30, from: '2026-12-20' }, NOW);
    const ready = roomSaleReadiness(db, 'op-stay', propertyId, '2026-12-20')
      .find((entry) => entry.roomTypeId === roomId)!;
    assert.equal(ready.sellable, true);
    assert.equal(ready.needsPublish, false);
  });
});
