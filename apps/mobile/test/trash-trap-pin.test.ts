import { strict as assert } from 'node:assert';
import { test, describe } from 'node:test';
import { readFileSync } from 'node:fs';

const TERRAIN_MAP = readFileSync(
  new URL('../src/components/TerrainMap.tsx', import.meta.url), 'utf8',
);
/** Where both web maps build the trap's mark and its label. */
const MARKS = readFileSync(
  new URL('../src/components/map-marks.ts', import.meta.url), 'utf8',
);
const FLAT_MAP = readFileSync(
  new URL('../src/components/FlatSatelliteMap.tsx', import.meta.url), 'utf8',
);

/**
 * THE TRASH TRAP PIN (CHV-37).
 *
 * `trapsIn` ships empty - no trap is in any water - so this loop draws
 * nothing today and these tests guard the wiring rather than a rendering.
 * The point of CHV-37's one piece of software is that seeding a trap after
 * the 18-20 Dec field trip lights the pin up with no other change, and a
 * pin that quietly stopped being drawn would not be noticed by any test
 * that only looks at what is on screen now.
 */
describe('the map is ready to draw a trash trap and refuses to draw a plan', () => {
  test('traps are derived from core the way piers are, not threaded in', () => {
    assert.match(TERRAIN_MAP, /trapsIn\(area\.key\)/,
      'the map stopped asking core for the traps of its area');
    assert.ok(!/trapsIn\(\)/.test(TERRAIN_MAP), 'traps are being read without an area');
    assert.match(FLAT_MAP, /trapsIn\(props\.area\.key\)/, 'the 2D map does not draw the area\'s traps');
  });

  test('a proposed spot is not drawn, on either map', () => {
    for (const [name, text] of [['the island map', TERRAIN_MAP], ['the 2D map', FLAT_MAP]] as const) {
      assert.match(text, /\.filter\(\(t\) => !t\.proposed\)/,
        `${name} draws proposed traps, so a pin would send somebody to a beach to see a plan`);
    }
  });

  test('the pin carries the catch, and gets it from sayCaught', () => {
    assert.match(MARKS, /sayCaught\(trap\)/,
      'the pin label stopped using sayCaught, which is what refuses to turn an unweighed trap into a zero');
  });

  test('a trap does not wear the pier mark', () => {
    const trapMark = MARKS.slice(MARKS.indexOf('export function trapMarkEl'));
    assert.match(trapMark.slice(0, 400), /'cg-trap'/, 'the trap lost its own pin class');
    assert.match(trapMark.slice(0, 400), /TRAP_SVG/, 'the trap lost its own mark');
    assert.ok(!/PIER_SVG/.test(trapMark.slice(0, 400)),
      'the trap pin draws the pier mark, so the two are indistinguishable on the map');
    for (const text of [TERRAIN_MAP, FLAT_MAP]) {
      const loop = text.slice(text.indexOf('trapsIn('));
      assert.match(loop.slice(0, 300), /trapMarkEl\(trap\)/, 'a map builds its trap some other way');
    }
  });
});
