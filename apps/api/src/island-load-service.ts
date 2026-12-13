/**
 * What the island carried, and what came back out.
 *
 * TWO UTILITIES, ONE NUMBER. Koh Sichang's water plant and its rubbish
 * rounds are sized by the same fact - how many people are on the island -
 * and neither of them has that fact in advance today. ChivarGo does, because
 * a check-in is geofenced and a quest is joined before anybody arrives. So
 * these are not new claims; they are the ledger read a second way, the way
 * `crowd-service.ts` already reads it for the hour.
 *
 * WHY THIS IS NOT IN `crowd-service.ts`. That file answers "who is there
 * now" for a screen a traveller is looking at. This answers "what has the
 * island been carrying" for somebody planning a round, which is a different
 * question with a different window and a different audience, and the two
 * would have ended up sharing a window constant that suits neither.
 *
 * WHAT IT REFUSES TO DO.
 *
 *   IT DOES NOT FORECAST. A day-of-week average over a pilot's worth of
 *   check-ins is a number that would be read as a prediction and cannot
 *   carry that weight. The days are returned; whoever plans a round can see
 *   the shape themselves, and a forecast can be built on this once there is
 *   a season of it rather than a fortnight.
 *
 *   A GAP IS A GAP, NOT A ZERO. A day with no check-in is absent from the
 *   list, the same rule `airHistoryFor` follows. Nobody checking in does not
 *   mean nobody came - it means nobody used the app - and a printed zero
 *   would turn a thin record into a claim that the island was empty. That
 *   distinction is the whole reason these figures can be shown to a
 *   municipality at all.
 *
 *   IT COUNTS THE PEOPLE THE APP SIGNED UP, not the demo. `signedUp` is the
 *   same rule the community totals use, so the two cannot drift.
 */

import { islandDateKey } from '@chivago/core';
import { rows, type DB } from './db.ts';
import { awardStands, checkinPlaceId, signedUp } from './ledger-sql.ts';

/** The window these reads cover unless a caller asks for another. */
export const LOAD_WINDOW_DAYS = 30;

/** One island day, as the island's own clock divides them. */
export interface VisitorDay {
  /** `YYYY-MM-DD` in island time. */
  day: string;
  /** Distinct travellers who checked in anywhere that day. */
  travellers: number;
  /** Check-ins recorded. One traveller may check in at several places. */
  checkins: number;
}

export interface VisitorLoad {
  /** The earliest check-in on record, or null when there is none. */
  since: string | null;
  /** Days with at least one check-in, oldest first. */
  days: VisitorDay[];
}

/**
 * Travellers per island day.
 *
 * Grouped in JS rather than SQL because the day boundary is the island's and
 * SQLite does not know where Koh Sichang is - the same reason, and the same
 * shape, as `airHistoryFor`. A traveller whose phone is still on Berlin time
 * must land on the island's day, not their device's.
 */
export function visitorDaysFor(db: DB, now = new Date(), days = LOAD_WINDOW_DAYS): VisitorLoad {
  const from = new Date(now.getTime() - days * 86_400_000).toISOString();
  const seen = rows<{ occurred_at: string; user_id: string }>(
    db.prepare(
      `SELECT l.occurred_at AS occurred_at, l.user_id AS user_id
         FROM ledger l
        WHERE l.kind = 'checkin' AND l.occurred_at >= ? AND l.occurred_at <= ?
          AND ${signedUp('l')}
        ORDER BY l.occurred_at`,
    ).all(from, now.toISOString()),
  );
  const first = rows<{ occurred_at: string | null }>(
    db.prepare(
      `SELECT MIN(l.occurred_at) AS occurred_at FROM ledger l
        WHERE l.kind = 'checkin' AND ${signedUp('l')}`,
    ).all(),
  )[0]?.occurred_at ?? null;

  const byDay = new Map<string, { people: Set<string>; checkins: number }>();
  for (const row of seen) {
    const day = islandDateKey(new Date(row.occurred_at));
    let bucket = byDay.get(day);
    if (!bucket) {
      bucket = { people: new Set(), checkins: 0 };
      byDay.set(day, bucket);
    }
    bucket.people.add(row.user_id);
    bucket.checkins += 1;
  }
  const out = [...byDay.entries()]
    .map(([day, b]) => ({ day, travellers: b.people.size, checkins: b.checkins }))
    .sort((a, b) => a.day.localeCompare(b.day));
  return { since: first, days: out };
}

/** How many people one place carried over the window. */
export interface PlacePressure {
  placeId: string;
  /** Distinct travellers. One person who came back twice is one person. */
  travellers: number;
  checkins: number;
}

export interface VisitorPressure {
  /** Island day the window opens on. */
  fromDay: string;
  /** Island day it closes on. */
  toDay: string;
  /** Busiest first. Places nobody checked in at are absent, not zero. */
  places: PlacePressure[];
}

/**
 * Where the people were, over the window.
 *
 * THIS IS THE BIN QUESTION, ANSWERED SIDEWAYS. Nobody has surveyed the
 * island's bins and there is no detector anywhere that can see one, so
 * "which bins matter" cannot be answered directly. Visitor pressure per
 * place is the proxy that is already recorded: it says where the pressure
 * falls, which is where a bin earns its emptying. It is a proxy and the name
 * says so - this counts arrivals, not rubbish.
 */
