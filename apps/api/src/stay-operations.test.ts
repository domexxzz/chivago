import { strict as assert } from 'node:assert';
import { beforeEach, describe, test } from 'node:test';

import { openTestDb, type DB } from './db-node.ts';
import {
  addRatePlan, addRoomNumbers, addRoomType, confirmRoomCount, createReservation,
  setRateAndAvailability,
} from './accommodation-service.ts';
import { roomUnits } from './accommodation-service.ts';
import { StayDeskRefused, openStay, stayHostFor } from './stay-desk-service.ts';
import {
  stayAssignRoom, stayBoard, stayCheckIn, stayCheckOut, stayDashboard, stayFolio, stayFrontDesk,
  stayGuests, stayHousekeeping, stayLedger, stayNoShow, stayRecordPayment, stayReport,
  stayRoomChoices, stayUndoCheckIn, stayEditBooking, stayWalkIn,
} from './stay-operations.ts';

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

/** An operator with a property, a priced room, numbered rooms, and a guest due. */
function hotel(id = 'u-ops') {
  const user = account(id, 'operator');
  const property = openStay(db, user, { name: 'บ้านสวนสีชัง', propertyType: 'resort' }, NOW);
  const hostId = stayHostFor(db, user, NOW);
  const propertyId = property.id;

  const roomTypeId = addRoomType(db, hostId, propertyId, {
    name: 'ห้องวิวทะเล', internalName: 'ห้องวิวทะเล', externalCode: 'R01', totalRooms: 4,
    minRateTHB: 1200, maxRateTHB: 3000, maxAdults: 2, maxChildren: 1, freeChildren: 1,
    maxExtraBeds: 1, sizeSqm: 28, bathrooms: 1, bedType: 'Double', bedCount: 1, amenity_wifi: '1',
  }, NOW);
  confirmRoomCount(db, hostId, propertyId, roomTypeId, 4, NOW);
  addRoomNumbers(db, hostId, propertyId, { roomTypeId, numbers: '101,102,103,104' }, NOW);

  const ratePlanId = addRatePlan(db, hostId, propertyId, {
    roomTypeId, name: 'รวมอาหารเช้า', breakfastIncluded: '1', includedGuests: 2,
    cancellationPolicy: 'ยกเลิกฟรี 7 วัน', paymentPolicy: 'ชำระที่ที่พัก',
    minAdvanceDays: 0, maxAdvanceDays: 365, minNights: 1, maxNights: 14,
  }, NOW);
  setRateAndAvailability(db, hostId, propertyId, {
    roomTypeId, ratePlanId, startDate: TODAY, endDate: '2027-01-10',
    priceTHB: 1800, roomsForSale: 4, minStay: 1,
  });

  const stay = createReservation(db, hostId, propertyId, {
    roomTypeId, ratePlanId, guestName: 'สมชาย', guestPhone: '0812345678',
    checkInDate: TODAY, checkOutDate: '2026-12-20', rooms: 1, adults: 2, children: 0,
    priceTHB: 3600,
  }, NOW);

  return { user, hostId, propertyId, roomTypeId, ratePlanId, stay };
}

/* ------------------------------------------------------------- front desk */

describe('the front desk, from a phone', () => {
  test('the day lists who is arriving', () => {
    const { user, stay } = hotel();
    const day = stayFrontDesk(db, user, undefined, NOW);

    assert.equal(day.day, TODAY);
    assert.ok(day.arrivals.some((a) => a.reservationId === stay.id), 'the guest due today is listed');
  });

  test('a guest checks in, and then out, and the room says so', () => {
    const { user, stay } = hotel();

    const checkedIn = stayCheckIn(db, user, { reservationId: stay.id, roomNumber: '101' }, NOW);
    assert.equal(checkedIn.status, 'checked_in');
    assert.ok(checkedIn.checkedInAt, 'the time is written down');

    const out = stayCheckOut(db, user, { reservationId: stay.id }, NOW);
    assert.equal(out.status, 'checked_out');
  });

  /*
    Checking somebody out who was never checked in is a slip, not a shortcut:
    the arrival time would be lost and the night would read as never happening.
  */
  test('CHECKING OUT A GUEST WHO NEVER CHECKED IN IS REFUSED', () => {
    const { user, stay } = hotel();
    assert.throws(() => stayCheckOut(db, user, { reservationId: stay.id }, NOW));
  });

  test('a check-in can be undone, for the one pressed by mistake', () => {
    const { user, stay } = hotel();
    stayCheckIn(db, user, { reservationId: stay.id, roomNumber: '101' }, NOW);
    const undone = stayUndoCheckIn(db, user, { reservationId: stay.id }, NOW);
    assert.notEqual(undone.status, 'checked_in');
  });

  /*
    A no-show and a cancellation are different facts about the same empty
    room. A property that cannot tell them apart cannot see a pattern in
    either.
  */
  test('A NO-SHOW IS RECORDED AS ITS OWN THING, NOT AS A CANCELLATION', () => {
    const { user, stay } = hotel();
    const marked = stayNoShow(db, user, { reservationId: stay.id }, NOW);
    assert.equal(marked.status, 'no_show');
  });

  test('the ledger carries every booking, however old', () => {
    const { user, stay } = hotel();
    const { entries } = stayLedger(db, user, NOW);
    assert.ok(entries.some((e) => e.reservationId === stay.id));
  });

  test('choosing a booking is required before any of it will act', () => {
    const { user } = hotel();
    for (const call of [
      () => stayCheckIn(db, user, {}, NOW),
      () => stayCheckOut(db, user, {}, NOW),
      () => stayNoShow(db, user, {}, NOW),
    ]) {
      assert.throws(call, (err: unknown) => {
        assert.ok(err instanceof StayDeskRefused);
        assert.equal(err.code, 'BOOKING_REQUIRED');
        return true;
      });
    }
  });
});

