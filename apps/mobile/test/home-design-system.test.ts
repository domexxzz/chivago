/**
 * Where Home's colours come from.
 *
 * Home is the screen everybody lands on after the door, and it had drifted
 * furthest from the design system: 61 distinct hard-coded colours in one
 * file. The brand blue alone was typed out by hand 14 times, even though it
 * is exactly the `brand` token. Text came in seven inks a few units apart, and
 * greys came from both Tailwind and Material. None of that was a decision.
 * Each was a value picked at the call site, which is how a screen ends up
 * looking almost, but not quite, like the rest of the app.
 *
 * These assertions are only about where colours come from. What Home says
 * and does is covered in `home.test.ts`.
 */

import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const path = (rel: string) => fileURLToPath(new URL(rel, import.meta.url));
const read = (rel: string) => readFileSync(path(rel), 'utf8');
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*/g, '');

describe('HomeScreen and the design system', () => {
  /*
    THE WHOLE HOME SURFACE, not just the screen file.

    This read `HomeScreen.tsx` alone, back when that file was all of Home.
    Once the sections moved into `src/screens/home/`, reading only the screen
    would have made every assertion below pass for the wrong reason: the
    colours would not have gone anywhere, they would have moved next door. A
    ratchet you can satisfy by moving code is not a ratchet.
  */
  const DIR = '../src/screens/home/';
  const PIECES = [
    '../src/screens/HomeScreen.tsx',
    ...(existsSync(path(DIR)) ? readdirSync(path(DIR)).map((name) => `${DIR}${name}`) : []),
  ];
  /* Comments come off: the ratchet measures colours in code, not in prose. */
  const SOURCE = strip(PIECES.map(read).join('\n'));
  const UPPER = SOURCE.toUpperCase();
  const hexes = () => new Set((SOURCE.match(/#[0-9A-Fa-f]{6}\b/g) ?? []).map((x) => x.toUpperCase()));

  /**
   * A RATCHET, and it may only go down. 61 is where this started.
   *
   * It does not demand zero. What is left is specified by somebody else or
   * has no token to carry it:
   *  - the two sea tones in the ocean illustration;
   *  - the place-category palette (seven accent and pale pairs) that tells a
   *    beach from a museum at a glance. It is a categorical scale, which
   *    belongs in the tokens as one validated set rather than inline, but
   *    that is a palette decision for its own change.
   *
   * 24 until the language menu stopped drawing flags (UX review item 9): a
   * flag names a country, not a language, and its eight colours went with it.
   */
  const CEILING = 16;

  it('HARD-CODED COLOURS MAY ONLY DECREASE', () => {
    const found = hexes();
    assert.ok(
      found.size <= CEILING,
      `Home has ${found.size} distinct hard-coded colours; the ceiling is ${CEILING}. `
      + `Found: ${[...found].sort().join(' ')}`,
    );
  });

  it('THE COUNT REACHES EVERY PIECE OF HOME', () => {
    /*
      The ceiling above is only as good as the list of files it reads, and
      that list is "the screen, and everything in home/". A piece put
      anywhere else under `src/screens/` would draw on Home without being
      counted, so none may be: whatever the pieces import from the screens
      folder has to be one of them.

      Shared components are not counted here on purpose. `SeaAndSky`,
      `ShopCategory`, the shell's backdrop and the guide's language flags are
      drawn on other screens too, and their colours are theirs to answer for,
      not Home's.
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
    assert.deepEqual([...outside], [], 'Home draws on these, and the ceiling does not count them');
  });

  it('THE BRAND BLUE IS THE TOKEN, NOT A COPY OF IT', () => {
    // #0077B6 IS `color.brand`. Fourteen hand-typed copies meant fourteen
    // places a brand change would have to be found by search.
    assert.ok(!UPPER.includes('#0077B6'), 'write color.brand, not its value');
  });

  it('TEXT IS ONE INK, NOT SEVEN', () => {
    // All within a few units of the `text` token (#0E2A4F), each picked at
    // a call site. Side by side they read as a slightly different app.
    for (const ink of ['#123B64', '#102F55', '#0F2942', '#003B52', '#03045E', '#2B2D42', '#082E53']) {
      assert.ok(!UPPER.includes(ink), `${ink} is a hand-mixed ink; text is color.text`);
    }
  });

  it('NO GREYS OR REDS BORROWED FROM OTHER DESIGN SYSTEMS', () => {
    const borrowed: Record<string, string> = {
      '#B91C1C': 'Tailwind red-700',
      '#0284C7': 'Tailwind sky-600',
      '#607D8B': 'Material blue-grey 500',
      '#78909C': 'Material blue-grey 400',
    };
    for (const [hex, from] of Object.entries(borrowed)) {
      assert.ok(!UPPER.includes(hex), `${hex} is ${from}, not a ChivarGo token`);
    }
  });

  it('A SHOP WITH NO KNOWN CATEGORY WEARS THE SHARED FALLBACK', () => {
    // `components/ShopCategory.tsx` already owns the fallback for exactly
    // this case. Home had its own, in purple, so the same unknown shop
    // looked different here from everywhere else. Home draws no shop cards
    // now - services went to the Local Picks tab with UX review item 5 - so
    // what is left to hold is that the purple does not come back.
    assert.ok(!UPPER.includes('#6261AF') && !UPPER.includes('#EFEEFF'), 'Home carries its own fallback colours');
  });
});
