/**
 * Which guest is in which room, and what each room is doing today.
 *
 * WHY THIS FILE EXISTS. A reservation used to carry `room_number` as free
 * text somebody typed at the desk. Nothing checked it against the rooms the
 * property had listed, so 301 could be written on two bookings for the same
 * night and the system would agree with both. The calendar could only ever
 * say "three Standards left tonight"; it could not say which three, which is
 * the question a desk actually asks.
 *
 * ONE RULE FOR WHAT A ROOM IS DOING, used by the board, the grid, the
 * housekeeping queue and the assignment guard alike. The last time this
 * codebase let two readers answer "is it free?" their own way, rooms were
 * sold twice - see the header of accommodation-availability.ts, which exists
 * for the same reason one level up. `occupantOn` below is that rule here.
 *
 * ASSIGNMENT IS OPTIONAL, AND STAYS OPTIONAL. Availability is still counted
 * against the room type's `total_rooms`, exactly as before. A property that
 * never lists a room number books exactly as it did. What listing them buys
 * is a desk that can put Khun A in 101 and have everything else agree.
 */

import { randomUUID } from 'node:crypto';
import { isCalendarDate } from '@chivago/core';
import { row, rows, transact, type DB } from './db.ts';
import { InvalidAccommodation } from './accommodation-service.ts';

/**
 * What a room is doing on one date.
 *
 * `maintenance` and `cleaning` are stored on the room; `occupied` and
 * `reserved` are derived from the bookings that hold it. Storing the derived
 * two would mean a checkout having to remember to clear them, and the first
 * forgotten clear is a room that can never be sold again.
 */
export type RoomState = 'available' | 'reserved' | 'occupied' | 'cleaning' | 'maintenance';

export interface RoomUnitView {
  id: string;
  roomNumber: string;
  floor: string;
  roomTypeId: string;
  roomTypeName: string;
  /** The operator's decision: in service, or out for repair. */
  status: 'active' | 'out_of_service';
  /** Housekeeping's answer: made up, or waiting to be. */
  housekeeping: 'ready' | 'cleaning';
  note: string;
}

/** The booking holding a room on a given night, as a board needs to show it. */
export interface RoomOccupancy {
  reservationId: string;
  reference: string;
  guestName: string;
  checkInDate: string;
  checkOutDate: string;
  status: string;
}

export interface RoomBoardEntry {
  unit: RoomUnitView;
  state: RoomState;
  guest: RoomOccupancy | null;
}

interface UnitRow {
  id: string; room_number: string; floor: string; room_type_id: string; room_type_name: string;
  status: 'active' | 'out_of_service'; housekeeping: 'ready' | 'cleaning'; note: string;
}

interface HoldRow {
  room_unit_id: string; id: string; reference: string; guest_name: string;
  check_in_date: string; check_out_date: string; status: string;
}

const UNIT_SELECT = `SELECT u.id,u.room_number,u.floor,u.room_type_id,rt.name room_type_name,
    u.status,u.housekeeping,u.note
  FROM accommodation_room_units u
  JOIN accommodation_room_types rt ON rt.id=u.room_type_id`;

const unitFrom = (record: UnitRow): RoomUnitView => ({
  id: record.id,
  roomNumber: record.room_number,
  floor: record.floor,
  roomTypeId: record.room_type_id,
  roomTypeName: record.room_type_name,
  status: record.status,
  housekeeping: record.housekeeping,
  note: record.note,
});

/**
 * Natural order, so 9 comes before 10 and A-2 before A-10. The same comparison
 * `roomUnits` uses; a hotel reading two lists of its own rooms should not find
 * them in two different orders.
 */
const byRoomNumber = (a: RoomUnitView, b: RoomUnitView): number =>
  a.roomNumber.localeCompare(b.roomNumber, 'en', { numeric: true, sensitivity: 'base' });

