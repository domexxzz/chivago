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

/** A view that can say where it is in the window: a native view, or a test's stand-in. */
interface Measurable {
  measureInWindow?: (callback: (x: number, y: number, width: number, height: number) => void) => void;
}

/**
 * Hold the band a view covers in the window for as long as it is mounted.
 *
 * For a control that has to stay uncovered wherever it is drawn, not one
 * screen's row: put `ref` and `onLayout` on it. `moved` is whatever moves it
 * without changing its size (a `bottom` inset, say), which its own layout
 * would not hear about. Measured where it is when it lands, like every band.
 */
export function useKeepClearView(name: string, moved: unknown = null) {
  const owner = `${name}-${React.useId()}`;
  const node = React.useRef<Measurable | null>(null);
  const measure = React.useCallback(() => {
    // A renderer with no layout has nothing to measure, and holds no band.
    node.current?.measureInWindow?.((_x, y, _width, height) => {
      if (height > 0) setKeepClear(owner, { top: Math.round(y), bottom: Math.round(y + height) });
    });
  }, [owner]);
  React.useEffect(() => { measure(); }, [measure, moved]);
  React.useEffect(() => () => setKeepClear(owner, null), [owner]);
  return { ref: node, onLayout: measure };
}
