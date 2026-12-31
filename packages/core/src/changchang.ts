/**
 * Your own ChangChang: the pet, and the ladder it grows on.
 *
 * TWO CHANGCHANGS, AND THE DIFFERENCE MATTERS. `greeters.ts` holds the island's
 * guide, who says hello on Home and is never earned and never owned. This file
 * is the other one: an egg that belongs to one traveller and grows from what
 * that traveller did on Koh Sichang. The guide stays grown for everybody; only
 * this one has a stage.
 *
 * NOT A COMPANION EITHER. `companions.ts` grows REAL animals, one per habitat,
 * each with a scientific name. ChangChang is a made character, so it cannot
 * stand in that list. It borrows that list's rule instead: the ladder is the
 * evidence ladder, so nothing here can be bought, drawn or tapped into being.
 *
 * WHY "KNOWS THE ISLAND" IS FOUR HABITATS AND NOT FIVE. The app has five
 * layers. The fifth on Koh Sichang is Safe, which is the hospital, and there
 * is no quest at a hospital and should not be one. A rule asking for all five
 * would be a promise nobody could finish. A test holds that the island's own
 * quests do cover the number asked for here.
 *
 * IT NEVER GOES HUNGRY. There is no meter that falls with time, because the
 * only thing such a meter measures is how long somebody stayed away. A stage
 * can still drop two ways, neither of them time: a host takes back an approval,
 * or the team moves a pin or changes what kind of place it is, because habitats
 * are read from the map as it is today.
 */

import type { LayerKey, Localised } from './types.ts';

export type ChangChangStage = 'egg' | 'hatched' | 'grown' | 'knowsIsland' | 'guardian';

/** The ladder, lowest first. A screen draws its steps from this. */
export const CHANGCHANG_STAGES: readonly ChangChangStage[] = Object.freeze([
  'egg', 'hatched', 'grown', 'knowsIsland', 'guardian',
]);

/** Separate island days that hatch the egg without a walk. */
export const CHANGCHANG_HATCH_DAYS = 2;
/** Different habitats of the island with host-verified work in them. */
export const CHANGCHANG_ISLAND_HABITATS = 4;
/** Host-verified quests a guardian has behind it, on top of knowing the island. */
export const CHANGCHANG_GUARDIAN_QUESTS = 8;

export const CHANGCHANG_STAGE_NAME: Readonly<Record<ChangChangStage, Localised>> = Object.freeze({
  egg: { en: 'Egg', th: 'ไข่', zh: '蛋' },
  hatched: { en: 'Hatched', th: 'ฟักแล้ว', zh: '已孵化' },
  grown: { en: 'Grown', th: 'โตเต็มวัย', zh: '成年' },
  knowsIsland: { en: 'Knows the island', th: 'รู้จักเกาะ', zh: '熟悉海岛' },
  guardian: { en: 'Guardian', th: 'ผู้พิทักษ์', zh: '守护者' },
});

/**
 * One rung of the ladder: the stage it reaches, and what that costs.
 *
 * THE NUMBERS LIVE HERE AND NOWHERE ELSE, so a screen drawing the whole climb
 * and `changChangNext` drawing the next step can never print different ones.
 *
 * Each rung is counted in its OWN unit, because the four of them measure
 * different things: days, approvals, and the breadth of an island. There is no
 * single score behind them and there is not meant to be - one number would have
 * to trade a habitat against a day, and nothing honest sets that rate. A screen
 * shows the unit next to the number for exactly that reason.
 */
export interface ChangChangRung {
  stage: ChangChangStage;
  need: number;
  /** What the number counts, in a word: it follows "1 / 2". */
  unit: Localised;
  /** The whole price as a phrase, for a rung nobody is on yet. */
  price: Localised;
  /** What is left and what it brings, for the rung being climbed. `n` is at least one. */
  left: (n: number) => Required<Localised>;
  /** The same ask, as something a person can go and do. */
  how: Localised;
}

