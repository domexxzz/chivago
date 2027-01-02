/**
 * What the proof of a quest is made of, by the quest's code.
 *
 * Every proof has photographs. Beyond that the app used to ask one question
 * of everybody - how many kilograms of rubbish - because every quest was a
 * clean-up when the form was written. Asked of somebody holding a cup of
 * coffee it is a silly question, and answered it is a harmful one: a weighed
 * proof is credited to the shoreline nearest the quest's pin
 * (apps/api/src/coastal-calibration.ts).
 */

/** The island's quests that pick nothing up. SC is the code the same five once had. */
const NOTHING_TO_WEIGH: readonly string[] = [
  'SG-01', 'SG-02', 'SG-04', 'SG-05', 'SG-12', 'SG-13',
  'SC-01', 'SC-02', 'SC-04', 'SC-05',
];

/** Whether a proof of this quest is asked for a weight. A quest a host wrote may be a clean-up, so it is. */
export const weighsRubbish = (quest: { code: string }): boolean =>
  !NOTHING_TO_WEIGH.includes(quest.code.toUpperCase());

/**
 * The quests each person does for themselves.
 *
 * One proof can finish a clean-up for everybody who stood there. One filled
 * cup is one person's, and the app measured one person's walk.
 */
const ONE_BY_ONE: readonly string[] = ['SG-12', 'SG-13'];
export const provedOneByOne = (code: string): boolean => ONE_BY_ONE.includes(code.toUpperCase());

/** What the photographs of these should show, for a reader who knows only the quest's name. */
const PHOTOS_SHOW: Readonly<Record<string, string>> = {
  'SG-12': 'a drink in a reusable cup or bottle, at a shop. There is no rubbish to see.',
  'SG-13': 'the palace or its grounds, where the walk ends. The walk itself is checked another way, so a photo of the place is enough.',
};
export const photosShow = (code: string): string | null => PHOTOS_SHOW[code.toUpperCase()] ?? null;

export interface QuestWalk {
  /** The start the quest's own page offers a check-in at. Any place far enough away is a start too. */
  fromPlaceId: string;
  toPlaceId: string;
  /** Straight-line metres between check-ins, summed. The road is longer. */
  atLeastM: number;
}

/**
 * The quests that ARE a walk, and what counts as having made it.
 *
 * SG-13: the pier is 1,624 m from the palace in a straight line and the shop
 * row beside it 1,536 m, so either is a start. The museum on the way is
 * 531 m, which is the last stretch and not the walk.
 */
const WALKS: Readonly<Record<string, QuestWalk>> = {
  'SG-13': { fromPlaceId: 'sc-pier', toPlaceId: 'sc-palace', atLeastM: 1_200 },
};

export const questWalk = (code: string): QuestWalk | null => WALKS[code.toUpperCase()] ?? null;

/**
 * What a finished job leaves behind, in words somebody can picture.
 *
 * "Six jobs verified" says nothing to a shopkeeper; four cups and two walks do.
 * `other` is an honest remainder: a meal, a story, a visit. A quest a host
 * wrote lands there too, because its code says nothing about what was done.
 */
export type QuestDeed = 'cup' | 'walk' | 'cleanup' | 'other';

const OURS = /^S[GC]-\d+$/;

export const deedOf = (code: string): QuestDeed => {
  const known = code.toUpperCase();
  if (known === 'SG-12') return 'cup';
  if (questWalk(known)) return 'walk';
  return OURS.test(known) && weighsRubbish({ code: known }) ? 'cleanup' : 'other';
};
