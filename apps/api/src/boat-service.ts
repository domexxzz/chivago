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

import { randomUUID } from 'node:crypto';
import {
  BOAT_CROSSINGS, bookability, canHold, crossingsIn, isSailingTime, islandDateKey,
  nextSailing, sailsOn, sayBookability, sayDepartures, seatsLeft, statedSailings,
  type AreaKey, type Bilingual, type BoatCrossing, type BoatSailing, type Bookability,
} from '@chivago/core';
import { row, rows, transact, type DB } from './db.ts';

/** What the catalogue of crossings is, so a test can hand in its own. */
export type BoatCatalogue = readonly BoatCrossing[];

/** How many seats one traveller may hold on one sailing. */
export const SEATS_PER_HOLD_MAX = 12;

/** A crossing with everything a screen needs to say about it today. */
export interface CrossingToday {
  crossing: BoatCrossing;
  /** The next sailing an operator has stated, or null. Never from a report. */
  next: BoatSailing | null;
  /** Seats free on `next`, or null when nobody has counted them. */
  seatsLeft: number | null;
  bookability: Bookability;
  says: { departures: Bilingual; holding: Bilingual };
}

/**
 * The crossings serving an area, with today's state.
 *
 * Returns an empty list for every area right now, because the catalogue is
 * empty until the field trip of 18-20 Dec fills it (docs/87). That is the
 * same answer `campusRoutesIn` gives for the university shuttle, and for the
 * same reason: an empty list is honest and a plausible one is not.
 */
export function crossingsForArea(
  db: DB, key: AreaKey, now: Date = new Date(), catalogue: BoatCatalogue = BOAT_CROSSINGS,
): CrossingToday[] {
  return crossingsIn(key, catalogue).map((crossing) => {
    const next = nextSailing(crossing, now);
    const taken = next === null ? 0 : seatsTaken(db, crossing.id, islandDateKey(now), next.at);
    return {
      crossing,
      next,
      seatsLeft: next === null ? null : seatsLeft(crossing, taken),
      bookability: bookability(crossing),
      says: { departures: sayDepartures(crossing, now), holding: sayBookability(crossing) },
    };
  });
}

/** Seats already held on one sailing. Cancelled holds free their seats. */
export function seatsTaken(db: DB, crossingId: string, departDate: string, departTime: string): number {
  return row<{ n: number }>(
    db.prepare(`SELECT COALESCE(SUM(seats), 0) n FROM seat_holds
      WHERE resource_kind = 'boat' AND resource_id = ? AND depart_date = ? AND depart_time = ?
        AND status = 'open'`).get(crossingId, departDate, departTime),
  )?.n ?? 0;
}

export interface SeatHold {
  id: string;
  crossingId: string;
  departDate: string;
  departTime: string;
  seats: number;
  /**
   * Whether an operator had stated a capacity when this was taken.
   *
   * False means this was passed on as a request. It stays false even after
   * somebody surveys the boat, because what the traveller was told is a fact
   * about that moment - see the `was_counted` comment in migrations.ts.
   */
  wasCounted: boolean;
  status: 'open' | 'cancelled';
  createdAt: string;
  cancelledAt: string | null;
  cancelledBy: 'traveller' | 'operator' | null;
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
  /** This traveller already holds seats on this sailing. */
  | 'already-held';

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
  args: { userId: string; crossingId: string; departDate: string; departTime: string; seats: number; now?: Date },
  catalogue: BoatCatalogue = BOAT_CROSSINGS,
): HoldResult {
  const now = args.now ?? new Date();
  const crossing = catalogue.find((c) => c.id === args.crossingId) ?? null;

  const refuse = (because: HoldRefusal): HoldResult => ({
    hold: null,
    because,
    says: crossing === null ? UNKNOWN_CROSSING : sayBookability(crossing),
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

  return transact(db, (): HoldResult => {
    const mine = row<{ id: string }>(
      db.prepare(`SELECT id FROM seat_holds
        WHERE resource_kind = 'boat' AND resource_id = ? AND depart_date = ? AND depart_time = ?
          AND user_id = ? AND status = 'open' LIMIT 1`)
        .get(crossing.id, args.departDate, args.departTime, args.userId),
    );
    if (mine) return refuse('already-held');

    const taken = seatsTaken(db, crossing.id, args.departDate, args.departTime);
    if (!canHold(crossing, taken, args.seats)) return refuse('full');

    const id = randomUUID();
    const createdAt = now.toISOString();
    const wasCounted = crossing.seats !== null;
    db.prepare(`INSERT INTO seat_holds
      (id, resource_kind, resource_id, user_id, depart_date, depart_time, seats, was_counted, status, created_at)
      VALUES (?, 'boat', ?, ?, ?, ?, ?, ?, 'open', ?)`)
      .run(id, crossing.id, args.userId, args.departDate, args.departTime, args.seats, wasCounted ? 1 : 0, createdAt);

    return {
      hold: {
        id, crossingId: crossing.id, departDate: args.departDate, departTime: args.departTime,
        seats: args.seats, wasCounted, status: 'open', createdAt, cancelledAt: null, cancelledBy: null,
      },
      because: null,
      says: sayBookability(crossing),
    };
  });
}

export type CancelRefusal = 'unknown-hold' | 'already-cancelled';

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
  const found = row<{ status: string }>(
    db.prepare(`SELECT status FROM seat_holds WHERE id = ? AND user_id = ? AND resource_kind = 'boat'`)
      .get(args.holdId, args.userId),
  );
  if (!found) return { cancelled: false, because: 'unknown-hold' };
  if (found.status === 'cancelled') return { cancelled: false, because: 'already-cancelled' };

  db.prepare(`UPDATE seat_holds SET status = 'cancelled', cancelled_at = ?, cancelled_by = ? WHERE id = ?`)
    .run(now.toISOString(), args.by ?? 'traveller', args.holdId);
  return { cancelled: true, because: null };
}

/** One traveller's own holds, newest first. */
export function holdsFor(db: DB, userId: string): SeatHold[] {
  return rows<{
    id: string; resource_id: string; depart_date: string; depart_time: string; seats: number;
    was_counted: number; status: string; created_at: string; cancelled_at: string | null; cancelled_by: string | null;
  }>(
    db.prepare(`SELECT id, resource_id, depart_date, depart_time, seats, was_counted, status,
      created_at, cancelled_at, cancelled_by FROM seat_holds
      WHERE user_id = ? AND resource_kind = 'boat' ORDER BY created_at DESC`).all(userId),
  ).map((r) => ({
    id: r.id,
    crossingId: r.resource_id,
    departDate: r.depart_date,
    departTime: r.depart_time,
    seats: r.seats,
    wasCounted: r.was_counted === 1,
    status: r.status === 'cancelled' ? 'cancelled' : 'open',
    createdAt: r.created_at,
    cancelledAt: r.cancelled_at,
    cancelledBy: r.cancelled_by === 'operator' ? 'operator' : r.cancelled_by === 'traveller' ? 'traveller' : null,
  }));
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
