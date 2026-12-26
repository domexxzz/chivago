/**
 * WHAT THE MAP'S SEARCH BOX LOOKS THROUGH.
 *
 * Pure arithmetic over lists the screen already holds: this file asks the
 * network for nothing and knows nothing about React, so every ranking rule
 * below is a rule a test can state in one line.
 *
 * TWO SOURCES, AND NO THIRD. Places (`GET /places`) and businesses
 * (`GET /shops`). There is deliberately no geocoder here. An address search
 * needs somebody's address database - Nominatim is the obvious candidate and
 * carries a usage policy that has to be read and agreed to before a single
 * request is sent - and until that happens, typing a street name finds the
 * businesses whose `address` field contains it and nothing else. That is a
 * smaller promise than Google's and it is one the app can keep.
 *
 * A COORDINATE IS NOT A SEARCH. It is an answer, so it is matched first and
 * returned alone: somebody who pasted a latitude and longitude knows exactly
 * where they want to look, and offering them three cafes as well is noise.
 */

import type { Bilingual, ScoredPlace } from '@chivago/core';
import { metresBetween, placeLine, placeWords } from '@chivago/core';
import type { Shop } from '../../api/shops.ts';

/** Where a hit sits, so the map can fly there. */
export interface HitPoint { lat: number; lng: number }

export type MapHit =
  | { kind: 'place'; id: string; lat: number; lng: number; place: ScoredPlace }
  | { kind: 'shop'; id: string; lat: number; lng: number; shop: Shop }
  /** A latitude and longitude somebody typed. Belongs to no record. */
  | { kind: 'point'; id: string; lat: number; lng: number; swapped: boolean };

/**
 * Up to this many suggestions under the box.
 *
 * Eight, because the list hangs over the map and a list long enough to cover
 * the island defeats the point of searching on a map. Everything past the
 * eighth is still reachable by typing one more letter.
 */
export const MAX_HITS = 8;

/**
 * Lower-cased, trimmed, inner runs of space collapsed. Thai has no case; this is harmless there.
 * A word copied off a page brings the marks from i18n/thai-words.ts with it, so those go too.
 */
export const normalise = (text: string): string =>
  text.replace(/[\u200b\u2060]/g, '').trim().replace(/\s+/g, ' ').toLocaleLowerCase();

/** Every language a bilingual field carries, so English typed into a Thai app still finds it. */
const everyLanguage = (value: Bilingual | null | undefined): string[] =>
  value ? Object.values(value).filter((v): v is string => typeof v === 'string' && v.length > 0) : [];

/**
 * A LATITUDE AND LONGITUDE, OR NOTHING.
 *
 * Accepts `13.149, 100.818`, the same with no comma, and the same with the
 * degree signs a phone's share sheet leaves behind. Decimal only: a search
 * box that silently misreads `13°08'56"N` as the number 13 would put the pin
 * 10 km away and look like it worked, so the degrees-minutes-seconds form is
 * refused rather than half-understood.
 *
 * THE SWAP IS NOT A GUESS. GeoJSON writes longitude first, so a pasted pair
 * is sometimes the other way round - but only when the first number is
 * outside latitude's own range can that be told for certain, and only then is
 * it accepted. `100.8, 13.1` is swapped beyond doubt. `13.1, 100.8` is read
 * as written, because both readings are possible and the written one is what
 * was asked for. The flag travels with the answer so the suggestion can say
 * so instead of quietly moving somebody's pin.
 */
export function parseLatLng(text: string): { lat: number; lng: number; swapped: boolean } | null {
  const cleaned = text.trim().replace(/[°\s]+/g, ' ').trim();
  const match = /^(-?\d+(?:\.\d+)?)\s*,?\s+?(-?\d+(?:\.\d+)?)$/.exec(cleaned)
    ?? /^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/.exec(cleaned);
  if (!match) return null;
  const a = Number(match[1]);
  const b = Number(match[2]);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  const isLat = (n: number) => Math.abs(n) <= 90;
  const isLng = (n: number) => Math.abs(n) <= 180;
  if (isLat(a) && isLng(b)) return { lat: a, lng: b, swapped: false };
  // Only reachable when `a` is past 90, which no latitude is.
  if (isLat(b) && isLng(a)) return { lat: b, lng: a, swapped: true };
  return null;
}

/**
 * HOW WELL A STRING ANSWERS A QUERY. Lower is better; `null` is no answer.
 *
 * Four tiers rather than a similarity score, because a similarity score
 * cannot be explained to the person reading the list. "Starts with what you
 * typed" beats "a word in it starts with what you typed" beats "contains it
 * anywhere", and that order is what a reader expects without being told.
 */
