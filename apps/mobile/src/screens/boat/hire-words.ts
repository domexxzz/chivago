/**
 * How a hired boat reads, the same on the traveller's page and on the owner's
 * desk: which pier to which, what day, what time, how many and how much.
 */

import { BOAT_PIERS, hasLeft, pierName, type CharterRequest } from '@chivago/core';
import { t } from '../../i18n/locale.ts';
import { dayLabel } from '../ask/days.ts';

const pier = (id: string): string => {
  const found = BOAT_PIERS.find((p) => p.id === id);
  return found ? t(pierName(found)) : '';
};

/** "Ko Loy pier → Tha Lang pier". Empty unless both are known: half a direction is worse than none. */
export const routeLine = (r: { fromPierId: string; toPierId: string }): string => {
  const [from, to] = [pier(r.fromPierId), pier(r.toPierId)];
  return from && to ? `${from} → ${to}` : '';
};

/** "Fri 25 Dec at 10:00 · 4 people · ฿1800 for the boat" */
export const tripLine = (r: CharterRequest): string => t({
  en: `${dayLabel(r.departDate)} at ${r.departTime} · ${r.people} ${r.people === 1 ? 'person' : 'people'} · ฿${r.quotedThb} for the boat`,
  th: `${dayLabel(r.departDate)} เวลา ${r.departTime} · ${r.people} คน · เหมาลำ ${r.quotedThb} บาท`,
  zh: `${dayLabel(r.departDate)} ${r.departTime} · ${r.people} 人 · 包船 ฿${r.quotedThb}`,
});

export const hasSailed = (r: CharterRequest): boolean => hasLeft(r.departDate, r.departTime);
