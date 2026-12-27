"""Builds the island in Blender, photographs it from straight above, bakes the light.

    blender -b --python-exit-code 1 -P scripts/island-blender/scene.py -- <build dir> <anchors.json> [--fast]

Writes top.png (the ground picture, light and tree shadow already in it),
objects.npz (every building, lit face by face), ground.npz (the light-weight
land the phone draws) and placed.json (where each landmark ended up).
Then: python scripts/island-blender/pack.py
"""
import json
import math
import sys
from pathlib import Path

import bpy
import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
import landmarks as L                                                      # noqa: E402
from build import Build, linear                                           # noqa: E402
from place import CROWNS, HEROES, LIFT, TURN, deck, facing, generic, long_axis, tank  # noqa: E402

SUN_AZIMUTH, SUN_ELEVATION = 135, 48
GROUND_TRIANGLES = 42_000
TONES = (('#2c451c', '#3c5a24'), ('#3a5a24', '#527430'), ('#4d6f2c', '#6d8a3a'), ('#77853c', '#9a9a4e'))


class Land:
    """Height of the drawn ground, in the picture's own frame."""
    def __init__(self, build):
        self.frame = json.loads((build / 'things.json').read_text(encoding='utf8'))['frame']
        f = np.load(build / 'fields.npz')
        self.shore, self.h = f['shore'], np.maximum(f['height'], 0) * LIFT

    def cell(self, x, z):
        fr = self.frame
        return (np.asarray(x) - fr['x0']) / fr['cell'] - .5, (np.asarray(z) - fr['z0']) / fr['cell'] - .5

    def at(self, x, z, grid=None):
        g = self.h if grid is None else grid
        u, v = self.cell(x, z)
        u, v = np.clip(u, 0, g.shape[1] - 1.001), np.clip(v, 0, g.shape[0] - 1.001)
        i, j = u.astype(int), v.astype(int)
        a, b = u - i, v - j
        return (g[j, i] * (1 - a) + g[j, i + 1] * a) * (1 - b) + (g[j + 1, i] * (1 - a) + g[j + 1, i + 1] * a) * b


# ---- Blender plumbing
def new_mesh(name, verts, faces, material=None):
    m = bpy.data.meshes.new(name)
    if isinstance(faces, np.ndarray):
        k = faces.shape[1]
        m.vertices.add(len(verts))
        m.vertices.foreach_set('co', np.asarray(verts, np.float32).ravel())
        m.loops.add(faces.size)
        m.loops.foreach_set('vertex_index', faces.ravel().astype(np.int32))
        m.polygons.add(len(faces))
        m.polygons.foreach_set('loop_start', np.arange(0, faces.size, k, dtype=np.int32))
        m.update(calc_edges=True)
    else:
        m.from_pydata(np.asarray(verts).tolist(), [], faces)
        m.update()
    if material:
        m.materials.append(material)
    o = bpy.data.objects.new(name, m)
    bpy.context.scene.collection.objects.link(o)
    return o


