/**
 * A page that was open before a deploy, and a page whose signal dropped.
 *
 * Seen on the live site on 27 December 2026, sixteen seconds after a deploy:
 * a browser still running the version before asked for two pieces that were no
 * longer there. The map is loaded when it is first opened, so that person got
 * "something went wrong", a button that took them Home, and the same words
 * again every time they tried the map until they refreshed the page. A signal
 * lost at the wrong second ended the same way.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, test } from 'node:test';
import { Suspense, createElement as h, type ComponentType, type ReactNode } from 'react';
import { Text } from 'react-native';
import { act } from 'react-test-renderer';

import { ClipUploadProvider, useClipUploads, type ClipJob, type ClipUploads } from '../src/clips/uploads.tsx';
import { ErrorBoundary } from '../src/components/ErrorBoundary.tsx';
import { latePiece } from '../src/components/late-piece.tsx';
import { __setLocaleForTests } from '../src/i18n/locale.ts';
import { ONCE_PER_MS, addressOn, forgetWayBack, isMissingPiece, lookFor, siteAnswers as answersWithin, takeTurn } from '../src/navigation/missing-piece.ts';
import { screenAgain } from '../src/navigation/promo-link.ts';
import { mount } from './interact.ts';

const SITE = 'https://chivargo.com';
const JS = '/_expo/static/js/web';
const pageOf = (version: string) => `<html><script src="${JS}/index-${version}.js" defer></script></html>`;

/** What Expo's loader throws, word for word, when a script does not arrive. */
const lost = (file = `${JS}/TerrainMap-old.js`) => Object.assign(
  new Error(`Loading module ${file} failed.\n(error: ${SITE}${file})`),
  { name: 'AsyncRequireError', type: 'error', request: `${SITE}${file}` },
);

/** A pretend browser, and a pretend server that can lose its signal and change version under it. */
function pretend() {
  const notes = new Map<string, string>();
  const it = {
    reloads: 0, asked: 0, hasSignal: true, status: 200,
    page: pageOf('old'), files: new Set([`${JS}/index-old.js`, `${JS}/TerrainMap-old.js`]),
    notes,
    deploy: () => { it.page = pageOf('new'); it.files = new Set([`${JS}/index-new.js`, `${JS}/TerrainMap-new.js`]); },
    window: {
      location: { href: `${SITE}/?lang=th`, get search() { return new URL(this.href).search; }, get pathname() { return new URL(this.href).pathname; }, hash: '', reload: () => { it.reloads += 1; } },
      history: { replaceState: (_: unknown, __: string, next: string) => { it.window.location.href = new URL(next, it.window.location.href).href; } },
      sessionStorage: { getItem: (key: string) => notes.get(key) ?? null, setItem: (key: string, value: string) => { notes.set(key, value); } },
    },
    fetch: async (url: string) => {
      it.asked += 1;
      if (!it.hasSignal) throw new TypeError('Failed to fetch');
      const { pathname } = new URL(url, SITE);
      if (pathname === '/') return new Response(it.page, { status: it.status, headers: { 'content-type': 'text/html' } });
      return it.files.has(pathname)
        ? new Response(null, { headers: { 'content-type': 'text/javascript' } })
        : new Response('not found', { status: 404 });
    },
  };
  return it;
}

const g = globalThis as unknown as { window?: unknown; fetch: unknown };
const before = { window: g.window, fetch: g.fetch };
let web: ReturnType<typeof pretend>;
beforeEach(() => { __setLocaleForTests('en'); web = pretend(); g.window = web.window; g.fetch = web.fetch; });
afterEach(() => { g.window = before.window; g.fetch = before.fetch; });

const settle = () => act(async () => { await new Promise((done) => setTimeout(done, 15)); });

/** The map as the app holds it: late, inside Suspense, inside the error screen, under the clip corner. */
async function openMap(props: { holdsUnsaved?: boolean; onReset?: () => void; posting?: boolean; why?: Error } = {}) {
  const loud = console.error;
  console.error = () => {};
  let loads = 0;
  const Map = latePiece(async () => {
    loads += 1;
    if (loads > 9) throw new Error('asked for without end');
    if (props.why) throw props.why;
    if (!web.hasSignal || !web.files.has(`${JS}/TerrainMap-old.js`)) throw lost();
    return (() => h(Text, null, 'the map')) as ComponentType<object>;
  });
  let uploads!: ClipUploads;
  const Corner = () => { uploads = useClipUploads(); return null; };
  const tree = (showsMap: boolean): ReactNode => h(ClipUploadProvider, null, h(Corner), showsMap
    ? h(ErrorBoundary, { comeBackTo: 'map', holdsUnsaved: props.holdsUnsaved, onReset: props.onReset }, h(Suspense, { fallback: null }, h(Map)))
    : null);
  const ui = mount(tree(false) as never);
  if (props.posting) {
    await act(async () => { uploads.start(neverSent); });
  }
  await act(async () => { ui.renderer.update(tree(true) as never); });
  await settle();
  return { ...ui, loads: () => loads, press: async (words: string) => { await ui.pressText(words); await settle(); }, done: () => { ui.unmount(); console.error = loud; } };
}

