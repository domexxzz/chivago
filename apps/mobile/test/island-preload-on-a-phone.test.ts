/**
 * The island download AS A PHONE RUNS IT.
 *
 * On a phone the map is MapLibre inside a WebView, and everything the
 * download does lives in the HTML `WebTerrainMap.tsx` injects - a template
 * string, which no typechecker reads and no test had ever run. The browser's
 * half has `tile-cache-web.test.ts`; this half had nothing, and it is the
 * half edited by hand.
 *
 * So this takes the REAL injected document - the stub records the exact
 * `source` the WebView was handed - cuts `window.__preload` out of it, and
 * runs it against a map that answers like MapLibre does. What it cannot do
 * is prove the page loads on a device: it has no WebView, no MapLibre and no
 * network. It proves the arithmetic and the asking, which is where the bugs
 * have actually been.
 */

import assert from 'node:assert/strict';
import { beforeEach, describe, test } from 'node:test';

import { createElement as h } from 'react';

import { areaByKey } from '@chivago/core';

import { mount } from './interact.ts';
import { resetWebView, sources } from './stubs/webview.mjs';
import { WebTerrainMap } from '../src/components/WebTerrainMap.tsx';

const VECTOR = 'https://tiles.openfreemap.org/planet/{z}/{x}/{y}.pbf';
const DEM = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';

/** The document the WebView is really given, for the island the download is for. */
function injectedPage(): string {
  resetWebView();
  const ui = mount(h(WebTerrainMap, {
    area: areaByKey('koh-sichang')!,
    places: [],
    onSelect: () => {},
    here: null,
    height: 400,
  }));
  try {
    const source = sources[0] as { html?: string } | undefined;
    assert.ok(source?.html, 'the WebView was handed no document');
    return source.html;
  } finally { ui.unmount(); }
}

/**
 * One `window.__…=function(tiles){…}` lifted out of that document, as source.
 *
 * Cut by matching braces rather than by a line count, so moving the function
 * or reindenting it does not quietly turn this into a test of nothing.
 */
function lift(html: string, name: string): string {
  const start = html.indexOf(`window.${name}=function(tiles){`);
  assert.ok(start >= 0, `the injected page no longer defines window.${name}`);
  let depth = 0;
  let end = -1;
  for (let i = html.indexOf('{', start); i < html.length; i += 1) {
    if (html[i] === '{') depth += 1;
    else if (html[i] === '}') {
      depth -= 1;
      if (depth === 0) { end = i + 1; break; }
    }
  }
  assert.ok(end > start, `window.${name} has no end`);
  return html.slice(start, end);
}

/** What the lifted document hands back: the download, and the count alone. */
interface Lifted {
  __preload: (tiles: unknown[]) => void;
  __preloadSize: (tiles: unknown[]) => void;
}

/**
 * The download lifted out of that document and made callable.
 *
 * All three functions go in together because they are one piece of code:
 * `__preload` and `__preloadSize` both build their list with
 * `__preloadUrls`, which is the whole reason the size the button names and
 * the tiles the download fetches cannot drift apart. Their three outside
 * names - the map, the reporter and the satellite template - are passed in,
 * which is also the list of everything they depend on.
 */
function preloadFrom(html: string): (map: unknown, post: (m: unknown) => void, fetchUrl: (u: string) => Promise<unknown>, sat: string) => Lifted {
  const source = ['__preloadUrls', '__preloadSize', '__preload'].map((n) => lift(html, n)).join(';\n');
  // eslint-disable-next-line no-new-func
  const make = new Function('map', 'post', 'fetch', 'SAT', `var window = {}; ${source}; return window;`) as never;
  return make;
}

/** A map that answers the two questions the download asks of it. */
const mapWith = (sourcesIn: Record<string, { tiles?: string[]; maxzoom?: number; url?: string }>) => ({
  getStyle: () => ({ sources: sourcesIn }),
  getSource: (id: string) => sourcesIn[id],
});

interface Run {
  asked: string[];
  reports: { type: string; done?: number; total?: number; finished?: boolean; tiles?: number }[];
}

