/**
 * Read models. Turns database rows into the shapes @chivago/core declares.
 *
 * Kept separate from the services so the write paths (points, quest stages)
 * stay small and auditable, and the read paths can be optimised freely.
 */

import type {
  CommunityMetric,
  ImpactStat,
  Offer,
  Place,
  PlacePhoto,
  Quest,
  ScoredPlace,
  ShieldService,
  WellnessProfile,
} from '@chivago/core';
import { ACTIVE_QUEST_CODES, computeHealthyScore, daysSinceCheckin, EMPTY_PROFILE, isBookingLink, islandYearStart, questIsOn, RETIRED_CODE_PREFIX } from '@chivago/core';
import type { AirStation } from '@chivago/core';
import { inThree } from './chinese.ts';
import { row, rows, type DB } from './db.ts';
import { awardStands } from './ledger-sql.ts';
import { getAir, type AirReading } from './air.ts';
import { cachedPlaceList } from './place-list-cache.ts';
import { checkinsLastHour, lastCheckins } from './crowd-service.ts';
import { summariesFor } from './place-review-service.ts';
import { communityTreesPlanted, treeImpactForUser } from './tree-impact-service.ts';

interface PlaceRow {
  id: string; name_en: string; name_th: string; short: string; layer: string;
  lat: number; lng: number; meta: string; blurb_en: string; blurb_th: string;
  province: string | null;
  tags: string; photo_url: string | null;
  photo_credit: string | null; photo_licence: string | null; photo_source: string | null;
  photo_kind: string | null; photo_backdrop: string | null;
  safety_label_en: string; safety_label_th: string;
  crowd_density: number; aqi: number; safety_index: number; walkability: number;
  air_station: string | null;
  booking_url: string | null;
}

/*
  What the two newest photograph columns are allowed to say (#169).

  Every other column in this row was written by the seed. These two can also
  have been typed by hand - the project edits place rows on production with
  SQL, and the whole point of the columns is that somebody can mark a picture
  as a logo without a deploy. So they are checked here, at the boundary,
  rather than trusted because they came from our own database.

  An unreadable value is DROPPED, never passed on and never guessed at. The
  screen's defaults are the safe ones: no `kind` means it is treated as a
  photograph, and no `backdrop` means the frame stays the neutral grey. A
  wrong `kind` would credit a business's logo to a photographer who does not
  exist; a wrong `backdrop` would paint the frame whatever the string
  happened to be.
*/
const PHOTO_KINDS = ['photo', 'logo'] as const;
const photoKind = (value: string | null): PlacePhoto['kind'] =>
  ((PHOTO_KINDS as readonly string[]).includes(value ?? '') ? value as PlacePhoto['kind'] : undefined);

/*
  Six digits, because that is what the type says the seed writes (`#rrggbb`)
  and what every value in it is. Three-digit hex is valid CSS and is still
  refused: accepting a shorthand nobody writes would widen what this column
  may contain for no reader that needs it, and the cost of refusing is the
  neutral grey rather than a wrong colour.
*/
const HEX6 = /^#[0-9a-fA-F]{6}$/;
const photoBackdrop = (value: string | null): string | undefined =>
  (value !== null && HEX6.test(value) ? value : undefined);

