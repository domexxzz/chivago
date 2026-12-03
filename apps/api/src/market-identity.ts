/**
 * The two small decisions behind `POST /internal/market/whois`.
 *
 * The route itself is in `server.ts` beside the other machine-to-machine
 * routes; what lives here is the part worth arguing about in one place rather
 * than inline: whether the caller offered this deployment's secret, and what
 * counts as a device key in a body somebody else wrote.
 *
 * Both exist to stop a refusal from telling the asker more than "no".
 */
import { randomBytes } from 'node:crypto';
import { MIN_SECRET_LENGTH } from './incident-signature.ts';
import { constantTimeEqual } from './scrypt.ts';

/**
 * What an unarmed deployment compares against: random, per isolate, never
 * written down and never equal to anything a caller can offer.
 *
 * It exists so that "no secret configured", "a secret too short to use" and
 * "the wrong secret offered" run the SAME comparison and return the same
 * refusal. Returning early on the first two made them answer measurably
 * faster than a wrong guess, and the 503 that said a secret was too short
 * announced to an unauthenticated caller that this deployment's market
 * credential is weak - which is a thing to log where an operator will see it,
 * not a thing to tell whoever is knocking.
 */
const UNARMED = randomBytes(32).toString('hex');

/**
 * True only if the offered secret is this deployment's usable one.
 *
 * `MIN_SECRET_LENGTH` is the same bar the incident signature and the other
 * machine routes use. A secret below it is treated as a secret nobody can
 * offer: there is no throttle tight enough to make a six-character secret a
 * door rather than a doorway, so the length is the lock.
 *
 * WHAT THIS DOES NOT HIDE: `constantTimeEqual` returns false on a length
 * mismatch without reading the bytes, so the configured secret's length is
 * still observable in principle. That is true of every secret-header check in
 * this API, and is why the minimum above matters - the length of a 32-character
 * random secret is nothing a guesser can use.
 */
export function marketSecretAccepted(
  configured: string | undefined,
  offered: string | undefined,
): boolean {
  const utf8 = new TextEncoder();
  const usable = configured !== undefined && configured.length >= MIN_SECRET_LENGTH;
  return constantTimeEqual(utf8.encode(offered ?? ''), utf8.encode(usable ? configured : UNARMED));
}

/** True when the secret is set and long enough to be used at all. */
export const marketSecretUsable = (configured: string | undefined): boolean =>
  configured !== undefined && configured.length >= MIN_SECRET_LENGTH;

/**
 * The device key out of a request body, or null.
 *
 * Anything that is not a non-empty string is null, and null is an ordinary
 * negative answer rather than an error. A malformed key and a key this side
 * has never issued must be indistinguishable: if one is a 400 and the other a
 * 404, the status code itself answers "does this key exist?" for anybody who
 * ever gets hold of the secret, and that answer outlives the leak.
 */
export function deviceKeyFrom(body: unknown): string | null {
  if (typeof body !== 'object' || body === null) return null;
  const key = (body as { deviceKey?: unknown }).deviceKey;
  if (typeof key !== 'string') return null;
  const trimmed = key.trim();
  return trimmed === '' ? null : trimmed;
}
