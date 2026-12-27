/**
 * Make the MapLibre worker we serve, from the maplibre-gl that is installed.
 *
 *   node scripts/vendor-maplibre-worker.mjs
 *
 * MapLibre 6 ships its worker for current browsers, with class `static { }`
 * blocks in it. Safari before 16.4 refuses the whole file over one of those,
 * and the map then drew the satellite picture with no pins, no roads and no
 * names. Metro rewrites the rest of the library on its way into the bundle,
 * but the worker is served as a plain file, so nothing did the same for it.
 *
 * The page and the worker find each other's classes by names written out as
 * text, so making the names inside short again does not come between them.
 *
 * Run it after moving maplibre-gl; `maplibre-worker.test.ts` says when.
 */

import { readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { transformSync } from 'esbuild';

const VENDOR = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'vendor');
const PREFIX = 'maplibre-gl-worker-';

/** @returns {{ name: string, source: string }} the file to serve, and what is in it. */
export const makeWorker = () => {
  const manifest = createRequire(import.meta.url).resolve('maplibre-gl/package.json');
  const { version } = JSON.parse(readFileSync(manifest, 'utf8'));
  const shipped = readFileSync(join(dirname(manifest), 'dist', 'maplibre-gl-worker.mjs'), 'utf8');
  const { code } = transformSync(shipped, {
    format: 'esm', target: 'safari15.4', minify: true, legalComments: 'inline', charset: 'utf8',
  });
  return { name: `${PREFIX}${version}-safari15.js`, source: code };
};

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { name, source } = makeWorker();
  for (const old of readdirSync(VENDOR)) if (old.startsWith(PREFIX) && old !== name) rmSync(join(VENDOR, old));
  writeFileSync(join(VENDOR, name), source);
  console.log(`[chivago] /vendor/${name}, ${Math.round(source.length / 1024)} KB`);
}
