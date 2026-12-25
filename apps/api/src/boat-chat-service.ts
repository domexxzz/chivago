/**
 * A traveller talking to a boat. The rules and the words are in
 * `packages/core/src/boat-chat.ts`; this file reads and writes rows.
 *
 * THE TRAVELLER NAMES THE BOAT; THE BOAT NEVER NAMES A BOAT. A traveller's
 * calls take a boat id, because they may write to several. The desk's calls
 * resolve the caller's own boat (`myBoat`, the same as the boat desk), so a
 * seller cannot open another boat's threads by naming it. A thread that is
 * not theirs answers NOT_FOUND, like one that does not exist.
 *
 * ONLY THE TRAVELLER OPENS A THREAD. `replyFromBoat` writes only where the
 * traveller has already written, so a business cannot message strangers.
 */

import { randomUUID } from 'node:crypto';
import {
  BOAT_CHAT_HOURLY_LIMIT, chatPreview, islandDateKey, readChatBody,
  type BoatChatMessage, type BoatChatProblem, type BoatChatSide, type BoatDeskBooking,
  type BoatDeskChat, type TravellerBoatChat,
} from '@chivago/core';
import { hasLiveHire } from './boat-charter-upkeep.ts';
import { row, rows, transact, type DB } from './db.ts';
import { BOOKING_SELECT, crossingIdsOf, myBoat, toBooking, type BookingRow } from './boat-desk-service.ts';
import { enqueue } from './notification-service.ts';

/** Refused for a reason the caller should hear, not a bug. */
export class BoatChatRefused extends Error {
  readonly code: string;
  readonly status: number;
  readonly problem: BoatChatProblem | null;
  constructor(code: string, message: string, status = 400, problem: BoatChatProblem | null = null) {
    super(message);
    this.name = 'BoatChatRefused';
    this.code = code;
    this.status = status;
    this.problem = problem;
  }
}

/** The most recent messages a thread returns. A pier question is short. */
const THREAD_LIMIT = 200;
const HOUR_MS = 60 * 60 * 1000;

interface MessageRow {
  id: string;
  from_side: BoatChatSide;
  body: string;
  sent_at: string;
  read_at: string | null;
}

interface LastRow {
  key: string;
  name: string | null;
  from_side: BoatChatSide;
  body: string;
  sent_at: string;
  unread: number;
}

const toMessage = (r: MessageRow, me: BoatChatSide): BoatChatMessage => ({
  id: r.id,
  from: r.from_side,
  body: r.body,
  sentAt: r.sent_at,
  readAt: r.read_at,
  mine: r.from_side === me,
});

const other = (side: BoatChatSide): BoatChatSide => (side === 'traveller' ? 'boat' : 'traveller');

function threadMessages(db: DB, boatId: string, travellerId: string, me: BoatChatSide): BoatChatMessage[] {
  return rows<MessageRow>(db.prepare(`SELECT id, from_side, body, sent_at, read_at FROM (
      SELECT rowid AS seq, id, from_side, body, sent_at, read_at FROM boat_messages
      WHERE boat_id = ? AND traveller_id = ?
      ORDER BY sent_at DESC, rowid DESC LIMIT ?
    ) ORDER BY sent_at, seq`).all(boatId, travellerId, THREAD_LIMIT)).map((r) => toMessage(r, me));
}

/** Opening a thread reads what the OTHER side wrote, and nothing else. */
function markRead(db: DB, boatId: string, travellerId: string, reader: BoatChatSide, now: Date): void {
  db.prepare(`UPDATE boat_messages SET read_at = ?
    WHERE boat_id = ? AND traveller_id = ? AND from_side = ? AND read_at IS NULL`)
    .run(now.toISOString(), boatId, travellerId, other(reader));
}

const threadExists = (db: DB, boatId: string, travellerId: string): boolean =>
  row(db.prepare('SELECT 1 AS x FROM boat_messages WHERE boat_id = ? AND traveller_id = ? LIMIT 1')
    .get(boatId, travellerId)) !== undefined;

function readBody(raw: unknown): string {
  const read = readChatBody(raw);
  if ('problem' in read) throw new BoatChatRefused('INVALID_MESSAGE', 'That message cannot be sent.', 400, read.problem);
  return read.body;
}

/**
 * Store one message, and tell the other side if this starts an unread run.
 *
 * One push per run, not per line: if the other side already has something
 * unread from this side, they have been told. `notify` gets the id of the
 * message that starts the run, which is the push's dedupe key - so the same
 * run can never be told twice. The push carries who, never what - see
 * `boat_chat_to_boat` in core's strings.
 */
