/**
 * Where the API is, decided once.
 *
 * `client.ts` builds every request from this and `index.js` matches the demo
 * server's interception against it. They used to work it out separately from
 * the same environment variable, which was fine only for as long as both
 * arrived at the same string - and in the browser they no longer do.
 */

/**
 * THE SENTINEL. `same-origin` means "whatever host served this page", which is
 * the only value that survives a tunnel handing out a fresh random name every
 * run, and it is what `export:live` sets. An empty string would do the same job
 * and be indistinguishable from an unset variable - exactly the ambiguity that
 * produces a build pointing at localhost in front of an audience.
 */
export const SAME_ORIGIN = 'same-origin';

/** Where the API listens when nothing says otherwise. `PORT` in the API. */
const LOCAL_API = 'http://localhost:8787';

/**
 * The page's own address, or null anywhere that is not a browser.
 *
 * React Native defines `window` but not `window.location`, so this is also the
 * test for "is this a browser at all" - and it is a cheaper one than importing
 * `Platform`, which matters because `index.js` reaches this before React.
 */
function pageOrigin(): string | null {
  const origin = typeof window === 'undefined' ? undefined : window.location?.origin;
  return typeof origin === 'string' && origin.startsWith('http') ? origin : null;
}

/**
 * ON THE WEB, THE API IS WHEREVER THE PAGE CAME FROM.
 *
 * The dev server forwards the API's paths to it (`metro.config.js`), so a page
 * on :8081 reaches the API through :8081. That is worth having for its own
 * sake - one address to open, one to tell somebody else, and every request
 * same-origin, which is a CORS preflight saved on each one - but it also fixes
 * a case that simply did not work: opening the app from a phone or another
 * machine on the LAN, where `localhost` was the device, not the laptop.
 *
 * An explicit `EXPO_PUBLIC_API_URL` still wins, which is what keeps a device
 * build and both exports exactly as they were.
 */
export function resolveApiBase(): string {
  const configured = process.env.EXPO_PUBLIC_API_URL;
  if (configured === SAME_ORIGIN) return '';
  if (configured) return configured;
  return pageOrigin() ?? LOCAL_API;
}

export const API_BASE = resolveApiBase();

/**
 * The prefix the demo server tests requests against (`installDemoServer`).
 *
 * Almost always `API_BASE`, with one deliberate exception: when `API_BASE` is
 * the empty string every URL "starts with" it, so a guest in the live export
 * would have its entire fetch surface intercepted - Metro's own requests
 * included. Passing the sentinel through unchanged keeps that build behaving
 * exactly as it does today.
 *
 * That today's behaviour is for the demo server never to match there, and so
 * never to run in the live export, looks like a bug worth its own change. It is
 * not this one's to make.
 *
 * It resolves again rather than reading `API_BASE`, so that it is a function of
 * the environment and nothing else. Both are settled in the same tick at
 * startup from the same environment, so the two always agree - but one of them
 * reading a value frozen at import time is a difference that only shows up
 * under test, which is a poor place to learn that they can differ at all.
 */
export function demoMatchBase(): string {
  const base = resolveApiBase();
  return base === '' ? (process.env.EXPO_PUBLIC_API_URL ?? SAME_ORIGIN) : base;
}
