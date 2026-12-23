import { randomUUID } from 'node:crypto';
import type { Voucher } from '@chivago/core';
import { row, rows, type DB } from './db.ts';
import { countGiven, givableCoupon, questSourceRef } from './quest-coupon-service.ts';

interface VoucherRow {
  id: string; offer_id: string; user_id: string; merchant: string; code: string;
  cost_points: number; value_thb: number | null; issued_at: string; expires_at: string;
  redeemed_at: string | null; status: string; source_kind: string | null; source_ref: string | null;
  reward_name: string;
}

/** The one place a voucher's row becomes what a client reads. */
const voucherOf = (r: VoucherRow): Voucher => ({
  id: r.id, offerId: r.offer_id, userId: r.user_id, merchant: r.merchant, code: r.code,
  costPoints: r.cost_points, valueTHB: r.value_thb ?? null,
  issuedAt: r.issued_at, expiresAt: r.expires_at, redeemedAt: r.redeemed_at,
  status: r.status as Voucher['status'], rewardName: r.reward_name,
  sourceKind: (r.source_kind ?? 'marketplace') as Voucher['sourceKind'], sourceRef: r.source_ref ?? null,
});

const VOUCHERS = 'SELECT v.*, o.name AS reward_name FROM vouchers v JOIN offers o ON o.id = v.offer_id';

/** Somebody's backpack, newest first. */
export const vouchersOf = (db: DB, userId: string): Voucher[] =>
  rows<VoucherRow>(db.prepare(`${VOUCHERS} WHERE v.user_id = ? ORDER BY v.issued_at DESC`).all(userId)).map(voucherOf);

/** The coupon this person has from this quest, used or not. */
export function questVoucherOf(db: DB, userId: string, questId: string): Voucher | null {
  const found = row<VoucherRow>(db.prepare(
    `${VOUCHERS} WHERE v.user_id = ? AND v.source_kind = 'quest' AND v.source_ref = ?`,
  ).get(userId, questSourceRef(questId)));
  return found ? voucherOf(found) : null;
}

/**
 * The coupon for work a host has just approved, or null when this quest has
 * none to give. One per person per quest: a retried approval gets the same one.
 *
 * A configured reward never silently substitutes another shop's.
 *
 * `funded_by` is WHOSE MONEY this is (CHV-35), null for the many rewards no
 * body funds. Without it a municipality funding rewards out of tourism tax
 * could not total its own spending.
 */
export function issueQuestCoupon(db: DB, userId: string, questId: string, now = new Date()): Voucher | null {
  const prior = questVoucherOf(db, userId, questId);
  if (prior) return prior;
  const coupon = givableCoupon(db, questId);
  if (!coupon) return null;
  const id = randomUUID();
  db.prepare(`INSERT INTO vouchers(id,offer_id,user_id,merchant,code,cost_points,value_thb,issued_at,expires_at,status,source_kind,source_ref,funded_by)
    VALUES(?,?,?,?,?,0,?,?,?,'active','quest',?,?)`)
    .run(id, coupon.offerId, userId, coupon.merchant, `CG-R-${id.replaceAll('-', '').slice(0, 12).toUpperCase()}`,
      coupon.valueTHB, now.toISOString(), new Date(now.getTime() + coupon.expiresDays * 86_400_000).toISOString(),
      questSourceRef(questId), coupon.fundedByOrg);
  countGiven(db, questId, coupon.offerId);
  return questVoucherOf(db, userId, questId);
}
