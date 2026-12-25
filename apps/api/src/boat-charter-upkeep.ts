/**
 * Keeping hires true when something ELSE changes: the boat, or an account.
 *
 * A request keeps the day, the way, the time and the price it was made with,
 * but reads the piers from the boat. So a boat that changed its route would
 * change where a hired family is told to stand, and nobody would tell them.
 * The same goes for an account that is deleted: the rows go with it, and the
 * other side would find out at the pier.
 *
 * This file only reads and writes rows, and knows nothing of the services
 * around it, so the boat desk, the chat and account deletion can all ask it.
 */

import { cleanDisplayName, hasLeft, type CharterDirection, type RegisteredBoat } from '@chivago/core';
import { rows, type DB } from './db.ts';
import { enqueue } from './notification-service.ts';

/** What a push and an inbox call somebody who has no usable name. */
const NOBODY = 'Traveller';

/**
 * Who asked, fit for the owner's lock screen. A name is typed by anybody and
 * is not checked everywhere it is stored; one that is really a message
 * ("transfer a deposit to...") is not shown as a name.
 */
export const askerName = (stored: string | null): string => cleanDisplayName(stored) ?? NOBODY;

interface LiveRow {
  id: string;
  user_id: string;
  direction: CharterDirection;
  depart_date: string;
  depart_time: string;
  people: number;
  status: 'asked' | 'accepted';
}

/** Asked or accepted, and not gone yet. */
const liveOn = (db: DB, boatId: string, now: Date): LiveRow[] => rows<LiveRow>(
  db.prepare(`SELECT id, user_id, direction, depart_date, depart_time, people, status
    FROM charter_requests WHERE boat_id = ? AND status IN ('asked', 'accepted')`).all(boatId),
).filter((r) => !hasLeft(r.depart_date, r.depart_time, now));

type Shape = Pick<RegisteredBoat, 'fromPierId' | 'toPierId' | 'timesOut' | 'timesBack' | 'seats'>;

const routeMoved = (a: Pick<Shape, 'fromPierId' | 'toPierId'>, b: Pick<Shape, 'fromPierId' | 'toPierId'>): boolean =>
  a.fromPierId !== b.fromPierId || a.toPierId !== b.toPierId;

/** Would this change break a hire the owner already said yes to? */
export function breaksAHire(
  db: DB, boatId: string, from: Pick<Shape, 'fromPierId' | 'toPierId'>, to: Shape, now: Date,
): boolean {
  return liveOn(db, boatId, now).some((r) => r.status === 'accepted' && (
    routeMoved(from, to)
    || !(r.direction === 'out' ? to.timesOut : to.timesBack).includes(r.depart_time)
    || r.people > to.seats
  ));
}

const tellTraveller = (db: DB, r: LiveRow, boatName: string, now: Date): void => {
  const kind = r.status === 'accepted' ? 'charter_cancelled' : 'charter_declined';
  enqueue(db, {
    userId: r.user_id, kind, params: { boat: boatName }, data: { screen: 'boats' }, dedupeKey: `${kind}:${r.id}`, now,
  });
};

/** An ask for the old route is answered no. It was never an ask for the new one. */
export function declineAsksForOldRoute(
  db: DB, boat: { id: string; name: string }, from: Pick<Shape, 'fromPierId' | 'toPierId'>, to: Shape, now: Date,
): void {
  if (!routeMoved(from, to)) return;
  for (const r of liveOn(db, boat.id, now).filter((live) => live.status === 'asked')) {
    db.prepare(`UPDATE charter_requests SET status = 'declined', decided_at = ? WHERE id = ? AND status = 'asked'`)
      .run(now.toISOString(), r.id);
    tellTraveller(db, r, boat.name, now);
  }
}

/** Has this boat promised this traveller a sailing that has not gone yet? */
export const hasLiveHire = (db: DB, boatId: string, userId: string, now: Date): boolean =>
  liveOn(db, boatId, now).some((r) => r.status === 'accepted' && r.user_id === userId);

/**
 * Tell the other side before an account and its hires are deleted. Called
 * inside the deletion's own transaction, while the rows are still there.
 */
export function tellBeforeAccountGoes(db: DB, userId: string, now: Date): void {
  for (const boat of rows<{ id: string; name: string }>(
    db.prepare('SELECT id, name FROM boats WHERE owner_user_id = ?').all(userId),
  )) {
    for (const r of liveOn(db, boat.id, now)) tellTraveller(db, r, boat.name, now);
  }

  const mine = rows<Pick<LiveRow, 'id' | 'status' | 'depart_date' | 'depart_time'> & { owner_user_id: string }>(
    db.prepare(`SELECT c.id, c.status, c.depart_date, c.depart_time, b.owner_user_id
      FROM charter_requests c JOIN boats b ON b.id = c.boat_id WHERE c.user_id = ?`).all(userId),
  );
  for (const r of mine) {
    /* The owner's older notices about this person carried their name. */
    db.prepare(`UPDATE notifications SET params = ? WHERE dedupe_key IN (?, ?)`)
      .run(JSON.stringify({ guest: NOBODY }), `charter_asked:${r.id}`, `charter_called_off:${r.id}`);
    if (r.status !== 'accepted' || hasLeft(r.depart_date, r.depart_time, now)) continue;
    enqueue(db, {
      userId: r.owner_user_id, kind: 'charter_called_off', params: { guest: NOBODY },
      data: { screen: 'boatDesk' }, dedupeKey: `charter_called_off:${r.id}`, now,
    });
  }
}
