/**
 * What the hotel sold, and what it was paid.
 *
 * TWO NUMBERS THAT ARE ALWAYS CONFUSED, kept apart here on purpose:
 *
 *   revenue    - what the stays in this period are worth. Earned whether or
 *                not the money has arrived.
 *   collected  - what is actually in hand. What a small operator means when
 *                they ask how the month went, and the only one of the two a
 *                bank statement agrees with.
 *
 * A property with four unpaid bookings has revenue and no money, and a report
 * that showed one figure would be lying to somebody. Both are here, beside
 * `outstandingTHB`: what is still owed, booking by booking, which is the list
 * of people to telephone.
 *
 * REVENUE IS SPREAD ACROSS THE NIGHTS, not counted on the arrival date. A
 * five-night stay over a month boundary belongs partly to each month, and
 * putting all of it in the month the guest arrived makes a quiet season look
 * like a good one and the next month look like a disaster. Division is
 * integer and the remainder goes on the first night, so the nightly shares
 * always add back to the price exactly.
 */

import { isCalendarDate } from '@chivago/core';
import { rows, type DB } from './db.ts';
import { USABLE_ROOMS_SQL } from './accommodation-availability.ts';
import { InvalidAccommodation } from './accommodation-service.ts';
import { paymentStatesFor } from './accommodation-ledger.ts';

export interface NightStat {
  date: string;
  /** Rooms with a guest in them: confirmed, arrived, or departed. */
  roomsSold: number;
  /** Also counting rooms promised or wasted on a no-show - what could not be resold. */
  roomsHeld: number;
  roomsAvailable: number;
  occupancyPct: number;
  revenueTHB: number;
}

export interface Slice {
  key: string;
  label: string;
  bookings: number;
  roomNights: number;
  revenueTHB: number;
}

export interface PeriodReport {
  from: string;
  /** Exclusive. */
  to: string;
  nights: number;
  roomNightsSold: number;
  roomNightsAvailable: number;
  occupancyPct: number;
  revenueTHB: number;
  collectedTHB: number;
  outstandingTHB: number;
  /** Average rate per room night sold. Zero when nothing sold. */
  adrTHB: number;
  /** Revenue per available room night: the figure that catches an empty hotel
   *  selling a handful of rooms at a flattering price. */
  revparTHB: number;
  byDay: NightStat[];
  byRoomType: Slice[];
  bySource: Slice[];
  statusCounts: Record<string, number>;
  cancellations: number;
  noShows: number;
}

interface StayRow {
  id: string; room_type_id: string; room_type_name: string; source: string; status: string;
  check_in_date: string; check_out_date: string; rooms: number; total_thb: number | null;
}

/** Nights in [from, toExclusive), the half-open span this codebase uses everywhere. */
const nightsIn = (from: string, toExclusive: string): string[] => {
  const dates: string[] = [];
  const end = Date.parse(`${toExclusive}T00:00:00Z`);
  for (let value = Date.parse(`${from}T00:00:00Z`); value < end; value += 86_400_000) {
    dates.push(new Date(value).toISOString().slice(0, 10));
  }
  return dates;
};

/**
 * A stay's price, split night by night.
 *
 * The remainder lands on the first night rather than being dropped, so the
 * nightly shares of a 1,000 baht three-night stay are 334, 333, 333 and add
 * back to 1,000. Dropping it loses a baht a stay, which is invisible until
 * somebody reconciles a year and finds the report short by four hundred.
 */
const nightlyShares = (totalTHB: number, nights: number): number[] => {
  if (nights < 1) return [];
  const base = Math.floor(totalTHB / nights);
  const shares = new Array<number>(nights).fill(base);
  shares[0] = base + (totalTHB - base * nights);
  return shares;
};

const SOLD = new Set(['confirmed', 'checked_in', 'checked_out']);
const HELD = new Set(['pending', 'confirmed', 'checked_in', 'checked_out', 'no_show']);

/**
 * One period, every way a small hotel wants to see it.
 *
 * `toExclusive` so that a calendar month is the 1st to the 1st and nobody has
 * to think about whether February has 28 nights this year.
 */
