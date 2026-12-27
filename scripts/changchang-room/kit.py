"""Shapes the room is made of. Everything is built where it stands, in metres of ChangChang (who is 1 tall)."""
import math

import bpy
import numpy as np


def new_mesh(name, verts, faces, material=None, smooth=False, uv=None):
    m = bpy.data.meshes.new(name)
    m.from_pydata([tuple(map(float, v)) for v in verts], [], [tuple(map(int, f)) for f in faces])
    m.update()
    if uv is not None:
        layer = m.uv_layers.new(name='art')
        loops = np.zeros(len(m.loops), np.int32)
        m.loops.foreach_get('vertex_index', loops)
        layer.data.foreach_set('uv', np.asarray(uv, np.float32)[loops].ravel())
    if material:
        m.materials.append(material)
    if smooth:
        m.polygons.foreach_set('use_smooth', [True] * len(m.polygons))
    o = bpy.data.objects.new(name, m)
    bpy.context.scene.collection.objects.link(o)
    return o


def apply(o):
    """Modifiers and transform, baked into the mesh."""
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    done = bpy.data.meshes.new_from_object(o.evaluated_get(deps), preserve_all_data_layers=True, depsgraph=deps)
    done.transform(o.matrix_world)
    name, old = o.name, o.data
    bpy.data.objects.remove(o)
    fresh = bpy.data.objects.new(name, done)
    bpy.context.scene.collection.objects.link(fresh)
    if old.users == 0:
        (bpy.data.curves if isinstance(old, bpy.types.Curve) else bpy.data.meshes).remove(old)
    return fresh


def turned(points, rot=(0, 0, 0), at=(0, 0, 0)):
    a, b, c = rot
    x = np.array([[1, 0, 0], [0, math.cos(a), -math.sin(a)], [0, math.sin(a), math.cos(a)]])
    y = np.array([[math.cos(b), 0, math.sin(b)], [0, 1, 0], [-math.sin(b), 0, math.cos(b)]])
    z = np.array([[math.cos(c), -math.sin(c), 0], [math.sin(c), math.cos(c), 0], [0, 0, 1]])
    return np.asarray(points, float) @ (z @ y @ x).T + np.asarray(at, float)


def box(name, size, at, material, bevel=.004, segments=2, rot=(0, 0, 0)):
    """A block of something real: no edge in a house is perfectly sharp."""
    w, d, h = (s / 2 for s in size)
    v = [(x, y, z) for x in (-w, w) for y in (-d, d) for z in (-h, h)]
    f = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    o = new_mesh(name, turned(v, rot, at), f, material)
    if bevel:
        b = o.modifiers.new('edge', 'BEVEL')
        b.width, b.segments, b.limit_method, b.harden_normals = bevel, segments, 'NONE', True
        o.data.polygons.foreach_set('use_smooth', [True] * len(o.data.polygons))
        o = apply(o)
    return o


def grid_faces(rows, cols, wrap_cols=False, wrap_rows=False):
    j, i = np.mgrid[0:rows if wrap_rows else rows - 1, 0:cols if wrap_cols else cols - 1]
    a = j * cols + i
    b = j * cols + (i + 1) % cols
    c = ((j + 1) % rows) * cols + (i + 1) % cols
    d = ((j + 1) % rows) * cols + i
    return np.stack([a, b, c, d], -1).reshape(-1, 4)


def lathe(name, profile, material, at=(0, 0, 0), around=48, rot=(0, 0, 0), uv=False):
    """A profile of (radius, height), turned."""
    p = np.asarray(profile, float)
    a = np.linspace(0, 2 * np.pi, around, endpoint=False)
    v = np.stack([p[:, None, 0] * np.cos(a), p[:, None, 0] * np.sin(a), np.repeat(p[:, None, 1], around, 1)], -1).reshape(-1, 3)
    flat = v[:, :2] / (2 * p[:, 0].max()) + .5 if uv else None
    return new_mesh(name, turned(v, rot, at), grid_faces(len(p), around, wrap_cols=True), material, smooth=True, uv=flat)


def smooth_line(points, count):
    """Catmull-Rom through the points, evenly walked."""
    p = np.asarray(points, float)
    p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    out = []
    for k in range(1, len(p) - 2):
        t = np.linspace(0, 1, 24, endpoint=False)[:, None]
        a, b, c, d = p[k - 1:k + 3]
        out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t ** 2 + (3 * b - a - 3 * c + d) * t ** 3))
    q = np.vstack([*out, p[-2:-1]])
    walked = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]
    at = np.linspace(0, walked[-1], count)
    return np.stack([np.interp(at, walked, q[:, k]) for k in range(3)], 1)


def frames(line, closed=False):
    """Two directions across the line at each point, turning as little as they can."""
    t = np.gradient(line, axis=0) if not closed else np.roll(line, -1, 0) - np.roll(line, 1, 0)
    t /= np.linalg.norm(t, axis=1)[:, None]
    n = np.cross(t[0], (0, 0, 1) if abs(t[0][2]) < .9 else (1, 0, 0))
    side = []
    for k in range(len(line)):
        n = n - t[k] * n.dot(t[k])
        n = n / np.linalg.norm(n)
        side.append(n)
    side = np.array(side)
    return side, np.cross(t, side)


def sweep(line, radius, sides=8, closed=False):
    """Vertices and faces of a round thing laid along a line. `radius` may change on the way."""
    line = np.asarray(line, float)
    n, b = frames(line, closed)
    r = np.broadcast_to(np.asarray(radius, float), len(line))
    a = np.linspace(0, 2 * np.pi, sides, endpoint=False)
    ring = np.cos(a)[None, :, None] * n[:, None] + np.sin(a)[None, :, None] * b[:, None]
    v = (line[:, None] + ring * r[:, None, None]).reshape(-1, 3)
    return v, grid_faces(len(line), sides, wrap_cols=True, wrap_rows=closed)


def tube(name, points, radius, material, count=40, sides=8, closed=False):
    line = np.asarray(points, float) if closed else smooth_line(points, count)
    return new_mesh(name, *sweep(line, radius, sides, closed), material, smooth=True)


def gathered(name, parts, material, smooth=True):
    """Many (vertices, faces) as one mesh."""
    verts, faces, at = [], [], 0
    for v, f in parts:
        verts.append(v)
        faces.append(np.asarray(f) + at)
        at += len(v)
    return new_mesh(name, np.vstack(verts), [tuple(q) for f in faces for q in f], material, smooth)


def rope(name, points, radius, material, turns=60, strands=3):
    """Three strands laid round each other, which is what tells a rope from a stick."""
    line = smooth_line(points, turns * 8)
    n, b = frames(line)
    walked = np.r_[0, np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]
    parts = []
    for s in range(strands):
        a = walked / (radius * 5.4) * 2 * np.pi + s * 2 * np.pi / strands
        parts.append(sweep(line + (np.cos(a)[:, None] * n + np.sin(a)[:, None] * b) * radius * .52, radius * .56, 6))
    return gathered(name, parts, material)


def joined(name, objects):
    """One object. What was drawn in several is stored as one, each part keeping its material."""
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = o.data.name = name
    return o
