/**
 * The days a question can be about, and the moments it can be answered by,
 * as a traveller reads them. Island time throughout (UTC+7): the operator is
 * on the island, and so is the day being asked about.
 */

import { islandDateKey } from '@chivago/core';
import { formatDate } from '../../i18n/format.ts';

const DAY_MS = 86_400_000;
const ISLAND = 'Asia/Bangkok';

/** The next fortnight, as island dates. Past two weeks, a phone call. */
export function dayChoices(now: Date = new Date(), count = 14): string[] {
  return Array.from({ length: count }, (_, i) => islandDateKey(new Date(now.getTime() + i * DAY_MS)));
}

/**
 * "Sat 4 Oct" / "ส. 4 ต.ค." - read on a chip, so short. Spelt out in full for
 * a screen reader, which would otherwise read the abbreviations letter by
 * letter.
 */
export function dayLabel(key: string, spelt = false): string {
  const d = new Date(`${key}T12:00:00+07:00`);
  return formatDate(d, {
    weekday: spelt ? 'long' : 'short', day: 'numeric', month: spelt ? 'long' : 'short',
    timeZone: ISLAND,
  });
}

/** "Sun 4 Oct, 09:00": when an unanswered question closes, to the minute. */
export function deadlineLabel(at: Date): string {
  return formatDate(at, {
    weekday: 'short', day: 'numeric', month: 'short',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    timeZone: ISLAND,
  });
}
