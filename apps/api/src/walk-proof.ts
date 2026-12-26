/**
 * How far somebody walked to a place, out of the walks the app already
 * measured (checkin-service.ts): a leg between two check-ins on one island
 * day, taken at a walking pace.
 *
 * A stop on the way splits one walk into two legs, so the legs are followed
 * back from the place, each one joining on where the last one began.
 */

import { islandDateKey, metresBetween } from '@chivago/core';
import { row, rows, type DB } from './db.ts';
import { notReversed } from './ledger-sql.ts';

interface Leg { from: string; to: string; at: string }

/** `walk:<from>:<to>:user:<user>:<day>` rows of one island day, newest first. */
function legsOn(db: DB, userId: string, dayKey: string, until: string): Leg[] {
  return rows<{ source_ref: string; occurred_at: string }>(db.prepare(
    `SELECT l.source_ref, l.occurred_at FROM ledger l
      WHERE l.user_id = ? AND l.occurred_at <= ? AND +l.kind = 'walk' AND ${notReversed('l')}
      ORDER BY l.occurred_at DESC, l.source_ref`,
  ).all(userId, until))
    .filter((r) => islandDateKey(new Date(r.occurred_at)) === dayKey)
    .map((r) => {
      const [, from = '', to = ''] = r.source_ref.split(':');
      return { from, to, at: r.occurred_at };
    });
}

const metresOf = (db: DB, leg: Leg): number => {
  const at = (id: string) => row<{ lat: number; lng: number }>(
    db.prepare('SELECT lat, lng FROM places WHERE id = ?').get(id),
  );
  const from = at(leg.from);
  const to = at(leg.to);
  return from && to ? metresBetween(from, to) : 0;
};

/**
 * Straight-line metres on foot to the place, to the nearest ten. Null when
 * none was measured.
 *
 * `arrivedAt` says which day to read, because a proof can wait a night for
 * signal; `sentAt` is where to stop reading.
 */
export function metresWalkedTo(
  db: DB, userId: string, placeId: string, { arrivedAt, sentAt }: { arrivedAt: string; sentAt: string },
): number | null {
  const legs = legsOn(db, userId, islandDateKey(new Date(arrivedAt)), sentAt);
  const seen = new Set([placeId]);
  let end = placeId;
  let until = sentAt;
  let metres: number | null = null;
  for (;;) {
    const leg = legs.find((l) => l.to === end && l.at <= until && !seen.has(l.from));
    if (!leg) break;
    metres = (metres ?? 0) + metresOf(db, leg);
    seen.add(leg.from);
    end = leg.from;
    until = leg.at;
  }
  return metres === null ? null : Math.round(metres / 10) * 10;
}
