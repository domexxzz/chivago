/**
 * The boat, and a seat held on one. CHV-30.
 *
 * The crossings themselves are content, not state - they come from
 * `packages/core/src/boat.ts`, which says where each fact came from and
 * holds the one rule this ticket lives or dies by: a time a passenger
 * remembers is not a timetable. Nothing here writes a crossing and nothing
 * invents a sailing.
 *
 * What IS state is the holds. And the honest word for most of them is
 * REQUEST, not reservation: nobody has published how many people the Si
 * Racha boats take, so `bookability` is `request-only` for every crossing
 * this island has today, and `was_counted` records that on the row rather
 * than letting a later survey rewrite history.
 *
 * THE APP TAKES NO MONEY. There is no payment channel in this codebase, so a
 * hold is "I am coming, pay at the pier" and every refusal and every success
 * carries words that say so (`sayBookability`). A screen that implied a paid
 * ticket would be a promise the whole stack cannot keep.
 *
 * THE TABLE IS SHARED ON PURPOSE. `seat_holds` carries `resource_kind`, so
 * the guide booking of CHV-28 plugs in beside the boat instead of arriving
 * as a third table that cancels its own way (docs/85 §1).
 */

import { randomBytes, randomUUID } from 'node:crypto';
import {
  BOAT_CROSSINGS, SEATS_PER_HOLD_MAX, bookability, canHold, crossingsIn, hasSeatPlan, isSailingTime, operatorOf,
  readSeatPick, sayFare,
  islandDateKey, nextSailing, paysOf, registeredBoatIdOf, registeredCrossings, sailsOn, sayBookability,
  hiresWhole, sailingsOnDay, sayDepartures, sayRegisteredBooking, seatsLeft, statedSailings,
  ticketCodeFrom,
  type AreaKey, type Bilingual, type BoatCrossing, type BoatPay, type BoatSailing,
  type CrossingOnDay, type CrossingToday, type RegisteredBoat, type SeatHold,
} from '@chivago/core';
import { boatById, verifiedBoats } from './boat-desk-service.ts';

export type { CrossingToday, SeatHold };
export { SEATS_PER_HOLD_MAX };
import { row, rows, transact, type DB } from './db.ts';

/** What the catalogue of crossings is, so a test can hand in its own. */
export type BoatCatalogue = readonly BoatCrossing[];



/**
 * The crossings serving an area, with today's state.
 *
 * ONE AREA HAS CROSSINGS AND FOUR DO NOT. `koh-sichang` carries the Ko Loy
 * ferry in both directions since 12 December 2026; `samui`, `ku-sriracha`,
 * `rmutt` and `ku-bangkhen` get an empty list, and this comment used to claim
 * every area did. An empty list is still the honest answer for the four - the
 * same answer `campusRoutesIn` gives for the university shuttle, and for the
 * same reason: an empty list is honest and a plausible one is not.
 *
 * What the one populated area returns is not a bookable seat either. Both of
 * its crossings have `seats: null`, so `bookability` is `request-only` and
 * `seatsLeft` is null rather than a figure. The capacity arrives with the
 * field trip of 18-20 Dec (docs/87).
 */
export function crossingsForArea(
  db: DB, key: AreaKey, now: Date = new Date(), catalogue: BoatCatalogue = BOAT_CROSSINGS,
): CrossingToday[] {
  const boats = verifiedBoats(db);
  return crossingsIn(key, withRegistered(catalogue, boats)).map((crossing) => {
    const hired = hiredTimes(db, crossing.id, islandDateKey(now));
    const next = nextSailing(crossing, now, hired);
    const taken = next === null ? 0 : seatsTaken(db, crossing.id, islandDateKey(now), next.at);
    const boat = registeredBoatOf(crossing.id, boats);
    return {
      crossing,
      next,
      seatsLeft: next === null ? null : seatsLeft(crossing, taken),
      ...(hasSeatPlan(crossing)
        ? { seatsPicked: next === null ? [] : seatsPicked(db, crossing.id, islandDateKey(now), next.at) }
        : {}),
      bookability: bookability(crossing),
      says: {
        departures: sayDepartures(crossing, now, hired),
        fare: sayFare(crossing) ?? undefined,
        holding: boat ? sayRegisteredBooking(paysOf(boat)) : sayBookability(crossing),
      },
      operator: operatorOf(crossing),
      boat: boat
        ? {
          name: boat.name, pays: paysOf(boat), contact: boat.contact,
          /* What a whole-boat request needs to name, and whether there is one. */
          id: boat.id, kind: boat.kind, wholeBoatThb: hiresWhole(boat) ? boat.wholeBoatThb : null,
        }
        : null,
    };
  });
}