/* ------------------------------------------------- rooms and housekeeping */

describe('the room board and the cleaning', () => {
  test('every numbered room is on the board', () => {
    const { user } = hotel();
    const view = stayBoard(db, user, undefined, NOW);
    assert.equal(view.board.length, 4);
    assert.deepEqual(view.board.map((e) => e.unit.roomNumber), ['101', '102', '103', '104']);
  });

  test('a room can be sent for cleaning and marked ready again', () => {
    const { user, hostId, propertyId } = hotel();
    const unit = roomUnits(db, hostId, propertyId)[0]!;

    assert.equal(stayHousekeeping(db, user, { unitId: unit.id, state: 'cleaning' }, NOW).housekeeping, 'cleaning');
    assert.ok(stayBoard(db, user, undefined, NOW).cleaning.some((task) => task.unit.id === unit.id),
      'and it joins the cleaning queue');
    assert.equal(stayHousekeeping(db, user, { unitId: unit.id, state: 'ready' }, NOW).housekeeping, 'ready');
  });

  test('an unknown housekeeping state is refused rather than guessed at', () => {
    const { user, hostId, propertyId } = hotel();
    const unit = roomUnits(db, hostId, propertyId)[0]!;
    assert.throws(() => stayHousekeeping(db, user, { unitId: unit.id, state: 'sparkling' }, NOW),
      (err: unknown) => {
        assert.ok(err instanceof StayDeskRefused);
        assert.equal(err.code, 'STATE_REQUIRED');
        return true;
      });
  });

  test('a booking is offered the rooms that are actually free, and keeps what it takes', () => {
    const { user, stay } = hotel();

    const before = stayRoomChoices(db, user, stay.id, NOW);
    assert.equal(before.held.length, 0);
    assert.equal(before.free.length, 4, 'all four are free to begin with');

    const taken = before.free[0]!;
    stayAssignRoom(db, user, { reservationId: stay.id, unitId: taken.id }, NOW);

    const after = stayRoomChoices(db, user, stay.id, NOW);
    assert.deepEqual(after.held.map((u) => u.id), [taken.id]);
  });

  /*
    The chooser reads the whole ledger, not just today's arrivals, because a
    room is usually picked for somebody arriving next week.
  */
  test('A BOOKING THAT IS NOT TODAY STILL GETS A ROOM CHOOSER', () => {
    const { user, hostId, propertyId, roomTypeId, ratePlanId } = hotel();
    const later = createReservation(db, hostId, propertyId, {
      roomTypeId, ratePlanId, guestName: 'สมหญิง', guestPhone: '0812345679',
      checkInDate: '2026-12-26', checkOutDate: '2026-12-28', rooms: 1, adults: 2, children: 0,
      priceTHB: 3600,
    }, NOW);

    assert.equal(stayRoomChoices(db, user, later.id, NOW).free.length, 4);
  });
});

/* ---------------------------------------------------------------- the folio */

