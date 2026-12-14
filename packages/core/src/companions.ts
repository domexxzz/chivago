/**
 * Companions - an egg per habitat, hatched by the evidence you already earn.
 *
 * The design question a collection mechanic has to answer is what makes one
 * rare. Spending points would make this a shop; a random roll would make it a
 * slot machine. Neither is a thing a conservation app should teach.
 *
 * So the ladder is the EVIDENCE LADDER the rest of the app already runs on,
 * made visible as a creature:
 *
 *   egg        you checked in there. Self-verified presence, geofenced.
 *   hatchling  you came back. Presence at more than one place in that habitat.
 *   grown      a host verified work you did there. The Green-Point standard.
 *
 * A companion is therefore not a prize. It is a picture of what kind of
 * evidence somebody has accumulated in one habitat, and it cannot be bought,
 * rolled for, or farmed by standing still in one spot.
 *
 * The species are REAL animals of those Samui habitats, with scientific names
 * and one true fact each. Invented monsters would have been easier and would
 * have taught nothing; an app whose whole argument is that the island is worth
 * looking after can name what actually lives on it.
 *
 * The five are the team's own mascots, brought in on 8 September 2026
 * (docs/51): the animals people on Samui actually meet - the coconut monkey,
 * the junglefowl, the octopus, the turtle, the buffalo. Each still carries a
 * scientific name, a habitat and one checkable fact, because a mascot that
 * cannot be looked up is a cartoon, not a companion.
 */

import type { AreaKey } from './areas.ts';
import type { Bilingual, LayerKey } from './types.ts';

export type CompanionStage = 'egg' | 'hatchling' | 'grown';

/** IUCN Red List category. `NE` where the group is not assessed as one species. */
export type IucnStatus = 'LC' | 'NT' | 'VU' | 'EN' | 'CR' | 'NE';

export interface Species {
  key: string;
  /** The habitat it belongs to, which is how a place maps to a companion. */
  layer: LayerKey;
  name: Bilingual;
  scientific: string;
  /**
   * What an unhatched egg is called.
   *
   * The habitat, not the layer key: "Safe egg" is the name of a filter chip,
   * not of a place anybody has been. An egg should say WHERE it came from -
   * that is the whole idea of one per area - while still not saying WHICH
   * animal is inside.
   */
  eggName: Bilingual;
  habitat: Bilingual;
  /**
   * One true thing. Not flavour text - a fact somebody could check.
   *
   * TRUE OF THE SPECIES, not of one island, because this is what a reader
   * sees when the area has nothing of its own to say. An island belongs in
   * `byArea`.
   */
  fact: Bilingual;
  status: IucnStatus;
  /**
   * What this species is in ONE area, where that differs.
   *
   * The companions were chosen for Samui (docs/51) and two of the five facts
   * were written about Samui - the macaques trained to pick its coconuts, the
   * buffalo raised for its village fights. Neither record carried an area,
   * because the species are keyed by layer, so both sentences were shown to
   * every reader in every area. On 14 December 2026 the pitch was settled on
   * Ko Sichang (docs/103) and "บนเกาะสมุย" became a sentence the app says to
   * somebody standing somewhere else.
   *
   * The Samui wording is kept here rather than deleted: it was checked
   * against the place, and a verified local fact is the scarce thing. An area
   * with no entry gets the species-level fact above, which is true wherever
   * the animal is - the honest answer until somebody on that island has
   * checked one of its own.
   */
  byArea?: Partial<Record<AreaKey, { fact: Bilingual }>>;
}

/**
 * The date the conservation categories below were recorded.
 *
 * IUCN status is exactly the kind of claim that ages, and this app does not
 * make claims it cannot date. Verify before showing this to anyone who would
 * know - a biologist reading a stale category is the same credibility loss as
 * a judge finding an invented photograph.
 */
export const SPECIES_AS_OF = '2026-09-08';