/**
 * The statuses that hold a room.
 *
 * `checked_out` and `no_show` are in the list because the night was spent
 * either way: the guest slept in it, or the hotel held it empty and lost it.
 * Letting either come back as a free night would offer a room that was
 * already paid for or already wasted. This is the same rule availabilityFor
 * applies to the room-type count, and it has to be the same rule or the two
 * views of one night disagree.
 */
const HOLDING = "('pending','confirmed','checked_in','checked_out','no_show')";

const ownedProperty = (db: DB, operatorId: string, propertyId: string): void => {
  const found = row(db.prepare('SELECT 1 FROM accommodation_properties WHERE id=? AND operator_id=?')
    .get(propertyId, operatorId));
  if (!found) throw new InvalidAccommodation('Property not found.');
};

/** Every booking holding a room of this property on any night in the span. */
const holdsAcross = (
  db: DB, propertyId: string, from: string, toExclusive: string, ignoreReservationId?: string,
): HoldRow[] => rows<HoldRow>(db.prepare(`SELECT rr.room_unit_id,r.id,r.reference,r.guest_name,
    r.check_in_date,r.check_out_date,r.status
  FROM accommodation_reservation_rooms rr
  JOIN accommodation_reservations r ON r.id=rr.reservation_id
  WHERE r.property_id=? AND r.status IN ${HOLDING}
    AND r.check_in_date<? AND r.check_out_date>? AND r.id IS NOT ?`)
  .all(propertyId, toExclusive, from, ignoreReservationId ?? null));

const spans = (hold: HoldRow, date: string): boolean =>
  hold.check_in_date <= date && hold.check_out_date > date;

/** The one rule. What a room is doing on `date`, given who holds it. */
const stateOf = (unit: RoomUnitView, occupant: RoomOccupancy | null): RoomState => {
  if (unit.status === 'out_of_service') return 'maintenance';
  if (occupant) {
    return occupant.status === 'pending' || occupant.status === 'confirmed' ? 'reserved' : 'occupied';
  }
  return unit.housekeeping === 'cleaning' ? 'cleaning' : 'available';
};

const occupancyFrom = (hold: HoldRow): RoomOccupancy => ({
  reservationId: hold.id,
  reference: hold.reference,
  guestName: hold.guest_name,
  checkInDate: hold.check_in_date,
  checkOutDate: hold.check_out_date,
  status: hold.status,
});

const nextDay = (date: string): string =>
  new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/**
 * Every room of a property, and what each is doing on one date.
 *
 * This is the "Rooms" screen a desk looks at in the morning: 101 occupied,
 * 102 waiting for housekeeping, 103 out for repair, 201 free.
 */
export function roomBoard(
  db: DB, operatorId: string, propertyId: string, date: string,
): RoomBoardEntry[] {
  ownedProperty(db, operatorId, propertyId);
  if (!isCalendarDate(date)) throw new InvalidAccommodation('Choose a valid date.');
  const units = rows<UnitRow>(db.prepare(`${UNIT_SELECT} WHERE u.property_id=?`).all(propertyId))
    .map(unitFrom).sort(byRoomNumber);
  const held = holdsAcross(db, propertyId, date, nextDay(date));
  return units.map((unit) => {
    const hold = held.find((item) => item.room_unit_id === unit.id && spans(item, date)) ?? null;
    const guest = hold ? occupancyFrom(hold) : null;
    return { unit, state: stateOf(unit, guest), guest };
  });
}

export interface RoomCalendarCell {
  date: string;
  state: RoomState;
  reservationId: string | null;
  guestName: string;
  /** True on the guest's arrival night, so a grid can draw the start of a bar. */
  arrival: boolean;
}

export interface RoomCalendarRow {
  unit: RoomUnitView;
  days: RoomCalendarCell[];
}

export interface RoomCalendar {
  from: string;
  /** Exclusive, like every other date span in this codebase. */
  to: string;
  dates: string[];
  rooms: RoomCalendarRow[];
}

