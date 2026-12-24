/**
 * Asking for the whole boat.
 *
 * A seat hold is a claim on one place aboard a sailing that is going anyway.
 * Hiring the whole boat is a different act: the traveller ASKS - this day,
 * this departure, this many of us - and the owner answers yes or no. Nothing
 * is held while they wait, because a boat that may still be refused is not a
 * boat anybody should plan a day around.
 *
 * THE APP STILL TAKES NO MONEY. `quoted_thb` is what the owner said the whole
 * boat costs, carried on the request so the sum cannot move between the
 * asking and the answering. It is paid at the pier or to the boat's own
 * PromptPay, exactly as a fare is, and an accepted request is a promise
 * between two people - not a receipt.
 *
 * ONLY A CHECKED BOAT CAN BE ASKED. A whole-boat price is a larger sum than a
 * fare, and `registeredCrossings` already refuses to show an unchecked boat
 * to travellers for exactly that reason. The same rule holds here.
 *
 * TWO RULES LIVE IN THE DATABASE, NOT HERE. A unique index makes one live
 * request per traveller, boat and sailing, so a double-tapped button is one
 * request; another makes a boat hireable once for a given sailing, so two
 * owners' taps racing each other end with one accepted and the other refused
 * by SQLite rather than by whichever ran last. This file catches those two
 * refusals and says what they mean - it does not try to check first and hope
 * nothing changes in between.
 */

import { randomUUID } from 'node:crypto';
import { hiresWhole, islandDateKey, type RegisteredBoat } from '@chivago/core';
import { boatById } from './boat-desk-service.ts';
import { row, rows, transact, type DB } from './db.ts';

/** How far ahead somebody may ask. Beyond this nobody knows the weather. */
export const CHARTER_DAYS_AHEAD = 180;

/** The longest note a traveller can attach to the ask. */
export const CHARTER_NOTE_MAX = 400;

export type CharterStatus = 'asked' | 'accepted' | 'declined' | 'withdrawn';

export interface CharterRequest {
  id: string;
  boatId: string;
  boatName: string;
  departDate: string;
  departTime: string;
  people: number;
  /** The whole-boat price as it stood when the request was made. */
  quotedThb: number;
  note: string | null;
  status: CharterStatus;
  askedAt: string;
  decidedAt: string | null;
  /** The owner's own words when they declined. */
  decidedBecause: string | null;
  /** Who asked. Only ever filled in for the owner's own inbox. */
  askedBy?: string;
}

export class CharterRefused extends Error {
  code: string;
  status: number;
  constructor(code: string, message: string, status = 400) {
    super(message);
    this.name = 'CharterRefused';
    this.code = code;
    this.status = status;
  }
}

interface CharterRow {
  id: string;
  boat_id: string;
  boat_name: string | null;
  depart_date: string;
  depart_time: string;
  people: number;
  quoted_thb: number;
  note: string | null;
  status: CharterStatus;
  asked_at: string;
  decided_at: string | null;
  decided_because: string | null;
  asked_by: string | null;
}

const toRequest = (r: CharterRow): CharterRequest => ({
  id: r.id,
  boatId: r.boat_id,
  boatName: r.boat_name ?? '',
  departDate: r.depart_date,
  departTime: r.depart_time,
  people: r.people,
  quotedThb: r.quoted_thb,
  note: r.note,
  status: r.status,
  askedAt: r.asked_at,
  decidedAt: r.decided_at,
  decidedBecause: r.decided_because,
});

const SELECT = `SELECT c.id, c.boat_id, b.name AS boat_name, c.depart_date, c.depart_time, c.people,
    c.quoted_thb, c.note, c.status, c.asked_at, c.decided_at, c.decided_because, u.display_name AS asked_by
  FROM charter_requests c
  JOIN boats b ON b.id = c.boat_id
  LEFT JOIN users u ON u.id = c.user_id`;

