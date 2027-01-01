/**
 * The monthly table as a file, to hand to the island or a partner.
 *
 * FOR EXCEL, WHICH IS WHAT AN OFFICE OPENS IT WITH. The mark at the front is
 * what makes Excel read Thai as Thai and not as noise. The table comes first
 * and the notes after it, so the first row is the header and the file can be
 * sorted or added up as it is.
 */
import type { IslandResults, IslandShopMonth, ResultCounts } from './island-results-service.ts';
import { howCounted, momentName, WORDS, type ResultLang } from './island-results-words.ts';

const BOM = '\ufeff';

/**
 * One cell. Excel runs a cell that begins with `=`, `+`, `-` or `@`, and a
 * shop chooses its own name, so such a cell is made text.
 */
export const cell = (value: string | number | null): string => {
  if (value === null) return '';
  if (typeof value === 'number') return String(value);
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export const toCsv = (lines: readonly (readonly (string | number | null)[])[]): string =>
  `${BOM}${lines.map((line) => line.map(cell).join(',')).join('\r\n')}\r\n`;

const COLUMNS: readonly { th: string; en: string; of: (c: ResultCounts) => number | null }[] = [
  { th: 'งานที่ส่ง', en: 'Jobs sent', of: (c) => c.sent },
  { th: 'ผ่าน', en: 'Passed', of: (c) => c.passed },
  { th: 'ไม่ผ่าน', en: 'Refused', of: (c) => c.refused },
  { th: 'รอตรวจ', en: 'Waiting', of: (c) => c.waiting },
  { th: 'คนที่งานผ่าน', en: 'People with a job passed', of: (c) => c.people },
  { th: 'แก้วของตัวเอง (แก้ว)', en: 'Own cups', of: (c) => c.deeds.cup },
  { th: 'เดินแทนนั่งรถ (เที่ยว)', en: 'Walks instead of a ride', of: (c) => c.deeds.walk },
  { th: 'เก็บขยะ (ครั้ง)', en: 'Clean-ups', of: (c) => c.deeds.cleanup },
  { th: 'น้ำหนักที่แจ้ง (กก.)', en: 'Weight reported (kg)', of: (c) => c.weightKg },
  { th: 'ภารกิจอื่น', en: 'Other jobs', of: (c) => c.deeds.other },
  { th: 'คูปองที่แจก', en: 'Coupons given', of: (c) => c.couponsGiven },
  { th: 'คูปองที่ใช้', en: 'Coupons used', of: (c) => c.couponsUsed },
];

/** Shop by shop, for a signed-in moderator only. */
export const shopMonthsCsv = (months: readonly IslandShopMonth[], lang: ResultLang): string => toCsv([
  lang === 'th' ? ['เดือน', 'ร้าน', 'คูปองที่แจก', 'คูปองที่ใช้'] : ['Month', 'Shop', 'Coupons given', 'Coupons used'],
  ...months.map((m) => [m.month, m.shopName, m.given, m.used]),
]);

export function resultsCsv(results: IslandResults, lang: ResultLang, practice: boolean): string {
  const line = (name: string, counts: ResultCounts) => [name, ...COLUMNS.map((column) => column.of(counts))];
  return toCsv([
    [WORDS.month[lang], ...COLUMNS.map((column) => column[lang])],
    ...results.months.map((m) => line(m.month, m)),
    line(WORDS.total[lang], results.total),
    [],
    [WORDS.title[lang]],
    [`${WORDS.asOf[lang]} ${momentName(results.asOf, lang)}`],
    ...(practice ? [[WORDS.practice[lang]]] : []),
    [lang === 'th' ? 'ช่องน้ำหนักที่ว่าง คือยังไม่มีใครชั่ง' : 'An empty weight means nobody weighed any.'],
    [lang === 'th' ? 'คนหนึ่งคนนับครั้งเดียวในแต่ละแถว ยอดรวมจึงไม่เท่ากับทุกเดือนบวกกัน' : 'A person is counted once in each row, so the months do not add up to the total.'],
    ...howCounted(lang, results.unchecked).map((note) => [note]),
  ]);
}
