"""Packs what Blender made into the files the phone downloads.

    python scripts/island-blender/pack.py <build dir> <islands dir> <old anchors.json>

  koh-sichang-v2.land.glb     the land: positions only, its picture is laid from above
  koh-sichang-v2.small.webp   that picture, for the first look and for small phones
  koh-sichang-v2.things.glb   buildings and near trees, their light baked in
  koh-sichang-v2.full.webp    the picture again, sharp
  koh-sichang-v2.anchors.json where each place stands
"""
import json
import struct
import sys
from pathlib import Path

import numpy as np
from PIL import Image

# Added to the database after the first island was drawn.
LATER = dict(id='sc-phra-lueang-chakraphong', name='Phra Lueang at Wat Tham Chakraphong', short='Phra Lueang', x=-414.5, y=0, z=-585.3, groundM=46.3, kind='hero')
LIFTED = .9            # the shade opened a little, in the picture and on the walls alike
UNIT = .125            # one step of a stored position, metres: 16 bits reach 4 km either way
SHORT, UBYTE, USHORT, UINT = 5122, 5121, 5123, 5125


DARK = .004            # as light, all three colours together: no face in the open is this dark


def soften(lit, face_of_loop, share=.15):
    """Evens each face a little, and gives a corner that is inside something its face's own light."""
    n = face_of_loop.max() + 1
    open_ = lit.sum(1) > DARK
    count = np.maximum(np.bincount(face_of_loop, open_, n), 1)
    mean = np.stack([np.bincount(face_of_loop, lit[:, k] * open_, n) / count for k in range(3)], 1)[face_of_loop]
    return np.where(open_[:, None], lit * (1 - share) + mean * share, mean * .7)


def things(data, name, smooth):
    v, loop, tri, face, lit = (data[f'{name}.{k}'] for k in ('v', 'loop', 'tri', 'face', 'lit'))
    of = np.zeros(len(loop), int)
    of[tri.ravel()] = np.repeat(face, 3)
    # A face no light reaches anywhere is underground or inside a wall: nobody sees it, so nobody downloads it.
    seen = np.bincount(of, lit.sum(1) > DARK, of.max() + 1) > 0
    print(f'{name}: {(~seen[face]).sum()} of {len(face)} triangles are never seen')
    tri = tri[seen[face]]
    if smooth:                                   # one colour a vertex, so vertices are shared
        n = np.maximum(np.bincount(loop, minlength=len(v)), 1)
        colour = np.stack([np.bincount(loop, lit[:, k], len(v)) / n for k in range(3)], 1)
        return v, colour, loop[tri]
    return v[loop], soften(lit, of), tri


def for_the_eye(c):
    """sRGB: 256 steps are enough for a screen's colours and far too few for light."""
    c = np.clip(c, 0, 1)
    c = np.where(c <= .0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - .055) ** LIFTED
    return np.round(c * 255) / 255


def weld(pos, colour, tri):
    """Vertices that ended up identical become one."""
    key = np.c_[pos, colour]
    unique, back = np.unique(key[np.unique(tri)], axis=0, return_inverse=True)
    new = np.zeros(len(key), int)
    new[np.unique(tri)] = back.ravel()
    t = new[tri]
    t = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]
    return unique[:, :3], unique[:, 3:], t


def order(tri, count):
    """Vertices numbered as the triangles meet them, which is what a GPU's cache likes."""
    flat = tri.ravel()
    first = np.full(count, len(flat))
    np.minimum.at(first, flat, np.arange(len(flat)))
    rank = np.argsort(first, kind='stable')
    back = np.empty(count, int)
    back[rank] = np.arange(count)
    return rank, back[tri]


def app_axes(v):
    """Blender's x, y, z to the app's x, up, south."""
    return np.c_[v[:, 0], v[:, 2], -v[:, 1]]


def stored(v, origin):
    q = np.round((app_axes(v) - origin) / UNIT)
    assert np.abs(q).max() < 32767, 'the island outgrew 16 bits'
    return q.astype(np.int16)


def write_glb(path, meshes, extras):
    chunks, views, accessors, out = [], [], [], []

    def add(a, kind, component, target, normalized=False, bounds=False):
        raw = a.tobytes()
        chunks.append(raw + b'\0' * (-len(raw) % 4))
        at = sum(len(c) for c in chunks[:-1])
        view = dict(buffer=0, byteOffset=at, byteLength=len(raw), target=target)
        if target == 34962:
            view['byteStride'] = a.shape[1] * a.itemsize
        views.append(view)
        acc = dict(bufferView=len(views) - 1, componentType=component, count=len(a) if a.ndim > 1 else a.size, type=kind)
        if normalized:
            acc['normalized'] = True
        if bounds:
            acc['min'], acc['max'] = a[:, :3].min(0).tolist(), a[:, :3].max(0).tolist()
        accessors.append(acc)
        return len(accessors) - 1
    for name, pos, colour, tri in meshes:
        wide = len(pos) > 65535
        attributes = dict(POSITION=add(np.c_[pos, np.zeros(len(pos), np.int16)].astype(np.int16), 'VEC3', SHORT, 34962, bounds=True))
        if colour is not None:
            c = np.c_[np.round(np.clip(colour, 0, 1) * 255), np.full(len(colour), 255)].astype(np.uint8)
            attributes['COLOR_0'] = add(c, 'VEC4', UBYTE, 34962, True)
        index = add(tri.ravel().astype(np.uint32 if wide else np.uint16), 'SCALAR', UINT if wide else USHORT, 34963)
        out.append(dict(name=name, primitives=[dict(attributes=attributes, indices=index, mode=4)]))
    binary = b''.join(chunks)
    head = dict(asset=dict(version='2.0', generator='chivago/island-blender', copyright='Map data (c) OpenStreetMap contributors, ODbL'),
                extensionsUsed=['KHR_mesh_quantization'], extensionsRequired=['KHR_mesh_quantization'], scene=0,
                scenes=[dict(nodes=list(range(len(out))))],
                nodes=[dict(mesh=i, name=m['name'], scale=[UNIT] * 3, translation=extras['origin']) for i, m in enumerate(out)],
                meshes=out, accessors=accessors, bufferViews=views, buffers=[dict(byteLength=len(binary))], extras=extras)
    text = json.dumps(head, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    path.write_bytes(struct.pack('<4sII', b'glTF', 2, 28 + len(text) + len(binary)) + struct.pack('<I4s', len(text), b'JSON') + text + struct.pack('<I4s', len(binary), b'BIN\0') + binary)


def open_water(top):
    """The one blue the picture's edge fades into, as light: beyond it there is no picture."""
    a = np.asarray(Image.open(top).convert('RGB'))
    edge = np.concatenate([a[:3].reshape(-1, 3), a[-3:].reshape(-1, 3), a[:, :3].reshape(-1, 3), a[:, -3:].reshape(-1, 3)])
    c = (np.median(edge, 0) / 255) ** LIFTED
    return [round(float(q), 4) for q in np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)]