def material(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    shader = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    shader.inputs['Roughness'].default_value = 1
    shader.inputs['Specular IOR Level'].default_value = 0
    return m, m.node_tree, shader


def painted():
    """Colour straight from the mesh's `base` attribute."""
    m, tree, shader = material('painted')
    a = tree.nodes.new('ShaderNodeVertexColor')
    a.layer_name = 'base'
    tree.links.new(a.outputs['Color'], shader.inputs['Base Color'])
    return m


def ground_material(picture):
    m, tree, shader = material('ground')
    t = tree.nodes.new('ShaderNodeTexImage')
    t.image = bpy.data.images.load(str(picture))
    t.extension = 'EXTEND'
    tree.links.new(t.outputs['Color'], shader.inputs['Base Color'])
    return m


def leaf(dark, light):
    m, tree, shader = material('leaf')
    N, link = tree.nodes.new, tree.links.new
    info, noise, geo = N('ShaderNodeObjectInfo'), N('ShaderNodeTexNoise'), N('ShaderNodeNewGeometry')
    noise.inputs['Scale'].default_value = .55
    noise.inputs['Detail'].default_value = 4
    link(geo.outputs['Position'], noise.inputs['Vector'])
    add = N('ShaderNodeMath')
    add.operation = 'MULTIPLY_ADD'
    link(info.outputs['Random'], add.inputs[0])
    add.inputs[1].default_value = .55
    link(noise.outputs[0], add.inputs[2])
    ramp = N('ShaderNodeValToRGB')
    e = ramp.color_ramp.elements
    e[0].position, e[0].color = .35, (*linear(dark), 1)
    e[1].position, e[1].color = 1.0, (*linear(light), 1)
    link(add.outputs[0], ramp.inputs[0])
    link(ramp.outputs[0], shader.inputs['Base Color'])
    return m


def crown_kit():
    """Twelve lumpy crowns, three for each tone, kept out of the view layer."""
    import bmesh
    kit = bpy.data.collections.new('crowns')
    bpy.context.scene.collection.children.link(kit)
    bpy.context.view_layer.layer_collection.children['crowns'].exclude = True
    for k in range(12):
        rng, bm = np.random.default_rng(90 + k), bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=4, radius=1)
        v = np.array([p.co[:] for p in bm.verts])
        faces = np.array([[q.index for q in p.verts] for p in bm.faces])
        bm.free()
        swell = np.zeros(len(v))
        for f, a in ((2.2, .16), (4.5, .10), (9, .07)):
            for _ in range(5):
                swell += np.sin(v @ (rng.normal(size=3) * f) + rng.uniform(0, 6.3)) * a / 2
        v = v * (1 + swell[:, None]) * (1, 1, .85)
        o = new_mesh(f'c{k:02d}', v, faces, leaf(*TONES[k // 3]))
        o.data.polygons.foreach_set('use_smooth', np.ones(len(faces), bool))
        bpy.context.scene.collection.objects.unlink(o)
        kit.objects.link(o)
    return kit


def scatter(name, kit, points, size, pick, spin):
    m = bpy.data.meshes.new(name)
    m.vertices.add(len(points))
    m.vertices.foreach_set('co', points.astype(np.float32).ravel())
    turn = np.zeros((len(points), 3), np.float32)
    turn[:, 2] = spin
    for key, kind, data, slot in (('turn', 'FLOAT_VECTOR', turn, 'vector'), ('size', 'FLOAT_VECTOR', size.astype(np.float32), 'vector'), ('pick', 'INT', pick.astype(np.int32), 'value')):
        m.attributes.new(key, kind, 'POINT').data.foreach_set(slot, data.ravel())
    o = bpy.data.objects.new(name, m)
    bpy.context.scene.collection.objects.link(o)
    g = bpy.data.node_groups.new(name, 'GeometryNodeTree')
    g.interface.new_socket('Geometry', in_out='INPUT', socket_type='NodeSocketGeometry')
    g.interface.new_socket('Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry')
    N, link = g.nodes.new, g.links.new
    source, sink, to_points, put, info = (N(t) for t in ('NodeGroupInput', 'NodeGroupOutput', 'GeometryNodeMeshToPoints', 'GeometryNodeInstanceOnPoints', 'GeometryNodeCollectionInfo'))
    info.inputs['Collection'].default_value = kit
    info.inputs['Separate Children'].default_value = info.inputs['Reset Children'].default_value = True
    put.inputs['Pick Instance'].default_value = True

    def read(key, kind):
        n = N('GeometryNodeInputNamedAttribute')
        n.data_type = kind
        n.inputs['Name'].default_value = key
        return next(s for s in n.outputs if s.enabled and s.name == 'Attribute')
    euler = N('FunctionNodeEulerToRotation')
    link(read('turn', 'FLOAT_VECTOR'), euler.inputs[0])
    link(source.outputs[0], to_points.inputs['Mesh'])
    link(to_points.outputs[0], put.inputs['Points'])
    link(info.outputs[0], put.inputs['Instance'])
    link(euler.outputs[0], put.inputs['Rotation'])
    link(read('size', 'FLOAT_VECTOR'), put.inputs['Scale'])
    link(read('pick', 'INT'), put.inputs['Instance Index'])
    link(put.outputs[0], sink.inputs[0])
    o.modifiers.new('scatter', 'NODES').node_group = g
    return o


def light():
    """White, flat and in the open comes out as itself: the painted colours survive."""
    w = bpy.data.worlds.new('sky')
    bpy.context.scene.world = w
    w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs[0].default_value = (.27, .33, .42, 1)
    bg.inputs[1].default_value = 1
    d = bpy.data.lights.new('sun', 'SUN')
    d.energy = .80 * math.pi / math.sin(math.radians(SUN_ELEVATION))
    d.color = (1, .92, .78)
    d.angle = math.radians(2.0)
    o = bpy.data.objects.new('sun', d)
    bpy.context.scene.collection.objects.link(o)
    o.rotation_euler = (math.radians(90 - SUN_ELEVATION), 0, math.radians(180 - SUN_AZIMUTH))


# ---- the island
def things_on(land, build, anchors):
    """Every building as one shape, and the circles nothing else may stand in."""
    rng = np.random.default_rng(76)
    things = json.loads((build / 'things.json').read_text(encoding='utf8'))
    houses = json.loads((build / 'houses.json').read_text(encoding='utf8'))
    by_id = {h['id']: h for h in houses}
    where = {a['id']: (a['x'], a['z']) for a in anchors}
    out, taken, placed = Build(), [], {}
    for key, (shape, x, z, scale, foot) in HEROES.items():
        x, z = (x, z) if x is not None else where[key]
        b, turn = shape(), TURN.get(key, 0)
        if foot:
            turn = long_axis(by_id[foot]) if key == 'sc-chao-pho-khao-yai' else facing(by_id[foot])
        v = np.concatenate(b.v)
        reach = np.hypot(v[:, 0], v[:, 1]).max() * scale
        ring = np.linspace(0, 2 * math.pi, 12, endpoint=False)
        around = land.at(x + np.cos(ring) * reach * .5, z + np.sin(ring) * reach * .5)
        floor = max(float(land.at(x, z)), float(np.percentile(around, 75)), 3.0)
        out.place(b, (x, -z, floor), turn, scale)
        taken.append((x, z, reach * .82))
        placed[key] = dict(x=x, z=z, floor=round(floor, 1), top=round(floor + float(v[:, 2].max()) * scale, 1), radius=round(reach, 1))

    pier = next(p for p in things['piers'] if p['id'] == 40420413)
    r = np.array(pier['ring'][:-1])
    centre, axis = r.mean(0), np.linalg.svd(r - r.mean(0))[2][0]
    ends = [centre + axis * 58.5, centre - axis * 58.5]
    ends.sort(key=lambda p: -float(land.at(*p, land.shore)))
    way = ends[1] - ends[0]
    length = float(np.hypot(*way))
    out.place(L.bridge(length), (ends[0][0], -ends[0][1], 3.0), math.degrees(math.atan2(-way[1], way[0])) - 90)
    placed['sc-atsadang-bridge'] = dict(x=float(centre[0]), z=float(centre[1]), floor=5.5, top=26.0, radius=60)

    for p in things['piers']:
        if p['id'] != 40420413:
            out.place(deck(p['ring'], 4.6))
    seen = set()
    for t in things['buildings'] + things['tanks']:
        if t['tags'].get('man_made') == 'storage_tank' and t['id'] not in seen:
            seen.add(t['id'])
            b, c, _ = tank(t['ring'])
            out.place(b, (c[0], -c[1], float(land.at(*c))))
    # The bridge's own pavilions are mapped as buildings too; ours are already on it.
    taken.append((float(centre[0]), float(centre[1]), 66))
    row = shop_row(where, things)
    taken.extend((float(p[0]), float(p[1]), 13) for p, _, _ in row)
    drawn = {True: 0, False: 0}
    for h in houses:
        if any(math.hypot(h['x'] - x, h['z'] - z) < q for x, z, q in taken):
            continue
        out.place(generic(h, rng), (h['x'], -h['z'], max(float(land.at(h['x'], h['z'])), 2.5)), -h['turn'], 1.08 if h['real'] else 1)
        drawn[bool(h['real'])] += 1
    print(drawn[True], 'mapped buildings and', drawn[False], 'filled-in houses drawn', flush=True)

    small_things(out, land, row, things, rng)
    taken.append((*where['sc-shops'], 58))
    return out, taken, placed


def shop_row(where, things):
    """Where the sixteen shops by the pier stand, both sides of their street: point, turn, which shop."""
    x, z = where['sc-shops']
    line = min((np.array(r['line']) for r in things['roads'] if r['kind'] in ('residential', 'unclassified')),
               key=lambda q: np.hypot(q[:, 0] - x, q[:, 1] - z).min())
    k = int(np.clip(np.hypot(line[:, 0] - x, line[:, 1] - z).argmin(), 1, len(line) - 1))
    u = (line[k] - line[k - 1]) / np.hypot(*(line[k] - line[k - 1]))
    n = np.array([-u[1], u[0]])
    along = math.degrees(math.atan2(-u[1], u[0]))
    return [(np.array([x, z]) + u * (i - 3.5) * 11.5 + n * s * 17, along + (0 if s < 0 else 180), i * 2 + (s > 0))
            for i in range(8) for s in (-1, 1)]


def small_things(out, land, row, things, rng):
    """Shops by the pier, umbrellas on the beach, boats on the water."""
    for p, turn, which in row:
        out.place(L.shop(which), (p[0], -p[1], float(land.at(*p))), turn, 1.55)
    ring = np.array(things['beach'])
    c = ring.mean(0)
    axis = np.linalg.svd(ring - c)[2][0]
    out.place(L.beach_set(rng), (c[0], -c[1], float(land.at(*c)) + .3), math.degrees(math.atan2(-axis[1], axis[0])), 1.9)
    for bx, bz, turn, kind in ((120, -1085, 60, 0), (300, -1010, 20, 1), (290, -905, 65, 0), (175, -1240, 40, 1), (-40, -1330, 10, 0), (985, 250, 80, 1),
                               (1130, -1290, 95, 0), (1150, -1500, 85, 1), (430, -760, 120, 0), (-470, 700, 30, 1), (720, 2260, 50, 0)):
        out.place(L.ferry(*(('#b5442c', '#1f6b58') if kind else ('#2c6f8f', '#c98a2c'))), (bx, -bz, .4), turn, 1.9)
    for bx, bz, turn in ((1790, -520, 68), (2030, 420, 82), (1260, 620, 75), (1890, 2480, 60)):
        out.place(L.cargo(), (bx, -bz, .5), turn, 1.25)


def crowns(points):
    """Trees near the landmarks as real, very cheap crowns: fifteen triangles each, open underneath."""
    t = (1 + 5 ** .5) / 2
    v = np.array([(-1, t, 0), (1, t, 0), (-1, -t, 0), (1, -t, 0), (0, -1, t), (0, 1, t), (0, -1, -t), (0, 1, -t), (t, 0, -1), (t, 0, 1), (-t, 0, -1), (-t, 0, 1)]) / math.hypot(1, t)
    f = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)]
    # Turned so one corner points straight down, then that corner's five faces are left out.
    down = v[3] / np.linalg.norm(v[3])
    side = np.cross(down, (0, 0, 1.0))
    side /= np.linalg.norm(side)
    v = np.c_[v @ side, v @ np.cross(side, down), -(v @ down)]
    f = [q for q in f if 3 not in q]
    rng, b = np.random.default_rng(5), Build()
    for x, y, z, r, tone in points:
        a = rng.uniform(0, 6.3)
        w = v * rng.uniform(.86, 1.14, (12, 1))
        w = np.c_[w[:, 0] * math.cos(a) - w[:, 1] * math.sin(a), w[:, 0] * math.sin(a) + w[:, 1] * math.cos(a), w[:, 2] * 1.25] * r + (x, y, z)
        lo, hi = (np.array(linear(c)) for c in TONES[min(3, int(tone * 4))])
        b.add(w, f, tuple(lo + (hi - lo) * rng.uniform(.25, .95)))
    return b


def with_colour(b, name, mat, smooth=False):
    v, f, c = b.arrays()
    o = new_mesh(name, v, f, mat)
    m = o.data
    loops = np.repeat(np.c_[c, np.ones(len(c))], [len(q) for q in f], 0).astype(np.float32)
    m.color_attributes.new('base', 'FLOAT_COLOR', 'CORNER').data.foreach_set('color', loops.ravel())
    if smooth:
        m.polygons.foreach_set('use_smooth', np.ones(len(m.polygons), bool))
    return o


INSETS = (.08, .24, .42, .62)          # how far in from a corner its light is measured, nearest first
BURIED = .03                          # less light than this and the point is inside something


def sampler(o, inset):
    """The same faces drawn in from their corners, seen by nothing.

    Light is measured at corners, and a corner is where a post, a pavilion or
    the next wall stands: a bridge deck measured there comes out black from end
    to end. So the light is measured on a copy, some way in, which casts no
    shade while the building itself does the shading.
    """
    m = o.data
    co, idx = np.zeros(len(m.vertices) * 3, np.float32), np.zeros(len(m.loops), np.int32)
    start, total = np.zeros(len(m.polygons), np.int32), np.zeros(len(m.polygons), np.int32)
    normal = np.zeros(len(m.polygons) * 3, np.float32)
    m.vertices.foreach_get('co', co)
    m.loops.foreach_get('vertex_index', idx)
    m.polygons.foreach_get('loop_start', start)
    m.polygons.foreach_get('loop_total', total)
    m.polygons.foreach_get('normal', normal)
    face = np.repeat(np.arange(len(start)), total)
    at = co.reshape(-1, 3)[idx]
    middle = np.stack([np.bincount(face, at[:, k]) for k in range(3)], 1) / total[:, None]
    at = at * (1 - inset) + middle[face] * inset + normal.reshape(-1, 3)[face] * .04
    copy = new_mesh(o.name + '-lit', at, [list(range(a, a + n)) for a, n in zip(start.tolist(), total.tolist())], m.materials[0])
    copy.data.color_attributes.new('base', 'FLOAT_COLOR', 'CORNER').data.foreach_set('color', corners(m, 'base').ravel())
    for ray in ('visible_diffuse', 'visible_shadow', 'visible_glossy', 'visible_transmission'):
        setattr(copy, ray, False)
    return copy


def corners(mesh, name):
    c = np.zeros(len(mesh.loops) * 4, np.float32)
    mesh.color_attributes[name].data.foreach_get('color', c)
    return c.reshape(-1, 4)


def measured(o, inset):
    copy = sampler(o, inset)
    m = copy.data
    m.color_attributes.active_color = m.color_attributes.new('lit', 'FLOAT_COLOR', 'CORNER')
    bpy.ops.object.select_all(action='DESELECT')
    copy.select_set(True)
    bpy.context.view_layer.objects.active = copy
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT', 'COLOR'})
    lit = corners(m, 'lit')[:, :3].copy()
    bpy.data.objects.remove(copy)
    return lit


def bake(objects, samples):
    """Sun, sky and bounce, for each corner of each face."""
    s = bpy.context.scene
    s.cycles.samples = samples
    s.render.bake.target = 'VERTEX_COLORS'
    out = {}
    for o in objects:
        m = o.data
        base = corners(m, 'base')[:, :3].sum(1)
        lit = measured(o, INSETS[0])
        for inset in INSETS[1:]:
            buried = lit.sum(1) < base * BURIED
            lit[buried] = measured(o, inset)[buried]
        m.calc_loop_triangles()
        co, idx, face = np.zeros(len(m.vertices) * 3, np.float32), np.zeros(len(m.loops), np.int32), np.zeros(len(m.loop_triangles), np.int32)
        tri = np.zeros(len(m.loop_triangles) * 3, np.int32)
        m.vertices.foreach_get('co', co)
        m.loops.foreach_get('vertex_index', idx)
        m.loop_triangles.foreach_get('loops', tri)
        m.loop_triangles.foreach_get('polygon_index', face)
        out[o.name] = dict(v=co.reshape(-1, 3), loop=idx, tri=tri.reshape(-1, 3), face=face, lit=lit)
        print(o.name, 'corners still in the dark:', int((lit.sum(1) < base * BURIED).sum()), 'of', len(lit), flush=True)
    return out


def light_ground(land, build):
    """The land the phone draws: a 10 m grid with the forest's lumps in it, thinned out."""
    surface = np.load(build / 'surface.npy')
    step = 3
    j, i = np.mgrid[1:surface.shape[0]:step, 1:surface.shape[1]:step]
    fr = land.frame
    x, z = fr['x0'] + (i + .5) * fr['cell'], fr['z0'] + (j + .5) * fr['cell']
    h, near = surface[j, i], land.shore[j, i] > -14
    keep = near[:-1, :-1] | near[1:, :-1] | near[:-1, 1:] | near[1:, 1:]
    index = np.arange(x.size).reshape(x.shape)
    a, b, c, d = (q[keep] for q in (index[:-1, :-1], index[1:, :-1], index[1:, 1:], index[:-1, 1:]))
    faces = np.r_[np.c_[a, b, c], np.c_[a, c, d]]
    used = np.unique(faces)
    remap = np.zeros(x.size, int)
    remap[used] = np.arange(len(used))
    o = new_mesh('light', np.c_[x.ravel(), -z.ravel(), h.ravel()][used], remap[faces])
    m = o.modifiers.new('thin', 'DECIMATE')
    m.ratio = min(1, GROUND_TRIANGLES / len(faces))
    done = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    done.calc_loop_triangles()
    v, t = np.zeros(len(done.vertices) * 3, np.float32), np.zeros(len(done.loop_triangles) * 3, np.int32)
    done.vertices.foreach_get('co', v)
    done.loop_triangles.foreach_get('vertices', t)
    np.savez_compressed(build / 'ground.npz', v=v.reshape(-1, 3), t=t.reshape(-1, 3))
    bpy.data.objects.remove(o)
    return len(t) // 3


def full_ground(land, build):
    """The land the photograph is taken of: every 6.7 metres, wearing the painted picture."""
    fr, step = land.frame, 2
    j, i = np.mgrid[0:fr['rows']:step, 0:fr['cols']:step]
    x, z = fr['x0'] + (i + .5) * fr['cell'], fr['z0'] + (j + .5) * fr['cell']
    index = np.arange(x.size).reshape(x.shape)
    ground = new_mesh('ground', np.c_[x.ravel(), -z.ravel(), land.h[j, i].ravel()], np.stack([index[:-1, :-1], index[1:, :-1], index[1:, 1:], index[:-1, 1:]], -1).reshape(-1, 4), ground_material(build / 'albedo.png'))
    uv = ground.data.uv_layers.new(name='uv')
    loop = np.zeros(len(ground.data.loops), np.int32)
    ground.data.loops.foreach_get('vertex_index', loop)
    uv.data.foreach_set('uv', np.c_[(x.ravel() - fr['x0']) / fr['width'], 1 - (z.ravel() - fr['z0']) / fr['depth']][loop].astype(np.float32).ravel())
    ground.data.polygons.foreach_set('use_smooth', np.ones(len(ground.data.polygons), bool))
    # The picture must also cover the half cell the grid stops short of at its edges.
    edge = new_mesh('edge', [(fr['x0'] - 50, -fr['z0'] + 50, -.5), (fr['x0'] - 50, -fr['z0'] - fr['depth'] - 50, -.5), (fr['x0'] + fr['width'] + 50, -fr['z0'] - fr['depth'] - 50, -.5), (fr['x0'] + fr['width'] + 50, -fr['z0'] + 50, -.5)], [(0, 1, 2, 3)], painted())
    edge.data.color_attributes.new('base', 'FLOAT_COLOR', 'CORNER').data.foreach_set('color', np.tile((*linear('#0e4f6b'), 1), 4).astype(np.float32))


def photograph(land, build, samples, percent):
    s, fr = bpy.context.scene, land.frame
    c = bpy.data.cameras.new('above')
    c.type, c.ortho_scale, c.clip_end = 'ORTHO', fr['depth'], 6000
    o = bpy.data.objects.new('above', c)
    s.collection.objects.link(o)
    o.location = (fr['x0'] + fr['width'] / 2, -(fr['z0'] + fr['depth'] / 2), 3000)
    s.camera = o
    s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = fr['cols'] * 2, fr['rows'] * 2, percent
    s.cycles.samples, s.cycles.use_denoising = samples, True
    s.cycles.denoiser = 'OPENIMAGEDENOISE'
    s.view_settings.view_transform, s.view_settings.look = 'Standard', 'None'
    s.render.image_settings.file_format = 'PNG'
    s.render.filepath = str(build / 'top.png')
    bpy.ops.render.render(write_still=True)


def gpu():
    p = bpy.context.preferences.addons['cycles'].preferences
    for kind in ('OPTIX', 'CUDA'):
        try:
            p.compute_device_type = kind
            p.get_devices()
            for d in p.devices:
                d.use = d.type == kind
            bpy.context.scene.cycles.device = 'GPU'
            return
        except TypeError:
            continue


def main():
    args = sys.argv[sys.argv.index('--') + 1:]
    build, anchors, fast = Path(args[0]).resolve(), json.loads(Path(args[1]).read_text(encoding='utf8')), '--fast' in args
    # A run that dies half way must leave nothing for pack.py to mistake for this one.
    for name in ('objects.npz', 'ground.npz', 'top.png', 'placed.json'):
        (build / name).unlink(missing_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.max_bounces = s.cycles.diffuse_bounces = 3
    gpu()
    light()
    land = Land(build)
    print('light ground:', light_ground(land, build), 'triangles', flush=True)

    full_ground(land, build)
    shapes, taken, placed = things_on(land, build, anchors)
    trees = np.load(build / 'trees.npy')
    free = np.ones(len(trees), bool)
    for x0, z0, r in taken:
        free &= np.hypot(trees[:, 0] - x0, trees[:, 1] - z0) > r
    trees = trees[free]
    focus = np.load(build / 'focus.npy')[free]
    order = np.argsort(-focus)[:CROWNS]
    close = np.zeros(len(trees), bool)
    close[order[focus[order] > 0]] = True
    base = land.at(trees[:, 0], trees[:, 1])
    pts = np.c_[trees[:, 0], -trees[:, 1], base + trees[:, 2] * 1.35]
    size = np.repeat(trees[:, 2:3], 3, 1) * (1, 1, 1.25)
    rng = np.random.default_rng(3)
    pick, spin = np.minimum(3, (trees[:, 3] * 4).astype(int)) * 3 + rng.integers(0, 3, len(trees)), rng.uniform(0, 6.3, len(trees))
    kit = crown_kit()
    scatter('forest', kit, pts[~close], size[~close], pick[~close], spin[~close])
    grove = scatter('grove', kit, pts[close], size[close], pick[close], spin[close])

    mat = painted()
    things = with_colour(shapes, 'things', mat)
    cheap = with_colour(crowns(np.c_[pts[close], trees[close, 2:4]]), 'crowns-cheap', mat, True)
    cheap.hide_render = True
    print(len(trees), 'trees,', close.sum(), 'of them near a landmark,', len(things.data.polygons), 'faces built', flush=True)
    (build / 'placed.json').write_text(json.dumps(placed, indent=1), encoding='utf8')

    photograph(land, build, 24 if fast else 160, 50 if fast else 100)
    grove.hide_render, cheap.hide_render = True, False
    baked = bake([things, cheap], 32 if fast else 256)
    np.savez_compressed(build / 'objects.npz', **{f'{k}.{a}': q for k, d in baked.items() for a, q in d.items()})
    print('baked', flush=True)


main()