const toPlace = (r: PlaceRow): Place & { safetyLabel: { en: string; th: string } } => ({
  id: r.id,
  name: inThree(r.name_en, r.name_th),
  short: r.short,
  layer: r.layer as Place['layer'],
  // Null only for a row written before the column existed. Surat Thani is the
  // pilot, so it is the honest fallback rather than an empty string.
  province: r.province ?? 'TH-84',
  lat: r.lat,
  lng: r.lng,
  meta: r.meta,
  blurb: inThree(r.blurb_en, r.blurb_th),
  tags: JSON.parse(r.tags) as string[],
  // A photograph is only usable with its credit, so the whole record is
  // present or the whole record is null. Half of one is not shippable.
  photo: r.photo_url && r.photo_credit
    ? {
      url: r.photo_url,
      credit: r.photo_credit,
      licence: r.photo_licence ?? 'Unknown',
      sourceUrl: r.photo_source,
      kind: photoKind(r.photo_kind),
      backdrop: photoBackdrop(r.photo_backdrop),
    }
    : null,
  metrics: {
    crowdDensity: r.crowd_density,
    aqi: r.aqi,
    safetyIndex: r.safety_index,
    walkability: r.walkability,
  },
  airStation: r.air_station ? (JSON.parse(r.air_station) as AirStation) : null,
  // A row edited by hand must not hand a phone a link it should not open.
  bookingUrl: isBookingLink(r.booking_url) ? r.booking_url : null,
  safetyLabel: { en: r.safety_label_en, th: r.safety_label_th },
});

interface ProfileRow {
  purposes: string;
  activity: string | null;
  watch: string;
  completed_at: string | null;
}

export function getProfile(db: DB, userId: string): WellnessProfile {
  const r = row<ProfileRow>(
    db
      .prepare('SELECT purposes, activity, watch, completed_at FROM profiles WHERE user_id = ?')
      .get(userId),
  );
  if (!r) return EMPTY_PROFILE;
  return {
    purposes: JSON.parse(r.purposes) as WellnessProfile['purposes'],
    activity: r.activity as WellnessProfile['activity'],
    watch: JSON.parse(r.watch) as WellnessProfile['watch'],
    completedAt: r.completed_at,
  };
}

export interface Bbox {
  minLat: number; maxLat: number; minLng: number; maxLng: number;
}

/**
 * Places with LIVE scores.
 *
 * The AQI stored on the row is only a fallback: each place's air is refreshed
 * from the per-coordinate feed, and the score is then computed against the
 * caller's own profile weighting. Two users can see different numbers for the
 * same place - that is the point of a personalised wellness score - and the
 * breakdown returned alongside says exactly why.
 */
/** Test seams for the place list. Production passes nothing. */
export interface PlaceListOptions {
  now?: number;
  /** The air reader. Tests count its calls and keep it off the network. */
  air?: typeof getAir;
}

interface PlaceBase {
  place: ReturnType<typeof toPlace>;
  air: AirReading;
  /** When anybody last checked in here, or null. A minute old at most, and it is told in days. */
  lastCheckinAt: string | null;
}

/**
 * Every visible place with the air over it: the half of the list that is the
 * same for every traveller, so it is built once a minute (place-list-cache.ts).
 */
function placeListBase(db: DB, now: number, air: typeof getAir): Promise<PlaceBase[]> {
  return cachedPlaceList(db, now, async () => {
    const placeRows = rows<PlaceRow>(db.prepare('SELECT * FROM places WHERE admin_hidden_at IS NULL').all());
    const last = lastCheckins(db, new Date(now));
    // Air lookups run concurrently; the air cache keeps this to one upstream
    // call per ~1.1 km grid cell, so a full island read is a couple of requests.
    return Promise.all(placeRows.map(async (r) => {
      const place = toPlace(r);
      return {
        place,
        air: await air(db, place.lat, place.lng, place.metrics.aqi, undefined, place.airStation),
        lastCheckinAt: last.get(place.id) ?? null,
      };
    }));
  });
}

/** BETWEEN, as the query had it: both bounds inclusive. */
const inBbox = (b: Bbox) => (p: { lat: number; lng: number }): boolean =>
  p.lat >= b.minLat && p.lat <= b.maxLat && p.lng >= b.minLng && p.lng <= b.maxLng;

