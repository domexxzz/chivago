/**
 * The boat half of a debris case: which boat is coming, and where the
 * rubbish goes ashore. CHV-36.
 *
 * WHAT WAS MISSING. `ACCESS_WEIGHT` in `debris-report.ts` scores a
 * `boat_only` case at zero and its comment says such a case "goes to the
 * boat team's list instead". The desk has had that list (`desk.boat`) since
 * the day it was written. What it has never had is the other half: nothing
 * in this app could say which boat was coming for those cases or where their
 * rubbish would be put ashore, so a case could sit on that list for ever.
 * The ticket's own reason for existing is the one this fills - *ลดคอขวดการ
 * ขนส่งขยะระหว่างเกาะ*, the bottleneck being that the rubbish has to cross
 * water and nobody was writing down how.
 *
 * FOUR RULES, and three of them are about not overclaiming.
 *
 *   THIS APP DOES NOT SEND ANYBODY'S BOAT. A run is a note of an arrangement
 *   a person made, by phone or at the pier, with the name of whoever made it.
 *   The desk's oldest rule is that it suggests and never orders; nothing
 *   changes about that because the job is now at sea. A sentence here that
 *   read "we will send a boat" would be this app promising a vessel it has
 *   no relationship with, to somebody standing on a beach.
 *
 *   THE BOAT IS A NAME UNTIL SOMEBODY SURVEYS IT. `BOAT_OPERATORS` in
 *   `boat.ts` is empty and stays empty until the 18-20 December trip, so a
 *   run cannot pick its boat from a catalogue. It carries the name the
 *   officer was given and who gave it - the same `saidBy` discipline the
 *   sailings use - and `operatorId` stays null until that boat turns out to
 *   be one somebody has actually checked.
 *
 *   ONLY A CASE NOBODY CAN WALK TO. Putting a `walk` case on a boat run is
 *   sending a crew out to sea for a job on the pavement, and it would also
 *   quietly take that case off the truck list where it belongs.
 *
 *   A PLAN WHOSE DAY HAS PASSED IS NOT A PLAN. This is the one way the
 *   table could lie: a run planned for last Tuesday that nobody closed would
 *   leave the desk showing a case as "on a boat" long after the boat went
 *   without it. `plannedRunIsStale` is what lets the desk say so instead.
 */

import { islandDateKey } from './wallet.ts';
import type { Bilingual } from './types.ts';
import type { AreaKey } from './areas.ts';
import type { DebrisAccess } from './debris-report.ts';

/** Planned, done, or called off. There is no "in progress": a boat is at sea or it is not. */
export type DebrisRunStatus = 'planned' | 'landed' | 'cancelled';

/**
 * Who said this boat is the one coming.
 *
 * Narrower than `SaidBy` in `boat.ts` on purpose: a sailing may be reported
 * by a passenger, but nobody arranges a rubbish run by overhearing it. The
 * officer arranged it, or the operator themselves confirmed it.
 */
export type ArrangedBy = 'officer' | 'operator';

export interface DebrisBoatRun {
  id: string;
  area: AreaKey;
  /** The island date the boat is expected. Not a time: nobody has stated one. */
  plannedFor: string;
  boat: {
    /** What the officer was told the boat is called. Never empty. */
    name: string;
    /** Set only once this boat is one somebody has surveyed into `BOAT_OPERATORS`. */
    operatorId: string | null;
    saidBy: ArrangedBy;
    readOn: string;
  };
  /** A surveyed pier, when the landing place is one. */
  landingPierId: string | null;
  /** Otherwise the words the officer wrote. Empty means nobody has said yet. */
  landingName: string;
  status: DebrisRunStatus;
  /** The person who made the arrangement. A run with no name behind it is a rumour. */
  arrangedBy: string;
}

/** A boat landing is not a beach weighing; past this it is a typo. */
export const MAX_LANDED_KG = 8000;

export type RunRefusal = 'reachable-on-foot' | 'run-is-over';

/**
 * May this case go on this run?
 *
 * Returns the reason it may not, or null when it may - the same shape
 * `canHold` uses for a seat, so both read the same way at the call site.
 */
export const canCarry = (access: DebrisAccess, status: DebrisRunStatus): RunRefusal | null => {
  if (status !== 'planned') return 'run-is-over';
  if (access !== 'boat_only') return 'reachable-on-foot';
  return null;
};

/**
 * Why not, in words.
 *
 * Neither of these is the reporter's doing - one is a fact about the beach
 * and the other about the run - so neither sentence is allowed to read as
 * though somebody got something wrong.
 */
