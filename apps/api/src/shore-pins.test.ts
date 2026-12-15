import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import {
  SEED_QUESTS,
  readShorePins,
  shorePinFaults,
  type ShorePin,
  type ShoreSegment,
} from '@chivago/core';

import { MIN_SEGMENTS_FOR_AGREEMENT } from './coastal-calibration.ts';

/*
  THE SAME FILE THE DRIFT MODEL IS HELD TO, and for the same reason: the
  coastline these pins are measured against has to be the coastline the
  calibration will measure them against, or this test proves something about a
  copy. `drift-model.test.ts` already pins the Worker's port to this file.
*/
const island = JSON.parse(
  readFileSync(new URL('../../mobile/public/islands/koh-sichang.drift.json', import.meta.url), 'utf8'),
) as { segments: ShoreSegment[] };

/*
  The intended segment is read out of the quest id - `q-sg-shore-31` - rather
  than listed here. A list would be a second place to keep in step, and the
  failure this whole file exists to catch is exactly two things falling out of
  step quietly.
*/
const shorePins: ShorePin[] = SEED_QUESTS
  .filter((quest) => quest.id.startsWith('q-sg-shore-'))
  .map((quest) => ({
    code: quest.code,
    segment: Number(quest.id.slice('q-sg-shore-'.length)),
    lat: quest.lat,
    lng: quest.lng,
    geofenceRadiusM: quest.geofenceRadiusM,
  }));

describe('the six shoreline pins, measured against the coastline they credit', () => {
  it('has enough of them for the calibration to say anything at all', () => {
    // Arrange / Act / Assert
    assert.ok(
      shorePins.length >= MIN_SEGMENTS_FOR_AGREEMENT,
      `${shorePins.length} shoreline quests seeded; rankAgreement returns null below `
      + `${MIN_SEGMENTS_FOR_AGREEMENT}, so the field day would return an empty table`,
    );
  });

  it('places every pin on the shoreline it was written to credit, with room to be moved', () => {
    // Arrange
    const readings = readShorePins(island.segments, shorePins);

    // Act
    const faults = shorePinFaults(readings);

    // Assert
    assert.deepEqual(faults, [], faults.join('\n'));
  });

  it('covers six distinct shorelines, which is the whole reason there are six', () => {
    // Arrange
    const readings = readShorePins(island.segments, shorePins);

    // Act
    const credited = new Set(readings.map((reading) => reading.creditsSegment));

    // Assert
    assert.equal(
      credited.size,
      shorePins.length,
      `${shorePins.length} pins but ${credited.size} distinct shorelines: `
      + `${[...credited].sort((a, b) => a - b).join(', ')}`,
    );
  });

  /*
    THE REGRESSION THIS FILE WAS WRITTEN FOR. SG-09 shipped 72.9 m from
    segment 32 while crediting segment 31 - inside its own 120 m fence, so a
    walker moving it to standable ground could have crossed the line without
    leaving the quest's own catchment. Nothing would have reported it: proofs
    submit, weigh and approve exactly as before, and the only symptom is a
    blank calibration page days later.
  */
  it('refuses a pin whose margin is thinner than its own fence', () => {
    // Arrange
    const asShipped = shorePins.map((pin) =>
      pin.code === 'SG-09' ? { ...pin, lat: 13.134918, lng: 100.807114 } : pin);

    // Act
    const faults = shorePinFaults(readShorePins(island.segments, asShipped));

    // Assert
    assert.ok(
      faults.some((fault) => fault.startsWith('SG-09') && fault.includes('fence')),
      `the old SG-09 placement should be refused, got: ${faults.join(' | ') || 'no faults'}`,
    );
  });

  it('refuses a pin carried over the halfway line to its neighbour', () => {
    // Arrange: SG-09 dragged onto segment 32, where SG-08 already stands.
    const collided = shorePins.map((pin) =>
      pin.code === 'SG-09' ? { ...pin, lat: 13.136824, lng: 100.804885 } : pin);

    // Act
    const faults = shorePinFaults(readShorePins(island.segments, collided));

    // Assert
    assert.ok(
      faults.some((fault) => fault.includes('both credit segment 32')),
      `two pins on one shoreline should be refused, got: ${faults.join(' | ') || 'no faults'}`,
    );
  });
});
