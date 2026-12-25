/**
 * The boat desk: a boat owner registers their boat, and their seller confirms
 * who paid. The rules and the words are in `packages/core/src/boat-desk.ts`;
 * this file reads and writes rows.
 *
 * EVERY CALL IS SCOPED TO THE CALLER'S OWN BOAT. No path takes a boat id: the
 * account resolves to exactly one boat, so a seller cannot name somebody
 * else's by mistake or on purpose, and a booking on another boat answers
 * NOT_FOUND - the same as one that does not exist, because "it exists but it
 * is not yours" is an answer about a stranger's travel.
 *
 * THE TEAM'S CHECK IS THE ONLY WAY TO `verified`. `decideBoat` is reached
 * from /internal behind the deployment's host secret, never from the app.
 * Changing the boat's name or where its money goes sends it back to
 * `pending`, because those are what the team checked.
 */

import { randomUUID } from 'node:crypto';
import {
  BOAT_PIERS, islandDateKey, readBoatInput, registeredBoatIdOf, ticketFromScan,
  type BoatDeskBooking, type BoatInputProblem, type BoatPay, type BoatPier, type RegisteredBoat,
} from '@chivago/core';
import { breaksAHire, declineAsksForOldRoute } from './boat-charter-upkeep.ts';
import { row, rows, transact, type DB } from './db.ts';

/** Refused for a reason the caller should hear, not a bug. */
export class BoatDeskRefused extends Error {
  readonly code: string;
  readonly status: number;
  readonly problems: BoatInputProblem[];
  constructor(code: string, message: string, status = 400, problems: BoatInputProblem[] = []) {
    super(message);
    this.name = 'BoatDeskRefused';
    this.code = code;
    this.status = status;
    this.problems = problems;
  }
}

export interface BoatRow {
  id: string;
  owner_user_id: string;
  name: string;
  from_pier_id: string;
  to_pier_id: string;
  times_out: string;
  times_back: string;
  seats: number;
  fare_thb: number;
  promptpay: string | null;
  contact: string | null;
  kind: RegisteredBoat['kind'];
  minutes_each: number | null;
  whole_boat_thb: number | null;
  status: RegisteredBoat['status'];
  refused_because: string | null;
  created_at: string;
  updated_at: string;
  verified_at: string | null;
}

const times = (json: string): string[] => {
  try {
    const parsed: unknown = JSON.parse(json);
    return Array.isArray(parsed) ? parsed.filter((t): t is string => typeof t === 'string') : [];
  } catch {
    return [];
  }
};

const toBoat = (r: BoatRow): RegisteredBoat => ({
  id: r.id,
  name: r.name,
  fromPierId: r.from_pier_id,
  toPierId: r.to_pier_id,
  timesOut: times(r.times_out),
  timesBack: times(r.times_back),
  seats: r.seats,
  fareThb: r.fare_thb,
  promptPay: r.promptpay,
  contact: r.contact,
  /* A row written before the column existed reads as the ferry it is. */
  kind: r.kind ?? 'ferry',
  minutesEach: r.minutes_each ?? null,
  wholeBoatThb: r.whole_boat_thb ?? null,
  status: r.status,
  refusedBecause: r.refused_because,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  verifiedAt: r.verified_at,
});

/** The caller's business name, or a 403 for anybody who is not a business. */
function operatorName(db: DB, userId: string): string {
  const account = row<{ account_type: string; business_name: string | null }>(db.prepare(
    'SELECT account_type, business_name FROM user_accounts WHERE id = ?',
  ).get(userId));
  if (!account || account.account_type !== 'operator') {
    throw new BoatDeskRefused('NOT_AN_OPERATOR', 'Sign in as a business to open the boat desk.', 403);
  }
  return (account.business_name ?? '').trim();
}

const boatRowOf = (db: DB, userId: string): BoatRow | undefined =>
  row<BoatRow>(db.prepare('SELECT * FROM boats WHERE owner_user_id = ?').get(userId));

