/**
 * Recording a kitchen's separated food waste, and letting somebody else grade it.
 *
 * TWO WRITES, DELIBERATELY APART. `recordHandover` is the kitchen's: a weight,
 * a name and two photographs at closing time, thirty seconds. `attestHandover`
 * is the third party's: a grade and, when it is a refusal, what was in the bin.
 * They are separate calls because they are separate people, and a single
 * endpoint that took both would be a premises grading itself with extra steps.
 *
 * WHAT THIS FILE DOES NOT DO. It does not move the waste, does not claim it was
 * digested, and does not pay anybody. A handover is a measurement. The island's
 * larvae shed is the destination and it reports nothing back to us, so
 * `destination` is a note somebody typed, never a confirmation.
 */

import {
  checkAttestation,
  checkHandover,
  creditedKg,
  handoverRefusal,
  organicTotals,
  shareOfIslandDay,
  type AttestationInput,
  type HandoverRefusal,
  type OrganicGrade,
  type OrganicHandoverInput,
  type OrganicTotals,
} from '@chivago/core';

import { rows, type DB } from './db.ts';

/** Thrown so a route can turn one of core's refusals into a status code. */
export class HandoverRefused extends Error {
  readonly refusal: HandoverRefusal;

  constructor(refusal: HandoverRefusal) {
    super(refusal.message.en);
    this.name = 'HandoverRefused';
    this.refusal = refusal;
  }
}

interface HandoverRow {
  id: string;
  shop_id: string;
  shop_name: string;
  handed_on: string;
  weight_kg: number;
  weighed_by: string;
  recorded_at: string;
  grade: OrganicGrade | null;
  attested_by: string | null;
  attested_host_id: string | null;
  attested_at: string | null;
  reject_note: string | null;
  destination: string | null;
}

const SELECT = `
  SELECT h.id, h.shop_id, s.name AS shop_name, h.handed_on, h.weight_kg, h.weighed_by,
         h.recorded_at, h.grade, h.attested_by, h.attested_host_id, h.attested_at,
         h.reject_note, h.destination
    FROM organic_handovers h JOIN local_shops s ON s.id = h.shop_id`;

/**
 * The kitchen's half.
 *
 * `handed_on` is the day the bin was filled, which is not always the day this
 * runs: a closing-time weigh-in typed at one in the morning belongs to the day
 * before, and a month's total built from `recorded_at` would move kilograms
 * between months for no reason but the clock.
 */