export function visitorsByPlaceFor(
  db: DB,
  now = new Date(),
  days = LOAD_WINDOW_DAYS,
): VisitorPressure {
  const from = new Date(now.getTime() - days * 86_400_000);
  const found = rows<{ place_id: string; travellers: number; checkins: number }>(
    db.prepare(
      `SELECT ${checkinPlaceId('l')} AS place_id,
              COUNT(DISTINCT l.user_id) AS travellers,
              COUNT(*) AS checkins
         FROM ledger l
        WHERE l.kind = 'checkin' AND l.occurred_at >= ? AND l.occurred_at <= ?
          AND ${signedUp('l')}
        GROUP BY place_id`,
    ).all(from.toISOString(), now.toISOString()),
  );
  return {
    fromDay: islandDateKey(from),
    toDay: islandDateKey(now),
    places: found
      .filter((r) => r.place_id !== '')
      .map((r) => ({ placeId: r.place_id, travellers: r.travellers, checkins: r.checkins }))
      .sort((a, b) => b.travellers - a.travellers || a.placeId.localeCompare(b.placeId)),
  };
}

/** One place work was approved at, and what it weighed. */
export interface WasteSite {
  questId: string;
  code: string;
  name: { en: string; th: string };
  lat: number;
  lng: number;
  /** Completions a host approved, whose award still stands. */
  approved: number;
  /** Distinct people. The figure a report calls `distinct_participants`. */
  participants: number;
  /** Kilograms from approved proofs that carried a weight. */
  weightKg: number;
  /** How many of those approved proofs carried a weight at all. */
  weighed: number;
}

export interface WasteCollected {
  year: number;
  /** Every site's kilograms, added up. */
  totalKg: number;
  /**
   * Approved completions whose proof carried no weight.
   *
   * REPORTED AT THE TOP, NOT BURIED. The kilogram total is only as good as
   * the share of work that was weighed, and a municipality asked to plan
   * rounds on it is entitled to see the denominator. A total of 14 kg over
   * three weighed hand-ins out of forty is a different fact from 14 kg over
   * forty, and the only honest way to show the first is to print both.
   */
  unweighed: number;
  /** Heaviest first. */
  sites: WasteSite[];
}

const round1 = (n: number): number => Math.round(n * 10) / 10;

/**
 * What came back out, by the place it was handed in.
 *
 * THE SAME ROWS THE ESG REPORT READS, deliberately: a host approved the
 * submission (`verified_at`, which also dates it), the award was not taken
 * back (`awardStands`), and the account is one the app signed up
 * (`signedUp`). If this and the community total ever disagree, one of them
 * has a bug - which is the point of reading them the same way.
 *
 * Aggregated in JS from per-completion rows, the shape `communityActuals`
 * uses, so the weight subquery stays the simple per-person one rather than a
 * correlated subquery inside an aggregate.
 */
export function wasteByQuestFor(db: DB, year: number): WasteCollected {
  const done = rows<{
    quest_id: string; user_id: string; code: string;
    name_en: string; name_th: string; lat: number; lng: number;
    kg: number; weighed: number;
  }>(
    db.prepare(
      `SELECT qp.quest_id AS quest_id, qp.user_id AS user_id,
              q.code AS code, q.name_en AS name_en, q.name_th AS name_th,
              q.lat AS lat, q.lng AS lng,
              (SELECT COALESCE(SUM(p.weight_kg), 0) FROM proofs p
                WHERE p.quest_id = qp.quest_id AND p.user_id = qp.user_id
                  AND p.approved = 1) AS kg,
              (SELECT COUNT(p.weight_kg) FROM proofs p
                WHERE p.quest_id = qp.quest_id AND p.user_id = qp.user_id
                  AND p.approved = 1) AS weighed
         FROM quest_progress qp
         JOIN quests q ON q.id = qp.quest_id
        WHERE qp.verified_at IS NOT NULL
          AND qp.verified_at >= ? AND qp.verified_at < ?
          AND ${awardStands('qp')}
          AND ${signedUp('qp')}`,
    ).all(`${year}-01-01T00:00:00.000Z`, `${year + 1}-01-01T00:00:00.000Z`),
  );

  const byQuest = new Map<string, WasteSite & { people: Set<string> }>();
  let unweighed = 0;
  for (const row of done) {
    if (row.weighed === 0) unweighed += 1;
    let site = byQuest.get(row.quest_id);
    if (!site) {
      site = {
        questId: row.quest_id,
        code: row.code,
        name: { en: row.name_en, th: row.name_th },
        lat: row.lat,
        lng: row.lng,
        approved: 0,
        participants: 0,
        weightKg: 0,
        weighed: 0,
        people: new Set(),
      };
      byQuest.set(row.quest_id, site);
    }
    site.approved += 1;
    site.weightKg += row.kg;
    site.weighed += row.weighed;
    site.people.add(row.user_id);
  }

  const sites = [...byQuest.values()]
    .map(({ people, ...site }) => ({
      ...site,
      participants: people.size,
      weightKg: round1(site.weightKg),
    }))
    .sort((a, b) => b.weightKg - a.weightKg
      || b.approved - a.approved
      || a.code.localeCompare(b.code));

  return {
    year,
    totalKg: round1(sites.reduce((n, s) => n + s.weightKg, 0)),
    unweighed,
    sites,
  };
}
