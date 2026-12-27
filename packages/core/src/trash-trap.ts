/**
 * Floating trash traps: what one has caught, and who may be named for paying.
 *
 * CHV-37 IS MOSTLY NOT A CODING TICKET. It is a square floating net, a
 * permission to put it somewhere, and a sponsorship conversation with the
 * Tourism Authority of Thailand. No line of code makes any of those happen,
 * and docs/85 §4 says so. What §4 does carve out as real software is one
 * sentence: if a trap exists, there must be a point on the map saying who
 * backs it and how much it has caught. That is this file.
 *
 * WHY THE LIST IS EMPTY. Nobody has stood anywhere and said "a trap goes
 * here". The field trip on 18-20 December is the trip that finds out whether
 * it is possible at all - whose water it is, who gives permission, who hauls
 * the catch out - and docs/87 §4 is the form that asks. A coordinate seeded
 * before that is an answer to a question nobody has asked yet, and
 * `drop-off.ts` already argues at length why a pin for a thing that is not
 * there is worse than no pin: somebody walks to it.
 *
 * THE DANGEROUS FIELD IS `sponsorship`, NOT `where`.
 *
 * The ticket's own words are "แบรนด์ chivargo สนับสนุนโดย ททท" - ChivarGo,
 * supported by TAT. TAT is a real government agency and, as of today, has
 * agreed to nothing: docs/87 asks what the status even is. Printing their
 * name under a trap would be this app claiming a public body's backing that
 * does not exist, which is a different and much worse class of wrong than any
 * mis-stated ferry time. A boat time that is stale costs somebody an
 * afternoon. A fabricated government endorsement is the kind of thing that
 * ends a pilot.
 *
 * So the rule here is stricter than disclosure, which is what this codebase
 * usually reaches for. A `declared` sponsorship - somebody typed it in,
 * nothing is signed - is NOT shown to travellers at all. Not shown with a
 * caveat, not shown greyed out: `sayBackedBy` returns null for it. A caveat
 * works when the underlying claim is true and incomplete. Here the claim
 * itself is untrue until a signature exists, and no amount of small print
 * under a logo repairs that. The moderator console is where a declared deal
 * belongs, because that is where somebody can chase it.
 *
 * `FundingBasis` comes from `sponsorship.ts` rather than a new enum, because
 * that module already drew this exact line for quest funding and drew it for
 * the same reason - "a row in a database reads as a contract and there were
 * none".
 *
 * NULL KILOS AND ZERO KILOS ARE DIFFERENT ANSWERS, which is the rule docs/85
 * writes down for scrap prices and which applies here unchanged. A trap
 * nobody has emptied has caught `null`. A trap somebody emptied and found
 * clean has caught `0`, and that is a real and useful measurement - it says
 * the water was clean that week, or that the trap is in the wrong place.
 * Reporting the first as 0 kg would invent a weighing that never happened,
 * and a sponsor's report is exactly where that lie would end up.
 */

import type { AreaKey } from './areas.ts';
import type { FundingBasis } from './sponsorship.ts';
import type { Bilingual } from './types.ts';

/**
 * One emptying of one trap.
 *
 * `by` is who hauled it out and weighed it, in the words they would use, for
 * the same reason `boat.ts` keeps `saidBy` on a sailing: a number with no
 * author cannot be questioned, and this number is going into a sponsor's
 * report.
 */
export interface TrapEmptying {
  /** The day it was emptied. ISO-8601 date. */
  on: string;
  /**
   * What came out, in kilograms.
   *
   * Zero is a legitimate value and means somebody looked and the trap was
   * clean. It never means "not weighed" - a trap that was not weighed has no
   * entry here at all.
   */
  kg: number;
  /** Who emptied and weighed it. */
  by: string;
  /** Where this figure can be checked. */
  source: string;
}

/** Who is said to be paying for a trap, and whether anything is signed. */
export interface TrapSponsorship {
  /** A `Sponsor.id` from `sponsorship.ts`. */
  sponsorId: string;
  basis: FundingBasis;
  /** The agreement, meeting or message this rests on. */
  source: string;
}

export interface TrashTrap {
  id: string;
  name: Bilingual;
  /** How somebody standing on the beach would describe the spot. */
  where: Bilingual;
  lat: number;
  lng: number;
  area: AreaKey;
  /** Null while nobody is paying for it, which is not the same as free. */
  sponsorship: TrapSponsorship | null;
  /** Every haul, oldest first. Empty means nobody has emptied it yet. */
  emptyings: readonly TrapEmptying[];
  /**
   * True while this is a spot somebody suggested rather than a trap that is
   * in the water. Same flag, same meaning, as `DropOffPoint.pilot`.
   */
  proposed: boolean;
  /** Who chose this coordinate, and when, so it can be corrected. */
  source: string;
}

/**
 * The traps this app ships with.
 *
 * Empty, and see the header. One object added here turns the map pin, the
 * catch line and the sponsor line on together - nothing else has to change.
 */
export const TRASH_TRAPS: readonly TrashTrap[] = [];

/** The traps of one area. */
export const trapsIn = (area: AreaKey): TrashTrap[] =>
  TRASH_TRAPS.filter((trap) => trap.area === area);

/**
 * How much this trap has caught in total, or null if nobody has emptied it.
 *
 * The null is the whole point of the function; see the header.
 */
export const caughtKg = (trap: TrashTrap): number | null =>
  trap.emptyings.length === 0
    ? null
    : trap.emptyings.reduce((total, haul) => total + haul.kg, 0);

/** The day it was last emptied, or null while it never has been. */
export const lastEmptied = (trap: TrashTrap): string | null =>
  trap.emptyings.reduce<string | null>(
    (latest, haul) => (latest === null || haul.on > latest ? haul.on : latest),
    null,
  );

/**
 * Who may be named on screen as backing this trap.
 *
 * Returns the sponsor id only when something is signed. A declared deal
 * returns null and stays in the console. See the header for why this is a
 * refusal rather than a caveat.
 */
export const backerOf = (trap: TrashTrap): string | null =>
  trap.sponsorship !== null && trap.sponsorship.basis === 'signed'
    ? trap.sponsorship.sponsorId
    : null;

/**
 * The catch, in the words the map pin uses.
 *
 * Says "not emptied yet" rather than a weight when there is no weighing, and
 * says the zero out loud when there is one, because a trap that caught
 * nothing is a finding and not a blank.
 */
export const sayCaught = (trap: TrashTrap): Bilingual => {
  const kg = caughtKg(trap);
  if (kg === null) {
    return {
      en: 'Nobody has emptied this trap yet, so there is nothing to weigh.',
      th: 'ยังไม่มีใครเก็บของออกจากตะแกรงนี้ จึงยังไม่มีน้ำหนักให้บอก',
      zh: '还没有人清理过这个拦截网，因此没有重量可报。',
    };
  }
  const hauls = trap.emptyings.length;
  if (kg === 0) {
    return {
      en: `Emptied ${hauls} ${hauls === 1 ? 'time' : 'times'} and found clean each time.`,
      th: `เก็บออกแล้ว ${hauls} ครั้ง ไม่เจอขยะเลยสักครั้ง`,
      zh: `已清理 ${hauls} 次，每次都没有发现垃圾。`,
    };
  }
  return {
    en: `${kg} kg caught over ${hauls} ${hauls === 1 ? 'emptying' : 'emptyings'}.`,
    th: `ดักได้ ${kg} กก. จากการเก็บออก ${hauls} ครั้ง`,
    zh: `${hauls} 次清理共拦截 ${kg} 公斤。`,
  };
};