export function recordHandover(
  db: DB,
  input: OrganicHandoverInput,
  now: string = new Date().toISOString(),
  id: string = crypto.randomUUID(),
): { id: string } {
  const refusal = checkHandover(input);
  if (refusal) throw new HandoverRefused(refusal);

  const shop = db.prepare('SELECT id FROM local_shops WHERE id = ?').get(input.shopId);
  if (!shop) throw new HandoverRefused(handoverRefusal('MISSING_WEIGHER'));

  db.prepare(
    `INSERT INTO organic_handovers
       (id, shop_id, handed_on, weight_kg, weighed_by, scale_photo_path, bin_photo_path, recorded_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    input.shopId,
    input.handedOn,
    input.weightKg,
    input.weighedBy.trim(),
    input.scalePhotoPath ?? null,
    input.binPhotoPath ?? null,
    now,
  );
  return { id };
}

/**
 * The third party's half, and the only place a grade is ever written.
 *
 * The owner check reads the premises row rather than trusting a caller's claim
 * about who owns it, because the one rule this module exists to enforce is not
 * a rule worth enforcing against an argument. A shop belongs to a user and a
 * grader is a host, so the owner is followed to their host through
 * `user_accounts.host_id`. A host made for the owner by hand and never linked
 * there is not caught: nothing in the database says it is theirs.
 */
export function attestHandover(
  db: DB,
  handoverId: string,
  input: Omit<AttestationInput, 'premisesHostId'>,
  now: string = new Date().toISOString(),
): { grade: OrganicGrade; creditedKg: number } {
  const row = db.prepare(
    `SELECT h.weight_kg, h.attested_at, a.host_id AS premises_host_id
       FROM organic_handovers h
       JOIN local_shops s ON s.id = h.shop_id
       LEFT JOIN user_accounts a ON a.id = s.owner_id
      WHERE h.id = ?`,
  ).get(handoverId) as
    { weight_kg: number; attested_at: string | null; premises_host_id: string | null } | undefined;
  if (!row) throw new HandoverRefused(handoverRefusal('ALREADY_ATTESTED'));

  const refusal = checkAttestation(
    { ...input, premisesHostId: row.premises_host_id },
    { attestedAt: row.attested_at },
  );
  if (refusal) throw new HandoverRefused(refusal);

  db.prepare(
    `UPDATE organic_handovers
        SET grade = ?, attested_by = ?, attested_host_id = ?, attested_at = ?, reject_note = ?
      WHERE id = ? AND attested_at IS NULL`,
  ).run(
    input.grade,
    input.attestedBy.trim(),
    input.attestedHostId,
    now,
    input.rejectNote?.trim() || null,
    handoverId,
  );
  return { grade: input.grade, creditedKg: creditedKg(row.weight_kg, input.grade) };
}

/** Every handover for one premises in a period, newest day first. */
export function shopHandovers(db: DB, shopId: string, from: string, to: string): HandoverRow[] {
  return rows<HandoverRow>(
    db.prepare(
      `${SELECT} WHERE h.shop_id = ? AND date(h.handed_on) >= date(?) AND date(h.handed_on) <= date(?)
       ORDER BY h.handed_on DESC`,
    ).all(shopId, from, to),
  );
}

/** What is logged and waiting for somebody to look in the bin. */
export function awaitingAttestation(db: DB, limit = 100): HandoverRow[] {
  return rows<HandoverRow>(
    db.prepare(`${SELECT} WHERE h.attested_at IS NULL ORDER BY h.handed_on ASC LIMIT ?`).all(limit),
  );
}

export interface OrganicPeriod extends OrganicTotals {
  from: string;
  to: string;
  days: number;
  premises: number;
  creditedKgPerDay: number;
  /** Null when no island figure was supplied, never zero. */
  shareOfIslandDayPct: number | null;
  islandKgPerDay: number | null;
}

/**
 * The island's figure for a period, and the only place a percentage is made.
 *
 * `islandKgPerDay` is passed in, because nobody has measured Ko Sichang's
 * composition and a percentage printed without its denominator is the kind of
 * number that gets read aloud from a stage and cannot be defended. Pass null
 * and the share comes back null rather than a flattering zero.
 */
export function organicPeriod(
  db: DB,
  from: string,
  to: string,
  islandKgPerDay: number | null = null,
): OrganicPeriod {
  const all = rows<{ weight_kg: number; grade: OrganicGrade | null; shop_id: string }>(
    db.prepare(
      `SELECT weight_kg, grade, shop_id FROM organic_handovers
        WHERE date(handed_on) >= date(?) AND date(handed_on) <= date(?)`,
    ).all(from, to),
  );
  const totals = organicTotals(all.map((r) => ({ weightKg: r.weight_kg, grade: r.grade })));
  const days = Math.max(
    1,
    Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1,
  );
  const perDay = Number((totals.creditedKg / days).toFixed(3));
  return {
    ...totals,
    from,
    to,
    days,
    premises: new Set(all.map((r) => r.shop_id)).size,
    creditedKgPerDay: perDay,
    islandKgPerDay,
    shareOfIslandDayPct:
      islandKgPerDay === null ? null : shareOfIslandDay(perDay, islandKgPerDay),
  };
}

/**
 * How well one kitchen is separating, which is the number the kitchen wants.
 *
 * Expressed as the share of its own handovers that were refused, not as a
 * score: a kitchen improving from four refusals a week to one has done the
 * hard part, and a score would have called both of them bad.
 */
export function refusalRate(db: DB, shopId: string, from: string, to: string): number | null {
  const graded = shopHandovers(db, shopId, from, to).filter((h) => h.grade !== null);
  if (graded.length === 0) return null;
  const refused = graded.filter((h) => h.grade === 'C').length;
  return Number(((refused / graded.length) * 100).toFixed(1));
}
