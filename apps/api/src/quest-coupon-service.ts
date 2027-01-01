/**
 * Which quest gives which shop's reward, who said so, and what came of it.
 *
 * `reward-voucher-service.ts` writes the coupon when a host approves the work.
 * This file is everything around that: the team tying a quest to a reward, the
 * traveller being told before they join, and the shop and the team counting
 * what was given and what was used.
 *
 * ONE RULE SAYS WHETHER A COUPON CAN BE GIVEN (`canGive`), and the promise on
 * the quest page, the coupon itself and the shop's list all read it. Two
 * copies would be a page promising a coffee the approval then withholds.
 *
 * THE SHOP'S COST HAS A CEILING. A reward priced in Trip Points is limited by
 * how many points people hold; a coupon that comes free with a quest is
 * limited by nothing. So the team has to have asked the shop, and has to write
 * down how many the shop agreed to.
 *
 * HOW MANY, NEVER WHO, as everywhere a shop is shown a number. And a shop
 * using its own coupon is not a customer, so the owner's are left out of what
 * was given and used, though they still come off the limit.
 *
 * WHAT WAS AGREED STAYS AGREED. The tie carries its own tally and its own
 * price. Counting live vouchers alone, somebody deleting their account would
 * have handed the shop one more to give; reading the reward's price alone, a
 * shop could have changed what an organisation is paying after it said yes.
 *
 * AND IT IS ALL THAT IS GIVEN. A shop's reward is on sale for Trip Points from
 * the minute it is saved, and points have no ceiling: a shop that agreed to
 * ten was handing over an eleventh to whoever had walked enough. So a reward a
 * quest gives is not sold (`GIVEN_BY_QUEST`).
 */
import {
  QUEST_COUPON_DAYS, QUEST_COUPON_LIMIT, type Bilingual, type QuestCoupon, type ShopQuestCoupons,
} from '@chivago/core';

import { inThree } from './chinese.ts';
import { row, rows, transact, type DB } from './db.ts';

export class QuestCouponRefused extends Error {
  readonly problem: Bilingual;
  constructor(problem: Bilingual) {
    super(problem.en);
    this.name = 'QuestCouponRefused';
    this.problem = problem;
  }
}

const refuse = (en: string, th: string): never => { throw new QuestCouponRefused({ en, th }); };

/** What a coupon's `source_ref` says about the quest it came from. */
export const questSourceRef = (questId: string): string => `quest:${questId}`;

/**
 * SQL: does reward `o` belong to a quest? Then it is not for sale for points.
 *
 * Tied now, stopped, or ever given by one. Stopping a coupon must not quietly
 * open the same reward to everybody, which is the opposite of what was asked.
 * A shop that wants to sell it too puts up a second reward.
 */
export const GIVEN_BY_QUEST = `(o.id IN (SELECT offer_id FROM quest_coupon_rewards)
  OR o.id IN (SELECT offer_id FROM vouchers WHERE source_kind = 'quest'))`;

interface LineRow {
  quest_id: string; quest_en: string; quest_th: string;
  offer_id: string; reward_name: string; merchant: string; value_thb: number | null;
  shop_id: string | null; shop_name: string | null;
  /** Null on a reward given before and no longer set for this quest. */
  active: number | null; expires_days: number | null; max_coupons: number | null;
  funded_by_org: string | null; set_by: string | null; set_at: string | null;
  showing: number;
  /** Everything ever given on this tie, and so what the limit is held against. Never less than `issued`. */
  given: number;
  issued: number; used: number;
}

/**
 * Every quest and reward that are tied now or have ever given a coupon.
 *
 * Both halves of the union matter: a reward set this morning has given nothing
 * yet, and one the team replaced last month still has coupons in people's
 * phones that the shop is entitled to see counted.
 */
const LINES = `
  WITH pairs AS (
    SELECT quest_id, offer_id FROM quest_coupon_rewards
    UNION
    SELECT substr(source_ref, ${questSourceRef('').length + 1}), offer_id FROM vouchers WHERE source_kind = 'quest'
  ), counted AS (
    SELECT v.source_ref, v.offer_id, COUNT(*) AS given,
           SUM(v.user_id IS NOT s.owner_id) AS issued,
           SUM(v.user_id IS NOT s.owner_id AND v.status = 'redeemed') AS used
      FROM vouchers v
      JOIN offers o ON o.id = v.offer_id
      LEFT JOIN local_shops s ON s.id = o.shop_id
     WHERE v.source_kind = 'quest'
     GROUP BY v.source_ref, v.offer_id
  )
  SELECT p.quest_id, q.name_en AS quest_en, q.name_th AS quest_th,
         p.offer_id, o.name AS reward_name, o.merchant, COALESCE(c.agreed_value_thb, o.value_thb) AS value_thb,
         o.shop_id, s.name AS shop_name,
         c.active, c.expires_days, c.max_coupons, c.funded_by_org, c.set_by, c.set_at,
         (o.available = 1 AND (o.shop_id IS NULL OR s.active = 1)) IS TRUE AS showing,
         MAX(COALESCE(n.given, 0), COALESCE(c.given_count, 0)) AS given, COALESCE(n.issued, 0) AS issued, COALESCE(n.used, 0) AS used
    FROM pairs p
    JOIN quests q ON q.id = p.quest_id
    JOIN offers o ON o.id = p.offer_id
    LEFT JOIN local_shops s ON s.id = o.shop_id
    LEFT JOIN quest_coupon_rewards c ON c.quest_id = p.quest_id AND c.offer_id = p.offer_id
    LEFT JOIN counted n ON n.source_ref = '${questSourceRef('')}' || p.quest_id AND n.offer_id = p.offer_id`;

