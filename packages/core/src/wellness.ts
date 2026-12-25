/**
 * The Wellness Engine: mood check-in, Chiva Balance, and the route a mood asks for.
 *
 * The one distinction that must never blur:
 *
 *   Healthy Score is a property of a PLACE   - air, crowding, safety, walkability.
 *   Chiva Balance is a property of the TRIP  - how this traveller's days are going.
 *
 * Both are explainable, and Balance carries something the place score does not
 * need: a `source` on every component, because one is what somebody told us, one
 * is counted from their check-ins, and three stand on figures nobody measured
 * for them: an assumed distance per stop, and the air and crowding stored with
 * the place. Until 26 December 2026 those three said MEASURED. A wellbeing
 * number that mixes them without saying which is which should not be trusted.
 *
 * What this is NOT, and must never be presented as: a health assessment. It
 * reads mood as a travel preference - a tired traveller gets a gentler day -
 * and nothing here diagnoses anything or gives medical advice.
 */

import type { Bilingual, Localised } from './types.ts';

/**
 * Four moods, in plain travel language.
 *
 * Deliberately not a 1-10 scale: a number invites averaging, and an averaged
 * mood is meaningless. Deliberately not clinical words either - this is an
 * app for planning a day out.
 */
export type MoodKey = 'drained' | 'tense' | 'steady' | 'bright';

export const MOODS: Record<MoodKey, { label: Bilingual; asks: Bilingual }> = {
  drained: {
    label: { en: 'Drained', th: 'หมดแรง', zh: '疲惫' },
    asks: { en: 'A short, quiet day', th: 'วันสั้นๆ เงียบๆ', zh: '短一点、安静一点的一天' },
  },
  tense: {
    label: { en: 'Tense', th: 'เครียด', zh: '紧绷' },
    asks: { en: 'Green space, away from crowds', th: 'พื้นที่สีเขียว เลี่ยงที่คนเยอะ', zh: '绿地，避开人多的地方' },
  },
  steady: {
    label: { en: 'Steady', th: 'ปกติดี', zh: '平稳' },
    asks: { en: 'The day you planned', th: 'ตามแผนที่วางไว้', zh: '按原计划的一天' },
  },
  bright: {
    label: { en: 'Bright', th: 'สดชื่น', zh: '轻快' },
    asks: { en: 'Room for more', th: 'ไหวมากกว่านี้', zh: '还能多安排一些' },
  },
};

export const MOOD_KEYS = Object.keys(MOODS) as MoodKey[];
export const isMoodKey = (v: string): v is MoodKey => v in MOODS;

export interface MoodCheckin {
  /** ISO instant. */
  at: string;
  mood: MoodKey;
  /** Optional, and never interpreted - stored so a person can read it back. */
  note: string | null;
}

/** Where a component's number came from. Shown, never hidden. */
export type BalanceSource = 'measured' | 'self-reported' | 'estimated';

export interface BalanceComponent {
  key: 'rest' | 'movement' | 'nature' | 'air' | 'quiet';
  label: Bilingual;
  /** The raw value, in English. Older apps print this. */
  display: string;
  /** The raw value in the reader's language; for an estimate, why it is one. */
  detail: Localised;
  /** 0-100. */
  subScore: number;
  weight: number;
  source: BalanceSource;
}

export interface ChivaBalance {
  /** 0-100, or null when there is not enough of a trip to say anything. */
  total: number | null;
  components: BalanceComponent[];
  /** Days of activity the number is built from. */
  days: number;
  /** Why it is null, when it is. Never leave that unexplained. */
  note: Bilingual | null;
}

/** What the engine needs to know about the trip so far. */
export interface BalanceInput {
  moods: MoodCheckin[];
  /** One entry per place visited, in visit order. */
  visits: {
    at: string;
    layer: string;
    aqi: number;
    crowdDensity: number;
  }[];
  /** Kilometres walked, per day of the trip. Assumed from the stops by every caller: no phone reports it. */
  walkedKmPerDay: number[];
}

/** A trip shorter than this cannot say anything about balance. */
export const MIN_VISITS_FOR_BALANCE = 3;

const MOOD_VALUE: Record<MoodKey, number> = {
  drained: 20, tense: 45, steady: 75, bright: 95,
};

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const mean = (xs: number[]) => (xs.length === 0 ? 0 : xs.reduce((a, b) => a + b, 0) / xs.length);

/** Green space, as the layers name it. */
const RESTORATIVE = new Set(['Green', 'Wellness']);

/**
 * Movement scores as a BAND, not a ladder.
 *
 * Zero walking is not a good trip and neither is twenty kilometres a day. The
 * peak sits at a comfortable island day; both ends fall away. A metric that
 * rewarded distance without limit would push a tired traveller to walk more,
 * which is the opposite of what this engine is for.
 */
export function movementSubScore(kmPerDay: number): number {
  const ideal = 6;
  const spread = 5;
  return Math.round(100 * Math.exp(-((kmPerDay - ideal) ** 2) / (2 * spread ** 2)));
}

/**
 * Compute Chiva Balance.
 *
 * Returns null rather than a number when the trip is too short. A balance
 * score built from one afternoon is a guess wearing a number's clothes, and
 * the traveller has no way to know that unless we say so.
 */
