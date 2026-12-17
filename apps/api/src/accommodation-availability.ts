/**
 * How many rooms are free, answered in one place.
 *
 * THIS FILE EXISTS BECAUSE THE ANSWER USED TO DEPEND ON WHO ASKED.
 *
 * The operator's calendar counted the reservations typed at the desk but not
 * the `rooms_booked` an OTA feed would write. The traveller-facing room list
 * counted `rooms_booked` and *not* the desk's reservations, so an operator
 * could write five stays into the console and the public page would still
 * offer every room. The inquiry flow counted neither: a stay confirmed in the
 * app wrote a `bookings` row and nothing else, so it blocked nothing at all.
 *
 * Three readers, three different answers, and a room sold twice is a real
 * guest standing in a lobby. So availability is computed here and only here,
 * and every caller takes the same numbers.
 *
 * TWO NUMBERS, NOT ONE, because the two questions are genuinely different:
 *
 *   physical  - can a body be put in a bed? Counted against the physical room
 *               count. This is what the front desk needs when it writes a
 *               walk-in into a night that was never opened for online sale.
 *   sellable  - may this room be sold online right now? Counted against
 *               `rooms_for_sale`, which is zero on a date the operator never
 *               opened, and zero on a date they stopped selling.
 *
 * Collapsing them would mean either refusing a walk-in the hotel can house,
 * or selling a night the operator deliberately held back. Both have happened
 * to this codebase in one direction or the other; keeping both is cheaper
 * than choosing wrong.
 */

import { islandDateKey } from '@chivago/core';
import { row, rows, type DB } from './db.ts';

/** The longest stay anybody may write, at the desk or in the app. */
export const MAX_STAY_NIGHTS = 60;

export const nightsBetween = (checkIn: string, checkOut: string): number =>
  Math.round((Date.parse(`${checkOut}T00:00:00Z`) - Date.parse(`${checkIn}T00:00:00Z`)) / 86_400_000);

/** One night, for one room type. */
export interface DayAvailability {
  date: string;
  /** Rooms that exist, less the ones out of service. */
  totalRooms: number;
  /** What the operator opened for online sale. 0 when the night has no inventory row. */
  roomsForSale: number;
  /** Whether the operator has ever opened this night. */
  hasInventory: boolean;
  /** Rooms held by a reservation that is live (confirmed, checked in, or checked out). */
  reserved: number;
  /** Rooms held by a payment window that has not expired. */
  held: number;
  /** Rooms an external channel reported sold. Nothing writes this yet. */
  channelBooked: number;
  /** Rooms the operator took out of service. */
  closed: number;
  stopSell: boolean;
  minStay: number;
  maxStay: number | null;
  closedToArrival: boolean;
  closedToDeparture: boolean;
  /** Rooms that could physically take a guest. */
  physical: number;
  /** Rooms that may be sold online tonight. */
  sellable: number;
}

export interface AvailabilityOptions {
  /** Treat this hold as though it did not exist - it is the one being paid for. */
  ignoreHoldId?: string;
  /** Treat this reservation as though it did not exist - it is the one being edited. */
  ignoreReservationId?: string;
  now?: Date;
}

const nights = (from: string, toExclusive: string): string[] => {
  const dates: string[] = [];
  const end = Date.parse(`${toExclusive}T00:00:00Z`);
  for (let value = Date.parse(`${from}T00:00:00Z`); value < end; value += 86_400_000) {
    dates.push(new Date(value).toISOString().slice(0, 10));
  }
  return dates;
};

/**
 * `total_rooms` LESS THE ROOMS OUT OF SERVICE, as SQL over a room type `rt`.
 *
 * `total_rooms` is how many rooms exist. Taking one out of service used to
 * rewrite that number, which lost it: thirty rooms of which five had been
 * numbered became four the moment one needed a plumber, and the last room of
 * a type could not be closed at all because the column may not be zero. So
 * the two facts are kept apart and subtracted here, wherever they are read.
 */
export const USABLE_ROOMS_SQL = `MAX(0, rt.total_rooms - (SELECT COUNT(*) FROM accommodation_room_units u
    WHERE u.room_type_id=rt.id AND u.status='out_of_service'))`;

