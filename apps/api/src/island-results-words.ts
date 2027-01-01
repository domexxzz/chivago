/**
 * Every word on the island's results page and in its file, in both languages.
 *
 * Two languages, as on the guide beside it: this is read by offices, shops and
 * sponsors here, and a Chinese version nobody has read would be a guess about
 * figures people act on.
 */
import type { QuestDeed } from '@chivago/core';

export const RESULT_LANGS = ['th', 'en'] as const;
export type ResultLang = (typeof RESULT_LANGS)[number];
export const isResultLang = (value: string): value is ResultLang =>
  (RESULT_LANGS as readonly string[]).includes(value);

type Words = Record<ResultLang, string>;
type Counted = Record<ResultLang, (n: number) => string>;

const plural = (one: string, many: string) => (n: number): string => (n === 1 ? one : many);
const always = (word: string) => (): string => word;

export const WORDS = {
  title: { th: 'ผลของเกาะสีชัง', en: 'What was done on Koh Sichang' },
  lede: {
    th: 'สิ่งที่คนทำภารกิจใน ChivarGo ทำไว้บนเกาะ งานหนึ่งนับเป็นผลเมื่อมีคนเปิดดูรูปแล้วให้ผ่าน',
    en: 'What people doing ChivarGo quests have done on the island. A job counts as a result once a person has looked at the photos and passed it.',
  },
  noneYet: { th: 'ยังไม่มีงานที่ผ่านการตรวจ', en: 'No job has been passed yet' },
  noneYetMore: {
    th: 'เมื่องานแรกผ่าน ตัวเลขจะขึ้นที่หน้านี้เอง',
    en: 'When the first one is, it will show here by itself.',
  },
  none: { th: 'ยังไม่มี', en: 'None yet' },
  willCount: { th: 'หน้านี้จะนับ', en: 'What this page will count' },
  asOf: { th: 'ข้อมูล ณ', en: 'As of' },
  practice: {
    th: 'สนามซ้อม: เครื่องนี้ไม่ได้เช็กตำแหน่งคนทำภารกิจ ตัวเลขในหน้านี้จึงไม่ใช่ผลจริงของเกาะ',
    en: 'Practice: this server does not check where people stand, so these are not the island’s real results.',
  },
  byMonth: { th: 'รายเดือน', en: 'Month by month' },
  month: { th: 'เดือน', en: 'Month' },
  jobs: { th: 'งาน', en: 'Jobs' },
  coupons: { th: 'คูปอง', en: 'Coupons' },
  sent: { th: 'ส่ง', en: 'Sent' },
  passed: { th: 'ผ่าน', en: 'Passed' },
  refused: { th: 'ไม่ผ่าน', en: 'Refused' },
  waiting: { th: 'รอตรวจ', en: 'Waiting' },
  given: { th: 'แจก', en: 'Given' },
  used: { th: 'ใช้', en: 'Used' },
  total: { th: 'รวม', en: 'Total' },
  download: { th: 'ดาวน์โหลดตารางรายเดือน', en: 'Download the monthly table' },
  downloadNote: { th: 'เปิดใน Excel ได้ ไม่มีชื่อหรือข้อมูลของใคร', en: 'Opens in Excel. It names nobody.' },
  notCollected: { th: 'เรื่องที่ยังไม่มีข้อมูล', en: 'Not known yet' },
  howCounted: { th: 'นับอย่างไร', en: 'How this is counted' },
  doOne: { th: 'ไปทำภารกิจบนเกาะ', en: 'Do a quest on the island' },
  otherLang: { th: 'English', en: 'ไทย' },
} satisfies Record<string, Words>;

export const PEOPLE: Counted = { th: always('คน'), en: plural('person', 'people') };
export const JOBS_PASSED: Counted = { th: always('งานที่ตรวจผ่าน'), en: plural('job passed', 'jobs passed') };

export interface DeedWords { unit: Counted; what: Words }

export const DEEDS: Readonly<Record<QuestDeed | 'coupon', DeedWords>> = {
  cup: {
    unit: { th: always('แก้ว'), en: plural('cup', 'cups') },
    what: { th: 'เครื่องดื่มที่ใส่แก้วหรือขวดของตัวเอง แทนแก้วใช้ครั้งเดียว', en: 'Drinks served in people’s own cup or bottle, instead of a single-use one' },
  },
  walk: {
    unit: { th: always('เที่ยว'), en: plural('walk', 'walks') },
    what: { th: 'เดินจากท่าเรือถึงพระจุฑาธุชราชฐาน แทนการนั่งรถ', en: 'From the pier to Phra Chudadhuj Palace on foot, instead of a ride' },
  },
  cleanup: {
    unit: { th: always('ครั้ง'), en: plural('clean-up', 'clean-ups') },
    what: { th: 'ลงไปเก็บขยะบนเกาะ', en: 'Rubbish picked up on the island' },
  },
  other: {
    unit: { th: always('งาน'), en: plural('job', 'jobs') },
    what: { th: 'ภารกิจอื่น เช่น ชิมอาหารของเกาะ หรือตามหาของดีประจำเกาะ', en: 'Other quests, such as tasting local food or finding what the island makes' },
  },
  coupon: {
    unit: { th: always('ใบ'), en: plural('coupon', 'coupons') },
    what: { th: 'คูปองจากภารกิจบนเกาะ ที่ร้านกดรับแล้ว', en: 'Earned by a quest on the island, and marked used by the shop' },
  },
};

