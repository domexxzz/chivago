"""The room itself: a teak house by the sea on Ko Sichang. Floor, two walls, the window, the shelf that holds the record."""
import json
import math

import bpy
import numpy as np

from kit import apply, box, joined, new_mesh, rope, turned

BACK = 1.25                 # the wall behind ChangChang
LEFT, RIGHT = -1.36, 2.1
WINDOW = dict(x=(-1.0, .04), z=(.93, 1.80))
SHELF = dict(x=(.38, 1.19), tops=(.70, 1.12, 1.54), deep=.27, thick=.034, slots=3)


def floor(m):
    """Boards running away from the door, none the same length as the next."""
    rng, out, wide = np.random.default_rng(3), [], .148
    for k in range(math.ceil((RIGHT - LEFT) / wide)):
        x, y = LEFT + (k + .5) * wide, -3.4 - rng.uniform(0, 1.4)
        while y < BACK:
            long = rng.uniform(1.3, 2.3)
            out.append(box('board', (wide - .005, long - .004, .03), (x, y + long / 2, -.015 + rng.uniform(-.0012, .0012)), m['floor'], .0032))
            y += long
    out.append(new_mesh('under', [(LEFT, -3.4, -.03), (RIGHT, -3.4, -.03), (RIGHT, BACK, -.03), (LEFT, BACK, -.03)], [(0, 1, 2, 3)], m['soil']))
    return joined('floor', out)


def wall_with_hole(name, material):
    """Plaster round the window, subdivided so the trowel marks can lean."""
    (x0, x1), (z0, z1) = WINDOW['x'], WINDOW['z']
    xs, zs = (LEFT, x0, x1, RIGHT), (0, z0, z1, 2.7)
    v = [(x, BACK, z) for z in zs for x in xs]
    f = [(j * 4 + i, j * 4 + i + 1, j * 4 + i + 5, j * 4 + i + 4) for j in range(3) for i in range(3) if (i, j) != (1, 1)]
    hole = [(x0, BACK, z0), (x1, BACK, z0), (x1, BACK, z1), (x0, BACK, z1), (x0, BACK + .16, z0), (x1, BACK + .16, z0), (x1, BACK + .16, z1), (x0, BACK + .16, z1)]
    v += hole
    f += [tuple(16 + q for q in face) for face in ((0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7))]
    return new_mesh(name, v, f, material)


def panelling(m):
    """Upright painted boards to the height of a sill, with a rail to finish them."""
    out, wide, rng = [], .118, np.random.default_rng(5)
    for k in range(math.ceil((RIGHT - LEFT) / wide)):
        x = LEFT + (k + .5) * wide
        out.append(box('panel', (wide - .006, .022, .74), (x, BACK - .011 + rng.uniform(-.0015, .0015), .43), m['boards'], .005))
    out.append(box('rail', (RIGHT - LEFT, .046, .05), ((LEFT + RIGHT) / 2, BACK - .023, .815), m['frame_x'], .007))
    out.append(box('skirting', (RIGHT - LEFT, .036, .10), ((LEFT + RIGHT) / 2, BACK - .018, .05), m['frame_x'], .008))
    return out


