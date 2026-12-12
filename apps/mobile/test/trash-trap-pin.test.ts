import { strict as assert } from 'node:assert';
import { test, describe } from 'node:test';
import { readFileSync } from 'node:fs';

const TERRAIN_MAP = readFileSync(
  new URL('../src/components/TerrainMap.tsx', import.meta.url), 'utf8',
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
  });

  test('a proposed spot is not drawn', () => {
    assert.match(TERRAIN_MAP, /\.filter\(\(t\) => !t\.proposed\)/,
      'the map draws proposed traps, so a pin would send somebody to a beach to see a plan');
  });

  test('the pin carries the catch, and gets it from sayCaught', () => {
    assert.match(TERRAIN_MAP, /sayCaught\(trap\)/,
      'the pin label stopped using sayCaught, which is what refuses to turn an unweighed trap into a zero');
  });

  test('a trap does not wear the pier mark', () => {
    assert.match(TERRAIN_MAP, /cg-trap/, 'the trap lost its own pin class');
    assert.match(TERRAIN_MAP, /TRAP_SVG/, 'the trap lost its own mark');
    const trapLoop = TERRAIN_MAP.slice(TERRAIN_MAP.indexOf('trapsIn(area.key)'));
    assert.ok(!/PIER_SVG/.test(trapLoop.slice(0, 1200)),
      'the trap pin draws the pier mark, so the two are indistinguishable on the map');
  });
});
