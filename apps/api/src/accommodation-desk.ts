/**
 * The front desk: today's queue, checking guests in and out, and fixing a
 * booking that was written wrong.
 *
 * Separate from `accommodation-service.ts`, which is about building the
 * catalogue - the property, its rooms, its rates. This file is about the
 * morning: who is arriving, who is leaving, who is still in a room, and the
 * three or four corrections a desk makes every day.
 *
 * WHY A RESERVATION IS NEVER DELETED. Every state here is a transition on the
 * row: cancelled, checked in, checked out. A deleted booking takes its history
 * with it, and the commonest question at a desk - "what happened to the
 * Suriyawong booking?" - is exactly the one a delete makes unanswerable. The
 * calendar can be recomputed from transitions; it cannot be recomputed from
 * an absence.
 */

import { isCalendarDate, islandDateKey } from '@chivago/core';
import { row, rows, transact, type DB } from './db.ts';
import { availabilityFor, MAX_STAY_NIGHTS, nightsBetween } from './accommodation-availability.ts';
import { InvalidAccommodation } from './accommodation-service.ts';
import {
  assignRoom, autoAssignRooms, freeRoomsFor, markForCleaning, roomsForMany, roomsOf,
  type RoomUnitView,
} from './accommodation-rooms.ts';
import {
  paymentStatesFor, stateOf as paymentStateOf, type PaymentState,
} from './accommodation-ledger.ts';
/*
  Reading the ledger is one module and writing to it is another; this needs
  one thing from the writing side. editReservation will not cut a price below
  what has already been collected, and the collected figure lives there.
*/
import { paymentSummary } from './accommodation-payments.ts';

export type DeskState = 'arrival' | 'in_house' | 'departure' | 'stayover';

export interface DeskEntry {
  reservationId: string;
  reference: string;
  guestName: string;
  guestPhone: string;
  roomNumber: string;
  roomTypeId: string;
  roomTypeName: string;
  checkInDate: string;
  checkOutDate: string;
  adults: number;
  children: number;
  rooms: number;
  totalTHB: number | null;
  status: string;
  source: string;
  /** Where this guest is in today, which is not the same as the row's status. */
  state: DeskState;
  checkedInAt: string | null;
  checkedOutAt: string | null;
  note: string;
  /** The real rooms this booking holds, empty when none has been picked yet. */
  assignedRooms: RoomUnitView[];
  /** Of the price, what has actually been collected. */
  paidTHB: number;
  /** Paid in the app's demo, which is to say not paid. Shown so nobody is told otherwise. */
  demoTHB: number;
  /** Derived from the payments, never stored: see accommodation-ledger. */
  paymentState: PaymentState;
}

export interface DeskDay {
  date: string;
  arrivals: DeskEntry[];
  departures: DeskEntry[];
  inHouse: DeskEntry[];
  /** Arrivals who have not been checked in yet - the actual to-do list. */
  awaitingCheckIn: number;
  /** Guests whose departure date is today and who are still checked in. */
  awaitingCheckOut: number;
}

interface DeskRow {
  id: string; reference: string; guest_name: string; guest_phone: string; room_number: string;
  room_type_id: string; room_type_name: string; check_in_date: string; check_out_date: string;
  adults: number; children: number; rooms: number; total_thb: number | null;
  status: string; source: string; checked_in_at: string | null; checked_out_at: string | null;
  note: string; property_id: string;
}

const DESK_SELECT = `SELECT r.id,r.reference,r.guest_name,r.guest_phone,r.room_number,r.room_type_id,
    rt.name room_type_name,r.check_in_date,r.check_out_date,r.adults,r.children,r.rooms,r.total_thb,
    r.status,r.source,r.checked_in_at,r.checked_out_at,r.note,r.property_id
  FROM accommodation_reservations r
  JOIN accommodation_room_types rt ON rt.id=r.room_type_id`;

/** What a desk row needs beyond its own columns, fetched in batches by callers. */
interface DeskExtras {
  assignedRooms: RoomUnitView[];
  paidTHB: number;
  refundedTHB: number;
  demoTHB: number;
}

const NOTHING_PAID: DeskExtras = { assignedRooms: [], paidTHB: 0, refundedTHB: 0, demoTHB: 0 };