/** How far ahead the search will look. Past this, nobody has stated anything. */
export const BOAT_DAYS_AHEAD = 120;

/**
 * Every crossing in an area with its departures on ONE named day.
 *
 * The counterpart of `crossingsForArea` for a traveller planning rather than
 * leaving: it answers "what sails on the 15th", where that one answers "what
 * is the next boat". Seats are counted per SAILING here, which is the whole
 * point - one figure for the crossing would be the 07:00's seats printed
 * against the 16:00.
 *
 * `now` is passed through so that asking for TODAY still drops the boats that
 * have gone. Asking for any other day does not.
 */
export function crossingsOnDay(
  db: DB, key: AreaKey, date: string, now: Date = new Date(),
  catalogue: BoatCatalogue = BOAT_CROSSINGS,
): CrossingOnDay[] {
  const boats = verifiedBoats(db);
  return crossingsIn(key, withRegistered(catalogue, boats)).map((crossing) => {
    const boat = registeredBoatOf(crossing.id, boats);
    // A sailing hired out whole sells no seats, so it is not offered. As in `crossingsForArea`.
    const hired = hiredTimes(db, crossing.id, date);
    return {
      crossing,
      sailings: sailingsOnDay(crossing, date, now).filter((s) => !hired.includes(s.at)).map((s) => ({
        ...s,
        seatsLeft: seatsLeft(crossing, seatsTaken(db, crossing.id, date, s.at)),
      })),
      bookability: bookability(crossing),
      ...(sayFare(crossing) ? { fare: sayFare(crossing)! } : {}),
      operator: operatorOf(crossing),
      boat: boat
        ? { name: boat.name, contact: boat.contact, id: boat.id, kind: boat.kind }
        : null,
    };
  });
}

/**
 * The surveyed catalogue, and after it every boat that registered itself and
 * that the team has checked (boat-desk.ts). A boat still waiting for its check
 * adds nothing: `registeredCrossings` returns an empty list for it.
 */
function withRegistered(catalogue: BoatCatalogue, boats: readonly RegisteredBoat[]): BoatCrossing[] {
  return [...catalogue, ...boats.flatMap((boat) => registeredCrossings(boat))];
}

/** Every crossing a traveller can ask for right now. */
export const allCrossings = (db: DB, catalogue: BoatCatalogue = BOAT_CROSSINGS): BoatCrossing[] =>
  withRegistered(catalogue, verifiedBoats(db));

function registeredBoatOf(crossingId: string, boats: readonly RegisteredBoat[]): RegisteredBoat | null {
  const id = registeredBoatIdOf(crossingId);
  return id ? boats.find((b) => b.id === id.boatId) ?? null : null;
}

/** Seats already held on one sailing. Cancelled holds free their seats. */
export function seatsTaken(db: DB, crossingId: string, departDate: string, departTime: string): number {
  return row<{ n: number }>(
    db.prepare(`SELECT COALESCE(SUM(seats), 0) n FROM seat_holds
      WHERE resource_kind = 'boat' AND resource_id = ? AND depart_date = ? AND depart_time = ?
        AND status = 'open'`).get(crossingId, departDate, departTime),
  )?.n ?? 0;
}

/**
 * The sailings of one crossing hired out whole on one day. Nobody else boards
 * them, so they sell no seats. Only a registered boat can be hired
 * (`boat-charter-service.ts`), so a surveyed crossing never has one.
 */