export function chivaBalance(input: BalanceInput): ChivaBalance {
  const { moods, visits, walkedKmPerDay } = input;
  const days = walkedKmPerDay.length;

  if (visits.length < MIN_VISITS_FOR_BALANCE) {
    return {
      total: null,
      components: [],
      days,
      note: {
        en: `Not enough of the trip yet — ${visits.length} of ${MIN_VISITS_FOR_BALANCE} places visited`,
        th: `ข้อมูลยังไม่พอ — ไปมาแล้ว ${visits.length} จาก ${MIN_VISITS_FOR_BALANCE} แห่ง`,
        zh: `行程数据还不够 — 已到访 ${visits.length} 处，共需 ${MIN_VISITS_FOR_BALANCE} 处`,
      },
    };
  }

  // Recent moods weigh more: how someone felt on day one says little about
  // day five. The most recent five are all that is read.
  const recent = [...moods].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 5);
  const restScore = recent.length === 0 ? 60 : Math.round(mean(recent.map((m) => MOOD_VALUE[m.mood])));

  const kmPerDay = days === 0 ? 0 : mean(walkedKmPerDay);
  const natureShare = visits.filter((v) => RESTORATIVE.has(v.layer)).length / visits.length;
  const meanAqi = mean(visits.map((v) => v.aqi));
  const meanCrowd = mean(visits.map((v) => v.crowdDensity));

  const components: BalanceComponent[] = [
    {
      key: 'rest',
      label: { en: 'How you have felt', th: 'ความรู้สึกของคุณ', zh: '你的感受' },
      display: recent.length === 0
        ? 'No check-ins yet'
        : `${recent.length} check-in${recent.length === 1 ? '' : 's'}`,
      detail: recent.length === 0
        ? { en: 'You have not said yet', th: 'ยังไม่ได้บอกความรู้สึก', zh: '你还没有记录感受' }
        : {
          en: `From the last ${recent.length === 1 ? 'time' : `${recent.length} times`} you told us`,
          th: `จาก ${recent.length} ครั้งล่าสุดที่คุณบอก`,
          zh: `取自你最近 ${recent.length} 次的记录`,
        },
      subScore: restScore,
      weight: 0.3,
      source: 'self-reported',
    },
    {
      key: 'movement',
      label: { en: 'Movement', th: 'การเคลื่อนไหว', zh: '活动量' },
      display: `${kmPerDay.toFixed(1)} km a day`,
      detail: {
        en: `About ${kmPerDay.toFixed(1)} km a day, worked out from your stops. Your distance is not measured.`,
        th: `ราว ${kmPerDay.toFixed(1)} กม. ต่อวัน คิดจากจำนวนที่ที่ไป ไม่ได้วัดระยะจริง`,
        zh: `每天约 ${kmPerDay.toFixed(1)} 公里，按到访地点数推算，并未实际测量`,
      },
      subScore: movementSubScore(kmPerDay),
      weight: 0.2,
      source: 'estimated',
    },
    {
      key: 'nature',
      label: { en: 'Time in green space', th: 'เวลาในพื้นที่สีเขียว', zh: '在绿地中的时间' },
      display: `${Math.round(natureShare * 100)}% of your stops`,
      detail: {
        en: `${Math.round(natureShare * 100)}% of your check-ins`,
        th: `${Math.round(natureShare * 100)}% ของที่ที่คุณเช็กอิน`,
        zh: `占你签到地点的 ${Math.round(natureShare * 100)}%`,
      },
      subScore: Math.round(clamp(natureShare * 180, 0, 100)),
      weight: 0.2,
      source: 'measured',
    },
    {
      key: 'air',
      label: { en: 'Air you have breathed', th: 'อากาศที่คุณหายใจ', zh: '你呼吸的空气' },
      display: `${Math.round(meanAqi)} AQI average`,
      detail: {
        en: `${Math.round(meanAqi)} AQI on average, from the figure set for each place, not the air while you were there`,
        th: `เฉลี่ย ${Math.round(meanAqi)} AQI จากค่าที่ตั้งไว้ของแต่ละที่ ไม่ใช่ค่าตอนที่คุณไป`,
        zh: `平均 ${Math.round(meanAqi)} AQI，取自各地点的预设值，并非你到访时的数据`,
      },
      subScore: Math.round(clamp(100 - (meanAqi - 20) * 1.1, 0, 100)),
      weight: 0.15,
      source: 'estimated',
    },
    {
      key: 'quiet',
      label: { en: 'Quiet', th: 'ความสงบ', zh: '安静程度' },
      // A seeded density, not a count of anybody. No figure is printed for it.
      display: 'Estimated',
      detail: {
        en: 'Nobody counted people at these places',
        th: 'ไม่ได้นับคนจริงในที่ที่คุณไป',
        zh: '这些地点并未实际统计人数',
      },
      subScore: Math.round(clamp(100 - (meanCrowd - 0.5) * 28, 0, 100)),
      weight: 0.15,
      source: 'estimated',
    },
  ];

  const total = Math.round(
    components.reduce((n, c) => n + c.subScore * c.weight, 0),
  );

  return { total: clamp(total, 0, 100), components, days, note: null };
}

/**
 * What a mood asks of the day - the deck's "เส้นทางบรรโลงใจ".
 *
 * A preference, not a prescription: it changes how far the plan sends someone
 * and what it favours, and it never removes their ability to ask for
 * something else.
 */
export function routeBiasFor(mood: MoodKey): {
  energy: 'gentle' | 'moderate' | 'full';
  favour: string[];
  avoidCrowds: boolean;
} {
  switch (mood) {
    case 'drained': return { energy: 'gentle', favour: ['Wellness', 'Green'], avoidCrowds: true };
    case 'tense': return { energy: 'gentle', favour: ['Green'], avoidCrowds: true };
    case 'bright': return { energy: 'full', favour: [], avoidCrowds: false };
    case 'steady':
    default: return { energy: 'moderate', favour: [], avoidCrowds: false };
  }
}
