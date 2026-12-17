/** The Instagram account a traveller connected: kept, and forgotten. */

import { row, type DB } from './db.ts';
import { openToken, sealToken, type InstagramConfig } from './instagram-auth.ts';
import { exchangeInstagramCode, sharedInstagramAccounts, type InstagramOptions } from './instagram-api.ts';

export interface InstagramAccount { username: string }

/** A connection that still holds. Most have no end; Meta's dashboard can be set to give them one. */
const HOLDS = '(expires_at IS NULL OR expires_at>?)';

/** The account to show, or null when there is none or its connection has run out. */
export function instagramAccount(db: DB, userId: string, now = new Date()): InstagramAccount | null {
  const held = row<InstagramAccount>(db.prepare(
    `SELECT username FROM instagram_accounts WHERE user_id=? AND ${HOLDS}`,
  ).get(userId, now.toISOString()));
  return held ? { username: held.username } : null;
}

/**
 * Finish a round trip: trade the code for a connection, learn whose it is, and
 * keep both.
 *
 * ONE ACCOUNT, AND NO GUESSING. Meta's page lets a person share none, or
 * several. Picking one of several could put somebody's clip in the wrong
 * account's story, so nothing is kept and they are asked to choose one.
 */
export async function connectInstagram(
  db: DB, cfg: InstagramConfig, userId: string, code: string, opts: InstagramOptions = {},
): Promise<'ok' | 'none' | 'several'> {
  const { token, expiresInS } = await exchangeInstagramCode(cfg, code, opts);
  const [who, ...others] = await sharedInstagramAccounts(token, opts);
  if (!who) return 'none';
  if (others.length > 0) return 'several';
  const sealed = await sealToken(cfg, userId, token);
  // Read after the waiting: a story begun meanwhile belongs to the connection this one replaces.
  const now = opts.now ?? new Date();
  const ends = expiresInS === null ? null : new Date(now.getTime() + expiresInS * 1000).toISOString();
  db.prepare(`
    INSERT INTO instagram_accounts(user_id,ig_user_id,username,token_sealed,expires_at,connected_at)
    VALUES(?,?,?,?,?,?)
    ON CONFLICT(user_id) DO UPDATE SET
      ig_user_id=excluded.ig_user_id, username=excluded.username, token_sealed=excluded.token_sealed,
      expires_at=excluded.expires_at, connected_at=excluded.connected_at
  `).run(userId, who.igUserId, who.username, sealed, ends, now.toISOString());
  return 'ok';
}

export function disconnectInstagram(db: DB, userId: string): void {
  db.prepare('DELETE FROM instagram_accounts WHERE user_id=?').run(userId);
}

/** Remove a connection Meta no longer honours, and only that one: it may have been replaced since. */
export const dropInstagram = (db: DB, userId: string, sealed: string): void =>
  void db.prepare('DELETE FROM instagram_accounts WHERE user_id=? AND token_sealed=?').run(userId, sealed);

/** Connections that ran out. They are no longer shown to anybody, so nobody could remove them by hand. */
export const dropExpiredInstagram = (db: DB, now: Date): void =>
  void db.prepare('DELETE FROM instagram_accounts WHERE expires_at<=?').run(now.toISOString());

/** One connection, opened for posting. `sealed` is how it is stored, which tells it from one made later. */
export interface InstagramKey { igUserId: string; token: string; sealed: string; connectedAt: string }

/** What posting needs. Null means it has to be connected again. */
export async function instagramToken(
  db: DB, cfg: InstagramConfig, userId: string, now = new Date(),
): Promise<InstagramKey | null> {
  const held = row<Omit<InstagramKey, 'token'>>(db.prepare(
    `SELECT ig_user_id AS igUserId, token_sealed AS sealed, connected_at AS connectedAt
       FROM instagram_accounts WHERE user_id=? AND ${HOLDS}`,
  ).get(userId, now.toISOString()));
  if (!held) return null;
  const token = await openToken(cfg, userId, held.sealed);
  if (token !== null) return { igUserId: held.igUserId, token, sealed: held.sealed, connectedAt: held.connectedAt };
  console.warn('[instagram] a stored connection could not be opened, and was removed; it has to be made again');
  dropInstagram(db, userId, held.sealed);
  return null;
}