/**
 * The grid: rooms down the side, nights across the top.
 *
 * ONE QUERY FOR THE WHOLE SPAN rather than one per night. The room-type
 * calendar learnt this the expensive way - a fourteen-day view of a forty-room
 * hotel is 560 cells, and a query per cell made the page unusable on the
 * island's connection.
 */
export function roomCalendar(
  db: DB, operatorId: string, propertyId: string, from: string, nights = 14,
): RoomCalendar {
  ownedProperty(db, operatorId, propertyId);
  if (!isCalendarDate(from)) throw new InvalidAccommodation('Choose a valid start date.');
  const span = Math.min(60, Math.max(1, Math.trunc(nights) || 14));
  const dates: string[] = [];
  for (let i = 0, date = from; i < span; i += 1, date = nextDay(date)) dates.push(date);
  const to = nextDay(dates[dates.length - 1]!);

  const units = rows<UnitRow>(db.prepare(`${UNIT_SELECT} WHERE u.property_id=?`).all(propertyId))
    .map(unitFrom).sort(byRoomNumber);
  const held = holdsAcross(db, propertyId, from, to);

  return {
    from,
    to,
    dates,
    rooms: units.map((unit) => ({
      unit,
      days: dates.map((date) => {
        const hold = held.find((item) => item.room_unit_id === unit.id && spans(item, date)) ?? null;
        const guest = hold ? occupancyFrom(hold) : null;
        return {
          date,
          state: stateOf(unit, guest),
          reservationId: guest?.reservationId ?? null,
          guestName: guest?.guestName ?? '',
          arrival: Boolean(hold && hold.check_in_date === date),
        };
      }),
    })),
  };
}

/**
 * Rooms of the right type that are free for every night of a stay.
 *
 * Every night, not just the first: a room free on the 3rd and taken on the 4th
 * is no use to somebody staying both, and offering it is how a desk ends up
 * moving a guest mid-stay.
 */
export function freeRoomsFor(
  db: DB, propertyId: string, roomTypeId: string, from: string, toExclusive: string,
  ignoreReservationId?: string,
): RoomUnitView[] {
  if (!isCalendarDate(from) || !isCalendarDate(toExclusive) || toExclusive <= from) {
    throw new InvalidAccommodation('Choose valid dates.');
  }
  const units = rows<UnitRow>(db.prepare(
    `${UNIT_SELECT} WHERE u.property_id=? AND u.room_type_id=? AND u.status='active'`,
  ).all(propertyId, roomTypeId)).map(unitFrom).sort(byRoomNumber);
  const held = holdsAcross(db, propertyId, from, toExclusive, ignoreReservationId);
  const busy = new Set(held.map((item) => item.room_unit_id));
  return units.filter((unit) => !busy.has(unit.id));
}

/** The rooms a booking holds, in room order. */
export function roomsOf(db: DB, reservationId: string): RoomUnitView[] {
  return rows<UnitRow>(db.prepare(`${UNIT_SELECT}
    JOIN accommodation_reservation_rooms rr ON rr.room_unit_id=u.id
    WHERE rr.reservation_id=?`).all(reservationId)).map(unitFrom).sort(byRoomNumber);
}

/**
 * The same, for a screenful of bookings, in one query.
 *
 * The desk list draws forty rows on a busy morning and each one wants to show
 * its room number. Calling `roomsOf` per row is forty round trips for a
 * question one query answers. One JSON parameter rather than one per id, for
 * the reason given at `paymentStatesFor`.
 */
export function roomsForMany(
  db: DB, reservationIds: readonly string[],
): Map<string, RoomUnitView[]> {
  const held = new Map<string, RoomUnitView[]>();
  for (const id of reservationIds) held.set(id, []);
  if (!reservationIds.length) return held;
  const found = rows<UnitRow & { reservation_id: string }>(db.prepare(
    `SELECT rr.reservation_id,u.id,u.room_number,u.floor,u.room_type_id,rt.name room_type_name,
        u.status,u.housekeeping,u.note
      FROM accommodation_room_units u
      JOIN accommodation_room_types rt ON rt.id=u.room_type_id
      JOIN accommodation_reservation_rooms rr ON rr.room_unit_id=u.id
      WHERE rr.reservation_id IN (SELECT value FROM json_each(?))`,
  ).all(JSON.stringify(reservationIds)));
  for (const record of found) {
    held.get(record.reservation_id)?.push(unitFrom(record));
  }
  for (const list of held.values()) list.sort(byRoomNumber);
  return held;
}

