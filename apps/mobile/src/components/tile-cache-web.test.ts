/**
 * The browser map's tile cache, and the island fetched on purpose.
 *
 * The phone has had both since #368, inside the page `WebTerrainMap.tsx`
 * injects. The browser had neither - so chivargo.com cached no tiles at all
 * and the button was hidden rather than built - and `tile-cache-web.ts` is
 * that page's half written where it can be read and tested.
 *
 * Everything here is the part that decides something: which URL a tile
 * coordinate turns into, which templates the map is really drawing from,
 * and what a download that goes wrong reports. The IndexedDB half cannot
 * run in node and is not pretended at.
 */

import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import {
  expandTemplate, isMapData, runPreload, templatesFromStyle, tileUrls,
} from './tile-cache-web.ts';
import { planIsland, type TileCoord } from './tile-preload.ts';

const VECTOR = 'https://tiles.openfreemap.org/planet/{z}/{x}/{y}.pbf';
/** A source with no stated depth, which is what most of these tests are about. */
const any = (url: string) => ({ url, maxZoom: Infinity });
const SAT = 'https://server.arcgisonline.com/tile/{z}/{y}/{x}';

describe('a tile coordinate becomes a URL', () => {
  it('fills z, x and y', () => {
    assert.equal(
      expandTemplate(VECTOR, { z: 12, x: 3201, y: 1850 }),
      'https://tiles.openfreemap.org/planet/12/3201/1850.pbf',
    );
  });

  it('REPLACES {-y} BEFORE {y}, or every TMS tile 404s', () => {
    /*
      `{-y}` is the TMS row order, counted from the south. Replace `{y}`
      first and `{-y}` becomes `{-1850}`, which is a URL that looks fine in
      a log and returns nothing - indistinguishable from a dead tile server.
      At z12 the span is 4096 rows, so row 1850 from the north is 2245 from
      the south.
    */
    const url = expandTemplate('https://example.test/{z}/{x}/{-y}.png', { z: 12, x: 3201, y: 1850 });
    assert.equal(url, 'https://example.test/12/3201/2245.png');
    assert.doesNotMatch(url, /\{|\}|-\d+\}/);
  });

  it('a template that wants y twice gets it twice', () => {
    assert.equal(expandTemplate('{z}/{y}/{y}', { z: 1, x: 0, y: 1 }), '1/1/1');
  });
});

describe('the list of URLs to fetch', () => {
  const tiles: TileCoord[] = [{ z: 10, x: 1, y: 2 }, { z: 10, x: 1, y: 3 }];

  it('is every template for every tile', () => {
    const urls = tileUrls([any(VECTOR), any(SAT)], tiles);
    assert.equal(urls.length, 4);
  });

  it('KEEPS THE TILE ORDER, so an interrupted download leaves a whole island', () => {
    /*
      `planIsland` hands tiles coarsest first on purpose. If this walked
      templates on the outside instead, a download cut off halfway would
      leave every vector tile and no hillshade - a map, but not the one the
      ordering was designed to leave behind.
    */
    const urls = tileUrls([any(VECTOR), any(SAT)], tiles);
    assert.match(urls[0]!, /openfreemap.*\/10\/1\/2/);
    assert.match(urls[1]!, /arcgisonline/);
    assert.match(urls[2]!, /openfreemap.*\/10\/1\/3/);
  });

  it('never asks for the same URL twice', () => {
    // Two sources can share a template; a tile fetched twice is a tile paid for twice.
    const urls = tileUrls([any(VECTOR), any(VECTOR)], tiles);
    assert.equal(urls.length, 2);
    assert.equal(new Set(urls).size, urls.length);
  });

  it('every URL of a real island plan is one the cache will keep', () => {
    // The cache only stores map data; a template the regex misses would be
    // fetched, shown, and gone again the moment the signal went.
    const urls = tileUrls([any(VECTOR)], planIsland({ minLat: 13.14, maxLat: 13.18, minLng: 100.78, maxLng: 100.83 }).tiles);
    assert.ok(urls.length > 50, `only ${urls.length} tiles planned`);
    assert.ok(urls.every(isMapData), 'a planned tile falls outside the cached hosts');
  });
});