const lines = (db: DB, where = '', ...args: string[]): LineRow[] =>
  rows<LineRow>(db.prepare(`${LINES} ${where} ORDER BY q.name_en, p.quest_id, o.name`).all(...args));

const canGive = (line: LineRow): boolean =>
  line.active === 1 && line.showing === 1 && (line.max_coupons === null || line.given < line.max_coupons);

export interface GivableCoupon {
  offerId: string; rewardName: string; merchant: string; valueTHB: number | null;
  expiresDays: number; fundedByOrg: string | null;
}

/** One more given on this tie. Called with the voucher's own insert, in its transaction. */
export function countGiven(db: DB, questId: string, offerId: string): void {
  const line = lines(db, 'WHERE p.quest_id = ? AND p.offer_id = ?', questId, offerId)[0];
  // MAX, because a tie from before the tally existed has a tally behind its coupons.
  db.prepare('UPDATE quest_coupon_rewards SET given_count = MAX(given_count + 1, ?) WHERE quest_id = ? AND offer_id = ?')
    .run(line?.given ?? 0, questId, offerId);
}

/** What approving this quest gives right now, or null. */
export function givableCoupon(db: DB, questId: string): GivableCoupon | null {
  const line = lines(db, 'WHERE p.quest_id = ? AND c.active = 1', questId)[0];
  return line && canGive(line)
    ? {
        offerId: line.offer_id, rewardName: line.reward_name, merchant: line.merchant,
        valueTHB: line.value_thb, expiresDays: line.expires_days!, fundedByOrg: line.funded_by_org,
      }
    : null;
}

/** The promise on each quest's page. A quest with nothing to give today is absent. */
export function questCouponsFor(db: DB): ReadonlyMap<string, QuestCoupon> {
  return new Map(lines(db, 'WHERE c.active = 1').filter(canGive).map((line) => [line.quest_id, {
    rewardName: line.reward_name, merchant: line.merchant, shopId: line.shop_id, valueTHB: line.value_thb,
    expiresDays: line.expires_days!, left: line.max_coupons === null ? null : line.max_coupons - line.given,
  }]));
}

const shopLine = (line: LineRow): ShopQuestCoupons => ({
  questId: line.quest_id, questName: inThree(line.quest_en, line.quest_th), rewardName: line.reward_name,
  giving: canGive(line), limit: line.max_coupons, issued: line.issued, used: line.used,
});

/** A shop's own quests. It checks no permission: the caller has been through `shopStats`, which does. */
export const shopQuestCoupons = (db: DB, shopId: string): ShopQuestCoupons[] =>
  lines(db, 'WHERE o.shop_id = ?', shopId).map(shopLine);

export interface OfferableReward { id: string; name: string; valueTHB: number | null; shopName: string }

/** Rewards shops are showing today: the only things the team can tie to a quest. */
export function offerableRewards(db: DB): OfferableReward[] {
  return rows<{ id: string; name: string; value_thb: number | null; shop_name: string }>(db.prepare(
    `SELECT o.id, o.name, o.value_thb, s.name AS shop_name
       FROM offers o JOIN local_shops s ON s.id = o.shop_id
      WHERE o.available = 1 AND s.active = 1 ORDER BY s.name, o.name, o.id`,
  ).all()).map((r) => ({ id: r.id, name: r.name, valueTHB: r.value_thb, shopName: r.shop_name }));
}

export interface QuestCouponSetting {
  questId: string;
  offerId: string;
  expiresDays: number;
  /** How many the shop agreed to give in all. Required from the team; only older rows have none. */
  limit: number | null;
  fundedByOrg: string | null;
  /** The team saying it asked the shop. Without it nothing is saved. */
  shopAgreed: boolean;
}

const within = (value: number | null, { min, max }: { min: number; max: number }): boolean =>
  Number.isInteger(value) && value! >= min && value! <= max;

