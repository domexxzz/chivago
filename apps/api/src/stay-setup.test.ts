/**
 * SETTING UP A PROPERTY FROM THE PHONE, and not being able to set up
 * somebody else's.
 *
 * The rules under these functions are the web console's and are tested
 * where they live. What is NOT tested there is the thing this module adds:
 * that the property is taken from who is asking rather than from what they
 * sent. So the ownership tests below are the point of the file, and the
 * happy paths are here mainly so a broken ownership test cannot pass by
 * accident on a function that never worked at all.
 */
import { strict as assert } from 'node:assert';
import { beforeEach, describe, test } from 'node:test';

import { openTestDb, type DB } from './db-node.ts';
import { openStay, stayHostFor, StayDeskRefused } from './stay-desk-service.ts';
import { addRoomType, InvalidAccommodation, savePolicies } from './accommodation-service.ts';
import { stayRates, stayRooms } from './stay-sections.ts';
import {
  stayAddRatePlan, stayAddRoomType, stayEditRoomType,
  stayRemoveRoomType, staySetRates,
} from './stay-setup.ts';

let db: DB;
const NOW = new Date('2026-12-18T03:00:00.000Z');

function account(id: string, businessName: string) {
  db.prepare('INSERT INTO users (id, display_name, created_at) VALUES (?,?,?)')
    .run(id, businessName, NOW.toISOString());
  db.prepare(`INSERT INTO user_accounts
    (id, email, phone, password_hash, account_type, business_name, business_type, created_at, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?)`).run(
    id, null, `08${id.slice(-8).padStart(8, '0')}`, 'hash', 'operator',
    businessName, 'accommodation', NOW.toISOString(), NOW.toISOString(),
  );
  return id;
}

/** An operator who has opened a property. Two of these never share anything. */
function owner(id: string, name: string) {
  const user = account(id, name);
  const property = openStay(db, user, { name, propertyType: 'resort' }, NOW);
  return { user, hostId: stayHostFor(db, user, NOW), propertyId: property.id };
}

/* What the phone form sends: the short set, with no defaults filled in. */
const ROOM = {
  name: 'ห้องวิวทะเล', bedType: 'เตียงใหญ่', totalRooms: 4, maxAdults: 2, minRateTHB: 1200,
};
/* What  needs when called directly, as the web console calls it. */
const FULL_ROOM = {
  ...ROOM, bedCount: 1, maxChildren: 1, freeChildren: 1, bathrooms: 1, maxExtraBeds: 0,
};

beforeEach(() => { db = openTestDb(); });

describe('adding a room type from the phone', () => {
  test('IT REALLY LANDS, and the view that comes back already has it', () => {
    const me = owner('u-add', 'บ้านสวนสีชัง');

    const after = stayAddRoomType(db, me.user, { ...ROOM }, NOW);

    assert.ok(after.roomTypeId, 'the new id comes back so the screen can open it');
    assert.equal(after.rooms.length, 1, 'and the view already contains it');
    assert.equal(after.rooms[0]!.room.name, 'ห้องวิวทะเล');
    assert.equal(after.rooms[0]!.room.totalRooms, 4);
    // Read it afresh: the returned view must not be the only place it exists.
    assert.equal(stayRooms(db, me.user, NOW).rooms.length, 1, 'it is in the database, not just the reply');
  });

  test('a room type with no name is refused, not quietly saved as blank', () => {
    const me = owner('u-blank', 'บ้านสวนสีชัง');

    assert.throws(() => stayAddRoomType(db, me.user, { ...ROOM, name: '  ' }, NOW));
    assert.equal(stayRooms(db, me.user, NOW).rooms.length, 0, 'and nothing was written');
  });

  test('somebody with no property yet is told to open one, not given a crash', () => {
    const user = account('u-nostay', 'ยังไม่ได้เปิด');

    assert.throws(
      () => stayAddRoomType(db, user, { ...ROOM }, NOW),
      (err: unknown) => err instanceof StayDeskRefused && err.code === 'NO_STAY_YET',
    );
  });
});

