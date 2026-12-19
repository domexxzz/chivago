/**
 * A kitchen's separated food waste, weighed once a day, graded by somebody else.
 *
 * WHY THIS IS A SEPARATE THING FROM A PROOF. A cleanup proof answers "did this
 * person stand on that beach and pick something up". This answers a different
 * question that a fee office and an investor both ask: "how many kilograms did
 * THIS PREMISES separate yesterday, and would a composter have taken them".
 * The first is about a person and a place. The second is about a business and
 * a day, and nothing in the proof tables has a premises or a date in it.
 *
 * THE GRADE IS THE POINT, not the weight. Ko Sichang already digests food
 * waste with black soldier fly larvae, and the thing that closes a composting
 * scheme is never the volume - it is contamination. A bin of food with tissue,
 * straws and skewers through it is not food waste, it is mixed waste wearing a
 * green lid, and sending it on costs the operator more than refusing it. So a
 * handover carries a grade or it carries nothing, and the grade is set by the
 * person who looks in the bin, never by the kitchen that filled it.
 *
 * GRADE C IS WEIGHED AND NOT CREDITED, on purpose. Deleting a refused handover
 * would let a premises quietly retry until something passed, and would hide the
 * one number a kitchen most needs to see: how often its own separation fails.
 * So C is recorded, visible, and worth zero. `creditedKg` is the only function
 * any total should be built from.
 *
 * WHAT THIS MODULE REFUSES TO DECIDE. It does not say the waste was digested,
 * does not price it, and does not convert it to avoided emissions. A kilogram
 * handed over is a kilogram handed over. Whoever wants a carbon figure needs a
 * destination that reports back, and no such report exists yet.
 */

import type { Bilingual } from './types.ts';

/** How clean the bin was, decided by the attestor who looked into it. */
export const ORGANIC_GRADES = ['A', 'B', 'C'] as const;
export type OrganicGrade = (typeof ORGANIC_GRADES)[number];

export const ORGANIC_GRADE_LABEL: Record<OrganicGrade, Bilingual> = {
  A: { en: 'Food only', th: 'เศษอาหารล้วน', zh: '仅食物残渣' },
  B: { en: 'Nearly clean', th: 'เกือบสะอาด', zh: '基本干净' },
  C: { en: 'Refused', th: 'ไม่ผ่าน', zh: '不合格' },
};

export const ORGANIC_GRADE_MEANING: Record<OrganicGrade, Bilingual> = {
  A: {
    en: 'Nothing in the bin but food. Counted in full.',
    th: 'ในถังมีแต่เศษอาหาร นับเต็มจำนวน',
    zh: '桶中只有食物残渣，全额计入。',
  },
  B: {
    en: 'A few foreign items a hand can pick out. Counted, and the kitchen is told what was found.',
    th: 'มีสิ่งแปลกปลอมเล็กน้อยที่หยิบออกได้ นับให้ และแจ้งครัวว่าเจออะไร',
    zh: '有少量可手工挑出的异物。计入，并告知厨房发现了什么。',
  },
  C: {
    en: 'Too mixed for a composter to take. Weighed, recorded, and credited as nothing.',
    th: 'ปนเปื้อนจนปลายทางรับไม่ได้ ชั่งและบันทึกไว้ แต่ไม่นับเป็นน้ำหนัก',
    zh: '混杂程度超出堆肥场可接收范围。称重并记录，但不计入。',
  },
};

/**
 * The kilograms a total may use.
 *
 * One function, because a refused handover that is counted anywhere once will
 * be counted everywhere eventually.
 */
export function creditedKg(weightKg: number, grade: OrganicGrade | null): number {
  if (grade === null || grade === 'C') return 0;
  return weightKg;
}

export function isOrganicGrade(value: unknown): value is OrganicGrade {
  return typeof value === 'string' && (ORGANIC_GRADES as readonly string[]).includes(value);
}

/**
 * A day's bin from one kitchen, before anybody has looked at it.
 *
 * `weighedBy` is a name, not an id, because the person who carries the bin to
 * the scale at closing is rarely the person who holds the account - and a
 * handover signed by "the shop" is the self-reporting this whole module exists
 * to avoid being.
 */
export interface OrganicHandoverInput {
  shopId: string;
  /** The day the kitchen filled the bin, not the day it was typed in. */
  handedOn: string;
  weightKg: number;
  weighedBy: string;
  scalePhotoPath?: string | null;
  binPhotoPath?: string | null;
}

export interface OrganicHandover extends OrganicHandoverInput {
  id: string;
  recordedAt: string;
  grade: OrganicGrade | null;
  attestedBy: string | null;
  attestedHostId: string | null;
  attestedAt: string | null;
  rejectNote: string | null;
  destination: string | null;
}

/**
 * A weight nobody could have carried, and a weight nobody would bother to log.
 *
 * The ceiling is not a guess about kitchens: it is the point past which a
 * single day's bin from one premises is more likely a typo or a month's total
 * than a day's food. A 200-seat restaurant is in the region of 90 kg.
 */
export const MAX_HANDOVER_KG = 500;
export const MIN_HANDOVER_KG = 0.1;

export interface HandoverRefusal {
  code:
    | 'WEIGHT_OUT_OF_RANGE'
    | 'MISSING_WEIGHER'
    | 'ATTESTOR_IS_THE_PREMISES'
    | 'ALREADY_ATTESTED'
    | 'GRADE_C_NEEDS_A_REASON';
  message: Bilingual;
}

