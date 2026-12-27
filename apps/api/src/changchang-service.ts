/**
 * Your own ChangChang, read out of the ledger.
 *
 * NOTHING IS STORED. The stage and the shelf are worked out from check-ins,
 * measured walks and approved quests that are already rows in `ledger`, for
 * the reason `companionsFor` gives: a second record of one fact eventually
 * disagrees with the first. A row that was taken back stops counting here on
 * the next read, because every query asks `notReversed`.
 *
 * KOH SICHANG ONLY. `habitatEvidenceFor` counts the whole country, which is
 * right for the animals and wrong for a creature whose fourth stage is called
 * "knows the island": a quest on Samui must not teach anybody Koh Sichang.
 *
 * `+l.kind` IS NOT A TYPO. The plus keeps SQLite off the index on `kind`, which
 * would read everybody's rows to find one traveller's. A test holds the plan.
 */

import {
  AREAS, changChangRoom, inArea, islandDateKey, keepsakeForQuest, metresBetween,
  type ChangChangKeepsake, type ChangChangRoom, type LayerKey, type Localised,
} from '@chivago/core';
import { inThree } from './chinese.ts';
import { rows, type DB } from './db.ts';
import { notReversed } from './ledger-sql.ts';
import { underOurName } from './product-name.ts';

const SICHANG = AREAS.find((area) => area.key === 'koh-sichang')!;

/**
 * How close a quest has to stand to a place to share its habitat.
 *
 * Seeded quests sit exactly on their place, but a pin moved in the console
 * moves one row and not the other.
 */
const SAME_SITE_M = 150;

/**
 * The six stretches of Tham Phang shoreline, by the ids `seed.ts` gives them.
 *
 * They are beach work whatever stands nearest. Asking the map instead counted
 * one stretch as the beach and the other five as nowhere, because one pin
 * happens to be close to a place.
 */
const SHORE_QUEST = /^q-sg-shore-/;

interface PlaceRow { id: string; name_en: string; name_th: string; layer: string; lat: number; lng: number }
interface QuestRow { id: string; name_en: string; name_th: string; lat: number; lng: number; host: string; occurred_at: string }

const nameOf = (r: { name_en: string; name_th: string }): Localised => inThree(r.name_en, r.name_th);

const islandPlaces = (db: DB): Map<string, PlaceRow> => new Map(
  rows<PlaceRow>(db.prepare('SELECT id, name_en, name_th, layer, lat, lng FROM places').all())
    .filter((p) => inArea(SICHANG, p))
    .map((p) => [p.id, p]),
);

/** `checkin:<place>:user:<user>:<day>` rows, oldest first, on the island. */
function visitsOf(db: DB, userId: string, places: ReadonlyMap<string, PlaceRow>) {
  return rows<{ source_ref: string }>(db.prepare(
    `SELECT l.source_ref FROM ledger l
      WHERE l.user_id = ? AND +l.kind = 'checkin' AND ${notReversed('l')}
      ORDER BY l.occurred_at, l.source_ref`,
  ).all(userId)).flatMap((r) => {
    const place = places.get(r.source_ref.split(':')[1] ?? '');
    return place ? [{ place, on: r.source_ref.slice(-10) }] : [];
  });
}

/** `walk:<from>:<to>:user:<user>:<day>` rows with BOTH ends on the island. */
function walksOf(db: DB, userId: string, places: ReadonlyMap<string, PlaceRow>) {
  return rows<{ source_ref: string }>(db.prepare(
    `SELECT l.source_ref FROM ledger l
      WHERE l.user_id = ? AND +l.kind = 'walk' AND ${notReversed('l')}
      ORDER BY l.occurred_at, l.source_ref`,
  ).all(userId)).flatMap((r) => {
    const [, fromId = '', toId = ''] = r.source_ref.split(':');
    const from = places.get(fromId);
    const to = places.get(toId);
    return from && to ? [{ from, to, on: r.source_ref.slice(-10) }] : [];
  });
}

/** Quests a host approved on the island, each with the habitat it stood in, if any. */
function questsOf(db: DB, userId: string, places: ReadonlyMap<string, PlaceRow>) {
  return rows<QuestRow>(db.prepare(
    `SELECT q.id, q.name_en, q.name_th, q.lat, q.lng, l.host, l.occurred_at
       FROM ledger l
       JOIN quests q ON l.source_ref = 'quest:' || q.id || ':user:' || l.user_id
      WHERE l.user_id = ? AND +l.kind = 'quest_reward' AND ${notReversed('l')}
      ORDER BY l.occurred_at, q.id`,
  ).all(userId))
    .filter((q) => inArea(SICHANG, q))
    .map((q) => ({ quest: q, site: SHORE_QUEST.test(q.id) ? 'shore' as const : layerAt(q, places) }));
}

function layerAt(at: { lat: number; lng: number }, places: ReadonlyMap<string, PlaceRow>): LayerKey | null {
  const nearest = [...places.values()]
    .map((place) => ({ place, metres: metresBetween(at, place) }))
    .filter((found) => found.metres <= SAME_SITE_M)
    .sort((a, b) => a.metres - b.metres)[0];
  return nearest ? nearest.place.layer as LayerKey : null;
}

export function changChangFor(db: DB, userId: string): ChangChangRoom {
  const places = islandPlaces(db);
  const visits = visitsOf(db, userId, places);
  const walks = walksOf(db, userId, places);
  const quests = questsOf(db, userId, places);

  const days = [...new Set(visits.map((v) => v.on))].sort();
  const first = visits.find((v) => v.on === days[0]);
  const back = visits.find((v) => v.on === days[1]);
  const walk = walks[0];

  const keepsakes: ChangChangKeepsake[] = [
    ...(first ? [{ id: 'first-visit', kind: 'postcard' as const, on: first.on, what: nameOf(first.place), approvedBy: null }] : []),
    ...(back ? [{ id: 'came-back', kind: 'stamp' as const, on: back.on, what: nameOf(back.place), approvedBy: null }] : []),
    ...(walk ? [{
      id: 'first-walk', kind: 'shoes' as const, on: walk.on, approvedBy: null,
      what: { en: `${walk.from.name_en} → ${walk.to.name_en}`, th: `${walk.from.name_th} → ${walk.to.name_th}` },
    }] : []),
    ...quests.map(({ quest, site }) => ({
      id: quest.id, kind: keepsakeForQuest(site), on: islandDateKey(new Date(quest.occurred_at)),
      what: nameOf(quest), approvedBy: underOurName(quest.host),
    })),
  ];

  return changChangRoom({
    visitDays: days.length,
    walkedLegs: walks.length,
    questsVerified: quests.length,
    habitatsVerified: [...new Set(quests.flatMap(({ site }) => (site ? [site === 'shore' ? 'Green' as const : site] : [])))],
  }, keepsakes);
}
