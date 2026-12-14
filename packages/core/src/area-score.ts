/**
 * One area's scores, summarised - and what that summary may not pretend to be.
 *
 * WHY THIS IS ITS OWN FILE. These two functions were written for Home, which
 * showed the island as a single 48/100. The Home redesign (docs/86) took that
 * card out, and they sat here with a test and no screen for two days: a mean
 * nobody rendered. docs/86 §9 asked where the number should go, and the answer
 * is the place where the number can be read honestly, which moved these out of
 * a screen folder and into core.
 *
 * AN AVERAGE HAS NO BREAKDOWN OF ITS OWN, AND THAT DECIDES WHERE IT MAY BE
 * SHOWN. `healthy-score.ts` opens by saying a black-box wellness score aimed
 * at travellers is a trust problem, and every per-place score answers that by
 * returning the components and weights behind it. A mean of those scores
 * cannot: there is no "how is this calculated?" for an island, only the list
 * of places it averaged. So the explanation of an area average IS that list,
 * and the number belongs beside it - at the head of the places it summed, over
 * the set actually on screen - and nowhere a reader cannot see them.
 */

import type { Provenance, ScoredPlace } from './types.ts';

/**
 * The area's condition, as one number.
 *
 * A mean of the measured Healthy Scores. `null` when there is nothing to
 * average, never 0: an area with no data is not an area scoring zero.
 */
export function areaAverage(places: readonly ScoredPlace[]): number | null {
  if (places.length === 0) return null;
  return Math.round(places.reduce((sum, p) => sum + p.healthyScore, 0) / places.length);
}

/**
 * The weakest provenance in the set, because a summary is only as fresh as its
 * stalest input. Reporting "Live" for an average that contains a stale reading
 * would be the average laundering the weakest number in it.
 */
export function weakestProvenance(
  places: readonly ScoredPlace[],
): Extract<Provenance, 'live' | 'daily' | 'estimated' | 'stale'> {
  const rank = { live: 0, daily: 1, estimated: 2, stale: 3 } as const;
  let worst: keyof typeof rank = 'live';
  for (const p of places) {
    /*
      A PLACE WHOSE FRESHNESS CANNOT BE ESTABLISHED IS THE WEAKEST, NOT THE
      BEST. `/places` can serve a row with no breakdown on it, and the first
      version of this loop read `p.breakdown.components` straight - which threw
      on the map's own offline fixture. Returning early or skipping the row
      would be worse than the throw: the average would then report "Live" for a
      set containing a place nobody can date. Same rule as the warnings band,
      which refuses to fold away a check that could not be made.
    */
    const components = p.breakdown?.components;
    if (!components || components.length === 0) {
      worst = 'stale';
      continue;
    }
    for (const c of components) {
      if (rank[c.provenance] > rank[worst]) worst = c.provenance;
    }
  }
  return worst;
}