export async function listScoredPlaces(
  db: DB,
  userId: string,
  bbox?: Bbox,
  opts: PlaceListOptions = {},
): Promise<ScoredPlace[]> {
  const now = opts.now ?? Date.now();
  const all = await placeListBase(db, now, opts.air ?? getAir);
  const base = bbox ? all.filter((b) => inBbox(bbox)(b.place)) : all;

  // Read on every request: these are personal or live.
  const profile = getProfile(db, userId);
  // One grouped query for every place on screen. A per-place lookup would
  // turn a map pan into one round trip per pin.
  const reviews = summariesFor(db, base.map((b) => b.place.id));
  // And one for who is there now, from the ledger.
  const crowds = checkinsLastHour(db, base.map((b) => b.place.id));

  return base.map(({ place, air, lastCheckinAt }) => {
    const crowd = crowds.get(place.id)!;
    const metrics = { ...place.metrics, aqi: air.aqi };
    const breakdown = computeHealthyScore(metrics, {
      profile,
      // The crowd figure is the seed's own estimate. It was scored as
      // 'live' - the default - for the whole life of this file, which was
      // a lie the score told about itself. Labelled, the score discounts
      // it, and the live count sits beside it as its own fact.
      provenance: { aqi: air.provenance, crowdDensity: 'estimated' },
      safetyPhrase: place.safetyLabel.en,
    });
    return {
      ...place,
      metrics,
      readings: {
        aqi: {
          value: air.aqi,
          provenance: air.provenance,
          observedAt: air.observedAt,
          source: air.source,
        },
        crowdDensity: {
          value: metrics.crowdDensity,
          provenance: 'estimated',
          observedAt: new Date().toISOString(),
          source: 'Seeded estimate - nobody counted it',
        },
      },
      // The hour is counted live, so somebody who has just checked in is not
      // told for the rest of the minute that nobody has.
      crowd: { ...crowd, daysSinceCheckin: crowd.checkinsLastHour > 0 ? 0 : daysSinceCheckin(lastCheckinAt, new Date(now)) },
      healthyScore: breakdown.total,
      breakdown,
      reviews: reviews.get(place.id)!,
    } as ScoredPlace;
  });
}

export async function getScoredPlace(
  db: DB,
  userId: string,
  placeId: string,
  opts: PlaceListOptions = {},
): Promise<ScoredPlace | null> {
  const found = row<PlaceRow>(db.prepare('SELECT * FROM places WHERE id = ? AND admin_hidden_at IS NULL').get(placeId));
  if (!found) return null;
  const all = await listScoredPlaces(db, userId, undefined, opts);
  return all.find((p) => p.id === placeId) ?? null;
}

interface QuestRow {
  id: string; code: string; name_en: string; name_th: string;
  where_label: string; where_label_th: string | null;
  duration: string; duration_th: string | null; reward_points: number; reward_exp: number | null; reward_currency: string; kind: string;
  lat: number; lng: number;
  geofence_radius_m: number; host_id: string; host_name: string; host_type: string;
  hq_status: string | null; starts_at: string | null; ends_at: string | null; seats: number | null; taken: number | null;
  about_en: string | null; about_th: string | null;
}

const toQuest = (r: QuestRow): Quest => ({
  id: r.id,
  code: r.code,
  name: inThree(r.name_en, r.name_th),
  where: inThree(r.where_label, r.where_label_th ?? r.where_label),
  duration: inThree(r.duration, r.duration_th ?? r.duration),
  rewardPoints: r.reward_points,
  rewardExp: r.reward_exp ?? undefined,
  rewardCurrency: r.reward_currency as Quest['rewardCurrency'],
  host: { id: r.host_id, name: r.host_name, type: r.host_type as Quest['host']['type'] },
  kind: r.kind as Quest['kind'],
  lat: r.lat,
  lng: r.lng,
  geofenceRadiusM: r.geofence_radius_m,
  ...(r.about_en && r.about_th ? { about: { en: r.about_en, th: r.about_th } } : {}),
  ...(r.hq_status !== null ? {
    event: {
      startsAt: r.starts_at!, endsAt: r.ends_at!, seats: r.seats!, taken: r.taken!, closed: r.hq_status === 'closed',
    },
  } : {}),
});

