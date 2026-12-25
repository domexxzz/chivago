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

/** What moves it on, as something a person can go and do. Null at the top. */
export function changChangNext(e: ChangChangEvidence): ChangChangNext | null {
  switch (changChangStage(e)) {
    case 'egg':
      return {
        stage: 'hatched',
        how: {
          en: 'Check in at two places and walk between them, or check in on two separate days.',
          th: 'เช็กอินที่หนึ่งแล้วเดินไปเช็กอินอีกที่ หรือเช็กอินให้ครบสองวัน',
          zh: '在两个地点签到并步行往来，或在两个不同的日子签到。',
        },
        have: Math.min(e.visitDays, CHANGCHANG_HATCH_DAYS),
        need: CHANGCHANG_HATCH_DAYS,
      };
    case 'hatched':
      return {
        stage: 'grown',
        how: {
          en: 'Finish one island quest and have the host approve it.',
          th: 'ทำภารกิจบนเกาะหนึ่งอย่าง แล้วให้ผู้จัดตรวจผ่าน',
          zh: '完成一项岛上任务，并由主办方审核通过。',
        },
        have: 0,
        need: 1,
      };
    case 'grown':
      return {
        stage: 'knowsIsland',
        how: {
          en: 'Get approved quests in four kinds of place: the beach, the palace, the shops and the pier. A stretch of shoreline counts as the beach.',
          th: 'ทำภารกิจให้ผ่านครบสี่แบบ คือ ชายหาด วัง ย่านร้านค้า และท่าเรือ ภารกิจเก็บขยะชายฝั่งนับเป็นชายหาด',
          zh: '在四类地点完成并通过任务：海滩、行宫、商店街和码头。海岸清洁任务算作海滩。',
        },
        have: new Set(e.habitatsVerified).size,
        need: CHANGCHANG_ISLAND_HABITATS,
      };
    case 'knowsIsland':
      return {
        stage: 'guardian',
        how: {
          en: `Reach ${CHANGCHANG_GUARDIAN_QUESTS} approved quests on the island. The shoreline ones count.`,
          th: `ทำภารกิจบนเกาะให้ผ่านครบ ${CHANGCHANG_GUARDIAN_QUESTS} อย่าง ภารกิจเก็บขยะชายฝั่งก็นับ`,
          zh: `在岛上累计通过 ${CHANGCHANG_GUARDIAN_QUESTS} 项任务，海岸清洁任务也算。`,
        },
        have: e.questsVerified,
        need: CHANGCHANG_GUARDIAN_QUESTS,
      };
    case 'guardian':
      return null;
  }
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