/** One boat by id, whatever its status. For the booking side and the team. */
export function boatById(db: DB, id: string): RegisteredBoat | null {
  const r = row<BoatRow>(db.prepare('SELECT * FROM boats WHERE id = ?').get(id));
  return r ? toBoat(r) : null;
}

/** Every boat the team has checked: the ones travellers can book. */
export function verifiedBoats(db: DB): RegisteredBoat[] {
  return rows<BoatRow>(db.prepare(`SELECT * FROM boats WHERE status = 'verified' ORDER BY created_at`).all()).map(toBoat);
}

/** What the desk opens on: their boat, or nothing yet, and the piers to pick from. */
export function boatDesk(db: DB, userId: string): {
  boat: RegisteredBoat | null; piers: BoatPier[]; suggestedName: string;
} {
  const suggestedName = operatorName(db, userId);
  const r = boatRowOf(db, userId);
  return { boat: r ? toBoat(r) : null, piers: [...BOAT_PIERS], suggestedName };
}

/**
 * A phone that has not reloaded since these fields arrived sends a form
 * without them. Leaving a field out is not the same as emptying it, so a boat
 * keeps what it had; an empty box is sent as '' and still clears it.
 */
const withWhatItHad = (raw: Record<string, unknown>, had: BoatRow | undefined): Record<string, unknown> =>
  (had ? { kind: had.kind, minutesEach: had.minutes_each, wholeBoatThb: had.whole_boat_thb, ...raw } : raw);

/** Register the boat, or save changes to it. */
export function saveBoat(db: DB, userId: string, raw: Record<string, unknown>, now = new Date()): RegisteredBoat {
  operatorName(db, userId);
  const { boat: input, problems } = readBoatInput(withWhatItHad(raw, boatRowOf(db, userId)));
  if (!input) {
    throw new BoatDeskRefused('INVALID_BOAT', 'Some of the boat details need fixing.', 400, problems);
  }

  return transact(db, () => {
    const at = now.toISOString();
    const existing = boatRowOf(db, userId);
    if (!existing) {
      const id = randomUUID();
      db.prepare(`INSERT INTO boats
        (id, owner_user_id, name, from_pier_id, to_pier_id, times_out, times_back, seats, fare_thb,
         promptpay, contact, kind, minutes_each, whole_boat_thb, status, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`)
        .run(id, userId, input.name, input.fromPierId, input.toPierId, JSON.stringify(input.timesOut),
          JSON.stringify(input.timesBack), input.seats, input.fareThb, input.promptPay, input.contact,
          input.kind, input.minutesEach, input.wholeBoatThb, at, at);
      return toBoat(boatRowOf(db, userId)!);
    }

    /* Somebody was told yes for this route, this time and this many. */
    const from = { fromPierId: existing.from_pier_id, toPierId: existing.to_pier_id };
    if (breaksAHire(db, existing.id, from, input, now)) {
      throw new BoatDeskRefused('BOAT_HAS_HIRE', 'You said yes to a hire on that sailing. Call it off first, then change the boat.', 409);
    }
    declineAsksForOldRoute(db, existing, from, input, now);

    // What the team checked: who the boat is, where it sails from and to,
    // where its money goes, and where travellers are sent to talk to it.
    // A change to any of them is a new check.
    const checkedChanged = existing.name !== input.name
      || existing.promptpay !== input.promptPay
      || existing.contact !== input.contact
      || existing.from_pier_id !== input.fromPierId
      || existing.to_pier_id !== input.toPierId
      /*
        The team stood at the pier and saw a boat. Turning a checked ferry
        into a speedboat, or back, is a different boat from the one they saw,
        so it goes round again. The fare and the whole-boat price do not: they
        are the owner's to change, and a price was never what was checked.
      */
      || (existing.kind ?? 'ferry') !== input.kind;
    const status = existing.status === 'verified' && !checkedChanged ? 'verified' : 'pending';

    db.prepare(`UPDATE boats SET name = ?, from_pier_id = ?, to_pier_id = ?, times_out = ?, times_back = ?,
        seats = ?, fare_thb = ?, promptpay = ?, contact = ?,
        kind = ?, minutes_each = ?, whole_boat_thb = ?, status = ?,
        refused_because = CASE WHEN ? = 'pending' THEN NULL ELSE refused_because END,
        verified_at = CASE WHEN ? = 'verified' THEN verified_at ELSE NULL END,
        updated_at = ?
      WHERE id = ?`)
      .run(input.name, input.fromPierId, input.toPierId, JSON.stringify(input.timesOut), JSON.stringify(input.timesBack),
        input.seats, input.fareThb, input.promptPay, input.contact,
        input.kind, input.minutesEach, input.wholeBoatThb, status, status, status, at, existing.id);
    return toBoat(boatRowOf(db, userId)!);
  });
}