function write(
  db: DB,
  args: { boatId: string; travellerId: string; from: BoatChatSide; body: string; notify: (messageId: string) => void; now: Date },
): BoatChatMessage {
  return transact(db, () => {
    const since = new Date(args.now.getTime() - HOUR_MS).toISOString();
    const recent = row<{ n: number }>(db.prepare(args.from === 'traveller'
      ? "SELECT COUNT(*) AS n FROM boat_messages WHERE from_side = 'traveller' AND traveller_id = ? AND sent_at > ?"
      : "SELECT COUNT(*) AS n FROM boat_messages WHERE from_side = 'boat' AND boat_id = ? AND sent_at > ?")
      .get(args.from === 'traveller' ? args.travellerId : args.boatId, since))?.n ?? 0;
    if (recent >= BOAT_CHAT_HOURLY_LIMIT) {
      throw new BoatChatRefused('TOO_MANY_MESSAGES', 'That is a lot of messages. Wait a little and try again.', 429);
    }

    const alreadyTold = row(db.prepare(`SELECT 1 AS x FROM boat_messages
      WHERE boat_id = ? AND traveller_id = ? AND from_side = ? AND read_at IS NULL LIMIT 1`)
      .get(args.boatId, args.travellerId, args.from)) !== undefined;

    const id = randomUUID();
    db.prepare(`INSERT INTO boat_messages (id, boat_id, traveller_id, from_side, body, sent_at)
      VALUES (?, ?, ?, ?, ?, ?)`).run(id, args.boatId, args.travellerId, args.from, args.body, args.now.toISOString());
    if (!alreadyTold) args.notify(id);

    return toMessage(row<MessageRow>(db.prepare(
      'SELECT id, from_side, body, sent_at, read_at FROM boat_messages WHERE id = ?',
    ).get(id))!, args.from);
  });
}

/** The name a person gave, or empty. Never "ChivarGo": that would read as a message from us. */
const displayName = (db: DB, userId: string): string =>
  (row<{ display_name: string | null }>(db.prepare('SELECT display_name FROM users WHERE id = ?').get(userId))
    ?.display_name ?? '').trim();

// ---------------------------------------------------------------------------
// The traveller's side
// ---------------------------------------------------------------------------

interface ChatBoatRow { id: string; owner_user_id: string; name: string; contact: string | null; status: string }

const chatBoat = (db: DB, boatId: string): ChatBoatRow | undefined =>
  row<ChatBoatRow>(db.prepare('SELECT id, owner_user_id, name, contact, status FROM boats WHERE id = ?').get(boatId));

/** A traveller writes to a boat. The first word needs a boat the team checked. */
export function sendToBoat(db: DB, travellerId: string, boatId: string, raw: unknown, now = new Date()): BoatChatMessage {
  const boat = chatBoat(db, boatId);
  if (!boat) throw new BoatChatRefused('NOT_FOUND', 'No such boat.', 404);
  if (boat.owner_user_id === travellerId) throw new BoatChatRefused('OWN_BOAT', 'This is your own boat.', 400);
  /*
    Every traveller message needs a checked boat, not only the first: a boat
    sent back to the team changed its name or its PromptPay, and until the
    team has looked again it is not the boat the traveller started talking to.
    The boat can still answer (`replyFromBoat`), so nobody is left hanging.
    Somebody that boat already said yes to is not starting anything: they have
    a sailing to ask about, and this is the only way to ask.
  */
  if (boat.status !== 'verified' && !hasLiveHire(db, boatId, travellerId, now)) {
    throw new BoatChatRefused('BOAT_NOT_CHECKED', 'This boat is waiting for the ChivarGo team to check it.', 409);
  }
  const body = readBody(raw);
  return write(db, {
    boatId, travellerId, from: 'traveller', body, now,
    notify: (messageId) => {
      enqueue(db, {
        userId: boat.owner_user_id,
        kind: 'boat_chat_to_boat',
        params: { guest: displayName(db, travellerId) || 'Traveller' },
        data: { screen: 'boatDesk' },
        dedupeKey: `boat-chat:${messageId}`,
        now,
      });
    },
  });
}

/**
 * One thread, from the traveller's side. Reading it reads the boat's lines.
 *
 * A boat the traveller never wrote to answers an empty thread rather than a
 * refusal: the screen opens on "ask them something", and whether the boat
 * takes the first message is said when it is sent.
 */
export function travellerThread(
  db: DB, travellerId: string, boatId: string, now = new Date(),
): { boat: { id: string; name: string; contact: string | null; open: boolean }; messages: BoatChatMessage[] } {
  const boat = chatBoat(db, boatId);
  if (!boat) throw new BoatChatRefused('NOT_FOUND', 'No such boat.', 404);
  return transact(db, () => {
    markRead(db, boatId, travellerId, 'traveller', now);
    return {
      /*
        The boat's other way to reach it only while the team stands behind
        it. A refused boat's phone number is not handed to whoever holds its
        id, and a boat being checked again may have changed it.
      */
      boat: { id: boat.id, name: boat.name, contact: boat.status === 'verified' ? boat.contact : null, open: boat.status === 'verified' },
      messages: threadMessages(db, boatId, travellerId, 'traveller'),
    };
  });
}