/** Tie a quest to a shop's reward, or change what it is tied to. */
export function setQuestCoupon(db: DB, input: QuestCouponSetting, by: string, now = new Date()): void {
  if (!input.shopAgreed) refuse('Ask the shop first, then say that it agreed.', 'ต้องถามร้านก่อน แล้วติ๊กว่าร้านตกลงแล้ว');
  if (!within(input.limit, QUEST_COUPON_LIMIT)) {
    refuse(`Say how many coupons the shop agreed to, ${QUEST_COUPON_LIMIT.min} to ${QUEST_COUPON_LIMIT.max}.`,
      `ใส่จำนวนคูปองที่ร้านตกลงแจก ${QUEST_COUPON_LIMIT.min}–${QUEST_COUPON_LIMIT.max} ใบ`);
  }
  if (!within(input.expiresDays, QUEST_COUPON_DAYS)) {
    refuse(`A coupon lasts ${QUEST_COUPON_DAYS.min} to ${QUEST_COUPON_DAYS.max} days.`,
      `อายุคูปองต้องอยู่ระหว่าง ${QUEST_COUPON_DAYS.min}–${QUEST_COUPON_DAYS.max} วัน`);
  }
  transact(db, () => {
    if (!row(db.prepare('SELECT 1 FROM quests WHERE id = ?').get(input.questId))) refuse('No such quest.', 'ไม่พบภารกิจนี้');
    const reward = offerableRewards(db).find((r) => r.id === input.offerId);
    if (!reward) return refuse('The shop is not showing that reward.', 'ร้านไม่ได้เปิดของรางวัลนี้อยู่');
    if (input.fundedByOrg !== null) {
      if (!row(db.prepare('SELECT 1 FROM organisations WHERE id = ?').get(input.fundedByOrg))) refuse('No such organisation.', 'ไม่พบองค์กรนี้');
      if (reward.valueTHB === null) {
        refuse('The shop has to put a baht value on this reward before somebody else can pay for it.',
          'ร้านต้องใส่มูลค่าเป็นบาทก่อน องค์กรถึงจะออกเงินให้ได้');
      }
    }
    db.prepare(
      `INSERT INTO quest_coupon_rewards(quest_id, offer_id, expires_days, active, funded_by_org, max_coupons, agreed_value_thb, set_by, set_at)
       VALUES(?,?,?,1,?,?,?,?,?)
       ON CONFLICT(quest_id) DO UPDATE SET
         given_count = CASE WHEN offer_id = excluded.offer_id THEN given_count ELSE 0 END,
         agreed_value_thb = excluded.agreed_value_thb,
         offer_id = excluded.offer_id, expires_days = excluded.expires_days, active = 1,
         funded_by_org = excluded.funded_by_org, max_coupons = excluded.max_coupons,
         set_by = excluded.set_by, set_at = excluded.set_at`,
    ).run(input.questId, input.offerId, input.expiresDays, input.fundedByOrg, input.limit, reward.valueTHB, by, now.toISOString());
  });
}

/** Stop giving. Coupons already in people's phones still work, because they were earned. */
export function stopQuestCoupon(db: DB, questId: string, by: string, now = new Date()): void {
  db.prepare('UPDATE quest_coupon_rewards SET active = 0, set_by = ?, set_at = ? WHERE quest_id = ? AND active = 1')
    .run(by, now.toISOString(), questId);
}

export interface QuestCouponLine extends ShopQuestCoupons {
  shopName: string;
  valueTHB: number | null;
  /** What the limit is held against: `issued`, the owner's own, and those of accounts since deleted. */
  given: number;
  /** Set for this quest now, whether or not it can give today. False on a line kept only for its count. */
  current: boolean;
  fundedByOrg: string | null;
  setBy: string | null;
  setAt: string | null;
}

/** Coupons one shop marked used in one month. The figure a shop's fee is decided on. */
export interface ShopMonth { month: string; shopName: string; used: number; valueTHB: number }

export interface QuestCouponReport { settings: QuestCouponLine[]; months: ShopMonth[] }

const MONTH_ROWS = 60;

export function questCouponReport(db: DB): QuestCouponReport {
  return {
    settings: lines(db).map((line) => ({
      ...shopLine(line), shopName: line.shop_name ?? line.merchant, valueTHB: line.value_thb,
      given: line.given, current: line.active === 1, fundedByOrg: line.funded_by_org, setBy: line.set_by, setAt: line.set_at,
    })),
    // A shop that took its page down keeps its months: the coupons were used there.
    // Thailand keeps one offset all year, so the month is the island's and not UTC's.
    months: rows<{ month: string; shop_name: string; used: number; thb: number }>(db.prepare(
      `SELECT strftime('%Y-%m', v.redeemed_at, '+7 hours') AS month, COALESCE(s.name, MAX(v.merchant)) AS shop_name,
              COUNT(*) AS used, COALESCE(SUM(v.value_thb), 0) AS thb
         FROM vouchers v JOIN offers o ON o.id = v.offer_id LEFT JOIN local_shops s ON s.id = o.shop_id
        WHERE v.source_kind = 'quest' AND v.status = 'redeemed' AND o.shop_id IS NOT NULL AND v.user_id IS NOT s.owner_id
        GROUP BY month, o.shop_id ORDER BY month DESC, used DESC, shop_name LIMIT ${MONTH_ROWS}`,
    ).all()).map((m) => ({ month: m.month, shopName: m.shop_name, used: m.used, valueTHB: m.thb })),
  };
}
