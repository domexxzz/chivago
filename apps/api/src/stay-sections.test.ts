import { strict as assert } from 'node:assert';
import { beforeEach, describe, test } from 'node:test';

import { openTestDb, type DB } from './db-node.ts';
import {
  addRatePlan, addRoomType, cancelReservation, confirmRoomCount, createReservation, publishProperty,
  savePolicies, setRateAndAvailability, updateFacilities, updateLocation, updatePropertyInfo,
} from './accommodation-service.ts';
import { addListing, sendInquiry } from './inquiry-service.ts';
import { propertyTakesBookings } from './accommodation-booking-policy.ts';
import { StayDeskRefused, openStay, stayHostFor } from './stay-desk-service.ts';
import {
  answerStayMessage, saveStayPolicies, setStayTakesBookings, stayBookings, stayMessages, stayRates,
  stayRooms, staySettings,
} from './stay-sections.ts';

let db: DB;
const NOW = new Date('2026-12-18T03:00:00.000Z');
const TODAY = '2026-12-18';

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

beforeEach(() => { db = openTestDb(); });

/** An operator with a property, and the ids the section readers work against. */
function openedStay(id = 'u-sections') {
  const user = account(id, 'operator');
  const property = openStay(db, user, { name: 'บ้านสวนสีชัง', propertyType: 'resort' }, NOW);
  return { user, hostId: stayHostFor(db, user, NOW), propertyId: property.id };
}

function aRoom(hostId: string, propertyId: string, name = 'ห้องวิวทะเล', rooms = 4) {
  const roomTypeId = addRoomType(db, hostId, propertyId, {
    name, internalName: name, externalCode: 'R01', totalRooms: rooms,
    minRateTHB: 1200, maxRateTHB: 3000, maxAdults: 2, maxChildren: 1, freeChildren: 1,
    maxExtraBeds: 1, sizeSqm: 28, bathrooms: 1, bedType: 'Double', bedCount: 1,
    amenity_wifi: '1',
  }, NOW);
  confirmRoomCount(db, hostId, propertyId, roomTypeId, rooms, NOW);
  return roomTypeId;
}

function priced(hostId: string, propertyId: string, roomTypeId: string) {
  const ratePlanId = addRatePlan(db, hostId, propertyId, {
    roomTypeId, name: 'รวมอาหารเช้า', breakfastIncluded: '1', includedGuests: 2,
    cancellationPolicy: 'ยกเลิกฟรี 7 วัน', paymentPolicy: 'ชำระที่ที่พัก',
    minAdvanceDays: 0, maxAdvanceDays: 365, minNights: 1, maxNights: 14,
  }, NOW);
  setRateAndAvailability(db, hostId, propertyId, {
    roomTypeId, ratePlanId, startDate: TODAY, endDate: '2027-01-10', priceTHB: 1800, roomsForSale: 4, minStay: 1,
  });
  return ratePlanId;
}

/**
 * Everything `publishProblems` asks for, so the property can actually go out.
 *
 * `openStay` deliberately opens a thin draft - a name and a type - because an
 * operator on a phone should not have to finish a hotel before seeing their
 * desk. Publishing wants the rest, and this fills it.
 */
