/**
 * The Map tab after the split.
 *
 * MapScreen.tsx was 1,580 lines against a project limit of 800, and one
 * function in it ran to 1,185: the header with the points card, the offline
 * banner and its cache panel, the filters, the view chips, the wind-and-current
 * panel, the map, the list, the planning doors, the full-screen map and the
 * cards that rise over it. Nothing in it was wrong because it was long. It was
 * simply the file every change to the Map tab had to be made in, and the next
 * change is a new layout.
 *
 * The pieces now live in `src/screens/map/`, the way Home's do in `home/`.
 * What the Map tab says and does is covered by the screen tests that mount it
 * (bus, campus, fair, near-you, offline-map, coastal-drift-expiry), which this
 * split leaves passing unchanged; these assertions are about the shape it
 * leaves behind.
 */

import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const path = (rel: string) => fileURLToPath(new URL(rel, import.meta.url));
const read = (rel: string) => readFileSync(path(rel), 'utf8');
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*/g, '');

const SCREEN = '../src/screens/MapScreen.tsx';
const DIR = '../src/screens/map/';
const PIECES = existsSync(path(DIR)) ? readdirSync(path(DIR)).map((name) => `${DIR}${name}`) : [];

describe('MapScreen after the split', () => {
  /** A ratchet, downward only. 1,580 is where this started. */
  const CEILING = 771;

  it('THE SCREEN FILE MAY ONLY GET SHORTER', () => {
    const lines = read(SCREEN).split('\n').length;
    assert.ok(lines <= CEILING, `MapScreen.tsx is ${lines} lines; the ceiling is ${CEILING}`);
  });

  it('THE SCREEN FILE HOLDS THE SCREEN AND NOTHING ELSE', () => {
    /*
      The header, the selection cards and the quests strip were functions at
      the foot of this file, exported from it for the tests. One added back
      here later is the file starting to grow again, so the rule is exact:
      one top-level function, and it is the screen.
    */
    const functions = [...strip(read(SCREEN)).matchAll(/^(?:export )?function (\w+)/gm)].map((m) => m[1]);
    assert.deepEqual(functions, ['MapScreen']);
  });

  it('NO PIECE OF THE MAP SURFACE EXCEEDS THE PROJECT LIMIT', () => {
    assert.ok(PIECES.length > 0, 'src/screens/map/ is missing');
    for (const rel of PIECES) {
      const lines = read(rel).split('\n').length;
      assert.ok(lines <= 800, `${rel.slice(DIR.length - 4)} is ${lines} lines`);
    }
  });

  it('EVERY PIECE IS REACHED FROM THE SCREEN', () => {
    /*
      A piece nothing imports is dead on arrival, and the colour ratchet next
      door would still count it - a file that is never drawn could hold
      colours the tab does not use. So each one is imported, by the screen or
      by a piece that the screen reaches.
    */
    const reached = new Set<string>();
    const walk = (rel: string) => {
      const here = new URL(rel, import.meta.url);
      for (const found of read(rel).matchAll(/from '(\.[^']+\.tsx?)'/g)) {
        const dep = new URL(found[1] ?? '', here).href;
        const piece = PIECES.find((p) => new URL(p, import.meta.url).href === dep);
        if (piece && !reached.has(piece)) {
          reached.add(piece);
          walk(piece);
        }
      }
    };
    walk(SCREEN);
    assert.deepEqual(PIECES.filter((p) => !reached.has(p)), [], 'these pieces are never imported');
  });
});