describe('the folio', () => {
  /*
    A booking written at the desk starts with no price at all -
    createReservation has never taken one - so it has to be priced before
    there is anything to collect. That is the gap stayWalkIn and
    stayEditBooking close.
  */
  test('A DESK BOOKING STARTS WITH NO PRICE, AND CAN BE GIVEN ONE', () => {
    const { user, stay } = hotel();
    assert.equal(stayFolio(db, user, stay.id, NOW).totalTHB, null, 'nothing priced it');

    stayEditBooking(db, user, { reservationId: stay.id, totalTHB: 3600 }, NOW);
    const priced = stayFolio(db, user, stay.id, NOW);
    assert.equal(priced.totalTHB, 3600);
    assert.equal(priced.dueTHB, 3600);
  });

  /*
    Lowering a price below what has been taken would turn a settled booking
    into one showing a credit. The honest fix for an overpayment is a recorded
    refund.
  */
  test('A PRICE CANNOT BE CUT BELOW WHAT HAS ALREADY BEEN COLLECTED', () => {
    const { user, stay } = hotel();
    stayEditBooking(db, user, { reservationId: stay.id, totalTHB: 3600 }, NOW);
    stayRecordPayment(db, user, {
      reservationId: stay.id, method: 'cash_on_arrival', amountTHB: 3600,
    }, NOW);

    assert.throws(() => stayEditBooking(db, user, { reservationId: stay.id, totalTHB: 1000 }, NOW));
  });

  test('a walk-in can be written and priced in one go', () => {
    const { user, roomTypeId } = hotel();
    const booking = stayWalkIn(db, user, {
      roomTypeId, guestName: 'คุณเดินเข้ามา', guestPhone: '0899999999',
      checkInDate: TODAY, checkOutDate: '2026-12-19', rooms: 1, adults: 1, children: 0,
      totalTHB: 1800,
    }, NOW);

    const id = 'reservationId' in booking ? booking.reservationId : booking.id;
    assert.equal(stayFolio(db, user, id, NOW).totalTHB, 1800);
  });

  test('A WALK-IN WITH A PRICE THAT CANNOT BE TAKEN LEAVES NO BOOKING BEHIND', () => {
    const { user, roomTypeId } = hotel();
    const before = stayLedger(db, user, NOW).entries.length;
    for (const totalTHB of ['12.5', 'abc', -1]) {
      assert.throws(() => stayWalkIn(db, user, {
        roomTypeId, guestName: 'คุณเดินเข้ามา', guestPhone: '0899999999',
        checkInDate: TODAY, checkOutDate: '2026-12-19', rooms: 1, adults: 1, children: 0,
        totalTHB,
      }, NOW));
    }
    assert.equal(stayLedger(db, user, NOW).entries.length, before, 'a refused price is a refused booking, so pressing again cannot book twice');
  });

  test('a priced booking is unpaid, and a payment moves it along', () => {
    const { user, stay } = hotel();
    stayEditBooking(db, user, { reservationId: stay.id, totalTHB: 3600 }, NOW);
    const owed = stayFolio(db, user, stay.id, NOW);
    assert.equal(owed.state, 'unpaid');
    assert.ok(owed.dueTHB > 1, 'there is something to pay');

    // Half of whatever is owed, read from the folio rather than assumed.
    const half = Math.floor(owed.dueTHB / 2);
    const part = stayRecordPayment(db, user, {
      reservationId: stay.id, method: 'cash_on_arrival', amountTHB: half,
    }, NOW);
    assert.equal(part.paidTHB, half);
    assert.equal(part.state, 'partially_paid');

    const full = stayRecordPayment(db, user, {
      reservationId: stay.id, method: 'bank_transfer', amountTHB: owed.dueTHB - half,
    }, NOW);
    assert.equal(full.state, 'paid');
  });

  /*
    The commonest slip at a desk is an extra zero. Recording 18,000 against an
    1,800 baht stay is a refund conversation three weeks later.
  */
  test('MORE THAN IS OWED IS REFUSED, NOT ROUNDED DOWN', () => {
    const { user, stay } = hotel();
    stayEditBooking(db, user, { reservationId: stay.id, totalTHB: 3600 }, NOW);
    const owed = stayFolio(db, user, stay.id, NOW).dueTHB;
    assert.throws(() => stayRecordPayment(db, user, {
      reservationId: stay.id, method: 'cash_on_arrival', amountTHB: owed * 10,
    }, NOW));
  });

  /*
    This desk keeps a book; it does not take a card. Nothing it calls touches
    a payment rail, and the row it writes is a NOTE about cash that changed
    hands in the world between two people.

    Which is why such a row is not a demo row, and this test does not say it
    is. The app's own payments are the pretend ones, and the two must never be
    added together - see the header of accommodation-payments.ts and the split
    in accommodation-ledger.ts. What is worth locking is that separation: a
    desk note is counted as money, the app's pretend payment is counted apart
    as `demoTHB`, and neither leaks into the other's total.
  */
  test('A DESK NOTE AND THE APP\'S PRETEND PAYMENT ARE NEVER ADDED TOGETHER', () => {
    const { user, stay } = hotel();
    stayEditBooking(db, user, { reservationId: stay.id, totalTHB: 3600 }, NOW);
    stayRecordPayment(db, user, {
      reservationId: stay.id, method: 'cash_on_arrival', amountTHB: 1800,
    }, NOW);

    // A pretend payment of the app's own, alongside the desk's note.
    db.prepare(`INSERT INTO accommodation_payments
      (id,reservation_id,method,amount_thb,status,reference,demo,kind,note,created_at,paid_at)
      VALUES ('pay-demo',?,'promptpay',1000,'paid','','1','balance','',?,?)`)
      .run(stay.id, NOW.toISOString(), NOW.toISOString());

    const folio = stayFolio(db, user, stay.id, NOW);
    assert.equal(folio.paidTHB, 1800, 'only the real note counts as collected');
    assert.equal(folio.demoTHB, 1000, 'the pretend one is counted apart');
    assert.equal(folio.dueTHB, 1800, 'and it does not pay down what is owed');
  });
});

