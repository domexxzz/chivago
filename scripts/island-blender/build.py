"""Shapes made of flat-coloured faces: the only kind of thing on this island.

A shape is metres, z up, standing on z = 0, its front towards -y. No image is
used anywhere: a face has one colour, and Blender's light is baked over it.
"""
import math

import numpy as np


def linear(h):
    c = np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255
    return tuple(np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4))


class Build:
    def __init__(self):
        self.v, self.f, self.c, self.n = [], [], [], 0

    def add(self, verts, faces, colour):
        verts = np.asarray(verts, float)
        self.v.append(verts)
        self.f += [tuple(i + self.n for i in q) for q in faces]
        self.c += [linear(colour) if isinstance(colour, str) else colour] * len(faces)
        self.n += len(verts)
        return self

    def place(self, other, at=(0, 0, 0), turn=0.0, scale=1.0):
        """Copies another shape in: `turn` in degrees anticlockwise seen from above."""
        a = math.radians(turn)
        s = np.broadcast_to(np.asarray(scale, float), 3)
        v = np.concatenate(other.v) * s
        x, y = v[:, 0] * math.cos(a) - v[:, 1] * math.sin(a), v[:, 0] * math.sin(a) + v[:, 1] * math.cos(a)
        self.v.append(np.c_[x, y, v[:, 2]] + np.asarray(at, float))
        self.f += [tuple(i + self.n for i in q) for q in other.f]
        self.c += other.c
        self.n += len(v)
        return self

    # ---- solids
    def box(self, x, y, z, w, d, h, colour, top=None):
        """Centre x, y; bottom z. No underside: nobody ever sees one."""
        a, b = w / 2, d / 2
        v = [(x - a, y - b, z), (x + a, y - b, z), (x + a, y + b, z), (x - a, y + b, z)]
        v += [(p[0], p[1], z + h) for p in v]
        self.add(v, [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], colour)
        return self.add(v[4:], [(0, 1, 2, 3)], top or colour)

    def wall(self, ring, z, h, colour, top=None):
        """A footprint of any shape stood up to height h."""
        ring = [tuple(p[:2]) for p in ring]
        if np.allclose(ring[0], ring[-1]):
            ring = ring[:-1]
        if sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(ring, ring[1:] + ring[:1])) < 0:
            ring = ring[::-1]
        n = len(ring)
        v = [(*p, z) for p in ring] + [(*p, z + h) for p in ring]
        self.add(v, [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)], colour)
        return self.add(v[n:], [tuple(range(n))], top or colour)

    def lathe(self, x, y, profile, colour, n=16, turn=0.0):
        """profile: (radius, z) from the bottom up. A radius of 0 closes to a point."""
        t = np.linspace(0, 2 * math.pi, n, endpoint=False) + math.radians(turn)
        for (r0, z0), (r1, z1) in zip(profile, profile[1:]):
            lo = [(x + r0 * math.cos(a), y + r0 * math.sin(a), z0) for a in t]
            hi = [(x + r1 * math.cos(a), y + r1 * math.sin(a), z1) for a in t]
            if r1 < 1e-6:
                self.add(lo + [(x, y, z1)], [(i, (i + 1) % n, n) for i in range(n)], colour)
            elif r0 < 1e-6:
                self.add(hi + [(x, y, z0)], [((i + 1) % n, i, n) for i in range(n)], colour)
            else:
                self.add(lo + hi, [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)], colour)
        return self

    # ---- roofs
    def hip(self, x, y, z, w, d, h, colour, eave=.6, ridge=None):
        """Four slopes. `ridge` is the length of the top line, 0 for a pyramid."""
        a, b = w / 2 + eave, d / 2 + eave
        k = (max(w - d, 0) if ridge is None else ridge) / 2
        v = [(x - a, y - b, z), (x + a, y - b, z), (x + a, y + b, z), (x - a, y + b, z), (x - k, y, z + h), (x + k, y, z + h)]
        faces = [(0, 1, 5, 4), (2, 3, 4, 5), (1, 2, 5), (3, 0, 4)]
        if k < 1e-6:
            v, faces = v[:5], [(0, 1, 4), (2, 3, 4), (1, 2, 4), (3, 0, 4)]
        self.add(v, faces, colour)
        return self.add([(p[0], p[1], z - .02) for p in v[:4]], [(3, 2, 1, 0)], '#8a8478')

    def gable(self, x, y, z, w, d, h, colour, end, eave=.6, sag=0.0):
        """Ridge along x. `sag` bends the slopes the way a Thai or Chinese roof bends."""
        a, b = w / 2 + eave, d / 2 + eave
        rows = [(b, 0), (b * .5, h * (.5 - sag)), (0, h)]
        for s in (-1, 1):
            for (y0, z0), (y1, z1) in zip(rows, rows[1:]):
                q = [(x - a, y + s * y0, z + z0), (x + a, y + s * y0, z + z0), (x + a, y + s * y1, z + z1), (x - a, y + s * y1, z + z1)]
                self.add(q, [(0, 1, 2, 3) if s < 0 else (3, 2, 1, 0)], colour)
        for s in (-1, 1):
            e = x + s * w / 2
            q = [(e, y - d / 2, z), (e, y + d / 2, z), (e, y + d * .25, z + h * (.5 - sag)), (e, y, z + h * .98), (e, y - d * .25, z + h * (.5 - sag))]
            self.add(q, [(0, 1, 2, 3, 4) if s > 0 else (4, 3, 2, 1, 0)], end)
        return self

    # ---- details
    def pane(self, x, y, z, w, h, colour, face='-y', out=.06):
        """A window or a door: one flat quad just proud of its wall."""
        u = w / 2
        q = {'-y': [(x - u, y - out, z), (x + u, y - out, z), (x + u, y - out, z + h), (x - u, y - out, z + h)],
             '+y': [(x + u, y + out, z), (x - u, y + out, z), (x - u, y + out, z + h), (x + u, y + out, z + h)],
             '+x': [(x + out, y - u, z), (x + out, y + u, z), (x + out, y + u, z + h), (x + out, y - u, z + h)],
             '-x': [(x - out, y + u, z), (x - out, y - u, z), (x - out, y - u, z + h), (x - out, y + u, z + h)]}[face]
        return self.add(q, [(0, 1, 2, 3)], colour)

    def panes(self, w, d, z, h, count, colour, size=1.0, sides='-y+y+x-x', x=0, y=0):
        """A row of windows on each named side of a w by d block."""
        for face in [sides[i:i + 2] for i in range(0, len(sides), 2)]:
            run, k = (w, count) if face[1] == 'y' else (d, max(1, round(count * d / w)))
            for t in (np.arange(k) + .5) / k * run - run / 2:
                at = {'-y': (x + t, y - d / 2), '+y': (x + t, y + d / 2), '+x': (x + w / 2, y + t), '-x': (x - w / 2, y + t)}[face]
                self.pane(*at, z, size, h, colour, face)
        return self

    def posts(self, points, z, h, size, colour):
        for x, y in points:
            self.box(x, y, z, size, size, h, colour)
        return self

    def rail(self, a, b, z, h, colour, posts=2.4, thick=.14):
        """A balustrade from a to b: a top bar, a lower bar and its posts."""
        a, b = np.asarray(a, float), np.asarray(b, float)
        length = math.hypot(*(b - a)[:2])
        turn = math.degrees(math.atan2(b[1] - a[1], b[0] - a[0]))
        r = Build()
        r.box(0, 0, h - thick, length, thick * 1.6, thick, colour)
        r.box(0, 0, h * .42, length, thick, thick * .8, colour)
        for t in np.linspace(-length / 2, length / 2, max(2, round(length / posts) + 1)):
            r.box(t, 0, 0, thick * 1.5, thick * 1.5, h, colour)
        return self.place(r, (*(a + b)[:2] / 2, z), turn)

    def arrays(self):
        return np.concatenate(self.v), self.f, np.array(self.c)
