/**
 * Who a device key belongs to, for the market next door.
 *
 * MarketVerse (its own repository, its own Worker, its own database) has no
 * users table and no sign-in for buyers, by design. The browser standing in
 * the 3D market already holds a ChivaGo device key, so the market asks this
 * side who that is and keeps the id it gets back and NOTHING ELSE - no name,
 * no email, no phone. That is the whole privacy claim the split rests on, and
 * it is a commitment in a grant proposal, so the answer's shape is a
 * contract rather than a convenience: `{ "userId": "..." }`, one field.
 *
 * This module is the caller's half of the door - deciding whether the machine
 * on the other side is the market. Resolving the key itself is
 * `resolveDevice` in `account-service.ts`, which has done it for every
 * authenticated request in this API since long before the market existed.
 */
import { randomBytes } from 'node:crypto';
import { constantTimeEqual } from './scrypt.ts';

/**
 * How short a shared secret may be before this refuses to use it.
 *
 * The same bar as `incident-signature.ts`, for the same reason: there is no
 * throttle tight enough to make a six-character secret a door rather than a
 * doorway, so the length is the lock.
 */
export const MIN_MARKET_SECRET_LENGTH = 24;

/**
 * What an unarmed deployment compares against: random, per isolate, never
 * written down.
 *
 * It exists so that "no secret configured" and "the wrong secret offered"
 * run the SAME comparison and return the same refusal. A `return` before the
 * compare would have made an unarmed deployment answer measurably faster than
 * an armed one, which is exactly the thing a caller must not be able to tell
 * apart - and an attacker who learns a deployment is unarmed has learned that
 * guessing is pointless HERE and worth trying somewhere else.
 */
const UNARMED = randomBytes(32).toString('hex');

/**
 * True only if the offered secret is this deployment's.
 *
 * A secret that is missing, or too short to be one, is treated as a secret
 * nobody can offer. The caller gets one refusal with one wording in both
 * cases: which of the two it was is this deployment's business, not the
 * asker's.
 *
 * WHAT THIS DOES NOT HIDE: `constantTimeEqual` returns false on a length
 * mismatch without reading the bytes, so the length of the configured secret
 * is still observable in principle. That is true of every secret-header check
 * in this API and is why the minimum above exists - a guesser who learns the
 * length of a 32-character random secret has learned nothing they can use.
 */
export function marketSecretAccepted(
  configured: string | undefined,
  offered: string | undefined,
): boolean {
  const utf8 = new TextEncoder();
  const usable = configured !== undefined && configured.length >= MIN_MARKET_SECRET_LENGTH;
  const expected = usable ? configured : UNARMED;
  return constantTimeEqual(utf8.encode(offered ?? ''), utf8.encode(expected));
}

/**
 * The device key out of a request body, or null.
 *
 * Anything that is not a non-empty string is null, and null is an ordinary
 * negative answer rather than a 400. A malformed key and a key this side has
 * never issued must look identical from the market, or the error code itself
 * becomes a way to ask "does this key exist?" without holding it.
 */
export function deviceKeyFrom(body: unknown): string | null {
  if (typeof body !== 'object' || body === null) return null;
  const key = (body as { deviceKey?: unknown }).deviceKey;
  if (typeof key !== 'string') return null;
  const trimmed = key.trim();
  return trimmed === '' ? null : trimmed;
}
