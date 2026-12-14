/**
 * The map's tile cache ON THE WEB, and fetching an island on purpose.
 *
 * There are two map implementations in this app and only one of them had
 * any of this. `WebTerrainMap.tsx` runs MapLibre inside a WebView on a
 * phone, and the page it injects carries its own IndexedDB cache, its own
 * intercepted `window.fetch` and its own `__preload`. `TerrainMap.tsx` runs
 * MapLibre GL JS straight in the browser, and carried none of it - so on
 * chivargo.com the map cached nothing at all, and the "save this island"
 * button was hidden behind `Platform.OS !== 'web'` rather than built.
 *
 * This is that page's cache, written once, in TypeScript, where it can be
 * read and tested instead of living inside a template string.
 *
 * The parts that decide anything are pure and take their fetch as an
 * argument, because the browser-only half - IndexedDB, patching a global -
 * cannot run in the test suite, and the arithmetic is the part that gets
 * a tile URL wrong.
 */

import type { TileCoord } from './tile-preload.ts';

/**
 * What counts as map data.
 *
 * Only these are cached; everything else - the app's own API above all -
 * goes through untouched, so a patched `fetch` cannot change how the rest
 * of the app behaves. The list is the native page's, unchanged, because
 * both maps draw from the same four places.
 */
export const MAP_DATA_HOSTS = /openfreemap|elevation-tiles-prod|arcgisonline|unpkg\.com/;

export const isMapData = (url: string): boolean => MAP_DATA_HOSTS.test(url);

/** The store, named as the WebView's page names it so the two never diverge. */
const DB_NAME = 'chivago-tiles';
const STORE = 'tiles';
const DB_VERSION = 1;

interface CachedResponse {
  b: ArrayBuffer;
  t: string;
}

/**
 * One tile URL from one template.
 *
 * `{-y}` is the TMS row order, which counts from the south. It has to be
 * replaced BEFORE `{y}`: replacing `{y}` first turns `{-y}` into `{-123}`
 * and every such tile 404s, which looks exactly like a dead tile server.
 */
export function expandTemplate(template: string, tile: TileCoord): string {
  const span = 2 ** tile.z;
  return template
    .split('{z}').join(String(tile.z))
    .split('{x}').join(String(tile.x))
    .split('{-y}').join(String(span - 1 - tile.y))
    .split('{y}').join(String(tile.y));
}

/**
 * Every tile of every source, in the order the tiles came, without repeats.
 *
 * A source is skipped for the zooms it does not serve; see `TileSource`.
 * The plan still asks for the whole range, because the range is about what
 * somebody wants to look at, and each source answers for as much of it as
 * it has.
 */
export function tileUrls(templates: readonly TileSource[], tiles: readonly TileCoord[]): string[] {
  const seen = new Set<string>();
  const urls: string[] = [];
  for (const tile of tiles) {
    for (const source of templates) {
      if (tile.z > source.maxZoom) continue;
      const url = expandTemplate(source.url, tile);
      if (!seen.has(url)) { seen.add(url); urls.push(url); }
    }
  }
  return urls;
}

/**
 * The little of a MapLibre map this module needs, so a test can hand it a
 * plain object.
 *
 * Deliberately loose about what a source is. MapLibre's own
 * `SourceSpecification` is a union, and most of its members - GeoJSON above
 * all - carry no `tiles` at all; demanding one here makes the real map fail
 * to typecheck against a shape it genuinely has. `tilesOf` asks each source
 * whether it happens to have a template, which is the real question.
 */
export interface StyleReader {
  getStyle: () => { sources?: Record<string, unknown> } | null | undefined;
  getSource: (id: string) => unknown;
}

/**
 * A tile source to fetch from: where its tiles live, and how deep it goes.
 *
 * `maxZoom` is not decoration. Measured against the live site on 10 Dec
 * 2026, ignoring it cost a download two different kinds of waste at once:
 * the elevation sheet stops at 15, so 66 requests for zoom 16 came back
 * 404; and the vector sheet stops at 14, so 90 tiles at 15 and 16 came back
 * 200, went into the cache, and will never be read - MapLibre asks that
 * source for zoom 14 and stretches it. Both are the same mistake, which is
 * fetching past what a source serves.
 */
export interface TileSource {
  url: string;
  /** Deepest zoom this source serves. `Infinity` where the style does not say. */
  maxZoom: number;
}

/** The first tile template of a source, if it is the kind of source that has one. */
function tilesOf(source: unknown): string | undefined {
  if (typeof source !== 'object' || source === null) return undefined;
  const tiles = (source as { tiles?: unknown }).tiles;
  if (!Array.isArray(tiles)) return undefined;
  const first = tiles[0];
  return typeof first === 'string' ? first : undefined;
}

/**
 * How deep a source goes.
 *
 * The live source is asked first for the same reason its template is: a
 * source declared as a TileJSON URL only learns its own depth once that
 * document resolves. No answer means no limit, which is the safe way round
 * - an unknown depth fetches what the plan asked for, as before.
 */