/** A clip that is being made smaller and never gets there. */
const neverSent = {
  work: {
    picked: { kind: 'video', uri: 'blob:beach', name: 'beach.mp4', type: 'video/mp4', file: new File([new Uint8Array(8)], 'beach.mp4', { type: 'video/mp4' }), duration: 12, size: 8, sound: null },
    source: { duration: 12, width: 720, height: 1280, hasSound: true, strip: async () => [], frame: async () => new Blob(['cover']), make: () => new Promise(() => {}), close: () => {} },
    trim: { start: 0, end: 12 }, muted: false, coverAt: 1, video: null,
  },
  body: 'First light', placeId: undefined, sound: null, thumb: null, release: () => {},
} as unknown as ClipJob;

describe('the signal drops as the map is first opened', () => {
  test('THE MAP OPENS WHEN IT IS BACK, IN THE SAME PAGE: nothing the page holds is lost', async () => {
    web.hasSignal = false;
    const map = await openMap({ holdsUnsaved: true });
    assert.match(map.text(), /signal/i);
    web.hasSignal = true;
    await map.press('Retry');
    assert.equal(map.text(), 'the map');
    assert.equal(web.reloads, 0);
    map.done();
  });
  test('and when it was back before anybody pressed, it opens by itself', async () => {
    web.hasSignal = false;
    const back = web.fetch;
    g.fetch = async (url: string) => { web.hasSignal = true; return back(url); };
    const map = await openMap();
    assert.equal(map.text(), 'the map');
    assert.equal(web.reloads, 0);
    map.done();
  });
  test('A PIECE THAT NEVER LOADS IS NOT ASKED FOR WITHOUT END', async () => {
    const map = await openMap({ why: lost() });
    assert.equal(map.loads(), 2, 'the first time, and once more');
    assert.match(map.text(), /did not finish loading/);
    await map.press('Retry');
    assert.equal(map.loads(), 3, 'and once for each press');
    assert.equal(web.reloads, 0);
    map.done();
  });
  test('ANOTHER piece lost later on the same screen is still fetched by itself', async () => {
    const asked: string[] = [];
    const lostOnce = (file: string) => latePiece(async () => {
      asked.push(file);
      if (asked.filter((one) => one === file).length === 1) throw lost(`${JS}/${file}`);
      return (() => h(Text, null, file)) as ComponentType<object>;
    });
    web.files.add(`${JS}/photo.js`).add(`${JS}/hills.js`);
    const [Photo, Hills] = [lostOnce('photo.js'), lostOnce('hills.js')];
    const tree = (Map: ComponentType<object>) => h(ClipUploadProvider, null, h(ErrorBoundary, null, h(Suspense, { fallback: null }, h(Map))));
    const loud = console.error;
    console.error = () => {};
    const ui = mount(tree(Photo) as never);
    await settle();
    assert.equal(ui.text(), 'photo.js');
    await act(async () => { ui.renderer.update(tree(Hills) as never); });
    await settle();
    assert.equal(ui.text(), 'hills.js');
    ui.unmount();
    console.error = loud;
  });
  test('A SIGNAL THAT STALLS HALFWAY THROUGH IS GIVEN UP ON, so there is always a button', async () => {
    g.fetch = async (_: string, { signal }: { signal: AbortSignal }) => new Response(new ReadableStream({
      start: (body) => { signal.addEventListener('abort', () => body.error(new Error('aborted'))); },
    }), { headers: { 'content-type': 'text/html' } });
    assert.equal(await lookFor(`${JS}/TerrainMap-old.js`, 30), 'noSignal');
  });
  test('EVERY MAP IS LOADED THIS WAY: with React.lazy one lost signal closes it for good', () => {
    for (const file of ['components/SamuiMap.tsx', 'components/NavigationMap.tsx']) {
      const code = readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8');
      assert.match(code, /latePiece\(\(\) => import\(/, file);
      assert.doesNotMatch(code, /React\.lazy/, file);
    }
  });
  test('there is a way out that needs no signal', async () => {
    web.hasSignal = false;
    let left = 0;
    const map = await openMap({ onReset: () => { left += 1; } });
    await map.press('Back to Home');
    assert.equal(left, 1);
    map.done();
  });
});

describe('the app was deployed while the page was open', () => {
  test('THE PAGE OPENS AGAIN BY ITSELF, ON THE SAME SCREEN', async () => {
    web.deploy();
    const map = await openMap();
    assert.equal(web.reloads, 1);
    assert.equal(new URL(web.window.location.href).searchParams.get('screen'), 'map');
    assert.doesNotMatch(map.text(), /went wrong|did not finish/);
    map.done();
  });
  test('the second time in a row it asks instead of going round', async () => {
    web.deploy();
    (await openMap()).done();
    const map = await openMap();
    assert.equal(web.reloads, 1, 'still the one');
    await map.press('Reload the app');
    assert.equal(web.reloads, 2, 'and a press always does it');
    map.done();
  });
  test('A TRIP LAID OUT OR A VISITOR’S POINTS ARE NOT THROWN AWAY UNASKED', async () => {
    web.deploy();
    const map = await openMap({ holdsUnsaved: true });
    assert.equal(web.reloads, 0);
    assert.match(map.text(), /Anything not saved/);
    await map.press('Reload the app');
    assert.equal(web.reloads, 1);
    map.done();
  });
  test('NOR IS A CLIP ON ITS WAY UP, and it is said what a reload would cost', async () => {
    web.deploy();
    const map = await openMap({ posting: true });
    assert.equal(web.reloads, 0);
    assert.match(map.text(), /clip is not posted yet/);
    map.done();
  });
  test('a press on Retry does not agree to lose anything', async () => {
    web.hasSignal = false;
    const map = await openMap({ holdsUnsaved: true });
    web.deploy();
    web.hasSignal = true;
    await map.press('Retry');
    assert.equal(web.reloads, 0);
    assert.match(map.text(), /Anything not saved/);
    map.done();
  });
});

describe('whether loading the page would bring the app back', () => {
  const siteAnswers = () => answersWithin(new AbortController().signal);
  test('its page and every script that page starts from have to answer', async () => {
    assert.equal(await siteAnswers(), true);
    web.files.delete(`${JS}/index-old.js`);
    assert.equal(await siteAnswers(), false, 'a deploy still spreading would leave a blank page');
  });
  test('a hotel’s sign-in page, or a server in trouble, is not an answer', async () => {
    web.status = 503;
    assert.equal(await siteAnswers(), false);
    web.status = 200;
    web.page = '<html>Welcome to the hotel Wi-Fi</html>';
    assert.equal(await siteAnswers(), false);
  });
});

describe('once by itself, not for ever', () => {
  test('one turn, then none until the time is up', () => {
    const notes = web.window.sessionStorage;
    assert.equal(takeTurn(1_000_000, notes), true);
    assert.equal(takeTurn(1_000_000 + ONCE_PER_MS - 1, notes), false);
    assert.equal(takeTurn(1_000_000 + ONCE_PER_MS, notes), true);
  });
  test('A BROWSER THAT KEEPS NO NOTES IS NEVER RELOADED BY ITSELF', () => {
    assert.equal(takeTurn(1, { getItem: () => null, setItem: () => { throw new Error('denied'); } }), false);
    assert.equal(takeTurn(1, { getItem: () => null, setItem: () => {} }), false);
    assert.equal(takeTurn(1, undefined), false);
  });
});

describe('where the page comes back', () => {
  test('to the same screen, keeping the rest of the address, and the way back is then forgotten', () => {
    web.window.location.href = SITE + addressOn(`${SITE}/?lang=th&screen=home#top`, 'map');
    assert.equal(new URL(web.window.location.href).searchParams.get('screen'), 'map');
    forgetWayBack();
    assert.equal(web.window.location.href, `${SITE}/?lang=th`);
  });
  test('a marketing link’s own screen stays in the address', () => {
    web.window.location.href = `${SITE}/?screen=adventure`;
    forgetWayBack();
    assert.equal(web.window.location.href, `${SITE}/?screen=adventure`);
  });
  test('a screen no address can open comes back as the map or the tab it was under', () => {
    assert.equal(screenAgain('adventure', 'game'), 'adventure');
    assert.equal(screenAgain('navigate', 'home'), 'map');
    assert.equal(screenAgain('place', 'home'), 'home');
  });
  test('the app tells the error screen where it is and what it holds, and clears the address once', () => {
    const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
    assert.match(app, /<ErrorBoundary [^\n]*comeBackTo=\{screenAgain\(nav\.screen, nav\.activeTab\)\}/);
    assert.match(app, /<ErrorBoundary [^\n]*holdsUnsaved=\{holdsUnsaved\}/);
    const holds = app.slice(app.indexOf('const holdsUnsaved ='), app.indexOf('const holdsUnsaved =') + 300);
    for (const kept of ['guest', 'trip.items', 'mapRecommendations', 'wayTo', 'fairFocus', 'buildingFocus', "'navigate'"]) assert.ok(holds.includes(kept), kept);
    assert.match(app, /open\(\); forgetWayBack\(\);/);
  });
});

describe('any other crash', () => {
  test('says what it always said, and asks the server nothing', async () => {
    let left = 0;
    const map = await openMap({ why: new TypeError('x is not a function'), onReset: () => { left += 1; } });
    assert.match(map.text(), /Something went wrong/);
    assert.equal(web.asked + web.reloads, 0);
    await map.press('Reload screen');
    assert.equal(left, 1);
    map.done();
  });
  test('only the loader’s own error is a missing piece', () => {
    assert.equal(isMissingPiece(lost()), true);
    for (const other of [new TypeError('x is not a function'), new Error('Loading failed'), null, undefined, 'Loading module']) {
      assert.equal(isMissingPiece(other), false);
    }
  });
});
