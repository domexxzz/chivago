"""Ko Sichang's real shape, turned into the grids Blender builds from.

    python scripts/island-blender/prepare.py <data dir> <build dir>

The data dir holds what was downloaded once and is never committed:
  13-<x>-<y>.png     Terrarium elevation tiles, the source island-terrain.mjs uses
  island.osm.json    roads, buildings and named places   (c) OpenStreetMap contributors
  shore.osm.json     coastline, piers and land use       (c) OpenStreetMap contributors
  buildings.osm.json building outlines                    (c) OpenStreetMap contributors

Axes are the app's own: X east, Z south, metres, zero at the centre of the
area's bbox. scripts/lib/geo.mjs is the contract; POSITIONS ARE NEVER MOVED.
"""
import json
import math
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image
from scipy import ndimage as nd

BBOX = dict(min_lat=13.1250, max_lat=13.1800, min_lng=100.7970, max_lng=100.8230)  # areas.ts
LAT0 = (BBOX['min_lat'] + BBOX['max_lat']) / 2
LNG0 = (BBOX['min_lng'] + BBOX['max_lng']) / 2

# The rectangle the ground picture covers. 9:16, so 2304 x 4096 is square metres.
X0, Z0, WIDTH, DEPTH = -1500.0, -3300.0, 3840.0, 3840.0 * 16 / 9
COLS, ROWS = 1152, 2048          # one field sample every 3.33 m
CELL = WIDTH / COLS
ZOOM = 13
THAM_PHANG = (-343, 786)

ROAD_WIDTH = {  # metres, a little generous: a 4 m lane is two pixels of the picture
    'unclassified': 9, 'residential': 7.5, 'service': 6, 'track': 5,
    'path': 3.6, 'footway': 3.6, 'steps': 4,
}


def metres_per_degree(lat):
    r = math.radians(lat)
    return (111132.92 - 559.82 * math.cos(2 * r) + 1.175 * math.cos(4 * r),
            111412.84 * math.cos(r) - 93.5 * math.cos(3 * r))


PER_LAT, PER_LNG = metres_per_degree(LAT0)


def to_xz(points):
    return np.array([((p['lon'] - LNG0) * PER_LNG, -(p['lat'] - LAT0) * PER_LAT) for p in points])


def to_px(xz, scale=1):
    """Metres to pixels of a raster `scale` times finer than the fields, in cv2's 1/16 px."""
    return np.round((np.asarray(xz) - (X0, Z0)) / CELL * scale * 16).astype(np.int32)


def fill(polygons, scale=1):
    out = np.zeros((ROWS * scale, COLS * scale), np.uint8)
    for p in polygons:
        cv2.fillPoly(out, [to_px(p, scale)], 255, cv2.LINE_AA, 4)
    return out


def stitch(lines):
    """Open coastline ways joined end to end into closed rings."""
    rings, pool = [], [np.asarray(x) for x in lines]
    while pool:
        ring = pool.pop(0)
        while np.hypot(*(ring[0] - ring[-1])) > .5:
            k = next((i for i, q in enumerate(pool) if np.hypot(*(q[0] - ring[-1])) < .5), None)
            if k is None:
                raise SystemExit('the coastline does not close')
            ring = np.vstack([ring, pool.pop(k)[1:]])
        rings.append(ring)
    return rings


def elevation(folder):
    """Metres above the sea on the field grid, from the four Terrarium tiles."""
    tiles = {tuple(map(int, f.stem.split('-')[1:])): np.asarray(Image.open(f).convert('RGB'), np.float64)
             for f in folder.glob(f'{ZOOM}-*.png')}
    xs, ys = sorted({t[0] for t in tiles}), sorted({t[1] for t in tiles})
    whole = np.vstack([np.hstack([tiles[x, y] for x in xs]) for y in ys])
    metres = whole @ (256, 1, 1 / 256) - 32768
    lng = LNG0 + (X0 + (np.arange(COLS) + .5) * CELL) / PER_LNG
    lat = np.radians(LAT0 - (Z0 + (np.arange(ROWS) + .5) * CELL) / PER_LAT)
    n = 2 ** ZOOM * 256
    u = (lng + 180) / 360 * n - xs[0] * 256 - .5
    v = (1 - np.arcsinh(np.tan(lat)) / math.pi) / 2 * n - ys[0] * 256 - .5
    if min(u.min(), v.min()) < 0 or u.max() > metres.shape[1] - 1 or v.max() > metres.shape[0] - 1:
        raise SystemExit(f'the height tiles in {folder} do not cover the island: have x {xs}, y {ys}')
    smooth = nd.gaussian_filter(metres, .8)
    return nd.map_coordinates(smooth, np.meshgrid(v, u, indexing='ij'), order=3, mode='nearest')