const entryFrom = (record: DeskRow, date: string, extras: DeskExtras = NOTHING_PAID): DeskEntry => ({
  assignedRooms: extras.assignedRooms,
  paidTHB: extras.paidTHB,
  demoTHB: extras.demoTHB,
  paymentState: paymentStateOf(record.total_thb, extras.paidTHB, extras.refundedTHB),
  reservationId: record.id,
  reference: record.reference,
  guestName: record.guest_name,
  guestPhone: record.guest_phone,
  roomNumber: record.room_number,
  roomTypeId: record.room_type_id,
  roomTypeName: record.room_type_name,
  checkInDate: record.check_in_date,
  checkOutDate: record.check_out_date,
  adults: record.adults,
  children: record.children,
  rooms: record.rooms,
  totalTHB: record.total_thb,
  status: record.status,
  source: record.source,
  state: record.check_out_date === date ? 'departure'
    : record.check_in_date === date ? 'arrival' : 'stayover',
  checkedInAt: record.checked_in_at,
  checkedOutAt: record.checked_out_at,
  note: record.note,
});

/** Rooms and money for a whole list of bookings, in two queries rather than 2N. */
const decorate = (db: DB, records: readonly DeskRow[], date: string): DeskEntry[] => {
  const ids = records.map((record) => record.id);
  const held = roomsForMany(db, ids);
  const money = paymentStatesFor(db, ids);
  return records.map((record) => entryFrom(record, date, {
    ...NOTHING_PAID, ...money.get(record.id), assignedRooms: held.get(record.id) ?? [],
  }));
};

/** The same for one booking, where a second query costs nothing. */
const decorateOne = (db: DB, record: DeskRow, date: string): DeskEntry =>
  decorate(db, [record], date)[0]!;

const ownedProperty = (db: DB, operatorId: string, propertyId: string): void => {
  const found = row(db.prepare('SELECT 1 FROM accommodation_properties WHERE id=? AND operator_id=?')
    .get(propertyId, operatorId));
  if (!found) throw new InvalidAccommodation('Property not found.');
};

/**
 * One day at the desk.
 *
 * `check_in_date <= date AND check_out_date >= date` on purpose, inclusive at
 * both ends: somebody checking out today is still the desk's problem this
 * morning even though they no longer occupy tonight.
 */
export function deskDay(db: DB, operatorId: string, propertyId: string, date: string): DeskDay {
  ownedProperty(db, operatorId, propertyId);
  if (!isCalendarDate(date)) throw new InvalidAccommodation('Choose a valid date.');
  /*
    'pending' is on the list because a booking waiting on a deposit is still
    somebody the desk expects through the door, and leaving it off meant the
    morning list quietly disagreed with the calendar about who was coming.
    'cancelled' and 'no_show' are not: both are people who will not arrive.
  */
  const records = rows<DeskRow>(db.prepare(`${DESK_SELECT}
    WHERE r.property_id=? AND r.status IN ('pending','confirmed','checked_in','checked_out')
      AND r.check_in_date<=? AND r.check_out_date>=?
    ORDER BY r.check_in_date, r.guest_name`).all(propertyId, date, date));

  const entries = decorate(db, records, date);
  const arrivals = entries.filter((entry) => entry.checkInDate === date);
  const departures = entries.filter((entry) => entry.checkOutDate === date);
  const inHouse = entries.filter((entry) => entry.checkInDate <= date && entry.checkOutDate > date);
  return {
    date,
    arrivals,
    departures,
    inHouse,
    awaitingCheckIn: arrivals.filter(
      (entry) => entry.status === 'confirmed' || entry.status === 'pending',
    ).length,
    awaitingCheckOut: departures.filter((entry) => entry.status === 'checked_in').length,
  };
}

const reservationFor = (db: DB, operatorId: string, reservationId: string): DeskRow => {
  const found = row<DeskRow>(db.prepare(`${DESK_SELECT}
    JOIN accommodation_properties p ON p.id=r.property_id
    WHERE r.id=? AND p.operator_id=?`).get(reservationId, operatorId));
  if (!found) throw new InvalidAccommodation('Reservation not found.');
  return found;
};

/**
 * The guest has arrived.
 *
 * A room number may be given here rather than at booking time, which is how a
 * small property actually works: the room is decided when somebody is standing
 * at the desk, not three weeks earlier.
 */
