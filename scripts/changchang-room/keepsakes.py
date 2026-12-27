"""The eight things a trip can leave on the shelf, each standing on the ground at the origin and facing the door (-y)."""
import math

import bpy
import numpy as np

from furniture import blade
from kit import box, gathered, grid_faces, joined, lathe, new_mesh, smooth_line, sweep, turned

KINDS = ('postcard', 'stamp', 'shoes', 'plant', 'palace', 'plate', 'ticket', 'bottle')


def card(name, wide, high, art, back, lean, crop=(0, 0, 1, 1), border=.0, curl=.006, base=.0, y=.0):
    """A stiff card, very slightly bent, with a picture on its face."""
    cols, rows = 14, 10
    u, t = np.meshgrid(np.linspace(0, 1, cols), np.linspace(0, 1, rows))

    def sheet(w, h, forward):
        v = np.stack([(u - .5) * w, curl * (2 * u - 1) ** 2 - forward, (t - .5) * h + high / 2], -1).reshape(-1, 3)
        return turned(v, (-lean, 0, 0), (0, y, base))
    uv = np.stack([crop[0] + u * (crop[2] - crop[0]), crop[1] + t * (crop[3] - crop[1])], -1).reshape(-1, 2)
    paper = new_mesh(f'{name}-paper', np.vstack([sheet(wide, high, .0), sheet(wide, high, -.0022)]),
                     np.vstack([grid_faces(rows, cols), grid_faces(rows, cols)[:, ::-1] + rows * cols]), back, True)
    face = new_mesh(f'{name}-face', sheet(wide - border, high - border, .0011), grid_faces(rows, cols), art, True, uv)
    return [paper, face]


def postcard(m):
    foot = [box('foot', (.15, .046, .020), (0, .004, .010), m['teak_x'], .003), box('lip', (.15, .008, .032), (0, -.017, .016), m['teak_x'], .002)]
    return foot + card('postcard', .212, .156, m['postcard'], m['paper'], .20, (.24, .28, .98, .86), .016, base=.018, y=.0)


def stamp(m):
    """A turned handle on a block, with its ink tin."""
    handle = lathe('handle', [(.001, .1995), (.020, .197), (.031, .184), (.034, .168), (.029, .150), (.017, .134), (.0135, .118), (.0165, .102), (.026, .086), (.033, .072), (.034, .063)], m['turned'], (-.022, 0, 0), 40)
    ring = lathe('ring', [(.0345, .060), (.0362, .064), (.0362, .072), (.0345, .076)], m['brass'], (-.022, 0, 0), 40)
    block = box('block', (.108, .076, .044), (-.022, 0, .040), m['teak_x'], .005, 3)
    rubber = box('rubber', (.098, .066, .018), (-.022, 0, .009), m['rubber'], .002)
    tin = lathe('tin', [(.001, .020), (.034, .020), (.038, .018), (.039, .001), (.001, .001)], m['enamel'], (.070, -.020, 0), 40)
    pad = lathe('pad', [(.001, .0222), (.029, .0222), (.030, .019)], m['ink'], (.070, -.020, 0), 40)
    return [handle, ring, block, rubber, tin, pad]


