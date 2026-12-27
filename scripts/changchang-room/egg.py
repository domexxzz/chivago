"""Before there is a ChangChang there is an egg: in a wicker nest, already wearing the hat."""
import math

import numpy as np

from furniture import STAND, basket
from kit import gathered, grid_faces, lathe, new_mesh, sweep, turned
from materials import Graph, linear

TALL, WIDE = .60, .235      # the egg, without its hat
SEAT = .045                 # how high it sits in the nest
NEST = dict(r=.262, tall=.135)


def shell():
    """A warm white shell, lightly speckled, with the island's wave painted round it."""
    g = Graph('eggshell')
    at = g.where((1, 1, 1), (-STAND[0], -STAND[1], -SEAT - .017))
    x, y, z = g.add('SeparateXYZ', {0: at}).outputs
    turn = g.math('ARCTAN2', x, g.math('MULTIPLY', y, -1.0))
    wave = g.math('SUBTRACT', z, g.math('ADD', .262, g.math('MULTIPLY', .020, g.math('SINE', g.math('MULTIPLY', turn, 7.0)))))
    brush = g.math('MULTIPLY', g.math('SUBTRACT', g.noise(g.where((38, 38, 38)), 1.0, 4), .5), .012)
    near = lambda off, half: g.math('LESS_THAN', g.math('ABSOLUTE', g.math('ADD', g.math('SUBTRACT', wave, off), brush)), half)
    speck = g.math('GREATER_THAN', g.noise(g.where((44, 44, 44)), 1.0, 3, .6), .672)
    tone = g.mix(g.noise(g.where((4, 4, 4)), 1.0, 3), linear('#fff8ea'), linear('#f6e6cb'))
    tone = g.mix(g.math('MULTIPLY', speck, .55), tone, linear('#c79a6b'))
    for off, half, ink in ((.0, .025, '#2f86c4'), (.043, .0065, '#7fc4e2'), (-.044, .0065, '#f27a45')):
        tone = g.mix(near(off, half), tone, linear(ink))
    lane = g.math('SUBTRACT', g.math('MULTIPLY', g.math('FRACT', g.math('DIVIDE', g.math('MULTIPLY', turn, 12.0), 2 * math.pi)), 2.0), 1.0)
    dot = g.math('LESS_THAN', g.math('SQRT', g.math('ADD', g.math('POWER', g.math('MULTIPLY', lane, .058), 2.0), g.math('POWER', g.math('SUBTRACT', z, .155), 2.0))), .0155)
    tone = g.mix(dot, tone, linear('#f7b24a'))
    grain = g.noise(g.where((210, 210, 210)), 1.0, 2)
    return g.finish(tone, .42, g.bump(grain, .12, .0015), Subsurface_Weight=.08, Coat_Weight=.15, Coat_Roughness=.35)


def egg():
    a = np.linspace(-math.pi / 2, math.pi / 2, 60)
    z = TALL * (.5 + .5 * np.sin(a))
    r = WIDE * np.cos(a) * (1 - .20 * np.sin(a) - .05 * np.sin(a) ** 2)
    return lathe('egg', np.c_[np.maximum(r, .0008), z], shell(), (*STAND, .017 + SEAT), 96)


def hat(m):
    """The same bucket hat: a crown, a brim that turns down, stitching, and ChangChang's print."""
    around, sag = 96, lambda a: 1 + .010 * np.sin(a * 3 + .6) + .007 * np.sin(a * 5)
    a = np.linspace(0, 2 * np.pi, around, endpoint=False)
    crown = [(.001, .232), (.070, .231), (.112, .224), (.130, .208), (.138, .176), (.150, .104), (.160, .052), (.163, .040)]
    brim = [(.170, .034), (.200, .012), (.234, -.018), (.254, -.040), (.257, -.044), (.252, -.045), (.228, -.024), (.196, .003), (.160, .024)]
    p = np.array(crown + brim)
    drop = np.where(p[:, 0] > .165, (p[:, 0] - .165) * .16, 0)
    v = np.stack([p[:, None, 0] * np.cos(a) * sag(a), p[:, None, 0] * np.sin(a) * sag(a), p[:, None, 1] + drop[:, None] * np.sin(a * 3 + 1.1)], -1)
    put = dict(rot=(-.07, .10, 0), at=(STAND[0] + .012, STAND[1], .017 + SEAT + .415))
    out = [new_mesh('hat', turned(v.reshape(-1, 3), **put), grid_faces(len(p), around, wrap_cols=True), m['cloth'], True)]
    rings = []
    for r, h, thick in ((.1655, .040, .0050), (.1405, .172, .0016), (.128, .213, .0022), (.2355, -.0155, .0014), (.2555, -.0425, .0030)):
        q = sag(a)
        z = h + (max(r - .165, 0) * .16) * np.sin(a * 3 + 1.1) + .0012
        rings.append(sweep(turned(np.c_[r * 1.004 * np.cos(a) * q, r * 1.004 * np.sin(a) * q, z], **put), thick, 6, closed=True))
    return out + [gathered('stitch', rings, m['frame_x'])]


def nest(m):
    """Wicker, lined with a folded cloth. Returned whole, and again as only the half in front of the egg."""
    at = np.array([*STAND, .017])
    woven, soil = basket(m, at, **NEST)
    __import__('bpy').data.objects.remove(soil)
    rows, cols = 26, 160
    a = np.linspace(0, 2 * np.pi, cols, endpoint=False)
    s = np.linspace(0, 1, rows)[:, None]
    fold = .012 * np.sin(a * 13 + 3 * np.sin(a * 2)) + .007 * np.sin(a * 29 + 1)
    edge = NEST['r'] * .985
    r = edge * (.18 + .82 * np.minimum(s * 1.5, 1)) + np.maximum(s - .70, 0) * .115 + fold * np.clip(s * 1.3 - .3, 0, 1)
    z = np.interp(s, (0, .32, .66, .78, .88, 1), (.030, .034, .128, .152, .147, .100)) + fold * .55 * np.clip(s * 2 - 1, 0, 1)
    lining = new_mesh('lining', np.stack([r * np.cos(a), r * np.sin(a), np.broadcast_to(z, r.shape)], -1).reshape(-1, 3) + at, grid_faces(rows, cols, wrap_cols=True), m['linen_thick'], True)
    return [woven, lining]


def front_half(objects):
    """Copies of the parts nearer the door than the middle of the egg."""
    import bpy
    out = []
    for o in objects:
        d = o.data
        v = np.zeros(len(d.vertices) * 3)
        d.vertices.foreach_get('co', v)
        v = v.reshape(-1, 3)
        faces = [tuple(p.vertices) for p in d.polygons if np.mean([v[i][1] for i in p.vertices]) < STAND[1] - .05]
        c = new_mesh(f'{o.name}-front', v, faces, d.materials[0], True)
        out.append(c)
    return out