function readyToPublish(hostId: string, propertyId: string) {
  updateLocation(db, hostId, propertyId, {
    country: 'Thailand', province: 'ชลบุรี', district: 'เกาะสีชัง', subdistrict: 'ท่าเทววงษ์',
    addressLine: '1 ถนนริมทะเล', postalCode: '20120', lat: 13.159, lng: 100.805,
    phone: '0812345678', email: 'stay@example.com',
  }, NOW);
  updatePropertyInfo(db, hostId, propertyId, {
    nameTh: 'บ้านสวนสีชัง', nameEn: 'Baan Suan Sichang', propertyType: 'resort',
    descriptionTh: 'ที่พักริมทะเลบนเกาะสีชัง', descriptionEn: 'A seaside stay on Ko Sichang.',
  }, NOW);
  updateFacilities(db, hostId, propertyId, {
    checkInFrom: '14:00', checkInUntil: '23:00', checkOutUntil: '12:00', staffLanguages: 'ไทย',
    photoUrl: 'https://example.com/p.webp', photoCategory: 'exterior', photoAlt: 'ด้านนอก',
  }, NOW);
  const rooms = 4;
  const roomTypeId = addRoomType(db, hostId, propertyId, {
    name: 'ห้องวิวทะเล', internalName: 'SEA', externalCode: 'R01', totalRooms: rooms,
    minRateTHB: 1200, maxRateTHB: 3000, maxAdults: 2, maxChildren: 1, freeChildren: 1,
    maxExtraBeds: 1, sizeSqm: 28, bathrooms: 1, bedType: 'Double', bedCount: 1, amenity_wifi: '1',
    photoUrl: 'https://example.com/r.webp', photoCategory: 'wide', photoAlt: 'ห้องพัก',
  }, NOW);
  confirmRoomCount(db, hostId, propertyId, roomTypeId, rooms, NOW);
  priced(hostId, propertyId, roomTypeId);
  savePolicies(db, hostId, propertyId, {
    cancellation: 'ยกเลิกฟรี 7 วัน', payment: 'ชำระที่ที่พัก', children: 'เด็กต่ำกว่า 6 ปีพักฟรี',
    extraBed: 'เตียงเสริม 500 บาท', pets: 'ไม่รับสัตว์เลี้ยง', smoking: 'ห้ามสูบบุหรี่',
    deposit: 'มัดจำ 1,000 บาท',
  }, NOW);
  return roomTypeId;
}

/* ---------------------------------------------------------------- bookings */

describe('the reservations section', () => {
  test('a desk with no property is told to open one, not handed an empty page', () => {
    const user = account('u-nostay', 'operator');
    assert.throws(() => stayBookings(db, user, NOW), (err: unknown) => {
      assert.ok(err instanceof StayDeskRefused);
      assert.equal(err.code, 'NO_STAY_YET');
      assert.equal(err.status, 404);
      return true;
    });
  });

  test("a traveller cannot read an operator's reservations", () => {
    const user = account('u-tourist', 'traveller');
    assert.throws(() => stayBookings(db, user, NOW), (err: unknown) => {
      assert.ok(err instanceof StayDeskRefused);
      assert.equal(err.status, 403);
      return true;
    });
  });

  test('it counts today separately from the whole book', () => {
    const { user, hostId, propertyId } = openedStay();
    const roomTypeId = aRoom(hostId, propertyId);
    const ratePlanId = priced(hostId, propertyId, roomTypeId);
    // Arriving today and staying two nights: in house, and an arrival.
    createReservation(db, hostId, propertyId, {
      roomTypeId, ratePlanId, guestName: 'สมชาย', guestPhone: '0812345678',
      checkInDate: TODAY, checkOutDate: '2026-12-20', rooms: 1, adults: 2, children: 0, priceTHB: 3600,
    }, NOW);
    // Leaving today: counted as a departure, and no longer in house.
    createReservation(db, hostId, propertyId, {
      roomTypeId, ratePlanId, guestName: 'สมหญิง', guestPhone: '0812345679',
      checkInDate: '2026-12-16', checkOutDate: TODAY, rooms: 1, adults: 1, children: 0, priceTHB: 3600,
    }, NOW);

    const view = stayBookings(db, user, NOW);
    assert.equal(view.counts.confirmed, 2);
    assert.equal(view.counts.arrivingToday, 1);
    assert.equal(view.counts.leavingToday, 1);
    assert.equal(view.counts.inHouse, 1, 'the one leaving today is no longer in house');
    assert.equal(view.today, TODAY);
  });

  /*
    The overview hides cancelled stays, which is right for a summary. The list
    that is meant to be complete must not, or the desk cannot answer "what
    happened to that booking?".
  */
  test('A CANCELLED STAY IS STILL ON THE LIST, COUNTED APART', () => {
    const { user, hostId, propertyId } = openedStay();
    const roomTypeId = aRoom(hostId, propertyId);
    const ratePlanId = priced(hostId, propertyId, roomTypeId);
    const stay = createReservation(db, hostId, propertyId, {
      roomTypeId, ratePlanId, guestName: 'สมปอง', guestPhone: '0812345670',
      checkInDate: '2026-12-22', checkOutDate: '2026-12-24', rooms: 1, adults: 2, children: 0, priceTHB: 3600,
    }, NOW);
    cancelReservation(db, hostId, stay.id, NOW, 'แขกยกเลิกเอง');

    const view = stayBookings(db, user, NOW);
    assert.equal(view.stays.length, 1, 'the row is still there');
    assert.equal(view.counts.confirmed, 0, 'but it is not counted as confirmed');
    assert.equal(view.counts.cancelled, 1);
  });
});

