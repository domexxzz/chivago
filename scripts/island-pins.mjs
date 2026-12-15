/**
 * Can this pin stand here? Asked on the beach, answered before you walk off it.
 *
 *   node --experimental-strip-types scripts/island-pins.mjs
 *   node --experimental-strip-types scripts/island-pins.mjs \
 *     --pin SG-09=13.133440,100.807610 --pin SG-10=13.129700,100.807900
 *
 * WHY THIS EXISTS. The six shoreline pins came off the published coastline,
 * not off the island: each sits 0 m from the shore it credits, and none of
 * them has been stood on. A coastline is not a path, so some of these points
 * are cliff, water or somebody's land, and whoever walks the island on
 * 18-20 December 2026 has to move them to ground a person can reach.
 *
 * Moving a pin is two decisions at once, and only the first is visible.
 *
 *   The FENCE. Two pins closer than their two radii put one person inside two
 *   quests at the same moment. Obvious enough once it happens.
 *
 *   The SHORELINE. `coastalCalibration` credits a weighed proof to the segment
 *   nearest the PIN, not nearest the walker. Carry a pin past the halfway line
 *   to its neighbour and two quests credit one shoreline: six become five,
 *   `rankAgreement` returns null, and the calibration page is blank. Nothing
 *   warns anybody. Proofs still submit, weigh and approve. The table is simply
 *   empty days later, when the tide has taken what would have filled it.
 *
 * You cannot see the second one from a beach. That is the whole reason for
 * this script: it is the arithmetic, run against the same coastline file and
 * through the same function the Worker's calibration uses, so a yes here and a
 * yes in production are the same yes.
 *
 * IT NEEDS NO NETWORK. The coastline is a committed file and the pins are in
 * the seed, so this answers on a laptop with no signal, which is the condition
 * it was written for.
 *
 * WHAT IT DOES NOT KNOW: whether a human being can stand there. That is the
 * one question only the person holding the phone can answer, and this script
 * never pretends to. It checks that the ground you chose still means what the
 * quest says it means.
 */

import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    pin: { type: 'string', multiple: true, default: [] },
    json: { type: 'boolean', default: false },
    help: { type: 'boolean', short: 'h', default: false },
  },
});

if (values.help) {
  console.log(`
  node --experimental-strip-types scripts/island-pins.mjs [--pin CODE=lat,lng]... [--json]

  With no --pin, measures the six pins exactly as they are seeded.
  Each --pin moves one of them to where you are standing and re-measures all six.
  Exits non-zero if anything is wrong, so it can gate a commit as well as a walk.
`);
  process.exit(0);
}

/*
  The overrides are parsed before anything is loaded, so a typo costs a second
  rather than a module graph. `SG-9` is accepted for `SG-09` because that is
  what a cold thumb types.
*/
const moved = new Map();
for (const raw of values.pin) {
  const match = /^([A-Za-z]+)-?(\d+)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)$/.exec(raw.trim());
  if (!match) {
    console.error(`cannot read --pin ${raw}; expected SG-09=13.133267,100.807669`);
    process.exit(2);
  }
  const [, prefix, number, lat, lng] = match;
  const code = `${prefix.toUpperCase()}-${number.padStart(2, '0')}`;
  const position = { lat: Number(lat), lng: Number(lng) };
  if (Math.abs(position.lat) > 90 || Math.abs(position.lng) > 180) {
    console.error(`--pin ${code}: ${position.lat},${position.lng} is not a coordinate`);
    process.exit(2);
  }
  moved.set(code, position);
}

const core = await import('../packages/core/src/index.ts');

const island = JSON.parse(
  readFileSync(new URL('../apps/mobile/public/islands/koh-sichang.drift.json', import.meta.url), 'utf8'),
);

const pins = core.SEED_QUESTS
  .filter((quest) => quest.id.startsWith('q-sg-shore-'))
  .map((quest) => {
    const override = moved.get(quest.code);
    return {
      code: quest.code,
      segment: Number(quest.id.slice('q-sg-shore-'.length)),
      lat: override ? override.lat : quest.lat,
      lng: override ? override.lng : quest.lng,
      geofenceRadiusM: quest.geofenceRadiusM,
      movedHere: Boolean(override),
    };
  });

for (const code of moved.keys()) {
  if (!pins.some((pin) => pin.code === code)) {
    console.error(`--pin ${code}: no seeded shoreline quest has that code`);
    process.exit(2);
  }
}

const readings = core.readShorePins(island.segments, pins);
const faults = core.shorePinFaults(readings);

if (values.json) {
  console.log(JSON.stringify({ readings, faults }, null, 2));
  process.exit(faults.length ? 1 : 0);
}

console.log('');
console.log('  pin     shoreline   on it   room to move   fence');
console.log('  ------  ---------   -----   ------------   ---------------');
for (const reading of readings) {
  const { pin } = reading;
  const held = reading.creditsSegment === pin.segment;
  /*
    The margin is printed against the fence it has to beat rather than on its
    own, because "148 m" means nothing at arm's length and "148 of 120" means
    you have room.
  */
  const room = `${reading.marginM.toFixed(0)} of ${pin.geofenceRadiusM} m`;
  const nearestOther = Math.min(
    ...readings
      .filter((other) => other.pin.code !== pin.code)
      .map((other) => core.metresBetween(pin, other.pin)),
  );
  const clearance = nearestOther - pin.geofenceRadiusM * 2;
  console.log(
    `  ${pin.code}${pin.movedHere ? '*' : ' '}  `
    + `${held ? `seg ${String(pin.segment).padStart(2)}` : `SEG ${reading.creditsSegment} !`}`.padEnd(12)
    + `${reading.metresToCredited.toFixed(0).padStart(4)} m   `
    + `${room.padEnd(15)}`
    + `${clearance >= 0 ? `+${clearance.toFixed(0)}` : clearance.toFixed(0)} m`,
  );
}
if (moved.size) console.log('\n  * moved by --pin, not yet saved to the seed');

console.log('');
if (faults.length === 0) {
  const distinct = new Set(readings.map((reading) => reading.creditsSegment)).size;
  console.log(`  OK. ${readings.length} pins on ${distinct} distinct shorelines, every margin inside its fence.`);
  console.log('  If a person can stand on each of these, the placement is good.');
  console.log('');
  process.exit(0);
}

console.log(`  ${faults.length} problem${faults.length > 1 ? 's' : ''}:`);
console.log('');
for (const fault of faults) console.log(`   - ${fault}`);
console.log('');
console.log('  Do not leave the beach on a red line: move the pin and run this again.');
console.log('');
process.exit(1);