export function periodReport(
  db: DB, operatorId: string, propertyId: string, from: string, toExclusive: string,
): PeriodReport {
  const owned = rows(db.prepare('SELECT 1 FROM accommodation_properties WHERE id=? AND operator_id=?')
    .all(propertyId, operatorId));
  if (!owned.length) throw new InvalidAccommodation('Property not found.');
  if (!isCalendarDate(from) || !isCalendarDate(toExclusive) || toExclusive <= from) {
    throw new InvalidAccommodation('Choose a start date and a later end date.');
  }
  const dates = nightsIn(from, toExclusive);
  if (dates.length > 400) throw new InvalidAccommodation('Choose a span of a year or less.');
  const last = dates[dates.length - 1]!;

  /* Every room the property could have sold on any night, from the active types. */
  const capacity = rows<{ usable: number }>(db.prepare(
    `SELECT ${USABLE_ROOMS_SQL} usable FROM accommodation_room_types rt WHERE rt.property_id=? AND rt.active=1`,
  ).all(propertyId)).reduce((sum, type) => sum + type.usable, 0);

  const stays = rows<StayRow>(db.prepare(`SELECT r.id,r.room_type_id,rt.name room_type_name,
      r.source,r.status,r.check_in_date,r.check_out_date,r.rooms,r.total_thb
    FROM accommodation_reservations r
    JOIN accommodation_room_types rt ON rt.id=r.room_type_id
    WHERE r.property_id=? AND r.check_in_date<=? AND r.check_out_date>?`)
    .all(propertyId, last, from));

  const money = paymentStatesFor(db, stays.map((stay) => stay.id));

  const byDate = new Map(dates.map((date) => [date, {
    date, roomsSold: 0, roomsHeld: 0, roomsAvailable: capacity, occupancyPct: 0, revenueTHB: 0,
  } as NightStat]));
  const byRoomType = new Map<string, Slice>();
  const bySource = new Map<string, Slice>();
  const statusCounts: Record<string, number> = {};

  let revenueTHB = 0;
  let collectedTHB = 0;
  let outstandingTHB = 0;
  let roomNightsSold = 0;

  for (const stay of stays) {
    statusCounts[stay.status] = (statusCounts[stay.status] ?? 0) + 1;
    if (stay.status === 'cancelled') continue;

    const allNights = nightsIn(stay.check_in_date, stay.check_out_date);
    const shares = nightlyShares(stay.total_thb ?? 0, allNights.length);
    const sold = SOLD.has(stay.status);
    const held = HELD.has(stay.status);

    let inPeriodRevenue = 0;
    let inPeriodNights = 0;
    let datesInPeriod = 0;
    allNights.forEach((date, index) => {
      const day = byDate.get(date);
      if (!day) return;
      if (sold) day.roomsSold += stay.rooms;
      if (held) day.roomsHeld += stay.rooms;
      datesInPeriod += 1;
      /* The booking's price is for ALL its rooms, so a share is too. */
      const share = shares[index] ?? 0;
      if (sold) {
        day.revenueTHB += share;
        inPeriodRevenue += share;
        inPeriodNights += stay.rooms;
      }
    });

    if (!sold) continue;
    revenueTHB += inPeriodRevenue;
    roomNightsSold += inPeriodNights;

    /*
      Collected money is attributed to the period the stay's nights fall in,
      in the same proportion as the revenue. Attributing it on the day the
      payment landed would be the cash view, which is a different report and
      would not reconcile against the revenue beside it.

      A booking nobody priced has no revenue to take a proportion of, so its
      money follows its nights instead. It is still money in hand.
    */
    const portion = stay.total_thb
      ? inPeriodRevenue / stay.total_thb
      : datesInPeriod / allNights.length;
    const collected = Math.round((money.get(stay.id)?.paidTHB ?? 0) * portion);
    collectedTHB += collected;
    outstandingTHB += Math.max(0, inPeriodRevenue - collected);

    const typeSlice = byRoomType.get(stay.room_type_id)
      ?? { key: stay.room_type_id, label: stay.room_type_name, bookings: 0, roomNights: 0, revenueTHB: 0 };
    typeSlice.bookings += 1;
    typeSlice.roomNights += inPeriodNights;
    typeSlice.revenueTHB += inPeriodRevenue;
    byRoomType.set(stay.room_type_id, typeSlice);

    const sourceSlice = bySource.get(stay.source)
      ?? { key: stay.source, label: stay.source, bookings: 0, roomNights: 0, revenueTHB: 0 };
    sourceSlice.bookings += 1;
    sourceSlice.roomNights += inPeriodNights;
    sourceSlice.revenueTHB += inPeriodRevenue;
    bySource.set(stay.source, sourceSlice);
  }

  const byDay = dates.map((date) => {
    const day = byDate.get(date)!;
    return {
      ...day,
      occupancyPct: capacity > 0 ? Math.round((day.roomsSold / capacity) * 1000) / 10 : 0,
    };
  });

  const roomNightsAvailable = capacity * dates.length;
  return {
    from,
    to: toExclusive,
    nights: dates.length,
    roomNightsSold,
    roomNightsAvailable,
    occupancyPct: roomNightsAvailable > 0
      ? Math.round((roomNightsSold / roomNightsAvailable) * 1000) / 10 : 0,
    revenueTHB,
    collectedTHB,
    outstandingTHB,
    adrTHB: roomNightsSold > 0 ? Math.round(revenueTHB / roomNightsSold) : 0,
    revparTHB: roomNightsAvailable > 0 ? Math.round(revenueTHB / roomNightsAvailable) : 0,
    byDay,
    byRoomType: [...byRoomType.values()].sort((a, b) => b.revenueTHB - a.revenueTHB),
    bySource: [...bySource.values()].sort((a, b) => b.revenueTHB - a.revenueTHB),
    statusCounts,
    cancellations: statusCounts.cancelled ?? 0,
    noShows: statusCounts.no_show ?? 0,
  };
}

