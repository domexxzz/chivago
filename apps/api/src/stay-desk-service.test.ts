import { strict as assert } from 'node:assert';
import { beforeEach, describe, test } from 'node:test';

import { openTestDb, type DB } from './db-node.ts';
import {
  addRatePlan, addRoomType, cancelReservation, confirmRoomCount, createReservation, propertiesOf,
  setRateAndAvailability, updateFacilities, updateLocation, savePolicies,
} from './accommodation-service.ts';
import { hostStandings } from './standing-service.ts';
import { StayDeskRefused, openStay, stayCalendar, stayDesk, stayHostFor } from './stay-desk-service.ts';

let db: DB;
const NOW = new Date('2026-12-18T03:00:00.000Z');
const TODAY = '2026-12-18';

/** An app account, made the way registration makes one: no host anywhere. */
function account(id: string, type: 'operator' | 'traveller', businessName = 'บ้านสวนสีชัง') {
  db.prepare('INSERT INTO users (id, display_name, created_at) VALUES (?,?,?)')
    .run(id, businessName, NOW.toISOString());
  db.prepare(`INSERT INTO user_accounts
    (id, email, phone, password_hash, account_type, business_name, business_type, created_at, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?)`).run(
    id, null, `08${id.slice(-8).padStart(8, '0')}`, 'hash', type,
    type === 'operator' ? businessName : null,
    type === 'operator' ? 'accommodation' : null,
    NOW.toISOString(), NOW.toISOString(),
  );
  return id;
}

const hostCount = (): number => (db.prepare('SELECT COUNT(*) n FROM hosts').get() as { n: number }).n;

beforeEach(() => { db = openTestDb(); });

describe('an operator who signed up in the app owns a property', () => {
  test('THE HOST IS MADE ON FIRST ASK, NOT AT REGISTRATION', () => {
    const user = account('u-hotel', 'operator');
    assert.equal(hostCount(), 0, 'registering alone makes no host');

    const hostId = stayHostFor(db, user, NOW);
    assert.ok(hostId);
    const host = db.prepare('SELECT name, type FROM hosts WHERE id=?').get(hostId) as
      { name: string; type: string };
    assert.equal(host.name, 'บ้านสวนสีชัง', 'the desk is headed by the name they typed');
  });

  test('asking twice returns the same host, not a second one', () => {
    const user = account('u-twice', 'operator');
    assert.equal(stayHostFor(db, user, NOW), stayHostFor(db, user, NOW));
    assert.equal(hostCount(), 1);
  });

  /*
    The whole reason for a separate host row rather than loosening the foreign
    key is that staff access stays a decision somebody makes. If this ever
    starts handing out console credentials, self-registration has quietly
    become a way into the staff console.
  */
  test('THE HOST IT MAKES CANNOT SIGN IN TO THE STAFF CONSOLE', () => {
    const hostId = stayHostFor(db, account('u-nostaff', 'operator'), NOW);
    const host = db.prepare('SELECT console_username, api_key_hash, role FROM hosts WHERE id=?')
      .get(hostId) as { console_username: string | null; api_key_hash: string | null; role: string };
    assert.equal(host.console_username, null, 'no console username was issued');
    assert.equal(host.api_key_hash, null, 'no API key was issued');
    assert.equal(host.role, 'host', 'and it is not a reviewer or a moderator');
  });

  /*
    Signing up in the app is open to anybody, and the board of who verifies
    work (GET /standing) lists every host that is not an operator. A host made
    here with its business type ('accommodation') would put a name anybody
    typed on that board, and "เทศบาล…" would read as the municipality.
  */
  test('THE HOST IT MAKES IS AN OPERATOR, SO IT IS NOT ON THE BOARD OF WHO VERIFIES WORK', () => {
    const hostId = stayHostFor(db, account('u-board', 'operator', 'เทศบาลตำบลเกาะสีชัง'), NOW);
    const host = db.prepare('SELECT type FROM hosts WHERE id=?').get(hostId) as { type: string };
    assert.equal(host.type, 'operator');
    assert.equal(hostStandings(db).some((standing) => standing.hostId === hostId), false);
  });

  test('a traveller is refused, and gets no host', () => {
    const user = account('u-traveller', 'traveller');
    assert.throws(() => stayHostFor(db, user, NOW), (err: unknown) => {
      assert.ok(err instanceof StayDeskRefused);
      assert.equal(err.status, 403);
      return true;
    });
    assert.equal(hostCount(), 0);
  });

  test('somebody with no account at all is refused', () => {
    assert.throws(() => stayHostFor(db, 'nobody', NOW), StayDeskRefused);
  });
});

