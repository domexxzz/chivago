/**
 * The two margins that decide whether a shoreline pin may stand somewhere.
 *
 * A shoreline quest's pin does two jobs at once, and only one of them is
 * visible from the beach.
 *
 * THE LOUD JOB is the geofence. Two pins whose fences overlap put one person
 * inside two quests at the same time. That is wrong, and it is wrong in the
 * open: whoever is standing there sees both quests light up.
 *
 * THE QUIET JOB is attribution. `weighedProofs` joins a proof to `q.lat` and
 * `q.lng` - the PIN, not the ground the walker stood on - so the segment a pin
 * is nearest to is the segment every kilogram under it is credited to. Push a
 * pin over the halfway line to its neighbour and two quests credit one
 * segment. Six distinct shorelines become five, `rankAgreement` returns null
 * below `MIN_SEGMENTS_FOR_AGREEMENT`, and the calibration page goes blank.
 *
 * Nothing anywhere reports that. Proofs still submit, weigh and approve; the
 * geofences still behave; the island still gets walked. The only symptom is a
 * table with nothing in it, days later, by which time the tide has taken the
 * evidence that would have filled it.
 *
 * So the quiet margin cannot be left to a judgement made on sand, which is why
 * it is arithmetic in here rather than a paragraph in a field guide, and why
 * `scripts/island-pins.mjs` exists to ask it on the spot.
 */

import { metresBetween } from './presence.ts';

/** A quest that surveys one stretch of a beach: the seed writes them as a run of ids. */
export const isShoreStretch = (questId: string): boolean => /-shore-\d+$/.test(questId);

/** The shape both the drift run and the committed island file satisfy. */
export interface ShoreSegment {
  id: number;
  /** `[lng, lat]`, the order the upstream model publishes. */
  path: [number, number][];
}

export interface ShorePin {
  /** The quest code, for saying which pin is in trouble. */
  code: string;
  /** The segment this pin was placed to credit. */
  segment: number;
  lat: number;
  lng: number;
  geofenceRadiusM: number;
}

export interface ShorePinReading {
  pin: ShorePin;
  /** The segment this pin actually credits today. */
  creditsSegment: number;
  /** Distance to that segment. A pin taken off the coastline path is > 0. */
  metresToCredited: number;
  /** The next segment along, and how far the pin may move before it wins. */
  runnerUpSegment: number;
  marginM: number;
}

/*
  ONE DISTANCE FUNCTION, `metresBetween` from `presence.ts`.

  `coastal-calibration` carried its own equirectangular copy until this module
  arrived, and a margin measured by one formula against an attribution decided
  by another is a disagreement waiting for a boundary case. Measured over every
  pin-to-coastline pair on Ko Sichang, out to 6 km, the two agree to less than
  a tenth of a millimetre - so the calibration keeps its numbers and loses its
  second implementation.
*/

/**
 * Distance to the nearest point of the segment's own path, not to a centroid.
 *
 * A segment is a run of coastline, and some of these bend round a headland.
 * The centroid of such a path can sit in the water, or inland, further from
 * the beach than either end of it.
 */
export function metresToShoreSegment(segment: ShoreSegment, lat: number, lng: number): number {
  let best = Infinity;
  for (const [pointLng, pointLat] of segment.path) {
    const metres = metresBetween({ lat, lng }, { lat: pointLat, lng: pointLng });
    if (metres < best) best = metres;
  }
  return best;
}

/**
 * How much room a pin has before it starts crediting the wrong shoreline.
 *
 * THE THRESHOLD IS THE GEOFENCE RADIUS, and not a number picked to make the
 * current set pass. A fence is the distance the quest itself says a walker may
 * stand from the pin; a pin with less margin than that is one whose own
 * catchment reaches ground nearer to somebody else's segment, so the next
 * person to move it - to a rock that can be stood on, to a path that exists -
 * can cross the line without going anywhere the quest did not already invite
 * them. Below the radius the placement is luck rather than design.
 */
export function shorePinMarginFloorM(pin: ShorePin): number {
  return pin.geofenceRadiusM;
}

export function readShorePin(segments: readonly ShoreSegment[], pin: ShorePin): ShorePinReading {
  const ranked = segments
    .map((segment) => ({ id: segment.id, metres: metresToShoreSegment(segment, pin.lat, pin.lng) }))
    .sort((a, b) => a.metres - b.metres);
  const nearest = ranked[0];
  const next = ranked[1];
  if (!nearest || !next) {
    throw new Error('a shoreline needs at least two segments before a pin can be placed on it');
  }
  return {
    pin,
    creditsSegment: nearest.id,
    metresToCredited: nearest.metres,
    runnerUpSegment: next.id,
    marginM: next.metres,
  };
}

export function readShorePins(
  segments: readonly ShoreSegment[],
  pins: readonly ShorePin[],
): ShorePinReading[] {
  return pins.map((pin) => readShorePin(segments, pin));
}

/**
 * Everything wrong with a set of pins, in plain sentences.
 *
 * One list rather than a boolean, because the field script and the test want
 * the same answer and a walker on a beach needs to be told which pin and why,
 * not that something somewhere failed.
 */
export function shorePinFaults(readings: readonly ShorePinReading[]): string[] {
  const faults: string[] = [];

  for (const reading of readings) {
    const { pin } = reading;
    if (reading.creditsSegment !== pin.segment) {
      faults.push(
        `${pin.code} was placed to credit segment ${pin.segment} but is nearest to segment `
        + `${reading.creditsSegment} (${reading.metresToCredited.toFixed(1)} m). Every kilogram `
        + 'logged here would be credited to the wrong shoreline.',
      );
      continue;
    }
    const floor = shorePinMarginFloorM(pin);
    if (reading.marginM < floor) {
      faults.push(
        `${pin.code} holds segment ${pin.segment} by only ${reading.marginM.toFixed(1)} m before `
        + `segment ${reading.runnerUpSegment} takes it, inside its own ${floor} m fence. Move it `
        + 'further from that neighbour.',
      );
    }
  }

  // A segment credited twice is five shorelines wearing six names.
  const byCredited = new Map<number, string[]>();
  for (const reading of readings) {
    const codes = byCredited.get(reading.creditsSegment) ?? [];
    codes.push(reading.pin.code);
    byCredited.set(reading.creditsSegment, codes);
  }
  for (const [segment, codes] of byCredited) {
    if (codes.length > 1) {
      faults.push(
        `${codes.join(' and ')} both credit segment ${segment}, so this set covers `
        + `${byCredited.size} shorelines and not ${readings.length}.`,
      );
    }
  }

  // Overlapping fences: one person, two quests, at the same moment.
  for (let i = 0; i < readings.length; i += 1) {
    for (let j = i + 1; j < readings.length; j += 1) {
      const a = readings[i]!.pin;
      const b = readings[j]!.pin;
      const apart = metresBetween(a, b);
      const touching = a.geofenceRadiusM + b.geofenceRadiusM;
      if (apart <= touching) {
        faults.push(
          `${a.code} and ${b.code} are ${apart.toFixed(0)} m apart, closer than their two fences `
          + `(${touching} m), so one person can stand inside both quests at once.`,
        );
      }
    }
  }

  return faults;
}