export const SPECIES: Record<LayerKey, Species> = {
  Green: {
    key: 'coconut-macaque',
    layer: 'Green',
    name: { en: 'Southern pig-tailed macaque', th: 'ลิงกัง', zh: '南豚尾猴' },
    scientific: 'Macaca nemestrina',
    eggName: { en: 'Grove egg', th: 'ไข่จากสวนมะพร้าว', zh: '椰林之卵' },
    habitat: { en: 'Coconut groves and the inland forest behind them', th: 'สวนมะพร้าวและป่าในด้านหลัง', zh: '椰林以及其后的内陆森林' },
    fact: {
      en: 'Named for its short tail, carried in a curve like a pig\'s.',
      th: 'ได้ชื่อจากหางสั้นที่ยกโค้งขึ้นคล้ายหางหมู',
      zh: '因其短尾弯曲上翘如猪尾而得名。',
    },
    status: 'VU',
    byArea: {
      samui: {
        fact: {
          en: 'On Samui, trained macaques have picked the coconuts from the tall palms for generations.',
          th: 'บนเกาะสมุย ลิงกังที่ฝึกแล้วเก็บมะพร้าวจากต้นสูงให้คนมาหลายชั่วอายุคน',
          zh: '在苏梅岛，受过训练的豚尾猴已经为人们从高大的椰树上摘椰子好几代了。',
        },
      },
    },
  },
  Wellness: {
    key: 'red-junglefowl',
    layer: 'Wellness',
    name: { en: 'Red junglefowl', th: 'ไก่ป่า', zh: '红原鸡' },
    scientific: 'Gallus gallus',
    eggName: { en: 'Hill forest egg', th: 'ไข่จากป่าเนิน', zh: '山林之卵' },
    habitat: { en: 'Hill forest edges above the south coast', th: 'ชายป่าบนเนินเหนือชายฝั่งใต้', zh: '南岸之上的山林边缘' },
    fact: {
      en: 'The wild ancestor of every chicken on earth; the cock crows from the forest edge at first light.',
      th: 'บรรพบุรุษป่าของไก่บ้านทุกตัวบนโลก ตัวผู้ขันจากชายป่าตอนฟ้าสาง',
      zh: '世上所有家鸡的野生祖先；天刚亮时，公鸡便在林缘啼鸣。',
    },
    status: 'LC',
  },
  Food: {
    key: 'day-octopus',
    layer: 'Food',
    name: { en: 'Day octopus', th: 'หมึกสาย', zh: '日行章鱼' },
    scientific: 'Octopus cyanea',
    eggName: { en: 'Reef egg', th: 'ไข่จากแนวปะการัง', zh: '珊瑚礁之卵' },
    habitat: { en: 'Reefs and rock off the fishing villages', th: 'แนวปะการังและโขดหินนอกหมู่บ้านประมง', zh: '渔村外海的珊瑚礁与礁石' },
    fact: {
      en: 'Changes the colour and texture of its skin in under a second, and lives about a year.',
      th: 'เปลี่ยนสีและผิวหนังได้ในเวลาไม่ถึงวินาที และมีอายุราวหนึ่งปี',
      zh: '不到一秒就能改变皮肤的颜色和质感，寿命约一年。',
    },
    status: 'LC',
  },
  Safe: {
    key: 'green-turtle',
    layer: 'Safe',
    name: { en: 'Green sea turtle', th: 'เต่าตนุ', zh: '绿海龟' },
    scientific: 'Chelonia mydas',
    eggName: { en: 'Beach egg', th: 'ไข่จากหาดทราย', zh: '沙滩之卵' },
    habitat: { en: 'Sand beaches and the seagrass off them', th: 'หาดทรายและแหล่งหญ้าทะเลนอกชายฝั่ง', zh: '沙滩以及近岸的海草床' },
    fact: {
      en: 'Returns to the beach it hatched on to nest, decades later.',
      th: 'กลับมาวางไข่ที่หาดเดิมที่ตัวเองฟักออกมา หลังผ่านไปหลายสิบปี',
      zh: '几十年后，依然回到自己孵化的那片沙滩产卵。',
    },
    status: 'EN',
  },
  Quest: {
    key: 'water-buffalo',
    layer: 'Quest',
    name: { en: 'Water buffalo', th: 'ควาย', zh: '水牛' },
    scientific: 'Bubalus bubalis',
    eggName: { en: 'Field egg', th: 'ไข่จากทุ่ง', zh: '田野之卵' },
    habitat: { en: 'The wet fields and the village arenas', th: 'ทุ่งนาน้ำขังและสังเวียนประจำหมู่บ้าน', zh: '水田与村里的斗牛场' },
    fact: {
      en: 'Wallows to keep cool: it has few sweat glands and cannot shed heat the way cattle do.',
      th: 'แช่ปลักเพื่อคลายร้อน เพราะมีต่อมเหงื่อน้อยและระบายความร้อนได้ไม่ดีเท่าวัว',
      zh: '靠泡在泥水里降温：它汗腺很少，散热不如黄牛。',
    },
    // The domestic buffalo is not assessed; its wild ancestor, Bubalus arnee, is EN.
    status: 'NE',
    byArea: {
      samui: {
        fact: {
          en: 'Raised on Samui for the village fights, where a bout ends when one of the two turns and walks away.',
          th: 'เลี้ยงบนเกาะสมุยไว้ชนในสังเวียนหมู่บ้าน การชนจบลงเมื่อตัวหนึ่งหันหลังเดินออกไป',
          zh: '在苏梅岛养来参加村里的斗牛，一场比斗在两头之中有一头转身走开时结束。',
        },
      },
    },
  },
};

export const LAYERS_WITH_SPECIES = Object.keys(SPECIES) as LayerKey[];

/** What somebody has done in one habitat. All of it verifiable. */
export interface HabitatEvidence {
  layer: LayerKey;
  /** Distinct island days checked in on, in this habitat. Geofenced, self-verified. */
  visitDays: number;
  /** Quests in this habitat a HOST approved. The Green-Point standard. */
  questsVerified: number;
  /**
   * Legs walked to or from a place in this habitat, as the ledger measured
   * them: two fixes far enough apart and slow enough to have been on foot.
   *
   * Here because a one-day event cannot produce a second island day. Not a
   * softer signal than a return visit - a walked leg needs two fixes and a
   * plausible pace, where a check-in needs one - just a same-day one.
   *
   * OPTIONAL because not every source of evidence tracks it: the province
   * collection counts a whole province, where "a leg walked here" has no
   * meaning. Absent reads as none rather than forcing every caller to write
   * a zero it does not mean.
   */
  walkedLegs?: number;
}

