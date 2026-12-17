/**
 * The code a guest reads out at the desk.
 *
 * Not the row id. A UUID is unreadable over a phone line and unwritable on a
 * paper slip, and the one thing this string has to survive is being spoken by
 * somebody who has just got off a boat.
 *
 * The alphabet leaves out I, O, 0, 1, S and 5 - every pair that gets misheard
 * or miscopied. What is left is 30 symbols; six of them is about 729 million
 * codes, which is far past anything this product will issue, and the unique
 * index on the column is what actually guarantees it rather than the odds.
 */

import { randomInt } from 'node:crypto';
import { row, type DB } from './db.ts';

const ALPHABET = '2346789ABCDEFGHJKLMNPQRTUVWXYZ';

/** A code that is not already taken. */
export function bookingReference(db: DB, attempts = 20): string {
  for (let tries = 0; tries < attempts; tries += 1) {
    let code = '';
    for (let index = 0; index < 6; index += 1) code += ALPHABET[randomInt(ALPHABET.length)];
    const reference = `CHV-${code}`;
    const taken = row(db.prepare('SELECT 1 FROM accommodation_reservations WHERE reference=?').get(reference));
    if (!taken) return reference;
  }
  // Twenty collisions in a row is not luck; it is a table far larger than this
  // product will ever hold, and silently returning a duplicate would be worse.
  throw new Error('Could not allocate a booking reference.');
}