def shoe(m, at, turn, long=.172):
    """A canvas walking shoe: sole, upper, toe cap, tongue and laces."""
    n, k = 40, 28
    t = np.linspace(0, 1, n)
    half = .0335 * np.interp(t, (0, .04, .16, .42, .70, .88, .97, 1), (.30, .62, .84, .80, 1.0, .90, .52, .12))
    tall = np.interp(t, (0, .03, .10, .36, .48, .66, .84, .96, 1), (.030, .066, .078, .070, .064, .044, .033, .022, .010))
    shift = .006 * np.sin(np.pi * t)
    a = np.linspace(0, np.pi, k)
    x = np.sign(np.cos(a)) * np.abs(np.cos(a)) ** .72
    z = np.sin(a) ** .78
    body = np.stack([shift[:, None] + half[:, None] * x * (1 - .20 * z), np.repeat(((t - .5) * long)[:, None], k, 1), .015 + tall[:, None] * z], -1)
    put = lambda v: turned(np.asarray(v).reshape(-1, 3) * (1, -1, 1), (0, 0, turn), at)
    faces = grid_faces(n, k)
    row = np.repeat(np.arange(n - 1), k - 1)
    top = np.tile(np.arange(k - 1), n - 1)
    opening = (row > 2) & (row < 16) & (top > 7) & (top < k - 9)
    cap = row > 32
    upper = new_mesh('upper', put(body), faces[~opening & ~cap], m['canvas'], True)
    toe = new_mesh('toe', put(body * (1.012, 1, 1.006)), faces[row > 31], m['rubber_white'], True)
    inside = new_mesh('inside', put(body * (.86, .97, .84)), faces, m['shade'], True)
    grow = np.interp(t, (0, .5, 1), (1.05, 1.07, 1.16))
    ring = np.vstack([np.c_[shift + half * grow, (t - .5) * long * 1.03], np.c_[shift - half * grow, (t - .5) * long * 1.03][::-1]])
    sole = np.concatenate([np.c_[ring * q, np.full(len(ring), h)] for q, h in ((.97, 0), (1, .003), (1, .017), (.96, .020))])
    count = len(ring)
    sides = grid_faces(4, count, wrap_cols=True)
    under = new_mesh('sole', put(sole), [*map(tuple, sides), tuple(range(count)), tuple(range(3 * count, 4 * count))], m['rubber_white'], True)
    stripe = np.c_[ring * 1.004, np.full(count, .0115)]
    line = new_mesh('stripe', *sweep(put(stripe), .0011, 5, closed=True), m['enamel'], True)
    collar = np.vstack([body[2:17, 7], body[17, 7:k - 8], body[2:17, k - 9][::-1], body[2, 7:k - 8][::-1]])
    rim = new_mesh('collar', *sweep(put(collar + (0, 0, .001)), .0026, 6, closed=True), m['rubber_white'], True)
    laces = []
    for q in range(4):
        i = 18 + q * 3
        over = [(shift[i] + s * half[i] * .52, (t[i] - .5) * long + s * .004 * (-1) ** q, .0175 + tall[i] * (1.0 - .16 * s * s)) for s in (-1, -.4, .4, 1)]
        laces.append(sweep(smooth_line(put(over), 14), .0021, 6))
    i = 18
    for s in (-1, 1):
        loop = [(0, 0, 0), (s * .016, -.004, .009), (s * .030, .002, .004), (s * .020, .008, .001), (0, 0, 0)]
        laces.append(sweep(smooth_line(put(np.array(loop) + (shift[i], (t[i] - .5) * long - .004, .019 + tall[i])), 26), .0017, 6))
    return [upper, toe, inside, under, line, rim, gathered('laces', laces, m['rubber_white'])]


def shoes(m):
    return shoe(m, (-.044, .012, 0), -.24) + shoe(m, (.048, -.016, 0), .34)


def plant(m):
    pot = lathe('pot', [(.001, .002), (.040, .002), (.044, .006), (.058, .078), (.0605, .080), (.066, .082), (.067, .100), (.063, .103), (.055, .100), (.052, .088), (.001, .086)], m['clay'], (0, 0, 0), 48)
    soil = lathe('soil', [(.001, .092), (.054, .089)], m['soil'], (0, 0, 0), 32)
    rng, blades = np.random.default_rng(4), []
    for k in range(15):
        turn, lean = k * 2.4, .16 + .075 * k ** .72 * 1.15
        go = np.array([math.cos(turn) * math.sin(lean), math.sin(turn) * math.sin(lean), math.cos(lean)])
        way = np.array([-math.sin(turn), math.cos(turn), 0])
        v, f = blade(np.array([go[0] * .02, go[1] * .02, .088]), go, way, rng.uniform(.125, .165), 1, 10)
        middle = v.reshape(-1, 3, 3)[:, 1:2]
        blades.append((((v.reshape(-1, 3, 3) - middle) * 2.1 + middle).reshape(-1, 3), f))
    return [pot, soil, gathered('leaves', blades, m['leaf_potted'])]


