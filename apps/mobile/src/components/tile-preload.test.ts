import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { KOH_SICHANG_BBOX, SAMUI_BBOX, type Bbox } from '@chivago/core';
import {
  BYTES_PER_TILE, ISLAND_MAX_ZOOM, ISLAND_MIN_ZOOM, MAX_TILES,
  latToTileY, lngToTileX, planIsland, planTiles, tilesAtZoom,
} from './tile-preload.ts';

describe('a tile coordinate is the one the tile servers use', () => {
  test('zoom 0 is one tile and everything lands in it', () => {
    assert.equal(lngToTileX(-180, 0), 0);
    assert.equal(lngToTileX(179.9, 0), 0);
    assert.equal(latToTileY(0, 0), 0);
  });

  test('the prime meridian and the equator meet at the corner of the four zoom-1 tiles', () => {
    assert.equal(lngToTileX(0, 1), 1);
    assert.equal(lngToTileX(-0.0001, 1), 0);
    assert.equal(latToTileY(0, 1), 1);
    assert.equal(latToTileY(0.0001, 1), 0);
  });

  test('Koh Sichang sits where OpenStreetMap says it does', () => {
    // The slippy-map tile that covers the island at zoom 12 is 3194/1897.
    assert.deepEqual(
      { x: lngToTileX(100.81, 12), y: latToTileY(13.15, 12) },
      { x: 3194, y: 1897 },
    );
  });

  test('a latitude past the Mercator limit is clamped, not turned into a tile that does not exist', () => {
    for (const z of [1, 5, 12]) {
      const span = 2 ** z;
      assert.ok(latToTileY(89.9, z) >= 0, 'north pole stays on the grid');
      assert.ok(latToTileY(-89.9, z) <= span - 1, 'south pole stays on the grid');
      assert.ok(lngToTileX(180, z) <= span - 1, 'the dateline does not fall off the east edge');
    }
  });
});

describe('a zoom level covers the whole box and no more', () => {
  test('a box inside one tile asks for that one tile', () => {
    // Well inside z12/3194/1897, whose edges are lng 100.72266-100.81055.
    const tiny: Bbox = { minLat: 13.150, maxLat: 13.152, minLng: 100.805, maxLng: 100.808 };
    assert.deepEqual(tilesAtZoom(tiny, 12), [{ z: 12, x: 3194, y: 1897 }]);
  });

  test('north is the LOW tile row, which is the easy thing to get backwards', () => {
    const tiles = tilesAtZoom(KOH_SICHANG_BBOX, 14);
    const north = latToTileY(KOH_SICHANG_BBOX.maxLat, 14);
    const south = latToTileY(KOH_SICHANG_BBOX.minLat, 14);
    assert.ok(north <= south, 'maxLat must give the smaller y');
    assert.equal(Math.min(...tiles.map((t) => t.y)), north);
    assert.equal(Math.max(...tiles.map((t) => t.y)), south);
  });

  test('every corner of the box is inside some tile of the level', () => {
    const has = (tiles: { x: number; y: number }[], x: number, y: number) =>
      tiles.some((t) => t.x === x && t.y === y);
    const tiles = tilesAtZoom(KOH_SICHANG_BBOX, 15);
    for (const lat of [KOH_SICHANG_BBOX.minLat, KOH_SICHANG_BBOX.maxLat]) {
      for (const lng of [KOH_SICHANG_BBOX.minLng, KOH_SICHANG_BBOX.maxLng]) {
        assert.ok(has(tiles, lngToTileX(lng, 15), latToTileY(lat, 15)), `${lat},${lng} is covered`);
      }
    }
  });

  test('the count grows about fourfold a zoom, which is why the ceiling exists', () => {
    const at14 = tilesAtZoom(KOH_SICHANG_BBOX, 14).length;
    const at15 = tilesAtZoom(KOH_SICHANG_BBOX, 15).length;
    assert.ok(at15 > at14, `${at15} should exceed ${at14}`);
    assert.ok(at15 <= at14 * 6, 'and not explode beyond the fourfold plus edges');
  });
});

describe('a plan is ordered so that an interrupted download is still a map', () => {
  test('coarsest zoom first', () => {
    const { tiles } = planTiles(KOH_SICHANG_BBOX, 10, 14);
    const zooms = tiles.map((t) => t.z);
    assert.deepEqual(zooms, [...zooms].sort((a, b) => a - b));
    assert.equal(zooms[0], 10);
    assert.equal(zooms.at(-1), 14);
  });

  test('Koh Sichang fits whole, which is the point of the feature', () => {
    const plan = planIsland(KOH_SICHANG_BBOX);
    assert.equal(plan.deepestZoom, ISLAND_MAX_ZOOM, 'the island reaches full detail');
    assert.ok(plan.tiles.length <= MAX_TILES, `${plan.tiles.length} tiles is within the ceiling`);
    assert.ok(plan.estimatedBytes < 20 * 1024 * 1024, 'and under twenty megabytes');
  });

  test('a box too big loses its deepest zoom WHOLE, never half of one', () => {
    const plan = planTiles(SAMUI_BBOX, ISLAND_MIN_ZOOM, 18);
    assert.ok(plan.deepestZoom < 18, 'Samui at zoom 18 is more than the ceiling allows');
    assert.ok(plan.tiles.length <= MAX_TILES);
    // Whole levels only: every zoom present must hold all of its own tiles.
    for (let z = ISLAND_MIN_ZOOM; z <= plan.deepestZoom; z += 1) {
      assert.equal(
        plan.tiles.filter((t) => t.z === z).length,
        tilesAtZoom(SAMUI_BBOX, z).length,
        `zoom ${z} is complete`,
      );
    }
    assert.equal(plan.tiles.filter((t) => t.z > plan.deepestZoom).length, 0, 'and nothing deeper leaked in');
  });

  test('an impossible range asks for nothing rather than throwing', () => {
    assert.deepEqual(planTiles(KOH_SICHANG_BBOX, 14, 13).tiles, []);
  });

  test('a zoom whose first level already exceeds the limit yields nothing', () => {
    const plan = planTiles(SAMUI_BBOX, 16, 18, 4);
    assert.deepEqual(plan.tiles, []);
    assert.equal(plan.estimatedBytes, 0);
  });

  test('no tile is asked for twice', () => {
    const { tiles } = planIsland(KOH_SICHANG_BBOX);
    const keys = new Set(tiles.map((t) => `${t.z}/${t.x}/${t.y}`));
    assert.equal(keys.size, tiles.length);
  });

  test('the size estimate follows the count', () => {
    const plan = planTiles(KOH_SICHANG_BBOX, 10, 12);
    assert.equal(plan.estimatedBytes, plan.tiles.length * BYTES_PER_TILE);
  });
});
