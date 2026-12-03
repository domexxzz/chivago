/**
 * Home after the split.
 *
 * HomeScreen.tsx was 1,696 lines against a project limit of 800: the screen,
 * its phone header, the hero, three national flags, the conditions card, the
 * doors, the place and shop cards with their category palette, the figures
 * and five smaller cards, all in one file. Nothing in it was wrong because it
 * was long. It was simply the file that every change to Home had to be made
 * in, read through and reviewed in.
 *
 * The pieces now live in `src/screens/home/`, the way Login's and Register's
 * do in `login/` and `register/`. What Home says and does is covered in
 * `home.test.ts`, which this split must leave passing unchanged; these
 * assertions are about the shape the split leaves behind.
 */

import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const path = (rel: string) => fileURLToPath(new URL(rel, import.meta.url));
const read = (rel: string) => readFileSync(path(rel), 'utf8');
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*/g, '');

const SCREEN = '../src/screens/HomeScreen.tsx';
const DIR = '../src/screens/home/';
const PIECES = existsSync(path(DIR)) ? readdirSync(path(DIR)).map((name) => `${DIR}${name}`) : [];

describe('HomeScreen after the split', () => {
  /** A ratchet, downward only. 1,696 is where this started. */
  const CEILING = 280;

  it('THE SCREEN FILE MAY ONLY GET SHORTER', () => {
    const lines = read(SCREEN).split('\n').length;
    assert.ok(lines <= CEILING, `HomeScreen.tsx is ${lines} lines; the ceiling is ${CEILING}`);
  });

  it('THE SCREEN FILE HOLDS THE SCREEN AND NOTHING ELSE', () => {
    /*
      Every section used to be a function at the foot of this file. A section
      added back here later is the file starting to grow again, so the rule is
      exact: one top-level function, and it is the screen.
    */
    const functions = [...strip(read(SCREEN)).matchAll(/^(?:export )?function (\w+)/gm)].map((m) => m[1]);
    assert.deepEqual(functions, ['HomeScreen']);
  });

  it('NO PIECE OF THE HOME SURFACE EXCEEDS THE PROJECT LIMIT', () => {
    assert.ok(PIECES.length > 0, 'src/screens/home/ is missing');
    for (const rel of PIECES) {
      const lines = read(rel).split('\n').length;
      assert.ok(lines <= 800, `${rel.slice(DIR.length - 5)} is ${lines} lines`);
    }
  });

  it('EVERY PIECE IS REACHED FROM THE SCREEN', () => {
    /*
      A piece nothing imports is dead on arrival, and it would still be counted
      by the colour ratchet next door - a file that is never drawn could hold
      colours the screen does not use. So each one is imported, by the screen
      or by a piece that the screen reaches.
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

  it('THE GAME SURFACE STAYS OFF EVERY PIECE OF HOME', () => {
    /*
      `components/game-surface.test.ts` keeps the game surface off Home because
      Home carries measured claims - the healthy score, the wallet - beside
      play. That test reads `HomeScreen.tsx` alone, so after the split it no
      longer sees the cards those claims are drawn on. This one does.
    */
    for (const rel of [SCREEN, ...PIECES]) {
      assert.doesNotMatch(
        read(rel),
        /from\s+['"][^'"]*components\/Game\.tsx['"]/,
        `${rel} reached for the game surface`,
      );
    }
  });
});