const QUEST_SELECT = `
  SELECT q.id, q.code, q.name_en, q.name_th, q.where_label, q.where_label_th, q.duration, q.duration_th, q.reward_points,
         q.reward_exp, q.reward_currency,
         q.kind, q.lat, q.lng, q.geofence_radius_m,
         h.id AS host_id, h.name AS host_name, h.type AS host_type,
         hq.status AS hq_status, hq.starts_at, hq.ends_at, hq.seats, hq.about_en, hq.about_th,
         (SELECT COUNT(*) FROM quest_progress qp WHERE hq.id IS NOT NULL AND qp.quest_id = hq.id) AS taken
  FROM quests q JOIN hosts h ON h.id = q.host_id LEFT JOIN host_quests hq ON hq.id = q.id`;

/**
 * Which quests the app publishes.
 *
 * THE RULE the pilot wants: only the five verified Ko Sichang field-trial
 * quests, so a stale database cannot put a retired quest back on a traveller's
 * screen. `ACTIVE_QUEST_CODES` in the seed is where that list lives.
 *
 * THE HOLE THAT RULE HAD, found on 14 November 2026. Written as a bare
 * allow-list, it hides everything it was not told about - and the live
 * database holds quests this repository's seed has never listed, Samui and the
 * campuses among them. Worse, the five SG rows are not in the live database
 * yet: content reaches a Durable Object only when an operator runs
 * `POST /internal/open-area`. Asked against production, the allow-list alone
 * published **0 of 16 quests**, a week before the finals.
 *
 * So the rule stands and gains one clause: IT MAY NOT PUBLISH NOTHING. When
 * this database has none of the active set in it, the replacements have not
 * arrived, and what is on the island is still the island's. Those are
 * published instead - minus anything explicitly retired, which
 * `retireSupersededQuests` marks in the code itself when it hands a code over.
 *
 * The fallback heals by itself: the moment the active set lands, the first
 * clause takes over again, in the same transaction that retired what it
 * replaced. Nobody has to remember to turn anything off.
 */
const ACTIVE_QUEST_WHERE = `q.code IN (${ACTIVE_QUEST_CODES.map((c) => `'${c}'`).join(',')})`;
const NOT_RETIRED_WHERE = `q.code NOT LIKE '${RETIRED_CODE_PREFIX}%'`;

/**
 * The clause to publish by, decided per call against this database.
 *
 * One `LIMIT 1` on a UNIQUE column, which is the cheapest question SQLite can
 * be asked, and the alternative is an app that shows an empty list and gives
 * nobody a reason why.
 */
function publishedWhere(db: DB): string {
  const hasActive = db.prepare(`SELECT 1 FROM quests q WHERE ${ACTIVE_QUEST_WHERE} LIMIT 1`).get();
  return hasActive ? ACTIVE_QUEST_WHERE : NOT_RETIRED_WHERE;
}

/**
 * Every published quest, seeded and written alike.
 *
 * A host's activity is published by its own approval, not by the seed's
 * list, so it is asked a different question: is it on, and is it not over. It
 * stays on the list of whoever is in it, because that is how they get back to
 * it to send their proof. `everyHostQuest` is the console's: a report names an
 * activity that is over.
 */
export function listQuests(
  db: DB, filter?: 'today' | 'weekend', opts: { userId?: string; now?: Date; everyHostQuest?: boolean } = {},
): Quest[] {
  const where = `(
    (hq.id IS NULL AND ${publishedWhere(db)})
    OR (hq.status = 'published' AND hq.ends_at > ?)
    ${opts.everyHostQuest ? 'OR hq.id IS NOT NULL' : ''}
    OR (hq.status IN ('published', 'closed')
        AND EXISTS (SELECT 1 FROM quest_progress mine WHERE mine.quest_id = q.id AND mine.user_id = ?))
  )`;
  const now = opts.now ?? new Date();
  const args = [now.toISOString(), opts.userId ?? ''];
  const quests = rows<QuestRow>(db.prepare(`${QUEST_SELECT} WHERE ${where} ORDER BY q.reward_points DESC`).all(...args)).map(toQuest);
  return filter ? quests.filter((q) => questIsOn(q, filter, now)) : quests;
}

