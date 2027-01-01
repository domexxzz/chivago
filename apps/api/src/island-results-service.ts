/**
 * What was done on the island, month by month, for anybody who asks.
 *
 * The reader is a municipality, a shop or somebody deciding whether to pay, so
 * the rules here are about what does NOT count:
 *
 *   ONLY A JOB A PERSON LOOKED AT AND PASSED is a cup, a walk or a clean-up.
 *   One whose award was taken back later did not pass.
 *
 *   A JOB SENT WHILE NOBODY WAS CHECKING WHERE PEOPLE STOOD is set apart and
 *   its number said out loud. Production ran that way for a while, and a row
 *   that does not say it was checked is not assumed to have been.
 *
 *   A COUPON GOES WHERE ITS JOB GOES. One earned by a job that is not
 *   counted here is not counted either.
 *
 *   NEVER WEIGHED IS NULL, not nought kilograms.
 *
 * SENT = PASSED + REFUSED + WAITING, in every month, because a job belongs to
 * the month it was sent in whenever it was decided. Counting a pass in the
 * month of the approval would let a month pass more jobs than it was sent.
 *
 * NOTHING HERE SAYS WHO. Counts only, and the rows never leave this file.
 */
import { deedOf, islandDateKey, type QuestDeed } from '@chivago/core';

import { rows, type DB } from './db.ts';
import { inGuide } from './guide-pages.ts';
import { awardStands, signedUp } from './ledger-sql.ts';
import { questSourceRef } from './quest-coupon-service.ts';

export interface ResultCounts {
  sent: number; passed: number; refused: number; waiting: number;
  /** People on the jobs that passed, each counted once. */
  people: number;
  deeds: Record<QuestDeed, number>;
  /** What the clean-ups weighed, or null when nobody weighed one. */
  weightKg: number | null;
  /** How many jobs that weight comes from. */
  weighed: number;
  couponsGiven: number; couponsUsed: number;
}

export interface ResultMonth extends ResultCounts { month: string }

export interface IslandResults {
  asOf: string;
  total: ResultCounts;
  /** Newest first, every month since the first job, the empty ones included. */
  months: ResultMonth[];
  /** Jobs with no record that the location was checked. In no other figure. */
  unchecked: number;
}

/** One person's part in one quest. */
interface Part { user_id: string; quest_id: string }

interface JobRow extends Part {
  code: string; month: string; approved: number | null; weight_kg: number | null;
  party_present: string | null; fence_enforced: number | null; stands: number;
}

interface CouponRow extends Part { given: string; used: string | null; shop_key: string; shop_name: string }

interface Job {
  questId: string; month: string; outcome: 'passed' | 'refused' | 'waiting';
  deed: QuestDeed; kg: number | null; people: string[];
}

/**
 * The Thai month of a moment. Thailand keeps one offset all year. In the
 * query, because asking the calendar for each of 20,000 rows took seconds
 * while every other request waited.
 */
const monthIn = (column: string): string => `strftime('%Y-%m', ${column}, '+7 hours')`;

const JOBS = `
  SELECT p.user_id, p.quest_id, q.code, ${monthIn('p.submitted_at')} AS month, p.approved, p.weight_kg, p.party_present,
         qp.fence_enforced, (${awardStands('p')}) AS stands
    FROM proofs p
    JOIN quests q ON q.id = p.quest_id
    LEFT JOIN quest_progress qp ON qp.user_id = p.user_id AND qp.quest_id = p.quest_id
   WHERE ${signedUp('p')}`;

/** Everybody whose own part in a quest was passed and still stands. */
const FINISHED = `
  SELECT qp.user_id, qp.quest_id FROM quest_progress qp
   WHERE qp.stage = 'complete' AND ${signedUp('qp')} AND ${awardStands('qp')}`;

/** A shop using its own coupon is not a customer, here as on every other page. */
const COUPONS = `
  SELECT ${monthIn('v.issued_at')} AS given, CASE WHEN v.status = 'redeemed' THEN ${monthIn('v.redeemed_at')} END AS used,
         v.user_id, q.id AS quest_id,
         COALESCE(o.shop_id, v.merchant) AS shop_key, COALESCE(s.name, v.merchant) AS shop_name
    FROM vouchers v
    JOIN quests q ON v.source_ref = '${questSourceRef('')}' || q.id
    JOIN offers o ON o.id = v.offer_id
    LEFT JOIN local_shops s ON s.id = o.shop_id
   WHERE v.source_kind = 'quest' AND v.user_id IS NOT s.owner_id AND ${signedUp('v')}`;

function partyOn(job: JobRow): string[] {
  if (job.party_present === null) return [];
  try {
    const present: unknown = JSON.parse(job.party_present);
    return Array.isArray(present) ? present.filter((id): id is string => typeof id === 'string' && id.startsWith('u_')) : [];
  } catch {
    // A list nobody can read adds nobody. The job itself still counts.
    return [];
  }
}

const keyOf = (part: Part): string => `${part.user_id} ${part.quest_id}`;

function toJob(r: JobRow, finished: ReadonlySet<string>): Job {
  const kg = r.weight_kg !== null && r.weight_kg > 0 ? r.weight_kg : null;
  const deed = deedOf(r.code);
  return {
    questId: r.quest_id,
    month: r.month,
    outcome: r.approved === null ? 'waiting' : r.approved === 1 && r.stands === 1 ? 'passed' : 'refused',
    // A quest a host wrote says what it was by being weighed.
    deed: deed === 'other' && kg !== null ? 'cleanup' : deed,
    kg,
    people: [r.user_id, ...partyOn(r).filter((id) => finished.has(keyOf({ user_id: id, quest_id: r.quest_id })))],
  };
}

