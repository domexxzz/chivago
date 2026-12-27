/**
 * What a chat answer is based on, in the reader's language.
 *
 * The server sends codes ("source-documented", "recent"), and the screen used
 * to print them as they came: English words under a Thai or Chinese answer,
 * saying nothing a traveller could use in any language.
 */
import type { Bilingual, ConciergeEvidence, PlaceRecommendation } from '@chivago/core';

const RECORDS: Bilingual = { en: 'ChivarGo\'s own records', th: 'ข้อมูลใน ChivarGo', zh: 'ChivarGo 的数据' };

/** `source-documented` means the photo and the air reading each name where they came from. No more than that. */
const STATUS: Record<PlaceRecommendation['verificationStatus'], Bilingual> = {
  'source-documented': { en: 'photo and air reading name their source', th: 'รูปและค่าอากาศบอกที่มา', zh: '照片和空气数据注明来源' },
  'partially-verified': { en: 'some details not confirmed yet', th: 'บางส่วนยังไม่ได้ยืนยัน', zh: '部分信息尚未核实' },
};

const AGE: Record<ConciergeEvidence['validity'], Bilingual> = {
  live: { en: 'current', th: 'ค่าปัจจุบัน', zh: '当前数据' },
  recent: { en: 'recent', th: 'ค่าล่าสุด', zh: '最近数据' },
  stale: { en: 'an older reading', th: 'ค่าเก่า ยังอ่านค่าใหม่ไม่ได้', zh: '较早的数据' },
  estimated: { en: 'an estimate', th: 'ค่าประมาณ', zh: '估计值' },
  unavailable: { en: 'not available now', th: 'ตอนนี้ยังอ่านไม่ได้', zh: '暂时无法读取' },
};

const beside = (a: Bilingual, b: Bilingual): Bilingual =>
  ({ en: `${a.en} · ${b.en}`, th: `${a.th} · ${b.th}`, zh: `${a.zh} · ${b.zh}` });

/** Under one recommended place. */
export const recordLine = (status: PlaceRecommendation['verificationStatus']): Bilingual => beside(RECORDS, STATUS[status]);

/** How old a weather reading is. */
export const readingAge = (validity: ConciergeEvidence['validity']): Bilingual => AGE[validity];

/** Under the whole answer: one line for each thing it used. */
export function evidenceLine({ kind, validity }: ConciergeEvidence): Bilingual {
  // Who measured it is on the weather card itself (`weather-source.ts`).
  if (kind === 'weather') {
    return { en: `Weather: ${AGE[validity].en}`, th: `อากาศ: ${AGE[validity].th}`, zh: `天气：${AGE[validity].zh}` };
  }
  if (kind === 'crowd') return {
    en: 'Check-ins: ChivarGo, last hour, not a head count',
    th: 'เช็กอิน: นับใน ChivarGo ชั่วโมงที่ผ่านมา ไม่ใช่จำนวนคนทั้งหมด',
    zh: '签到：ChivarGo 最近一小时，并非总人数',
  };
  if (kind === 'routing') return validity === 'unavailable'
    ? { en: 'Route: choose where to go first', th: 'เส้นทาง: ยังไม่ได้เลือกปลายทาง', zh: '路线：尚未选择目的地' }
    : { en: 'Route: worked out when you open the map', th: 'เส้นทาง: คำนวณเมื่อเปิดแผนที่', zh: '路线：打开地图时计算' };
  return { en: `Places: ${RECORDS.en}`, th: `สถานที่: ${RECORDS.th}`, zh: `地点：${RECORDS.zh}` };
}
