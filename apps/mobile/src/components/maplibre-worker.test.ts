import { strict as assert } from 'node:assert';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test, describe } from 'node:test';
import { URL, fileURLToPath } from 'node:url';

import { MAPLIBRE_WORKER_URL } from './maplibre-worker.ts';

/**
 * The one way the vendored MapLibre worker can go quietly wrong.
 *
 * `maplibre-worker.ts` points MapLibre at a copy of `maplibre-gl-worker.mjs`
 * that lives in `public/vendor/`, because MapLibre 6 cannot find its own
 * worker under Metro. A copy of a dependency's internals is a copy that can
 * drift: bump `maplibre-gl` and the app keeps serving last version's worker to
 * this version's library, which is a mismatch nothing else here would notice -
 * not the typecheck, not the export checks, not a screen test, because none of
 * them run a worker.
 *
 * So these hold the copy to the package, and the URL to the copy.
 *
 * The copy is not the package's own bytes: Safari before 16.4 refuses those,
 * and an older iPhone drew the satellite picture with no pins on it.
 * `scripts/vendor-maplibre-worker.mjs` rewrites the few lines it cannot read,
 * and the comparison here is with what that script makes today.
 */

const here = dirname(fileURLToPath(new URL(import.meta.url)));
const vendorDir = join(here, '..', '..', 'public', 'vendor');

/** What the script makes from the maplibre-gl that is actually installed. */
const { makeWorker } = await import(new URL('../../scripts/vendor-maplibre-worker.mjs', import.meta.url).href) as {
  makeWorker: () => { name: string; source: string };
};
const AGAIN = 'run `node scripts/vendor-maplibre-worker.mjs` in apps/mobile, and give MAPLIBRE_WORKER_URL the name it prints';

describe('the vendored MapLibre worker', () => {
  test('is named for the maplibre-gl version that is installed', () => {
    assert.equal(MAPLIBRE_WORKER_URL, `/vendor/${makeWorker().name}`, `maplibre-gl moved: ${AGAIN}`);
  });

  test('is what the script makes from the installed package, to the letter', () => {
    const { source } = makeWorker();
    const vendored = readFileSync(join(vendorDir, MAPLIBRE_WORKER_URL.replace('/vendor/', '')), 'utf8');
    // The sizes first, because a 538 KB diff tells nobody anything.
    assert.equal(vendored.length, source.length, `vendored worker is a different size: ${AGAIN}`);
    assert.ok(vendored === source, `vendored worker differs from the installed one: ${AGAIN}`);
    assert.match(vendored, /@license 3-Clause BSD/, 'the licence went with the rewrite');
  });

  test('is the only copy there: an old one is a file nobody loads', () => {
    const copies = readdirSync(vendorDir).filter((name) => name.startsWith('maplibre-gl-worker'));
    assert.deepEqual(copies, [MAPLIBRE_WORKER_URL.replace('/vendor/', '')]);
  });

  test('is served from /vendor, which _headers caches as immutable', () => {
    // The immutable year in public/_headers is only safe for a versioned name.
    assert.match(MAPLIBRE_WORKER_URL, /^\/vendor\/maplibre-gl-worker-\d+\.\d+\.\d+-safari15\.js$/);
  });
});
