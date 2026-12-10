/**
 * A body's beach-reward money: what it put up, whose reward each voucher
 * was, and what it can show its finance people. CHV-35.
 *
 * The rules and every refusal the report prints live in
 * `packages/core/src/debris-value.ts`; this reads the two sides of it out of
 * the database. The one thing worth saying twice:
 *
 *   THE REWARD IS NOT FOR REPORTING. The spend here is counted from vouchers
 *   issued against a QUEST - work somebody did and a reviewer approved. No
 *   query in this file can reach a debris report, and none should: the app
 *   promises every reporter that reporting earns nothing, and that promise is
 *   why the municipality can use the reports at all.
 */

import {
  debrisValueReport,
  type AreaKey, type DebrisValueReport, type FundingBasis, type FundingBody,
} from '@chivago/core';
import { row, rows, type DB } from './db.ts';

export type DebrisFundErrorCode = 'NO_SUCH_ORG' | 'AMOUNT_INVALID' | 'AREA_INVALID';

export class DebrisFundError extends Error {
  readonly code: DebrisFundErrorCode;
  constructor(code: DebrisFundErrorCode, message: string) {
    super(message);
    this.name = 'DebrisFundError';
    this.code = code;
  }
}

interface OrgRow { id: string; name_en: string; name_th: string; kind: string }

const asBody = (o: OrgRow): FundingBody => ({
  id: o.id,
  name: { en: o.name_en, th: o.name_th, zh: o.name_th },
  kind: o.kind as FundingBody['kind'],
});

/* ------------------------------------------------- recording the money -- */

export interface FundDebrisRewardsInput {
  orgId: string;
  area: AreaKey | string;
  fundedTHB: number;
  basis: FundingBasis;
}

/**
 * Write down what a body has put up for this island's rewards.
 *
 * One figure per body per island, replaced when it changes - the shape
 * `org_sponsorships` uses for a quest. `basis` travels with it because
 * declared money and signed money are not the same money, and a report that
 * blurred them would be the kind of number that falls apart when somebody
 * asks how we know.
 */
export function fundDebrisRewards(
  db: DB, input: FundDebrisRewardsInput, actor: string, now = new Date(),
): void {
  const org = row<OrgRow>(
    db.prepare('SELECT id, name_en, name_th, kind FROM organisations WHERE id = ?').get(input.orgId),
  );
  // Refused rather than created: a typo must not invent a body that funds things.
  if (!org) throw new DebrisFundError('NO_SUCH_ORG', 'No such organisation.');

  if (!Number.isFinite(input.fundedTHB) || input.fundedTHB < 0) {
    throw new DebrisFundError('AMOUNT_INVALID', 'A budget is zero or more.');
  }
  if (String(input.area).trim() === '') throw new DebrisFundError('AREA_INVALID', 'Say which island.');

  db.prepare(`
    INSERT INTO debris_reward_funds (org_id, area, funded_thb, basis, started_at, created_by)
    VALUES (?,?,?,?,?,?)
    ON CONFLICT(org_id, area) DO UPDATE SET
      funded_thb = excluded.funded_thb,
      basis = excluded.basis,
      started_at = excluded.started_at,
      created_by = excluded.created_by
  `).run(
    input.orgId, String(input.area), Math.round(input.fundedTHB), input.basis,
    now.toISOString(), actor.trim() || 'console',
  );
}

/** The bodies funding rewards on this island, so a desk can pick one. */
export function rewardFundersFor(db: DB, area: AreaKey | string): FundingBody[] {
  return rows<OrgRow>(db.prepare(`
    SELECT o.id, o.name_en, o.name_th, o.kind
      FROM debris_reward_funds f
      JOIN organisations o ON o.id = f.org_id
     WHERE f.area = ?
     ORDER BY o.name_en
  `).all(String(area))).map(asBody);
}

/* --------------------------------------------------------- the report -- */

export interface ReportPeriod {
  /** Island dates, inclusive both ends. */
  from: string;
  to: string;
}

/**
 * What the body can show its finance people, or null if it funds nothing here.
 *
 * Null rather than an empty report: a page of zeroes for a body that never
 * put money into this island reads as a programme that achieved nothing,
 * which is a different statement entirely.
 *
 * BOTH SIDES ARE BOUNDED BY THE PERIOD. A spend figure from one window
 * against a weight figure from another is not a comparison, and the period is
 * the first thing the page prints for that reason.
 */
export function debrisValueFor(
  db: DB, orgId: string, area: AreaKey | string, period: ReportPeriod,
): DebrisValueReport | null {
  const fund = row<{ funded_thb: number; basis: FundingBasis; org_id: string }>(db.prepare(
    'SELECT funded_thb, basis, org_id FROM debris_reward_funds WHERE org_id = ? AND area = ?',
  ).get(orgId, String(area)));
  if (!fund) return null;

  const org = row<OrgRow>(
    db.prepare('SELECT id, name_en, name_th, kind FROM organisations WHERE id = ?').get(orgId),
  );
  if (!org) return null;

  /*
    Dates compared as the stored ISO strings, with `to` taken to the end of
    its day. `issued_at` is a full timestamp and `period.to` is a date, so
    comparing them directly would silently drop everything issued after
    midnight on the last day of the window - a whole day missing from a
    finance figure, and nothing on the page to show it.
  */
  const until = `${period.to}T23:59:59.999Z`;

  /*
    What went out on this body's money. `value_thb` is the SNAPSHOT on the
    voucher, never a join back to the offer: a merchant who reprices a coffee
    next year must not reprice a report somebody has already filed.

    Counted apart on purpose: the sum of the priced ones, and the COUNT of
    the ones with no price. A `SUM(COALESCE(value_thb, 0))` here would turn
    every missing price into a confident zero.
  */
  const spend = row<{ issued: number; priced: number | null; unpriced: number }>(db.prepare(`
    SELECT COUNT(*) AS issued,
           SUM(CASE WHEN value_thb IS NOT NULL THEN value_thb END) AS priced,
           SUM(CASE WHEN value_thb IS NULL THEN 1 ELSE 0 END) AS unpriced
      FROM vouchers
     WHERE funded_by = ? AND issued_at >= ? AND issued_at <= ?
  `).get(orgId, period.from, until))!;

  /* What the island weighed in the same window, from every source. */
  const collected = row<{ kg: number | null; cases: number }>(db.prepare(`
    SELECT SUM(k.weight_kg) AS kg, COUNT(*) AS cases
      FROM debris_collections k
      JOIN debris_cases c ON c.id = k.case_id
     WHERE c.area = ? AND k.at >= ? AND k.at <= ?
  `).get(String(area), period.from, until))!;

  return debrisValueReport({
    body: asBody(org),
    period,
    fundedTHB: fund.funded_thb,
    basis: fund.basis,
    spend: {
      issued: Number(spend.issued ?? 0),
      pricedTHB: Number(spend.priced ?? 0),
      unpriced: Number(spend.unpriced ?? 0),
    },
    collected: { kg: Number(collected.kg ?? 0), cases: Number(collected.cases ?? 0) },
  });
}
