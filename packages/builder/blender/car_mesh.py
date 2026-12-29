# Small shape kit for the street cars, plain numpy: sheets, sweeps, rounded boxes, turned parts. Metres in the car's frame:
# x to the car's left, y up, z ahead. A Mesh holds a part name per face, so one smooth skin can carry two cloths.
import math

import numpy as np


class Mesh:
    def __init__(self, v, f, part, crease=38.):
        self.v, self.f = np.asarray(v, float).reshape(-1, 3), np.asarray(f, int).reshape(-1, 3)
        self.part = np.array([part] * len(self.f), dtype=object) if isinstance(part, str) else np.asarray(part, dtype=object)
        self.crease, self.name, self.open = crease, "", False

    def map(self, move):
        self.v = move(self.v)
        return self

    def at(self, x, y, z):
        self.v = self.v + (x, y, z)
        return self

    def turn(self, axis, degrees):
        self.v = self.v @ rotation(axis, degrees).T
        return self

    def scale(self, x, y, z):
        self.v = self.v * (x, y, z)
        return self.flip() if x * y * z < 0 else self

    def flip(self):
        self.f = self.f[:, ::-1]
        return self

    def copy(self):
        out = Mesh(self.v.copy(), self.f.copy(), self.part.copy(), self.crease)
        out.name, out.open = self.name, self.open
        return out

    def mirrored(self):
        return self.copy().scale(-1, 1, 1)

    def called(self, name, open_=False):
        self.name, self.open = name, open_
        return self


def rotation(axis, degrees):
    a, (c, s) = "xyz".index(axis), (math.cos(math.radians(degrees)), math.sin(math.radians(degrees)))
    out, i, j = np.eye(3), (a + 1) % 3, (a + 2) % 3
    out[i, i], out[j, j], out[i, j], out[j, i] = c, c, -s, s
    return out


def join(meshes, name=""):
    meshes, at, faces = list(meshes), 0, []
    for m in meshes:
        faces.append(m.f + at)
        at += len(m.v)
    out = Mesh(np.vstack([m.v for m in meshes]), np.vstack(faces), np.concatenate([m.part for m in meshes]), meshes[0].crease)
    return out.called(name or meshes[0].name)