export function matchRank(haystack: string, rawQuery: string): number | null {
  const text = normalise(haystack);
  // Normalised here too, not only by `searchMap`. This is exported and used
  // directly; a version that silently needed its caller to have lower-cased
  // the query first would answer `null` to a capital letter.
  const query = normalise(rawQuery);
  if (!text || !query) return null;
  if (text.startsWith(query)) return 0;
  // A word boundary, in a script that has them. Thai writes without spaces,
  // so this tier simply never fires there and the next one catches it.
  if (text.split(/[\s(/,·-]+/).some((word) => word.startsWith(query))) return 1;
  if (text.includes(query)) return 2;
  return null;
}

const best = (ranks: (number | null)[]): number | null => {
  const found = ranks.filter((r): r is number => r !== null);
  return found.length > 0 ? Math.min(...found) : null;
};

/**
 * WHAT A PLACE OFFERS TO BE FOUND BY, in the order it deserves to be found.
 *
 * The name first, then what it IS - the layer, the one-line meta, the tags.
 * The blurb is included and demoted: a sentence of prose will contain almost
 * any short word eventually, and letting prose compete with names is how
 * typing "sea" returns the hospital.
 */
const rankPlace = (place: ScoredPlace, query: string): number | null => {
  const name = best([
    ...everyLanguage(place.name).map((n) => matchRank(n, query)),
    matchRank(place.short, query),
  ]);
  if (name !== null) return name;
  const what = best([
    matchRank(place.layer, query),
    // In every language: the Thai word is the one on the screen.
    ...everyLanguage(placeLine(place.meta)).map((line) => matchRank(line, query)),
    ...place.tags.flatMap((tag) => everyLanguage(placeWords(tag)).map((word) => matchRank(word, query))),
  ]);
  if (what !== null) return what + 1;
  return best(everyLanguage(place.blurb).map((b) => matchRank(b, query))) === null ? null : 3;
};

/**
 * THE SAME FOR A BUSINESS, and the address is why this is not one function.
 *
 * A shop's address is the nearest thing the app has to a street search, so it
 * ranks with what a shop IS rather than with its prose. The description is
 * demoted for the same reason a place's blurb is.
 */
const rankShop = (shop: Shop, query: string): number | null => {
  const name = matchRank(shop.name, query);
  if (name !== null) return name;
  const what = best([
    matchRank(shop.category, query),
    matchRank(shop.address, query),
    ...shop.amenities.map((a) => matchRank(a, query)),
  ]);
  if (what !== null) return what + 1;
  return matchRank(shop.description, query) === null ? null : 3;
};

/**
 * SEARCH, RANKED, SHORTENED.
 *
 * `here` only breaks ties. It is tempting to let distance drive the order on
 * a map, but then typing an exact name and getting the third result because
 * two others are nearer reads as a broken search - so the words win, and the
 * metres decide between equals.
 */
export function searchMap(
  query: string,
  { places, shops, here }: { places: readonly ScoredPlace[]; shops: readonly Shop[]; here?: HitPoint | null },
): MapHit[] {
  const point = parseLatLng(query);
  if (point) {
    return [{ kind: 'point', id: `point:${point.lat},${point.lng}`, lat: point.lat, lng: point.lng, swapped: point.swapped }];
  }
  const q = normalise(query);
  if (!q) return [];

  const scored: { hit: MapHit; rank: number; away: number }[] = [];
  const awayFrom = (p: HitPoint) => here ? metresBetween(here, p) : 0;

  for (const place of places) {
    const rank = rankPlace(place, q);
    if (rank === null) continue;
    scored.push({
      hit: { kind: 'place', id: place.id, lat: place.lat, lng: place.lng, place },
      rank,
      away: awayFrom(place),
    });
  }
  for (const shop of shops) {
    // A business the owner has not put on the map cannot be flown to, and a
    // suggestion that moves the map nowhere is worse than one less suggestion.
    if (shop.lat === null || shop.lng === null) continue;
    const rank = rankShop(shop, q);
    if (rank === null) continue;
    scored.push({
      hit: { kind: 'shop', id: shop.id, lat: shop.lat, lng: shop.lng, shop },
      rank,
      away: awayFrom({ lat: shop.lat, lng: shop.lng }),
    });
  }

  scored.sort((a, b) => a.rank - b.rank || a.away - b.away);
  return scored.slice(0, MAX_HITS).map((s) => s.hit);
}
