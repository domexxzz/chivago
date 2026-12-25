/**
 * Asking for the whole boat.
 *
 * A seat hold is a claim on one place aboard a sailing that is going anyway.
 * Hiring the whole boat is a different act: the traveller ASKS - this day,
 * this way, this departure, this many of us - and the owner answers yes or
 * no. Nothing is held while they wait, because a boat that may still be
 * refused is not a boat anybody should plan a day around.
 *
 * A YES TAKES THE SAILING. From then on it sells no seats (`holdSeats` in
 * boat-service.ts reads `hiredTimes`), and a yes is refused while anybody
 * holds a seat on it. One boat goes one way at a time: either it is full of
 * strangers or it is somebody's, never both.
 *
 * THE APP STILL TAKES NO MONEY. `quoted_thb` is what the owner said the whole
 * boat costs, carried on the request so the sum cannot move between the
 * asking and the answering. It is paid at the pier or to the boat's own
 * PromptPay, exactly as a fare is, and an accepted request is a promise
 * between two people - not a receipt. Either of them can call it off until
 * the boat leaves, and the other is told.
 *
 * ONLY A CHECKED BOAT CAN BE ASKED, OR SAY YES. A whole-boat price is a larger
 * sum than a fare, and `registeredCrossings` already refuses to show an
 * unchecked boat to travellers for exactly that reason. The same rule holds
 * here. A boat back with the team can still say no.
 *
 * TWO RULES LIVE IN THE DATABASE, NOT HERE. A unique index makes one live
 * request per traveller, boat and sailing, so a double-tapped button is one
 * request; another makes a boat hireable once for a given sailing. This file
 * looks first, inside one transaction, so the refusal can say something
 * useful - and the indexes hold even if it is wrong.
 */

import { randomUUID } from 'node:crypto';
import {
  CHARTER_ASKS_A_DAY, CHARTER_DAYS_AHEAD, CHARTER_NOTE_MAX, CHARTER_OPEN_ASKS,
  hasLeft, hiresWhole, isCalendarDate, islandDateKey,
  type CharterDirection, type CharterRequest, type CharterStatus, type NotificationKind, type RegisteredBoat,
} from '@chivago/core';
import { askerName } from './boat-charter-upkeep.ts';
import { boatById, crossingIdsOf } from './boat-desk-service.ts';
import { hiredTimes } from './boat-service.ts';
import { row, rows, transact, type DB } from './db.ts';
import { enqueue } from './notification-service.ts';

export { CHARTER_ASKS_A_DAY, CHARTER_DAYS_AHEAD, CHARTER_NOTE_MAX, CHARTER_OPEN_ASKS };
export type { CharterRequest };

const DAY_MS = 24 * 60 * 60 * 1000;

export class CharterRefused extends Error {
  readonly code: string;
  readonly status: number;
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
  boat_name: string;
  from_pier_id: string;
  to_pier_id: string;
  boat_status: RegisteredBoat['status'];
  owner_user_id: string;
  user_id: string;
  direction: CharterDirection;
  depart_date: string;
  depart_time: string;
  people: number;
  quoted_thb: number;
  note: string | null;
  status: CharterStatus;
  asked_at: string;
  decided_at: string | null;
  decided_because: string | null;
  cancelled_by: 'traveller' | 'owner' | null;
  asked_by: string | null;
}

const toRequest = (r: CharterRow): CharterRequest => ({
  id: r.id,
  boatId: r.boat_id,
  boatName: r.boat_name,
  boatChecked: r.boat_status === 'verified',
  direction: r.direction,
  fromPierId: r.direction === 'out' ? r.from_pier_id : r.to_pier_id,
  toPierId: r.direction === 'out' ? r.to_pier_id : r.from_pier_id,
  departDate: r.depart_date,
  departTime: r.depart_time,
  people: r.people,
  quotedThb: r.quoted_thb,
  note: r.note,
  status: r.status,
  askedAt: r.asked_at,
  decidedAt: r.decided_at,
  decidedBecause: r.decided_because,
  cancelledBy: r.cancelled_by,
});