describe('nothing is fetched past what a source serves', () => {
  /*
    MEASURED ON THE LIVE SITE, 10 Dec 2026, Koh Sichang. The plan runs to
    zoom 16 and every source was asked for all of it, which went wrong in
    two different ways at once:

      elevation (terrarium), maxzoom 15 - 66 requests at zoom 16, all 404.
      vector (openfreemap), maxzoom 14  - 90 tiles at 15 and 16, all 200,
                                          cached, and never read again.

    The second is the one worth the comment. A 404 is loud; a 200 for a
    tile MapLibre will never ask for is a download somebody paid for on
    island data, sitting in a cache that has a size limit, doing nothing.
    MapLibre stops at that source's maxzoom and stretches what it has.
  */
  const tiles: TileCoord[] = [
    { z: 14, x: 1, y: 1 }, { z: 15, x: 2, y: 2 }, { z: 16, x: 4, y: 4 },
  ];

  it('A SOURCE IS ASKED ONLY FOR THE ZOOMS IT HAS', () => {
    const urls = tileUrls([{ url: VECTOR, maxZoom: 14 }], tiles);
    assert.deepEqual(urls, ['https://tiles.openfreemap.org/planet/14/1/1.pbf']);
  });

  it('each source is cut at its own depth, not at the shallowest', () => {
    // The elevation sheet goes one zoom deeper than the vector one. Cutting
    // both at 14 would throw away hillshade the terrain map really draws.
    const urls = tileUrls([
      { url: VECTOR, maxZoom: 14 },
      { url: 'https://elevation.test/{z}/{x}/{y}.png', maxZoom: 15 },
    ], tiles);
    // z14 from both, z15 from the elevation sheet alone, z16 from neither.
    assert.equal(urls.length, 3);
    assert.match(urls[2]!, /elevation\.test\/15\//);
    assert.ok(!urls.some((u) => /\/16\//.test(u)), 'zoom 16 is past both of them');
  });

  it('a source that never says how deep it goes is fetched as asked', () => {
    // Being wrong this way costs a request. Being wrong the other way
    // silently stops saving an island that would have saved fine.
    assert.equal(tileUrls([any(VECTOR)], tiles).length, 3);
  });

  it('reads the depth off the live source, where the TileJSON lands', () => {
    const found = templatesFromStyle({
      getStyle: () => ({ sources: { vector: { url: 'https://tiles.openfreemap.org/planet' } } }),
      getSource: () => ({ tiles: [VECTOR], maxzoom: 14 }),
    });
    assert.deepEqual(found, [{ url: VECTOR, maxZoom: 14 }]);
  });

  it('a style that states no depth gives a source with no limit', () => {
    const found = templatesFromStyle({
      getStyle: () => ({ sources: { vector: { tiles: [VECTOR] } } }),
      getSource: () => undefined,
    });
    assert.equal(found[0]!.maxZoom, Infinity);
  });

  it('the real island plan loses its deepest vector tiles and keeps the rest', () => {
    const plan = planIsland({ minLat: 13.14, maxLat: 13.18, minLng: 100.78, maxLng: 100.83 });
    const asked = tileUrls([{ url: VECTOR, maxZoom: 14 }], plan.tiles);
    const everything = tileUrls([any(VECTOR)], plan.tiles);
    assert.ok(asked.length < everything.length, 'the cap changed nothing');
    assert.ok(asked.every((u) => Number(u.match(/planet\/(\d+)\//)![1]) <= 14), 'something past 14 got through');
    assert.ok(asked.some((u) => /planet\/14\//.test(u)), 'zoom 14 itself must still go');
  });
});

describe('which templates the map is really drawing from', () => {
  const style = (sources: Record<string, unknown>) => ({
    getStyle: () => ({ sources }),
    getSource: () => undefined,
  });

  it('takes the first template of each source that has one', () => {
    const found = templatesFromStyle(style({ vector: { tiles: [VECTOR] }, hills: { tiles: ['https://a.test/{z}/{x}/{y}.png'] } }));
    assert.deepEqual(found.map((t) => t.url), [VECTOR, 'https://a.test/{z}/{x}/{y}.png']);
  });

  it('PREFERS THE LIVE SOURCE, because that is where the resolved template is', () => {
    /*
      The vector source is declared as a TileJSON URL, not a template. Only
      after MapLibre has fetched that document does a `{z}/{x}/{y}` exist,
      and it exists on the live source object - never in the style the
      stylesheet was written as. Read the wrong one and the preload fetches
      nothing the map will ever ask for again.
    */
    const found = templatesFromStyle({
      getStyle: () => ({ sources: { vector: { url: 'https://tiles.openfreemap.org/planet' } } }),
      getSource: () => ({ tiles: [VECTOR] }),
    });
    assert.deepEqual(found.map((t) => t.url), [VECTOR]);
  });

  it('skips sources that carry no tiles at all', () => {
    // GeoJSON sources - the pins, the route line - are data, not tiles.
    assert.deepEqual(templatesFromStyle(style({ pins: { type: 'geojson', data: {} }, vector: { tiles: [VECTOR] } })).map((t) => t.url), [VECTOR]);
  });

  it('skips a URL with no {z} in it', () => {
    assert.deepEqual(templatesFromStyle(style({ odd: { tiles: ['https://a.test/fixed.png'] } })), []);
  });

  it('adds the extras, and never the same template twice', () => {
    assert.deepEqual(templatesFromStyle(style({ vector: { tiles: [VECTOR] } }), [VECTOR, SAT]).map((t) => t.url), [VECTOR, SAT]);
  });

  it('A MAP THAT IS STILL LOADING COSTS NOTHING BUT THE EXTRAS', () => {
    // `getStyle` throws before the style is in. The button is on screen from
    // the first frame, so this is reachable by anybody with a fast thumb.
    const found = templatesFromStyle({
      getStyle: () => { throw new Error('style not done'); },
      getSource: () => undefined,
    }, [SAT]);
    assert.deepEqual(found.map((t) => t.url), [SAT]);
  });

  it('a source that throws when asked is skipped, not fatal', () => {
    const found = templatesFromStyle({
      getStyle: () => ({ sources: { bad: { tiles: [VECTOR] } } }),
      getSource: () => { throw new Error('gone'); },
    });
    assert.deepEqual(found.map((t) => t.url), [VECTOR], 'the style entry should still answer');
  });
});

describe('walking the list', () => {
  const urls = Array.from({ length: 20 }, (_, i) => `https://tiles.test/${i}`);

  it('says how many there are before it starts', async () => {
    const seen: { done: number; total: number; finished: boolean }[] = [];
    await runPreload(urls, (p) => seen.push(p), async () => {});
    assert.deepEqual(seen[0], { done: 0, total: 20, finished: false });
  });

  it('fetches every one and finishes', async () => {
    const asked: string[] = [];
    const seen: { done: number; total: number; finished: boolean }[] = [];
    await runPreload(urls, (p) => seen.push(p), async (url) => { asked.push(url); });
    assert.equal(asked.length, 20);
    assert.deepEqual(new Set(asked), new Set(urls));
    assert.deepEqual(seen.at(-1), { done: 20, total: 20, finished: true });
  });

  it('A TILE THAT WILL NOT COME DOES NOT STOP THE REST', async () => {
    /*
      The whole promise of this feature is the map you have when the signal
      is poor - which is exactly when a tile fails. Stopping on the first
      refusal would leave the island half fetched and the counter stuck.
    */
    const asked: string[] = [];
    let done = false;
    await runPreload(urls, (p) => { done = p.finished; }, async (url) => {
      asked.push(url);
      if (url.endsWith('/3') || url.endsWith('/11')) throw new Error('offline');
    });
    assert.equal(asked.length, 20, 'it gave up early');
    assert.ok(done, 'it never reported finished');
  });

  it('runs several at once, but not all at once', async () => {
    let live = 0;
    let most = 0;
    await runPreload(urls, () => {}, async () => {
      live += 1;
      most = Math.max(most, live);
      await new Promise((resolve) => { setTimeout(resolve, 1); });
      live -= 1;
    }, 6);
    assert.equal(most, 6, `ran ${most} at a time`);
  });

  it('an empty plan finishes at once rather than hanging', async () => {
    const seen: { finished: boolean }[] = [];
    await runPreload([], (p) => seen.push(p), async () => { throw new Error('should not fetch'); });
    assert.equal(seen.length, 1);
    assert.equal(seen[0]!.finished, true);
  });

  it('the last word is always finished, whichever lane returns last', async () => {
    const seen: { done: number; total: number; finished: boolean }[] = [];
    await runPreload(urls.slice(0, 7), (p) => seen.push(p), async () => {});
    assert.equal(seen.at(-1)!.finished, true);
    assert.equal(seen.at(-1)!.done, 7);
  });
});

describe('what the cache will and will not keep', () => {
  it('keeps the four places the map draws from', () => {
    for (const url of [
      'https://tiles.openfreemap.org/planet/10/1/2.pbf',
      'https://elevation-tiles-prod.s3.amazonaws.com/terrarium/10/1/2.png',
      'https://server.arcgisonline.com/ArcGIS/rest/10/1/2',
      'https://unpkg.com/maplibre-gl/dist/maplibre-gl.js',
    ]) assert.ok(isMapData(url), url);
  });

  it("LEAVES THE APP'S OWN API ALONE", () => {
    // This patches a global `fetch`. Everything the app does goes through it,
    // so anything beyond map data must come out exactly as it went in.
    for (const url of [
      'https://chivargo.com/places',
      'https://chivargo.com/quests',
      '/islands/koh-sichang.drift.json',
    ]) assert.equal(isMapData(url), false, url);
  });
});