/** How many rooms of this type could take a guest, before any booking is counted. */
export const usableRooms = (db: DB, roomTypeId: string): number =>
  row<{ n: number }>(db.prepare(
    `SELECT ${USABLE_ROOMS_SQL} n FROM accommodation_room_types rt WHERE rt.id=?`,
  ).get(roomTypeId))?.n ?? 0;

/**
 * Every night from `from` up to but not including `toExclusive`.
 *
 * Half-open on purpose: a stay from the 3rd to the 5th occupies the 3rd and
 * the 4th, and the room is free again on the 5th for somebody checking in
 * that afternoon. Every query below uses `check_in_date <= night` with
 * `check_out_date > night`, which is the same rule written in SQL.
 */
export function availabilityFor(
  db: DB,
  roomTypeId: string,
  from: string,
  toExclusive: string,
  options: AvailabilityOptions = {},
): DayAvailability[] {
  const dates = nights(from, toExclusive);
  if (!dates.length) return [];

  const totalRooms = usableRooms(db, roomTypeId);
  const last = dates[dates.length - 1]!;

  const inventory = new Map(rows<{
    stay_date: string; rooms_for_sale: number; rooms_booked: number; rooms_closed: number;
    stop_sell: number; min_stay: number; max_stay: number | null;
    closed_to_arrival: number; closed_to_departure: number;
  }>(db.prepare(`SELECT stay_date,rooms_for_sale,rooms_booked,rooms_closed,stop_sell,min_stay,max_stay,
      closed_to_arrival,closed_to_departure
    FROM accommodation_inventory WHERE room_type_id=? AND stay_date>=? AND stay_date<=?`)
    .all(roomTypeId, from, last)).map((day) => [day.stay_date, day] as const));

  /*
    'checked_out' still occupies its nights. The guest has gone, but the nights
    they slept are spent and must never come back as availability - otherwise a
    calendar redrawn after checkout would offer last night's room.

    ONE QUERY FOR THE WHOLE SPAN, not one per night: this is called for 366-day
    rate loads as well as for a 14-day calendar, and a query per night turned
    the yearly view into seven hundred round trips.
  */
  /*
    'pending' and 'no_show' hold their nights too, and both were added after
    this query was first written. A pending booking is a room promised to
    somebody on the phone; selling it again while they transfer the deposit is
    exactly the double-sale this file exists to prevent. A no-show's nights
    were held empty and lost - giving them back would offer a room that was
    never free.
  */
  const overlapping = rows<{ rooms: number; check_in_date: string; check_out_date: string }>(
    db.prepare(`SELECT rooms,check_in_date,check_out_date FROM accommodation_reservations
      WHERE room_type_id=? AND status IN ('pending','confirmed','checked_in','checked_out','no_show')
        AND check_in_date<=? AND check_out_date>? AND id IS NOT ?`)
      .all(roomTypeId, last, from, options.ignoreReservationId ?? null),
  );

  const at = (options.now ?? new Date()).toISOString();
  const holds = rows<{ rooms: number; check_in_date: string; check_out_date: string }>(
    db.prepare(`SELECT rooms,check_in_date,check_out_date FROM accommodation_booking_holds
      WHERE room_type_id=? AND status='pending' AND expires_at>?
        AND check_in_date<=? AND check_out_date>? AND id IS NOT ?`)
      .all(roomTypeId, at, last, from, options.ignoreHoldId ?? null),
  );

  const spanning = (
    items: readonly { rooms: number; check_in_date: string; check_out_date: string }[],
    date: string,
  ): number => items.reduce(
    (sum, item) => (item.check_in_date <= date && item.check_out_date > date ? sum + item.rooms : sum),
    0,
  );

  return dates.map((date) => {
    const day = inventory.get(date);
    const takenByReservations = spanning(overlapping, date);
    const takenByHolds = spanning(holds, date);
    const channelBooked = day?.rooms_booked ?? 0;
    const closed = day?.rooms_closed ?? 0;
    const stopSell = Boolean(day?.stop_sell);
    const roomsForSale = day ? Math.min(day.rooms_for_sale, totalRooms) : 0;
    const spoken = takenByReservations + takenByHolds + channelBooked + closed;
    return {
      date,
      totalRooms,
      roomsForSale,
      hasInventory: Boolean(day),
      reserved: takenByReservations,
      held: takenByHolds,
      channelBooked,
      closed,
      stopSell,
      minStay: day?.min_stay ?? 1,
      maxStay: day?.max_stay ?? null,
      closedToArrival: Boolean(day?.closed_to_arrival),
      closedToDeparture: Boolean(day?.closed_to_departure),
      physical: Math.max(0, totalRooms - spoken),
      sellable: stopSell || !day ? 0 : Math.max(0, roomsForSale - spoken),
    };
  });
}