/** Every boat a traveller has written to, the latest conversation first. */
export function travellerChats(db: DB, travellerId: string): TravellerBoatChat[] {
  return rows<LastRow>(db.prepare(`SELECT m.boat_id AS key, b.name AS name, m.from_side, m.body, m.sent_at,
      (SELECT COUNT(*) FROM boat_messages u
        WHERE u.boat_id = m.boat_id AND u.traveller_id = m.traveller_id
          AND u.from_side = 'boat' AND u.read_at IS NULL) AS unread
    FROM boat_messages m JOIN boats b ON b.id = m.boat_id
    WHERE m.traveller_id = ? AND m.rowid = (
      SELECT l.rowid FROM boat_messages l WHERE l.boat_id = m.boat_id AND l.traveller_id = m.traveller_id
      ORDER BY l.sent_at DESC, l.rowid DESC LIMIT 1)
    ORDER BY m.sent_at DESC`).all(travellerId)).map((r) => ({
    boatId: r.key,
    boatName: r.name ?? '',
    last: { from: r.from_side, body: chatPreview(r.body), sentAt: r.sent_at },
    unread: r.unread,
  }));
}

// ---------------------------------------------------------------------------
// The boat's side
// ---------------------------------------------------------------------------

/** Every traveller who wrote to the caller's boat, the latest first. */
export function deskChats(db: DB, ownerId: string): BoatDeskChat[] {
  const boat = myBoat(db, ownerId);
  return rows<LastRow>(db.prepare(`SELECT m.traveller_id AS key, u.display_name AS name, m.from_side, m.body, m.sent_at,
      (SELECT COUNT(*) FROM boat_messages x
        WHERE x.boat_id = m.boat_id AND x.traveller_id = m.traveller_id
          AND x.from_side = 'traveller' AND x.read_at IS NULL) AS unread
    FROM boat_messages m JOIN users u ON u.id = m.traveller_id
    WHERE m.boat_id = ? AND m.rowid = (
      SELECT l.rowid FROM boat_messages l WHERE l.boat_id = m.boat_id AND l.traveller_id = m.traveller_id
      ORDER BY l.sent_at DESC, l.rowid DESC LIMIT 1)
    ORDER BY m.sent_at DESC`).all(boat.id)).map((r) => ({
    travellerId: r.key,
    guestName: (r.name ?? '').trim() || '-',
    last: { from: r.from_side, body: chatPreview(r.body), sentAt: r.sent_at },
    unread: r.unread,
  }));
}

/**
 * One thread, from the boat's side, with the traveller's bookings on this
 * boat from today on - so "I transferred" can be checked against what they
 * booked without leaving the thread.
 */
export function deskThread(
  db: DB, ownerId: string, travellerId: string, now = new Date(),
): { travellerId: string; guestName: string; messages: BoatChatMessage[]; bookings: BoatDeskBooking[] } {
  const boat = myBoat(db, ownerId);
  if (!threadExists(db, boat.id, travellerId)) throw new BoatChatRefused('NOT_FOUND', 'No conversation with that traveller.', 404);
  const [out, back] = crossingIdsOf(boat.id);
  return transact(db, () => {
    markRead(db, boat.id, travellerId, 'boat', now);
    const bookings = rows<BookingRow>(db.prepare(`${BOOKING_SELECT}
      WHERE h.resource_kind = 'boat' AND h.resource_id IN (?, ?) AND h.user_id = ? AND h.depart_date >= ?
      ORDER BY h.depart_date, h.depart_time`).all(out, back, travellerId, islandDateKey(now))).map(toBooking);
    return {
      travellerId,
      guestName: displayName(db, travellerId) || '-',
      messages: threadMessages(db, boat.id, travellerId, 'boat'),
      bookings,
    };
  });
}

/** The boat answers - only in a thread the traveller opened. */
export function replyFromBoat(db: DB, ownerId: string, travellerId: string, raw: unknown, now = new Date()): BoatChatMessage {
  const boat = myBoat(db, ownerId);
  if (!threadExists(db, boat.id, travellerId)) throw new BoatChatRefused('NOT_FOUND', 'No conversation with that traveller.', 404);
  const body = readBody(raw);
  return write(db, {
    boatId: boat.id, travellerId, from: 'boat', body, now,
    notify: (messageId) => {
      enqueue(db, {
        userId: travellerId,
        kind: 'boat_chat_to_traveller',
        params: { boat: boat.name },
        data: { screen: 'boats' },
        dedupeKey: `boat-chat:${messageId}`,
        now,
      });
    },
  });
}
