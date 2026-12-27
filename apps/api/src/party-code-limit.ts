/**
 * How many wrong party codes are answered before the asking has to wait.
 *
 * A party shows its members where each other are, so a code that matches no
 * party is counted. Ten in ten minutes is more than anybody mistyping six
 * characters needs, and after that every code waits, the right one included.
 * A code that does match never counts: a full party can be asked again and
 * again whether somebody has left.
 *
 * Counted by account first. The second count is by address and far higher,
 * because a hall is one address: three hundred phones can each use all ten.
 */

import { transact, type DB } from './db.ts';
import { clearWrong, isSpent, noteWrong, type Ceiling } from './wrong-attempts.ts';

export const WRONG_CODES_PER_ACCOUNT = 10;
export const WRONG_CODES_PER_ADDRESS = 3_000;
const WINDOW_MS = 10 * 60_000;

const BY_ACCOUNT: Ceiling = { kind: 'party-code:account', max: WRONG_CODES_PER_ACCOUNT, windowMs: WINDOW_MS };
const BY_ADDRESS: Ceiling = { kind: 'party-code:address', max: WRONG_CODES_PER_ADDRESS, windowMs: WINDOW_MS };

export const tooManyWrongCodes = (db: DB, account: string, address: string): boolean =>
  isSpent(db, BY_ACCOUNT, account) || isSpent(db, BY_ADDRESS, address);

export function noteWrongCode(db: DB, account: string, address: string): void {
  transact(db, () => {
    noteWrong(db, BY_ACCOUNT, account);
    noteWrong(db, BY_ADDRESS, address);
  });
}

/** An account that is deleted takes its own count with it. */
export const forgetWrongCodes = (db: DB, account: string): void => clearWrong(db, BY_ACCOUNT, account);