export const runRefusalReason = (because: RunRefusal): Bilingual => (
  because === 'reachable-on-foot'
    ? {
      en: 'This one can be reached on foot, so it stays on the land list.',
      th: 'เคสนี้เดินเข้าถึงได้ จึงอยู่ในรายการฝั่งบกตามเดิม',
      zh: '此处可步行到达，因此仍留在陆上清单中。',
    }
    : {
      en: 'This run is finished. Put the case on the next one.',
      th: 'เที่ยวเรือนี้จบแล้ว ให้ใส่เคสนี้ในเที่ยวถัดไป',
      zh: '此趟已结束。请将该案件安排到下一趟。',
    }
);

/**
 * The run in one sentence.
 *
 * "Arranged" and "agreed" are the words to use; "dispatched" and "we will
 * send" are the words that would be a lie. A test holds this file to it.
 */
export const sayRun = (run: DebrisBoatRun): Bilingual => {
  if (run.status === 'cancelled') {
    return {
      en: `The boat arranged for ${run.plannedFor} is not coming.`,
      th: `เรือที่นัดไว้วันที่ ${run.plannedFor} ไม่มาแล้ว`,
      zh: `原定 ${run.plannedFor} 的船不会来了。`,
    };
  }
  if (run.status === 'landed') {
    return {
      en: `Carried away by ${run.boat.name} and put ashore.`,
      th: `${run.boat.name} ขนออกไปและขึ้นฝั่งแล้ว`,
      zh: `已由 ${run.boat.name} 运走并卸岸。`,
    };
  }
  return {
    en: `A boat is arranged for ${run.plannedFor}: ${run.boat.name}. Agreed with the operator, not booked through this app.`,
    th: `นัดเรือไว้วันที่ ${run.plannedFor} คือ ${run.boat.name} เป็นการตกลงกับผู้ประกอบการเอง ไม่ได้จองผ่านแอปนี้`,
    zh: `已安排 ${run.plannedFor} 的船：${run.boat.name}。与船方自行约定，并非通过本应用预订。`,
  };
};

/**
 * What the person who reported the pile is told, once a boat is arranged.
 *
 * THIS IS THE ONE SENTENCE A TRAVELLER SEES ABOUT ANY OF THIS, and what it
 * leaves out is the point of it.
 *
 * It does not name the boat. That name is hearsay - something an officer was
 * told on the telephone, with `operatorId` still null because nobody has
 * surveyed it - and printing a real person's boat to a stranger on the
 * strength of hearsay is not something this app gets to do. The reporter does
 * not need it either: what they are actually asking is "why has nobody been
 * to my beach", and the answer is the boat and the day.
 *
 * It does not name the officer who arranged it. `arrangedBy` is municipality
 * staff; it belongs on the desk, beside the decision, not in a traveller's
 * app.
 *
 * And it does not promise. "A boat is arranged" is what happened; "a boat
 * will come" is a promise this app cannot keep, for a vessel it has no
 * relationship with. The reporter who is told the second one and then watches
 * the day pass learns not to report again.
 */
export const sayCaseOnBoat = (plannedFor: string): Bilingual => ({
  en: `Only a boat reaches this one. One is arranged for ${plannedFor}.`,
  th: `กองนี้เข้าถึงได้ทางเรือเท่านั้น มีเรือนัดไว้วันที่ ${plannedFor}`,
  zh: `此处只有船能到达。已安排 ${plannedFor} 的船。`,
});

/** Who arranged it and what they were told the boat is called. */
export const sayWhoArranged = (run: DebrisBoatRun): string =>
  `${run.boat.name} · ${run.arrangedBy}`;

/** Where the rubbish goes ashore, and how well that place is known. */
export type LandingPlace =
  | { kind: 'pier'; pierId: string }
  | { kind: 'stated'; name: string }
  | { kind: 'unknown' };

/**
 * A surveyed pier wins, because its position is checkable; otherwise the
 * officer's words, marked as words rather than promoted to a place; and
 * where there is neither, `unknown` - which the desk shows plainly instead
 * of picking the only pier it happens to know.
 */
export const landingPlace = (run: DebrisBoatRun): LandingPlace => {
  if (run.landingPierId !== null) return { kind: 'pier', pierId: run.landingPierId };
  const name = run.landingName.trim();
  return name === '' ? { kind: 'unknown' } : { kind: 'stated', name };
};

/**
 * Has the day gone by without anybody closing this run?
 *
 * Island time, because `plannedFor` is an island date: a run planned for the
 * 19th is still today's run at half past eleven at night there, which is
 * 16:30 UTC. A finished run is never stale - it is done, not forgotten.
 */
export const plannedRunIsStale = (run: DebrisBoatRun, now: Date): boolean =>
  run.status === 'planned' && islandDateKey(now) > run.plannedFor;