const REFUSALS: Record<HandoverRefusal['code'], Bilingual> = {
  WEIGHT_OUT_OF_RANGE: {
    en: `A day's bin weighs between ${MIN_HANDOVER_KG} and ${MAX_HANDOVER_KG} kg.`,
    th: `น้ำหนักต่อวันต้องอยู่ระหว่าง ${MIN_HANDOVER_KG} ถึง ${MAX_HANDOVER_KG} กิโลกรัม`,
    zh: `单日垃圾桶重量应在 ${MIN_HANDOVER_KG} 至 ${MAX_HANDOVER_KG} 公斤之间。`,
  },
  MISSING_WEIGHER: {
    en: 'Say who put the bin on the scale.',
    th: 'ระบุชื่อคนที่ยกถังขึ้นชั่ง',
    zh: '请说明是谁将垃圾桶放上秤。',
  },
  ATTESTOR_IS_THE_PREMISES: {
    en: 'The premises cannot grade its own bin. A named third party does that.',
    th: 'ร้านให้เกรดถังของตัวเองไม่ได้ ต้องเป็นบุคคลที่สามที่ระบุชื่อ',
    zh: '商家不能为自己的垃圾桶评级，需由具名第三方评定。',
  },
  ALREADY_ATTESTED: {
    en: 'This handover has been graded. A grade is not edited; a correction is its own record.',
    th: 'รายการนี้ให้เกรดแล้ว เกรดแก้ไม่ได้ การแก้ไขต้องเป็นรายการใหม่',
    zh: '该记录已评级。评级不可修改，更正须另立记录。',
  },
  GRADE_C_NEEDS_A_REASON: {
    en: 'A refusal has to say what was in the bin, or the kitchen cannot fix it.',
    th: 'การไม่ผ่านต้องบอกว่าเจออะไรในถัง ไม่งั้นครัวแก้ไม่ถูก',
    zh: '不合格必须说明桶中发现了什么，否则厨房无从改进。',
  },
};

export function handoverRefusal(code: HandoverRefusal['code']): HandoverRefusal {
  return { code, message: REFUSALS[code] };
}

/** What a premises may log. Returns the reason it may not, or null. */
export function checkHandover(input: OrganicHandoverInput): HandoverRefusal | null {
  if (!Number.isFinite(input.weightKg)
    || input.weightKg < MIN_HANDOVER_KG
    || input.weightKg > MAX_HANDOVER_KG) {
    return handoverRefusal('WEIGHT_OUT_OF_RANGE');
  }
  if (input.weighedBy.trim() === '') return handoverRefusal('MISSING_WEIGHER');
  return null;
}

export interface AttestationInput {
  grade: OrganicGrade;
  attestedBy: string;
  attestedHostId: string;
  rejectNote?: string | null;
  /**
   * The host the premises' owner holds, or null when they hold none. A host id
   * and not the owner's user id: graders are hosts, and the two never match.
   */
  premisesHostId: string | null;
}

/**
 * Who may grade, and what a grade must carry.
 *
 * The attestor check is the whole differentiator in one `if`. Everything else
 * in this file is bookkeeping; this line is the reason a kilogram here is
 * worth more than a kilogram a household typed into an app about itself.
 */
export function checkAttestation(
  input: AttestationInput,
  existing: { attestedAt: string | null },
): HandoverRefusal | null {
  if (existing.attestedAt !== null) return handoverRefusal('ALREADY_ATTESTED');
  if (input.attestedHostId === input.premisesHostId) {
    return handoverRefusal('ATTESTOR_IS_THE_PREMISES');
  }
  if (input.grade === 'C' && (input.rejectNote ?? '').trim() === '') {
    return handoverRefusal('GRADE_C_NEEDS_A_REASON');
  }
  return null;
}

export interface OrganicTotals {
  /** Every handover logged, refused ones included. */
  handovers: number;
  /** What was put on the scale, refused ones included. */
  weighedKg: number;
  /** What a total may use. Grade C contributes nothing. */
  creditedKg: number;
  byGrade: Record<OrganicGrade, { handovers: number; weighedKg: number }>;
  /** Logged and not yet graded. A claim, not evidence. */
  awaitingAttestation: number;
}

export function organicTotals(
  rows: readonly { weightKg: number; grade: OrganicGrade | null }[],
): OrganicTotals {
  const byGrade = {
    A: { handovers: 0, weighedKg: 0 },
    B: { handovers: 0, weighedKg: 0 },
    C: { handovers: 0, weighedKg: 0 },
  };
  let weighedKg = 0;
  let credited = 0;
  let awaiting = 0;
  for (const row of rows) {
    weighedKg += row.weightKg;
    credited += creditedKg(row.weightKg, row.grade);
    if (row.grade === null) awaiting += 1;
    else {
      byGrade[row.grade].handovers += 1;
      byGrade[row.grade].weighedKg += row.weightKg;
    }
  }
  return {
    handovers: rows.length,
    weighedKg: Number(weighedKg.toFixed(3)),
    creditedKg: Number(credited.toFixed(3)),
    byGrade,
    awaitingAttestation: awaiting,
  };
}

/**
 * How much of an island's daily waste a set of handovers accounts for.
 *
 * `islandKgPerDay` is an argument and not a constant because nobody has
 * measured Ko Sichang's composition, and a figure this page would print as a
 * percentage must carry the denominator it was divided by. Returns null rather
 * than a number when the denominator is not a usable figure: a share of an
 * unknown total is not a share.
 */
export function shareOfIslandDay(
  creditedKgPerDay: number,
  islandKgPerDay: number,
): number | null {
  if (!Number.isFinite(islandKgPerDay) || islandKgPerDay <= 0) return null;
  if (!Number.isFinite(creditedKgPerDay) || creditedKgPerDay < 0) return null;
  return Number(((creditedKgPerDay / islandKgPerDay) * 100).toFixed(3));
}