export function hiredTimes(db: DB, crossingId: string, departDate: string): string[] {
  const id = registeredBoatIdOf(crossingId);
  if (id === null) return [];
  return rows<{ depart_time: string }>(
    db.prepare(`SELECT depart_time FROM charter_requests
      WHERE boat_id = ? AND direction = ? AND depart_date = ? AND status = 'accepted'`)
      .all(id.boatId, id.direction, departDate),
  ).map((r) => r.depart_time);
}

/** A stored pick, read back. Null in the column is nobody picked. */
const readIds = (stored: string | null): string[] => (stored === null ? [] : JSON.parse(stored) as string[]);

/** Seats somebody here already picked on one sailing. A cancelled hold frees them. */
export function seatsPicked(db: DB, crossingId: string, departDate: string, departTime: string): string[] {
  return rows<{ seat_ids: string }>(
    db.prepare(`SELECT seat_ids FROM seat_holds
      WHERE resource_kind = 'boat' AND resource_id = ? AND depart_date = ? AND depart_time = ?
        AND status = 'open' AND seat_ids IS NOT NULL`).all(crossingId, departDate, departTime),
  ).flatMap((r) => readIds(r.seat_ids));
}

export type HoldRefusal =
  /** No crossing with that id in the catalogue. */
  | 'unknown-crossing'
  /** Nobody who runs it has stated a sailing, so there is nothing to hold. */
  | 'none-stated'
  /** That time is not one of the stated sailings. */
  | 'unknown-sailing'
  /** That sailing does not run on that day. */
  | 'not-that-day'
  /** The date is not a date, or is in the past on the island. */
  | 'past'
  /** Fewer than one seat, a fraction of one, or more than a party. */
  | 'bad-party'
  /** The operator stated a capacity and it is reached. */
  | 'full'
  /** Somebody hired the whole boat for that sailing. */
  | 'hired'
  /** This traveller already holds seats on this sailing. */
  | 'already-held'
  /** A way to pay this boat does not take. */
  | 'bad-pay'
  /** Seats that are not on this boat, repeated, or more than the party. */
  | 'bad-seats'
  /** Another traveller here picked one of those seats first. */
  | 'seat-taken';

export interface HoldResult {
  hold: SeatHold | null;
  because: HoldRefusal | null;
  /** What to tell the traveller either way, including that payment is at the pier. */
  says: Bilingual;
}

const ISLAND_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Hold seats on a stated sailing.
 *
 * Refuses anything not in the catalogue, exactly as `reportSighting` refuses
 * a route nobody runs: a hold against an invented crossing is a traveller
 * standing at a pier that has no boat.
 *
 * Refuses a second hold by the same traveller on the same sailing rather
 * than adding to the first, so an operator reading the list sees one party
 * per person and a double tap cannot book a boat twice.
 */
