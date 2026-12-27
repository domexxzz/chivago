"""The island's ground colour, its trees and its houses, from the real grids.

    python scripts/island-blender/paint.py <build dir>

Writes albedo.png (what the ground is made of, no light in it), trees.npy and
houses.json for scene.py. Everything random is seeded: the same island twice.
"""
import json
import sys
from pathlib import Path

import cv2
import numpy as np
from scipy import ndimage as nd

from place import CROWNS, LIFT

SCALE = 2                       # albedo pixels per field sample: 2304 x 4096
RNG = np.random.default_rng(2027)
SETTLED = ('residential', 'commercial', 'retail')
# Where a visitor zooms in: X, Z and how far round it the trees are worth drawing.
FOCUS = ((869, 400, 190), (720, 654, 170), (850, 610, 150), (-400, -1700, 190), (-489, -1838, 130), (-414, -585, 150),
         (-270, -437, 130), (-905, -1186, 110), (-343, 785, 150), (507, 35, 130), (-252, -1199, 90), (-20, -880, 120))


def srgb(h):
    c = np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


def noise(shape, metres_per_px, size, octaves=4, seed=0):
    """Smooth noise 0..1 whose largest lumps are `size` metres across."""
    rng, out, total = np.random.default_rng(seed), np.zeros(shape, np.float32), 0
    for k in range(octaves):
        step = max(1.0, size / 2 ** k / metres_per_px)
        small = rng.random((int(shape[0] / step) + 4, int(shape[1] / step) + 4), np.float32)
        layer = cv2.resize(small, None, fx=step, fy=step, interpolation=cv2.INTER_CUBIC)[:shape[0], :shape[1]]
        out += layer * .55 ** k
        total += .55 ** k
    out /= total
    return np.clip((out - out.mean()) / (out.std() * 5) + .5, 0, 1)