def roof(m, wide, deep, z, tall, name):
    """A hipped roof laid in ridges, its eaves lifted at the corners as the island's old pavilions have them."""
    n, rows, out = 17, 9, []
    s = np.linspace(-1, 1, n)
    t = np.linspace(0, 1, rows)
    for side in range(4):
        w, d = (wide, deep) if side % 2 == 0 else (deep, wide)
        q = 1 - t[:, None] * .90
        sag = tall * (t ** 1.28)[:, None]
        lift = .010 * np.abs(s) ** 4 * (1 - t[:, None]) ** 3
        v = np.stack([s * w / 2 * q, np.repeat(-d / 2 * q, n, 1), sag + lift + z], -1)
        spin = lambda a: turned(a.reshape(-1, 3), (0, 0, side * math.pi / 2))
        out.append((spin(v), grid_faces(rows, n)))
        for k in range(n):
            out.append(sweep(spin(v[:, k] + (0, -.0004, .0008)), .0021, 5))
        out.append(sweep(spin(v[0] + (0, 0, .001)), .0030, 6))
    return gathered(name, out, m['tiles'])


def palace(m):
    out = [box('step', (.196, .176, .012), (0, 0, .006), m['stone'], .002), box('floor', (.172, .152, .012), (0, 0, .018), m['stone'], .002)]
    for x in (-.066, -.022, .022, .066):
        for y in (-.056, .056):
            out.append(box('post', (.0095, .0095, .092), (x, y, .070), m['white_wood'], .0014))
            out.append(box('cap', (.0150, .0150, .006), (x, y, .113), m['white_wood'], .0012))
    for y in (-.056, .056):
        out.append(box('beam', (.150, .010, .012), (0, y, .121), m['white_wood'], .0014))
    for x in (-.044, .044):
        out.append(box('rail', (.036, .005, .005), (x, -.056, .050), m['white_wood'], .0008))
        out += [box('bar', (.0035, .0035, .024), (x + d, -.056, .036), m['white_wood'], 0) for d in (-.012, -.004, .004, .012)]
    out.append(box('back', (.140, .004, .088), (0, .054, .070), m['white_wood'], .001))
    out += [roof(m, .206, .184, .125, .052, 'lower'), box('neck', (.082, .072, .026), (0, 0, .176), m['white_wood'], .0014), roof(m, .124, .110, .186, .046, 'upper')]
    out.append(lathe('finial', [(.001, .258), (.0028, .247), (.0062, .238), (.0036, .232), (.0078, .227), (.0050, .220), (.001, .218)], m['gold'], (0, 0, 0), 20))
    return out


def plate(m):
    """Glazed, and leaning on its stand."""
    dish = [(.001, .004), (.060, .004), (.066, .006), (.086, .017), (.098, .0195), (.0995, .0178), (.088, .0125), (.066, .000), (.001, -.002)]
    tilt, at = math.pi / 2 - .24, (0, .012, .108)
    out = [lathe('plate', dish, m['plate'], at, 72, (tilt, 0, 0), uv=True)]
    for x in (-.034, .034):
        out.append(new_mesh('leg', *sweep(smooth_line([(x, -.044, .020), (x, -.030, .006), (x, .010, .006), (x, .058, .008), (x, .040, .070), (x, .034, .100)], 40), .0036, 8), m['turned'], True))
    out.append(new_mesh('bar', *sweep(smooth_line([(-.044, .056, .009), (0, .056, .009), (.044, .056, .009)], 8), .0034, 8), m['turned'], True))
    return out


def ticket(m):
    foot = [box('block', (.120, .044, .026), (0, 0, .013), m['teak_x'], .004, 3)]
    return foot + [turn_about(o, (0, .085, 0)) for o in card('ticket', .210, .118, m['ticket'], m['paper_warm'], .13, border=.002, curl=.004, base=.020, y=-.004)]


def turn_about(o, rot):
    v = np.zeros(len(o.data.vertices) * 3)
    o.data.vertices.foreach_get('co', v)
    v = v.reshape(-1, 3)
    middle = v.mean(0)
    o.data.vertices.foreach_set('co', (turned(v - middle, rot) + middle).ravel())
    return o


