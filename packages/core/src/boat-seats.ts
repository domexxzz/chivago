/**
 * The seat plan of the Ko Loy ferry, and a seat a traveller would like.
 *
 * Reported from on board on 19 Dec 2026: two decks laid out alike, three seats
 * each side of one aisle, 79 people on a deck. Thirteen rows of six is 78.
 * Nobody has said where the last seat on a deck is, so it is not drawn.
 *
 * A PICK IS A WISH, NOT A RESERVATION. No company has agreed to keep a seat for
 * this app, and the pier sells tickets to people the app never sees. What a
 * pick does guarantee is narrower: no other traveller using this app was given
 * the same one on that sailing. Every screen showing a pick has to say so.
 *
 * THE NAMES ARE OURS. Nobody has reported numbers painted on the seats. Row 1
 * is the row nearest the bow, and the letters run across from A to F.
 */
import type { Bilingual } from './types.ts';
import type { BoatCrossing } from './boat.ts';

export type Deck = 'lower' | 'upper';
export const DECKS: readonly Deck[] = ['lower', 'upper'];
export const SEAT_ROWS = 13;
/** Either side of the aisle. */
export const SEAT_SIDES = [['A', 'B', 'C'], ['D', 'E', 'F']] as const;

const DECK_LETTER: Record<Deck, string> = { lower: 'L', upper: 'U' };
const SEAT_ID = /^([LU])([1-9]|1[0-3])([A-F])$/;

/** `L4C`: lower deck, fourth row from the bow, seat C. */
export const seatId = (deck: Deck, row: number, letter: string): string => `${DECK_LETTER[deck]}${row}${letter}`;

export const isSeatId = (id: unknown): id is string => typeof id === 'string' && SEAT_ID.test(id);

/** Whether this crossing's boat has a plan to pick from. */
export const hasSeatPlan = (c: BoatCrossing): boolean => Boolean(c.carries);

/**
 * The seats asked for, or null when the list is not one this boat could mean:
 * a seat that is not on the plan, the same one twice, or more seats than
 * people. Fewer than the party is fine - the rest sit where there is room.
 */
export function readSeatPick(c: BoatCrossing, raw: unknown, party: number): string[] | null {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw) || !raw.every(isSeatId)) return null;
  if (raw.length > party || new Set(raw).size !== raw.length) return null;
  return raw.length > 0 && !hasSeatPlan(c) ? null : [...raw];
}

/** A seat in words, for a label or a list. */
export function saySeat(id: string): Bilingual {
  const [, deck, row, letter] = SEAT_ID.exec(id) ?? [];
  if (!row || !letter) return { en: id, th: id, zh: id };
  return deck === 'L'
    ? { en: `Lower deck ${row}${letter}`, th: `ชั้นล่าง ${row}${letter}`, zh: `下层 ${row}${letter}` }
    : { en: `Upper deck ${row}${letter}`, th: `ชั้นบน ${row}${letter}`, zh: `上层 ${row}${letter}` };
}
