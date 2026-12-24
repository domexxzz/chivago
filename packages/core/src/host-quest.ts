/**
 * An activity a host writes for itself: a university's own staff, or the
 * people running things on Ko Sichang.
 *
 * Until 26 November 2026 a quest reached the database only from this
 * repository's seed, so a university's own staff could approve work but could
 * not say what the work was. That is the first thing a campus pilot needs and
 * the one it could not do without a developer.
 *
 * WHAT THIS REFUSES.
 *
 *   NOTHING IS PUBLISHED BY THE PERSON WHO WROTE IT. A draft is submitted and a
 *   reviewer from ANOTHER host publishes it or sends it back with a reason. The
 *   people who can put points into circulation and the people who can say what
 *   they are for are not the same people.
 *
 *   A REWARD HAS A CEILING, AND SO DOES THE NUMBER OF PEOPLE. Seats are
 *   required, so the most an activity can ever pay out is known when somebody
 *   approves it (`mostItCanPay`) rather than discovered afterwards.
 *
 *   PUBLISHED WORDS DO NOT MOVE. Somebody joined on the strength of them. A
 *   published activity can be closed; its name, place and reward cannot change
 *   under the people already in it.
 *
 *   ONLY WHERE SOMEBODY RUNS THINGS. A university, and since 24 December 2026
 *   the pilot island. Until then the island published the seed's quests and
 *   nothing else, so its page could never say what is on this Saturday; the
 *   owner opened it. The seed's five stay the pilot's five: a dated activity
 *   stands beside them and is not counted as one.
 */

import { areaByKey, isAreaKey, type AreaKey } from './areas.ts';
import type { Bilingual, Quest } from './types.ts';

export const HOST_QUEST_STATUSES = ['draft', 'submitted', 'returned', 'published', 'closed'] as const;
export type HostQuestStatus = (typeof HOST_QUEST_STATUSES)[number];

export const HOST_QUEST_STATUS_LABEL: Record<HostQuestStatus, Bilingual> = {
  draft: { en: 'Draft', th: 'ฉบับร่าง', zh: '草稿' },
  submitted: { en: 'Waiting for approval', th: 'รออนุมัติ', zh: '待批准' },
  returned: { en: 'Sent back', th: 'ส่งกลับให้แก้', zh: '已退回' },
  published: { en: 'Published', th: 'เผยแพร่แล้ว', zh: '已发布' },
  closed: { en: 'Closed', th: 'ปิดแล้ว', zh: '已关闭' },
};

/** The most one person can earn from one activity. The seed's ordinary quests pay 60 to 150. */
export const HOST_QUEST_MAX_REWARD = 150;
export const HOST_QUEST_MAX_SEATS = 500;
export const HOST_QUEST_RADIUS_M = { min: 50, max: 300, usual: 120 } as const;
export const HOST_QUEST_MINUTES = { min: 10, max: 480 } as const;
/** An activity is an occasion, not a season. */
export const HOST_QUEST_MAX_SPAN_DAYS = 14;
/** What happens and what to bring, on a phone. */
export const HOST_QUEST_ABOUT_MAX = 300;
/** Arriving early is ordinary; arriving the day before is not arriving. */
export const HOST_QUEST_EARLY_MIN = 30;

const DAY_MS = 86_400_000;
/** Thailand has one clock and no summer time. */
const THAILAND_MS = 7 * 3_600_000;

export interface HostQuestInput {
  area: string;
  nameEn: string;
  nameTh: string;
  whereEn: string;
  whereTh: string;
  /** What happens, in the organiser's words. Both languages, or both empty. */
  aboutEn: string;
  aboutTh: string;
  minutes: number;
  rewardPoints: number;
  rewardCurrency: string;
  lat: number;
  lng: number;
  radiusM: number;
  seats: number;
  /** ISO 8601, with an offset or Z. */
  startsAt: string;
  endsAt: string;
}

export const isHostQuestArea = (v: unknown): v is AreaKey =>
  isAreaKey(v) && (v === 'koh-sichang' || areaByKey(v).university === true);

const whole = (n: number, min: number, max: number): boolean =>
  Number.isInteger(n) && n >= min && n <= max;

