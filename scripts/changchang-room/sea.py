"""The view from the window: a made-up headland with a lighthouse, photographed once and hung outside.

    blender -b -P scripts/changchang-room/sea.py -- <build dir> [--fast]
"""
import math
import sys
from pathlib import Path

import bpy
import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from kit import box, gathered, lathe, new_mesh  # noqa: E402
from light import gpu, look  # noqa: E402
from materials import Graph, linear, plain  # noqa: E402

WIDE, HIGH = 1152, 936
FIELD = math.radians(27)
HORIZON = .40               # how far up the picture the sea ends


def water():
    g = Graph('water')
    away = g.add('VectorMath', {0: g.where((1, 1, 0))}, operation='LENGTH').outputs[1]
    tone = g.ramp(g.math('DIVIDE', away, 900.0), (.03, '#4fc9c4'), (.10, '#35aebf'), (.30, '#2a8db5'), (.9, '#3f8fb8'))
    reef = g.noise(g.where((.03, .012, 0)), 1.0, 5, .6, .8)
    tone = g.mix(g.math('MULTIPLY', reef, .5), tone, linear('#0d6f86'), 'MULTIPLY')
    swell = g.noise(g.where((.10, .34, 0)), 1.0, 8, .62, .5)
    chop = g.noise(g.where((.9, 2.6, 0)), 1.0, 4, .6)
    normal = g.bump(chop, .28, .25, g.bump(swell, .55, 1.1))
    crest = g.math('GREATER_THAN', g.math('ADD', g.math('MULTIPLY', swell, .8), g.math('MULTIPLY', chop, .25)), .665)
    return g.finish(g.mix(crest, tone, linear('#e9f6f6')), .16, normal, IOR=1.33)


def hill():
    g = Graph('hill')
    up = g.add('SeparateXYZ', {0: g.add('NewGeometry').outputs['Normal']}).outputs[2]
    rock = g.ramp(g.noise(g.where((.08, .08, .35)), 1.0, 7, .7, .6), (.3, '#6f5a44'), (.55, '#a88d6c'), (.8, '#d6c2a0'))
    height = g.add('SeparateXYZ', {0: g.add('NewGeometry').outputs['Position']}).outputs[2]
    bare = g.math('LESS_THAN', g.math('ADD', height, g.math('MULTIPLY', g.noise(g.where((.06, .06, .06)), 1.0, 4), 8.0)), 9.5)
    green = g.ramp(g.noise(g.where((.05, .05, .05)), 1.0, 6), (.3, '#3c6b34'), (.7, '#7da04c'))
    return g.finish(g.mix(g.math('MAXIMUM', bare, g.math('LESS_THAN', up, .45)), green, rock), .95, g.bump(rock, .5, 1.0))


def height(x, y):
    a = 46 * np.exp(-(((x + 52) / 62) ** 2 + ((y - 520) / 90) ** 2)) + 27 * np.exp(-(((x - 34) / 46) ** 2 + ((y - 545) / 80) ** 2))
    for k, (f, h) in enumerate(((.045, 4.6), (.11, 2.4), (.27, 1.0))):
        a = a + h * np.sin(x * f + 1.7 * k) * np.cos(y * f * .8 + k)
    return a - 8.5


def crown(rng):
    """A tree as a camera sees one half a kilometre off."""
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=1)
    o = bpy.context.object
    v = np.zeros(len(o.data.vertices) * 3)
    o.data.vertices.foreach_get('co', v)
    v = v.reshape(-1, 3) * (1 + rng.uniform(-.2, .24, (len(o.data.vertices), 1)))
    f = [tuple(p.vertices) for p in o.data.polygons]
    bpy.data.objects.remove(o)
    return v, np.array(f)


def headland():
    x, y = np.meshgrid(np.linspace(-190, 150, 170), np.linspace(380, 660, 130))
    n = x.shape[1]
    j, i = np.mgrid[0:x.shape[0] - 1, 0:n - 1]
    f = np.stack([j * n + i, j * n + i + 1, (j + 1) * n + i + 1, (j + 1) * n + i], -1).reshape(-1, 4)
    new_mesh('headland', np.c_[x.ravel(), y.ravel(), height(x, y).ravel()], f, hill(), smooth=True)
    rng = np.random.default_rng(2)
    kinds, parts = [crown(rng) for _ in range(5)], [[], [], []]
    while sum(map(len, parts)) < 7600:
        px, py = rng.uniform(-180, 140), rng.uniform(390, 640)
        z = height(px, py)
        if z < 5 + rng.uniform(0, 4) or math.hypot(px - 30, py - 512) < 11:
            continue
        v, faces = kinds[rng.integers(5)]
        r = rng.uniform(1.2, 2.9)
        parts[rng.integers(3)].append((v * (r, r, r * .8) + (px, py, z + r * .45), faces))
    for k, (dark, tone) in enumerate((('a', '#3f7038'), ('b', '#588a3f'), ('c', '#2f5d34'))):
        gathered(f'trees-{dark}', parts[k], plain(f'tree-{dark}', tone, .95, spots=.7))


def lighthouse():
    x, y = 30, 512
    z = height(x, y) - 1
    white, red, dark = plain('white', '#fbfaf5', .5), plain('red', '#e4572b', .45), plain('lamp', '#26343c', .15, .6)
    lathe('tower', [(4.0, 0), (3.7, .6), (3.0, 12), (2.7, 19)], white, (x, y, z))
    lathe('band', [(3.38, 6.6), (3.42, 6.62), (3.20, 10.3), (3.14, 10.32)], red, (x, y, z))
    lathe('deck', [(2.7, 18.8), (4.0, 19), (4.0, 19.7), (2.0, 19.8)], white, (x, y, z))
    lathe('lamp', [(1.9, 19.7), (1.9, 22.6)], dark, (x, y, z))
    lathe('cap', [(2.8, 22.5), (2.7, 22.8), (0.05, 25.6)], red, (x, y, z))


