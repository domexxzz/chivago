"""What makes the room somebody's: the rug, a cushion, a palm in a basket, a lamp and the curtain.

None of it looks like anything that can be earned. The shelf is the record, and only the traveller fills it.
"""
import math

import bpy
import numpy as np

from kit import apply, box, gathered, grid_faces, joined, lathe, new_mesh, rope, smooth_line, sweep, tube, turned
from light import sun_direction
from materials import Graph, linear

STAND = (-.28, 0.0)          # where ChangChang stands
RUG = .57
BRAID = .0335


def braided():
    """Jute plaited into one long braid and sewn round and round."""
    g = Graph('rug')
    p = g.add('VectorMath', {0: g.add('NewGeometry').outputs['Position'], 1: (STAND[0], STAND[1], 0)}, operation='SUBTRACT').outputs[0]
    x, y, _ = g.add('SeparateXYZ', {0: p}).outputs
    r = g.math('SQRT', g.math('ADD', g.math('MULTIPLY', x, x), g.math('MULTIPLY', y, y)))
    turns = g.math('DIVIDE', r, BRAID)
    ring = g.math('FLOOR', turns)
    u = g.math('SUBTRACT', g.math('MULTIPLY', g.math('FRACT', turns), 2.0), 1.0)
    round_ = g.math('DIVIDE', g.math('ARCTAN2', y, x), 2 * math.pi)
    count = g.math('ROUND', g.math('MULTIPLY', g.math('ADD', ring, .5), 2 * math.pi * .74))
    along = g.math('ADD', g.math('MULTIPLY', round_, count), g.math('MULTIPLY', ring, .37))
    plait = g.math('ABSOLUTE', g.math('SINE', g.math('MULTIPLY', math.pi, g.math('ADD', along, g.math('MULTIPLY', g.math('ABSOLUTE', u), .62)))))
    dome = g.math('SQRT', g.math('SUBTRACT', 1.0, g.math('MULTIPLY', g.math('MULTIPLY', u, u), .96)))
    fine = g.noise(g.where((150, 150, 150)), 1.0, 4, .7)
    height = g.math('MULTIPLY', dome, g.math('ADD', .45, g.math('MULTIPLY', plait, .55)))
    jute = g.ramp(g.math('ADD', g.math('MULTIPLY', fine, .55), g.math('MULTIPLY', g.noise(g.where((5, 5, 5)), 1.0, 3), .45)), (.3, '#a98a57'), (.72, '#ecd6a6'))
    blue = g.ramp(fine, (.3, '#1f5597'), (.75, '#6aa6d6'))
    bands = g.math('ADD', g.math('COMPARE', ring, 13.0, 1.1), g.math('COMPARE', ring, 8.0, .1), clamp=True)
    tone = g.mix(bands, jute, blue)
    tone = g.mix(g.math('POWER', g.math('SUBTRACT', 1.0, height), 1.5), tone, linear('#3a2817'), 'MULTIPLY')
    normal = g.bump(g.math('ADD', height, g.math('MULTIPLY', fine, .16)), .95, .013)
    return g.finish(tone, .92, normal, Sheen_Weight=.25)


def rug():
    r = np.r_[np.linspace(.001, RUG - .02, 16), RUG - .01, RUG - .003, RUG]
    z = np.r_[np.full(16, .017), .0155, .010, .0]
    wave = lambda a: 1 + .006 * np.sin(a * 5 + 1) + .004 * np.sin(a * 11)
    a = np.linspace(0, 2 * np.pi, 96, endpoint=False)
    v = np.stack([STAND[0] + r[:, None] * np.cos(a) * wave(a), STAND[1] + r[:, None] * np.sin(a) * wave(a), np.repeat(z[:, None], 96, 1)], -1)
    return new_mesh('rug', v.reshape(-1, 3), grid_faces(len(r), 96, wrap_cols=True), braided(), smooth=True)