describe('editing a room type from the phone', () => {
  test('the change is saved', () => {
    const me = owner('u-edit', 'บ้านสวนสีชัง');
    const { roomTypeId } = stayAddRoomType(db, me.user, { ...ROOM }, NOW);

    const after = stayEditRoomType(db, me.user, {
      roomTypeId, name: 'ห้องวิวทะเล (ปรับปรุงใหม่)', totalRooms: 6, minRateTHB: 1500,
    }, NOW);

    assert.equal(after.rooms[0]!.room.name, 'ห้องวิวทะเล (ปรับปรุงใหม่)');
    assert.equal(after.rooms[0]!.room.totalRooms, 6);
  });

  test('an edit that names no room type is refused', () => {
    const me = owner('u-noid', 'บ้านสวนสีชัง');
    stayAddRoomType(db, me.user, { ...ROOM }, NOW);

    assert.throws(() => stayEditRoomType(db, me.user, { name: 'อะไรก็ได้', totalRooms: 2 }, NOW));
  });
});

describe('removing a room type from the phone', () => {
  test('it goes, and the rest stay', () => {
    const me = owner('u-remove', 'บ้านสวนสีชัง');
    const first = stayAddRoomType(db, me.user, { ...ROOM }, NOW).roomTypeId;
    stayAddRoomType(db, me.user, { ...ROOM, name: 'ห้องสวน' }, NOW);

    const after = stayRemoveRoomType(db, me.user, { roomTypeId: first }, NOW);

    assert.deepEqual(after.rooms.map((r) => r.room.name), ['ห้องสวน']);
  });
});

/*
  THE POINT OF THE FILE.

  Two operators, each with their own property. Neither may touch the other's
  room types, and the only thing standing between them is that these
  functions take the property from the caller rather than from the request.
  If that ever changes - if a property id or a room type id from the body is
  ever trusted - these fail.
*/
describe('one operator cannot reach another operator\'s rooms', () => {
  test('AN EDIT AIMED AT SOMEBODY ELSE\'S ROOM TYPE IS REFUSED', () => {
    const mine = owner('u-mine', 'บ้านสวนสีชัง');
    const theirs = owner('u-theirs', 'รีสอร์ตข้างบ้าน');
    const theirRoom = addRoomType(db, theirs.hostId, theirs.propertyId, { ...FULL_ROOM }, NOW);

    assert.throws(
      () => stayEditRoomType(db, mine.user, { roomTypeId: theirRoom, name: 'ยึดห้องนี้', totalRooms: 99 }, NOW),
      'their room type id is not mine to name',
    );

    const stillTheirs = stayRooms(db, theirs.user, NOW).rooms[0]!;
    assert.equal(stillTheirs.room.name, 'ห้องวิวทะเล', 'and their room is untouched');
    assert.equal(stillTheirs.room.totalRooms, 4);
  });

  test('A REMOVAL AIMED AT SOMEBODY ELSE\'S ROOM TYPE IS REFUSED', () => {
    const mine = owner('u-mine2', 'บ้านสวนสีชัง');
    const theirs = owner('u-theirs2', 'รีสอร์ตข้างบ้าน');
    const theirRoom = addRoomType(db, theirs.hostId, theirs.propertyId, { ...FULL_ROOM }, NOW);

    assert.throws(() => stayRemoveRoomType(db, mine.user, { roomTypeId: theirRoom }, NOW));

    assert.equal(stayRooms(db, theirs.user, NOW).rooms.length, 1, 'their room type is still there');
  });

  test('adding puts the room on MY property, whatever the body says', () => {
    const mine = owner('u-mine3', 'บ้านสวนสีชัง');
    const theirs = owner('u-theirs3', 'รีสอร์ตข้างบ้าน');

    stayAddRoomType(db, mine.user, { ...ROOM, propertyId: theirs.propertyId }, NOW);

    assert.equal(stayRooms(db, mine.user, NOW).rooms.length, 1, 'it landed on mine');
    assert.equal(stayRooms(db, theirs.user, NOW).rooms.length, 0, 'and not on theirs');
  });
});