export interface ShortNight {
  date: string;
  /** Rooms already promised to somebody that night. */
  promised: number;
  /** Rooms there are to give them. */
  rooms: number;
}

/**
 * The first night, from today on, with more rooms promised than `rooms`.
 *
 * Every status that still needs a bed: a booking waiting on its deposit
 * counts, a guest already in the room counts, last month's full house does
 * not. Rooms sold on another channel are added to them, as they are above.
 */
export function firstShortNight(
  db: DB, roomTypeId: string, roomCount: number, now = new Date(),
): ShortNight | null {
  const today = islandDateKey(now);
  const promised = new Map(rows<{ stay_date: string; rooms_booked: number }>(db.prepare(
    'SELECT stay_date,rooms_booked FROM accommodation_inventory WHERE room_type_id=? AND stay_date>=? AND rooms_booked>0',
  ).all(roomTypeId, today)).map((day) => [day.stay_date, day.rooms_booked] as const));
  const stays = rows<{ check_in_date: string; check_out_date: string; rooms: number }>(db.prepare(`SELECT
    check_in_date,check_out_date,rooms FROM accommodation_reservations
    WHERE room_type_id=? AND status IN ('pending','confirmed','checked_in') AND check_out_date>?`)
    .all(roomTypeId, today));
  for (const stay of stays) {
    const from = stay.check_in_date < today ? today : stay.check_in_date;
    for (const date of nights(from, stay.check_out_date)) {
      promised.set(date, (promised.get(date) ?? 0) + stay.rooms);
    }
  }
  const short = [...promised].filter(([, count]) => count > roomCount)
    .sort(([a], [b]) => a.localeCompare(b))[0];
  return short ? { date: short[0], promised: short[1], rooms: roomCount } : null;
}

/** The fewest rooms free on any night of the stay - what a booking can take. */
export function sellableAcross(days: readonly DayAvailability[]): number {
  return days.length ? Math.min(...days.map((day) => day.sellable)) : 0;
}

/** The same, for a stay the front desk is writing by hand. */
export function physicalAcross(days: readonly DayAvailability[]): number {
  return days.length ? Math.min(...days.map((day) => day.physical)) : 0;
}

/**
 * Why a stay cannot be sold, or null when it can.
 *
 * Length-of-stay rules are read from the ARRIVAL night for arrival-side rules
 * and from every night for the stay-length rules, which is how a channel
 * manager reads them and what an operator setting "minimum 2 nights on Friday"
 * means: it restricts stays that *start* on the Friday.
 *
 * `departureClosed` is about the day AFTER the last night, which `days` does
 * not carry. It used to be read from the last night instead, so "no departures
 * on Sunday" refused the guests leaving on Monday. See `closedToDepartureOn`.
 */
export function stayRestriction(
  days: readonly DayAvailability[],
  departureClosed = false,
): 'no_inventory' | 'stay_restriction' | 'sold_out' | null {
  if (!days.length) return 'no_inventory';
  if (days.some((day) => !day.hasInventory)) return 'no_inventory';
  if (days[0]!.closedToArrival) return 'stay_restriction';
  if (departureClosed) return 'stay_restriction';
  const length = days.length;
  if (days.some((day) => day.minStay > length)) return 'stay_restriction';
  if (days.some((day) => day.maxStay !== null && day.maxStay < length)) return 'stay_restriction';
  return sellableAcross(days) > 0 ? null : 'sold_out';
}

/** Whether the operator lets nobody check out on this date. */
export const closedToDepartureOn = (db: DB, roomTypeId: string, date: string): boolean =>
  Boolean(row<{ closed_to_departure: number }>(db.prepare(
    'SELECT closed_to_departure FROM accommodation_inventory WHERE room_type_id=? AND stay_date=?',
  ).get(roomTypeId, date))?.closed_to_departure);
