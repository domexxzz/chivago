/**
 * Where the Map tab's colours come from.
 *
 * Not where they should come from yet. The Map tab carries 62 distinct
 * hard-coded colours, the most of any screen left (#165), and moving them onto
 * the tokens comes with the new layout rather than before it: most of them
 * sit on the stacked filter cards and the points card that the layout
 * replaces, and mapping colours on a surface about to be taken away is work
 * done twice. What this holds in the meantime is the count.
 */

import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const path = (rel: string) => fileURLToPath(new URL(rel, import.meta.url));
const read = (rel: string) => readFileSync(path(rel), 'utf8');
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*/g, '');

describe('MapScreen and the design system', () => {
  /*
    THE WHOLE MAP SURFACE, not just the screen file.

    Once the pieces moved into `src/screens/map/`, the screen file alone holds
    5 of the 62. Reading only it would make the ceiling below pass for the
    wrong reason: the colours did not go anywhere, they moved next door. A
    ratchet you can satisfy by moving code is not a ratchet.
  */
  const DIR = '../src/screens/map/';
  const PIECES = [
    '../src/screens/MapScreen.tsx',
    ...(existsSync(path(DIR)) ? readdirSync(path(DIR)).map((name) => `${DIR}${name}`) : []),
  ];
  /* Comments come off: the ratchet measures colours in code, not in prose. */
  const SOURCE = strip(PIECES.map(read).join('\n'));
  const hexes = () => new Set((SOURCE.match(/#[0-9A-Fa-f]{6}\b/g) ?? []).map((x) => x.toUpperCase()));

  /*
    A RATCHET, and it may only go down. 62 is where this started; the new
    layout took the points card and its colours off the tab (52), and the
    three that were a token already under another spelling - white, the
    brand blue, neutral800 - now say so (49). What is left has no exact
    token, so each one is a design decision, not a find-and-replace.
  */
  const CEILING = 49;

  it('HARD-CODED COLOURS MAY ONLY DECREASE', () => {
    const found = hexes();
    assert.ok(
      found.size <= CEILING,
      `The Map tab has ${found.size} distinct hard-coded colours; the ceiling is ${CEILING}. `
      + `Found: ${[...found].sort().join(' ')}`,
    );
  });

  it('THE COUNT REACHES EVERY PIECE OF THE MAP TAB', () => {
    /*
      The ceiling is only as good as the list of files it reads, and that
      list is "the screen, and everything in map/". A piece put anywhere else
      under `src/screens/` would draw on the Map tab without being counted,
      so none may be: whatever the pieces import from the screens folder has
      to be one of them.

      Shared components are not counted here on purpose. `SamuiMap`, the
      banners and the shell's backdrops are drawn on other screens too, and
      their colours are theirs to answer for, not the Map tab's.
    */
    const counted = new Set(PIECES.map((rel) => new URL(rel, import.meta.url).href));
    const outside = new Set<string>();
    for (const rel of PIECES) {
      const here = new URL(rel, import.meta.url);
      for (const found of read(rel).matchAll(/from '(\.[^']+\.tsx?)'/g)) {
        const dep = new URL(found[1] ?? '', here);
        if (dep.pathname.includes('/src/screens/') && !counted.has(dep.href)) {
          outside.add(dep.pathname.slice(dep.pathname.indexOf('/src/') + 1));
        }
      }
    }
    assert.deepEqual([...outside], [], 'The Map tab draws on these, and the ceiling does not count them');
  });
});
