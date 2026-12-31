"""A solid as a distance field in a block of cells: tubes, eggs and boxes melt together, and patterns raise or lower its skin.
x counts from the middle on both sides, f runs forward, z up; metres. Plain arrays, so that it also runs outside Blender."""
import math

import numpy as np


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def curve(points, n=8):
    """A smooth line through the points, n steps between two."""
    p = np.array(points, float)
    q = np.concatenate([[2 * p[0] - p[1]], p, [2 * p[-1] - p[-2]]])
    t, out = np.linspace(0, 1, n, endpoint=False)[:, None], []
    for a, b, c, d in zip(q[:-3], q[1:-2], q[2:-1], q[3:]):
        out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return np.concatenate(out + [p[-1:]])


def scales(u, v, sharp=.5):
    """Overlapping rounded feathers: 0 at the root, 1 at the tip, tips towards +v; and how far beside the shaft."""
    col = np.floor(u)
    side = u - col - .5
    t = v + .5 * (col % 2) + sharp * (2 * side) ** 2
    return t - np.floor(t), side


def nearest(line, a, b, closed=False):
    """Distance of each place (a, b) to a line, how far along the line that is, and whether the place lies inside it."""
    best, along, inside, run = np.full(a.shape, 9.0), np.zeros(a.shape), np.zeros(a.shape, bool), 0
    p = np.concatenate([line, line[:1]]) if closed else np.asarray(line)
    for s, e in zip(p[:-1], p[1:]):
        way = e - s
        n = np.hypot(*way)
        if n < 1e-7:
            continue
        t = np.clip(((a - s[0]) * way[0] + (b - s[1]) * way[1]) / n ** 2, 0, 1)
        d = np.hypot(a - s[0] - t * way[0], b - s[1] - t * way[1])
        hit = d < best
        best, along, run = np.where(hit, d, best), np.where(hit, run + t * n, along), run + n
        if closed:
            inside ^= ((s[1] > b) != (e[1] > b)) & (a < way[0] * (b - s[1]) / (way[1] + 1e-12) + s[0])
    return best, along, inside


class Field:
    def __init__(self, wide, f, z, voxel):
        """Cells of half the body (x from the middle to `wide`), from f[0] to f[1] and z[0] to z[1]."""
        self.voxel = voxel
        self.x, self.f, self.z = (np.arange(a, b + 3 * voxel, voxel, dtype=np.float32) for a, b in ((-3 * voxel, wide), (f[0] - 2 * voxel, f[1]), (z[0] - 2 * voxel, z[1])))
        self.d = np.full((len(self.x), len(self.f), len(self.z)), 1, np.float32)

    def cells(self, lo, hi, room=0):
        cut = []
        for axis, a, b in zip((np.abs(self.x), self.f, self.z), lo, hi):
            k = np.nonzero((axis >= a - room) & (axis <= b + room))[0]
            cut.append(slice(k[0], k[-1] + 1) if len(k) else slice(0, 0))
        return tuple(cut), np.abs(self.x[cut[0]])[:, None, None], self.f[cut[1]][None, :, None], self.z[cut[2]][None, None, :]

    def plane(self, f, z):
        """Which part of a picture over f and z belongs to these cells."""
        i, j = np.searchsorted(self.f, f.ravel()[0]), np.searchsorted(self.z, z.ravel()[0])
        return slice(i, i + f.size), slice(j, j + z.size)

    def put(self, shape, lo, hi, k=.02, cut=False):
        """Melts a shape into the body over k metres, or cuts it out."""
        at, x, f, z = self.cells(lo, hi, k + .02)
        d, old = shape(x, f, z), self.d[at]
        if cut:
            d = -d
            h = np.clip(.5 - .5 * (d - old) / k, 0, 1)
            self.d[at] = old + (d - old) * (1 - h) + k * h * (1 - h)
        else:
            h = np.clip(.5 + .5 * (old - d) / k, 0, 1)
            self.d[at] = old * (1 - h) + d * h - k * h * (1 - h)

    def chain(self, points, k=.02, slim=1.0, cut=False):
        """A tube through (x, f, z, radius); slim narrows it sideways."""
        p = np.array(points, float)

        def shape(x, f, z):
            best = None
            for a, b in zip(p[:-1], p[1:]):
                w = b[:3] - a[:3]
                t = np.clip(((x - a[0]) * w[0] + (f - a[1]) * w[1] + (z - a[2]) * w[2]) / (w @ w), 0, 1)
                d = np.sqrt(((x - a[0] - t * w[0]) / slim) ** 2 + (f - a[1] - t * w[1]) ** 2 + (z - a[2] - t * w[2]) ** 2) - a[3] - (b[3] - a[3]) * t
                best = d if best is None else np.minimum(best, d)
            return best * min(1, slim * 1.1)
        lo = (p[:, :3] - p[:, 3:]).min(0)
        self.put(shape, (max(0, lo[0]), lo[1], lo[2]), (p[:, :3] + p[:, 3:]).max(0), k, cut)

    def egg(self, c, r, tilt=0, k=.02, cut=False):
        c, r = np.array(c, float), np.array(r, float)
        m, s, o = r.max(), math.sin(math.radians(tilt)), math.cos(math.radians(tilt))

        def shape(x, f, z):
            u, v = (f - c[1]) * o + (z - c[2]) * s, -(f - c[1]) * s + (z - c[2]) * o
            q = np.sqrt(((x - c[0]) / r[0]) ** 2 + (u / r[1]) ** 2 + (v / r[2]) ** 2)
            g = np.sqrt(((x - c[0]) / r[0] ** 2) ** 2 + (u / r[1] ** 2) ** 2 + (v / r[2] ** 2) ** 2)
            return q * (q - 1) / np.maximum(g, 1e-3)
        self.put(shape, (max(0, c[0] - r[0]), c[1] - m, c[2] - m), c + np.array((r[0], m, m)), k, cut)

    def box(self, wide, f, z, k=.006):
        self.put(lambda x, g, h: np.maximum(np.maximum(x - wide, np.maximum(f[0] - g, g - f[1])), np.maximum(z[0] - h, h - z[1])), (0, f[0], z[0]), (wide, f[1], z[1]), k)

    def carve(self, pattern, lo, hi):
        """Raises (+) or lowers (-) the skin by pattern(x, f, z) metres."""
        at, x, f, z = self.cells(lo, hi)
        self.d[at] -= pattern(x, f, z).astype(np.float32)

    def groove(self, line, deep, wide, lo, hi, side=.075):
        p = curve(line, 40)

        def pattern(x, f, z):
            g, h = np.broadcast_arrays(f[0], z[0])
            d = np.hypot(g[..., None] - p[:, 0], h[..., None] - p[:, 1]).min(-1)[None]
            return -deep * np.exp(-(d / wide) ** 2) * (x > side)
        self.carve(pattern, lo, hi)
