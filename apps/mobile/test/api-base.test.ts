/**
 * Which address the app calls.
 *
 * Four situations, and the cost of confusing them is not a stack trace: it is
 * a build that quietly talks to the wrong machine, which is the kind of thing
 * that is found in front of an audience. So each is pinned here.
 *
 * `resolveApiBase` is called per test rather than read once, because the whole
 * question is what it does under different environments.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveApiBase, demoMatchBase, SAME_ORIGIN } from '../src/api/api-base.ts';

/** Put the environment and the browser back however the test found them. */
function withEnv(
  { url, origin }: { url?: string; origin?: string | null },
  body: () => void,
): void {
  const hadUrl = 'EXPO_PUBLIC_API_URL' in process.env;
  const previousUrl = process.env.EXPO_PUBLIC_API_URL;
  const hadWindow = 'window' in globalThis;
  const previousWindow = (globalThis as { window?: unknown }).window;

  if (url === undefined) delete process.env.EXPO_PUBLIC_API_URL;
  else process.env.EXPO_PUBLIC_API_URL = url;

  if (origin === undefined) delete (globalThis as { window?: unknown }).window;
  else (globalThis as { window?: unknown }).window = { location: origin === null ? undefined : { origin } };

  try {
    body();
  } finally {
    if (hadUrl) process.env.EXPO_PUBLIC_API_URL = previousUrl;
    else delete process.env.EXPO_PUBLIC_API_URL;
    if (hadWindow) (globalThis as { window?: unknown }).window = previousWindow;
    else delete (globalThis as { window?: unknown }).window;
  }
}

test('A BROWSER CALLS THE ADDRESS IT WAS OPENED AT', () => {
  // The dev server forwards the API's paths, so this reaches the API and does
  // it without a CORS preflight. One address to open and one to pass on.
  withEnv({ origin: 'http://localhost:8081' }, () => {
    assert.equal(resolveApiBase(), 'http://localhost:8081');
  });
});

test('OPENING THE APP FROM ANOTHER MACHINE WORKS', () => {
  // This is the case that was broken rather than merely awkward: `localhost`
  // from a phone is the phone.
  withEnv({ origin: 'http://192.168.1.42:8081' }, () => {
    assert.equal(resolveApiBase(), 'http://192.168.1.42:8081');
  });
});

test('a device build still has to be told, and still is', () => {
  // React Native has `window` but no `window.location`, so there is no page to
  // take an address from and the default has to stand.
  withEnv({ origin: null }, () => {
    assert.equal(resolveApiBase(), 'http://localhost:8787');
  });
  withEnv({}, () => {
    assert.equal(resolveApiBase(), 'http://localhost:8787');
  });
});

test('AN EXPLICIT ADDRESS BEATS THE PAGE IT IS ON', () => {
  // What a developer testing against a LAN API, a staging host or a colleague's
  // machine relies on. Being overridden by the browser would be silent.
  withEnv({ url: 'http://192.168.1.42:8787', origin: 'http://localhost:8081' }, () => {
    assert.equal(resolveApiBase(), 'http://192.168.1.42:8787');
  });
});

test('the live export is untouched: same-origin still means the empty prefix', () => {
  withEnv({ url: SAME_ORIGIN, origin: 'https://chivago.example' }, () => {
    assert.equal(resolveApiBase(), '');
  });
});

test('the demo export is untouched', () => {
  // `export:demo` sets this, and its in-process server answers everything.
  withEnv({ url: 'http://localhost:8787', origin: 'http://localhost:4173' }, () => {
    assert.equal(resolveApiBase(), 'http://localhost:8787');
  });
});

test('THE DEMO SERVER NEVER MATCHES EVERY REQUEST IN THE WORLD', () => {
  /*
    `installDemoServer` tests `url.startsWith(base)`. An empty base matches
    every URL ever passed to fetch - Metro's own included - so the one case
    where the base is empty must not reach it. This is the guard on that.
  */
  withEnv({ url: SAME_ORIGIN, origin: 'https://chivago.example' }, () => {
    assert.equal(resolveApiBase(), '');
    assert.notEqual(demoMatchBase(), '');
    assert.equal(demoMatchBase(), SAME_ORIGIN);
  });
});

test('otherwise the demo server matches exactly what the app calls', () => {
  // The two used to be worked out separately. In a browser they disagreed, and
  // a demo server watching for a prefix nobody requests does nothing at all.
  withEnv({ origin: 'http://localhost:8081' }, () => {
    assert.equal(demoMatchBase(), resolveApiBase());
  });
  withEnv({ url: 'http://localhost:8787' }, () => {
    assert.equal(demoMatchBase(), resolveApiBase());
  });
  withEnv({ origin: null }, () => {
    assert.equal(demoMatchBase(), resolveApiBase());
  });
});

test('a page served over https keeps its scheme', () => {
  withEnv({ origin: 'https://tunnel.example.com' }, () => {
    assert.equal(resolveApiBase(), 'https://tunnel.example.com');
  });
});

test('a base never ends in a slash, because every caller appends one', () => {
  // `${API_BASE}/devices` is the shape used throughout client.ts.
  for (const origin of ['http://localhost:8081', 'https://tunnel.example.com']) {
    withEnv({ origin }, () => {
      assert.ok(!resolveApiBase().endsWith('/'), `${origin} produced a trailing slash`);
    });
  }
});

test('THE SUITE ITSELF CANNOT REACH A REAL SERVER', () => {
  /*
    The regression this exists for. The fallback below - localhost:8787 when
    there is no page to take an origin from - is right on a phone in
    development and a trap in here, where there is no window either. With a
    developer's `pnpm api` running, unit tests reached that live database:
    `/config` answered `storiesAutoApprove: true`, and a check-in story
    stopped counting as pending. One test then failed on a machine with a
    server up and passed on one without.

    `test/register.mjs` pins the base so an unstubbed fetch fails instead of
    finding somebody's data. If that pin is ever lifted, this fails first and
    says why, rather than some unrelated screen test failing on one machine.
  */
  const pinned = process.env.EXPO_PUBLIC_API_URL ?? '';
  assert.match(pinned, /^http:\/\/127\.0\.0\.1:9$/, 'register.mjs must pin the base to the discard port');
  assert.equal(resolveApiBase(), pinned, 'and the resolver must honour the pin');
  assert.doesNotMatch(pinned, /:(8787|8081|3000|4173)\b/, 'never a port a developer actually runs');
});