const SELECT = `SELECT c.*, b.name AS boat_name, b.status AS boat_status, b.from_pier_id, b.to_pier_id, b.owner_user_id,
    u.display_name AS asked_by
  FROM charter_requests c
  JOIN boats b ON b.id = c.boat_id
  LEFT JOIN users u ON u.id = c.user_id`;

const requestRow = (db: DB, id: string): CharterRow | undefined =>
  row<CharterRow>(db.prepare(`${SELECT} WHERE c.id = ?`).get(id));

/*
  A request that is not theirs and a request that does not exist get the same
  answer. Nobody has any business learning that another boat has a booking
  with this id.
*/
const noRequest = () => new CharterRefused('CHARTER_NO_REQUEST', 'No such request.', 404);
const answered = () => new CharterRefused('CHARTER_ANSWERED', 'This one has been answered already.', 409);
const sailed = () => new CharterRefused('SAILING_LEFT', 'That sailing has already gone.', 409);

// ---------------------------------------------------------------------------
// Reading an ask
// ---------------------------------------------------------------------------

/**
 * Is this a day somebody could sail on?
 *
 * Today counts: a boat asked for at nine in the morning may well sail at
 * four. What the island's clock says is what matters, not the server's.
 */
function readDate(raw: unknown, now: Date): string {
  if (typeof raw !== 'string' || !isCalendarDate(raw)) {
    throw new CharterRefused('CHARTER_BAD_DAY', 'The day must be a real one, written as YYYY-MM-DD.');
  }
  const last = new Date(`${islandDateKey(now)}T00:00:00Z`);
  last.setUTCDate(last.getUTCDate() + CHARTER_DAYS_AHEAD);
  if (raw > last.toISOString().slice(0, 10)) {
    throw new CharterRefused('CHARTER_TOO_FAR_AHEAD', `Boats can be asked for up to ${CHARTER_DAYS_AHEAD} days ahead.`);
  }
  return raw;
}

/**
 * The sailing asked for must be one the boat actually runs, that way.
 *
 * A whole boat is still the boat's own day: it leaves when it leaves. Letting
 * somebody name any time at all would be inviting them to turn up at an hour
 * the crew is not there.
 */
const runs = (boat: RegisteredBoat, direction: unknown, time: unknown): boolean =>
  (direction === 'out' ? boat.timesOut : direction === 'back' ? boat.timesBack : []).some((t) => t === time);

const notASailing = () => new CharterRefused('CHARTER_NOT_A_SAILING', 'This boat does not leave at that time.', 409);

function readSailing(
  raw: Record<string, unknown>, boat: RegisteredBoat, now: Date,
): { direction: CharterDirection; departDate: string; departTime: string } {
  const departDate = readDate(raw.departDate, now);
  if (!runs(boat, raw.direction, raw.departTime)) throw notASailing();
  const departTime = raw.departTime as string;
  if (hasLeft(departDate, departTime, now)) throw sailed();
  return { direction: raw.direction as CharterDirection, departDate, departTime };
}

const tooMany = (boat: RegisteredBoat) => new CharterRefused(
  'CHARTER_TOO_MANY_PEOPLE', `This boat takes ${boat.seats}. Ask for a smaller party or another boat.`,
);

function readPeople(raw: unknown, boat: RegisteredBoat): number {
  const people = typeof raw === 'number' ? raw
    : typeof raw === 'string' && raw.trim() !== '' ? Number(raw.trim()) : Number.NaN;
  if (!Number.isInteger(people) || people < 1) {
    throw new CharterRefused('CHARTER_BAD_PEOPLE', 'How many are coming? A whole number, 1 or more.');
  }
  /*
    The owner counted the seats. More people than seats is not a booking that
    can be honoured, so it is refused here rather than discovered at the pier.
  */
  if (people > boat.seats) throw tooMany(boat);
  return people;
}

/** A note or a reason, trimmed. Empty is null. */
function readWords(raw: unknown): string | null {
  const words = typeof raw === 'string' ? raw.trim() : '';
  if (words.length > CHARTER_NOTE_MAX) {
    throw new CharterRefused('CHARTER_NOTE_TOO_LONG', `Keep it under ${CHARTER_NOTE_MAX} letters.`);
  }
  return words || null;
}