export function checkIn(
  db: DB, operatorId: string, reservationId: string, roomNumber = '', now = new Date(),
): DeskEntry {
  return transact(db, () => {
    const record = reservationFor(db, operatorId, reservationId);
    if (record.status === 'cancelled') throw new InvalidAccommodation('That booking was cancelled.');
    if (record.status === 'no_show') throw new InvalidAccommodation('That booking was marked a no-show.');
    if (record.status === 'checked_out') throw new InvalidAccommodation('That guest has already checked out.');
    const at = now.toISOString();
    if (record.status !== 'checked_in') {
      /*
        A pending booking checked in is confirmed by the act of the guest
        standing there, so the confirmation is stamped rather than demanded
        as a separate click nobody would understand the point of.
      */
      db.prepare(`UPDATE accommodation_reservations
        SET status='checked_in',checked_in_at=?,confirmed_at=COALESCE(confirmed_at,?),updated_at=?
        WHERE id=?`).run(at, at, at, reservationId);
    }

    /*
      A ROOM NUMBER TYPED HERE IS MATCHED TO A REAL ROOM WHERE THERE IS ONE.

      The field stays free text, because a property that never listed its
      rooms still has to be able to write "beach hut" on a booking. But if the
      number matches a room the property listed, the booking is put in that
      room properly - which is what makes the grid and the double-booking
      guard work for a desk that goes on typing exactly as it always did.
    */
    const number = String(roomNumber ?? '').trim().slice(0, 80);
    if (number) {
      const unit = row<{ id: string }>(db.prepare(
        'SELECT id FROM accommodation_room_units WHERE property_id=? AND room_number=?',
      ).get(record.property_id, number));
      if (unit) assignRoom(db, operatorId, reservationId, unit.id, now);
      else {
        db.prepare('UPDATE accommodation_reservations SET room_number=?,updated_at=? WHERE id=?')
          .run(number, at, reservationId);
      }
    } else if (!roomsOf(db, reservationId).length) {
      /* Nothing typed and nothing chosen: give them the first free room. */
      autoAssignRooms(db, operatorId, reservationId, now);
    }
    return decorateOne(db, reservationFor(db, operatorId, reservationId), record.check_in_date);
  });
}

/**
 * A booking that was only promised is now sold.
 *
 * Separate from check-in because they happen days apart: the deposit lands on
 * Tuesday and the guest arrives on Friday, and a desk needs to be able to say
 * so on Tuesday.
 */
export function confirmReservation(
  db: DB, operatorId: string, reservationId: string, now = new Date(),
): DeskEntry {
  const record = reservationFor(db, operatorId, reservationId);
  if (record.status !== 'pending') {
    throw new InvalidAccommodation('Only a pending booking can be confirmed.');
  }
  const at = now.toISOString();
  db.prepare(`UPDATE accommodation_reservations SET status='confirmed',confirmed_at=?,updated_at=?
    WHERE id=?`).run(at, at, reservationId);
  return decorateOne(db, reservationFor(db, operatorId, reservationId), record.check_in_date);
}

/**
 * The guest never came.
 *
 * NOT A CANCELLATION, though it was written as one before this existed. A
 * cancellation usually refunds and a no-show usually does not, and a month
 * later nobody could tell which of last month's cancellations had actually
 * been somebody failing to turn up. The nights stay spent either way: the
 * room was held empty and the hotel lost it.
 */
export function markNoShow(
  db: DB, operatorId: string, reservationId: string, now = new Date(),
): DeskEntry {
  return transact(db, () => {
    const record = reservationFor(db, operatorId, reservationId);
    if (record.status !== 'pending' && record.status !== 'confirmed') {
      throw new InvalidAccommodation('Only a booking that has not arrived can be a no-show.');
    }
    const at = now.toISOString();
    db.prepare(`UPDATE accommodation_reservations SET status='no_show',no_show_at=?,updated_at=?
      WHERE id=?`).run(at, at, reservationId);
    /* The room was made up for somebody who never used it; it is still clean. */
    return decorateOne(db, reservationFor(db, operatorId, reservationId), record.check_in_date);
  });
}