export function getQuest(db: DB, questId: string): Quest | null {
  const found = row<QuestRow>(
    db.prepare(
      `${QUEST_SELECT} WHERE q.id = ? AND (hq.id IS NOT NULL OR ${publishedWhere(db)})`,
    ).get(questId),
  );
  return found ? toQuest(found) : null;
}

interface OfferRow {
  id: string; category: string; name: string; merchant: string; merchant_short: string;
  cost_points: number; value_thb: number | null; currency: string;
  image_url: string | null; available: number; example?: number;
  shop_id?: string | null; shop_active?: number | null;
}

/**
 * Every offer, with a shop's reward counted as available only while its shop
 * is online - a reward is the shop's promise, and an offline shop is not at
 * the counter to keep it.
 */
function allOffers(db: DB): Offer[] {
  const offerRows = rows<OfferRow>(
    db.prepare(
      `SELECT o.*, s.active AS shop_active FROM offers o
         LEFT JOIN local_shops s ON s.id = o.shop_id
        ORDER BY o.cost_points ASC`,
    ).all(),
  );
  return offerRows.map((r) => ({
    id: r.id,
    category: r.category,
    name: r.name,
    merchant: r.merchant,
    merchantShort: r.merchant_short,
    costPoints: r.cost_points,
    valueTHB: r.value_thb ?? null,
    currency: r.currency as Offer['currency'],
    imageUrl: r.image_url,
    available: r.available === 1 && (!r.shop_id || r.shop_active === 1),
    ...(r.example === 1 ? { example: true } : {}),
    ...(r.shop_id ? { shopId: r.shop_id } : {}),
  }));
}

/**
 * The market. A partner offer that is switched off stays listed, greyed, as
 * it always has; a SHOP's reward that is switched off or whose shop is offline
 * is left out, because the shop took it down and the owner's own panel is
 * where it still lives.
 */
export function listOffers(db: DB): Offer[] {
  return allOffers(db).filter((o) => !o.shopId || o.available);
}

export function getOffer(db: DB, offerId: string): Offer | null {
  // From every offer, so a reward taken down answers UNAVAILABLE, not 404.
  return allOffers(db).find((o) => o.id === offerId) ?? null;
}

/**
 * Personal impact, summed from VERIFIED quests only.
 *
 * The prototype hard-codes 11.4 kg / 34 / 9.5 hr / 6. Deriving them means the
 * number on the impact screen and the number in the ESG report come from the
 * same rows - which is the whole claim the screen is making.
 */
export function getPersonalImpact(db: DB, userId: string): ImpactStat[] {
  const totals = row<{ waste_kg: number; quests_verified: number }>(
    db
      .prepare(
        `SELECT
           COALESCE(SUM(p.weight_kg), 0)   AS waste_kg,
           COUNT(DISTINCT qp.quest_id)     AS quests_verified
         FROM quest_progress qp
         LEFT JOIN proofs p
           ON p.quest_id = qp.quest_id AND p.user_id = qp.user_id AND p.approved = 1
         WHERE qp.user_id = ? AND qp.stage = 'complete'`,
      )
      .get(userId),
  ) ?? { waste_kg: 0, quests_verified: 0 };

  // Volunteer hours still come from quest metadata in the pilot. A planted
  // tree cannot be inferred from a quest code; it needs partner evidence.
  const detail = rows<{ duration: string }>(
    db
      .prepare(
          `SELECT q.duration FROM quest_progress qp
         JOIN quests q ON q.id = qp.quest_id
         WHERE qp.user_id = ? AND qp.stage = 'complete'`,
      )
      .all(userId),
  );

  const hours = detail.reduce((acc, q) => acc + parseDurationHours(q.duration), 0);
  const treesPlanted = treeImpactForUser(db, userId).planted;

  return [
    { key: 'wasteCollected', label: { en: 'Waste collected', th: 'ขยะที่เก็บได้', zh: '收集的垃圾' }, value: round1(totals.waste_kg), unit: 'kg' },
    { key: 'treesPlanted', label: { en: 'Trees planted', th: 'ต้นไม้ที่ปลูก', zh: '种下的树' }, value: treesPlanted, unit: '' },
    { key: 'volunteerTime', label: { en: 'Volunteer time', th: 'เวลาอาสาสมัคร', zh: '志愿服务时长' }, value: round1(hours), unit: 'hr' },
    { key: 'questsVerified', label: { en: 'Quests verified', th: 'ภารกิจที่ผ่านการตรวจ', zh: '已核实的任务' }, value: totals.quests_verified, unit: '' },
  ];
}