export function holdSeats(
  db: DB,
  args: {
    userId: string; crossingId: string; departDate: string; departTime: string; seats: number;
    /** How the traveller will pay. Only a registered boat asks; cash when left out. */
    pay?: unknown;
    /** The seats they would like, on a boat whose layout is known. */
    seatIds?: unknown;
    now?: Date;
  },
  catalogue: BoatCatalogue = BOAT_CROSSINGS,
): HoldResult {
  const now = args.now ?? new Date();
  const boats = verifiedBoats(db);
  const crossing = withRegistered(catalogue, boats).find((c) => c.id === args.crossingId) ?? null;
  const boat = crossing === null ? null : registeredBoatOf(crossing.id, boats);
  const says = (c: BoatCrossing): Bilingual => (boat ? sayRegisteredBooking(paysOf(boat)) : sayBookability(c));

  const refuse = (because: HoldRefusal): HoldResult => ({
    hold: null,
    because,
    says: crossing === null ? UNKNOWN_CROSSING : says(crossing),
  });

  if (crossing === null) return refuse('unknown-crossing');
  if (statedSailings(crossing).length === 0) return refuse('none-stated');
  if (!Number.isInteger(args.seats) || args.seats < 1 || args.seats > SEATS_PER_HOLD_MAX) return refuse('bad-party');
  if (!ISLAND_DATE.test(args.departDate) || !isSailingTime(args.departTime)) return refuse('past');
  if (args.departDate < islandDateKey(now)) return refuse('past');

  const sailing = statedSailings(crossing).find((s) => s.at === args.departTime);
  if (!sailing) return refuse('unknown-sailing');
  // The day is read from the date asked for, at island noon, so the weekday
  // is the island's own and not the caller's.
  if (!runsOn(sailing, args.departDate)) return refuse('not-that-day');

  const pay: BoatPay | null = boat === null ? null : args.pay === undefined || args.pay === null ? 'cash' : args.pay as BoatPay;
  if (boat !== null && !paysOf(boat).includes(pay as BoatPay)) return refuse('bad-pay');

  const seatIds = readSeatPick(crossing, args.seatIds, args.seats);
  if (seatIds === null) return refuse('bad-seats');

  return transact(db, (): HoldResult => {
    const mine = row<{ id: string }>(
      db.prepare(`SELECT id FROM seat_holds
        WHERE resource_kind = 'boat' AND resource_id = ? AND depart_date = ? AND depart_time = ?
          AND user_id = ? AND status = 'open' LIMIT 1`)
        .get(crossing.id, args.departDate, args.departTime, args.userId),
    );
    if (mine) return refuse('already-held');
    if (hiredTimes(db, crossing.id, args.departDate).includes(args.departTime)) return refuse('hired');

    const taken = seatsTaken(db, crossing.id, args.departDate, args.departTime);
    if (!canHold(crossing, taken, args.seats)) return refuse('full');

    if (seatIds.length > 0) {
      const gone = new Set(seatsPicked(db, crossing.id, args.departDate, args.departTime));
      if (seatIds.some((id) => gone.has(id))) return refuse('seat-taken');
    }

    const id = randomUUID();
    const createdAt = now.toISOString();
    const wasCounted = crossing.seats !== null;
    // The fare when they booked is what they were told; a later change to the
    // boat's fare does not reach back into a booking already made.
    const amountThb = boat === null ? null : boat.fareThb * args.seats;
    const ticket = boat === null ? null : freeTicket(db);
    db.prepare(`INSERT INTO seat_holds
      (id, resource_kind, resource_id, user_id, depart_date, depart_time, seats, was_counted, status, created_at,
       pay_method, amount_thb, ticket, seat_ids)
      VALUES (?, 'boat', ?, ?, ?, ?, ?, ?, 'open', ?, ?, ?, ?, ?)`)
      .run(id, crossing.id, args.userId, args.departDate, args.departTime, args.seats, wasCounted ? 1 : 0, createdAt,
        pay, amountThb, ticket, seatIds.length > 0 ? JSON.stringify(seatIds) : null);

    return {
      hold: {
        id, crossingId: crossing.id, departDate: args.departDate, departTime: args.departTime,
        seats: args.seats, seatIds, wasCounted, status: 'open', createdAt, cancelledAt: null, cancelledBy: null,
        pay, amountThb, ticket, confirmedAt: null, boat: boat === null ? null : boatOnHold(boat),
      },
      because: null,
      says: says(crossing),
    };
  });
}

export type CancelRefusal = 'unknown-hold' | 'already-cancelled' | 'already-confirmed';

export interface CancelResult {
  cancelled: boolean;
  because: CancelRefusal | null;
}

/**
 * Give the seats back.
 *
 * A state change, never a delete: the operator keeps a history they can read,
 * and the seats are freed by `status` rather than by the row vanishing. The
 * database refuses to un-cancel one (see the trigger), so this does not have
 * to be the only thing standing between a cancelled hold and a revived one.
 *
 * Scoped to the traveller's own holds. Another traveller's id is
 * `unknown-hold` and not a different error, because telling a caller that a
 * hold exists but is not theirs is an answer about somebody else's travel.
 */
export function cancelHold(
  db: DB, args: { userId: string; holdId: string; by?: 'traveller' | 'operator'; now?: Date },
): CancelResult {
  const now = args.now ?? new Date();
  const found = row<{ status: string; confirmed_at: string | null }>(
    db.prepare(`SELECT status, confirmed_at FROM seat_holds WHERE id = ? AND user_id = ? AND resource_kind = 'boat'`)
      .get(args.holdId, args.userId),
  );
  if (!found) return { cancelled: false, because: 'unknown-hold' };
  if (found.status === 'cancelled') return { cancelled: false, because: 'already-cancelled' };
  // The seller has said they were paid. Giving that back is a conversation at
  // the pier, not a button on the traveller's phone.
  if (found.confirmed_at) return { cancelled: false, because: 'already-confirmed' };

  db.prepare(`UPDATE seat_holds SET status = 'cancelled', cancelled_at = ?, cancelled_by = ? WHERE id = ?`)
    .run(now.toISOString(), args.by ?? 'traveller', args.holdId);
  return { cancelled: true, because: null };
}