/* ---------------------------------------------- rates and availability */

const POLICIES = {
  cancellation: 'ยกเลิกฟรีก่อน 3 วัน', payment: 'ชำระเมื่อเข้าพัก',
  children: 'เด็กต่ำกว่า 6 ขวบพักฟรี', extraBed: 'เตียงเสริม 500 บาท',
  pets: 'ไม่รับสัตว์เลี้ยง', smoking: 'ห้ามสูบบุหรี่ในห้อง', deposit: 'ไม่มีมัดจำ',
};

/** An owner with a room type and policies written: the state a price needs. */
function readyForPrices(id: string) {
  const me = owner(id, 'บ้านสวนสีชัง');
  savePolicies(db, me.hostId, me.propertyId, POLICIES, NOW);
  const { roomTypeId } = stayAddRoomType(db, me.user, { ...ROOM }, NOW);
  return { ...me, roomTypeId };
}

describe('adding a rate plan from the phone', () => {
  test('it carries the property policies rather than inventing any', () => {
    const me = readyForPrices('u-plan');

    const after = stayAddRatePlan(db, me.user, { roomTypeId: me.roomTypeId, name: 'ราคาปกติ' }, NOW);

    assert.equal(after.plans.length, 1);
    assert.equal(after.plans[0]!.name, 'ราคาปกติ');
    assert.equal(after.plans[0]!.cancellationPolicy, POLICIES.cancellation,
      'the policy the owner wrote, not one made up here');
  });

  /*
    A cancellation policy nobody wrote is a promise nobody made. Rather than
    put words in the owner's mouth to get a price on screen, this refuses and
    sends them to write one.
  */
  test('WITHOUT POLICIES IT REFUSES, rather than inventing a cancellation policy', () => {
    const me = owner('u-nopol', 'บ้านสวนสีชัง');
    const { roomTypeId } = stayAddRoomType(db, me.user, { ...ROOM }, NOW);

    assert.throws(
      () => stayAddRatePlan(db, me.user, { roomTypeId, name: 'ราคาปกติ' }, NOW),
      (err: unknown) => err instanceof InvalidAccommodation,
    );
    assert.equal(stayRates(db, me.user, NOW).plans.length, 0, 'and no plan was written');
  });

  test('a plan on another operator\'s room type is refused', () => {
    const mine = readyForPrices('u-rmine');
    const theirs = readyForPrices('u-rtheirs');

    assert.throws(() => stayAddRatePlan(db, mine.user, { roomTypeId: theirs.roomTypeId, name: 'ยึด' }, NOW));
    assert.equal(stayRates(db, theirs.user, NOW).plans.length, 0, 'nothing landed on theirs');
  });
});

