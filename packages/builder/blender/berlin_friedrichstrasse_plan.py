"""The measured shapes of Friedrichstraße station for its bake, and the helpers that its parts share.

`scripts/city-map-bake-friedrichstrasse.ts` writes them. Frame: `u` along the north rail, `v` across it to the south,
`h` above the rail head, all in metres.
"""
import json
import math
import os
import bpy
import bmesh
import numpy as np
from mathutils import Vector
from mathutils.geometry import tessellate_polygon

PLAN = json.load(open(os.environ["FRIEDRICHSTRASSE_SHAPES"], encoding="utf-8"))
FLOOR = 0.788  # The mapped platforms lie at 0.77 m; the model's paving covers them.
BED = -0.085
WEST, EAST = -92.0, 84.0


def to_b(u: float, v: float, h: float) -> Vector:
    return Vector((u, -v, h))


class Mesh:
    """Faces that share one material, with their own texture coordinates or box ones in metres times `scale`."""

    def __init__(self, scale: float = 1.0) -> None:
        self.verts: list[Vector] = []
        self.faces: list[tuple[int, ...]] = []
        self.uv: list[tuple[float, float]] = []
        self.scale = scale

    def face(self, points, uv=None, toward=None) -> None:
        """One flat face of (u, v, h) points; `toward` turns it to a direction in the same frame."""
        p = [to_b(*q) for q in points]
        n = Vector((0.0, 0.0, 0.0))
        for a, b in zip(p, p[1:] + p[:1]):
            n += a.cross(b)
        if n.length < 1e-9:
            return
        if uv is None:
            ax, ay, az = (abs(c) for c in n)
            pick = (lambda c: (c.x, c.y)) if az >= ax and az >= ay else (lambda c: (c.x, c.z)) if ay >= ax else (lambda c: (c.y, c.z))
            uv = [tuple(k * self.scale for k in pick(c)) for c in p]
        if toward is not None and n.dot(to_b(*toward)) < 0:
            p, uv = p[::-1], list(uv)[::-1]
        base = len(self.verts)
        self.verts += p
        self.faces.append(tuple(range(base, base + len(p))))
        self.uv += uv

    def box(self, u0, u1, v0, v1, h0, h1, bottom=True) -> None:
        self.face([(u0, v0, h1), (u1, v0, h1), (u1, v1, h1), (u0, v1, h1)], toward=(0, 0, 1))
        if bottom:
            self.face([(u0, v0, h0), (u1, v0, h0), (u1, v1, h0), (u0, v1, h0)], toward=(0, 0, -1))
        for v, d in ((v0, -1), (v1, 1)):
            self.face([(u0, v, h0), (u1, v, h0), (u1, v, h1), (u0, v, h1)], toward=(0, d, 0))
        for u, d in ((u0, -1), (u1, 1)):
            self.face([(u, v0, h0), (u, v1, h0), (u, v1, h1), (u, v0, h1)], toward=(d, 0, 0))

    def tube(self, a, b, r: float, sides: int = 8) -> None:
        """A round bar between two (u, v, h) points."""
        a, b = np.array(a, float), np.array(b, float)
        run = b - a
        length = float(np.linalg.norm(run))
        if length < 1e-4:
            return
        axis = run / length
        x = np.cross(axis, (0, 0, 1) if abs(axis[2]) < 0.9 else (1, 0, 0))
        x /= np.linalg.norm(x)
        y = np.cross(axis, x)
        ring = [x * math.cos(k * math.tau / sides) * r + y * math.sin(k * math.tau / sides) * r for k in range(sides + 1)]
        for k in range(sides):
            self.face([a + ring[k], b + ring[k], b + ring[k + 1], a + ring[k + 1]], toward=ring[k] + ring[k + 1],
                      uv=[(0, k / sides), (length, k / sides), (length, (k + 1) / sides), (0, (k + 1) / sides)])

    def polygon(self, rings, h: float, up: bool = True) -> None:
        """A level (u, v) polygon with holes."""
        flat = [p for ring in rings for p in ring]
        for tri in tessellate_polygon([[Vector((p[0], p[1], 0.0)) for p in ring] for ring in rings]):
            self.face([(*flat[i], h) for i in tri], toward=(0, 0, 1 if up else -1))

    def link(self, col: bpy.types.Collection, name: str, mat: bpy.types.Material):
        if not self.faces:
            return None
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.verts, [], self.faces)
        mesh.uv_layers.new(name="UVMap").data.foreach_set("uv", np.asarray(self.uv, dtype=np.float32).ravel())
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
        bm.to_mesh(mesh)
        bm.free()
        mesh.materials.append(mat)
        obj = bpy.data.objects.new(name, mesh)
        col.objects.link(obj)
        return obj


