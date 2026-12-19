/**
 * When to set off for the boat back.
 *
 * A timetable answers "when does the boat leave". Somebody on a beach at the
 * far end of the island needs a different answer: when do I have to leave
 * HERE. This works that out from three things, and only the first is the
 * operator's:
 *
 *   the sailing       stated by the operator, with who said it and when
 *   the way there     the traveller's own number, or a walk estimated from GPS
 *   the margin        fifteen minutes, which is OURS - nobody at the pier has
 *                     said how early to be there, so the screen says so
 *
 * Nothing here promises a boat. The sea can stop a sailing that is printed on
 * a ticket, which is why the source line says to ask at the pier.
 */
import { nextSailing, sailsOn, sayWho, statedSailings, type BoatCrossing, type BoatPier, type BoatSailing } from './boat.ts';
import { metresBetween } from './presence.ts';
import { ISLAND_TZ } from './wallet.ts';
import type { Bilingual } from './types.ts';
import { walkMinutes } from './wayfinding.ts';

/** Ours, not the operator's. Ask at the pier and replace it. */
export const PIER_MARGIN_MIN = 15;
/** Under an hour to go is when the screen changes colour. */
export const SOON_MIN = 60;
/** The reminder before the one that says to go. */
export const HEADS_UP_MIN = 30;
/** Where the traveller's own number starts when there is no position. */
export const DEFAULT_TRAVEL_MIN = 30;
export const TRAVEL_STEP_MIN = 5;
export const TRAVEL_MAX_MIN = 120;

/** Further than the island is long: the phone is on the mainland, or lost. */
const ON_THE_ISLAND_M = 8_000;
/**
 * The road is longer than the straight line, on an island of hills. Guessing
 * short is the direction that misses a boat, so this guesses long.
 */
const ROAD_OVER_STRAIGHT = 1.5;