function wordProblems(q: HostQuestInput): Bilingual[] {
  const short = (value: string) => value.trim().length < 3 || value.trim().length > 80;
  const out: Bilingual[] = [];
  if (short(q.nameEn)) out.push({ en: 'English name: 3 to 80 characters.', th: 'ชื่อภาษาอังกฤษ: 3 ถึง 80 ตัวอักษร', zh: '英文名称：3 至 80 个字符。' });
  if (short(q.nameTh)) out.push({ en: 'Thai name: 3 to 80 characters.', th: 'ชื่อภาษาไทย: 3 ถึง 80 ตัวอักษร', zh: '泰文名称：3 至 80 个字符。' });
  if (short(q.whereEn)) out.push({ en: 'English meeting point: 3 to 80 characters.', th: 'จุดนัดพบภาษาอังกฤษ: 3 ถึง 80 ตัวอักษร', zh: '英文集合点：3 至 80 个字符。' });
  if (short(q.whereTh)) out.push({ en: 'Thai meeting point: 3 to 80 characters.', th: 'จุดนัดพบภาษาไทย: 3 ถึง 80 ตัวอักษร', zh: '泰文集合点：3 至 80 个字符。' });
  if (q.aboutEn.trim() || q.aboutTh.trim()) {
    const wrong = (value: string) => value.trim().length < 3 || value.trim().length > HOST_QUEST_ABOUT_MAX;
    if (wrong(q.aboutEn)) out.push({ en: `English description: 3 to ${HOST_QUEST_ABOUT_MAX} characters, or leave both empty.`, th: `รายละเอียดภาษาอังกฤษ: 3 ถึง ${HOST_QUEST_ABOUT_MAX} ตัวอักษร หรือเว้นว่างทั้งสองภาษา`, zh: `英文说明：3 至 ${HOST_QUEST_ABOUT_MAX} 个字符，或两种语言都留空。` });
    if (wrong(q.aboutTh)) out.push({ en: `Thai description: 3 to ${HOST_QUEST_ABOUT_MAX} characters, or leave both empty.`, th: `รายละเอียดภาษาไทย: 3 ถึง ${HOST_QUEST_ABOUT_MAX} ตัวอักษร หรือเว้นว่างทั้งสองภาษา`, zh: `泰文说明：3 至 ${HOST_QUEST_ABOUT_MAX} 个字符，或两种语言都留空。` });
  }
  return out;
}

function numberProblems(q: HostQuestInput): Bilingual[] {
  const out: Bilingual[] = [];
  if (!whole(q.minutes, HOST_QUEST_MINUTES.min, HOST_QUEST_MINUTES.max)) {
    out.push({ en: 'How long it takes: 10 to 480 minutes.', th: 'ระยะเวลา: 10 ถึง 480 นาที', zh: '时长：10 至 480 分钟。' });
  }
  if (!whole(q.rewardPoints, 0, HOST_QUEST_MAX_REWARD)) {
    out.push({ en: `Points: 0 to ${HOST_QUEST_MAX_REWARD}.`, th: `แต้ม: 0 ถึง ${HOST_QUEST_MAX_REWARD}`, zh: `积分：0 至 ${HOST_QUEST_MAX_REWARD}。` });
  }
  if (q.rewardCurrency !== 'green' && q.rewardCurrency !== 'trip') {
    out.push({ en: 'Choose Green or Trip points.', th: 'เลือกแต้มเขียวหรือแต้มทริป', zh: '请选择绿色积分或旅行积分。' });
  }
  if (!whole(q.seats, 1, HOST_QUEST_MAX_SEATS)) {
    out.push({ en: `Seats: 1 to ${HOST_QUEST_MAX_SEATS}.`, th: `จำนวนรับ: 1 ถึง ${HOST_QUEST_MAX_SEATS}`, zh: `名额：1 至 ${HOST_QUEST_MAX_SEATS}。` });
  }
  if (!whole(q.radiusM, HOST_QUEST_RADIUS_M.min, HOST_QUEST_RADIUS_M.max)) {
    out.push({ en: 'Check-in radius: 50 to 300 metres.', th: 'รัศมีเช็กอิน: 50 ถึง 300 เมตร', zh: '签到半径：50 至 300 米。' });
  }
  return out;
}

function placeProblems(q: HostQuestInput): Bilingual[] {
  if (!isHostQuestArea(q.area)) return [{ en: 'Choose a university or Koh Sichang.', th: 'เลือกมหาวิทยาลัยหรือเกาะสีชัง', zh: '请选择大学或锡昌岛。' }];
  const b = areaByKey(q.area).bbox;
  const inside = q.lat >= b.minLat && q.lat <= b.maxLat && q.lng >= b.minLng && q.lng <= b.maxLng;
  return inside ? [] : [{ en: 'The meeting point is outside this area.', th: 'จุดนัดพบอยู่นอกพื้นที่นี้', zh: '集合点不在该区域内。' }];
}