const round1 = (n: number): number => Math.round(n * 10) / 10;

/**
 * "45 min" / "2 hr" / "90 min" / "Daily" -> hours.
 *
 * Reads the ENGLISH duration, always, and the query above selects that column
 * by name rather than whatever the reader's language is. This number becomes
 * volunteer hours in an ESG report; a Thai numeral or unit would parse as zero
 * and quietly shrink a figure somebody signs.
 */
function parseDurationHours(duration: string): number {
  const min = /(\d+(?:\.\d+)?)\s*min/i.exec(duration);
  if (min) return Number(min[1]) / 60;
  const hr = /(\d+(?:\.\d+)?)\s*hr/i.exec(duration);
  if (hr) return Number(hr[1]);
  return 0;
}

/**
 * A person the app itself signed up. Every real account is created as `u_…`
 * (account-service.ts, user-account-service.ts); the demo scripts insert fixed
 * ids such as `demo-user` and `showcase-demo`, whose seeded approvals are not
 * work anybody did and must not reach a community total.
 */
const signedUp = (alias: string): string => `${alias}.user_id LIKE 'u\\_%' ESCAPE '\\'`;

/**
 * The year's community actuals, counted from approvals that stand.
 *
 * The same rows the ESG report reads: a host approved the submission
 * (`verified_at`, which also dates it), and its award was not taken back
 * (`awardStands`). Kilograms are the approved proofs' own weights, hours the
 * quest's stated duration - the rule `getPersonalImpact` uses - and an
 * activity is one approved completion.
 */
function communityActuals(db: DB, year: number): Record<string, number> {
  const done = rows<{ user_id: string; duration: string; kg: number }>(
    db.prepare(
      `SELECT qp.user_id AS user_id, q.duration AS duration,
              (SELECT COALESCE(SUM(p.weight_kg), 0) FROM proofs p
                WHERE p.quest_id = qp.quest_id AND p.user_id = qp.user_id AND p.approved = 1) AS kg
         FROM quest_progress qp
         JOIN quests q ON q.id = qp.quest_id
        WHERE qp.verified_at IS NOT NULL
          AND qp.verified_at >= ? AND qp.verified_at < ?
          AND ${awardStands('qp')}
          AND ${signedUp('qp')}`,
    ).all(islandYearStart(year), islandYearStart(year + 1)),
  );
  return {
    wasteCollected: round1(done.reduce((n, d) => n + d.kg, 0)),
    volunteerHours: round1(done.reduce((n, d) => n + parseDurationHours(d.duration), 0)),
    participants: new Set(done.map((d) => d.user_id)).size,
    activities: done.length,
    // Trees need partner evidence; a quest code cannot plant one.
    treesPlanted: communityTreesPlanted(db, year),
  };
}

/**
 * Community totals with their targets. The UI computes actual/target itself.
 *
 * ONLY THE TARGET AND THE LABEL COME FROM `community_metrics`. Its `actual`
 * column held the design's placeholders (2,500 kg, 1,200 hours, 500 people,
 * 20 activities) and the app showed them as achievements. Every actual is now
 * counted, and a metric nothing counts reads zero rather than a stored guess.
 *
 * A TARGET STANDS UNTIL A NEWER ONE REPLACES IT. There is one row a figure,
 * stamped with the year it was set in. Asking for that year exactly left the
 * block blank from 1 January 2027, in the middle of the pilot, until somebody
 * remembered to write new rows. Only the target carries over: each year's
 * actuals are its own. A year before the first target still has no figures.
 */
