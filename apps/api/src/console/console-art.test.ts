/**
 * The console's pictures: the module against the folder, and how they are served.
 *
 * The same guard as `stylesheet.test.ts`. On Cloudflare the module is all there
 * is, so a picture changed in the folder and not rebuilt is a picture nobody sees.
 */
import { strict as assert } from 'node:assert';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';

import { openTestDb } from '../db-node.ts';
import { CONSOLE_ART } from './console-art.ts';
import { consoleRoutes } from './routes.ts';

const FOLDER = join(import.meta.dirname, '..', '..', 'public', 'console-art');
const files = readdirSync(FOLDER).filter((file) => file.endsWith('.webp')).sort();

describe('the console art module', () => {
  test('holds exactly what is in public/console-art', () => {
    const fromFolder = Object.fromEntries(files.map((file) => [file.replace('.webp', ''), readFileSync(join(FOLDER, file)).toString('base64')]));
    assert.deepEqual({ ...CONSOLE_ART }, fromFolder, 'stale: run `node scripts/build-console-art.mjs`');
  });

  test('stays small enough to arrive on an island signal', () => {
    const sizes = files.map((file) => statSync(join(FOLDER, file)).size);
    assert.ok(Math.max(...sizes) <= 60_000, `largest is ${Math.max(...sizes)} bytes`);
    assert.ok(sizes.reduce((sum, size) => sum + size, 0) <= 220_000);
  });
});

describe('serving it', () => {
  const app = consoleRoutes(openTestDb());

  test('a picture needs no session: the sign-in page shows it', async () => {
    const res = await app.request('/assets/art/logo.webp');
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'image/webp');
    assert.equal(Buffer.from(await res.arrayBuffer()).toString('base64'), CONSOLE_ART.logo);
  });

  test('a name that is not a picture is not found', async () => {
    for (const name of ['nothing.webp', 'constructor.webp', '__proto__.webp']) {
      assert.equal((await app.request(`/assets/art/${name}`)).status, 404, name);
    }
  });

  test('nothing else opens by looking like a picture', async () => {
    assert.equal((await app.request('/history/assets/art/logo.webp')).status, 303);
  });
});