/* --------------------------------------------------------- books and guests */

describe('the books', () => {
  test('the dashboard answers for today and for the month', () => {
    const { user } = hotel();
    const view = stayDashboard(db, user, undefined, NOW);

    assert.equal(view.day, TODAY);
    assert.equal(view.arrivals, 1, 'today: one guest due');
    assert.equal(typeof view.occupancyPct, 'number', 'today: occupancy');
    assert.equal(typeof view.monthOccupancyPct, 'number', 'the month so far');
    assert.equal(typeof view.monthOutstandingTHB, 'number', 'and what is still owed on it');
  });

  test('a report covers the span it is asked for', () => {
    const { user } = hotel();
    const view = stayReport(db, user, '2026-12-01', '2026-12-31', NOW);
    assert.deepEqual(view.span, { from: '2026-12-01', to: '2026-12-31' });
  });

  test('the guest book holds everyone who booked', () => {
    const { user } = hotel();
    const { guests } = stayGuests(db, user, undefined, NOW);
    assert.ok(guests.some((g) => g.name === 'สมชาย'));
  });
});

/* ------------------------------------------------------------ whose hotel */

/*
  None of these takes a property id, so there is nowhere in a request to name
  somebody else's hotel. These prove the other half: that an id belonging to
  another property is refused rather than acted on.
*/
describe('one operator cannot reach another operator\'s hotel', () => {
  test('A BOOKING OF THEIRS CANNOT BE CHECKED IN FROM MY DESK', () => {
    const mine = hotel('u-mine');
    const theirs = hotel('u-theirs');

    assert.throws(() => stayCheckIn(db, mine.user, { reservationId: theirs.stay.id }, NOW));
    assert.throws(() => stayCheckOut(db, mine.user, { reservationId: theirs.stay.id }, NOW));
    assert.throws(() => stayNoShow(db, mine.user, { reservationId: theirs.stay.id }, NOW));
    assert.throws(() => stayFolio(db, mine.user, theirs.stay.id, NOW));
  });

  test('A ROOM OF THEIRS CANNOT BE CLEANED OR TAKEN FROM MY DESK', () => {
    const mine = hotel('u-mine2');
    const theirs = hotel('u-theirs2');
    const theirRoom = roomUnits(db, theirs.hostId, theirs.propertyId)[0]!;

    assert.throws(() => stayHousekeeping(db, mine.user, { unitId: theirRoom.id, state: 'cleaning' }, NOW));
    assert.throws(() => stayAssignRoom(db, mine.user,
      { reservationId: mine.stay.id, unitId: theirRoom.id }, NOW));
  });

  test('my board, my ledger and my guest book hold only mine', () => {
    const mine = hotel('u-mine3');
    const theirs = hotel('u-theirs3');

    assert.equal(stayLedger(db, mine.user, NOW).entries
      .filter((e) => e.reservationId === theirs.stay.id).length, 0);
    assert.equal(stayGuests(db, mine.user, undefined, NOW).guests.length, 1,
      'one guest, mine - not theirs as well');
    assert.equal(stayBoard(db, mine.user, undefined, NOW).board.length, 4, 'four rooms, not eight');
  });

  test('a traveller is refused the whole desk', () => {
    const user = account('u-tourist', 'traveller');
    for (const call of [
      () => stayFrontDesk(db, user, undefined, NOW),
      () => stayBoard(db, user, undefined, NOW),
      () => stayDashboard(db, user, undefined, NOW),
      () => stayGuests(db, user, undefined, NOW),
    ]) {
      assert.throws(call, (err: unknown) => {
        assert.ok(err instanceof StayDeskRefused);
        assert.equal(err.status, 403);
        return true;
      });
    }
  });
});
