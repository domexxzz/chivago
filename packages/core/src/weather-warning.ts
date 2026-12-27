/**
 * An official warning in a few words.
 *
 * TMD's titles run to three lines on a phone: what, where, until when, which
 * issue of how many. They are built from a small set of phrases, so they can be
 * taken apart exactly - and said in English and Chinese, which the feed never is.
 *
 * ALL OR NOTHING. If one word of the title is not in the lists below, nothing is
 * shortened and the caller shows the official words. Half a warning reads as the
 * whole of it, and somebody may be about to board a boat.
 */

import type { Bilingual } from './types.ts';

export interface WarningPart {
  /** The danger and where it is, to lead with. The Thai is TMD's own words. */
  whole: Bilingual;
  /** The same in fewer letters, to stand beside another: "Cold weather (upper Thailand)". */
  brief: Bilingual;
}

export interface ShortWarning {
  /** What it warns of, the most pressing first. Null when the title has a word not known here. */
  parts: WarningPart[] | null;
  /** The title without its issue number and dates, in TMD's own Thai. */
  official: string;
  /** Noon in Thailand on the last day the title names, or null. */
  until: string | null;
}

/** Highest first. A sea warning moves to the end where there is no sea. */
const HAZARDS: readonly { say: RegExp; en: string; zh: string; sea?: true }[] = [
  { say: /^พายุไต้ฝุ่น(?:\s*[“"][^”"]+[”"])?/, en: 'Typhoon', zh: '有台风' },
  { say: /^พายุโซนร้อนกำลังแรง(?:\s*[“"][^”"]+[”"])?/, en: 'Severe tropical storm', zh: '有强热带风暴' },
  { say: /^พายุโซนร้อน(?:\s*[“"][^”"]+[”"])?/, en: 'Tropical storm', zh: '有热带风暴' },
  { say: /^พายุดีเปรสชัน(?:\s*[“"][^”"]+[”"])?/, en: 'Tropical depression', zh: '有热带低压' },
  { say: /^คลื่นลมแรง/, en: 'Rough seas', zh: '风大浪高', sea: true },
  { say: /^พายุฤดูร้อน/, en: 'Summer storms', zh: '有夏季雷暴' },
  { say: /^ฝนตกหนักถึงหนักมาก/, en: 'Heavy to very heavy rain', zh: '有大雨到暴雨' },
  { say: /^ฝนตกหนักมาก/, en: 'Very heavy rain', zh: '有暴雨' },
  { say: /^ฝนตกหนัก/, en: 'Heavy rain', zh: '有大雨' },
  { say: /^อากาศร้อนจัด/, en: 'Very hot weather', zh: '天气炎热' },
  { say: /^อากาศแปรปรวน/, en: 'Unsettled weather', zh: '天气多变' },
  { say: /^อากาศหนาวเย็น/, en: 'Cold weather', zh: '天气寒冷' },
];

/** A name that begins with another one here must stand before it. */
const PLACES: readonly (Bilingual & { brief?: string })[] = [
  { th: 'อ่าวไทยตอนบน', en: 'the upper Gulf of Thailand', zh: '泰国湾北部' },
  { th: 'อ่าวไทยตอนล่าง', en: 'the lower Gulf of Thailand', zh: '泰国湾南部' },
  { th: 'อ่าวไทย', en: 'the Gulf of Thailand', zh: '泰国湾' },
  { th: 'ทะเลอันดามันตอนบน', en: 'the upper Andaman Sea', zh: '安达曼海北部' },
  { th: 'ทะเลอันดามันตอนล่าง', en: 'the lower Andaman Sea', zh: '安达曼海南部' },
  { th: 'ทะเลอันดามัน', en: 'the Andaman Sea', zh: '安达曼海' },
  { th: 'ประเทศไทยตอนบน', brief: 'ไทยตอนบน', en: 'upper Thailand', zh: '泰国北半部' },
  { th: 'ประเทศไทย', en: 'Thailand', zh: '泰国' },
  { th: 'ภาคใต้ตอนบน', en: 'the upper South', zh: '泰国南部北段' },
  { th: 'ภาคใต้ตอนล่าง', en: 'the lower South', zh: '泰国南部南段' },
  { th: 'ภาคใต้ฝั่งตะวันออก', en: 'the South’s east coast', zh: '泰国南部东海岸' },
  { th: 'ภาคใต้ฝั่งตะวันตก', en: 'the South’s west coast', zh: '泰国南部西海岸' },
  { th: 'ภาคใต้', en: 'the South', zh: '泰国南部' },
  { th: 'ภาคตะวันออกเฉียงเหนือ', en: 'the Northeast', zh: '泰国东北部' },
  { th: 'ภาคตะวันออก', en: 'the East', zh: '泰国东部' },
  { th: 'ภาคเหนือ', en: 'the North', zh: '泰国北部' },
  { th: 'ภาคกลาง', en: 'the Central region', zh: '泰国中部' },
];
const ONE_PLACE = PLACES.map((p) => p.th).join('|');
const WHERE = new RegExp(`^\\s*บริเวณ\\s*((?:${ONE_PLACE})(?:\\s*(?:และ|กับ)?\\s*(?:${ONE_PLACE}))*)`);
const EACH_PLACE = new RegExp(ONE_PLACE, 'g');
const AND = /^(?:\s|,|และ|กับ)+/;

const MONTHS = [
  'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
  'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม',
];
/** "until the 29th", "27-29": a day with something before it that makes it the last one. */
const LAST_DAY = new RegExp(`(?:ถึง|[-–])\\s*(?:วันที่\\s*)?(\\d{1,2})\\s*(${MONTHS.join('|')})\\s*(\\d{4})`, 'g');
/**
 * The two brackets that say nothing about the danger: the days it covers, and
 * the issue's running number. Any other bracket may hold a danger or an
 * exception, so it stays in the title and the title is not shortened.
 */
const DAYS = new RegExp(`\\(มีผลกระทบ(?:ตั้งแต่|จนถึง|ในช่วง|ช่วง|ระหว่าง|ถึง|วันที่|${MONTHS.join('|')}|[\\s\\d–-])*\\)`, 'g');
const ISSUE = /ฉบับที่\s*\d+(?:\s*\(\d+\/\d{4}\))?\s*$/;
const BUDDHIST_YEARS_AHEAD = 543;
const NOON_IN_THAILAND_UTC = 5;

function lastDay(title: string): string | null {
  const days = [...title.matchAll(LAST_DAY)].flatMap(([, d, m, y]) => {
    const [day, month] = [Number(d), MONTHS.indexOf(m!)];
    const date = new Date(Date.UTC(Number(y) - BUDDHIST_YEARS_AHEAD, month, day, NOON_IN_THAILAND_UTC));
    return date.getUTCMonth() === month && date.getUTCDate() === day ? [date.getTime()] : [];
  });
  return days.length > 0 ? new Date(Math.max(...days)).toISOString() : null;
}

const beside = (danger: string, place: string) => `${danger} (${place})`;

function partOf(hazard: typeof HAZARDS[number], said: string, where: string | null): WarningPart {
  const alone = { en: hazard.en, th: said, zh: hazard.zh };
  if (where === null) return { whole: alone, brief: alone };
  const places = [...where.matchAll(EACH_PLACE)].map(([name]) => PLACES.find((p) => p.th === name)!);
  const en = places.map((p) => p.en).join(' and ');
  const th = places.map((p) => p.brief ?? p.th).join('และ');
  const zh = places.map((p) => p.zh).join('和');
  return {
    whole: { en: [hazard.en, 'in', en].join(' '), th: [said, where].join('บริเวณ'), zh: zh + hazard.zh },
    brief: { en: beside(hazard.en, en), th: beside(said, th), zh: [hazard.zh, '（', zh, '）'].join('') },
  };
}

/** The title taken apart, or null the moment a word is not known. */
function takeApart(official: string): { rank: number; sea: boolean; part: WarningPart }[] | null {
  const parts: { rank: number; sea: boolean; part: WarningPart }[] = [];
  let rest = official;
  while (rest !== '') {
    const rank = HAZARDS.findIndex((h) => h.say.test(rest));
    const hazard = HAZARDS[rank];
    if (!hazard) return null;
    const said = hazard.say.exec(rest)![0];
    rest = rest.slice(said.length);
    const where = WHERE.exec(rest);
    if (where) rest = rest.slice(where[0].length);
    parts.push({ rank, sea: hazard.sea === true, part: partOf(hazard, said, where?.[1] ?? null) });
    rest = rest.replace(AND, '');
  }
  return parts.length > 0 ? parts : null;
}

export function shortWarning(title: string, { sea }: { sea: boolean }): ShortWarning {
  const official = title.replace(DAYS, ' ').replace(ISSUE, ' ').replace(/\s+/g, ' ').trim();
  const last = (p: { sea: boolean }) => (p.sea && !sea ? 1 : 0);
  return {
    parts: takeApart(official)?.sort((a, b) => last(a) - last(b) || a.rank - b.rank).map((p) => p.part) ?? null,
    official: official || title.trim(),
    until: lastDay(title),
  };
}