export interface Dashboard {
  date: string;
  arrivals: number;
  departures: number;
  inHouse: number;
  /** Arrivals nobody has checked in yet: the morning's to-do list. */
  awaitingCheckIn: number;
  roomsDirty: number;
  roomsOutOfService: number;
  occupancyPct: number;
  /** This calendar month so far. */
  monthRevenueTHB: number;
  monthCollectedTHB: number;
  monthOutstandingTHB: number;
  monthOccupancyPct: number;
  /** Bookings still waiting on a confirmation. */
  pending: number;
}

/** The one screen an owner looks at before anything else. */
export function dashboard(
  db: DB, operatorId: string, propertyId: string, date: string,
): Dashboard {
  if (!isCalendarDate(date)) throw new InvalidAccommodation('Choose a valid date.');
  const tomorrow = new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  const today = periodReport(db, operatorId, propertyId, date, tomorrow);

  const monthStart = `${date.slice(0, 7)}-01`;
  const month = periodReport(db, operatorId, propertyId, monthStart, tomorrow);

  const counted = rows<{ status: string; n: number }>(db.prepare(
    `SELECT status, COUNT(*) n FROM accommodation_reservations
     WHERE property_id=? AND check_in_date<=? AND check_out_date>=? GROUP BY status`,
  ).all(propertyId, date, date));
  const countOf = (status: string): number =>
    counted.find((item) => item.status === status)?.n ?? 0;

  const arrivals = rows<{ n: number }>(db.prepare(
    `SELECT COUNT(*) n FROM accommodation_reservations WHERE property_id=? AND check_in_date=?
       AND status IN ('pending','confirmed','checked_in')`,
  ).all(propertyId, date))[0]?.n ?? 0;
  const awaiting = rows<{ n: number }>(db.prepare(
    `SELECT COUNT(*) n FROM accommodation_reservations WHERE property_id=? AND check_in_date=?
       AND status IN ('pending','confirmed')`,
  ).all(propertyId, date))[0]?.n ?? 0;
  const departures = rows<{ n: number }>(db.prepare(
    `SELECT COUNT(*) n FROM accommodation_reservations WHERE property_id=? AND check_out_date=?
       AND status IN ('checked_in','checked_out')`,
  ).all(propertyId, date))[0]?.n ?? 0;

  const housekeeping = rows<{ housekeeping: string; status: string; n: number }>(db.prepare(
    'SELECT housekeeping,status,COUNT(*) n FROM accommodation_room_units WHERE property_id=? GROUP BY housekeeping,status',
  ).all(propertyId));

  return {
    date,
    arrivals,
    departures,
    inHouse: countOf('checked_in'),
    awaitingCheckIn: awaiting,
    roomsDirty: housekeeping
      .filter((item) => item.housekeeping === 'cleaning' && item.status === 'active')
      .reduce((sum, item) => sum + item.n, 0),
    roomsOutOfService: housekeeping
      .filter((item) => item.status === 'out_of_service')
      .reduce((sum, item) => sum + item.n, 0),
    occupancyPct: today.occupancyPct,
    monthRevenueTHB: month.revenueTHB,
    monthCollectedTHB: month.collectedTHB,
    monthOutstandingTHB: month.outstandingTHB,
    monthOccupancyPct: month.occupancyPct,
    pending: countOf('pending'),
  };
}