// ---------------------------------------------------------------------------
// The team's check
// ---------------------------------------------------------------------------

/** Boats waiting for the team, oldest first. */
export function boatsWaiting(db: DB): RegisteredBoat[] {
  return rows<BoatRow>(db.prepare(`SELECT * FROM boats WHERE status = 'pending' ORDER BY updated_at`).all()).map(toBoat);
}

/**
 * The team says a boat is the boat it says it is, or why not.
 *
 * A VERIFY NAMES THE VERSION THE TEAM LOOKED AT (`seenUpdatedAt`, from the
 * waiting list). The owner can save while the team is checking; without
 * this, "verify" would approve a PromptPay number nobody saw. Only a boat
 * waiting for the team can be verified.
 */
export function decideBoat(
  db: DB, id: string, decision: 'verify' | 'refuse', because: string | null, now = new Date(),
  seenUpdatedAt: string | null = null,
): RegisteredBoat {
  const existing = boatById(db, id);
  if (!existing) throw new BoatDeskRefused('NOT_FOUND', 'No such boat', 404);
  if (decision === 'verify' && (existing.status !== 'pending' || existing.updatedAt !== seenUpdatedAt)) {
    throw new BoatDeskRefused('BOAT_CHANGED', 'The boat changed since you looked, or is not waiting for a check. Read the list again.', 409);
  }
  const reason = (because ?? '').trim().slice(0, 200);
  if (decision === 'refuse' && !reason) {
    throw new BoatDeskRefused('BAD_REQUEST', 'Say why, so the owner can fix it.', 400);
  }
  const at = now.toISOString();
  if (decision === 'verify') {
    db.prepare(`UPDATE boats SET status = 'verified', verified_at = ?, refused_because = NULL, updated_at = ? WHERE id = ?`)
      .run(at, at, id);
  } else {
    db.prepare(`UPDATE boats SET status = 'refused', verified_at = NULL, refused_because = ?, updated_at = ? WHERE id = ?`)
      .run(reason, at, id);
  }
  return boatById(db, id)!;
}

// ---------------------------------------------------------------------------
// The seller's list and the seller's word
// ---------------------------------------------------------------------------

export interface BookingRow {
  id: string;
  resource_id: string;
  depart_date: string;
  depart_time: string;
  seats: number;
  display_name: string | null;
  pay_method: BoatPay | null;
  amount_thb: number | null;
  ticket: string | null;
  status: 'open' | 'cancelled';
  confirmed_at: string | null;
  created_at: string;
}

export const BOOKING_SELECT = `SELECT h.id, h.resource_id, h.depart_date, h.depart_time, h.seats, u.display_name,
    h.pay_method, h.amount_thb, h.ticket, h.status, h.confirmed_at, h.created_at
  FROM seat_holds h LEFT JOIN users u ON u.id = h.user_id`;

export const toBooking = (r: BookingRow): BoatDeskBooking => ({
  holdId: r.id,
  direction: registeredBoatIdOf(r.resource_id)?.direction ?? 'out',
  departDate: r.depart_date,
  departTime: r.depart_time,
  seats: r.seats,
  guestName: (r.display_name ?? '').trim() || '-',
  pay: r.pay_method ?? 'cash',
  amountThb: r.amount_thb ?? 0,
  ticket: r.ticket ?? '',
  status: r.status,
  confirmedAt: r.confirmed_at,
  createdAt: r.created_at,
});