/** The climb, lowest rung first. `egg` is where everybody starts, so it has none. */
export const CHANGCHANG_LADDER: readonly ChangChangRung[] = Object.freeze([
  {
    stage: 'hatched',
    need: CHANGCHANG_HATCH_DAYS,
    unit: { en: 'days', th: 'วัน', zh: '天' },
    price: { en: `${CHANGCHANG_HATCH_DAYS} days on the island`, th: `ไปเกาะ ${CHANGCHANG_HATCH_DAYS} วัน`, zh: `上岛 ${CHANGCHANG_HATCH_DAYS} 天` },
    left: (n) => ({
      en: `${n} more ${n === 1 ? 'day' : 'days'} on the island and the egg hatches`,
      th: `ไปเกาะอีก ${n} วัน ไข่จะฟัก`,
      zh: `再上岛 ${n} 天，蛋就会孵化`,
    }),
    how: {
      en: 'Check in at two places and walk between them, or check in on two separate days.',
      th: 'เช็กอินที่หนึ่งแล้วเดินไปเช็กอินอีกที่ หรือเช็กอินให้ครบสองวัน',
      zh: '在两个地点签到并步行往来，或在两个不同的日子签到。',
    },
  },
  {
    stage: 'grown',
    need: 1,
    unit: { en: 'quest', th: 'ภารกิจ', zh: '项任务' },
    price: { en: '1 approved quest', th: 'ผ่าน 1 ภารกิจ', zh: '通过 1 项任务' },
    left: (n) => ({
      en: `${n} more approved ${n === 1 ? 'quest' : 'quests'} and ChangChang is grown`,
      th: `ผ่านอีก ${n} ภารกิจ น้องจะโตเต็มวัย`,
      zh: `再通过 ${n} 项任务，昌昌就会成年`,
    }),
    how: {
      en: 'Finish one island quest and have the host approve it.',
      th: 'ทำภารกิจบนเกาะหนึ่งอย่าง แล้วให้ผู้จัดตรวจผ่าน',
      zh: '完成一项岛上任务，并由主办方审核通过。',
    },
  },
  {
    stage: 'knowsIsland',
    need: CHANGCHANG_ISLAND_HABITATS,
    unit: { en: 'kinds', th: 'แบบ', zh: '类' },
    price: { en: `${CHANGCHANG_ISLAND_HABITATS} kinds of place`, th: `สถานที่ ${CHANGCHANG_ISLAND_HABITATS} แบบ`, zh: `${CHANGCHANG_ISLAND_HABITATS} 类地点` },
    left: (n) => ({
      en: `Approved quests in ${n} more ${n === 1 ? 'kind' : 'kinds'} of place and ChangChang knows the island`,
      th: `ผ่านภารกิจในสถานที่อีก ${n} แบบ น้องจะรู้จักเกาะ`,
      zh: `再在 ${n} 类地点通过任务，昌昌就会熟悉海岛`,
    }),
    how: {
      en: 'Get approved quests in four kinds of place: the beach, the palace, the shops and the pier. A stretch of shoreline counts as the beach.',
      th: 'ทำภารกิจให้ผ่านครบสี่แบบ คือ ชายหาด วัง ย่านร้านค้า และท่าเรือ ภารกิจเก็บขยะชายฝั่งนับเป็นชายหาด',
      zh: '在四类地点完成并通过任务：海滩、行宫、商店街和码头。海岸清洁任务算作海滩。',
    },
  },
  {
    stage: 'guardian',
    need: CHANGCHANG_GUARDIAN_QUESTS,
    unit: { en: 'quests', th: 'ภารกิจ', zh: '项任务' },
    price: { en: `${CHANGCHANG_GUARDIAN_QUESTS} approved quests`, th: `ผ่าน ${CHANGCHANG_GUARDIAN_QUESTS} ภารกิจ`, zh: `通过 ${CHANGCHANG_GUARDIAN_QUESTS} 项任务` },
    left: (n) => ({
      en: `${n} more approved ${n === 1 ? 'quest' : 'quests'} and ChangChang is a guardian`,
      th: `ผ่านอีก ${n} ภารกิจ น้องจะเป็นผู้พิทักษ์`,
      zh: `再通过 ${n} 项任务，昌昌就会成为守护者`,
    }),
    how: {
      en: `Reach ${CHANGCHANG_GUARDIAN_QUESTS} approved quests on the island. The shoreline ones count.`,
      th: `ทำภารกิจบนเกาะให้ผ่านครบ ${CHANGCHANG_GUARDIAN_QUESTS} อย่าง ภารกิจเก็บขยะชายฝั่งก็นับ`,
      zh: `在岛上累计通过 ${CHANGCHANG_GUARDIAN_QUESTS} 项任务，海岸清洁任务也算。`,
    },
  },
]);

/** The rung that reaches this stage. Null for `egg`, which nobody climbs to. */
export const changChangRung = (stage: ChangChangStage): ChangChangRung | null =>
  CHANGCHANG_LADDER.find((r) => r.stage === stage) ?? null;

/**
 * The kinds of place behind "knows the island", by name, so a screen can tick
 * them off. "2 of 4" does not say where to go next; this does. A test holds
 * that these are the kinds the island's own quests are in, and no others.
 */
export const CHANGCHANG_KINDS_OF_PLACE: readonly { layer: LayerKey; name: Localised }[] = Object.freeze([
  { layer: 'Green', name: { en: 'Beach', th: 'ชายหาด', zh: '海滩' } },
  { layer: 'Wellness', name: { en: 'Palace', th: 'วัง', zh: '行宫' } },
  { layer: 'Food', name: { en: 'Shops', th: 'ย่านร้านค้า', zh: '商店街' } },
  { layer: 'Quest', name: { en: 'Pier', th: 'ท่าเรือ', zh: '码头' } },
]);

/** What one traveller did on Koh Sichang. Every field is read out of the ledger. */
export interface ChangChangEvidence {
  /** Distinct island days with a check-in. */
  visitDays: number;
  /** Legs measured as walked, with both ends on the island. */
  walkedLegs: number;
  /** Quests a host approved and nobody has taken back. */
  questsVerified: number;
  /** The different habitats those quests were in. */
  habitatsVerified: readonly LayerKey[];
}