const round1 = (n: number): number => Math.round(n * 10) / 10;

function count(jobs: readonly Job[], couponsGiven: number, couponsUsed: number): ResultCounts {
  const passed = jobs.filter((j) => j.outcome === 'passed');
  const weights = passed.flatMap((j) => (j.kg === null ? [] : [j.kg]));
  const deeds = (deed: QuestDeed): number => passed.filter((j) => j.deed === deed).length;
  return {
    sent: jobs.length,
    passed: passed.length,
    refused: jobs.filter((j) => j.outcome === 'refused').length,
    waiting: jobs.filter((j) => j.outcome === 'waiting').length,
    people: new Set(passed.flatMap((j) => j.people)).size,
    deeds: { cup: deeds('cup'), walk: deeds('walk'), cleanup: deeds('cleanup'), other: deeds('other') },
    weightKg: weights.length === 0 ? null : round1(weights.reduce((n, kg) => n + kg, 0)),
    weighed: weights.length,
    couponsGiven,
    couponsUsed,
  };
}

/** Every month from the first to the last, newest first. */
function monthsBetween(first: string, last: string): string[] {
  const [year, month] = last.split('-').map(Number) as [number, number];
  const back = (n: number): string => new Date(Date.UTC(year, month - 1 - n, 1)).toISOString().slice(0, 7);
  const found: string[] = [];
  for (let n = 0; back(n) >= first; n += 1) found.push(back(n));
  return found;
}

interface Counting {
  /** A practice server checks nobody's location; it would otherwise always show nothing. */
  countUnchecked?: boolean;
}

/** The island's quests. Decided once for each quest, not once for each job done on it. */
const islandQuests = (db: DB): ReadonlySet<string> =>
  new Set(rows<{ id: string; lat: number; lng: number }>(db.prepare('SELECT id, lat, lng FROM quests').all())
    .filter(inGuide).map((q) => q.id));

function islandJobs(db: DB, { countUnchecked = false }: Counting): { jobs: Job[]; unchecked: number } {
  const here = islandQuests(db);
  const sent = rows<JobRow>(db.prepare(JOBS).all()).filter((r) => here.has(r.quest_id));
  const checked = sent.filter((r) => countUnchecked || r.fence_enforced === 1);
  const finished = new Set(rows<Part>(db.prepare(FINISHED).all()).map(keyOf));
  return { jobs: checked.map((r) => toJob(r, finished)), unchecked: sent.length - checked.length };
}

/**
 * The coupons those jobs earned. Asked of the jobs and not of each holder's
 * own row: one proof can finish a quest for everybody who stood there, and
 * their coupons count or not with that one job.
 */
function couponsFrom(db: DB, jobs: readonly Job[]): CouponRow[] {
  const earned = new Set(jobs.filter((j) => j.outcome === 'passed')
    .flatMap((j) => j.people.map((id) => keyOf({ user_id: id, quest_id: j.questId }))));
  return rows<CouponRow>(db.prepare(COUPONS).all()).filter((c) => earned.has(keyOf(c)));
}

export interface IslandShopMonth { month: string; shopName: string; given: number; used: number }

/**
 * The same coupons shop by shop, for the team and never for the open page: how
 * one shop is doing is between that shop and the people running this.
 */
export function islandShopMonths(db: DB, how: Counting = {}): IslandShopMonth[] {
  const coupons = couponsFrom(db, islandJobs(db, how).jobs);
  const happened = coupons.flatMap((c) => [c.given, ...(c.used === null ? [] : [c.used])]
    .map((month) => ({ month, shop: c.shop_key, shopName: c.shop_name })));
  return [...new Map(happened.map((h) => [`${h.month} ${h.shop}`, h])).values()]
    .map(({ month, shop, shopName }) => {
      const theirs = coupons.filter((c) => c.shop_key === shop);
      return {
        month, shopName,
        given: theirs.filter((c) => c.given === month).length,
        used: theirs.filter((c) => c.used === month).length,
      };
    })
    .sort((a, b) => b.month.localeCompare(a.month) || b.used - a.used || a.shopName.localeCompare(b.shopName));
}

export function islandResults(
  db: DB,
  { now = new Date(), ...how }: Counting & { now?: Date } = {},
): IslandResults {
  const { jobs, unchecked } = islandJobs(db, how);
  const coupons = couponsFrom(db, jobs);
  const given = coupons.map((c) => c.given);
  const used = coupons.flatMap((c) => (c.used === null ? [] : [c.used]));

  const thisMonth = islandDateKey(now).slice(0, 7);
  const first = [...jobs.map((j) => j.month), ...given, ...used].reduce((a, b) => (b < a ? b : a), thisMonth);
  const inMonth = (list: readonly string[], month: string): number => list.filter((m) => m === month).length;

  return {
    asOf: now.toISOString(),
    total: count(jobs, given.length, used.length),
    months: monthsBetween(first, thisMonth).map((month) => ({
      month, ...count(jobs.filter((j) => j.month === month), inMonth(given, month), inMonth(used, month)),
    })),
    unchecked,
  };
}