/*
  WHICH UNIQUE INDEX SPOKE.

  SQLite names the COLUMNS in a uniqueness error, never the index:
    "UNIQUE constraint failed: charter_requests.boat_id, ... .user_id, ..."
  So the two are told apart by the one column they do not share. `user_id`
  appears only in `idx_charter_one_open`, the one-live-request-per-traveller
  rule; without it the error can only be `idx_charter_one_accepted`, the
  one-hire-per-sailing rule.
*/
const brokeUniqueness = (err: unknown): 'mine' | 'taken' | null => {
  const text = String(err);
  if (!text.includes('UNIQUE constraint failed') || !text.includes('charter_requests')) return null;
  return text.includes('user_id') ? 'mine' : 'taken';
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * Is this a day somebody could sail on?
 *
 * Today counts: a boat asked for at nine in the morning may well sail at
 * four. What the island's clock says is what matters, not the server's.
 */
function readDate(raw: unknown, now: Date): string {
  if (typeof raw !== 'string' || !DATE.test(raw)) {
    throw new CharterRefused('BAD_DATE', 'The day must be written as YYYY-MM-DD.');
  }
  const today = islandDateKey(now);
  if (raw < today) throw new CharterRefused('PAST_DAY', 'That day has gone. Choose today or later.');
  const limit = new Date(`${today}T00:00:00Z`);
  limit.setUTCDate(limit.getUTCDate() + CHARTER_DAYS_AHEAD);
  if (raw > limit.toISOString().slice(0, 10)) {
    throw new CharterRefused('TOO_FAR', `Boats can be asked for up to ${CHARTER_DAYS_AHEAD} days ahead.`);
  }
  return raw;
}

/**
 * The sailing asked for must be one the boat actually runs.
 *
 * A whole boat is still the boat's own day: it leaves when it leaves. Letting
 * somebody name any time at all would be inviting them to turn up at an hour
 * the crew is not there.
 */
function readTime(raw: unknown, boat: RegisteredBoat): string {
  if (typeof raw !== 'string' || !TIME.test(raw)) {
    throw new CharterRefused('BAD_TIME', 'The departure must be written as HH:MM.');
  }
  const sails = [...boat.timesOut, ...boat.timesBack];
  if (!sails.includes(raw)) {
    throw new CharterRefused('NOT_A_SAILING', 'This boat does not leave at that time.');
  }
  return raw;
}

/** The boat somebody may ask for: checked by the team, and priced whole. */
function askableBoat(db: DB, boatId: string): RegisteredBoat {
  const boat = boatById(db, boatId);
  if (!boat) throw new CharterRefused('NO_BOAT', 'No such boat.', 404);
  /*
    "Not checked yet" and "does not hire out whole" are told apart on purpose.
    The first is about us and will change; the second is the owner's answer.
  */
  if (boat.status !== 'verified') {
    throw new CharterRefused('NOT_VERIFIED', 'This boat has not been checked yet, so it cannot be hired.', 409);
  }
  if (!hiresWhole(boat)) {
    throw new CharterRefused('NOT_FOR_HIRE', 'This boat is not hired out whole.', 409);
  }
  return boat;
}

/** Ask for a whole boat. Nothing is held: the owner still has to say yes. */
export function askForBoat(
  db: DB, userId: string, boatId: string, raw: Record<string, unknown>, now = new Date(),
): CharterRequest {
  const boat = askableBoat(db, boatId);
  const departDate = readDate(raw.departDate, now);
  const departTime = readTime(raw.departTime, boat);

  const people = typeof raw.people === 'number' ? raw.people
    : typeof raw.people === 'string' && raw.people.trim() !== '' ? Number(raw.people.trim()) : Number.NaN;
  if (!Number.isInteger(people) || people < 1) {
    throw new CharterRefused('BAD_PEOPLE', 'How many are coming? A whole number, 1 or more.');
  }
  /*
    The owner counted the seats. More people than seats is not a booking that
    can be honoured, so it is refused here rather than discovered at the pier.
  */
  if (people > boat.seats) {
    throw new CharterRefused('TOO_MANY', `This boat takes ${boat.seats}. Ask for a smaller party or another boat.`);
  }

  const noteRaw = typeof raw.note === 'string' ? raw.note.trim() : '';
  if (noteRaw.length > CHARTER_NOTE_MAX) {
    throw new CharterRefused('NOTE_TOO_LONG', `Keep the note under ${CHARTER_NOTE_MAX} letters.`);
  }

  const at = now.toISOString();
  try {
    const id = randomUUID();
    db.prepare(`INSERT INTO charter_requests
      (id, boat_id, user_id, depart_date, depart_time, people, quoted_thb, note, status, asked_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'asked', ?)`)
      .run(id, boat.id, userId, departDate, departTime, people, boat.wholeBoatThb, noteRaw || null, at);
    return toRequest(row<CharterRow>(db.prepare(`${SELECT} WHERE c.id = ?`).get(id))!);
  } catch (err) {
    /*
      The unique index spoke. Either this traveller already has a live request
      for this sailing - a second tap on the same button - or the boat is
      already hired out that day. Both are answers, not faults.
    */
    const broke = brokeUniqueness(err);
    if (broke === 'mine') {
      throw new CharterRefused('ALREADY_ASKED', 'You have already asked for this boat on that sailing.', 409);
    }
    if (broke === 'taken') {
      throw new CharterRefused('ALREADY_TAKEN', 'This boat is already hired out for that sailing.', 409);
    }
    throw err;
  }
}

/** This traveller's own asks, newest first. */
export function askedBy(db: DB, userId: string): CharterRequest[] {
  return rows<CharterRow>(db.prepare(`${SELECT} WHERE c.user_id = ? ORDER BY c.asked_at DESC`).all(userId))
    .map(toRequest);
}

/** Take back an ask the owner has not answered. */
export function withdrawAsk(db: DB, userId: string, id: string, now = new Date()): CharterRequest {
  const found = row<{ status: CharterStatus }>(
    db.prepare('SELECT status FROM charter_requests WHERE id = ? AND user_id = ?').get(id, userId),
  );
  if (!found) throw new CharterRefused('NO_REQUEST', 'No such request.', 404);
  if (found.status !== 'asked') {
    throw new CharterRefused('ALREADY_DECIDED', 'This one has been answered already.', 409);
  }
  db.prepare("UPDATE charter_requests SET status = 'withdrawn', decided_at = ? WHERE id = ? AND status = 'asked'")
    .run(now.toISOString(), id);
  return toRequest(row<CharterRow>(db.prepare(`${SELECT} WHERE c.id = ?`).get(id))!);
}

// ---------------------------------------------------------------------------
// The owner's side
// ---------------------------------------------------------------------------

/** The caller's own boat, or a refusal. Nobody reads another boat's inbox. */
function ownBoatId(db: DB, userId: string): string {
  const found = row<{ id: string }>(db.prepare('SELECT id FROM boats WHERE owner_user_id = ?').get(userId));
  if (!found) throw new CharterRefused('NO_BOAT', 'Register your boat first.', 404);
  return found.id;
}

/**
 * What is waiting for this owner, and what they have answered.
 *
 * Unanswered first, because that is the half with something to do in it.
 */
export function charterInbox(db: DB, userId: string): CharterRequest[] {
  const boatId = ownBoatId(db, userId);
  return rows<CharterRow>(db.prepare(
    `${SELECT} WHERE c.boat_id = ?
       ORDER BY CASE WHEN c.status = 'asked' THEN 0 ELSE 1 END, c.depart_date, c.depart_time`,
  ).all(boatId)).map((r) => ({ ...toRequest(r), askedBy: r.asked_by ?? '' }));
}

/** Say yes or no to one ask. The owner's boat only, and once. */
export function decideAsk(
  db: DB, userId: string, id: string, say: { accept: boolean; because?: unknown }, now = new Date(),
): CharterRequest {
  const boatId = ownBoatId(db, userId);
  const because = typeof say.because === 'string' ? say.because.trim() : '';
  if (because.length > CHARTER_NOTE_MAX) {
    throw new CharterRefused('NOTE_TOO_LONG', `Keep the reason under ${CHARTER_NOTE_MAX} letters.`);
  }

  return transact(db, () => {
    const found = row<{ status: CharterStatus }>(
      db.prepare('SELECT status FROM charter_requests WHERE id = ? AND boat_id = ?').get(id, boatId),
    );
    /*
      A request for somebody else's boat and a request that does not exist get
      the same answer. An owner has no business learning that another boat has
      a booking with this id.
    */
    if (!found) throw new CharterRefused('NO_REQUEST', 'No such request.', 404);
    if (found.status !== 'asked') {
      throw new CharterRefused('ALREADY_DECIDED', 'This one has been answered already.', 409);
    }

    const at = now.toISOString();
    try {
      /*
        Conditional on `status = 'asked'`: two taps arriving together leave one
        change and one that changed nothing, and the second is told so.
      */
      const changed = db.prepare(
        `UPDATE charter_requests SET status = ?, decided_at = ?, decided_because = ?
          WHERE id = ? AND status = 'asked'`,
      ).run(say.accept ? 'accepted' : 'declined', at, because || null, id).changes;
      if (!changed) throw new CharterRefused('ALREADY_DECIDED', 'This one has been answered already.', 409);
    } catch (err) {
      if (brokeUniqueness(err) === 'taken') {
        throw new CharterRefused('ALREADY_TAKEN', 'The boat is already hired out for that sailing.', 409);
      }
      throw err;
    }
    return toRequest(row<CharterRow>(db.prepare(`${SELECT} WHERE c.id = ?`).get(id))!);
  });
}