describe('the desk on the first day', () => {
  test('AN OPERATOR WITH NO PROPERTY SEES AN EMPTY DESK, NOT AN ERROR', () => {
    const view = stayDesk(db, account('u-new', 'operator'), NOW);
    assert.equal(view.property, null);
    assert.deepEqual(view.rooms, []);
    assert.equal(view.counts.roomsTotal, 0);
    assert.equal(view.today, TODAY);
  });

  /*
    They typed their business name at sign-up. Asking again on the next screen
    is asking the same question twice, so the name they gave comes back as the
    starting point and the opener only has to ask what kind of place it is.
  */
  test('THE NAME FROM SIGN-UP COMES BACK, SO NOBODY TYPES IT TWICE', () => {
    const user = account('u-known', 'operator', 'บ้านสวนสีชัง');
    assert.equal(stayDesk(db, user, NOW).suggestedName, 'บ้านสวนสีชัง');

    // And sending only the type is enough: the name is already known.
    const property = openStay(db, user, { propertyType: 'resort' }, NOW);
    assert.equal(property.nameTh, 'บ้านสวนสีชัง');
  });

  test('a name they type wins over the one from sign-up', () => {
    const user = account('u-renamed', 'operator', 'บริษัท สีชังพร็อพเพอร์ตี้');
    const property = openStay(db, user, { name: 'บ้านสวนสีชัง', propertyType: 'villa' }, NOW);
    assert.equal(property.nameTh, 'บ้านสวนสีชัง', 'the company is not the property');
  });

  test('with no name anywhere it still asks, which is the only case left', () => {
    const user = account('u-nameless', 'operator', '');
    assert.equal(stayDesk(db, user, NOW).suggestedName, '');
    assert.throws(() => openStay(db, user, { propertyType: 'resort' }, NOW), (err: unknown) => {
      assert.ok(err instanceof StayDeskRefused);
      assert.equal(err.code, 'STAY_NAME_REQUIRED');
      return true;
    });
  });

  test('opening a property needs a name, and one name is enough', () => {
    const user = account('u-open', 'operator', '');
    assert.throws(() => openStay(db, user, { propertyType: 'resort' }, NOW), StayDeskRefused);

    const property = openStay(db, user, { name: 'บ้านสวนสีชัง', propertyType: 'resort' }, NOW);
    assert.equal(property.nameTh, 'บ้านสวนสีชัง');
    assert.equal(property.nameEn, 'บ้านสวนสีชัง', 'the English name is filled in, not left to block publishing');
    assert.equal(property.status, 'draft');
  });

  test('a made-up property type is refused', () => {
    const user = account('u-type', 'operator');
    assert.throws(() => openStay(db, user, { name: 'ที่พัก', propertyType: 'spaceship' }, NOW));
  });

  test('a second property from the same phone is refused', () => {
    const user = account('u-second', 'operator');
    openStay(db, user, { name: 'หนึ่ง', propertyType: 'hotel' }, NOW);
    assert.throws(() => openStay(db, user, { name: 'สอง', propertyType: 'hotel' }, NOW), (err: unknown) => {
      assert.ok(err instanceof StayDeskRefused);
      assert.equal(err.status, 409);
      return true;
    });
  });
});