function timeProblems(q: HostQuestInput, now: Date): Bilingual[] {
  const starts = Date.parse(q.startsAt);
  const ends = Date.parse(q.endsAt);
  if (!Number.isFinite(starts) || !Number.isFinite(ends)) {
    return [{ en: 'Give a start and an end.', th: 'ระบุเวลาเริ่มและเวลาสิ้นสุด', zh: '请填写开始和结束时间。' }];
  }
  if (ends <= starts) return [{ en: 'It must end after it starts.', th: 'เวลาสิ้นสุดต้องอยู่หลังเวลาเริ่ม', zh: '结束时间必须晚于开始时间。' }];
  const out: Bilingual[] = [];
  if (ends <= now.getTime()) out.push({ en: 'It has already ended.', th: 'เวลาสิ้นสุดผ่านไปแล้ว', zh: '结束时间已过。' });
  if (ends - starts > HOST_QUEST_MAX_SPAN_DAYS * DAY_MS) {
    out.push({ en: `At most ${HOST_QUEST_MAX_SPAN_DAYS} days.`, th: `นานไม่เกิน ${HOST_QUEST_MAX_SPAN_DAYS} วัน`, zh: `最多 ${HOST_QUEST_MAX_SPAN_DAYS} 天。` });
  }
  return out;
}

/**
 * Everything wrong with a draft, in words its writer can act on. Empty means it
 * may be submitted.
 */
export const hostQuestProblems = (q: HostQuestInput, now: Date): Bilingual[] => [
  ...placeProblems(q), ...wordProblems(q), ...numberProblems(q), ...timeProblems(q, now),
];

/** What approving this could put into circulation, at most. */
export const mostItCanPay = (q: { rewardPoints: number; seats: number }): number =>
  q.rewardPoints * q.seats;

/** Dates and seats, as somebody deciding whether to go needs them. */
export type QuestEvent = NonNullable<Quest['event']>;

export type QuestEventState = 'open' | 'full' | 'ended' | 'closed';

export function questEventState(e: QuestEvent, now: Date): QuestEventState {
  if (e.closed) return 'closed';
  if (now.getTime() >= Date.parse(e.endsAt)) return 'ended';
  return e.taken >= e.seats ? 'full' : 'open';
}

/** Whether somebody may check in now: from half an hour before it starts until it ends. */
export function questEventArrivable(e: Pick<QuestEvent, 'startsAt' | 'endsAt'>, now: Date): boolean {
  const t = now.getTime();
  return t >= Date.parse(e.startsAt) - HOST_QUEST_EARLY_MIN * 60_000 && t < Date.parse(e.endsAt);
}

/** Midnight in Thailand, so many days from the day it is there now. */
const thaiMidnight = (now: Date, days: number): number =>
  (Math.floor((now.getTime() + THAILAND_MS) / DAY_MS) + days) * DAY_MS - THAILAND_MS;

/** Whether any of it falls today, or on the Saturday and Sunday coming (or the ones it is now). */
function questEventOn(e: Pick<QuestEvent, 'startsAt' | 'endsAt'>, when: Quest['kind'], now: Date): boolean {
  const weekday = new Date(now.getTime() + THAILAND_MS).getUTCDay();
  const saturday = weekday === 0 ? -1 : 6 - weekday;
  const [first, days] = when === 'today' ? [0, 1] : [saturday, 2];
  return Date.parse(e.startsAt) < thaiMidnight(now, first + days) && Date.parse(e.endsAt) > thaiMidnight(now, first);
}

/**
 * Whether a quest belongs under "Today" or "Weekend".
 *
 * One with dates is asked for its dates: it is approved days ahead, and a list
 * that called next Saturday's clean-up today's would send somebody to an empty
 * beach. Every other quest is where the seed put it.
 */
export const questIsOn = (q: Pick<Quest, 'kind' | 'event'>, when: Quest['kind'], now: Date): boolean =>
  (q.event ? questEventOn(q.event, when, now) : q.kind === when);

/** The dated ones of a list, soonest first. */
export const soonestFirst = <Q extends Pick<Quest, 'event'>>(quests: readonly Q[]): Q[] =>
  quests
    .flatMap((quest) => (quest.event ? [{ quest, starts: Date.parse(quest.event.startsAt) }] : []))
    .sort((a, b) => a.starts - b.starts)
    .map(({ quest }) => quest);
