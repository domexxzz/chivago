/**
 * Hiring a whole boat: the shape of an ask, and the limits both sides show.
 *
 * The rules are held by `apps/api/src/boat-charter-service.ts`. What is here
 * is what the traveller's page, the owner's desk and the server must agree on.
 */

/** Which way the boat goes: from its own pier, or back to it. */
export type CharterDirection = 'out' | 'back';

/**
 * `declined` is the owner saying no to an ask. `cancelled` is a yes taken back
 * later, by either of them - somebody may already have planned a day around
 * it, so the two never share a word. `withdrawn` is an ask the traveller took
 * back before the owner answered.
 */
export type CharterStatus = 'asked' | 'accepted' | 'declined' | 'withdrawn' | 'cancelled';

export interface CharterRequest {
  id: string;
  boatId: string;
  boatName: string;
  /** False while the team is checking the boat again: it changed since they saw it. */
  boatChecked: boolean;
  direction: CharterDirection;
  /** The piers in the direction asked for, so nobody has to work it out. */
  fromPierId: string;
  toPierId: string;
  departDate: string;
  departTime: string;
  people: number;
  /** The whole-boat price as it stood when the request was made. */
  quotedThb: number;
  note: string | null;
  status: CharterStatus;
  askedAt: string;
  /** When it last stopped being what it was: answered, taken back or called off. */
  decidedAt: string | null;
  /** The owner's own words, when they said no or called it off. */
  decidedBecause: string | null;
  /** Who called off an accepted hire. Null for every other status. */
  cancelledBy: 'traveller' | 'owner' | null;
  /** Who asked. Only ever filled in for the owner's own inbox. */
  askedBy?: string;
}

/** How far ahead somebody may ask. Beyond this nobody knows the weather. */
export const CHARTER_DAYS_AHEAD = 180;

/** The longest note or reason. */
export const CHARTER_NOTE_MAX = 400;

/** Asks one traveller may have waiting for an answer at once, over all boats. */
export const CHARTER_OPEN_ASKS = 5;

/** Asks one traveller may send in a day, counting the ones they took back. */
export const CHARTER_ASKS_A_DAY = 10;
