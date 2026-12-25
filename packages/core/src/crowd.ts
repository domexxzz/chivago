/**
 * The live crowd, in words.
 *
 * "3 travellers checked in here in the last hour" is a fact the island
 * produced; "moderately busy" would be an opinion drawn from it. The line
 * says the number and where it came from, and at zero says zero - an
 * unvisited beach is not a "quiet" one, it is one nobody counted at.
 *
 * `metrics.crowdDensity` is NOT this. It is a figure the team typed into the
 * seed, no one ever counted it, and until 26 December 2026 the bot told people
 * "2.5 people per 100 m² right now" from it. It stays inside the Healthy Score
 * sum, where the sheet says nobody counted it, and it goes nowhere else.
 */

import type { Bilingual, LiveCrowd, Localised } from './types.ts';

export const CROWD_WINDOW_MINUTES = 60;

export function crowdLine(crowd: LiveCrowd): Bilingual {
  const n = crowd.checkinsLastHour;
  if (n === 0) {
    return {
      en: 'No ChivarGo traveller has checked in here in the last hour.',
      th: 'ยังไม่มีนักเดินทาง ChivarGo เช็กอินที่นี่ในชั่วโมงที่ผ่านมา',
      zh: '过去一小时内没有 ChivarGo 旅行者在这里签到。',
    };
  }
  return {
    en: `${n} ChivarGo traveller${n === 1 ? '' : 's'} checked in here in the last hour.`,
    th: `นักเดินทาง ChivarGo เช็กอินที่นี่ ${n} คนในชั่วโมงที่ผ่านมา`,
    zh: `过去一小时内有 ${n} 位 ChivarGo 旅行者在这里签到。`,
  };
}

/** The same count, of people and not of taps, for a card or a list row. Absent is unknown, never zero. */
export function checkinsLine(crowd: LiveCrowd | undefined): Localised {
  if (!crowd) return { en: 'How many checked in is not known', th: 'ยังไม่รู้ว่ามีคนเช็กอินกี่คน', zh: '签到人数未知' };
  const n = crowd.checkinsLastHour;
  if (n === 0) {
    return {
      en: 'No one checked in on ChivarGo in the last hour',
      th: 'ไม่มีใครเช็กอินใน ChivarGo ในชั่วโมงที่ผ่านมา',
      zh: '最近一小时没有人在 ChivarGo 签到',
    };
  }
  return {
    en: `${n} ${n === 1 ? 'person' : 'people'} checked in on ChivarGo in the last hour`,
    th: `มีคนเช็กอินใน ChivarGo ${n} คนในชั่วโมงที่ผ่านมา`,
    zh: `最近一小时有 ${n} 人在 ChivarGo 签到`,
  };
}

/** Said wherever check-ins answer "how busy is it", because they do not quite. */
export const NOT_A_HEAD_COUNT: Localised = {
  en: 'People who do not check in are not counted.',
  th: 'แอปไม่รู้จำนวนคนที่ไม่ได้เช็กอิน',
  zh: '未签到的人不计算在内。',
};

/** Fewest check-ins this hour first. A place with no count goes last: unknown is not empty. */
export function byFewestCheckins(a: LiveCrowd | undefined, b: LiveCrowd | undefined): number {
  if (!a || !b) return Number(!a) - Number(!b);
  return a.checkinsLastHour - b.checkinsLastHour;
}

/** Where the number came from, said under it. */
export const CROWD_SOURCE: Bilingual = {
  en: 'Counted from geofenced check-ins, not estimated.',
  th: 'นับจากการเช็กอินในรัศมีจริง ไม่ใช่ประมาณการ',
  zh: '依据地理围栏内的签到统计，不是估算。',
};

/**
 * The same line when the fence has been opened for this deployment.
 *
 * The count is still real - these are rows somebody's phone wrote - but the
 * word GEOFENCED is what makes the sentence worth printing, and it stops
 * being true the moment the server stops checking. Saying it anyway would be
 * the one kind of lie this product cannot tell.
 */
export const CROWD_SOURCE_UNFENCED: Bilingual = {
  en: 'Counted from check-ins. This server is NOT checking where anyone is.',
  th: 'นับจากการเช็กอิน แต่เซิร์ฟเวอร์นี้ไม่ได้ตรวจว่าใครอยู่ที่ไหน',
  zh: '依据签到统计。本服务器不会核查任何人身在何处。',
};

/** Which of the two to print, given how the server is configured. */
export const crowdSource = (fenceOff: boolean): Bilingual =>
  (fenceOff ? CROWD_SOURCE_UNFENCED : CROWD_SOURCE);