def cushion(m, at=(.80, .72, 0), turn=.98):
    """A triangle cushion of the kind every Thai porch has, in ChangChang's own print."""
    long, side, n, k = .40, .33, 26, 60
    corner = np.array([(-.5, 0), (.5, 0), (0, .80)]) * side
    middle = corner.mean(0)
    ring = []
    for a in np.linspace(0, 3, k, endpoint=False):
        i, f = int(a) % 3, a % 1
        p = corner[i] * (1 - f) + corner[(i + 1) % 3] * f
        out = (p - middle) / np.linalg.norm(p - middle)
        ring.append(p + out * .030 * math.sin(math.pi * f) - out * .030 * (1 - math.sin(math.pi * f)) ** 4)
    ring = np.array(ring) + (0, .012)
    middle = ring.mean(0)
    u = np.linspace(-1, 1, n)
    size = (1 - .05 * np.abs(u) ** 12) * (1 - .030 * np.abs(np.cos(u * math.pi * 2)) ** 14)
    v = np.stack([np.c_[np.full(k, x * long / 2), middle + (ring - middle) * q] for x, q in zip(u, size)])
    put = dict(rot=(0, 0, turn), at=at)
    out = [new_mesh('cushion', turned(v.reshape(-1, 3), **put), grid_faces(n, k, wrap_cols=True), m['cloth'], smooth=True)]
    piping, caps = [], []
    for x in (-1, 1):
        s = np.linspace(.95, .02, 9)
        cap = np.stack([np.c_[np.full(k, x * (long / 2 + .020 * (1 - q ** 2) ** .5 - .004)), middle + (ring - middle) * q] for q in s])
        caps.append((turned(cap.reshape(-1, 3), **put), grid_faces(9, k, wrap_cols=True)[:, ::x]))
        for q, thick in ((.955, .0062), (.52, .0032)):
            line = np.c_[np.full(k, x * (long / 2 + .020 * (1 - q ** 2) ** .5 - .003)), middle + (ring - middle) * q]
            piping.append(sweep(turned(line, **put), thick, 6, closed=True))
    return [*out, gathered('cap', caps, m['coral']), gathered('piping', piping, m['frame_x'])]


def fish(at, long, turn):
    """A plaited carp: two leaning diamonds, a tail and fins, thin as the leaf it is made of."""
    t = np.linspace(0, 1, 13)
    tall = .30 * long * np.interp(t, (0, .42, 1), (.06, 1, .16))
    thick = .085 * long * np.sin(np.pi * np.clip(t, .03, .97))
    x = (t - .5) * long
    v = np.concatenate([np.stack([x, np.zeros(13), tall], 1), np.stack([x, -thick, np.zeros(13)], 1), np.stack([x, np.zeros(13), -tall], 1), np.stack([x, thick, np.zeros(13)], 1)])
    f = [(a * 13 + k, a * 13 + k + 1, ((a + 1) % 4) * 13 + k + 1, ((a + 1) % 4) * 13 + k) for a in range(4) for k in range(12)]
    parts = [(v, f)]
    leaf = lambda *p: parts.append((np.array(p), [(0, 1, 2, 3)]))
    e = long / 2
    leaf((e * .94, 0, .02 * long), (e * 1.52, .012, .24 * long), (e * 1.34, .004, .05 * long), (e * .96, 0, -.01 * long))
    leaf((e * .94, 0, -.02 * long), (e * 1.52, -.012, -.24 * long), (e * 1.34, -.004, -.05 * long), (e * .96, 0, .01 * long))
    leaf((-.10 * long, 0, .27 * long), (.16 * long, 0, .23 * long), (.30 * long, .01, .37 * long), (.10 * long, .004, .40 * long))
    leaf((-.06 * long, 0, -.27 * long), (.14 * long, 0, -.23 * long), (.24 * long, -.01, -.35 * long), (.08 * long, -.004, -.38 * long))
    return [(turned(p, (0, 0, turn), at), q) for p, q in parts]


def mobile(m, at=(-.74, .93, 1.70)):
    """The woven carp that hangs over a Thai cradle for luck, and turns in whatever air comes in."""
    x, y, z = at
    thread = lambda a, b: sweep(np.linspace(a, b, 3), .0014, 4)
    fishes, threads, beads = fish(at, .27, .12), [thread((x, y, z + .075), (x, y, z + .75))], []
    for k, (dx, drop, turn) in enumerate(((-.125, .165, -.25), (-.03, .235, .22), (.065, .175, -.12), (.150, .240, .3))):
        p = (x + dx, y + .012 * (-1) ** k, z - drop)
        threads.append(thread((x + dx, y, z - .05 + abs(dx) * .12), (p[0], p[1], p[2] + .022)))
        fishes += fish(p, .092, turn)
        beads.append((x + dx, y, z - drop * .62))
    balls = [lathe('bead', [(.001, -.008), (.0068, -.005), (.0085, 0), (.0068, .005), (.001, .008)], m['coral'], b, 12) for b in beads]
    return joined('mobile', [gathered('fish', fishes, m['palm_leaf'], smooth=False), gathered('thread', threads, m['rope']), *balls])


