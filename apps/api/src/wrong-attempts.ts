/**
 * How many times somebody got a password or a party code wrong lately.
 *
 * Kept in the database so that a count lasts its whole window whatever the
 * server does in between. One row for each kind of attempt and who made it: an
 * account, or the address of a connection. A row says when its window ends and
 * is dropped once that has passed, because an address is personal data and is
 * of no use after it.
 *
 * Nothing here waits. A caller looks at a count and adds to it in one go, so
 * attempts that arrive together are still counted one by one.
 */

import { transact, type DB } from './db.ts';

export interface Ceiling {
  /** What is being counted. Two kinds never share a count. */
  kind: string;
  max: number;
  /** From the first wrong attempt to the moment the count is forgotten. */
  windowMs: number;
}

/** Whether the next attempt has to wait. Asking adds nothing. */
export function isSpent(db: DB, { kind, max }: Ceiling, who: string, now = Date.now()): boolean {
  const row = db.prepare('SELECT used FROM wrong_attempts WHERE kind = ? AND who = ? AND ends_at > ?')
    .get(kind, who, now) as { used: number | bigint } | undefined;
  return Number(row?.used ?? 0) >= max;
}

export function noteWrong(db: DB, { kind, windowMs }: Ceiling, who: string, now = Date.now()): void {
  transact(db, () => {
    // First, so that a window that is over is never added to.
    dropEndedWindows(db, now);
    db.prepare(
      `INSERT INTO wrong_attempts (kind, who, ends_at, used) VALUES (?, ?, ?, 1)
         ON CONFLICT (kind, who) DO UPDATE SET used = used + 1`,
    ).run(kind, who, now + windowMs);
  });
}

export function clearWrong(db: DB, { kind }: Ceiling, who: string): void {
  db.prepare('DELETE FROM wrong_attempts WHERE kind = ? AND who = ?').run(kind, who);
}

export function dropEndedWindows(db: DB, now = Date.now()): void {
  db.prepare('DELETE FROM wrong_attempts WHERE ends_at <= ?').run(now);
}
