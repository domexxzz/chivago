/**
 * The boat on the first-launch stage stays on the stage.
 *
 * Seen on a 375px phone after PR 477 went live: two full legs ended the boat
 * 6px from the right edge, rocking half out of the picture on the last
 * question. `boatVoyage` caps the voyage so the boat keeps clear water.
 */

import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';
import { boatVoyage } from '../src/components/onboarding/IslandStage.tsx';

const START = 0.44;
const BOAT = 54;
const MARGIN = 20;

describe('the boat sails, and stays on the stage', () => {
  for (const width of [320, 375, 390, 430, 768, 1280]) {
    test(`at ${width}px it ends at least ${MARGIN}px from the edge`, () => {
      const end = width * START + boatVoyage(width) + BOAT;
      assert.ok(end <= width - MARGIN + 0.001, `the boat ends at ${end.toFixed(1)} of ${width}`);
    });
  }

  test('it still sails a visible distance on a phone', () => {
    assert.ok(boatVoyage(375) >= 100, `the boat moves only ${boatVoyage(375)}px over the three questions`);
  });

  test('a wide stage keeps the two full legs', () => {
    assert.equal(boatVoyage(1280), 1280 * 0.2 * 2);
  });

  test('a stage too narrow to sail leaves the boat where it is', () => {
    assert.equal(boatVoyage(100), 0);
  });
});