/** The boat somebody may ask for: checked by the team, and priced whole. */
function askableBoat(db: DB, boatId: string, userId: string): RegisteredBoat & { wholeBoatThb: number } {
  const boat = boatById(db, boatId);
  if (!boat) throw new CharterRefused('CHARTER_NO_BOAT', 'No such boat.', 404);
  if (ownerOf(db, boatId) === userId) throw new CharterRefused('OWN_BOAT', 'This is your own boat.', 400);
  /*
    "Not checked yet" and "does not hire out whole" are told apart on purpose.
    The first is about us and will change; the second is the owner's answer.
  */
  if (boat.status !== 'verified') throw notChecked();
  if (boat.wholeBoatThb === null || !hiresWhole(boat)) {
    throw new CharterRefused('CHARTER_NOT_FOR_HIRE', 'This boat is not hired out whole.', 409);
  }
  return { ...boat, wholeBoatThb: boat.wholeBoatThb };
}

const notChecked = () =>
  new CharterRefused('BOAT_NOT_CHECKED', 'This boat is waiting for the ChivarGo team to check it.', 409);

const ownerOf = (db: DB, boatId: string): string | undefined =>
  row<{ owner_user_id: string }>(db.prepare('SELECT owner_user_id FROM boats WHERE id = ?').get(boatId))?.owner_user_id;

// ---------------------------------------------------------------------------
// Whether the sailing is free
// ---------------------------------------------------------------------------

interface Sailing { boatId: string; direction: CharterDirection; departDate: string; departTime: string }

const crossingOf = (s: Sailing): string => crossingIdsOf(s.boatId)[s.direction === 'out' ? 0 : 1];

const isHired = (db: DB, s: Sailing): boolean => hiredTimes(db, crossingOf(s), s.departDate).includes(s.departTime);

/** Who holds seats on it. A cancelled hold has given them back. */
const seatHolders = (db: DB, s: Sailing): string[] => rows<{ user_id: string }>(
  db.prepare(`SELECT user_id FROM seat_holds
    WHERE resource_kind = 'boat' AND resource_id = ? AND depart_date = ? AND depart_time = ? AND status = 'open'`)
    .all(crossingOf(s), s.departDate, s.departTime),
).map((r) => r.user_id);

const taken = () => new CharterRefused('CHARTER_TAKEN', 'This boat is already hired out for that sailing.', 409);
const seatsBooked = () =>
  new CharterRefused('CHARTER_SEATS_BOOKED', 'Somebody has seats on that sailing, so the whole boat is not free.', 409);

/**
 * Refuse an ask that could not be said yes to today. Asking is free, but a
 * traveller left waiting for a yes that cannot come has lost the time they
 * needed to find another boat.
 */
function refuseIfTaken(db: DB, userId: string, s: Sailing): void {
  const mine = row<{ id: string }>(db.prepare(`SELECT id FROM charter_requests
    WHERE user_id = ? AND boat_id = ? AND direction = ? AND depart_date = ? AND depart_time = ?
      AND status IN ('asked', 'accepted')`).get(userId, s.boatId, s.direction, s.departDate, s.departTime));
  if (mine) {
    throw new CharterRefused('CHARTER_ALREADY_ASKED', 'You have already asked for this boat on that sailing.', 409);
  }
  if (isHired(db, s)) throw taken();
  const holders = seatHolders(db, s);
  if (holders.includes(userId)) {
    throw new CharterRefused('CHARTER_OWN_SEATS', 'You hold seats on that sailing. Give them back first.', 409);
  }
  if (holders.length > 0) throw seatsBooked();
}

/** One traveller cannot fill the boats' inboxes, by asking or by asking and taking back. */
function refuseIfTooMany(db: DB, userId: string, now: Date): void {
  const counted = row<{ waiting: number | null; today: number | null }>(db.prepare(`SELECT
      SUM(status = 'asked' AND depart_date >= ?) AS waiting,
      SUM(asked_at > ?) AS today
    FROM charter_requests WHERE user_id = ?`)
    .get(islandDateKey(now), new Date(now.getTime() - DAY_MS).toISOString(), userId));
  if ((counted?.waiting ?? 0) >= CHARTER_OPEN_ASKS || (counted?.today ?? 0) >= CHARTER_ASKS_A_DAY) {
    throw new CharterRefused('CHARTER_TOO_MANY_ASKS', 'Wait for an answer before asking for more boats.', 429);
  }
}

