/**
 * How heavy the pictures the app ships are allowed to be.
 *
 * Forty-five pictures, nearly all PNG drawings, were 70 of the app's 72 MB.
 * One new phone loaded about 20 MB for the home and quest pages, so a hall of
 * two hundred on one Wi-Fi would have pulled 4 GB before anybody saw a quest.
 */

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const HEAVIEST_KB = 400;
/** A JPEG photograph is packed already, and opens with its own place's page. */
const HEAVIEST_PHOTO_KB = 600;
const limitFor = (file: string) => (/\.jpe?g$/i.test(file) ? HEAVIEST_PHOTO_KB : HEAVIEST_KB);
const APP = fileURLToPath(new URL('..', import.meta.url));
const CORE = join(APP, '../../packages/core/src');
const IMPORTED = /(?:from|require\()\s*['"](\.{1,2}\/[^'"]*\.(?:png|jpe?g|webp))['"]/gi;
/** Not bundled but fetched by path: place photographs, the mascot who greets. */
const FETCHED = /['"](\/media\/[^'"]*\.(?:png|jpe?g|webp))['"]/gi;

const codeIn = (dir: string) => readdirSync(dir, { recursive: true, encoding: 'utf8' })
  .filter((f) => /\.tsx?$/.test(f) && !f.endsWith('.test.ts'))
  .map((f) => join(dir, f));

const code = [join(APP, 'App.tsx'), ...codeIn(join(APP, 'src')), ...codeIn(CORE)]
  .map((file) => ({ file, text: readFileSync(file, 'utf8') }));
const shipped = new Set(code.flatMap(({ file, text }) => [
  ...[...text.matchAll(IMPORTED)].map((m) => join(dirname(file), m[1])),
  ...[...text.matchAll(FETCHED)].map((m) => join(APP, 'public', m[1])),
]));

describe('the pictures the app ships', () => {
  test('are found at all, so the rest of this means something', () => {
    assert.ok(shipped.size > 130, `only ${shipped.size} pictures found`);
  });

  test(`none is over ${HEAVIEST_KB} KB, or ${HEAVIEST_PHOTO_KB} for a photograph`, () => {
    const heavy = [...shipped]
      .map((file) => ({ file, kb: Math.round(statSync(file).size / 1024) }))
      .filter(({ file, kb }) => kb > limitFor(file))
      .map(({ file, kb }) => `${relative(APP, file)} is ${kb} KB`);
    assert.deepEqual(heavy, [], 'make them lighter with: python scripts/lighten-pictures.py <file>');
  });
});