def boat(x, y, long, tone):
    """A wooden fishing boat, high at the bow."""
    t = np.linspace(-1, 1, 25)
    wide = .16 * long * np.sqrt(np.clip(1 - np.abs(t) ** 2.6, 0, 1)) + .01
    top = .10 * long + .16 * long * np.clip(t, 0, 1) ** 2.2 + .05 * long * np.clip(-t, 0, 1) ** 2
    ring = np.array([(-1, 1), (-.82, .25), (-.35, 0), (.35, 0), (.82, .25), (1, 1)])
    v = np.array([(t[k] * long / 2, u * wide[k], h * top[k]) for k in range(25) for u, h in ring]) + (x, y, -.25)
    f = [(k * 6 + i, k * 6 + i + 1, k * 6 + i + 7, k * 6 + i + 6) for k in range(24) for i in range(5)]
    new_mesh('hull', v, f, plain('hull', tone, .5), smooth=True)
    box('cabin', (long * .22, long * .16, long * .15), (x - long * .16, y, long * .17), plain('cabin', '#f8f5ea', .5), .05)
    box('roof', (long * .28, long * .2, long * .02), (x - long * .16, y, long * .255), plain('roof', '#e4572b', .5), .02)
    lathe('mast', [(.05, 0), (.04, long * .4)], plain('mast', '#80603a', .7), (x + long * .06, y, long * .08))


def haze(eye):
    """Half a kilometre of warm sea air."""
    v = [(-900, 330, -5), (900, 330, -5), (900, 330, 400), (-900, 330, 400)]
    g = Graph('haze')
    clear = g.add('BsdfTransparent')
    air = g.add('Emission', {'Color': linear('#f2e6cf'), 'Strength': .95})
    up = g.add('SeparateXYZ', {0: g.add('NewGeometry').outputs['Position']}).outputs[2]
    thin = g.math('MULTIPLY', .20, g.math('EXPONENT', g.math('DIVIDE', g.math('MAXIMUM', up, 0.0), -42.0)))
    g.put(g.out.inputs[0], g.add('MixShader', {0: thin, 1: clear, 2: air}))
    o = new_mesh('haze', v, [(0, 1, 2, 3)], g.material)
    o.visible_shadow = o.visible_diffuse = o.visible_glossy = False


def sky():
    """Late afternoon with fair-weather cloud. The sun is behind whoever is looking out."""
    w = bpy.data.worlds.new('sky')
    bpy.context.scene.world = w
    w.use_nodes = True
    g = Graph.__new__(Graph)
    g.tree = w.node_tree
    g.tree.nodes.clear()
    ray = g.add('TexCoord').outputs['Generated']
    up = g.add('SeparateXYZ', {0: ray}).outputs[2]
    blue = g.ramp(up, (0.0, '#e4f1f4'), (.05, '#bfe0ee'), (.18, '#7fbfe4'), (.6, '#3f8fcf'))
    flat = g.add('VectorMath', {0: ray, 1: (3.4, 3.4, 15.0)}, operation='MULTIPLY').outputs[0]
    puff = g.ramp(g.noise(flat, 1.25, 8, .56, .35), (.50, (0, 0, 0, 1)), (.68, (1, 1, 1, 1)))
    high = g.ramp(up, (.03, (0, 0, 0, 1)), (.09, (1, 1, 1, 1)))
    shade = g.ramp(g.noise(flat, 2.4, 6, .6), (.3, '#cfdbe4'), (.62, '#fffaf0'))
    colour = g.mix(g.mix(1.0, puff, high, 'MULTIPLY'), blue, shade)
    out = g.tree.nodes.new('ShaderNodeOutputWorld')
    g.put(out.inputs[0], g.add('Background', {'Color': colour, 'Strength': 1.0}))
    s = bpy.data.lights.new('sun', 'SUN')
    s.energy, s.angle, s.color = 4.2, .01, (1, .86, .66)
    o = bpy.data.objects.new('sun', s)
    bpy.context.scene.collection.objects.link(o)
    o.rotation_euler = (math.radians(62), 0, math.radians(-42))


def main():
    args = sys.argv[sys.argv.index('--') + 1:]
    build, fast = Path(args[0]).resolve(), '--fast' in args
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    gpu()
    look(exposure=0)
    s.view_settings.view_transform = 'Standard'
    sky()
    new_mesh('water', [(-3000, 5, 0), (3000, 5, 0), (3000, 9000, 0), (-3000, 9000, 0)], [(0, 1, 2, 3)], water())
    headland()
    lighthouse()
    boat(-26, 190, 9, '#f3f1e6')
    boat(38, 320, 12, '#2f7fb8')
    c = bpy.data.cameras.new('out')
    c.angle, c.clip_end, c.shift_y = FIELD, 12000, (.5 - HORIZON) * HIGH / WIDE
    o = bpy.data.objects.new('out', c)
    s.collection.objects.link(o)
    o.location, o.rotation_euler, s.camera = (0, 0, 7), (math.radians(90), 0, 0), o
    s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = WIDE, HIGH, 50 if fast else 100
    s.cycles.samples, s.cycles.use_denoising = 48 if fast else 256, True
    haze(o)
    s.render.filepath = str(build / 'sea.png')
    bpy.ops.render.render(write_still=True)


main()