// ---------------------------------------------------------------------------
// Telling the other side
// ---------------------------------------------------------------------------

/** Who and which boat, never the note or the reason: a lock screen is read by anybody. */
function tell(
  db: DB, who: 'owner' | 'traveller', kind: Extract<NotificationKind, `charter_${string}`>, r: CharterRow, now: Date,
): void {
  enqueue(db, {
    userId: who === 'owner' ? r.owner_user_id : r.user_id,
    kind,
    params: who === 'owner' ? { guest: askerName(r.asked_by) } : { boat: r.boat_name },
    data: { screen: who === 'owner' ? 'boatDesk' : 'boats' },
    dedupeKey: `${kind}:${r.id}`,
    now,
  });
}

/**
 * Move a request on, if it is still what it was when it was read. Two taps
 * arriving together leave one change and one that is told it was too late.
 */
function move(
  db: DB, r: CharterRow, to: Exclude<CharterStatus, 'asked'>, now: Date,
  say: { because?: string | null; cancelledBy?: 'traveller' | 'owner' } = {},
): CharterRow {
  const changed = db.prepare(`UPDATE charter_requests
      SET status = ?, decided_at = ?, decided_because = ?, cancelled_by = ?
    WHERE id = ? AND status = ?`)
    .run(to, now.toISOString(), say.because ?? null, say.cancelledBy ?? null, r.id, r.status).changes;
  if (!changed) throw answered();
  return requestRow(db, r.id)!;
}

// ---------------------------------------------------------------------------
// The traveller's side
// ---------------------------------------------------------------------------

/** Ask for a whole boat. Nothing is held: the owner still has to say yes. */
export function askForBoat(
  db: DB, userId: string, boatId: string, raw: Record<string, unknown>, now = new Date(),
): CharterRequest {
  return transact(db, () => {
    const boat = askableBoat(db, boatId, userId);
    const sailing: Sailing = { boatId, ...readSailing(raw, boat, now) };
    const people = readPeople(raw.people, boat);
    const note = readWords(raw.note);
    /*
      The price they were looking at. If the owner changed it while the form
      was open, the ask would carry a sum the traveller never saw.
    */
    if (raw.expectedThb !== boat.wholeBoatThb) {
      throw new CharterRefused('CHARTER_PRICE_CHANGED', 'The price has changed. Look at it again before asking.', 409);
    }
    refuseIfTaken(db, userId, sailing);
    refuseIfTooMany(db, userId, now);

    const id = randomUUID();
    db.prepare(`INSERT INTO charter_requests
      (id, boat_id, user_id, direction, depart_date, depart_time, people, quoted_thb, note, status, asked_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'asked', ?)`)
      .run(id, boatId, userId, sailing.direction, sailing.departDate, sailing.departTime,
        people, boat.wholeBoatThb, note, now.toISOString());
    const asked = requestRow(db, id)!;
    tell(db, 'owner', 'charter_asked', asked, now);
    return toRequest(asked);
  });
}

/** This traveller's own asks from today on, the soonest sailing first. */
export function askedBy(db: DB, userId: string, now = new Date()): CharterRequest[] {
  return rows<CharterRow>(db.prepare(
    `${SELECT} WHERE c.user_id = ? AND c.depart_date >= ? ORDER BY c.depart_date, c.depart_time, c.asked_at DESC`,
  ).all(userId, islandDateKey(now))).map(toRequest);
}

/**
 * Take back an ask, or call off a hire the owner already said yes to. The
 * first costs nobody anything; the second frees a sailing the owner was
 * keeping, so it is a `cancelled` they are told about.
 */