def ease(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def curve(points):
    """A line through (at, value) pairs with soft corners."""
    at, value = np.array(points, float).T
    slope = np.gradient(value, at)

    def f(t):
        t = np.clip(np.asarray(t, float), at[0], at[-1])
        i = np.clip(np.searchsorted(at, t, side="right") - 1, 0, len(at) - 2)
        h = at[i + 1] - at[i]
        u = (t - at[i]) / h
        return ((1 + 2 * u) * (1 - u) ** 2 * value[i] + u * (1 - u) ** 2 * h * slope[i] + u * u * (3 - 2 * u) * value[i + 1] + u * u * (u - 1) * h * slope[i + 1])
    return f


def spline(points, n):
    """n points along a smooth line through the given ones, evenly by length."""
    p = np.array(points, float)
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
    t = np.linspace(0, d[-1], n)
    return np.stack([curve(np.c_[d, p[:, k]])(t) for k in range(p.shape[1])], 1)


def grid(p, part, around=False, along=False, crease=38.):
    """A sheet from points p[along, around, xyz]. Its front is where along x around points."""
    p = np.asarray(p, float)
    n, m = p.shape[:2]
    i, j = np.meshgrid(np.arange(n if along else n - 1), np.arange(m if around else m - 1), indexing="ij")
    i, j = i.ravel(), j.ravel()
    a, b, c, d = i * m + j, (i + 1) % n * m + j, (i + 1) % n * m + (j + 1) % m, i * m + (j + 1) % m
    return Mesh(p.reshape(-1, 3), np.vstack([np.c_[a, b, c], np.c_[a, c, d]]), part, crease).called("", True)


def fan(ring, part, back=False):
    ring = np.asarray(ring, float)
    n, i = len(ring), np.arange(len(ring))
    out = Mesh(np.vstack([ring, ring.mean(0)]), np.c_[i, (i + 1) % n, np.full(n, n)], part)
    return out.flip() if back else out


def loft(sections, part, crease=38., caps=True):
    """A closed body from rings; both ends get a lid."""
    s = np.asarray(sections, float)
    out = grid(s, part, around=True, crease=crease)
    if not caps:
        return out
    n, m = s.shape[:2]
    first, last, j = n * m, n * m + 1, np.arange(m)
    k = (j + 1) % m
    out.v = np.vstack([out.v, s[0].mean(0), s[-1].mean(0)])
    lids = np.vstack([np.c_[j, k, np.full(m, first)], np.c_[(n - 1) * m + k, (n - 1) * m + j, np.full(m, last)]])
    out.f, out.part = np.vstack([out.f, lids]), np.r_[out.part, np.array([part] * len(lids), dtype=object)]
    return solid(out)


def volume(m):
    a, b, c = (m.v[m.f[:, k]] for k in range(3))
    return float((a * np.cross(b, c)).sum() / 6)


def solid(m):
    """Turns a closed body right side out."""
    m.open = False
    return m.flip() if volume(m) < 0 else m


def box(size, r, part, n=2):
    """A box with round edges about the middle."""
    h = np.array(size, float) / 2
    r = min(r, h.min() * .999)
    q = np.linspace(0, math.pi / 2, n + 1)
    lat = [(-math.pi / 2 + t, -1) for t in q] + [(t, 1) for t in q]
    lon = [(k * math.pi / 2 + t, k) for k in range(4) for t in q]
    sx, sz = (1, -1, -1, 1), (1, 1, -1, -1)
    p = [[(sx[k] * (h[0] - r) + r * math.cos(a) * math.cos(b), s * (h[1] - r) + r * math.sin(a), sz[k] * (h[2] - r) + r * math.cos(a) * math.sin(b)) for b, k in lon] for a, s in lat]
    return loft(p, part, 30)


def tube(path, r, part, n=10, closed=False, flat=1., caps=True):
    """A round bar along a path; r may change along it, flat squeezes it across the path's first side."""
    return sweep(path, [(math.cos(a), flat * math.sin(a)) for a in np.linspace(0, 2 * math.pi, n, endpoint=False)], part, closed, r, caps)


def sweep(path, profile, part, closed=False, size=1., caps=True, up=None):
    p, q = np.array(path, float), np.array(profile, float)
    ahead = (np.roll(p, -1, 0) - np.roll(p, 1, 0)) if closed else np.gradient(p, axis=0)
    ahead /= np.linalg.norm(ahead, axis=1)[:, None]
    size = np.broadcast_to(np.asarray(size, float), len(p))
    side = np.cross(up if up is not None else ((0, 1, 0) if abs(ahead[0][1]) < .9 else (1, 0, 0)), ahead[0])
    rings = []
    for at, t, s in zip(p, ahead, size):
        side = np.cross(up, t) if up is not None else side - t * (side @ t)
        side = side / np.linalg.norm(side)
        rings.append(at + s * (q[:, :1] * side + q[:, 1:] * np.cross(t, side)))
    if closed:
        return solid(grid(rings, part, around=True, along=True))
    return loft(rings, part) if caps else grid(rings, part, around=True)


def lathe(profile, part, n=32, closed=False):
    """Turns (radius, height) about y. A profile that starts and ends at radius 0 is a closed body."""
    p, a = np.array(profile, float), np.linspace(0, 2 * math.pi, n, endpoint=False)
    rings = np.stack([np.stack([r * np.cos(a), np.full(n, h), r * np.sin(a)], 1) for r, h in p])
    return solid(grid(rings, part, around=True, along=closed))


def plate(outline, thick, part, bevel=.0):
    """A flat convex piece: outline (x, y) counter clockwise, its face at z = thick."""
    p = np.array(outline, float)
    middle = p.mean(0)
    ring = lambda inset, z: np.c_[p + (middle - p) / np.linalg.norm(middle - p, axis=1)[:, None] * inset, np.full(len(p), z)]
    rings = [ring(0, 0), ring(0, thick - bevel)] + ([ring(bevel, thick)] if bevel else [])
    return loft(rings, part, 25)


def round_rect(w, h, r, n=4):
    q = np.linspace(0, math.pi / 2, n + 1)
    corners = ((1, 1), (-1, 1), (-1, -1), (1, -1))
    return [(sx * (w / 2 - r) + r * math.cos(k * math.pi / 2 + t), sy * (h / 2 - r) + r * math.sin(k * math.pi / 2 + t)) for k, (sx, sy) in enumerate(corners) for t in q]


def circle(r, n=24, x=0., y=0.):
    return [(x + r * math.cos(a), y + r * math.sin(a)) for a in np.linspace(0, 2 * math.pi, n, endpoint=False)]


def ring_plate(outer, inner, thick, part):
    """A flat frame between two outlines with as many points."""
    o, i = np.array(outer, float), np.array(inner, float)
    flat = lambda q, z: np.c_[q, np.full(len(q), z)]
    return solid(grid([flat(o, 0), flat(o, thick), flat(i, thick), flat(i, 0)], part, around=True, along=True, crease=25))


def normals(m):
    """Corner normals: smooth, but split where faces meet at more than the crease angle. Gives points, normals, faces."""
    _, weld = np.unique(np.round(m.v * 20000).astype(np.int64), axis=0, return_inverse=True)
    weld = weld.ravel()
    a, b, c = (m.v[m.f[:, k]] for k in range(3))
    face = np.cross(b - a, c - a)
    size = np.linalg.norm(face, axis=1)
    keep = size > 1e-12
    f, face, part, size = m.f[keep], face[keep], m.part[keep], size[keep]
    unit = face / size[:, None]
    corner, owner = weld[f].ravel(), np.repeat(np.arange(len(f)), 3)
    order = np.argsort(corner, kind="stable")
    starts = np.r_[0, np.flatnonzero(np.diff(corner[order])) + 1, len(order)]
    out = np.zeros((len(corner), 3))
    limit = math.cos(math.radians(m.crease))
    for s, e in zip(starts[:-1], starts[1:]):
        who = order[s:e]
        faces = owner[who]
        near = unit[faces] @ unit[faces].T >= limit
        out[who] = near @ face[faces]
    out /= np.maximum(np.linalg.norm(out, axis=1), 1e-20)[:, None]
    return m.v[f].reshape(-1, 3), out, part