export function getCommunityImpact(db: DB, year: number): CommunityMetric[] {
  const metrics = db
    .prepare('SELECT key, label_en, label_th, target, unit FROM community_metrics WHERE year <= ?')
    .all(year) as
    { key: string; label_en: string; label_th: string; target: number; unit: string }[];
  if (metrics.length === 0) return [];
  const actual = communityActuals(db, year);
  return metrics.map((r) => ({
    key: r.key,
    label: { en: r.label_en, th: r.label_th },
    actual: actual[r.key] ?? 0,
    target: r.target,
    unit: r.unit,
  }));
}

/**
 * What keeps a traveller safe here today, and what does not exist yet.
 *
 * ONLY WHAT SOMETHING IN THIS PRODUCT DOES IS `on` OR `ready`. This list said an
 * interpreter was on call and that payment QR codes had been verified, and
 * nothing did either. It also said a position was shared during an SOS, on a
 * screen whose SOS button has been a simulation since October 2026: the day
 * that button sends for real, `tracking` goes back to counting the contacts it
 * would reach. Until a line is true, it is `off`.
 */
export function getShield(): ShieldService[] {
  return [
    {
      key: 'tracking',
      label: { en: 'Live Tracking', th: 'ติดตามตำแหน่งสด', zh: '实时位置追踪' },
      note: {
        en: 'This app cannot send a real SOS yet: its SOS button is a simulation',
        th: 'แอปนี้ยังส่ง SOS จริงไม่ได้ ปุ่ม SOS เป็นการจำลอง',
        zh: '本应用暂时无法发送真实 SOS：SOS 按钮仅为演示',
      },
      state: 'off',
    },
    {
      key: 'safePath',
      label: { en: 'Safe Path', th: 'เส้นทางปลอดภัย', zh: '安全路线' },
      note: {
        en: 'On Ko Sichang, night routes keep to roads with houses nearby; street lights are not surveyed yet',
        th: 'บนเกาะสีชัง เส้นทางกลางคืนเลือกถนนที่มีบ้านคน ส่วนไฟถนนยังไม่ได้สำรวจ',
        zh: '在锡昌岛，夜间路线优先走有住家的道路；路灯尚未实地调查',
      },
      state: 'on',
    },
    {
      key: 'antiScam',
      label: { en: 'Anti-Scam', th: 'ป้องกันการหลอกลวง', zh: '防诈骗' },
      note: {
        en: 'ChivarGo does not check payment QR codes yet. Before you pay, check the name your bank shows',
        th: 'ChivarGo ยังไม่ตรวจ QR รับเงิน ก่อนโอนให้ดูชื่อผู้รับที่แอปธนาคารแสดง',
        zh: 'ChivarGo 暂不核验收款二维码。付款前请核对银行显示的收款人姓名',
      },
      state: 'off',
    },
    {
      key: 'emergency',
      label: { en: 'Emergency Assistance', th: 'ความช่วยเหลือฉุกเฉิน', zh: '紧急援助' },
      note: {
        en: 'Call 1669 yourself: ChivarGo cannot send an ambulance',
        th: 'โทร 1669 ด้วยตนเอง เพราะ ChivarGo ส่งรถพยาบาลไม่ได้',
        zh: '请自行拨打 1669：ChivarGo 无法派出救护车',
      },
      state: 'ready',
    },
    {
      key: 'language',
      label: { en: 'Language Help', th: 'ช่วยเหลือด้านภาษา', zh: '语言帮助' },
      note: {
        en: 'No interpreter yet. The app itself is in Thai, English and Chinese',
        th: 'ยังไม่มีล่าม ตัวแอปเลือกใช้ได้ 3 ภาษา: ไทย อังกฤษ จีน',
        zh: '暂无口译员。应用本身支持泰语、英语和中文',
      },
      state: 'off',
    },
  ];
}