export function withdrawAsk(db: DB, userId: string, id: string, now = new Date()): CharterRequest {
  return transact(db, () => {
    const found = requestRow(db, id);
    if (!found || found.user_id !== userId) throw noRequest();
    if (found.status === 'asked') return toRequest(move(db, found, 'withdrawn', now));
    if (found.status !== 'accepted') throw answered();
    if (hasLeft(found.depart_date, found.depart_time, now)) throw sailed();
    const off = move(db, found, 'cancelled', now, { cancelledBy: 'traveller' });
    tell(db, 'owner', 'charter_called_off', off, now);
    return toRequest(off);
  });
}

// ---------------------------------------------------------------------------
// The owner's side
// ---------------------------------------------------------------------------

/** The caller's own boat, or a refusal. Nobody reads another boat's inbox. */
function ownBoat(db: DB, userId: string): RegisteredBoat {
  const found = row<{ id: string }>(db.prepare('SELECT id FROM boats WHERE owner_user_id = ?').get(userId));
  if (!found) throw new CharterRefused('NO_BOAT', 'Register your boat first.', 404);
  return boatById(db, found.id)!;
}

function ownRequest(db: DB, boat: RegisteredBoat, id: string): CharterRow {
  const found = requestRow(db, id);
  if (!found || found.boat_id !== boat.id) throw noRequest();
  return found;
}

/**
 * What is waiting for this owner from today on, and what they have answered.
 *
 * Unanswered first, because that is the half with something to do in it.
 */
export function charterInbox(db: DB, userId: string, now = new Date()): CharterRequest[] {
  const boat = ownBoat(db, userId);
  return rows<CharterRow>(db.prepare(
    `${SELECT} WHERE c.boat_id = ? AND c.depart_date >= ?
       ORDER BY CASE WHEN c.status = 'asked' THEN 0 ELSE 1 END, c.depart_date, c.depart_time, c.asked_at`,
  ).all(boat.id, islandDateKey(now))).map((r) => ({ ...toRequest(r), askedBy: askerName(r.asked_by) }));
}

/** Everything that must still be true at the moment a boat says yes. */
function refuseYes(db: DB, boat: RegisteredBoat, r: CharterRow, now: Date): void {
  if (hasLeft(r.depart_date, r.depart_time, now)) throw sailed();
  if (boat.status !== 'verified') throw notChecked();
  if (!runs(boat, r.direction, r.depart_time)) throw notASailing();
  if (r.people > boat.seats) throw tooMany(boat);
  const sailing: Sailing = {
    boatId: boat.id, direction: r.direction, departDate: r.depart_date, departTime: r.depart_time,
  };
  if (isHired(db, sailing)) throw taken();
  if (seatHolders(db, sailing).length > 0) throw seatsBooked();
}

/** Say yes or no to one ask. The owner's boat only, and once. */
export function decideAsk(
  db: DB, userId: string, id: string, say: { accept: boolean; because?: unknown }, now = new Date(),
): CharterRequest {
  return transact(db, () => {
    const boat = ownBoat(db, userId);
    const because = readWords(say.because);
    const found = ownRequest(db, boat, id);
    if (found.status !== 'asked') throw answered();
    if (say.accept) refuseYes(db, boat, found, now);
    const decided = move(db, found, say.accept ? 'accepted' : 'declined', now, { because });
    tell(db, 'traveller', say.accept ? 'charter_accepted' : 'charter_declined', decided, now);
    return toRequest(decided);
  });
}

/**
 * The owner calls off a hire they said yes to: rough sea, a broken engine.
 * It needs a reason, because somebody has planned a day around that yes.
 */
export function cancelHire(db: DB, userId: string, id: string, because: unknown, now = new Date()): CharterRequest {
  return transact(db, () => {
    const boat = ownBoat(db, userId);
    const found = ownRequest(db, boat, id);
    if (found.status !== 'accepted') throw answered();
    if (hasLeft(found.depart_date, found.depart_time, now)) throw sailed();
    const why = readWords(because);
    if (why === null) throw new CharterRefused('CHARTER_NEEDS_REASON', 'Say why, so they can plan around it.');
    const off = move(db, found, 'cancelled', now, { because: why, cancelledBy: 'owner' });
    tell(db, 'traveller', 'charter_cancelled', off, now);
    return toRequest(off);
  });
}
