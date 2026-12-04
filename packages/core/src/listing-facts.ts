/**
 * The few facts a traveller reads on a listing before its price: how long it
 * takes, when it leaves, what comes with it and how many it takes. UX review
 * item 4: a boat trip was a compass icon on grey, with nothing to read.
 *
 * Every fact is the operator's own and every one is optional. A listing that
 * states none of them shows none, rather than a row of dashes or a guess. The
 * limits live here so the console form and the service refuse the same things.
 */

import type { Localised } from './types.ts';

export const MIN_DURATION_MINUTES = 15;
export const MAX_DURATION_MINUTES = 24 * 60;
export const MAX_INCLUDES_LENGTH = 80;
export const MAX_GROUP_SIZE = 200;

/** A 24-hour clock time, "08:00", and nothing looser: no "8am", no seconds. */
export const isDepartureTime = (s: string): boolean => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

/** What the operator said, as a listing carries it. */
export interface ListingFactsSource {
  durationMinutes: number | null;
  /** "08:00", or null when the operator has not said. */
  departsAt: string | null;
  /**
   * The operator's own words, in both languages, or null. Chinese only where
   * the app writes the copy itself (its demo); an operator is asked for none.
   */
  includes: { en: string; th: string; zh?: string } | null;
  maxParty: number | null;
}

export type ListingFactKind = 'duration' | 'departs' | 'includes' | 'group';

export interface ListingFact {
  kind: ListingFactKind;
  text: Localised;
}

const MINUTES_PER_HOUR = 60;

function durationText(minutes: number): Localised {
  const h = Math.floor(minutes / MINUTES_PER_HOUR);
  const m = minutes % MINUTES_PER_HOUR;
  const say = (hr: string, min: string) =>
    [h > 0 ? `${h} ${hr}` : '', m > 0 ? `${m} ${min}` : ''].filter(Boolean).join(' ');
  return { en: say('hr', 'min'), th: say('ชม.', 'นาที'), zh: say('小时', '分钟') };
}

/**
 * The facts a listing states, in the order a traveller asks them. A listing
 * that states nothing gets an empty list, never placeholders.
 */
export function listingFacts(src: ListingFactsSource): ListingFact[] {
  const facts: ListingFact[] = [];
  if (src.durationMinutes !== null) {
    facts.push({ kind: 'duration', text: durationText(src.durationMinutes) });
  }
  if (src.departsAt !== null) {
    const t = src.departsAt;
    facts.push({ kind: 'departs', text: { en: `Departs ${t}`, th: `ออก ${t}`, zh: `${t} 出发` } });
  }
  if (src.includes !== null) {
    // The operator wrote English and Thai; a Chinese reader gets their English
    // words rather than a translation nobody checked.
    const { en, th, zh } = src.includes;
    facts.push({ kind: 'includes', text: { en, th, zh: zh ?? en } });
  }
  if (src.maxParty !== null) {
    const n = src.maxParty;
    facts.push({
      kind: 'group',
      text: { en: `Up to ${n} ${n === 1 ? 'person' : 'people'}`, th: `สูงสุด ${n} คน`, zh: `最多 ${n} 人` },
    });
  }
  return facts;
}