def load(folder):
    seen, ways = set(), []
    for name in ('buildings', 'shore', 'island'):
        for e in json.loads((folder / f'{name}.osm.json').read_text(encoding='utf8'))['elements']:
            if e['type'] == 'way' and e['id'] not in seen and e.get('geometry'):
                seen.add(e['id'])
                ways.append((e['id'], e.get('tags', {}), to_xz(e['geometry'])))
    return ways


def kind(tags):
    return tags.get('natural') or tags.get('landuse') or tags.get('man_made')


def main(data, build):
    ways = load(data)
    coast = [g for _, t, g in ways if t.get('natural') == 'coastline']
    rings = [g for g in coast if np.allclose(g[0], g[-1])] + stitch([g for g in coast if not np.allclose(g[0], g[-1])])
    areas = {}
    for _, t, g in ways:
        if kind(t) and not t.get('building') and np.allclose(g[0], g[-1]):
            areas.setdefault(kind(t), []).append(g)

    fine = fill(rings, 2) > 127
    signed = nd.distance_transform_edt(fine) - nd.distance_transform_edt(~fine)
    shore = cv2.resize(signed.astype(np.float32), (COLS, ROWS), interpolation=cv2.INTER_AREA) * CELL / 2

    raw = np.maximum(elevation(data), 0)
    ramp = np.clip(shore / 70, 0, 1)
    height = raw * (ramp * ramp * (3 - 2 * ramp))
    masks = {k: fill(v) for k, v in areas.items() if k != 'coastline'}
    zero = np.zeros((ROWS, COLS), np.uint8)
    sand = np.maximum(masks.get('sand', zero), masks.get('beach', zero))
    soft = cv2.GaussianBlur(sand, (0, 0), 5) / 255
    # Out of the water a rocky shore stands up at once; a beach climbs one in twenty.
    lift = np.where(shore > 0, np.minimum(shore, 16) * (.05 + .20 * (1 - np.clip(soft * 3, 0, 1))), 0)
    height = np.where(shore > 0, np.maximum(height, lift) + .3, np.maximum(shore * .22, -14))

    roads, lanes = [], {'road': np.zeros((ROWS * 4, COLS * 4), np.uint8), 'path': np.zeros((ROWS * 4, COLS * 4), np.uint8)}
    for _, t, g in ways:
        w = ROAD_WIDTH.get(t.get('highway'))
        if not w:
            continue
        walk = t['highway'] in ('path', 'footway', 'steps', 'track')
        roads.append(dict(kind=t['highway'], name=t.get('name'), line=g.round(2).tolist()))
        cv2.polylines(lanes['path' if walk else 'road'], [to_px(g, 4)], False, 255, max(1, round(w / CELL * 4)), cv2.LINE_AA, 4)

    buildings = [dict(id=i, tags=t, ring=g.round(2).tolist()) for i, t, g in ways if t.get('building')]
    piers = [dict(id=i, tags=t, ring=g.round(2).tolist()) for i, t, g in ways if t.get('man_made') == 'pier']
    tanks = [dict(id=i, tags=t, ring=g.round(2).tolist()) for i, t, g in ways if t.get('man_made') == 'storage_tank' and not t.get('building')]

    build.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(build / 'fields.npz', height=height.astype(np.float32), shore=shore.astype(np.float32),
                        sand=sand, built=fill([b['ring'] for b in buildings]),
                        road=cv2.resize(lanes['road'], (COLS, ROWS), interpolation=cv2.INTER_AREA),
                        path=cv2.resize(lanes['path'], (COLS, ROWS), interpolation=cv2.INTER_AREA),
                        **{f'use_{k}': v for k, v in masks.items() if k not in ('sand', 'beach', 'pier')})
    for k, v in lanes.items():
        cv2.imwrite(str(build / f'lane-{k}.png'), v)
    (build / 'things.json').write_text(json.dumps(dict(
        frame=dict(x0=X0, z0=Z0, width=WIDTH, depth=DEPTH, cols=COLS, rows=ROWS, cell=CELL),
        beach=min(areas['beach'], key=lambda g: np.hypot(*(g.mean(0) - THAM_PHANG))).round(2).tolist(),
        rings=[r.round(2).tolist() for r in rings], roads=roads, buildings=buildings, piers=piers, tanks=tanks),
        ensure_ascii=False), encoding='utf8')
    print(f'{len(rings)} coast rings, {len(buildings)} buildings, {len(roads)} ways, {len(piers)} piers, '
          f'highest {height.max():.0f} m, land {np.mean(shore > 0) * WIDTH * DEPTH / 1e6:.2f} km2, {sorted(masks)}')


if __name__ == '__main__':
    main(Path(sys.argv[1]), Path(sys.argv[2]))
