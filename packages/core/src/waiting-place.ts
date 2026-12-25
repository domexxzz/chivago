/**
 * The place nobody has checked in at for the longest time.
 *
 * An island's visitors pile up at the pier and one beach. This picks the place
 * to send the next one, and it picks it from the ledger: the longest wait
 * since a check-in, a place with none at all first, and the nearer one when
 * two are level. That is the whole rule, and the card prints it (docs/73).
 *
 * WHAT IT MAY NOT CLAIM. Nobody checked in is not nobody came: most visitors
 * do not have this app. So the words are about check-ins, never "quiet" or
 * "empty", for the same reason `crowdLine` refuses them.
 *
 * WHERE IT MAY NOT SEND ANYBODY. The kinds are an allow-list. A hospital and a
 * pier are not outings, telling the world that a row of shops has had no one
 * is no favour to the shops, and one hotel put forward by the app would be a
 * placement. A place somebody paid to pin is left out for that last reason.
 *
 * NOR WHEN. A place with few people is the wrong place to reach after dark.
 */

import { isFeatured } from './featured.ts';
import { islandHour } from './greeting.ts';
import { metresBetween } from './presence.ts';
import type { LiveCrowd, Localised } from './types.ts';
import { islandDateKey } from './wallet.ts';

/** Below this, nobody would call it a wait. */
export const WAIT_MIN_DAYS = 3;

/** Island hours between which there is still daylight to go, look and come back. */
const SET_OUT_FROM = 6;
const SET_OUT_BEFORE = 17;

const DAY_MS = 86_400_000;

/**
 * Sights, but not ones to send a stranger to for having few visitors. Each
 * stays on the map, where a reader chooses it with its own warning in view.
 */
const NOT_SENT_TO = new Set([
  // Named from a photograph of its sign; nobody has confirmed visitors can go in. Take it out once somebody has.
  'sc-marinestation',
  // Open coast with no pier, no beach service and no lifeguard.
  'sc-laem-chakraphong',
  // Another island: it takes a boat.
  'sc-ko-kham-yai',
]);

/** Kinds of place worth an outing, by the word the meta line starts with. */
const OUTINGS = new Set([
  'Beach', 'Green space', 'Park', 'Viewpoint', 'Palace grounds', 'Museum', 'Ko Sichang attraction', 'Temple and cave',
]);
/** The ones with a gate that shuts. No place carries its hours, so the card has to say to check. */
const WITH_HOURS = new Set(['Palace grounds', 'Museum']);
/** Its meta line does not say so, but it stands inside the palace grounds. */
const INSIDE_THE_PALACE = 'sc-atsadang-bridge';

export interface WaitingCandidate {
  id: string;
  meta: string;
  lat: number;
  lng: number;
  crowd?: LiveCrowd;
}

const kindOf = (place: { meta: string }): string => place.meta.split(' · ')[0]?.trim() ?? '';

const dayNumber = (at: Date): number => Date.parse(islandDateKey(at)) / DAY_MS;

/** Whole days on the island's calendar since a check-in, or null when there has never been one. */
export const daysSinceCheckin = (lastAt: string | null, now: Date): number | null =>
  (lastAt === null ? null : Math.max(0, dayNumber(now) - dayNumber(new Date(lastAt))));

export const isDaylightToSetOut = (now: Date): boolean => {
  const hour = islandHour(now);
  return hour >= SET_OUT_FROM && hour < SET_OUT_BEFORE;
};

export const keepsHours = (place: { id: string; meta: string }): boolean =>
  WITH_HOURS.has(kindOf(place)) || place.id === INSIDE_THE_PALACE;

/** Counted today. A page left open overnight still holds yesterday's count, which is not today's fact. */
const countedToday = (crowd: LiveCrowd, now: Date): boolean => {
  const at = new Date(crowd.countedAt);
  return !Number.isNaN(at.getTime()) && islandDateKey(at) === islandDateKey(now);
};

/** The wait in days, Infinity for never, or null when this place cannot be the one. */
function waitOf(place: WaitingCandidate, now: Date): number | null {
  const days = place.crowd?.daysSinceCheckin;
  if (days === undefined || !countedToday(place.crowd!, now)) return null;
  if (!OUTINGS.has(kindOf(place)) || NOT_SENT_TO.has(place.id) || isFeatured(place.id)) return null;
  if (days === null) return Infinity;
  return days >= WAIT_MIN_DAYS ? days : null;
}

export function placeToCallOn<T extends WaitingCandidate>(
  places: readonly T[],
  { now, here }: { now: Date; here: { lat: number; lng: number } | null },
): T | null {
  if (!isDaylightToSetOut(now)) return null;
  const waiting = places.flatMap((place) => {
    const wait = waitOf(place, now);
    return wait === null ? [] : [{ place, wait, far: here ? metresBetween(here, place) : 0 }];
  });
  // Compared, not subtracted: two places nobody has been to are Infinity apart from nothing.
  const [first] = waiting.sort((a, b) => (a.wait === b.wait ? a.far - b.far : a.wait > b.wait ? -1 : 1));
  return first?.place ?? null;
}

export function waitLine(days: number | null): Required<Localised> {
  if (days === null) {
    return {
      en: 'No one has checked in here with ChivarGo yet. You could be the first.',
      th: 'ยังไม่มีใครเช็กอินที่นี่ใน ChivarGo เลย ไปเป็นคนแรกได้',
      zh: '还没有人用 ChivarGo 在这里签到，你可以成为第一个。',
    };
  }
  return {
    en: `No one has checked in here for ${days} days`,
    th: `ที่นี่ยังไม่มีใครเช็กอินมา ${days} วัน`,
    zh: `已经 ${days} 天没有人在这里签到`,
  };
}