describe('the desk once there is a property', () => {
  let user: string;
  let hostId: string;
  let propertyId: string;

  beforeEach(() => {
    user = account('u-desk', 'operator');
    propertyId = openStay(db, user, { name: 'สีชังซีวิว', propertyType: 'resort' }, NOW).id;
    hostId = stayHostFor(db, user, NOW);
  });

  const prepareRoom = (name: string, rooms: number) => {
    const roomTypeId = addRoomType(db, hostId, propertyId, {
      name, internalName: name, externalCode: 'R01', totalRooms: rooms,
      minRateTHB: 1200, maxRateTHB: 3000, maxAdults: 2, maxChildren: 1, freeChildren: 1,
      maxExtraBeds: 1, sizeSqm: 28, bathrooms: 1, bedType: 'Double', bedCount: 1,
      amenity_wifi: '1',
    }, NOW);
    confirmRoomCount(db, hostId, propertyId, roomTypeId, rooms, NOW);
    return roomTypeId;
  };

  test('A ROOM WITH NO PRICE SAYS SO, AND SAYS WHICH STEP TO GO TO', () => {
    prepareRoom('ห้องวิวทะเล', 4);
    const view = stayDesk(db, user, NOW);

    assert.equal(view.rooms.length, 1);
    assert.equal(view.rooms[0]!.sellable, false);
    assert.equal(view.rooms[0]!.needsRatePlan, true, 'the room has no rate plan yet');
    assert.equal(view.counts.roomsOnSale, 0);
    assert.equal(view.counts.roomsTotal, 1);
    assert.ok(view.blockers.length > 0, 'and the property itself cannot be published');
    for (const blocker of view.blockers) {
      assert.equal(typeof view.blockerStep[blocker], 'number', `${blocker} points at a setup step`);
    }
  });

  test('the desk is told both booking switches, so it never says "bookable" on one', () => {
    const before = process.env.CHIVAGO_STAY_BOOKING;
    process.env.CHIVAGO_STAY_BOOKING = '0';
    try {
      const draft = stayDesk(db, user, NOW);
      assert.deepEqual([draft.takesBookings, draft.bookingOpen], [false, false]);

      db.prepare("UPDATE accommodation_properties SET status = 'published' WHERE id = ?").run(draft.property!.id);
      process.env.CHIVAGO_STAY_BOOKING = '1';
      const live = stayDesk(db, user, NOW);
      assert.deepEqual([live.takesBookings, live.bookingOpen], [true, true]);
    } finally {
      if (before === undefined) delete process.env.CHIVAGO_STAY_BOOKING;
      else process.env.CHIVAGO_STAY_BOOKING = before;
    }
  });

  test('the blockers are codes, so the app can say them in the reader\'s language', () => {
    const view = stayDesk(db, user, NOW);
    for (const blocker of view.blockers) {
      assert.match(blocker, /^[a-z_]+$/, `"${blocker}" is a code, not a sentence`);
    }
  });

  test('A ROOM THAT IS READY AND PUBLISHED READS AS ON SALE', () => {
    const roomTypeId = prepareRoom('ห้องวิวทะเล', 4);
    const planId = addRatePlan(db, hostId, propertyId, {
      roomTypeId, name: 'ราคารวมอาหารเช้า', breakfastIncluded: '1', includedGuests: 2,
      cancellationPolicy: 'ยกเลิกฟรีก่อนเข้าพัก 3 วัน', paymentPolicy: 'ชำระที่ที่พัก',
      minAdvanceDays: 0, maxAdvanceDays: 365, minNights: 1, maxNights: 14,
    }, NOW);
    setRateAndAvailability(db, hostId, propertyId, {
      roomTypeId, ratePlanId: planId, startDate: TODAY, endDate: '2027-03-17',
      roomsForSale: 4, priceTHB: 1800, minStay: 1, maxStay: 14,
    });
    updateLocation(db, hostId, propertyId, {
      country: 'Thailand', province: 'Chonburi', district: 'Ko Sichang', subdistrict: 'Tha Thewawong',
      addressLine: '1 Seaside Road', postalCode: '20120', lat: 13.159, lng: 100.805,
      phone: '0812345678', email: 'stay@example.com',
    }, NOW);

    let view = stayDesk(db, user, NOW);
    assert.equal(view.rooms[0]!.needsRatePlan, false);
    assert.equal(view.rooms[0]!.needsOpenNights, false);
    assert.equal(view.rooms[0]!.needsPublish, true, 'still held back by the unpublished property');
    assert.ok(view.rooms[0]!.openNights > 0, 'and the nights it has opened are still counted');

    /*
      Published directly rather than through publishProperty, which also wants
      a description and photographs. Those gates are accommodation-service's
      own, and its tests hold them; what is under test here is that the desk
      reads a published property's rooms as sellable.
    */
    db.prepare("UPDATE accommodation_properties SET status='published' WHERE id=?").run(propertyId);
    view = stayDesk(db, user, NOW);
    assert.equal(view.property?.status, 'published');
    assert.equal(view.rooms[0]!.sellable, true);
    assert.equal(view.counts.roomsOnSale, 1);
  });

  test('guests in house are counted against confirmed rooms only', () => {
    const roomTypeId = prepareRoom('ห้องวิวทะเล', 4);
    createReservation(db, hostId, propertyId, {
      roomTypeId, guestName: 'สมชาย ใจดี', guestPhone: '0812345678',
      checkInDate: '2026-12-17', checkOutDate: '2026-12-20', adults: '2', children: '0', rooms: '1',
    }, NOW);

    const view = stayDesk(db, user, NOW);
    assert.equal(view.counts.confirmed, 1);
    assert.equal(view.counts.inHouse, 1, 'they checked in yesterday and leave on the 20th');
    assert.equal(view.counts.occupancy, 25, 'one room of four confirmed');
    assert.equal(view.stays[0]?.guestName, 'สมชาย ใจดี');
  });

  /*
    A percentage of a guess is worse than no percentage: the console shipped
    "25%" beside a caption reading "0 verified rooms" and nobody could tell
    which number to believe.
  */
  test('OCCUPANCY IS BLANK WHEN NO ROOM COUNT IS CONFIRMED', () => {
    addRoomType(db, hostId, propertyId, {
      name: 'ห้องที่ยังไม่ยืนยันจำนวน', internalName: 'UNV', externalCode: 'U01',
      totalRooms: 20, roomCountPending: '1', minRateTHB: 1000, maxRateTHB: 2000,
      maxAdults: 2, maxChildren: 0, freeChildren: 0, maxExtraBeds: 1, sizeSqm: 24,
      bathrooms: 1, bedType: 'Twin', bedCount: 2, amenity_wifi: '1',
    }, NOW);
    const view = stayDesk(db, user, NOW);
    assert.equal(view.counts.occupancy, null);
    assert.equal(view.rooms[0]!.roomCountVerified, false);
  });

  test('a cancelled stay is off the desk', () => {
    const roomTypeId = prepareRoom('ห้องวิวทะเล', 2);
    const stay = createReservation(db, hostId, propertyId, {
      roomTypeId, guestName: 'ยกเลิกแล้ว', guestPhone: '0899999999',
      checkInDate: '2026-12-19', checkOutDate: '2026-12-21', adults: '1', children: '0', rooms: '1',
    }, NOW);
    cancelReservation(db, hostId, stay.id, NOW, 'แขกยกเลิกเอง');
    const view = stayDesk(db, user, NOW);
    assert.equal(view.counts.confirmed, 0);
    assert.deepEqual(view.stays, []);
  });

  test('the calendar covers the next fortnight', () => {
    prepareRoom('ห้องวิวทะเล', 4);
    const calendar = stayCalendar(db, user, NOW);
    assert.equal(calendar.from, TODAY);
    assert.equal(calendar.dates.length, 14);
    assert.equal(calendar.total.days[0]!.date, TODAY);
    assert.equal(calendar.rooms.length, 1);
  });

  test('the calendar refuses when there is no property to show', () => {
    assert.throws(() => stayCalendar(db, account('u-nocal', 'operator'), NOW), (err: unknown) => {
      assert.ok(err instanceof StayDeskRefused);
      assert.equal(err.status, 404);
      return true;
    });
  });
});

