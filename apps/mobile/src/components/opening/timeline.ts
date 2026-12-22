/**
 * When each beat of the opening happens, and whether it happens at all.
 *
 * Owner's call, 22 December: the app opens like a short title card - the mark
 * lands on the brand blue, slides aside as the name comes out from behind it,
 * then the blue lifts away as three swells of sea and leaves the first page
 * underneath. Every time the app opens, once; never again while somebody moves
 * around inside it.
 *
 * KEPT SHORT ON PURPOSE. Somebody at the pier with a QR code in their hand
 * came to see the island, not a logo. The whole thing is under two seconds,
 * and a tap anywhere sends the curtain up at once.
 */

/** Milliseconds from the first frame. */
export const OPENING = {
  /** The mark pops in on the blue. */
  markIn: { at: 0, for: 450 },
  /** The mark slides aside and the name slides out from behind it. */
  nameOut: { at: 450, for: 500 },
  /** The blue lifts away as sea. */
  lift: { at: 1250, for: 600 },
  /** With reduce-motion: hold the finished pose, then fade. Still, not slower. */
  stillHold: 500,
  stillFade: 250,
} as const;

export const OPENING_TOTAL_MS = OPENING.lift.at + OPENING.lift.for;

/** A tap sends the curtain up from wherever it is, this fast. */
export const SKIP_LIFT_MS = 380;

let played = false;

/**
 * Whether this run of the app still owes its opening.
 *
 * Module state, not component state: the curtain must not come back because
 * something above it re-rendered or remounted. A new run of the app - a cold
 * start on a phone, a reload of the page - is a new open, and plays it again.
 * A plain read, so asking twice (React's strict mode does) changes nothing.
 */
export function openingPending(): boolean {
  return !played;
}

/** The curtain is up and gone: no more openings in this run. */
export function markOpeningPlayed(): void {
  played = true;
}

/** For tests only: forget that the opening has played. */
export function resetOpeningForTests(): void {
  played = false;
}