def step(x, lo, hi):
    t = np.clip((x - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def lay(base, colour, amount):
    """Paint `colour` over `base`, `amount` thick."""
    a = amount[..., None]
    return base * (1 - a) + (srgb(colour) if isinstance(colour, str) else colour) * a


def blend(a, b, t):
    return srgb(a) * (1 - t[..., None]) + srgb(b) * t[..., None]


def albedo(f, lanes, cell):
    big = lambda a, how=cv2.INTER_CUBIC: cv2.resize(np.asarray(a, np.float32), None, fx=SCALE, fy=SCALE, interpolation=how)
    mask = lambda k, blur=2.0: cv2.GaussianBlur(big(f.get(k, np.zeros_like(f['shore']))) / 255, (0, 0), blur)
    px = cell / SCALE
    shore, height = big(f['shore']), big(f['height'])
    shape = shore.shape
    n1, n2, n3 = (noise(shape, px, s, o, k) for s, o, k in ((260, 5, 1), (46, 4, 2), (9, 2, 3)))
    slope = np.hypot(*np.gradient(cv2.GaussianBlur(height, (0, 0), 2), px))

    # Land: dry grass and red soil, darker under the forest.
    land = blend('#7d7c46', '#5d6a35', step(n1, .35, .65))
    land = lay(land, '#a5855c', step(n2, .56, .78) * .75)
    wild = np.clip(mask('use_forest', 5) + mask('use_wood', 5) + step(slope, .18, .42), 0, 1)
    land = lay(land, '#39431f', wild * .8)
    land = lay(land, '#8d8a55', mask('use_scrub', 6) * (1 - wild) * .55)
    for k in SETTLED:
        land = lay(land, blend('#b3a78f', '#8f8a68', step(n2, .35, .7)), mask(f'use_{k}', 5) * .85)
    near = cv2.GaussianBlur(big(f['built']) / 255, (0, 0), 7)
    land = lay(land, '#b5a98f', np.clip(near * 1.6, 0, .8))
    land = lay(land, blend('#c3bcaa', '#a29a83', n2), mask('use_industrial', 3))
    land = lay(land, blend('#d3c4a4', '#a98f6c', step(n2, .3, .7)), mask('use_quarry', 6))
    land = lay(land, blend('#8d877a', '#b9b3a4', n3), step(slope, .75, 1.2) * step(n2, .4, .6) * .8)
    for k in ('use_water', 'use_basin'):
        land = lay(land, blend('#2f5f5c', '#3f7a70', n2), step(mask(k, 1.2), .4, .6))

    # The edge: pale limestone where there is no beach, sand where there is.
    sand = np.clip(mask('sand', 5) * 1.8, 0, 1)
    ragged = shore + (n2 - .5) * 22 + (n3 - .5) * 9
    rock = (1 - step(ragged, 7, 19)) * (1 - sand)
    land = lay(land, blend('#6d675c', '#d2ccbd', step(n3 * .6 + n2 * .4, .3, .68)), rock)
    land = lay(land, blend('#ead9b4', '#d8c194', n2), sand)

    # Roads are what a visitor follows, so they are the lightest thing inland.
    fine = {k: cv2.resize(v, (shape[1], shape[0]), interpolation=cv2.INTER_AREA).astype(np.float32) / 255 for k, v in lanes.items()}
    dry = step(shore, -2, 1)
    verge = np.clip(cv2.GaussianBlur(fine['road'], (0, 0), 2.6) * 2.2, 0, 1)
    land = lay(land, '#6f684c', verge * .5)
    land = lay(land, '#dcc79c', np.clip(fine['path'] * 1.5, 0, 1) * .9)
    land = lay(land, blend('#e8e0cf', '#d6ccb8', n3), np.clip(fine['road'] * 1.3, 0, 1))

    # Sea: sandy and green on the shelf, blue once it is deep. Deep is one flat
    # colour, because the picture's edge is stretched to the horizon.
    off = -shore + (n1 - .5) * 110 + (n2 - .5) * 20
    sea = blend('#4fae9f', '#1d818e', step(off, 2, 48))
    sea = lay(sea, '#125f79', step(off, 34, 150))
    sea = lay(sea, '#0e4f6b', step(-shore, 110, 420))
    reef = step(n2 * .6 + n3 * .4, .5, .62) * (1 - step(-shore, 14, 62)) * (1 - sand)
    sea = lay(sea, '#3b6b5b', reef * .6)
    bay = cv2.GaussianBlur(sand, (0, 0), 22)
    sea = lay(sea, '#9fdcc4', np.clip(bay * 2.4, 0, 1) * (1 - step(-shore, 8, 95)) * .8)
    foam = np.exp(-((-shore - 2.2 - (n2 - .5) * 7) / 2.0) ** 2) * step(n3, .3, .6)
    foam += .55 * np.exp(-((-shore - 11 - (n2 - .5) * 16) / 1.6) ** 2) * step(n3, .5, .7) * np.clip(bay * 3, .25, 1)
    sea = lay(sea, '#eef6f2', np.clip(foam, 0, 1) * .85)
    out = sea * (1 - dry[..., None]) + land * dry[..., None]
    return np.clip(out, 0, 1)


def trees(f, cell):
    """One row a tree: x, z, crown radius, tone. Never on a road, a roof or a beach."""
    grid = 6.2
    rows, cols = int(f['shore'].shape[0] * cell / grid), int(f['shore'].shape[1] * cell / grid)
    j, i = np.mgrid[0:rows, 0:cols]
    u = (i + (j % 2) * .5 + RNG.uniform(-.42, .42, i.shape)) * grid
    v = (j + RNG.uniform(-.42, .42, i.shape)) * grid
    at = lambda a: nd.map_coordinates(np.asarray(a, np.float32), [v / cell - .5, u / cell - .5], order=1, mode='nearest')
    shape = f['shore'].shape
    n1, n2 = noise(shape, cell, 180, 4, 11), noise(shape, cell, 38, 3, 12)
    slope = np.hypot(*np.gradient(cv2.GaussianBlur(f['height'], (0, 0), 2), cell))
    use = lambda k: cv2.GaussianBlur(f.get(f'use_{k}', np.zeros(shape, np.uint8)).astype(np.float32) / 255, (0, 0), 2)
    dense = .50 + .55 * step(slope, .10, .34) + .7 * use('forest') + .5 * use('wood') - .10 * use('scrub')
    dense += (n1 - .5) * .9 + (n2 - .5) * .7
    settled = np.clip(sum(use(k) for k in SETTLED), 0, 1)
    dense = dense * (1 - .72 * settled) * (1 - .93 * use('industrial')) * (1 - .96 * use('quarry'))
    for k in ('water', 'basin'):
        dense = np.where(use(k) > .1, 0, dense)
    clear = lambda a, r: nd.distance_transform_edt(np.asarray(a) < 90) * cell > r
    open_ = clear(f['road'], 7.5) & clear(f['path'], 4.5) & clear(f['built'], 5) & clear(f['sand'], 5) & (f['shore'] > 13)
    keep = (at(np.clip(dense, 0, 1)) > RNG.random(u.shape)) & (at(open_) > .8)
    r = (3.1 + 1.9 * RNG.random(u.shape)) * (1 + .25 * at(np.clip(use('forest'), 0, 1)))
    tone = np.clip(at(n1) * .6 + RNG.random(u.shape) * .55 - .08, 0, 1)
    return np.c_[u[keep], v[keep], r[keep], tone[keep]].astype(np.float32)


def importance(t, f, things, cell):
    """How much each tree matters: near a place people visit, or among the houses."""
    x0, z0 = things['frame']['x0'], things['frame']['z0']
    built = nd.distance_transform_edt(f['built'] < 90) * cell
    road = nd.distance_transform_edt(f['road'] < 90) * cell
    near = lambda a: nd.map_coordinates(a.astype(np.float32), [(t[:, 1] - z0) / cell - .5, (t[:, 0] - x0) / cell - .5], order=1)
    score = np.maximum(0, 1 - near(built) / 60) + .55 * np.maximum(0, 1 - near(road) / 26)
    for x, z, r in FOCUS:
        score += 1.6 * np.maximum(0, 1 - np.hypot(t[:, 0] - x, t[:, 1] - z) / r)
    return score + RNG.random(len(t)) * .05


def surface(f, t, focus, things, cell):
    """Ground plus the roof of the forest, which is what the phone's mesh follows."""
    fr = things['frame']
    crown = np.zeros(f['shore'].shape, np.float32)
    rest = np.argsort(-focus)[CROWNS:]
    for x, z, r, _ in t[rest]:
        col, row = int((x - fr['x0']) / cell), int((z - fr['z0']) / cell)
        crown[row, col] = max(crown[row, col], r * 2.2)
    crown = nd.grey_dilation(crown, size=(3, 3))
    cover = cv2.GaussianBlur((crown > 0).astype(np.float32), (0, 0), 1.6)
    crown = cv2.GaussianBlur(crown, (0, 0), 1.3) * np.clip(cover * 1.3, 0, 1)
    ground = np.where(f['shore'] > 0, f['height'], np.maximum(f['height'], -14))
    return (np.where(f['shore'] > 4, ground * LIFT + crown, ground * LIFT)).astype(np.float32)


def outline(ring):
    """The tightest rectangle round a footprint: centre, sides (long first), turn."""
    (cx, cz), (w, d), turn = cv2.minAreaRect(np.asarray(ring, np.float32))
    if w < d:
        w, d, turn = d, w, turn + 90
    return cx, cz, w, d, turn


def houses(things, f):
    """Every mapped building, then quiet infill where the map says only 'residential'."""
    fr = things['frame']
    out = []
    for b in things['buildings']:
        if b['tags'].get('man_made') in ('storage_tank', 'lighthouse'):
            continue
        cx, cz, w, d, turn = outline(b['ring'])
        area = cv2.contourArea(np.asarray(b['ring'], np.float32))
        if w < 3 or d < 2.5:
            continue
        out.append(dict(id=b['id'], x=cx, z=cz, w=w, d=d, turn=turn, solid=area / (w * d) > .72, ring=b['ring'],
                        kind=b['tags'].get('tourism') or b['tags'].get('amenity') or b['tags']['building'], real=True))
    taken = cv2.dilate((f['built'] > 60).astype(np.uint8), np.ones((5, 5)))
    taken |= ((f['road'] > 60) | (f['path'] > 60)).astype(np.uint8)
    zone = np.clip(sum(f[f'use_{k}'].astype(int) for k in SETTLED), 0, 255) > 127
    segments = [(np.array(a), np.array(b)) for r in things['roads'] if r['kind'] in ('residential', 'service', 'unclassified')
                for a, b in zip(r['line'], r['line'][1:])]
    for a, b in segments:
        length = np.hypot(*(b - a))
        if length < 14:
            continue
        along = (b - a) / length
        side = np.array([-along[1], along[0]])
        for t in np.arange(7, length - 5, 13.5):
            for s in (-1, 1):
                w, d = RNG.uniform(8.5, 12), RNG.uniform(7, 10)
                c = a + along * t + side * s * (d / 2 + 8.5)
                col, row = int((c[0] - fr['x0']) / fr['cell']), int((c[1] - fr['z0']) / fr['cell'])
                if not (2 < row < fr['rows'] - 3 and 2 < col < fr['cols'] - 3) or not zone[row, col]:
                    continue
                if taken[row - 1:row + 2, col - 1:col + 2].any() or f['shore'][row, col] < 10:
                    continue
                taken[row - 2:row + 3, col - 2:col + 3] = 1
                out.append(dict(id=int(1000 + len(out)), x=float(c[0]), z=float(c[1]), w=float(w), d=float(d),
                                turn=float(np.degrees(np.arctan2(along[1], along[0]))), solid=True, ring=None, kind='infill', real=False))
    return out


def main(build):
    things = json.loads((build / 'things.json').read_text(encoding='utf8'))
    f = dict(np.load(build / 'fields.npz'))
    cell = things['frame']['cell']
    lanes = {k: cv2.imread(str(build / f'lane-{k}.png'), cv2.IMREAD_GRAYSCALE) for k in ('road', 'path')}
    colour = albedo(f, lanes, cell)
    coded = np.where(colour <= .0031308, colour * 12.92, 1.055 * np.power(colour, 1 / 2.4) - .055)
    cv2.imwrite(str(build / 'albedo.png'), np.round(coded[..., ::-1] * 255).astype(np.uint8))
    t = trees(f, cell)
    t[:, 0] += things['frame']['x0']
    t[:, 1] += things['frame']['z0']
    np.save(build / 'trees.npy', t)
    focus = importance(t, f, things, cell)
    np.save(build / 'focus.npy', focus.astype(np.float32))
    np.save(build / 'surface.npy', surface(f, t, focus, things, cell))
    h = houses(things, f)
    (build / 'houses.json').write_text(json.dumps(h), encoding='utf8')
    print(f"{len(t)} trees, {sum(x['real'] for x in h)} mapped houses, {sum(not x['real'] for x in h)} infill")


if __name__ == '__main__':
    main(Path(sys.argv[1]))