/** The guest has gone. The nights they slept stay spent; see availabilityFor. */
export function checkOut(db: DB, operatorId: string, reservationId: string, now = new Date()): DeskEntry {
  return transact(db, () => {
    const record = reservationFor(db, operatorId, reservationId);
    if (record.status === 'cancelled') throw new InvalidAccommodation('That booking was cancelled.');
    if (record.status === 'no_show') throw new InvalidAccommodation('That booking was marked a no-show.');
    if (record.status === 'pending' || record.status === 'confirmed') {
      throw new InvalidAccommodation('Check the guest in before checking them out.');
    }
    if (record.status !== 'checked_out') {
      const at = now.toISOString();
      db.prepare(`UPDATE accommodation_reservations SET status='checked_out',checked_out_at=?,updated_at=?
        WHERE id=?`).run(at, at, reservationId);
      /*
        The room the guest left is dirty. Nobody has to remember to say so,
        because the one moment it reliably becomes true is this one, and a
        housekeeping list that depends on somebody remembering is a list that
        is wrong by ten o'clock.
      */
      markForCleaning(db, reservationId);
    }
    return decorateOne(db, reservationFor(db, operatorId, reservationId), record.check_out_date);
  });
}

/** Undo a check-in made by mistake. The commonest correction at a desk. */
export function undoCheckIn(db: DB, operatorId: string, reservationId: string, now = new Date()): DeskEntry {
  const record = reservationFor(db, operatorId, reservationId);
  if (record.status !== 'checked_in') {
    throw new InvalidAccommodation('That booking is not checked in.');
  }
  const at = now.toISOString();
  db.prepare(`UPDATE accommodation_reservations SET status='confirmed',checked_in_at=NULL,updated_at=?
    WHERE id=?`).run(at, reservationId);
  return decorateOne(db, reservationFor(db, operatorId, reservationId), record.check_in_date);
}

export interface ReservationEdit {
  guestName?: unknown;
  guestPhone?: unknown;
  roomNumber?: unknown;
  checkInDate?: unknown;
  checkOutDate?: unknown;
  rooms?: unknown;
  adults?: unknown;
  children?: unknown;
  note?: unknown;
  /**
   * What the stay costs, in whole baht. Leave it out to keep what is there.
   *
   * A booking written at the desk - a walk-in, a phone call - was created with
   * no price at all, because createReservation never took one. That made the
   * folio permanently empty for exactly the bookings a desk takes money for:
   * nothing was owed, so nothing could be recorded as paid, so a hotel could
   * not tell which of its walk-ins had settled. The price belongs on the
   * booking, and this is where a booking is corrected.
   */
  totalTHB?: unknown;
}

/**
 * Fix a booking that was written wrong.
 *
 * Moving the dates or the room count re-checks availability WITH THIS BOOKING
 * EXCLUDED, so shortening a stay or keeping the same nights never collides
 * with the booking's own rooms - which is what a naive check does, and why
 * editing used not to exist at all.
 *
 * The room type is deliberately not editable: moving a guest to a different
 * kind of room changes what was sold and what it costs, and the honest version
 * of that is a cancellation and a new booking, which keeps both facts.
 */