/** What the clean-ups weighed, said with how many were weighed at all. */
export const weighedLine = (lang: ResultLang, kg: number | null, weighed: number, cleanups: number): string | null => {
  if (cleanups === 0) return null;
  if (kg === null) return lang === 'th' ? 'ยังไม่มีใครชั่งน้ำหนัก' : 'Nobody has weighed any of it yet.';
  return lang === 'th'
    ? `น้ำหนักที่คนส่งงานแจ้งไว้ ${kg} กก. จาก ${weighed} ครั้งที่ชั่ง`
    : `${kg} kg reported, from the ${weighed} that ${weighed === 1 ? 'was' : 'were'} weighed`;
};

export const givenLine = (lang: ResultLang, given: number): string | null => {
  if (given === 0) return null;
  return lang === 'th' ? `แจกไปแล้ว ${given} ใบ` : `${given} given so far`;
};

export const NOT_COLLECTED: readonly Words[] = [
  { th: 'ขยะทั้งหมดบนชายหาดของเกาะหนักเท่าไหร่', en: 'How much all the rubbish on the island’s beaches weighs' },
  { th: 'ร้านบนเกาะเหลือเศษอาหารวันละเท่าไหร่', en: 'How much food the island’s shops throw away in a day' },
  { th: 'ถ้าไม่มีคูปอง ลูกค้าจะมาร้านนั้นไหม', en: 'Whether a customer would have come without the coupon' },
];

export const howCounted = (lang: ResultLang, unchecked: number): string[] => {
  const th = lang === 'th';
  return [
    th ? 'งานหนึ่งนับเป็นผลเมื่อมือถืออยู่ในระยะของภารกิจตอนเช็กอิน และมีคนเปิดดูรูปแล้วให้ผ่าน ไม่ใช่ระบบตัดสินเอง'
      : 'A job counts as a result when the phone was within the quest’s area at check-in and a person looked at the photos and passed it. The system never decides.',
    th ? 'เดือนนับจากวันที่ส่งงาน ตามเวลาไทย ถ้าไม่ผ่านแล้วส่งใหม่ นับเป็นอีกงาน'
      : 'A job belongs to the month it was sent in, Thai time. One sent again after a refusal is another job.',
    th ? 'คูปองนับเฉพาะใบที่ได้จากงานที่นับในหน้านี้ ตามเดือนที่แจกและเดือนที่ร้านกดรับ ไม่นับใบของเจ้าของร้านเอง'
      : 'A coupon counts when its job counts here: in the month it was given, and in the month the shop marked it used. The shop owner’s own are left out.',
    th ? 'อาจมีงานที่ทีมงานทดลองทำเองรวมอยู่ด้วย ระบบยังแยกไม่ได้'
      : 'Some of these may be the team trying it out. The system cannot tell those apart yet.',
    th ? 'ถ้าใครลบบัญชี งานที่คนนั้นส่งและคูปองของคนนั้นจะหายจากยอด'
      : 'If somebody deletes their account, the jobs they sent and their coupons leave the count.',
    ...(unchecked === 0 ? [] : [
      th ? `มีอีก ${unchecked} งานที่ไม่มีบันทึกว่าเช็กตำแหน่งแล้ว ไม่นับรวมในหน้านี้`
        : `Another ${unchecked} with no record of a location check ${unchecked === 1 ? 'is' : 'are'} not in any figure here.`,
    ]),
  ];
};

/** `ม.ค. 2570` and `Jan 2027`. */
export const monthName = (month: string, lang: ResultLang): string =>
  new Intl.DateTimeFormat(lang === 'th' ? 'th-TH' : 'en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${month}-01T00:00:00.000Z`));

export const momentName = (iso: string, lang: ResultLang): string =>
  new Intl.DateTimeFormat(lang === 'th' ? 'th-TH' : 'en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Bangkok',
  }).format(new Date(iso)) + (lang === 'th' ? ' น.' : '');