def window(m, build):
    (x0, x1), (z0, z1) = WINDOW['x'], WINDOW['z']
    cx, cz, w, h, y = (x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, BACK - .012
    out = [
        box('sill', (w + .22, .15, .036), (cx, BACK - .06, z0 - .018), m['frame_x'], .008),
        box('apron', (w + .12, .03, .07), (cx, y, z0 - .07), m['frame_x'], .006),
        box('head', (w + .20, .05, .07), (cx, y - .01, z1 + .035), m['frame_x'], .008),
    ]
    for x in (x0 - .035, x1 + .035):
        out.append(box('jamb', (.07, .04, h + .02), (x, y, cz), m['frame_z'], .007))
    back = BACK + .07
    for x in (x0 + .02, cx, x1 - .02):
        out.append(box('stile', (.036, .034, h), (x, back, cz), m['frame_z'], .006))
    for z in (z0 + .02, z0 + h * .55, z1 - .02):
        out.append(box('bar', (w, .030, .034), (cx, back, z), m['frame_x'], .006))
    out.append(lace(m, build, x0 - .07, x1 + .07, z1 + .07))
    return out


def lace(m, build, x0, x1, z):
    """The carved panel over the window."""
    d = json.loads((build / 'carved.json').read_text())
    s = (x1 - x0) / d['width']
    c = bpy.data.curves.new('lace', 'CURVE')
    c.dimensions, c.fill_mode, c.extrude, c.bevel_depth, c.bevel_resolution = '2D', 'BOTH', .009, .0035, 1
    for line in d['outlines']:
        p = c.splines.new('POLY')
        p.points.add(len(line) - 1)
        p.points.foreach_set('co', [q for x, y in line for q in (x * s, (d['height'] - y) * s, 0, 1)])
        p.use_cyclic_u = True
    o = bpy.data.objects.new('lace', c)
    bpy.context.scene.collection.objects.link(o)
    o.rotation_euler, o.location = (math.pi / 2, 0, 0), (x0, BACK - .022, z)
    c.materials.append(m['frame_x'])
    return apply(o)


def shutter(m, hinge, z0, z1, wide, swing):
    """A louvred shutter folded back against the wall, its slats tipped to let the air through."""
    out, h, t = [], z1 - z0, .024
    put = lambda size, at, rot=(0, 0, 0): out.append(box('shutter', size, at, m['shutter'], .004, rot=rot))
    for x in (.02, wide - .02):
        put((.04, t, h), (x, 0, h / 2))
    for z in (.03, h * .5, h - .03):
        put((wide - .08, t, .06), (wide / 2, 0, z))
    slats = 9
    for a, b in ((.06, h * .5 - .03), (h * .5 + .03, h - .06)):
        for k in range(slats):
            put((wide - .08, .007, (b - a) / slats * 1.2), (wide / 2, 0, a + (k + .5) * (b - a) / slats), (.62, 0, 0))
    o = joined('shutter', out)
    v = np.zeros(len(o.data.vertices) * 3)
    o.data.vertices.foreach_get('co', v)
    o.data.vertices.foreach_set('co', turned(v.reshape(-1, 3), (0, 0, swing), (hinge, BACK - .04, z0)).ravel())
    return o


def shelf(m):
    """Three boards on two ropes. What stands on them is only ever what the traveller earned."""
    (x0, x1), deep, thick = SHELF['x'], SHELF['deep'], SHELF['thick']
    cx, y, out = (x0 + x1) / 2, BACK - .03 - deep / 2, []
    for z in SHELF['tops']:
        out.append(box('shelf', (x1 - x0 + .10, deep, thick), (cx, y, z - thick / 2), m['teak_x'], .006, 3))
    for x in (x0 - .025, x1 + .025):
        for d in (-deep / 2 + .035, deep / 2 - .035):
            line = [(x, y + d, SHELF['tops'][0] - .06), (x, y + d, 1.1), (x, y + d, 1.7), (x + (cx - x) * .12, y + d * .5, 2.6)]
            out.append(rope('rope', line, .0085, m['rope'], 75))
            for z in SHELF['tops']:
                out.append(knot(m, x, y + d, z - thick - .012))
    return out


def knot(m, x, y, z):
    from mathutils import noise
    bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=10, radius=.019, location=(0, 0, 0))
    o = bpy.context.object
    for v in o.data.vertices:
        v.co *= 1 + .22 * noise.noise(v.co * 90)
        v.co.z *= .8
    o.location = (x, y, z)
    o.data.materials.append(m['rope'])
    o.data.polygons.foreach_set('use_smooth', [True] * len(o.data.polygons))
    return apply(o)


def beams(m):
    return [box('beam', (.10, 4.4, .13), (x, -.9, 2.42), m['teak_y'], .012) for x in (-.9, 0, .9, 1.8)]


def side_wall(m):
    """The wall the sun comes through. Its two windows are out of the picture; their light is not."""
    out, y0 = [], -3.4
    holes = [(-3.0, -1.72), (-1.42, -.22), (.02, 1.0)]
    z0, z1, t = .42, 2.36, .12
    edges = [y0, *[q for h in holes for q in h], BACK]
    slab = lambda y, w, z, h, mat: out.append(box('side', (t, w, h), (LEFT - t / 2, y, z), mat, 0))
    slab((y0 + BACK) / 2, BACK - y0, z0 / 2, z0, m['wall'])
    slab((y0 + BACK) / 2, BACK - y0, (z1 + 2.7) / 2, 2.7 - z1, m['wall'])
    for a, b in zip(edges[::2], edges[1::2]):
        slab((a + b) / 2, b - a, (z0 + z1) / 2, z1 - z0, m['wall'])
    for a, b in holes:
        for y in np.linspace(a, b, 4)[1:-1]:
            out.append(box('bar', (.03, .034, z1 - z0), (LEFT - .06, y, (z0 + z1) / 2), m['frame_z'], .004))
        for z in np.linspace(z0, z1, 5)[1:-1]:
            out.append(box('bar', (.03, b - a, .030), (LEFT - .06, (a + b) / 2, z), m['frame_x'], .004))
    return out


def shell(m, build):
    """Everything that does not move, as one object."""
    z0, z1 = WINDOW['z']
    parts = [floor(m), wall_with_hole('plaster', m['wall']), *panelling(m), *window(m, build), *beams(m)]
    parts.append(shutter(m, WINDOW['x'][1] + .075, z0 - .03, z1 + .03, .215, -.10))
    return parts


def ceiling(m):
    """Never seen, but the light in a room is half what its ceiling gives back."""
    return new_mesh('ceiling', [(LEFT, -3.4, 2.5), (RIGHT, -3.4, 2.5), (RIGHT, BACK, 2.5), (LEFT, BACK, 2.5)], [(0, 3, 2, 1)], m['wall'])