class Kit(dict):
    """One mesh for each material."""

    def __missing__(self, key: str) -> Mesh:
        self[key] = Mesh(SCALES.get(key, 1.0))
        return self[key]

    def link(self, col: bpy.types.Collection, mats: dict) -> None:
        for key, mesh in self.items():
            mesh.link(col, "Fried_" + key, mats[key])


# Texture repeats per metre of the materials that are mapped by their place.
SCALES = {"slabs": 1.0 / 3.0, "boards": 1.0 / 2.4, "steel": 1.0 / 2.0, "concrete": 1.0 / 2.4, "bed": 1.0 / 2.4, "well": 1.0 / 3.0, "tread": 1.0 / 1.2}


def acrossed(points) -> tuple[np.ndarray, np.ndarray]:
    p = np.array(sorted(points, key=lambda q: q[0]), float)
    return p[:, 0], p[:, 1]


class Platform:
    """A mapped platform: its two long edges as `v` over `u`, and its openings."""

    def __init__(self, plan: dict) -> None:
        ring = plan["rings"][0]
        lo, hi = min(range(len(ring)), key=lambda i: ring[i][0]), max(range(len(ring)), key=lambda i: ring[i][0])
        one = [ring[(lo + k) % len(ring)] for k in range((hi - lo) % len(ring) + 1)]
        two = [ring[(hi + k) % len(ring)] for k in range((lo - hi) % len(ring) + 1)]
        middle = lambda line: np.interp(0.0, *acrossed(line))
        self.north, self.south = sorted((one, two), key=middle)
        self.west, self.east = max(WEST, ring[lo][0] + 0.02), min(EAST, ring[hi][0] - 0.02)
        self.holes = plan["rings"][1:]
        self.openings = plan["openings"]

    def edge(self, side: int, u: float, inward: float = 0.0) -> float:
        """How far across the north (0) or south (1) edge lies at `u`, `inward` metres into the platform."""
        us, vs = acrossed(self.south if side else self.north)
        slope = (np.interp(u + 0.5, us, vs) - np.interp(u - 0.5, us, vs))
        return float(np.interp(u, us, vs)) + (-1 if side else 1) * inward * math.hypot(1.0, slope)

    def steps(self) -> list[float]:
        return list(np.linspace(self.west, self.east, max(2, round((self.east - self.west) / 2.0)) + 1))


PLATFORMS = [Platform(p) for p in PLAN["platforms"]]


def track_lines() -> list[list[tuple[float, float]]]:
    """The six tracks through the hall, each joined from its mapped pieces, from north to south."""
    # Beyond the platforms the tracks meet: only the pieces that reach them count.
    pieces = [[tuple(p) for p in t] for t in PLAN["tracks"] if min(p[0] for p in t) < EAST and max(p[0] for p in t) > WEST]
    near = lambda a, b: math.dist(a, b) < 0.15
    lines = []
    while pieces:
        line = pieces.pop()
        grown = True
        while grown:
            grown = False
            for i, p in enumerate(pieces):
                for q in (p, p[::-1]):
                    if near(line[-1], q[0]):
                        line = line + q[1:]
                    elif near(line[0], q[-1]):
                        line = q[:-1] + line
                    else:
                        continue
                    pieces.pop(i)
                    grown = True
                    break
                if grown:
                    break
        lines.append(sorted(line))
    through = [l for l in lines if l[0][0] < -60 and l[-1][0] > 50]
    return sorted(through, key=lambda l: np.interp(0.0, *acrossed(l)))