interface ReservationRow {
  id: string; property_id: string; room_type_id: string; check_in_date: string;
  check_out_date: string; rooms: number; status: string;
}

const reservationFor = (db: DB, operatorId: string, reservationId: string): ReservationRow => {
  const found = row<ReservationRow>(db.prepare(`SELECT r.id,r.property_id,r.room_type_id,
      r.check_in_date,r.check_out_date,r.rooms,r.status
    FROM accommodation_reservations r
    JOIN accommodation_properties p ON p.id=r.property_id
    WHERE r.id=? AND p.operator_id=?`).get(reservationId, operatorId));
  if (!found) throw new InvalidAccommodation('Reservation not found.');
  return found;
};

/**
 * Keep `room_number` showing what the assignment says.
 *
 * The field predates this table and is read in a dozen places - the desk list,
 * the guest's booking, the ledger. Rather than change all of them at once and
 * get one wrong, the assignment writes through to it, so the old readers keep
 * working and cannot disagree with the new one.
 */
const writeThrough = (db: DB, reservationId: string, now: Date): void => {
  const numbers = roomsOf(db, reservationId).map((unit) => unit.roomNumber).join(', ');
  db.prepare('UPDATE accommodation_reservations SET room_number=?,updated_at=? WHERE id=?')
    .run(numbers.slice(0, 80), now.toISOString(), reservationId);
};

/**
 * Put a booking in a room.
 *
 * Refuses a room already held for any night of the stay, which is the whole
 * point of the table: this is the check that `room_number` as free text could
 * never make. Refuses more rooms than the booking is for, too - a booking of
 * one room holding three is a counting error somewhere upstream, and silently
 * allowing it would make the grid lie about how full the hotel is.
 */
export function assignRoom(
  db: DB, operatorId: string, reservationId: string, unitId: string, now = new Date(),
): RoomUnitView[] {
  return transact(db, () => {
    const booking = reservationFor(db, operatorId, reservationId);
    if (booking.status === 'cancelled') throw new InvalidAccommodation('That booking was cancelled.');
    const unit = row<UnitRow>(db.prepare(`${UNIT_SELECT} WHERE u.id=? AND u.property_id=?`)
      .get(unitId, booking.property_id));
    if (!unit) throw new InvalidAccommodation('That room is not on this property.');
    if (unit.status === 'out_of_service') {
      throw new InvalidAccommodation(`Room ${unit.room_number} is out of service.`);
    }
    if (unit.room_type_id !== booking.room_type_id) {
      throw new InvalidAccommodation(
        `Room ${unit.room_number} is a ${unit.room_type_name}, which is not what was booked.`,
      );
    }

    const already = roomsOf(db, reservationId);
    if (already.some((held) => held.id === unitId)) return already;
    if (already.length >= booking.rooms) {
      throw new InvalidAccommodation(
        `That booking is for ${booking.rooms} room${booking.rooms === 1 ? '' : 's'} and already has them.`,
      );
    }

    const clash = holdsAcross(
      db, booking.property_id, booking.check_in_date, booking.check_out_date, reservationId,
    ).find((item) => item.room_unit_id === unitId);
    if (clash) {
      throw new InvalidAccommodation(
        `Room ${unit.room_number} is taken by booking ${clash.reference} from ${clash.check_in_date} to ${clash.check_out_date}.`,
      );
    }

    db.prepare(`INSERT INTO accommodation_reservation_rooms (id,reservation_id,room_unit_id,assigned_at)
      VALUES (?,?,?,?)`).run(randomUUID(), reservationId, unitId, now.toISOString());
    writeThrough(db, reservationId, now);
    return roomsOf(db, reservationId);
  });
}