def basket(m, at, r=.155, tall=.24):
    """Wicker: uprights, and canes going in front of one and behind the next."""
    parts, posts = [], 26
    belly = lambda h: r * (.80 + .30 * math.sin(math.pi * (h / tall * .82 + .10)))
    for row in range(19):
        h = .008 + row * tall / 19
        a = np.linspace(0, 2 * np.pi, posts * 4, endpoint=False)
        out = belly(h) + .0055 * np.cos(a * posts / 2 + math.pi * row)
        parts.append(sweep(np.c_[out * np.cos(a), out * np.sin(a), np.full(len(a), h)] + at, .0066, 5, closed=True))
    for k in range(posts):
        a = k * 2 * np.pi / posts
        line = [(belly(h) * math.cos(a), belly(h) * math.sin(a), h) for h in np.linspace(0, tall + .008, 7)]
        parts.append(sweep(np.array(line) + at, .0052, 5))
    rim = np.linspace(0, 2 * np.pi, 220, endpoint=False)
    for s in range(2):
        wrap = belly(tall) + .008 * np.cos(rim * 30 + s * np.pi)
        parts.append(sweep(np.c_[wrap * np.cos(rim), wrap * np.sin(rim), tall + .012 + .008 * np.sin(rim * 30 + s * np.pi)] + at, .0085, 5, closed=True))
    inside = lathe('soil', [(.001, tall - .035), (belly(tall) - .012, tall - .03)], m['soil'], at, 28)
    return [gathered('basket', parts, m['wicker']), inside]


def frond(rng, root, lean, turn, long, pairs=17):
    """One palm leaf: a rib that bows under its own weight, and leaflets folded along it."""
    out = np.array([math.cos(turn), math.sin(turn), 0])
    tip = root + out * long * math.sin(lean) * 1.05 + (0, 0, long * math.cos(lean) * .82)
    mid = root + out * long * .34 * math.sin(lean) + (0, 0, long * .60)
    line = smooth_line([root, mid, tip], 44)
    ribs, blades = [sweep(line, np.linspace(.0062, .0014, 44), 5)], []
    across = np.cross(out, (0, 0, 1))
    for k in range(pairs):
        s = .26 + .74 * k / (pairs - 1)
        at = int(s * 43)
        way = line[min(at + 1, 43)] - line[at - 1]
        way /= np.linalg.norm(way)
        size = long * .34 * math.sin(math.pi * min(1, .20 + s * .74)) ** .8
        for side in (-1, 1):
            go = across * side * .86 + way * (.45 + .3 * s) + rng.normal(0, .05, 3)
            go /= np.linalg.norm(go)
            blades.append(blade(line[at], go, way, size * rng.uniform(.9, 1.08), side))
    return ribs, blades


def blade(at, go, way, long, side, n=7):
    t = np.linspace(0, 1, n)
    wide = .058 * long * 1.9 * np.sin(np.pi * np.clip(t * .93 + .05, 0, 1)) ** .75
    drop = np.array([0, 0, -1])
    middle = at + go * (t * long)[:, None] + drop * (t ** 2 * long * .30)[:, None]
    up = np.cross(go, way) * side
    fold = up / np.linalg.norm(up)
    a, b = middle + way * wide[:, None] + fold * wide[:, None] * .35, middle - way * wide[:, None] + fold * wide[:, None] * .35
    v = np.stack([a, middle, b], 1).reshape(-1, 3)
    return v, grid_faces(n, 3)


def palm(m, at=(-1.10, .86, 0.0)):
    rng, ribs, old, young = np.random.default_rng(11), [], [], []
    root = np.array(at) + (0, 0, .20)
    for k in range(11):
        inner = k > 7
        r, b = frond(rng, root + rng.normal(0, .012, 3) * (1, 1, 0), (.22 if inner else rng.uniform(.5, .92)), k * 2.4 + rng.uniform(-.2, .2), rng.uniform(.62, .80) if inner else rng.uniform(.54, .74))
        ribs += r
        (young if inner else old).extend(b)
    return joined('palm', [gathered('ribs', ribs, m['leaf_young']), gathered('old', old, m['leaf']), gathered('young', young, m['leaf_young'])]), basket(m, np.array(at))


