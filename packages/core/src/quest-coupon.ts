/**
 * A shop's reward that a quest gives for free once a host has approved the work.
 *
 * This is the link the island's plan rests on: somebody helps, and walks into
 * a shop with something only that work could have earned. The coupon is the
 * evidence, because the shop marks it used and nobody else can.
 */

import type { Localised } from './types.ts';

/** Bounds on what the team may set. */
export const QUEST_COUPON_DAYS = { min: 1, max: 365, usual: 30 } as const;
export const QUEST_COUPON_LIMIT = { min: 1, max: 1_000 } as const;

/** What a quest gives, as a traveller sees it before joining. Absent when nothing can be given today. */
export interface QuestCoupon {
  rewardName: string;
  merchant: string;
  /** Null for a partner offer that is not a shop in the app. */
  shopId: string | null;
  valueTHB: number | null;
  /** Days the coupon lasts once it is given. */
  expiresDays: number;
  /** Coupons still to give, or null when no limit was set. */
  left: number | null;
}

/** One quest's coupons at one shop. How many, never who. */
export interface ShopQuestCoupons {
  questId: string;
  questName: Localised;
  rewardName: string;
  /** False once the team stopped it, the limit was reached or the shop hid the reward. */
  giving: boolean;
  limit: number | null;
  issued: number;
  used: number;
}