describe('setting price and availability over a run of dates', () => {
  function priced(id: string) {
    const me = readyForPrices(id);
    const { ratePlanId } = stayAddRatePlan(db, me.user, { roomTypeId: me.roomTypeId, name: 'ราคาปกติ' }, NOW);
    return { ...me, ratePlanId };
  }

  test('EVERY NIGHT IN THE RANGE GETS THE PRICE, not just the first', () => {
    const me = priced('u-set');

    const after = staySetRates(db, me.user, {
      roomTypeId: me.roomTypeId, ratePlanId: me.ratePlanId,
      startDate: '2026-12-18', endDate: '2026-12-22',
      roomsForSale: 4, priceTHB: 1500, minStay: 1,
    }, NOW);

    assert.equal(after.nights, 5, 'it says how many nights it wrote');
    const forPlan = after.prices[me.ratePlanId]!;
    assert.equal(forPlan['2026-12-18'], 1500, 'the first night');
    assert.equal(forPlan['2026-12-22'], 1500, 'and the last');
    assert.equal(forPlan['2026-12-20'], 1500, 'and one in the middle');
  });

  /*
    The number of rooms on sale is the one figure a client must never be
    trusted on: selling six of four rooms is how two travellers end up in
    one room. The rule is `setRateAndAvailability`'s; this holds that the
    phone door did not route around it.
  */
  test('SELLING MORE ROOMS THAN EXIST IS REFUSED', () => {
    const me = priced('u-over');

    assert.throws(() => staySetRates(db, me.user, {
      roomTypeId: me.roomTypeId, ratePlanId: me.ratePlanId,
      startDate: '2026-12-18', endDate: '2026-12-19',
      roomsForSale: 99, priceTHB: 1500, minStay: 1,
    }, NOW), 'four rooms exist, ninety-nine were offered');
  });

  test('a rate plan belonging to another room type is refused', () => {
    const me = priced('u-mismatch');
    const other = stayAddRoomType(db, me.user, { ...ROOM, name: 'ห้องสวน' }, NOW).roomTypeId;

    assert.throws(() => staySetRates(db, me.user, {
      roomTypeId: other, ratePlanId: me.ratePlanId,
      startDate: '2026-12-18', endDate: '2026-12-19',
      roomsForSale: 1, priceTHB: 900, minStay: 1,
    }, NOW), 'that plan is not this room\'s');
  });

  test('stop sell closes the nights it names', () => {
    const me = priced('u-stop');
    staySetRates(db, me.user, {
      roomTypeId: me.roomTypeId, ratePlanId: me.ratePlanId,
      startDate: '2026-12-18', endDate: '2026-12-20',
      roomsForSale: 4, priceTHB: 1500, minStay: 1, stopSell: true,
    }, NOW);

    const row = stayRates(db, me.user, NOW).calendar.rooms
      .find((r) => r.roomTypeId === me.roomTypeId)!;
    assert.equal(row.days.find((d) => d.date === '2026-12-18')!.stopSell, true);
  });

  test('one operator cannot price another operator\'s rooms', () => {
    const mine = priced('u-pmine');
    const theirs = priced('u-ptheirs');

    assert.throws(() => staySetRates(db, mine.user, {
      roomTypeId: theirs.roomTypeId, ratePlanId: theirs.ratePlanId,
      startDate: '2026-12-18', endDate: '2026-12-19',
      roomsForSale: 1, priceTHB: 1, minStay: 1,
    }, NOW));

    assert.deepEqual(stayRates(db, theirs.user, NOW).prices[theirs.ratePlanId], {},
      'their nights are still unpriced');
  });
});

/*
  THE REFUSAL HAS TO SURVIVE THE TRIP THROUGH THE ROUTE.

  Every test above asserts that these functions THROW, and they all passed
  while the owner was being shown "the system is down, try again" - because
  `stayFailure` only recognises two classes and this module was throwing a
  third. Asserting the class is what the tests were missing, so that is what
  this asserts: a setup refusal must be one of the kinds the route layer
  knows how to render, or it reaches the owner as a crash.
*/
describe('setup refusals are the kind the routes can render', () => {
  test('A REFUSAL IS AN InvalidAccommodation, not a class of its own', () => {
    const me = owner('u-shape', 'บ้านสวนสีชัง');
    const { roomTypeId } = stayAddRoomType(db, me.user, { ...ROOM }, NOW);

    assert.throws(
      () => stayAddRatePlan(db, me.user, { roomTypeId, name: 'ราคาปกติ' }, NOW),
      (err: unknown) => {
        assert.ok(
          err instanceof InvalidAccommodation,
          'otherwise stayFailure sends it through the generic handler as a 500',
        );
        return true;
      },
    );
  });

  test('and so is a missing room type id', () => {
    const me = owner('u-shape2', 'บ้านสวนสีชัง');
    stayAddRoomType(db, me.user, { ...ROOM }, NOW);

    assert.throws(
      () => stayEditRoomType(db, me.user, { name: 'x', totalRooms: 1 }, NOW),
      (err: unknown) => err instanceof InvalidAccommodation,
    );
  });
});
