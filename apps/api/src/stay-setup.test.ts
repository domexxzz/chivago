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
import {
  addRoomType, addRoomTypePhoto, InvalidAccommodation, readAccommodationPhoto, savePolicies,
} from './accommodation-service.ts';
import { stayRates, stayRooms } from './stay-sections.ts';
import {
  stayAddPropertyPhoto, stayAddRoomPhoto, stayPhotos, stayProfile, stayPublish, stayRemovePhoto, staySaveFacilities, staySaveInfo, staySaveLocation,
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

describe('the six-step editor', () => {
  const INFO = {
    nameTh: 'บ้านสวนสีชัง', nameEn: 'Baan Suan Sichang', propertyType: 'hotel',
    descriptionTh: 'ที่พักริมทะเล', descriptionEn: 'A seafront stay',
  };
  const WHERE = {
    province: 'ชลบุรี', district: 'เกาะสีชัง', addressLine: '1 หมู่ 1',
    postalCode: '20120', lat: 13.1562, lng: 100.8072, phone: '0812345678',
  };
  const TIMES = { checkInFrom: '14:00', checkInUntil: '22:00', checkOutUntil: '12:00' };

  test('the property details save, in both languages', () => {
    const me = owner('u-w1', 'เดิม');
    const view = staySaveInfo(db, me.user, INFO, NOW);

    assert.equal(view.property.nameTh, 'บ้านสวนสีชัง');
    assert.equal(view.property.nameEn, 'Baan Suan Sichang');
    assert.equal(view.property.descriptionTh, 'ที่พักริมทะเล');
  });

  test('a name in only one language is refused', () => {
    const me = owner('u-w2', 'เดิม');

    assert.throws(
      () => staySaveInfo(db, me.user, { ...INFO, nameEn: '' }, NOW),
      (err: unknown) => err instanceof InvalidAccommodation,
    );
  });

  test('where it is, and how to reach it, save together', () => {
    const me = owner('u-w3', 'เดิม');
    const view = staySaveLocation(db, me.user, WHERE, NOW);

    assert.equal(view.property.province, 'ชลบุรี');
    assert.equal(view.property.lat, 13.1562);
    assert.equal(view.property.phone, '0812345678');
  });

  /*
    A pin with only one half is worse than no pin: it puts the property on
    the equator or the prime meridian without saying so.
  */
  test('HALF A MAP PIN IS REFUSED, rather than saved as a point in the sea', () => {
    const me = owner('u-w4', 'เดิม');

    assert.throws(
      () => staySaveLocation(db, me.user, { ...WHERE, lng: undefined }, NOW),
      (err: unknown) => err instanceof InvalidAccommodation,
    );
  });

  test('amenities save, and the times with them', () => {
    const me = owner('u-w5', 'เดิม');
    const view = staySaveFacilities(
      db, me.user, { ...TIMES, amenity_wifi: true, amenity_pool: true }, NOW,
    );

    assert.deepEqual([...view.property.amenities].sort(), ['pool', 'wifi']);
    assert.equal(view.property.checkInFrom, '14:00');
  });

  /*
    THE TRAP IN updateFacilities: it counts an amenity as wanted when the key
    is merely PRESENT, so sending `amenity_pool: false` would turn the pool
    ON. The screen must leave unticked keys out of the body entirely. This
    test is written from the server's side, so it fails if that contract is
    ever loosened.
  */
  test('AN AMENITY SENT AS false IS STILL SET - so the screen must omit it, not send false', () => {
    const me = owner('u-w6', 'เดิม');
    const view = staySaveFacilities(
      db, me.user, { ...TIMES, amenity_wifi: false }, NOW,
    );

    assert.deepEqual(view.property.amenities, ['wifi'],
      'presence is the signal; if this ever changes, the screen can send false safely');
  });

  test('unticking an amenity removes it', () => {
    const me = owner('u-w7', 'เดิม');
    staySaveFacilities(db, me.user, { ...TIMES, amenity_wifi: true, amenity_pool: true }, NOW);
    const view = staySaveFacilities(db, me.user, { ...TIMES, amenity_wifi: true }, NOW);

    assert.deepEqual(view.property.amenities, ['wifi']);
  });

  test('a check-in time that is not a clock is refused', () => {
    const me = owner('u-w8', 'เดิม');

    assert.throws(
      () => staySaveFacilities(db, me.user, { ...TIMES, checkInFrom: 'บ่ายสอง' }, NOW),
      (err: unknown) => err instanceof InvalidAccommodation,
    );
  });

  /*
    Each of the three writes goes to the property of whoever is asking. The
    body has nowhere to name another one, and that is the point: there is no
    field to tamper with.
  */
  /*
    A FIRST VERSION OF THIS TEST HAD NO TEETH. It saved as one operator and
    then checked the other's property was untouched - but it never put the
    other's property id in the body, so a server that happily trusted one
    would have passed. A test for tampering has to do the tampering. Each of
    the three writes is tried here with somebody else's property id in the
    body, which is the shape a real attempt would take.
  */
  test('ONE OPERATOR CANNOT EDIT ANOTHER OPERATOR\u2019S PROPERTY, even naming it outright', () => {
    const mine = owner('u-w9', 'ของฉัน');
    const theirs = owner('u-w10', 'ของเขา');
    staySaveInfo(db, theirs.user, { ...INFO, nameTh: 'ของเขา', nameEn: 'Theirs' }, NOW);
    staySaveLocation(db, theirs.user, { ...WHERE, province: 'ภูเก็ต' }, NOW);

    const target = { propertyId: theirs.propertyId };
    staySaveInfo(db, mine.user, { ...INFO, ...target, nameTh: 'ยึดมา', nameEn: 'Taken' }, NOW);
    staySaveLocation(db, mine.user, { ...WHERE, ...target, province: 'ยึดมา' }, NOW);
    staySaveFacilities(db, mine.user, { ...TIMES, ...target, amenity_pool: true }, NOW);

    const victim = stayProfile(db, theirs.user, NOW).property;
    assert.equal(victim.nameTh, 'ของเขา', 'their name is untouched');
    assert.equal(victim.province, 'ภูเก็ต', 'their address is untouched');
    assert.deepEqual(victim.amenities, [], 'and nothing was added to their property');

    const attacker = stayProfile(db, mine.user, NOW).property;
    assert.equal(attacker.nameTh, 'ยึดมา', 'the write landed on MY property instead');
  });

  test('and cannot publish another operator\u2019s property', () => {
    const mine = owner('u-w9b', 'ของฉัน');
    const theirs = owner('u-w10b', 'ของเขา');

    assert.throws(
      () => stayPublish(db, mine.user, NOW),
      (err: unknown) => err instanceof InvalidAccommodation,
      'my own is not ready, so this refuses',
    );
    assert.equal(stayProfile(db, theirs.user, NOW).published, false,
      'and theirs was never a candidate: no request can name it');
  });

  test('the checklist says what is still missing, and publishing is refused while it does', () => {
    const me = owner('u-w11', 'เดิม');
    const before = stayProfile(db, me.user, NOW);

    assert.ok(before.blockers.length > 0, 'a fresh property is not ready');
    assert.equal(before.published, false);
    assert.throws(
      () => stayPublish(db, me.user, NOW),
      (err: unknown) => err instanceof InvalidAccommodation,
    );
    assert.equal(stayProfile(db, me.user, NOW).published, false, 'and it stayed a draft');
  });

  /*
    Walking the whole wizard and publishing at the end is the only test that
    says the six steps ADD UP - that doing each one in turn actually clears
    the checklist, rather than each passing on its own while the property
    stays unpublishable.
  */
  test('DOING ALL SIX STEPS CLEARS THE CHECKLIST AND PUBLISHES', async () => {
    const me = owner('u-w12', 'เดิม');
    staySaveInfo(db, me.user, INFO, NOW);
    staySaveLocation(db, me.user, WHERE, NOW);
    staySaveFacilities(db, me.user, {
      ...TIMES, amenity_wifi: true, photoUrl: 'https://example.com/a.jpg',
    }, NOW);

    const { roomTypeId } = stayAddRoomType(db, me.user, { ...ROOM }, NOW);
    /*
      The room photo is the one step the phone still cannot do, so the test
      does it the way the web console does - through the real service, with
      real bytes and a blob store held in memory. Faking a row here would
      have let the walk "pass" over a step that does not work.
    */
    const objects = new Map<string, Uint8Array>();
    await addRoomTypePhoto(
      db, me.hostId, me.propertyId, roomTypeId,
      Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]),
      {
        async put(key, bytes) { objects.set(key, new Uint8Array(bytes)); },
        async get(key) { return objects.get(key) ?? null; },
        async delete(key) { objects.delete(key); },
      },
    );
    savePolicies(db, me.hostId, me.propertyId, POLICIES, NOW);
    const { ratePlanId } = stayAddRatePlan(db, me.user, { roomTypeId, name: 'ราคาปกติ' }, NOW);
    staySetRates(db, me.user, {
      roomTypeId, ratePlanId, startDate: '2026-12-20', endDate: '2026-12-26',
      roomsForSale: 2, priceTHB: 1200, minStay: 1,
    }, NOW);

    const ready = stayProfile(db, me.user, NOW);
    assert.deepEqual(ready.blockers, [], 'nothing is left on the checklist');

    const after = stayPublish(db, me.user, NOW);
    assert.equal(after.published, true);
  });
});