def bottle(m):
    """What the sea brought in and somebody carried off the beach: green glass, a cork, sand and a rolled note."""
    out = [(.001, .0), (.034, .0), (.040, .004), (.0415, .012), (.0415, .128), (.038, .146), (.024, .168), (.0165, .180), (.0155, .204), (.0185, .206), (.0185, .216), (.0150, .217)]
    inside = [(.0125, .216), (.0125, .182), (.021, .165), (.035, .143), (.0385, .126), (.0385, .014), (.034, .007), (.001, .006)]
    glass = lathe('glass', out + inside, m['sea_glass'], (0, 0, 0), 56)
    cork = lathe('cork', [(.001, .232), (.0125, .232), (.0140, .230), (.0128, .216), (.0118, .196), (.001, .196)], m['cork'], (0, 0, 0), 28)
    sand = lathe('sand', [(.001, .030), (.018, .029), (.0375, .022), (.0378, .014), (.033, .0075), (.001, .0068)], m['sand'], (0, 0, 0), 36)
    u = np.linspace(0, 2 * np.pi * 2.3, 60)
    r = .0085 + .0016 * u / (2 * np.pi)
    roll = np.concatenate([np.c_[r * np.cos(u), r * np.sin(u), np.full(60, z)] for z in (0, .092)])
    note = new_mesh('note', turned(roll, (.20, .24, 0), (-.006, 0, .030)), grid_faces(2, 60), m['paper_warm'], True)
    tie = new_mesh('tie', *sweep(turned(np.c_[.0136 * np.cos(np.linspace(0, 2 * np.pi, 24, endpoint=False)), .0136 * np.sin(np.linspace(0, 2 * np.pi, 24, endpoint=False)), np.full(24, .046)], (.20, .24, 0), (-.006, 0, .030)), .0016, 5, closed=True), m['coral'], True)
    return [turn_about(o, (0, 0, .4)) for o in (glass, cork, sand, note, tie)]


def materials(build, m):
    from materials import fibre, glass, linear, plain, printed, printed_plain, wood
    return {
        **m,
        'postcard': printed('postcard', build / 'sea.png', None, .38, 0, 0, .25),
        'ticket': printed('ticket', build / 'ticket.png', None, .7, 900, 0),
        'plate': printed('plate', build / 'plate.png', None, .12, 0, 0, 1.0),
        'paper': plain('paper', '#fbf8ef', .7), 'paper_warm': plain('paper_warm', '#f4dfae', .8, spots=.3),
        'turned': wood('turned', 'z', '#6d3b18', '#a96632', '#d79a5c', .3, .7),
        'rubber': plain('rubber', '#b5452d', .7), 'rubber_white': plain('rubber_white', '#f6f2e6', .55, spots=.12),
        'canvas': printed_plain('canvas', '#2f7fb0'), 'shade': plain('shade', '#243540', .95),
        'enamel': plain('enamel', '#1f5f9f', .22, coat=.8), 'ink': plain('ink', '#16305c', .45),
        'clay': plain('clay', '#c96f45', .8, spots=.65), 'leaf_potted': __import__('materials').leaf('leaf_potted', '#2c7a3d', '#8cc45a'),
        'stone': plain('stone', '#d9cdb8', .8, spots=.4), 'white_wood': plain('white_wood', '#fbf7ec', .5, spots=.15),
        'tiles': plain('tiles', '#2f8a5b', .35, coat=.5, spots=.35), 'gold': plain('gold', '#e3b04b', .22, 1.0),
        'sea_glass': glass('sea_glass', '#b9ecdc'), 'cork': plain('cork', '#c89a63', .9, spots=.8), 'sand': plain('sand', '#ead2a0', .95, spots=.5),
    }


def stand(kind, m, at):
    """One keepsake, made and set down."""
    parts = globals()[kind](m)
    for o in parts:
        o.data.transform(__import__('mathutils').Matrix.Translation(at))
    return parts