/** One traveller's own holds, newest first. */
export function holdsFor(db: DB, userId: string): SeatHold[] {
  const boats = new Map<string, RegisteredBoat | null>();
  const boatFor = (crossingId: string): RegisteredBoat | null => {
    const id = registeredBoatIdOf(crossingId)?.boatId;
    if (!id) return null;
    if (!boats.has(id)) boats.set(id, boatById(db, id));
    return boats.get(id) ?? null;
  };
  return rows<{
    id: string; resource_id: string; depart_date: string; depart_time: string; seats: number;
    was_counted: number; status: string; created_at: string; cancelled_at: string | null; cancelled_by: string | null;
    pay_method: BoatPay | null; amount_thb: number | null; ticket: string | null; confirmed_at: string | null;
    seat_ids: string | null;
  }>(
    db.prepare(`SELECT id, resource_id, depart_date, depart_time, seats, was_counted, status,
      created_at, cancelled_at, cancelled_by, pay_method, amount_thb, ticket, confirmed_at, seat_ids FROM seat_holds
      WHERE user_id = ? AND resource_kind = 'boat' ORDER BY created_at DESC`).all(userId),
  ).map((r) => ({
    id: r.id,
    crossingId: r.resource_id,
    departDate: r.depart_date,
    departTime: r.depart_time,
    seats: r.seats,
    seatIds: readIds(r.seat_ids),
    wasCounted: r.was_counted === 1,
    status: r.status === 'cancelled' ? 'cancelled' : 'open',
    createdAt: r.created_at,
    cancelledAt: r.cancelled_at,
    cancelledBy: r.cancelled_by === 'operator' ? 'operator' : r.cancelled_by === 'traveller' ? 'traveller' : null,
    pay: r.pay_method,
    amountThb: r.amount_thb,
    ticket: r.ticket,
    confirmedAt: r.confirmed_at,
    boat: (() => { const boat = boatFor(r.resource_id); return boat ? boatOnHold(boat) : null; })(),
  }));
}

/**
 * The boat as a booking shows it. Its PromptPay id only while the team's
 * check stands: a boat that changed where its money goes is back to
 * `pending`, and the new number must not reach a traveller before it is checked.
 */
function boatOnHold(boat: RegisteredBoat): NonNullable<SeatHold['boat']> {
  return {
    name: boat.name,
    promptPay: boat.status === 'verified' ? boat.promptPay : null,
    contact: boat.contact,
  };
}

/** A ticket code nobody holds yet. Six letters from 23 is 148 million; a clash is rare, not impossible. */
function freeTicket(db: DB): string {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const code = ticketCodeFrom(randomBytes(6));
    if (!db.prepare('SELECT 1 FROM seat_holds WHERE ticket = ?').get(code)) return code;
  }
  throw new Error('Could not find a free ticket code');
}

const UNKNOWN_CROSSING: Bilingual = {
  en: 'That crossing is not one this app knows about.',
  th: 'แอปนี้ไม่รู้จักเส้นทางเรือที่ขอมา',
  zh: '本应用不认识这条航线。',
};

/**
 * Whether a stated sailing runs on a given island date.
 *
 * `sailsOn` owns the weekday rule and is asked at island NOON of that date,
 * which is the one instant that cannot land on the day either side of it
 * whatever timezone this server happens to be running in.
 */
function runsOn(sailing: BoatSailing, departDate: string): boolean {
  if (sailing.days === 'daily') return true;
  const noonOnTheIsland = new Date(`${departDate}T05:00:00.000Z`);
  return !Number.isNaN(noonOnTheIsland.getTime()) && sailsOn(sailing, noonOnTheIsland);
}