function maxZoomOf(source: unknown): number | undefined {
  if (typeof source !== 'object' || source === null) return undefined;
  const value = (source as { maxzoom?: unknown }).maxzoom;
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

/**
 * The tile templates the map is REALLY drawing from.
 *
 * Read from the loaded style, never guessed here: the vector source's
 * template is only known after MapLibre has resolved the TileJSON at
 * `tiles.openfreemap.org/planet`, so a URL written in this file would be a
 * URL that misses the cache. The live source is asked first because that is
 * the one holding the resolved template; the style's own entry is the
 * fallback for sources that carry their tiles inline.
 */
export function templatesFromStyle(map: StyleReader, extra: readonly string[] = []): TileSource[] {
  const templates: TileSource[] = [];
  const seen = new Set<string>();
  const add = (url: string | undefined, maxZoom: number | undefined) => {
    if (!url || !url.includes('{z}') || seen.has(url)) return;
    seen.add(url);
    templates.push({ url, maxZoom: maxZoom ?? Infinity });
  };
  try {
    const sources = map.getStyle()?.sources ?? {};
    for (const id of Object.keys(sources)) {
      let live: unknown;
      try { live = map.getSource(id); } catch { live = undefined; }
      const from = tilesOf(live) !== undefined ? live : sources[id];
      add(tilesOf(from), maxZoomOf(from) ?? maxZoomOf(live) ?? maxZoomOf(sources[id]));
    }
  } catch { /* a map still loading has no style; the extras below still go. */ }
  // An extra is a template nobody declared, so nobody said how deep it goes.
  for (const url of extra) add(url, undefined);
  return templates;
}

export interface PreloadProgress {
  done: number;
  total: number;
  finished: boolean;
}

/** How many tiles are in flight at once. Six is the WebView page's number. */
const LANES = 6;

/** Report every this many tiles. A count that moves on every tile is noise. */
const REPORT_EVERY = 8;

/**
 * Walk the list, keeping what comes back.
 *
 * Nothing here reads the responses: the point is that each one passes
 * through the cached `fetch` and lands in the same store the map reads
 * from, so this function needs to know nothing about how the cache works.
 *
 * A tile that will not come is not a reason to stop. The rest of the island
 * is still worth having and the map draws what it has, so a failure counts
 * as done and the walk carries on.
 */
export async function runPreload(
  urls: readonly string[],
  onProgress: (progress: PreloadProgress) => void,
  fetchUrl: (url: string) => Promise<unknown>,
  lanes: number = LANES,
): Promise<void> {
  const total = urls.length;
  onProgress({ done: 0, total, finished: total === 0 });
  if (total === 0) return;

  let next = 0;
  let done = 0;
  const step = async (): Promise<void> => {
    while (next < urls.length) {
      const url = urls[next]!;
      next += 1;
      try { await fetchUrl(url); } catch { /* see above: a missing tile is not a failure. */ }
      done += 1;
      if (done % REPORT_EVERY === 0 || done === total) {
        onProgress({ done, total, finished: done === total });
      }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, lanes) }, step));
  // Said again at the end: with lanes, the last `done === total` report can
  // be made by a lane that is not the last one to return.
  onProgress({ done: total, total, finished: true });
}

/* ------------------------------------------------------------------ *
 * The browser-only half. None of this runs in the test suite.
 * ------------------------------------------------------------------ */

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }).catch((error: unknown) => { dbPromise = null; throw error; });
  return dbPromise;
}

async function cacheGet(key: string): Promise<CachedResponse | null> {
  try {
    const db = await openDb();
    return await new Promise<CachedResponse | null>((resolve) => {
      const query = db.transaction(STORE, 'readonly').objectStore(STORE).get(key);
      query.onsuccess = () => resolve((query.result as CachedResponse | undefined) ?? null);
      query.onerror = () => resolve(null);
    });
  } catch { return null; }
}

async function cachePut(key: string, value: CachedResponse): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch { /* a full or blocked store costs a cached tile, never a drawn map. */ }
}

/** Set once `installTileCache` has patched `fetch`, so a second map does not patch it again. */
let installed = false;

/**
 * Put the cache in front of `window.fetch`.
 *
 * Online it answers from the network and keeps a copy; offline it answers
 * from the copy. A tile nobody has ever looked at is not in the cache and
 * cannot be invented - which is exactly why the island is worth fetching on
 * purpose, and why the button that does it is the point of this file.
 *
 * Safe to call on every map mount: the second call does nothing.
 */
export function installTileCache(): void {
  if (installed) return;
  if (typeof window === 'undefined' || typeof indexedDB === 'undefined') return;
  installed = true;

  const realFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (!isMapData(url)) return realFetch(input, init);
    try {
      const response = await realFetch(input, init);
      if (!response.ok) throw new Error(`bad response ${response.status}`);
      // Clone before the caller consumes it; a body can only be read once.
      response.clone().arrayBuffer()
        .then((buffer) => cachePut(url, { b: buffer, t: response.headers.get('content-type') ?? '' }))
        .catch(() => {});
      return response;
    } catch (error) {
      const hit = await cacheGet(url);
      if (!hit) throw error;
      return new Response(hit.b, { status: 200, headers: { 'content-type': hit.t } });
    }
  };
}

/** For the tests, which must not leak a patched `fetch` into the next file. */
export function resetTileCacheForTests(): void {
  installed = false;
  dbPromise = null;
}