def lamp(m, at=(.165, .80, 1.68), r=.115):
    """Split rattan bent into a globe, with a warm bulb in it."""
    parts = []
    t = np.linspace(.02, .98, 26)
    for k in range(20):
        for way in (-1, 1):
            a = k * 2 * np.pi / 20 + way * t * 1.9
            q = np.sin(np.pi * t) ** .62
            parts.append(sweep(np.c_[r * q * np.cos(a), r * q * np.sin(a), -r * .92 * np.cos(np.pi * t)] + at, .0036, 5))
    a = np.linspace(0, 2 * np.pi, 48, endpoint=False)
    for h, q in ((-.88, .34), (.88, .34), (0, 1.0)):
        parts.append(sweep(np.c_[r * q * np.cos(a), r * q * np.sin(a), np.full(48, h * r * .92)] + at, .0052, 6, closed=True))
    x, y, z = at
    bulb = lathe('bulb', [(.001, -.032), (.022, -.022), (.030, 0), (.024, .022), (.012, .04)], m['bulb'], (x, y, z), 20)
    cap = lathe('cap', [(.014, .036), (.014, .125), (.030, .13), (.030, .142), (.004, .146)], m['brass'], (x, y, z), 24)
    cord = rope('cord', [(x, y, z + .14), (x, y, z + .5), (x, y, z + .7)], .0045, m['rope'], 30)
    warm = bpy.data.lights.new('lamp', 'POINT')
    warm.energy, warm.color, warm.shadow_soft_size = 2.2, (1, .66, .34), .03
    o = bpy.data.objects.new('lamp', warm)
    bpy.context.scene.collection.objects.link(o)
    o.location = at
    return [gathered('shade', parts, m['rattan']), bulb, cap, cord]


def curtain(m, x0=-1.33, x1=-1.03, top=2.06, foot=.12):
    """Linen drawn to one side and tied, so its folds pinch and fall open again."""
    rows, cols, tie = 60, 110, .92
    u, h = np.meshgrid(np.linspace(0, 1, cols), np.linspace(0, 1, rows))
    z = top + (foot - top) * h
    pinch = 1 - .50 * np.exp(-((z - tie) / .20) ** 2)
    middle = (x0 + x1) / 2 - .02 * np.exp(-((z - tie) / .22) ** 2)
    x = middle + (u - .5) * (x1 - x0) * pinch * (1 + .10 * h)
    deep = .030 * (.55 + .6 * h) * np.where(pinch < .8, .75, 1)
    y = 1.135 + deep * np.sin(u * 2 * np.pi * 7.5 + .7 * np.sin(h * 3.1)) + .010 * np.sin(u * 21 + h * 5)
    cloth = new_mesh('curtain', np.stack([x, y, z], -1).reshape(-1, 3), grid_faces(rows, cols), m['linen'], smooth=True)
    a = np.linspace(0, 2 * np.pi, 40, endpoint=False)
    band = sweep(np.c_[(x0 + x1) / 2 - .02 + .092 * np.cos(a), 1.135 + .042 * np.sin(a), tie + .016 * np.cos(a)], .0095, 6, closed=True)
    rod = tube('rod', [(-1.36, 1.135, 2.075), (-.6, 1.135, 2.075), (.24, 1.135, 2.075)], .0105, m['brass'], 12, 12)
    ends = lathe('finial', [(.001, -.03), (.02, -.016), (.022, .004), (.012, .022), (.012, .04)], m['brass'], (.26, 1.135, 2.075), 20, (0, -math.pi / 2, 0))
    return cloth, [gathered('band', [band], m['rope']), rod, ends]


def outside(m):
    """Palm leaves beyond the side windows. Nobody sees them, only what they do to the light.

    Placed as the sun sees them, across and up from ChangChang's face, so none ever crosses it.
    """
    way = np.array(sun_direction())
    right = np.array([way[1], -way[0], 0]) / math.hypot(way[0], way[1])
    up = np.cross(right, way)
    middle, rng, parts = np.array([*STAND, .62]) - way * 3.3, np.random.default_rng(21), []
    along = math.atan2(right[1], right[0])
    for across, high, side, long in ((-1.42, .98, 1, 1.30), (-1.40, .30, 1, 1.0), (1.85, -.20, -1, 1.10), (1.75, .80, -1, .95), (-1.05, -.72, 1, 1.10)):
        ribs, blades = frond(rng, middle + right * across + up * high, 1.12, along + (0 if side > 0 else math.pi), long, 22)
        parts += blades + ribs
    return [gathered('outside', parts, m['leaf'])]


def furniture(m):
    """What goes in each picture: with the walls, by the walls, and in front of those."""
    leaves, pot = palm(m)
    cloth, fittings = curtain(m)
    return dict(shell=[rug()], cushion=cushion(m), near=[cloth, *fittings], front=[leaves, *pot, mobile(m), *lamp(m)])