/** The caller's own boat, or a refusal that says to register one first. */
export function myBoat(db: DB, userId: string): BoatRow {
  operatorName(db, userId);
  const boat = boatRowOf(db, userId);
  if (!boat) throw new BoatDeskRefused('NO_BOAT', 'Register your boat first.', 409);
  return boat;
}

export const crossingIdsOf = (boatId: string): [string, string] => [`boat-${boatId}-out`, `boat-${boatId}-back`];

/** One island day's bookings on the caller's boat, by sailing time. */
export function boatBookings(
  db: DB, userId: string, date: string | undefined, now = new Date(),
): { date: string; bookings: BoatDeskBooking[] } {
  const boat = myBoat(db, userId);
  const day = date ?? islandDateKey(now);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new BoatDeskRefused('BAD_REQUEST', 'date must be YYYY-MM-DD', 400);
  const [out, back] = crossingIdsOf(boat.id);
  const bookings = rows<BookingRow>(db.prepare(`${BOOKING_SELECT}
    WHERE h.resource_kind = 'boat' AND h.resource_id IN (?, ?) AND h.depart_date = ?
    ORDER BY h.depart_time, h.created_at`).all(out, back, day)).map(toBooking);
  return { date: day, bookings };
}

/**
 * The seller says a booking is paid: by tapping it on the list, or by
 * scanning or typing the traveller's ticket.
 *
 * The method recorded is the one the seller names, falling back to the one
 * the traveller chose: somebody who meant to scan PromptPay and paid cash at
 * the pier paid cash. A second confirmation is not an error - a queue at a
 * pier scans the same phone twice - and says so instead of writing again.
 */
export function confirmBooking(
  db: DB, userId: string, args: { holdId?: unknown; ticket?: unknown; method?: unknown }, now = new Date(),
): { booking: BoatDeskBooking; alreadyConfirmed: boolean } {
  const boat = myBoat(db, userId);
  const [out, back] = crossingIdsOf(boat.id);

  let found: BookingRow | undefined;
  if (typeof args.ticket === 'string') {
    const code = ticketFromScan(args.ticket);
    if (!code) throw new BoatDeskRefused('NOT_A_TICKET', 'That is not a ChivarGo boat ticket.', 400);
    found = row<BookingRow>(db.prepare(`${BOOKING_SELECT} WHERE h.ticket = ? AND h.resource_id IN (?, ?)`).get(code, out, back));
  } else if (typeof args.holdId === 'string') {
    found = row<BookingRow>(db.prepare(`${BOOKING_SELECT} WHERE h.id = ? AND h.resource_id IN (?, ?)`).get(args.holdId, out, back));
  } else {
    throw new BoatDeskRefused('BAD_REQUEST', 'Send the booking or the ticket.', 400);
  }
  if (!found) throw new BoatDeskRefused('NOT_FOUND', 'No booking on your boat matches that.', 404);
  if (found.status === 'cancelled') throw new BoatDeskRefused('BOOKING_CANCELLED', 'That booking was cancelled.', 409);
  if (found.confirmed_at) return { booking: toBooking(found), alreadyConfirmed: true };

  const method: BoatPay = args.method === 'cash' || args.method === 'promptpay'
    ? args.method : found.pay_method ?? 'cash';
  db.prepare(`UPDATE seat_holds SET confirmed_at = ?, confirmed_by = ?, pay_method = ?
    WHERE id = ? AND confirmed_at IS NULL AND status = 'open'`)
    .run(now.toISOString(), userId, method, found.id);
  const after = row<BookingRow>(db.prepare(`${BOOKING_SELECT} WHERE h.id = ?`).get(found.id))!;
  return { booking: toBooking(after), alreadyConfirmed: false };
}