/* ------------------------------------------------------------------- rooms */

describe('the rooms section', () => {
  test('a room says what is stopping it, and how many numbered rooms are in service', () => {
    const { user, hostId, propertyId } = openedStay();
    aRoom(hostId, propertyId);

    const view = stayRooms(db, user, NOW);
    assert.equal(view.rooms.length, 1);
    const line = view.rooms[0]!;
    assert.equal(line.room.name, 'ห้องวิวทะเล');
    assert.equal(line.sellable, false);
    assert.equal(line.needsRatePlan, true);
    assert.equal(typeof line.unitsListed, 'number');
    assert.equal(typeof line.unitsActive, 'number');
  });

  test('once priced and open, the room stops asking for a rate plan', () => {
    const { user, hostId, propertyId } = openedStay();
    priced(hostId, propertyId, aRoom(hostId, propertyId));

    const line = stayRooms(db, user, NOW).rooms[0]!;
    assert.equal(line.needsRatePlan, false);
    assert.equal(line.needsOpenNights, false);
    assert.ok(line.openNights > 0, 'and it says how many nights are open');
  });
});

/* ------------------------------------------------------------------- rates */

describe('the rates and availability section', () => {
  test('it names each plan\'s room, so a plan is never an orphan id on screen', () => {
    const { user, hostId, propertyId } = openedStay();
    const roomTypeId = aRoom(hostId, propertyId);
    const ratePlanId = priced(hostId, propertyId, roomTypeId);

    const view = stayRates(db, user, NOW);
    assert.equal(view.plans.length, 1);
    assert.equal(view.roomNames[roomTypeId], 'ห้องวิวทะเล');
    assert.equal(view.plans[0]!.roomTypeId, roomTypeId);
  });

  test('the calendar covers fourteen nights from today', () => {
    const { user, hostId, propertyId } = openedStay();
    priced(hostId, propertyId, aRoom(hostId, propertyId));

    const view = stayRates(db, user, NOW);
    assert.equal(view.calendar.total.days.length, 14);
    assert.equal(view.calendar.total.days[0]!.date, TODAY);
  });
});

/* ---------------------------------------------------------------- messages */

/** A listing of this operator's, and a traveller's question about it. */
function aQuestion(hostId: string, travellerId: string) {
  const listing = addListing(db, {
    operatorId: hostId, kind: 'stay', titleEn: 'Baan Suan Sichang', titleTh: 'บ้านสวนสีชัง',
    whereLabel: 'เกาะสีชัง',
  }, NOW);
  return sendInquiry(db, {
    listingId: listing.id, userId: travellerId, forDate: '2026-12-28',
    partySize: 2, message: 'พาหมาไปได้ไหมคะ',
  }, NOW);
}

