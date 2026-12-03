import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import geometry from './drift-geometry.json' with { type: 'json' };
import saved from './drift-17nov-forcing.json' with { type: 'json' };
import { UPSTREAM_SOURCE, islandDriftFile } from './drift-island-file.ts';
import {
  MODEL_VERSION,
  buildCoast,
  framesFor,
  simulate,
  simulationsFor,
  type DriftGeometry,
  type Vector,
} from './drift-model.ts';

const sichang = geometry as unknown as DriftGeometry;
const committed = JSON.parse(
  readFileSync(new URL('../../mobile/public/islands/koh-sichang.drift.json', import.meta.url), 'utf8'),
);

describe('the drift model, ported from upstream', () => {
  it('reproduces the committed 17 November island file from the forcing saved in that issue', () => {
    // Arrange
    const coast = buildCoast(sichang);
    const elapsed = (Date.parse(saved.start) - Date.parse(saved.validFrom)) / 3_600_000;
    const frames = framesFor(saved.currentVectorsMS as Vector[][], saved.windVectorsMS as Vector[], elapsed, 6);

    // Act
    const window = simulate(coast, frames, 6);
    const file = islandDriftFile(
      { model: MODEL_VERSION, issued: saved.issue, simulations: simulationsFor(coast), window },
      sichang.segments,
      UPSTREAM_SOURCE,
    );

    // Assert: every arrival, range and count, not a sample of them.
    assert.deepEqual(file, committed);
  });

  it('runs seventy-two five-minute steps for a six hour window', () => {
    const frames = framesFor(saved.currentVectorsMS as Vector[][], saved.windVectorsMS as Vector[], 0, 6);
    assert.equal(frames.length, 72);
  });

  it('refuses forcing that stops before the run does', () => {
    const short = (saved.currentVectorsMS as Vector[][]).map((rows) => rows.slice(0, 4));
    assert.throws(
      () => framesFor(short, (saved.windVectorsMS as Vector[]).slice(0, 4), 0, 6),
      /Forcing ends before hour/,
    );
  });

  it('refuses a coastline with too few starting positions to mean anything', () => {
    assert.throws(() => buildCoast({ ...sichang, seeds: sichang.seeds.slice(0, 10) }), /incomplete/);
  });

  it('counts out of every seed at every windage', () => {
    assert.equal(simulationsFor(buildCoast(sichang)), 1711 * 3);
  });
});