describe('photographs', () => {
  /* A real JPEG header, so `sniff` recognises it the way it would a camera's. */
  const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
  const PNG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4]);

  test('a property photo lands, and the row holds a URL rather than the image', async () => {
    const me = owner('u-ph1', 'เดิม');
    const view = await stayAddPropertyPhoto(db, me.user, JPEG, 'exterior', NOW);

    assert.equal(view.property.length, 1);
    assert.match(view.property[0]!.url, /^\/accommodation-media\/[0-9a-f-]{36}\.jpg$/);
    assert.equal(view.property[0]!.category, 'exterior');
  });

  /*
    THE WHOLE POINT OF STORING A URL. A row carrying base64 would make the
    database grow with every photograph and would be sent in full with
    every list of them.
  */
  test('NO IMAGE BYTES ARE WRITTEN INTO THE DATABASE ROW', async () => {
    const me = owner('u-ph2', 'เดิม');
    await stayAddPropertyPhoto(db, me.user, JPEG, 'exterior', NOW);

    const stored = db.prepare(
      'SELECT * FROM accommodation_property_photos WHERE property_id=?',
    ).get(me.propertyId) as Record<string, unknown>;
    for (const [column, value] of Object.entries(stored)) {
      assert.ok(
        typeof value !== 'object' || value === null,
        `${column} holds a blob; photographs belong in the store, not the row`,
      );
      if (typeof value === 'string') {
        assert.ok(value.length < 200, `${column} is long enough to be an encoded image`);
      }
    }
  });

  /*
    WHAT A FILE IS, IS DECIDED BY THE FILE. A phone can say anything in the
    name or the content-type; `sniff` reads the first bytes.
  */
  test('A FILE THAT IS NOT AN IMAGE IS REFUSED, whatever it is called', async () => {
    const me = owner('u-ph3', 'เดิม');

    await assert.rejects(
      () => stayAddPropertyPhoto(db, me.user, Buffer.from('<?php echo 1; ?>'), 'exterior', NOW),
    );
    assert.deepEqual(stayPhotos(db, me.user, NOW).property, [], 'and nothing was recorded');
  });

  test('a PNG is taken too', async () => {
    const me = owner('u-ph4', 'เดิม');
    const view = await stayAddPropertyPhoto(db, me.user, PNG, 'pool', NOW);

    assert.match(view.property[0]!.url, /\.png$/);
  });

  test('a room photo is filed against its room, with the room named', async () => {
    const me = owner('u-ph5', 'เดิม');
    const { roomTypeId } = stayAddRoomType(db, me.user, { ...ROOM }, NOW);
    const view = await stayAddRoomPhoto(db, me.user, roomTypeId, JPEG, NOW);

    assert.equal(view.rooms.length, 1);
    assert.equal(view.rooms[0]!.roomTypeId, roomTypeId);
    assert.equal(view.rooms[0]!.roomName, 'ห้องวิวทะเล');
  });

  /*
    The room id travels in the body, so unlike every other write here it IS
    a value a request can tamper with. The service checks the room belongs
    to the property it was given, and the property comes from the caller.
  */
  test('A ROOM PHOTO CANNOT BE FILED AGAINST ANOTHER OPERATOR\u2019S ROOM', async () => {
    const mine = owner('u-ph6', 'ของฉัน');
    const theirs = owner('u-ph7', 'ของเขา');
    const { roomTypeId } = stayAddRoomType(db, theirs.user, { ...ROOM }, NOW);

    await assert.rejects(
      () => stayAddRoomPhoto(db, mine.user, roomTypeId, JPEG, NOW),
      (err: unknown) => err instanceof InvalidAccommodation,
    );
    assert.deepEqual(stayPhotos(db, theirs.user, NOW).rooms, [], 'nothing reached their room');
  });

  test('a photo is listed, then removed', async () => {
    const me = owner('u-ph8', 'เดิม');
    const added = await stayAddPropertyPhoto(db, me.user, JPEG, 'exterior', NOW);
    const after = stayRemovePhoto(
      db, me.user, { photoId: added.property[0]!.id, scope: 'property' }, NOW,
    );

    assert.deepEqual(after.property, []);
  });

  test('ONE OPERATOR CANNOT DELETE ANOTHER\u2019S PHOTO', async () => {
    const mine = owner('u-ph9', 'ของฉัน');
    const theirs = owner('u-ph10', 'ของเขา');
    const added = await stayAddPropertyPhoto(db, theirs.user, JPEG, 'exterior', NOW);

    assert.throws(
      () => stayRemovePhoto(db, mine.user, { photoId: added.property[0]!.id, scope: 'property' }, NOW),
      (err: unknown) => err instanceof InvalidAccommodation,
    );
    assert.equal(stayPhotos(db, theirs.user, NOW).property.length, 1, 'theirs is still there');
  });

  /*
    A PHOTO STOPS BEING SERVED THE MOMENT ITS ROW GOES. The blob is left
    where it is, so this is what makes a removed photograph actually
    unreachable rather than merely unlisted.
  */
  test('A REMOVED PHOTO IS NO LONGER SERVED, not merely unlisted', async () => {
    const me = owner('u-ph11', 'เดิม');
    const added = await stayAddPropertyPhoto(db, me.user, JPEG, 'exterior', NOW);
    const file = added.property[0]!.url.split('/').pop()!;

    assert.ok(await readAccommodationPhoto(db, file), 'served while the row is there');
    stayRemovePhoto(db, me.user, { photoId: added.property[0]!.id, scope: 'property' }, NOW);
    assert.equal(await readAccommodationPhoto(db, file), null, 'and gone once it is not');
  });

  test('uploading a photo clears the property-photo blocker', async () => {
    const me = owner('u-ph12', 'เดิม');

    assert.ok(stayProfile(db, me.user, NOW).blockers.includes('property_photo'));
    await stayAddPropertyPhoto(db, me.user, JPEG, 'exterior', NOW);
    assert.ok(!stayProfile(db, me.user, NOW).blockers.includes('property_photo'));
  });
});