describe('the guest messages section', () => {
  /*
    Messages hang off listings, not off the property. An operator who has not
    finished their property can still have been asked something, and refusing
    the whole page would hide a question that is ticking towards its deadline.
  */
  test('IT WORKS BEFORE THE PROPERTY IS OPEN, BECAUSE A QUESTION DOES NOT WAIT', () => {
    const user = account('u-asked', 'operator');
    const hostId = stayHostFor(db, user, NOW);
    aQuestion(hostId, account('u-asker', 'traveller'));

    const view = stayMessages(db, user, NOW);
    assert.equal(view.waiting.length, 1, 'no property, and still a question to answer');
  });

  test('answering moves it out of waiting and keeps the answer', () => {
    const user = account('u-reply', 'operator');
    const hostId = stayHostFor(db, user, NOW);
    const asked = aQuestion(hostId, account('u-asker2', 'traveller'));

    const answered = answerStayMessage(db, user, {
      inquiryId: asked.id, answer: 'พาได้ครับ มีค่าทำความสะอาด 300 บาท', quoteTHB: 1800,
    }, NOW);
    assert.equal(answered.quoteTHB, 1800);

    const view = stayMessages(db, user, NOW);
    assert.equal(view.waiting.length, 0);
    assert.equal(view.open.length, 1, 'answered is not closed: recording the stay is still theirs to do');
  });

  /*
    A blank quote and a quote of zero are different answers. Coercing the blank
    to a number would tell the traveller the stay is free.
  */
  test('AN EMPTY QUOTE STAYS EMPTY, IT DOES NOT BECOME ZERO BAHT', () => {
    const user = account('u-noquote', 'operator');
    const hostId = stayHostFor(db, user, NOW);
    const asked = aQuestion(hostId, account('u-asker3', 'traveller'));

    const answered = answerStayMessage(db, user, { inquiryId: asked.id, answer: 'พาได้ครับ' }, NOW);
    assert.equal(answered.quoteTHB, null);
  });

  test('an empty answer is refused, with a reason the operator can read', () => {
    const user = account('u-blank', 'operator');
    const hostId = stayHostFor(db, user, NOW);
    const asked = aQuestion(hostId, account('u-asker4', 'traveller'));

    assert.throws(() => answerStayMessage(db, user, { inquiryId: asked.id, answer: '   ' }, NOW),
      (err: unknown) => {
        assert.ok(err instanceof StayDeskRefused);
        assert.equal(err.code, 'ANSWER_REQUIRED');
        return true;
      });
  });

  test("ANOTHER OPERATOR'S MESSAGE IS NOT ON THIS DESK, AND CANNOT BE ANSWERED FROM IT", () => {
    const mine = account('u-mine', 'operator');
    stayHostFor(db, mine, NOW);
    const theirs = account('u-theirs', 'operator');
    const asked = aQuestion(stayHostFor(db, theirs, NOW), account('u-asker5', 'traveller'));

    assert.equal(stayMessages(db, mine, NOW).waiting.length, 0, 'not on my list');
    assert.throws(() => answerStayMessage(db, mine, { inquiryId: asked.id, answer: 'ได้ครับ' }, NOW));
  });
});

/* ---------------------------------------------------------------- settings */

describe('the property settings section', () => {
  test('it shows what is still blocking publication, as codes', () => {
    const { user } = openedStay();
    const view = staySettings(db, user, NOW);

    assert.equal(view.published, false);
    assert.ok(view.blockers.length > 0);
    for (const blocker of view.blockers) assert.match(blocker, /^[a-z_]+$/);
    assert.equal(view.info.name, 'บ้านสวนสีชัง');
  });

  test('saving the policies keeps them, and the page comes back with them', () => {
    const { user } = openedStay();
    const view = saveStayPolicies(db, user, {
      cancellation: 'ยกเลิกฟรี 7 วัน', payment: 'ชำระที่ที่พัก', children: 'เด็กต่ำกว่า 6 ขวบพักฟรี',
      extraBed: 'เตียงเสริม 500 บาท', pets: 'พาสัตว์เลี้ยงได้', smoking: 'ห้ามสูบในห้อง',
      deposit: 'มัดจำ 1000 บาท',
    }, NOW);

    assert.equal(view.policies?.pets, 'พาสัตว์เลี้ยงได้');
    assert.equal(staySettings(db, user, NOW).policies?.cancellation, 'ยกเลิกฟรี 7 วัน');
  });

  /*
    savePolicies refuses a partial set. Letting a half-filled phone form through
    would leave a policy blank on a published listing, which a traveller reads
    as "they have no rule about this".
  */
  test('A HALF-FILLED POLICY FORM IS REFUSED, NOT SAVED WITH GAPS', () => {
    const { user } = openedStay();
    assert.throws(() => saveStayPolicies(db, user, { cancellation: 'ยกเลิกฟรี 7 วัน' }, NOW));
    assert.equal(staySettings(db, user, NOW).policies, null, 'and nothing was written');
  });
});