/** Take a booking back out of a room, for a desk that picked the wrong one. */
export function unassignRoom(
  db: DB, operatorId: string, reservationId: string, unitId: string, now = new Date(),
): RoomUnitView[] {
  return transact(db, () => {
    reservationFor(db, operatorId, reservationId);
    db.prepare('DELETE FROM accommodation_reservation_rooms WHERE reservation_id=? AND room_unit_id=?')
      .run(reservationId, unitId);
    writeThrough(db, reservationId, now);
    return roomsOf(db, reservationId);
  });
}

/**
 * Give a booking the first free rooms of its type.
 *
 * What a desk wants nine times out of ten: the guest does not care which
 * Standard, only that there is one. Returns what it could find rather than
 * refusing when it cannot fill the whole booking, because half an assignment
 * is useful and a desk can finish it by hand.
 */
export function autoAssignRooms(
  db: DB, operatorId: string, reservationId: string, now = new Date(),
): RoomUnitView[] {
  const booking = reservationFor(db, operatorId, reservationId);
  let held = roomsOf(db, reservationId);
  const free = freeRoomsFor(
    db, booking.property_id, booking.room_type_id,
    booking.check_in_date, booking.check_out_date, reservationId,
  ).filter((unit) => !held.some((item) => item.id === unit.id));
  for (const unit of free) {
    if (held.length >= booking.rooms) break;
    held = assignRoom(db, operatorId, reservationId, unit.id, now);
  }
  return held;
}

/**
 * Housekeeping's half of the room's state.
 *
 * Deliberately separate from `status`: a room can be both dirty and out for
 * repair, and a checkout clearing a maintenance flag because it only had one
 * field to write would put a broken room back on sale.
 */
export function setHousekeeping(
  db: DB, operatorId: string, propertyId: string, unitId: string,
  state: 'ready' | 'cleaning',
): RoomUnitView {
  ownedProperty(db, operatorId, propertyId);
  const unit = row<UnitRow>(db.prepare(`${UNIT_SELECT} WHERE u.id=? AND u.property_id=?`)
    .get(unitId, propertyId));
  if (!unit) throw new InvalidAccommodation('That room is not on this property.');
  db.prepare('UPDATE accommodation_room_units SET housekeeping=? WHERE id=?').run(state, unitId);
  return unitFrom({ ...unit, housekeeping: state });
}

/** Mark every room a departing booking held as needing housekeeping. */
export function markForCleaning(db: DB, reservationId: string): void {
  db.prepare(`UPDATE accommodation_room_units SET housekeeping='cleaning'
    WHERE id IN (SELECT room_unit_id FROM accommodation_reservation_rooms WHERE reservation_id=?)
      AND status='active'`).run(reservationId);
}

/** The rooms waiting for housekeeping, and whether somebody arrives into one today. */
export interface HousekeepingTask {
  unit: RoomUnitView;
  /** The booking arriving into this room today, if any. Clean these first. */
  arrivingToday: RoomOccupancy | null;
}

export function housekeepingQueue(
  db: DB, operatorId: string, propertyId: string, date: string,
): HousekeepingTask[] {
  const board = roomBoard(db, operatorId, propertyId, date);
  const arrivals = holdsAcross(db, propertyId, date, nextDay(date))
    .filter((item) => item.check_in_date === date);
  return board
    .filter((entry) => entry.unit.housekeeping === 'cleaning')
    .map((entry) => {
      const arriving = arrivals.find((item) => item.room_unit_id === entry.unit.id) ?? null;
      return { unit: entry.unit, arrivingToday: arriving ? occupancyFrom(arriving) : null };
    })
    .sort((a, b) => Number(Boolean(b.arrivingToday)) - Number(Boolean(a.arrivingToday)));
}