const DAY_MIN = 24 * 60;
const toMin = (hhmm: string): number => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
const toClock = (min: number): string => {
  const m = ((min % DAY_MIN) + DAY_MIN) % DAY_MIN;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
const islandMinutes = (now: Date): number => toMin(new Intl.DateTimeFormat('en-GB', {
  timeZone: ISLAND_TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
}).format(now));

const byTime = (a: BoatSailing, b: BoatSailing) => toMin(a.at) - toMin(b.at);

export interface WayBack {
  crossing: BoatCrossing;
  pier: BoatPier;
  /** Every sailing stated for today, earliest first. May be empty. */
  sailings: BoatSailing[];
  /** The first one stated for tomorrow, for somebody who has missed the last. */
  tomorrow: BoatSailing | null;
}

/** The crossing that leaves the island, or null where nobody has stated one. */
export function wayBack(
  crossings: readonly BoatCrossing[], piers: readonly BoatPier[], now: Date = new Date(),
): WayBack | null {
  for (const crossing of crossings) {
    const pier = piers.find((p) => p.id === crossing.fromPierId);
    const stated = statedSailings(crossing);
    if (pier?.side !== 'island' || stated.length === 0) continue;
    const dayAfter = new Date(now.getTime() + DAY_MIN * 60_000);
    return {
      crossing,
      pier,
      sailings: stated.filter((s) => sailsOn(s, now)).sort(byTime),
      tomorrow: stated.filter((s) => sailsOn(s, dayAfter)).sort(byTime)[0] ?? null,
    };
  }
  return null;
}

/** Minutes on foot to the pier, to the next five, or null when the phone is not on the island. */
export function walkToPier(
  here: { lat: number; lng: number } | null, pier: { lat: number; lng: number },
): number | null {
  if (!here) return null;
  const metres = metresBetween(here, pier);
  if (metres > ON_THE_ISLAND_M) return null;
  const minutes = Math.ceil(walkMinutes(metres * ROAD_OVER_STRAIGHT) / TRAVEL_STEP_MIN) * TRAVEL_STEP_MIN;
  return Math.min(minutes, TRAVEL_MAX_MIN);
}

export type BackState = 'relaxed' | 'soon' | 'go' | 'missed';

export interface BackPlan {
  state: BackState;
  sailing: BoatSailing;
  /** The way there this was worked out from. A guess more often than not, so the sentences name it. */
  travelMin: number;
  /** The stated time has passed, whatever the way there. */
  departed: boolean;
  /** The clock time to set off, margin included. */
  leaveAt: string;
  /** Until then. Zero or less once it has passed. */
  minutesLeft: number;
  /** How early they reach the pier by leaving this minute. Negative is too late. */
  spareMin: number;
  /** The next sailing today that can still be reached, once this one cannot. */
  instead: BoatSailing | null;
}

export function planBack(
  sailing: BoatSailing, sailings: readonly BoatSailing[], travelMin: number, now: Date = new Date(),
): BackPlan {
  const at = islandMinutes(now);
  const leave = toMin(sailing.at) - travelMin - PIER_MARGIN_MIN;
  const minutesLeft = leave - at;
  const spareMin = toMin(sailing.at) - travelMin - at;
  const state: BackState = spareMin < 0 ? 'missed'
    : minutesLeft <= 0 ? 'go'
      : minutesLeft <= SOON_MIN ? 'soon' : 'relaxed';
  return {
    state, sailing, travelMin, departed: toMin(sailing.at) < at, leaveAt: toClock(leave), minutesLeft, spareMin,
    instead: state === 'missed' ? sailings.find((s) => toMin(s.at) >= at + travelMin) ?? null : null,
  };
}

/** Sailings that have not left yet today. */
export const stillToSail = (back: WayBack, now: Date = new Date()): BoatSailing[] => {
  const next = nextSailing(back.crossing, now);
  return next === null ? [] : back.sailings.filter((s) => toMin(s.at) >= toMin(next.at));
};

/** When to speak up: half an hour before setting off, and at the moment itself. Only what is ahead. */
export function backReminders(plan: BackPlan, now: Date = new Date()): { at: Date; about: 'ready' | 'go' }[] {
  const minute = Math.floor(now.getTime() / 60_000) * 60_000;
  return ([['ready', plan.minutesLeft - HEADS_UP_MIN], ['go', plan.minutesLeft]] as const)
    .filter(([, inMin]) => inMin > 0)
    .map(([about, inMin]) => ({ about, at: new Date(minute + inMin * 60_000) }));
}

const sayMinutes = (total: number): Bilingual => {
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return { en: `${m} min`, th: `${m} นาที`, zh: `${m} 分钟` };
  if (m === 0) return { en: `${h} h`, th: `${h} ชม.`, zh: `${h} 小时` };
  return { en: `${h} h ${m} min`, th: `${h} ชม. ${m} นาที`, zh: `${h} 小时 ${m} 分钟` };
};

/** The three lines at the top of the screen. `big` is always a clock time. */
export function sayBack(plan: BackPlan, tomorrow: BoatSailing | null): { lead: Bilingual; big: string; note: Bilingual } {
  const boat = plan.sailing.at;
  if (plan.state === 'missed') {
    const lead: Bilingual = plan.departed
      ? { en: `The ${boat} has left`, th: `เลยเวลาเรือรอบ ${boat} แล้ว`, zh: `${boat} 的班次已过` }
      : {
        en: `${plan.travelMin} min to the pier is too long for the ${boat}`,
        th: `ถ้าไปท่าเรือใช้ ${plan.travelMin} นาที จะไม่ทันรอบ ${boat}`,
        zh: `若到码头需 ${plan.travelMin} 分钟，就赶不上 ${boat} 的船`,
      };
    if (plan.instead) {
      return {
        lead, big: plan.instead.at,
        note: { en: 'is the next one you can still catch', th: 'คือรอบถัดไปที่ยังไปทัน', zh: '是您还能赶上的下一班' },
      };
    }
    return {
      lead, big: tomorrow?.at ?? boat,
      note: tomorrow
        ? {
          en: 'tomorrow is the next stated sailing. Ring the boat first, then find a bed for tonight.',
          th: 'พรุ่งนี้คือรอบถัดไปที่บอกไว้ โทรถามเรือก่อน ถ้าไม่มีเรือแล้วค่อยหาที่พักคืนนี้',
          zh: '（明天）是下一班已说明的班次。请先致电船家，再安排今晚住宿。',
        }
        : {
          en: 'was the last stated sailing. Ring the boat first, then find a bed for tonight.',
          th: 'คือรอบสุดท้ายที่บอกไว้ โทรถามเรือก่อน ถ้าไม่มีเรือแล้วค่อยหาที่พักคืนนี้',
          zh: '是最后一班已说明的班次。请先致电船家，再安排今晚住宿。',
        },
    };
  }
  if (plan.state === 'go') {
    return {
      lead: { en: `Set off now for the ${boat}`, th: `ออกเดินทางตอนนี้ เรือรอบ ${boat}`, zh: `现在出发，赶 ${boat} 的船` },
      big: boat,
      note: {
        en: `If the pier is ${plan.travelMin} min away, you get there ${plan.spareMin} min before it leaves.`,
        th: `ถ้าใช้เวลา ${plan.travelMin} นาที จะถึงท่าก่อนเรือออก ${plan.spareMin} นาที`,
        zh: `若路程为 ${plan.travelMin} 分钟，可在开船前 ${plan.spareMin} 分钟到达码头。`,
      },
    };
  }
  const left = sayMinutes(plan.minutesLeft);
  const note: Bilingual = {
    en: `${left.en} from now, for the ${boat} boat`,
    th: `เหลืออีก ${left.th} สำหรับเรือรอบ ${boat}`,
    zh: `还有 ${left.zh}，赶 ${boat} 的船`,
  };
  return plan.state === 'soon'
    ? { lead: { en: 'Get ready. Leave here by', th: 'เตรียมตัวได้แล้ว ออกจากที่นี่ภายใน', zh: '请准备，最晚出发时间' }, big: plan.leaveAt, note }
    : { lead: { en: 'You have time. Leave here by', th: 'เที่ยวต่อได้ ออกจากที่นี่ภายใน', zh: '时间充裕，最晚出发时间' }, big: plan.leaveAt, note };
}

/** Who stated this sailing and when, and that the sea has the last word. */
export function sayBackSource(sailing: BoatSailing): Bilingual {
  const who = sayWho(sailing.saidBy);
  return {
    en: `The ${sailing.at} is according to ${who.en}, read on ${sailing.readOn}. Weather can stop a boat, so ask at the pier.`,
    th: `รอบ ${sailing.at} ตาม${who.th} อ่านเมื่อ ${sailing.readOn} เรืออาจงดเพราะอากาศ ถามที่ท่าอีกครั้ง`,
    zh: `${sailing.at} 班次据${who.zh}，读取于 ${sailing.readOn}。天气可能导致停航，请在码头确认。`,
  };
}