describe('the property says for itself whether it takes bookings', () => {
  /*
    The rules themselves are covered in accommodation-opening.test.ts, and
    the web console has had its own door to them for a while. These cover the
    door an operator on a phone can reach, which is where the extranet now
    lives - and in particular that it refuses exactly what the console's
    refuses, rather than being a quieter way in.
  */
  const PROMISES = { checksDaily: '1', paidAtDesk: '1', roomsAreReal: '1' };

  test('an unpublished property still cannot be opened', () => {
    const { user } = openedStay();
    assert.throws(
      () => setStayTakesBookings(db, user, { open: true, ...PROMISES }, NOW),
      /Publish the property before taking bookings/,
    );
  });

  test('publishing opens it, with nothing else to press', () => {
    const { hostId, propertyId } = openedStay();
    assert.equal(propertyTakesBookings(db, propertyId), false, 'a draft sells nothing');
    readyToPublish(hostId, propertyId);
    publishProperty(db, hostId, propertyId, NOW);
    assert.equal(propertyTakesBookings(db, propertyId), true);
  });

  test('re-opening after a stop needs no promises either', () => {
    const { user, hostId, propertyId } = openedStay();
    readyToPublish(hostId, propertyId);
    publishProperty(db, hostId, propertyId, NOW);
    setStayTakesBookings(db, user, { open: false }, NOW);
    assert.equal(propertyTakesBookings(db, propertyId), false);
    setStayTakesBookings(db, user, { open: true }, NOW);
    assert.equal(propertyTakesBookings(db, propertyId), true);
  });

  test('and closing it again stops new bookings', () => {
    const { user, hostId, propertyId } = openedStay();
    readyToPublish(hostId, propertyId);
    publishProperty(db, hostId, propertyId, NOW);
    setStayTakesBookings(db, user, { open: true, ...PROMISES }, NOW);
    setStayTakesBookings(db, user, { open: false }, NOW);
    assert.equal(propertyTakesBookings(db, propertyId), false);
  });

  test('the settings say whether ChivarGo has opened in-app booking at all', () => {
    const { user, hostId, propertyId } = openedStay();
    readyToPublish(hostId, propertyId);
    publishProperty(db, hostId, propertyId, NOW);

    for (const [flag, open] of [['0', false], ['1', true]] as const) {
      const before = process.env.CHIVAGO_STAY_BOOKING;
      process.env.CHIVAGO_STAY_BOOKING = flag;
      try {
        const view = staySettings(db, user, NOW);
        assert.equal(view.takesBookings, true, 'their own switch does not move');
        assert.equal(view.bookingOpen, open);
      } finally {
        if (before === undefined) delete process.env.CHIVAGO_STAY_BOOKING;
        else process.env.CHIVAGO_STAY_BOOKING = before;
      }
    }
  });

  test('somebody with no property of their own is told to open one first', () => {
    const user = account('u-no-stay', 'operator');
    assert.throws(() => setStayTakesBookings(db, user, { open: true, ...PROMISES }, NOW), StayDeskRefused);
  });
});
