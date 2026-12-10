/**
 * What a government body got for the money it put into beach rewards. CHV-35.
 *
 * The ticket's reason for existing is that *หน่วยงานรัฐคิดความคุ้มทุนจากภาษี
 * ท่องเที่ยวได้* - a municipality funding this out of tourism tax has to be
 * able to show its own finance people what the money did. So this is a
 * report: rewards paid out, rubbish recorded, budget left.
 *
 * THE REWARD IS NOT FOR REPORTING, and that is a constraint, not a detail.
 * `DebrisReportScreen` tells every reporter "reporting earns no points - if
 * pressing the button paid, people would press it for the pay, and the
 * municipality could not decide anything from it", and three tests hold the
 * app to it. A body's reward money therefore reaches people for CLEARING a
 * beach (a verified quest submission), never for saying one is dirty. A
 * version of this feature that paid reporters would buy the municipality a
 * stream of reports it could no longer trust, which is the opposite of what
 * the money is for.
 *
 * THE KILOGRAMS WERE NOT CAUSED BY THE REWARDS. This is the one thing the
 * page could lie about, and the lie would be an easy one: put spend and
 * weight side by side, divide, and the ratio reads as the programme's
 * efficiency. It is not. The island's own crews clear piles with no reward
 * involved, and most of what `debris_collections` weighs is theirs. The
 * figure here is a BUDGET RATIO - baht of reward per kilogram the island
 * recorded in the same period - and `NOT_CLAIMED` says so on the report, with
 * the same weight as the numbers, the way `esg.ts` does it.
 *
 * A GAP IN THE DATA IS NOT A ZERO. An offer nobody has priced has
 * `value_thb` null, and the migration that added that column refused to
 * default it to 0 for exactly this reason: a zero would be summed as "worth
 * nothing" and turn a missing price into a claim about the world. So unpriced
 * rewards are counted on their own line, the spend total is reported as a
 * FLOOR rather than a total whenever there are any, and the ratio inherits
 * that caveat instead of quietly swallowing it.
 */

import type { Bilingual } from './types.ts';
import type { FundingBasis, Sponsor } from './sponsorship.ts';

/**
 * The body that put up the money.
 *
 * An ALIAS of `Sponsor`, not a twin of it: the two are structurally the same,
 * and anything read out of `organisations` must flow into either report with
 * no mapping layer in between to drift. The name differs because the
 * relationship does - a municipality clearing its own beaches out of tourism
 * tax is spending a budget, not sponsoring somebody else's quest.
 */
export type FundingBody = Sponsor;

/** Rewards that actually went out, counted from issued vouchers. */
export interface RewardSpend {
  /** How many vouchers were issued against this body's money. */
  issued: number;
  /** The sum of the ones that carry a price. Baht. */
  pricedTHB: number;
  /**
   * Issued but never priced.
   *
   * On its own line, never folded into `pricedTHB` as zero. See the note at
   * the top of this file: the column is nullable on purpose.
   */
  unpriced: number;
}

/** What the island weighed in the same period, from every source. */
export interface DebrisCollected {
  kg: number;
  cases: number;
}

export interface DebrisValueInput {
  body: FundingBody;
  /** Island dates, inclusive. A figure with no dates on it is not reportable. */
  period: { from: string; to: string };
  fundedTHB: number;
  basis: FundingBasis;
  spend: RewardSpend;
  collected: DebrisCollected;
}

export interface DebrisValueReport extends DebrisValueInput {
  /**
   * Budget not yet spent on rewards. Zero rather than negative when the
   * rewards have overrun it - the overrun is its own line below, because a
   * negative "left" reads as a smaller budget rather than as a problem.
   */
  leftTHB: number;
  /** Paid out past the budget. Its own line, like `owedBySponsorTHB`. */
  overspentTHB: number;
  /**
   * Baht of reward per kilogram the island recorded, or null.
   *
   * Null when nothing was weighed: dividing by zero is not a price, the same
   * rule `costPerVerifiedTHB` follows. NOT the cost of clearing a kilogram,
   * and NOT the programme's efficiency - see `NOT_CLAIMED`.
   */
  bahtPerKgRecorded: number | null;
  /**
   * True when some reward had no price, so every baht figure here is a floor.
   *
   * A reader who sees a total and does not know it is a floor will compare it
   * with a real total somewhere else, and the smaller number will win the
   * argument for the wrong reason.
   */
  spendIsFloor: boolean;
  /** Said out loud on the report, with the numbers, not in a footnote. */
  notClaimed: Bilingual[];
}

/**
 * What this report will not claim, stated on the report.
 *
 * Modelled on `UNMEASURED` in `sponsorship.ts`. The first item is the one
 * that matters: a reader who takes the ratio for the programme's efficiency
 * has been failed by the page, not by their own carelessness.
 */
