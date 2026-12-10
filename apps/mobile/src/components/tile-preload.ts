/**
 * Which map tiles to fetch BEFORE the signal goes, and how many that is.
 *
 * `WebTerrainMap.tsx` already keeps every tile it has fetched, in IndexedDB,
 * and serves them back when the network is gone. Its own comment states the
 * limit honestly: "a tile nobody has ever looked at is not in the cache and
 * cannot be invented, so an area never visited is still blank offline".
 *
 * That limit is the whole problem on Koh Sichang. A visitor steps off the
 * boat, loses signal at the first hill, and has never opened the map - so
 * the cache is empty exactly when the map is needed. Keeping what was seen
 * is not enough; the island has to be fetched on purpose, while there is
 * still a bar of signal on the pier.
 *
 * This module does the arithmetic only: a bounding box and a zoom range in,
 * a list of tile coordinates out. The fetching happens inside the WebView,
 * because that is where the intercepted `window.fetch` lives and therefore
 * the only place a fetch lands in the same cache the map reads from. The
 * WebView is handed coordinates rather than URLs on purpose: the vector
 * source's real tile template is only known after MapLibre has resolved the
 * TileJSON at `tiles.openfreemap.org/planet`, so the page reads it from its
 * own loaded style instead of this file guessing at it.
 */

import type { Bbox } from '@chivago/core';

export interface TileCoord {
  z: number;
  x: number;
  y: number;
}

/**
 * The latitude Web Mercator stops at. Beyond it the projection runs to
 * infinity, so every slippy-map scheme clamps here rather than producing a
 * tile row that does not exist.
 */
const MAX_LAT = 85.0511287798066;

/**
 * A ceiling on one download, in tiles.
 *
 * Not a technical limit - IndexedDB would take far more - but a promise to
 * the person holding the phone. At roughly 35 KB a tile this is about 20 MB,
 * which is a download somebody on island mobile data can finish and a size
 * they will not be angry about afterwards. A box too big for it loses its
 * deepest zoom, never half of one: a zoom level with holes in it draws as
 * grey squares, and grey squares read as a broken map rather than as a map
 * that was asked to cover too much ground.
 */
export const MAX_TILES = 600;

/** What one tile costs, averaged over vector, hillshade and satellite. An estimate, and labelled as one wherever it is shown. */
export const BYTES_PER_TILE = 35 * 1024;

const clamp = (value: number, low: number, high: number): number =>
  Math.min(high, Math.max(low, value));

export function lngToTileX(lng: number, z: number): number {
  const span = 2 ** z;
  return clamp(Math.floor(((lng + 180) / 360) * span), 0, span - 1);
}

export function latToTileY(lat: number, z: number): number {
  const span = 2 ** z;
  const rad = (clamp(lat, -MAX_LAT, MAX_LAT) * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * span);
  return clamp(y, 0, span - 1);
}

/** Every tile of one zoom level that touches the box. */
export function tilesAtZoom(bbox: Bbox, z: number): TileCoord[] {
  const x0 = lngToTileX(bbox.minLng, z);
  const x1 = lngToTileX(bbox.maxLng, z);
  // Latitude runs north-up and tile rows run south-down, so maxLat is the LOW row.
  const y0 = latToTileY(bbox.maxLat, z);
  const y1 = latToTileY(bbox.minLat, z);
  const tiles: TileCoord[] = [];
  for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x += 1) {
    for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y += 1) tiles.push({ z, x, y });
  }
  return tiles;
}

export interface TilePlan {
  /** Coarsest zoom first, so an interrupted download still leaves a readable overview. */
  tiles: TileCoord[];
  /** The deepest zoom that fitted whole. Lower than `maxZoom` means the box was too big. */
  deepestZoom: number;
  /** Rough download size. An estimate; see `BYTES_PER_TILE`. */
  estimatedBytes: number;
}

/**
 * The tiles to fetch for one area, coarsest first.
 *
 * Coarsest first matters more than it looks. A download that stops halfway -
 * the boat arrives, the signal drops, the person locks the phone - leaves
 * whatever was fetched. Ordered this way, what survives is the whole island
 * at low detail, which is still a usable map. Ordered the other way it would
 * be a few streets in sharp focus surrounded by nothing.
 */
export function planTiles(bbox: Bbox, minZoom: number, maxZoom: number, limit = MAX_TILES): TilePlan {
  const tiles: TileCoord[] = [];
  let deepestZoom = minZoom;
  for (let z = minZoom; z <= maxZoom; z += 1) {
    const level = tilesAtZoom(bbox, z);
    // A zoom level goes in whole or not at all; see MAX_TILES.
    if (tiles.length + level.length > limit) break;
    tiles.push(...level);
    deepestZoom = z;
  }
  return { tiles, deepestZoom, estimatedBytes: tiles.length * BYTES_PER_TILE };
}

/**
 * The zoom range worth keeping for an island on foot.
 *
 * 10 is the whole island and the sea around it - the view somebody opens the
 * map at. 16 is close enough to tell one pier from the next and to read a
 * street name, which is what "where do I put this bottle" needs. Deeper than
 * 16 multiplies the download by four for detail a walker does not use.
 */
export const ISLAND_MIN_ZOOM = 10;
export const ISLAND_MAX_ZOOM = 16;

export const planIsland = (bbox: Bbox): TilePlan =>
  planTiles(bbox, ISLAND_MIN_ZOOM, ISLAND_MAX_ZOOM);