export function editReservation(
  db: DB, operatorId: string, reservationId: string, edit: ReservationEdit, now = new Date(),
): DeskEntry {
  return transact(db, () => {
    const record = reservationFor(db, operatorId, reservationId);
    if (record.status === 'cancelled') throw new InvalidAccommodation('That booking was cancelled.');
    if (record.status === 'checked_out') throw new InvalidAccommodation('That stay is finished.');

    const str = (value: unknown, fallback: string, max: number): string =>
      value === undefined ? fallback : String(value ?? '').trim().slice(0, max);
    const num = (value: unknown, fallback: number, label: string, min: number): number => {
      if (value === undefined || value === '') return fallback;
      const parsed = Number(value);
      if (!Number.isInteger(parsed) || parsed < min) {
        throw new InvalidAccommodation(`${label} must be a whole number of at least ${min}.`);
      }
      return parsed;
    };

    const guestName = str(edit.guestName, record.guest_name, 160);
    if (guestName.length < 2) throw new InvalidAccommodation('Enter the guest name.');
    const checkInDate = str(edit.checkInDate, record.check_in_date, 10);
    const checkOutDate = str(edit.checkOutDate, record.check_out_date, 10);
    if (!isCalendarDate(checkInDate) || !isCalendarDate(checkOutDate) || checkOutDate <= checkInDate) {
      throw new InvalidAccommodation('Choose valid check-in and check-out dates.');
    }
    if (nightsBetween(checkInDate, checkOutDate) > MAX_STAY_NIGHTS) {
      throw new InvalidAccommodation(`A stay may cover at most ${MAX_STAY_NIGHTS} nights.`);
    }
    const roomsWanted = num(edit.rooms, record.rooms, 'Rooms', 1);
    const adults = num(edit.adults, record.adults, 'Adults', 1);
    const children = num(edit.children, record.children, 'Children', 0);

    const moved = checkInDate !== record.check_in_date || checkOutDate !== record.check_out_date;
    if (moved || roomsWanted !== record.rooms) {
      const nightly = availabilityFor(db, record.room_type_id, checkInDate, checkOutDate, {
        ignoreReservationId: reservationId, now,
      });
      const full = nightly.find((day) => day.physical < roomsWanted);
      if (full) {
        throw new InvalidAccommodation(
          `Not enough physical rooms on ${full.date}. ${full.physical} free, ${roomsWanted} requested.`,
        );
      }
    }
    if (record.status === 'checked_in' && checkInDate !== record.check_in_date) {
      throw new InvalidAccommodation('That guest has already arrived; their check-in date cannot move.');
    }

    /*
      MOVING THE DATES CAN COLLIDE WITH THE ROOM THE GUEST IS ALREADY IN.

      Extending a stay by two nights is the ordinary case, and the room is
      usually free for them - but when it is not, the honest answer is to say
      who has it rather than to move the booking and leave two guests holding
      301 on Thursday. The desk then moves them to another room, or shortens
      the other booking, both of which are decisions a person has to make.
    */
    if (moved) {
      for (const unit of roomsOf(db, reservationId)) {
        const clash = freeRoomsFor(
          db, record.property_id, record.room_type_id, checkInDate, checkOutDate, reservationId,
        ).some((free) => free.id === unit.id);
        if (!clash) {
          throw new InvalidAccommodation(
            `Room ${unit.roomNumber} is not free for those dates. Move this guest to another room first.`,
          );
        }
      }
    }

    /*
      The price may be left alone, set, or cleared with an empty string - but
      it may not be dropped below what has already been collected. That would
      turn a settled booking into one showing a credit, and the honest fix for
      an overpayment is a recorded refund, not a quietly rewritten price.
    */
    let totalTHB = record.total_thb;
    if (edit.totalTHB !== undefined) {
      if (edit.totalTHB === '' || edit.totalTHB === null) {
        totalTHB = null;
      } else {
        const asked = Number(edit.totalTHB);
        if (!Number.isInteger(asked) || asked < 0) {
          throw new InvalidAccommodation('The price is a whole number of baht, or left empty.');
        }
        const collected = paymentSummary(db, operatorId, reservationId).paidTHB;
        if (asked < collected) {
          throw new InvalidAccommodation(
            `${collected} baht has already been collected. Record a refund before lowering the price.`,
          );
        }
        totalTHB = asked;
      }
    }

    const at = now.toISOString();
    db.prepare(`UPDATE accommodation_reservations SET guest_name=?,guest_phone=?,room_number=?,
      check_in_date=?,check_out_date=?,rooms=?,adults=?,children=?,note=?,total_thb=?,updated_at=?
      WHERE id=?`).run(
      guestName, str(edit.guestPhone, record.guest_phone, 60), str(edit.roomNumber, record.room_number, 80),
      checkInDate, checkOutDate, roomsWanted, adults, children,
      str(edit.note, record.note, 1000), totalTHB, at, reservationId,
    );
    return decorateOne(db, reservationFor(db, operatorId, reservationId), checkInDate);
  });
}

/** Every booking for a property, newest arrivals last, for the history view. */
export function reservationLedger(
  db: DB, operatorId: string, propertyId: string, limit = 200,
): DeskEntry[] {
  ownedProperty(db, operatorId, propertyId);
  const today = islandDateKey(new Date());
  const records = rows<DeskRow>(db.prepare(`${DESK_SELECT}
    WHERE r.property_id=?
    ORDER BY CASE r.status WHEN 'cancelled' THEN 1 ELSE 0 END, r.check_in_date DESC, r.created_at DESC
    LIMIT ?`).all(propertyId, Math.min(1000, Math.max(1, Math.trunc(limit) || 200))));
  return decorate(db, records, today);
}
