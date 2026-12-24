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
 *
 * Kept in this process's memory, like every limiter here, so a restart begins
 * the count again.
 */

import { createConciergeRateLimiter } from './concierge-rate-limit.ts';

export const WRONG_CODES_PER_ACCOUNT = 10;
export const WRONG_CODES_PER_ADDRESS = 3_000;
const WINDOW_MS = 10 * 60_000;

const byAccount = createConciergeRateLimiter(WRONG_CODES_PER_ACCOUNT, WINDOW_MS, 10_000);
const byAddress = createConciergeRateLimiter(WRONG_CODES_PER_ADDRESS, WINDOW_MS);

export const tooManyWrongCodes = (account: string, address: string): boolean =>
  byAccount.spent(account) || byAddress.spent(address);

export function noteWrongCode(account: string, address: string): void {
  byAccount.take(account);
  byAddress.take(address);
}
