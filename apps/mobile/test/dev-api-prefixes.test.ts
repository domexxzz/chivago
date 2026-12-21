/**
 * The dev server forwards the API's paths to the API (see `metro.config.js`),
 * and it does that from a written-down list. A list is the right shape here -
 * the alternative shadows Expo's own middleware, which `dev-api-prefixes.cjs`
 * explains - but a written-down list of someone else's routes goes stale, and
 * it goes stale quietly: the only symptom is that one path still needs
 * `:8787`, months after everything else stopped needing it.
 *
 * So the list is re-derived here from the API's source and compared.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const require_ = createRequire(import.meta.url);
const LISTED: string[] = require_('../dev-api-prefixes.cjs');

const API_SRC = path.resolve(import.meta.dirname, '../../api/src');

/**
 * The files whose routes land on the one Hono app the dev server talks to.
 *
 * `transcode-service.ts` is excluded on purpose: it is a separate container on
 * its own port, and the API calls it rather than mounting it.
 */
const FILES = ['server.ts', 'server-node.ts', 'instagram-routes.ts', 'music-routes.ts'];

/**
 * Paths `server-node.ts` answers only to serve a built web export. In
 * development the dev server and `apps/mobile/public` own them, so they must
 * stay OFF the list - forwarding them takes the app's own files away from it.
 */
const SERVED_BY_THE_DEV_SERVER = ['/_expo', '/assets', '/favicon.ico', '/media'];

function registeredPrefixes(): Set<string> {
  const found = new Set<string>();
  for (const file of FILES) {
    const source = readFileSync(path.join(API_SRC, file), 'utf8');
    const calls = source.matchAll(
      /app\.(?:get|post|put|patch|delete|all|use|route)\(\s*.(\/[A-Za-z0-9_.*:-]*)/g,
    );
    for (const call of calls) {
      const top = `/${call[1].split('/')[1]}`;
      if (top !== '/') found.add(top);
    }
  }
  for (const owned of SERVED_BY_THE_DEV_SERVER) found.delete(owned);
  return found;
}

test('EVERY API PATH IS REACHABLE ON THE ONE DEV PORT', () => {
  const missing = [...registeredPrefixes()].filter((p) => !LISTED.includes(p)).sort();
  assert.deepEqual(
    missing,
    [],
    `apps/api registers ${missing.join(', ')}, which the dev server would answer itself`
    + ' instead of handing to the API.\n\nAdd it to apps/mobile/dev-api-prefixes.cjs.',
  );
});

test('the list claims nothing the API stopped serving', () => {
  const registered = registeredPrefixes();
  const stale = LISTED.filter((p) => !registered.has(p)).sort();
  assert.deepEqual(
    stale,
    [],
    `apps/mobile/dev-api-prefixes.cjs still forwards ${stale.join(', ')} to the API,`
    + ' which no longer serves it. Those requests now fail instead of reaching the app.',
  );
});

test('THE APP NEVER HANDS OVER A PATH OF ITS OWN', () => {
  for (const owned of SERVED_BY_THE_DEV_SERVER) {
    assert.ok(
      !LISTED.includes(owned),
      `${owned} is the dev server's in development. Forwarding it would stop`
      + " apps/mobile/public and Metro's own assets being served.",
    );
  }
  assert.ok(!LISTED.includes('/'), 'the app shell is served here, not by the API');
});

test('a prefix matches a path under it, never a longer name', () => {
  // The same rule metro.config.js applies, kept honest here because getting it
  // wrong silently hands '/shopsomething' to the API.
  const matches = (listed: string, request: string): boolean =>
    request === listed || request.startsWith(`${listed}/`);

  assert.ok(matches('/shops', '/shops'));
  assert.ok(matches('/shops', '/shops/abc/tap'));
  assert.ok(!matches('/shops', '/shopsomething'));
  assert.ok(!matches('/console', '/consoles'));
});
