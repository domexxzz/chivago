/**
 * A photograph on its way from the card somebody tapped to the page it opens.
 *
 * The card and the page are never on screen together - a screen here replaces
 * the one before it - so neither can draw the journey. The card says where the
 * photograph was, the page says where it is going, and `PhotoFlight`, which
 * sits over both, draws what happens in between.
 *
 * NOTHING WAITS FOR IT. The page opens on the press whether or not a flight
 * can be drawn; a flight that never hears where to land simply goes away.
 */

import React from 'react';

export interface Rect { x: number; y: number; width: number; height: number }

export interface Flight {
  id: number;
  /** What is opening: `place:<id>`. A page only takes in its own photograph. */
  key: string;
  uri: string;
  from: Rect;
  /** Corner radius on the card. */
  fromRadius: number;
  /** Where the page wants it. Null until the page has been laid out. */
  to: Rect | null;
  toRadius: number;
  /** The page's own copy of the photograph has loaded underneath. */
  ready: boolean;
  /** The flying copy is over its landing place. */
  arrived: boolean;
}

export const FLIGHT = {
  /** Card to page. */
  goMs: 420,
  /** The flying copy fading off the page's own. */
  fadeMs: 160,
  /** A page that has not said where to land by now is not going to. */
  noLandingMs: 450,
  /** Longest the flying copy covers for a photograph that has not loaded. */
  coverMs: 1500,
} as const;

let current: Flight | null = null;
let lastId = 0;
const listeners = new Set<() => void>();

function set(next: Flight | null) {
  if (next === current) return;
  current = next;
  listeners.forEach((tell) => tell());
}

export const currentFlight = (): Flight | null => current;

export function launchFlight(flight: { key: string; uri: string; from: Rect; fromRadius: number }) {
  // A card laid out at no size is not on the screen: there is nowhere to start.
  if (flight.from.width <= 0 || flight.from.height <= 0) return;
  lastId += 1;
  set({ ...flight, id: lastId, to: null, toRadius: 0, ready: false, arrived: false });
}

export function landFlight(key: string, to: Rect, toRadius: number) {
  if (!current || current.key !== key || current.to || to.width <= 0) return;
  set({ ...current, to, toRadius });
}

export function flightReady(key: string) {
  if (!current || current.key !== key || current.ready) return;
  set({ ...current, ready: true });
}

export function flightArrived(id: number) {
  if (current?.id === id && !current.arrived) set({ ...current, arrived: true });
}

/** Ends one flight by its key or its id. A newer flight is left alone. */
export function endFlight(which: string | number) {
  if (current && (current.key === which || current.id === which)) set(null);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useFlight(): Flight | null {
  return React.useSyncExternalStore(subscribe, currentFlight, currentFlight);
}

/**
 * Whether a page's own copy of the photograph should stay out of sight: the
 * page fades in under the flying one, and both showing is the same picture
 * twice.
 */
export function useAwaitingPhoto(key: string): boolean {
  const flight = useFlight();
  return flight !== null && flight.key === key && !flight.arrived;
}

interface Measurable {
  getBoundingClientRect?: () => { x: number; y: number; width: number; height: number };
  measureInWindow?: (done: (x: number, y: number, width: number, height: number) => void) => void;
}

/** Where something is on the screen. Says nothing if it cannot be measured. */
export function rectOf(node: unknown, done: (rect: Rect) => void) {
  const it = node as Measurable | null;
  if (typeof it?.getBoundingClientRect === 'function') {
    const { x, y, width, height } = it.getBoundingClientRect();
    done({ x, y, width, height });
  } else if (typeof it?.measureInWindow === 'function') {
    it.measureInWindow((x, y, width, height) => done({ x, y, width, height }));
  }
}