def outline(shore, v, frame):
    """Points the whole-island view must hold: the inhabited islands, not every rock off them."""
    from scipy import ndimage as nd
    label, n = nd.label(shore > 0)
    area = nd.sum(np.ones(shore.shape), label, range(1, n + 1)) * frame['cell'] ** 2
    kept = np.isin(label, 1 + np.flatnonzero(area > 100_000))
    row = np.clip(((-v[:, 1] - frame['z0']) / frame['cell']).astype(int), 0, shore.shape[0] - 1)
    col = np.clip(((v[:, 0] - frame['x0']) / frame['cell']).astype(int), 0, shore.shape[1] - 1)
    v = app_axes(v[kept[row, col]])
    # The farthest point in each of 128 directions, seen from three heights, is all that can touch an edge.
    found = set()
    for up in (.3, .7, 1.2):
        for a in np.linspace(0, 2 * np.pi, 128, endpoint=False):
            found.add(int((v[:, 0] * np.cos(a) + (v[:, 2] - v[:, 1] * up) * np.sin(a)).argmax()))
    return [[round(float(q)) for q in v[i]] for i in sorted(found)]


def above(anchor, shape, surface, frame):
    """Over the roof, if the database's point is on the building; else over the treetops at that point."""
    if shape and np.hypot(anchor['x'] - shape['x'], anchor['z'] - shape['z']) < shape['radius'] * .8:
        return shape['top']
    row, col = int((anchor['z'] - frame['z0']) / frame['cell']), int((anchor['x'] - frame['x0']) / frame['cell'])
    return round(max(0.0, float(surface[row - 2:row + 3, col - 2:col + 3].max())) + 4, 1)


def main(build, islands, old):
    frame = json.loads((build / 'things.json').read_text(encoding='utf8'))['frame']
    placed = json.loads((build / 'placed.json').read_text(encoding='utf8'))
    origin = [frame['x0'] + frame['width'] / 2, 0.0, frame['z0'] + frame['depth'] / 2]
    g, o = np.load(build / 'ground.npz'), np.load(build / 'objects.npz')

    rank, tri = order(g['t'], len(g['v']))
    meshes = [('land', stored(g['v'], origin)[rank], None, tri)]
    # `picture` is the rectangle the ground picture covers: x0, z0, width, depth in metres.
    extras = dict(origin=origin, picture=[frame[k] for k in ('x0', 'z0', 'width', 'depth')])
    extras['deep'] = open_water(build / 'top.png')
    extras['outline'] = outline(np.load(build / 'fields.npz')['shore'], g['v'], frame)
    write_glb(islands / 'koh-sichang-v2.land.glb', meshes, extras)
    for name, smooth in (('things', False), ('crowns-cheap', True)):
        v, c, t = things(o, name, smooth)
        p, c, t = weld(stored(v, origin), for_the_eye(c), t)
        rank, t = order(t, len(p))
        meshes.append((name, p[rank].astype(np.int16), c[rank], t))
    write_glb(islands / 'koh-sichang-v2.things.glb', meshes[1:], extras)

    top = Image.open(build / 'top.png').convert('RGB').point([round(255 * (i / 255) ** LIFTED) for i in range(256)] * 3)
    top.save(islands / 'koh-sichang-v2.full.webp', quality=80, method=6)
    top.resize((frame['cols'], frame['rows']), Image.LANCZOS).save(islands / 'koh-sichang-v2.small.webp', quality=72, method=6)

    anchors = json.loads(old.read_text(encoding='utf8'))
    if not any(a['id'] == LATER['id'] for a in anchors):
        anchors.append(LATER)
    surface = np.load(build / 'surface.npy')
    anchors = [{**a, 'y': above(a, placed.get(a['id']), surface, frame)} for a in anchors]
    (islands / 'koh-sichang-v2.anchors.json').write_text(json.dumps(anchors, indent=1, ensure_ascii=False) + '\n', encoding='utf8', newline='\n')
    for f in sorted(islands.glob('koh-sichang-v2.*')):
        print(f'{f.name:32} {f.stat().st_size / 1024:7.0f} KB')
    for name, p, _, t in meshes:
        print(f'{name:8} {len(p)} vertices, {len(t)} triangles')


if __name__ == '__main__':
    main(Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3]))