describe('one phone, one property', () => {
  /*
    No path here takes a property id, which is what keeps this honest: there is
    no parameter to tamper with. This test holds that line by checking the
    neighbour's property never appears, however it was made.
  */
  test('ANOTHER OPERATOR\'S PROPERTY IS NOT ON THIS DESK', () => {
    const mine = account('u-mine', 'operator', 'ของฉัน');
    const theirs = account('u-theirs', 'operator', 'ของเขา');
    openStay(db, mine, { name: 'ของฉัน', propertyType: 'hotel' }, NOW);
    openStay(db, theirs, { name: 'ของเขา', propertyType: 'hotel' }, NOW);

    assert.equal(stayDesk(db, mine, NOW).property?.nameTh, 'ของฉัน');
    assert.equal(stayDesk(db, theirs, NOW).property?.nameTh, 'ของเขา');
    assert.equal(propertiesOf(db, stayHostFor(db, mine, NOW)).length, 1);
  });

  test('a traveller never reaches the desk', () => {
    assert.throws(() => stayDesk(db, account('u-guest', 'traveller'), NOW), StayDeskRefused);
  });
});

describe('policies and the rest of setup still reach the same property', () => {
  test('what the app opens, the existing service functions can finish', () => {
    const user = account('u-finish', 'operator');
    const property = openStay(db, user, { name: 'สีชังซีวิว', propertyType: 'resort' }, NOW);
    const hostId = stayHostFor(db, user, NOW);

    updateFacilities(db, hostId, property.id, {
      checkInFrom: '14:00', checkInUntil: '23:00', checkOutUntil: '12:00',
      staffLanguages: 'ไทย, English', amenity_wifi: '1',
    }, NOW);
    savePolicies(db, hostId, property.id, {
      cancellation: 'ยกเลิกฟรีก่อนเข้าพัก 3 วัน', payment: 'ชำระที่ที่พัก',
      children: 'เด็กต่ำกว่า 6 ขวบพักฟรี', extraBed: 'เตียงเสริมคืนละ 500 บาท',
      pets: 'ไม่รับสัตว์เลี้ยง', smoking: 'ห้ามสูบบุหรี่ในห้อง', deposit: 'มัดจำ 1,000 บาท',
    }, NOW);

    const view = stayDesk(db, user, NOW);
    assert.equal(view.property?.id, property.id);
    assert.ok(!view.blockers.includes('policies'), 'the policies it just saved are not still demanded');
  });
});
