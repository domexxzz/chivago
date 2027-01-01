/**
 * The made-up jobs, decisions and coupons of the sample (sample.ts).
 *
 * They live here and nowhere else: no row is written for them, so the queue,
 * a ledger, a coupon or the island's results cannot pick one up by mistake.
 * Every shop and every person in it is called a sample, in case somebody
 * photographs one line of it. The pictures are the team's own of the island,
 * and the drawn cups of the practice.
 */

import { SEED_QUESTS, type RejectionReasonKey } from '@chivago/core';
import type { QuestCouponLine, QuestCouponReport, ShopMonth } from '../quest-coupon-service.ts';
import type { DecidedItem, ReviewItem } from '../review-service.ts';
import type { Locale } from './i18n.ts';
import { madeUpItem, MINUTE, type MadeUpJob } from './made-up-job.ts';
import { line } from './review-practice-words.ts';

const HOUR = 60;
const DAY = 24 * HOUR;

/** Oldest first, as the real queue is. The first has waited past a day. */
const JOBS: readonly MadeUpJob[] = [
  {
    id: 'sample-01', questCode: 'SG-13', arrived: DAY + 88, sent: DAY + 80, priorApprovals: 1, partyPresent: ['Sample A', 'Sample B'],
    photos: [{ url: '/media/places/sc-palace.jpg', taken: DAY + 83, distanceM: 42 }],
    extraCheck: { key: 'walk', status: 'pass', detailKey: 'walkPass', params: { metres: 1625 } },
  },
  {
    id: 'sample-02', questCode: 'SG-12', arrived: 204, sent: 190,
    photos: [{ url: '/media/practice/job-2.webp', taken: 193, distanceM: 14 }],
  },
  {
    id: 'sample-03', questCode: 'SG-04', arrived: 121, sent: 95, priorApprovals: 2,
    photos: [
      { url: '/media/places/sc-shops.jpg', taken: 110, distanceM: 31 },
      { url: '/media/practice/job-5.webp', taken: 98, distanceM: 36 },
    ],
  },
  {
    id: 'sample-04', questCode: 'SG-01', arrived: 84, sent: 62, priorRejections: 1,
    photos: [{ url: '/media/places/sc-marinestation.jpg', taken: 66, distanceM: 870 }],
  },
  {
    id: 'sample-05', questCode: 'SG-12', arrived: 41, sent: 28,
    photos: [{ url: '/media/practice/job-4.webp', taken: null, distanceM: null }],
  },
  {
    id: 'sample-06', questCode: 'SG-05', arrived: 22, sent: 9, priorApprovals: 3,
    photos: [{ url: '/media/places/sc-thamphang.jpg', taken: 12, distanceM: 25 }],
  },
];

export const SAMPLE_COUNT = JOBS.length;
export const sampleJobs = (now: Date): ReviewItem[] => JOBS.map((job) => madeUpItem(job, now));

const REVIEWERS = [
  line('ผู้ตรวจตัวอย่าง 1', 'Sample reviewer 1', '示例审核人 1'),
  line('ผู้ตรวจตัวอย่าง 2', 'Sample reviewer 2', '示例审核人 2'),
] as const;

interface Decided { code: string; ago: number; by: 0 | 1; reason?: RejectionReasonKey }
const DECIDED: readonly Decided[] = [
  { code: 'SG-12', ago: 3 * HOUR + 10, by: 0 },
  { code: 'SG-13', ago: 5 * HOUR + 25, by: 1 },
  { code: 'SG-12', ago: 6 * HOUR + 5, by: 0, reason: 'no_work_shown' },
  { code: 'SG-04', ago: DAY + 2 * HOUR, by: 1 },
  { code: 'SG-13', ago: DAY + 4 * HOUR, by: 0, reason: 'not_at_site' },
  { code: 'SG-12', ago: DAY + 7 * HOUR, by: 1 },
  { code: 'SG-05', ago: 2 * DAY + 3 * HOUR, by: 0 },
  { code: 'SG-01', ago: 3 * DAY + HOUR, by: 1, reason: 'wrong_day' },
];

const questFor = (code: string) => {
  const quest = SEED_QUESTS.find((q) => q.code === code);
  if (!quest) throw new Error(`no quest ${code} to show a sample of`);
  return quest;
};

export const sampleDecisions = (now: Date, locale: Locale): DecidedItem[] => DECIDED.map((d, i) => {
  const quest = questFor(d.code);
  return {
    proofId: `sample-d${i + 1}`, questName: quest.name.en, questNameTh: quest.name.th, userId: `sample-${11 + i}`,
    approved: !d.reason, reasonKey: d.reason ?? null, reviewNote: null, reviewedBy: REVIEWERS[d.by][locale],
    reviewedAt: new Date(now.getTime() - d.ago * MINUTE).toISOString(),
    rewardPoints: quest.rewardPoints, rewardCurrency: quest.rewardCurrency, rewardExp: quest.rewardExp ?? quest.rewardPoints,
  };
});

/** `used` is by month, this one first, so a shop's total is never typed twice. */
const SHOPS = [
  { code: 'SG-12', value: 20, limit: 50, issued: 18, used: [4, 7], name: line('ร้านกาแฟตัวอย่าง', 'Sample café', '示例咖啡馆'), reward: line('ลดเครื่องดื่ม 20 บาท', '20 baht off a drink', '饮品减 20 泰铢') },
  { code: 'SG-13', value: 30, limit: 30, issued: 12, used: [3, 4], name: line('ร้านอาหารตัวอย่าง', 'Sample restaurant', '示例餐厅'), reward: line('ของหวาน 1 ถ้วย', 'One dessert', '甜品一份') },
  { code: 'SG-04', value: 15, limit: 10, issued: 10, used: [0, 6], name: line('ร้านของฝากตัวอย่าง', 'Sample gift shop', '示例礼品店'), reward: line('โปสต์การ์ด 1 ใบ', 'One postcard', '明信片一张') },
] as const;

/** Bangkok is UTC+7 the whole year, and the real table's months are the island's. */
function monthsBack(now: Date, back: number): string {
  const there = new Date(now.getTime() + 7 * HOUR * MINUTE);
  return new Date(Date.UTC(there.getUTCFullYear(), there.getUTCMonth() - back, 1)).toISOString().slice(0, 7);
}

export function sampleCoupons(now: Date, locale: Locale): QuestCouponReport {
  const settings = SHOPS.map((shop): QuestCouponLine => ({
    questId: questFor(shop.code).id, questName: questFor(shop.code).name, shopName: shop.name[locale], rewardName: shop.reward[locale],
    valueTHB: shop.value, limit: shop.limit, issued: shop.issued, given: shop.issued, used: shop.used[0] + shop.used[1],
    current: true, giving: shop.issued < shop.limit, fundedByOrg: null, setBy: null, setAt: null,
  }));
  const months = [0, 1].flatMap((back) => SHOPS
    .map((shop): ShopMonth => ({ month: monthsBack(now, back), shopName: shop.name[locale], used: shop.used[back]!, valueTHB: shop.used[back]! * shop.value }))
    .filter((month) => month.used > 0));
  return { settings, months };
}
