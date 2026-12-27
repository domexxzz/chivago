/**
 * What the app was called until 4 November 2026, and what it is called now.
 *
 * Rows written before then carry the old name. The ones that say who somebody
 * IS were renamed once (`migrations.ts`). The ledger is never rewritten, so its
 * rows are read out under the new name instead.
 */
export const OLD_NAME = 'ChivaGo';
export const NAME = 'ChivarGo';

export const underOurName = (written: string): string => written.replaceAll(OLD_NAME, NAME);