export interface ChangChangNext {
  stage: ChangChangStage;
  how: Localised;
  have: number;
  need: number;
}

/** The thing on the shelf. Decoration drawn for the app; the record behind it is the real part. */
export type KeepsakeKind = 'postcard' | 'stamp' | 'shoes' | 'plant' | 'palace' | 'plate' | 'ticket' | 'bottle';

/** One item in the room, and the record it stands for. */
export interface ChangChangKeepsake {
  id: string;
  kind: KeepsakeKind;
  /** The island day it happened, YYYY-MM-DD. */
  on: string;
  /** Where, or the name of the quest. */
  what: Localised;
  /** Who approved it. Null where the phone measured it and no person did. */
  approvedBy: string | null;
}

/** What `GET /changchang` answers. */
export interface ChangChangRoom {
  stage: ChangChangStage;
  evidence: ChangChangEvidence;
  next: ChangChangNext | null;
  keepsakes: ChangChangKeepsake[];
}

export const KEEPSAKE_NAME: Readonly<Record<KeepsakeKind, Localised>> = Object.freeze({
  postcard: { en: 'First postcard', th: 'โปสการ์ดใบแรก', zh: '第一张明信片' },
  stamp: { en: 'Came-back stamp', th: 'ตราประทับวันที่กลับมา', zh: '重访印章' },
  shoes: { en: 'Walking shoes', th: 'รองเท้าคู่เดิน', zh: '步行鞋' },
  plant: { en: 'Potted plant', th: 'ต้นไม้ในกระถาง', zh: '盆栽' },
  palace: { en: 'Pavilion model', th: 'ศาลาจำลอง', zh: '凉亭模型' },
  plate: { en: 'Little plate', th: 'จานใบเล็ก', zh: '小盘子' },
  ticket: { en: 'Boat ticket', th: 'ตั๋วเรือ', zh: '船票' },
  bottle: { en: 'Washed-up bottle', th: 'ขวดที่เก็บจากฝั่ง', zh: '岸边拾到的瓶子' },
});

const KEEPSAKE_OF_LAYER: Readonly<Record<LayerKey, KeepsakeKind>> = Object.freeze({
  Green: 'plant', Wellness: 'palace', Food: 'plate', Quest: 'ticket', Safe: 'plant',
});

/** The item a verified quest leaves. The shore has its own; a quest near no known place gets the plain one. */
export const keepsakeForQuest = (site: LayerKey | 'shore' | null): KeepsakeKind => {
  if (site === 'shore') return 'bottle';
  return site ? KEEPSAKE_OF_LAYER[site] : 'plant';
};

const knowsIsland = (e: ChangChangEvidence): boolean =>
  new Set(e.habitatsVerified).size >= CHANGCHANG_ISLAND_HABITATS;

/** The stage this evidence has reached. More evidence never lowers it. */
export function changChangStage(e: ChangChangEvidence): ChangChangStage {
  if (knowsIsland(e) && e.questsVerified >= CHANGCHANG_GUARDIAN_QUESTS) return 'guardian';
  if (knowsIsland(e)) return 'knowsIsland';
  if (e.questsVerified >= 1) return 'grown';
  if (e.walkedLegs >= 1 || e.visitDays >= CHANGCHANG_HATCH_DAYS) return 'hatched';
  return 'egg';
}

/**
 * How far this evidence has come up one rung, counted in that rung's own unit.
 *
 * It answers for ANY rung, not only the next one, so a screen can show the
 * whole climb at once. A rung still out of reach honestly reads zero, because
 * nothing counts towards it yet.
 */
export function changChangHave(e: ChangChangEvidence, stage: ChangChangStage): number {
  switch (stage) {
    case 'egg': return 0;
    case 'hatched': return Math.min(e.visitDays, CHANGCHANG_HATCH_DAYS);
    case 'grown': return Math.min(e.questsVerified, 1);
    case 'knowsIsland': return new Set(e.habitatsVerified).size;
    case 'guardian': return e.questsVerified;
  }
}

/** What moves it on, as something a person can go and do. Null at the top. */
export function changChangNext(e: ChangChangEvidence): ChangChangNext | null {
  const reached = changChangStage(e);
  const next = CHANGCHANG_STAGES[CHANGCHANG_STAGES.indexOf(reached) + 1];
  const rung = next ? changChangRung(next) : null;
  if (!next || !rung) return null;
  return { stage: next, how: rung.how, have: changChangHave(e, next), need: rung.need };
}

/**
 * The whole answer, from evidence and the records behind it. Derived, never
 * stored. `keepsakes` arrives oldest first, which is what orders one day.
 */
export const changChangRoom = (
  evidence: ChangChangEvidence, keepsakes: readonly ChangChangKeepsake[],
): ChangChangRoom => ({
  stage: changChangStage(evidence),
  evidence,
  next: changChangNext(evidence),
  // Newest first: the last thing somebody did is what they opened this to see.
  keepsakes: [...keepsakes].reverse().sort((a, b) => b.on.localeCompare(a.on)),
});
