/** What the studio can make, and the clock it makes it against. Numbers and words only. */

import type { Bilingual } from '@chivago/core';

import { MAX_CLIP_S } from '../trim.ts';

export type ModeKey = 'long' | 'short' | 'photo' | 'text';

export interface Mode {
  key: ModeKey;
  label: Bilingual;
  /** The longest clip it films, or null when it makes a picture. */
  seconds: number | null;
}

/** In the order they stand under the picture. */
export const MODES: readonly Mode[] = [
  { key: 'long', seconds: MAX_CLIP_S, label: { en: '60 sec', th: '60 วินาที', zh: '60 秒' } },
  { key: 'short', seconds: 15, label: { en: '15 sec', th: '15 วินาที', zh: '15 秒' } },
  { key: 'photo', seconds: null, label: { en: 'Photo', th: 'รูปภาพ', zh: '照片' } },
  { key: 'text', seconds: null, label: { en: 'Text', th: 'ข้อความ', zh: '文字' } },
];

export const modeOf = (key: ModeKey): Mode => MODES.find((mode) => mode.key === key)!;

/** Seconds to get into the picture. */
export const DELAYS = [0, 3, 10] as const;
export type Delay = (typeof DELAYS)[number];

/** The next choice in a short list, and round to the first. */
export function after<T>(list: readonly T[], now: T): T {
  return list[(list.indexOf(now) + 1) % list.length]!;
}

/**
 * How long has been filmed, across stops and starts.
 *
 * `since` is when the piece now being filmed began, or null while it is
 * stopped. Thousandths of a second throughout, from a clock that only goes up.
 */
export interface Meter { banked: number; since: number | null }

export const EMPTY_METER: Meter = { banked: 0, since: null };
export const runMeter = (meter: Meter, now: number): Meter => (meter.since === null ? { ...meter, since: now } : meter);
export const stopMeter = (meter: Meter, now: number): Meter => ({ banked: readMeter(meter, now), since: null });
export const readMeter = (meter: Meter, now: number): number =>
  meter.banked + (meter.since === null ? 0 : Math.max(0, now - meter.since));