/** Run the phone's download against that map, and watch what it asks for. */
async function run(
  sourcesIn: Record<string, { tiles?: string[]; maxzoom?: number; url?: string }>,
  tiles: { z: number; x: number; y: number }[],
  sat = 'https://server.arcgisonline.com/tile/{z}/{y}/{x}',
): Promise<Run> {
  const asked: string[] = [];
  const reports: Run['reports'] = [];
  const page = preloadFrom(injectedPage())(
    mapWith(sourcesIn),
    (m) => reports.push(m as Run['reports'][number]),
    async (url: string) => { asked.push(url); },
    sat,
  );
  page.__preloadSize(tiles);
  page.__preload(tiles);
  // The walk is promise-driven; let its lanes finish.
  for (let i = 0; i < 50 && !reports.some((r) => r.finished); i += 1) await Promise.resolve();
  await new Promise((resolve) => { setTimeout(resolve, 20); });
  return { asked, reports };
}

const TILES = [
  { z: 13, x: 1, y: 1 }, { z: 14, x: 2, y: 2 }, { z: 15, x: 4, y: 4 }, { z: 16, x: 8, y: 8 },
];

describe('the island download, inside the phone\'s WebView', () => {
  beforeEach(resetWebView);

  test('the injected page still carries one, and it runs', async () => {
    // The whole document is a template string. A stray brace or a bad
    // interpolation is a syntax error nothing in this repo would notice
    // until a phone showed a blank map.
    const { asked, reports } = await run({ vector: { tiles: [VECTOR] } }, TILES, '');
    assert.equal(asked.length, 4, 'it asked for something other than the four tiles');
    assert.ok(reports.at(-1)?.finished, 'it never reported finishing');
  });

  test('A SOURCE IS ASKED ONLY FOR THE ZOOMS IT HAS', async () => {
    /*
      The same rule the browser follows, and it has to be the same: a phone
      is where this feature matters most, and it was the phone's page that
      taught us the rule - 66 elevation tiles at zoom 16 that 404, and
      vector tiles past 14 that come back 200 and are never read.
    */
    const { asked } = await run({
      vector: { tiles: [VECTOR], maxzoom: 14 },
      terrain: { tiles: [DEM], maxzoom: 13 },
    }, TILES, '');
    // Tile first, then each source that still serves that tile, in the order
    // the style declares them - so an interrupted download leaves whole zooms.
    assert.deepEqual(asked.map((u) => u.replace(/^https:\/\/[^/]+/, '')), [
      '/planet/13/1/1.pbf',
      '/elevation-tiles-prod/terrarium/13/1/1.png',
      '/planet/14/2/2.pbf',
    ]);
    assert.ok(!asked.some((u) => /\/1[56]\//.test(u)), 'zoom 15 or 16 got through a cap');
  });

  test('THE SIZE THE BUTTON NAMES IS THE SIZE IT FETCHES', async () => {
    /*
      The button promises a number of megabytes before anybody presses it.
      It used to get that from the plan - one tile per coordinate, every
      source, every zoom - and measured on chivargo.com at Koh Sichang the
      plan read 3.7 MB where the download was 2.4, because the plan cannot
      know that the vector sheet stops at 14 and the elevation sheet below
      it. So the count comes from here now, and the one thing that must
      stay true is that it counts the SAME list the download walks.
    */
    const { asked, reports } = await run({
      vector: { tiles: [VECTOR], maxzoom: 14 },
      terrain: { tiles: [DEM], maxzoom: 13 },
    }, TILES, '');
    const size = reports.find((r) => r.type === 'preload-size');
    assert.ok(size, 'the page reported no size at all');
    assert.equal(size.tiles, asked.length, 'the size promised is not the number fetched');
    assert.equal(size.tiles, reports.find((r) => r.type === 'preload')?.total);
  });

  test('the size is counted without fetching a single tile', async () => {
    // It is asked for the moment the style resolves, which on a phone is
    // the moment somebody opened the map. Costing them an island of mobile
    // data to label a button would be worse than the wrong label.
    const asked: string[] = [];
    const reports: Run['reports'] = [];
    const page = preloadFrom(injectedPage())(
      mapWith({ vector: { tiles: [VECTOR], maxzoom: 14 } }),
      (m) => reports.push(m as Run['reports'][number]),
      async (url: string) => { asked.push(url); },
      '',
    );
    page.__preloadSize(TILES);
    await new Promise((resolve) => { setTimeout(resolve, 20); });
    assert.deepEqual(asked, [], 'counting the island downloaded it');
    assert.equal(reports.length, 1);
    assert.equal(reports[0].type, 'preload-size');
    assert.equal(reports[0].tiles, 2, 'zoom 13 and 14 of the vector sheet, and nothing else');
  });

  test('a source that states no depth is fetched as asked', async () => {
    // Being wrong this way costs a request. The other way, an island that
    // would have saved fine quietly does not.
    const { asked } = await run({ vector: { tiles: [VECTOR] } }, TILES, '');
    assert.equal(asked.length, 4);
    assert.ok(asked.some((u) => /planet\/16\//.test(u)), 'zoom 16 should still go');
  });

  test('IT READS THE TEMPLATE OFF THE LIVE SOURCE, not the stylesheet', async () => {
    /*
      The vector source is declared as a TileJSON URL. Its real
      `{z}/{x}/{y}` only exists on the live source object, once MapLibre has
      resolved that document - and so does its depth. Reading the
      stylesheet's own entry would fetch nothing the map ever asks for
      again, which is a download that looks like it worked.
    */
    const { asked } = await run({ vector: { url: 'https://tiles.openfreemap.org/planet' } }, [{ z: 14, x: 2, y: 2 }], '');
    assert.deepEqual(asked, [], 'a source with no template must not invent one');

    const live = { vector: { url: 'https://tiles.openfreemap.org/planet', tiles: [VECTOR], maxzoom: 14 } };
    const { asked: withTemplate } = await run(live, TILES, '');
    assert.deepEqual(withTemplate, ['https://tiles.openfreemap.org/planet/13/1/1.pbf', 'https://tiles.openfreemap.org/planet/14/2/2.pbf']);
  });

  test('the satellite sheet goes even though nobody has turned it on', async () => {
    // It is only a style source once somebody presses the button, and
    // offline is a poor moment to find that out.
    const { asked } = await run({}, [{ z: 12, x: 3, y: 4 }]);
    assert.equal(asked.length, 1);
    assert.match(asked[0]!, /arcgisonline/);
  });

  test('a tile that will not come does not stop the rest', async () => {
    const asked: string[] = [];
    const reports: Run['reports'] = [];
    const page = preloadFrom(injectedPage())(
      mapWith({ vector: { tiles: [VECTOR] } }),
      (m) => reports.push(m as Run['reports'][number]),
      async (url: string) => { asked.push(url); if (url.includes('/15/')) throw new Error('offline'); },
      '',
    );
    page.__preload(TILES);
    for (let i = 0; i < 50 && !reports.some((r) => r.finished); i += 1) await Promise.resolve();
    await new Promise((resolve) => { setTimeout(resolve, 20); });
    assert.equal(asked.length, 4, 'it gave up at the first refusal');
    assert.ok(reports.at(-1)?.finished, 'and never said it had finished');
  });

  test('it says how many there are before it starts', async () => {
    // The screen draws `done/total`, so a total that arrives at the end
    // would leave the counter blank for the whole download.
    // `run` asks for the size first, as the screen does; the download's own
    // first word is the one this is about.
    const { reports } = await run({ vector: { tiles: [VECTOR] } }, TILES, '');
    const first = reports.filter((r) => r.type === 'preload')[0];
    assert.equal(first?.total, 4);
    assert.equal(first?.done, 0);
  });

  test('nothing to fetch finishes rather than hanging', async () => {
    const { asked, reports } = await run({}, TILES, '');
    assert.deepEqual(asked, []);
    assert.ok(reports.at(-1)?.finished, 'a download with no sources must still end');
  });
});
