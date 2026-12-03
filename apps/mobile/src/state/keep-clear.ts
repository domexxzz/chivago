/**
 * The bands of the window that a floating control is asked not to rest on.
 *
 * A screen that has something a floating button must not sit on - Home's
 * door row is the first - measures it and puts it here under its own name.
 * `AiGuideButton` reads them and rests elsewhere. The screen takes its band
 * away again when it leaves, so no other screen inherits it.
 *
 * Window coordinates, at the scroll position a screen opens at: that is the
 * position where a button that covers something cannot be scrolled out of
 * the way first, because nobody has scrolled yet.
 */

import React from 'react';
import type { KeepClear } from '../components/launcher-position.ts';

const bands = new Map<string, KeepClear>();
const listeners = new Set<() => void>();
let snapshot: readonly KeepClear[] = [];

/** Put a band under `owner`, or take it away with `null`. An unchanged band tells nobody. */
export function setKeepClear(owner: string, band: KeepClear | null): void {
  const held = bands.get(owner);
  if (band === null ? held === undefined : held !== undefined && held.top === band.top && held.bottom === band.bottom) return;
  if (band === null) bands.delete(owner);
  else bands.set(owner, { top: band.top, bottom: band.bottom });
  snapshot = [...bands.values()];
  listeners.forEach((listener) => listener());
}

/** Every band currently held. The same array until one changes. */
export const getKeepClear = (): readonly KeepClear[] => snapshot;

export function subscribeKeepClear(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** The bands, re-rendering the caller when they change. */
export function useKeepClear(): readonly KeepClear[] {
  return React.useSyncExternalStore(subscribeKeepClear, getKeepClear, getKeepClear);
}