export interface Companion {
  species: Species;
  stage: CompanionStage;
  evidence: HabitatEvidence;
  /** What would move it on, in the reader's language. Null once grown. */
  nextStep: Bilingual | null;
}

/**
 * Distinct DAYS in a habitat before an egg hatches.
 *
 * This counted distinct PLACES until it was tested against the island that
 * actually exists: there is one seeded place per habitat, so two places in
 * one habitat was unreachable and no egg could ever hatch. A mechanic that
 * cannot complete is worse than no mechanic - it is a promise on screen with
 * nothing behind it.
 *
 * Days keeps what places were reaching for. Two check-ins at one beach in one
 * afternoon is still one day, so it rewards coming back rather than
 * loitering, and it does not require an island bigger than this one.
 */
export const HATCH_AT_DAYS = 2;

/**
 * The stage one habitat's evidence has reached.
 *
 * Monotonic in both inputs on purpose: nothing a traveller does can move a
 * companion backwards, for the same reason spending points never lowers a
 * level. A collection that can shrink teaches people not to use the app.
 */
export function stageFor(evidence: HabitatEvidence): CompanionStage | null {
  if (evidence.questsVerified > 0) return 'grown';
  // Either signal hatches it: coming back on another day, or walking a leg
  // here. The one-day event has no second day, and three of the five habitats
  // at KU Sriracha have no quest either — without this they are dead ends
  // wearing an instruction nobody can follow.
  if (evidence.visitDays >= HATCH_AT_DAYS || (evidence.walkedLegs ?? 0) >= 1) return 'hatchling';
  if (evidence.visitDays >= 1) return 'egg';
  return null;
}

function nextStepFor(
  stage: CompanionStage,
  evidence: HabitatEvidence,
  s: Species,
): Bilingual | null {
  if (stage === 'grown') return null;
  if (stage === 'hatchling') {
    return {
      en: `Have a host verify one ${s.layer} quest to raise your ${s.name.en}`,
      th: `ให้ผู้จัดภารกิจยืนยันภารกิจสาย${s.layer} หนึ่งครั้ง เพื่อให้${s.name.th}โตเต็มวัย`,
      zh: `请主办方验证一次${s.layer}任务，让你的${s.name.zh}长大成年`,
    };
  }
  // Both ways out, and the walk first: it is the one somebody standing here
  // today can actually do. Naming only the return visit is what made this an
  // instruction nobody at a one-day event could follow.
  const left = HATCH_AT_DAYS - evidence.visitDays;
  return {
    en: `Walk a leg from here, or check in on ${left} more day${left === 1 ? '' : 's'}, to hatch this egg`,
    th: `เดินจากที่นี่ไปอีกที่ หรือเช็กอินอีก ${left} วัน เพื่อฟักไข่ใบนี้`,
    zh: `从这里走上一段路，或再签到 ${left} 天，就能孵化这枚蛋`,
  };
}

/**
 * The companions somebody has, from what they have actually done.
 *
 * Derived, never stored. A stored collection is a second record of facts the
 * ledger already holds, and two records of one fact eventually disagree - the
 * mistake this project avoided once already by reading visits out of the
 * ledger rather than keeping a visits table beside it.
 */
export function companionsFor(evidence: HabitatEvidence[], area: AreaKey): Companion[] {
  const byLayer = new Map(evidence.map((e) => [e.layer, e]));
  return LAYERS_WITH_SPECIES.flatMap((layer) => {
    const e = byLayer.get(layer) ?? { layer, visitDays: 0, questsVerified: 0 };
    const stage = stageFor(e);
    if (stage === null) return [];
    const species = speciesIn(SPECIES[layer], area);
    return [{ species, stage, evidence: e, nextStep: nextStepFor(stage, e, species) }];
  });
}

/**
 * The species as it is in one area. Never throws, never partial.
 *
 * RESOLVED HERE AND NOT IN THE SCREEN, because the screens that show a
 * companion - CompanionHome, WalletScreen - read `companion.species` straight
 * off what the API sent and none of them knows which area the reader is in.
 * Giving three React components an area prop to fix one sentence would put
 * the same decision in three places and let them drift.
 *
 * `byArea` is dropped from what comes back: the answer for this area has been
 * chosen, and leaving the other areas' wording attached invites a caller to
 * pick again, differently.
 */
export function speciesIn(species: Species, area: AreaKey): Species {
  const { byArea, ...rest } = species;
  return { ...rest, fact: byArea?.[area]?.fact ?? species.fact };
}

/** How far along the whole collection is. */
export function collectionSummary(companions: Companion[]): {
  found: number;
  total: number;
  grown: number;
} {
  return {
    found: companions.length,
    total: LAYERS_WITH_SPECIES.length,
    grown: companions.filter((c) => c.stage === 'grown').length,
  };
}
