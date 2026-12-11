/**
 * An area summarised, and the two lies a summary is able to tell: that the
 * island scores zero when nothing was measured, and that an average is as
 * fresh as its best input.
 *
 * Moved here from `apps/mobile/test/home.test.ts` when the number left Home
 * (docs/86 §9). Same assertions, now beside the score they summarise.
 */
import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';

import { areaAverage, weakestProvenance } from './area-score.ts';
import { computeHealthyScore } from './healthy-score.ts';
import { SEED_PLACES } from './seed.ts';
import type { Provenance, ScoredPlace } from './types.ts';

const place = (over: Partial<ScoredPlace> = {}): ScoredPlace => {
  const base = SEED_PLACES[0]!;
  const breakdown = computeHealthyScore(base.metrics);
  return {
    ...base, healthyScore: breakdown.total, breakdown,
    reviews: { count: 0, average: null, distribution: [0, 0, 0, 0, 0] },
    ...over,
  } as ScoredPlace;
};

/** One place whose whole breakdown is a single component of the given freshness. */
const atProvenance = (provenance: Provenance): ScoredPlace => {
  const p = place();
  return place({
    breakdown: {
      ...p.breakdown,
      components: [{
        key: 'aqi', label: { en: 'Air quality', th: 'คุณภาพอากาศ' },
        display: '42 AQI', subScore: 88, weight: 1, provenance,
      }],
    },
  });
};

describe('the average does not launder its worst input', () => {
  test('it is the mean of the measured scores', () => {
    assert.equal(areaAverage([place({ healthyScore: 80 }), place({ healthyScore: 90 })]), 85);
  });

  test('no places is null, never zero', () => {
    // Zero would render as a catastrophic area. "We have not measured
    // anything" and "everything measured badly" are different sentences.
    assert.equal(areaAverage([]), null);
  });

  test('a summary is only as fresh as its stalest component', () => {
    // An average labelled "Live" that contains an estimate is the average
    // borrowing credibility from its best member.
    assert.equal(weakestProvenance([atProvenance('live')]), 'live');
    assert.equal(weakestProvenance([atProvenance('live'), atProvenance('stale')]), 'stale');
    assert.equal(weakestProvenance([atProvenance('live'), atProvenance('estimated')]), 'estimated');
  });

  test('an empty set is live rather than throwing', () => {
    assert.equal(weakestProvenance([]), 'live');
  });

  /*
    The number describes the set it was given and nothing wider. The Map tab
    hands it the filtered, visible places, so a filter that hides half the
    island changes the figure - which is the only way a header over a list can
    be true about the list under it.
  */
  test('it describes the set it was handed, not the area it came from', () => {
    const all = [place({ healthyScore: 40 }), place({ healthyScore: 100 })];
    assert.equal(areaAverage(all), 70);
    assert.equal(areaAverage(all.slice(0, 1)), 40);
  });
});

/*
  Found by the map's own offline fixture, which serves a place with no
  breakdown at all. The first version of `weakestProvenance` read
  `p.breakdown.components` straight and threw.
*/
describe('a place nobody can date drags the label down, it does not throw', () => {
  const dateless = place({ breakdown: undefined as never });

  test('no breakdown at all is survivable', () => {
    assert.equal(weakestProvenance([dateless]), 'stale');
  });

  test('an empty component list is the same case', () => {
    assert.equal(weakestProvenance([place({ breakdown: { total: 80, components: [] } as never })]), 'stale');
  });

  test('it is the weakest, so it cannot be laundered by a live neighbour', () => {
    assert.equal(weakestProvenance([atProvenance('live'), dateless]), 'stale',
      'a set containing an undateable place reported itself as live');
  });

  test('the average itself still works, because the score is there', () => {
    assert.equal(areaAverage([place({ healthyScore: 50, breakdown: undefined as never })]), 50);
  });
});