export const NOT_CLAIMED: Bilingual[] = [
  {
    en: 'That the rewards caused the kilograms. The island’s own crews clear most piles with no reward involved; both figures are counted for the same period, and nothing here links one to the other.',
    th: 'ไม่ได้บอกว่ารางวัลทำให้เก็บขยะได้เท่านี้ ทีมของเกาะเก็บกองส่วนใหญ่โดยไม่มีรางวัลเกี่ยวข้อง ตัวเลขสองตัวนับช่วงเวลาเดียวกัน แต่ไม่มีอะไรที่นี่โยงตัวหนึ่งเข้ากับอีกตัว',
    zh: '并未声称奖励带来了这些公斤数。岛上自己的队伍清理了大部分垃圾堆，与奖励无关；两个数字统计同一时期，但此处没有任何内容将两者联系起来。',
  },
  {
    en: 'That a report earns anything. Reporting a pile pays nothing, on purpose — this money reaches people for clearing a beach, not for saying one is dirty.',
    th: 'ไม่ได้บอกว่าการรายงานได้อะไร การรายงานกองขยะไม่ได้แต้มโดยเจตนา เงินก้อนนี้ถึงมือคนที่ไปเก็บ ไม่ใช่คนที่บอกว่าหาดสกปรก',
    zh: '并未声称报告能得到任何回报。报告垃圾堆不给积分，这是刻意的——这笔钱给清理海滩的人，而不是说海滩脏的人。',
  },
  {
    en: 'What a kilogram is worth. Nothing here prices rubbish, recycled or otherwise, and the ratio below is a budget figure, not a value.',
    th: 'ไม่ได้ตีราคาขยะหนึ่งกิโลกรัม ไม่มีอะไรที่นี่ตีราคาขยะ ทั้งที่รีไซเคิลได้และไม่ได้ และอัตราข้างล่างเป็นตัวเลขงบประมาณ ไม่ใช่มูลค่า',
    zh: '并未说明一公斤垃圾的价值。此处不对垃圾定价，无论可否回收，下方的比率是预算数字，而非价值。',
  },
  {
    en: 'Whether a voucher was ever used. It counts what was handed out, not what a shop honoured.',
    th: 'ไม่ได้บอกว่าคูปองถูกใช้หรือไม่ นับสิ่งที่แจกออกไป ไม่ใช่สิ่งที่ร้านรับแลก',
    zh: '并未说明优惠券是否被使用。统计的是发出的数量，而非商家兑换的数量。',
  },
];

/** Two decimal places, so a ratio does not pretend to more precision than it has. */
const round2 = (n: number): number => Math.round(n * 100) / 100;

/**
 * The report.
 *
 * A pure function of what was recorded, so the console and any future
 * export agree, and so the rules above are testable without a database.
 */
export function debrisValueReport(input: DebrisValueInput): DebrisValueReport {
  const { fundedTHB, spend, collected } = input;
  const spent = spend.pricedTHB;
  return {
    ...input,
    leftTHB: Math.max(0, fundedTHB - spent),
    overspentTHB: Math.max(0, spent - fundedTHB),
    bahtPerKgRecorded: collected.kg > 0 ? round2(spent / collected.kg) : null,
    spendIsFloor: spend.unpriced > 0,
    notClaimed: NOT_CLAIMED,
  };
}

/**
 * The one sentence at the top.
 *
 * It states the two figures and refuses to join them with a word like "so"
 * or "therefore". Where the spend is a floor it says "at least", because a
 * headline is the part a reader quotes.
 */
export function debrisValueHeadline(r: DebrisValueReport): Bilingual {
  const atLeast = r.spendIsFloor;
  const kg = r.collected.kg;
  return {
    en: `${atLeast ? 'At least ' : ''}${r.spend.pricedTHB.toLocaleString('en-US')} THB of rewards went out between ${r.period.from} and ${r.period.to}. The island recorded ${kg.toLocaleString('en-US')} kg in the same period.`,
    th: `รางวัลที่จ่ายออกไป${atLeast ? 'อย่างน้อย ' : ' '}${r.spend.pricedTHB.toLocaleString('en-US')} บาท ระหว่าง ${r.period.from} ถึง ${r.period.to} ช่วงเดียวกันเกาะบันทึกขยะได้ ${kg.toLocaleString('en-US')} กก.`,
    zh: `${r.period.from} 至 ${r.period.to} 期间发出${atLeast ? '至少' : ''} ${r.spend.pricedTHB.toLocaleString('en-US')} 泰铢的奖励。同期岛上记录了 ${kg.toLocaleString('en-US')} 公斤。`,
  };
}
