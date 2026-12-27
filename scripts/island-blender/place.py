"""Which shape stands where. Positions come from the map data and the database's
coordinates (as X, Z metres); only sizes are exaggerated, and `scale` says by how much.
"""
import math

import numpy as np

import landmarks as L
from build import Build

LIFT = 1.9        # everything vertical on this island is 1.9 times real; docs/76
CROWNS = 1500     # trees near the places people visit, drawn as shapes; the rest are in the picture

ROOFS = ('#b5502f', '#a8472e', '#c4683f', '#8f9a9f', '#a7afb2', '#7d8b93', '#3f6f97', '#4d7f66', '#c9c3b5', '#b9b2a2', '#9a5a3d')
WALLS = ('#efe8d8', '#e6dcc6', '#dfe4e2', '#f2e4c0', '#e3d0bf', '#d5dde2', '#eadfd0')

# id in the database -> shape, X, Z, scale, and the footprint it must line up with
HEROES = {
    'sc-palace': (L.green_house, 869, 388, 2.1, 412041779),
    'palace-wattana': (L.white_mansion, 815, 446, 2.0, 412041781),
    'palace-phongsi': (L.round_house, 836, 592, 1.9, 412133932),
    'palace-aphirom': (L.long_house, 865, 645, 1.8, 412133933),
    'sc-wat-atsadang': (L.round_temple, 720.7, 654.3, 2.3, None),
    'sc-chao-pho-khao-yai': (L.red_shrine, -369, -1724, 1.5, 412146792),
    'sc-kuan-yin-shrine': (L.kuan_yin, -411, -1666, 1.7, 1539132159),
    'sc-buddha-footprint': (L.mondop, -489, -1838, 3.2, 412146791),
    'sc-wat-chuthathit': (L.royal_temple, -306.4, -1646.2, 1.55, None),
    'sc-phra-lueang-chakraphong': (L.seated_buddha, -414.5, -585.3, 3.2, None),
    'sc-wat-tham-yai-prik': (L.cave_temple, -270, -436.6, 2.0, None),
    'tha-lang-tower': (L.tower, 224, -1030, 2.5, None),
    'sc-hospital': (L.hospital, -252, -1199, 1.5, 412192327),
    'sc-marinestation': (L.museum, 507, 35, 1.9, 412143703),
    'sc-chong-khao-khat': (L.pass_pavilion, -905, -1186, 3.0, None),
    'sc-koniix-garden-cottage': (L.cottage, None, None, 2.2, None),
}
TURN = {'sc-wat-atsadang': 0, 'sc-phra-lueang-chakraphong': 28, 'sc-wat-chuthathit': 12, 'sc-wat-tham-yai-prik': 20, 'sc-chong-khao-khat': 10, 'sc-koniix-garden-cottage': 15}


def facing(house):
    """The footprint's own direction whose front looks most nearly south, at the camera."""
    turn = -house['turn'] % 90
    return turn if turn <= 45 else turn - 90


def long_axis(house):
    turn = -house['turn'] % 180
    return turn if turn <= 90 else turn - 180


def generic(h, rng):
    """An ordinary building on its own footprint."""
    b, tall = Build(), h['w'] * h['d'] > 420
    wall, roof = WALLS[rng.integers(len(WALLS))], ROOFS[rng.integers(len(ROOFS))]
    floors = 2 if rng.random() < .35 or h['kind'] in ('hotel', 'guest_house') else 1
    if h['kind'] == 'industrial':
        wall, roof = '#cfd3d2', '#8f9a9f'
    up = (3.1 * floors + .5) * LIFT
    w, d = h['w'], h['d']
    if not h['solid'] and h['ring']:
        ring = np.array(h['ring']) - (h['x'], h['z'])
        turn = math.radians(h['turn'])           # undone here, because scene.py turns every house by it
        east, north = ring[:, 0], -ring[:, 1]
        flat = np.c_[east * math.cos(turn) - north * math.sin(turn), east * math.sin(turn) + north * math.cos(turn)]
        return b.wall(flat, 0, up, wall, roof).wall(flat, -9, 9, '#b8b0a0')
    b.box(0, 0, -9, w, d, 9.2, '#b8b0a0').box(0, 0, .2, w, d, up, wall)
    if tall and rng.random() < .5:
        b.box(0, 0, up + .2, w * 1.02, d * 1.02, .8, '#d3cdbf', '#b9b4a8')
    elif rng.random() < .55:
        b.hip(0, 0, up + .2, w, d, min(d, w) * .26 * LIFT, roof, .7)
    else:
        b.gable(0, 0, up + .2, w, d, min(d, w) * .26 * LIFT, roof, wall, .7)
    b.panes(w, d, 1.2 * LIFT, 1.3 * LIFT, max(2, round(w / 4)), L.GLASS, 1.4, '-y')
    return b


def deck(ring, base):
    """A pier: its mapped outline as a slab, on rows of piles."""
    ring = np.asarray(ring, float)
    if not np.allclose(ring[0], ring[-1]):
        a, b = ring[0], ring[-1]
        u = (b - a) / max(np.hypot(*(b - a)), 1e-6)
        n = np.array([-u[1], u[0]]) * 3
        ring = np.array([a - n, b - n, b + n, a + n])
    b = Build()
    flat = [(x, -z) for x, z in ring]
    b.wall(flat, base, 1.6, '#a39c8d', '#d2cabb')
    step = 22.0
    for p, q in zip(flat, flat[1:] + flat[:1]):
        run = math.hypot(q[0] - p[0], q[1] - p[1])
        for t in np.arange(step / 2, run, step):
            b.box(p[0] + (q[0] - p[0]) * t / run, p[1] + (q[1] - p[1]) * t / run, -4, 1.1, 1.1, base + 4, '#857e70')
    return b


def tank(ring):
    r = np.asarray(ring[:-1], float)
    c = r.mean(0)
    radius = np.hypot(*(r - c).T).mean()
    h = min(13.0, radius * .9) * LIFT
    return Build().lathe(0, 0, [(radius, -8), (radius, h), (0, h + radius * .12)], '#e9e8e2', 20), c, radius
