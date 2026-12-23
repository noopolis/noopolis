"""Sizes of the hall of Bir-Hakeim, read from photographs with solved cameras, and the mesh helpers its parts share.

Frame: `s` along the hall from its middle, `t` across it, `h` from the platform floor, all in metres. The sizes people
use (walls, stair wells, flights, benches) are those of `paris-bir-hakeim-plan.ts`; a test holds the two together.
"""
import math
import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector

HALF_LEN = 41.2
BAY_COUNT = 15
BAY = 2.0 * HALF_LEN / BAY_COUNT
TRUSSES = [-HALF_LEN + BAY * i for i in range(BAY_COUNT + 1)]
# The five street arches: pillars, columns and wall posts stand at their ends.
PIERS = [-HALF_LEN + 2.0 * HALF_LEN / 5.0 * i for i in range(6)]

# Rail axes at 1.60 m; a 2.44 m train ends 2.82 m out, 8 cm short of the platform lip.
TRACK_AXIS, TRACK_HALF, LIP = 1.60, 2.94, 2.90
# Rail tops at TRACK_BED + 0.295 = -0.768 m, where the live wheels run.
TRACK_BED = -1.063
STREET = -6.72
WALL_IN, WALL_OUT, RIB = 7.30, 7.60, 6.95
DECK = -1.16

# Stair wells (s0, s1, t0, t1) and flights, the same on both platforms.
WELL = (17.6, 25.2, 4.62, 6.90)
FLIGHT_TOP, FLIGHT_FOOT = 18.5, 30.14
ESCALATOR = (4.86, 5.94)
STAIR = (6.02, 6.84)
BENCHES = (-27.47, -10.99, 5.49, 32.96)
BENCH_ROW, BENCH_FRONT, BENCH_SEAT = 2.1, 6.1, 6.42

# The roof: (t, h) of the wall end, the girder under the edge of the glass, and the ridge.
EAVE = (7.72, 4.20)
JOINT = (3.50, 5.36)
RIDGE = (0.0, 6.92)
JOINT_FOOT, RIDGE_FOOT = 4.70, 6.06


def to_b(s: float, t: float, h: float) -> Vector:
    """Maps the hall frame to Blender axes, so the glTF's Y-up frame matches the world."""
    return Vector((s, -t, h))


def roof_h(t: float) -> float:
    """Height of the roof's underside `t` metres from the ridge."""
    a = abs(t)
    if a <= JOINT[0]:
        return RIDGE[1] + (JOINT[1] - RIDGE[1]) * a / JOINT[0]
    return JOINT[1] + (EAVE[1] - JOINT[1]) * (a - JOINT[0]) / (EAVE[0] - JOINT[0])


def flight_h(s: float) -> float:
    """Height of both flights `s` metres along the hall."""
    return STREET * min(1.0, max(0.0, (s - FLIGHT_TOP) / (FLIGHT_FOOT - FLIGHT_TOP)))


def new_obj(col: bpy.types.Collection, name: str, bm: bmesh.types.BMesh, mat: bpy.types.Material, uv_scale: float = 1.0, panels: int = 0, keep_uv: bool = False) -> bpy.types.Object | None:
    """Links a mesh with its material; UVs run along the axes in metres times `uv_scale` unless the mesh brings its own."""
    if not bm.faces:
        bm.free()
        return None
    if panels:
        # Open panels have no inside: face them all up (+1) or down (-1).
        bm.normal_update()
        bmesh.ops.reverse_faces(bm, faces=[f for f in bm.faces if f.normal.z * panels < 0])
        bm.normal_update()
    elif not keep_uv:
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if not keep_uv:
        uv_layer = bm.loops.layers.uv.verify()
        for face in bm.faces:
            n = face.normal
            ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
            for loop in face.loops:
                co = loop.vert.co
                if az >= ax and az >= ay:
                    u, v = co.x, co.y
                elif ay >= ax:
                    u, v = co.x, co.z
                else:
                    u, v = co.y, co.z
                loop[uv_layer].uv = (u * uv_scale, v * uv_scale)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    col.objects.link(obj)
    return obj


def add_box(bm: bmesh.types.BMesh, s0: float, s1: float, t0: float, t1: float, h0: float, h1: float) -> None:
    lo, hi = to_b(min(s0, s1), max(t0, t1), min(h0, h1)), to_b(max(s0, s1), min(t0, t1), max(h0, h1))
    size = [max(1e-4, b - a) for a, b in zip(lo, hi)]
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((lo + hi) * 0.5) @ Matrix.Diagonal((*size, 1.0)))


def add_poly(bm: bmesh.types.BMesh, points: list[Vector]) -> bmesh.types.BMFace:
    return bm.faces.new([bm.verts.new(p) for p in points])


def add_prism(bm: bmesh.types.BMesh, ring: list[tuple[float, float]], h0: float, h1: float) -> None:
    """A closed (s, t) outline standing from h0 to h1."""
    low, top = ([bm.verts.new(to_b(s, t, h)) for s, t in ring] for h in (h0, h1))
    bm.faces.new(low)
    bm.faces.new(top)
    for i in range(len(ring)):
        j = (i + 1) % len(ring)
        bm.faces.new((low[i], low[j], top[j], top[i]))


def add_lathe(bm: bmesh.types.BMesh, s: float, t: float, rings: list[tuple[float, float]], sides: int = 16, flute: float = 0.0) -> None:
    """A turned body of (radius, height) rings standing at (s, t), its shaft fluted `flute` metres deep."""
    loops = []
    for radius, h in rings:
        loops.append([bm.verts.new(to_b(s + math.cos(a) * r, t + math.sin(a) * r, h))
                      for k in range(sides) for a, r in ((math.tau * k / sides, radius - (flute if k % 2 else 0.0)),)])
    for low, top in zip(loops, loops[1:]):
        for k in range(sides):
            j = (k + 1) % sides
            bm.faces.new((low[k], low[j], top[j], top[k]))
    bm.faces.new(loops[-1])


class Bars:
    """Thousands of thin members as one mesh. Each keeps its own texture run (along, and across each side) and its own
    strip of the light map, which `station_bake_utils` packs from the `Bar` UVs."""

    def __init__(self) -> None:
        self.verts: list[Vector] = []
        self.faces: list[tuple[int, int, int, int]] = []
        self.uv: list[tuple[float, float]] = []
        self.strip: list[tuple[float, float]] = []
        self.ids: list[int] = []
        self.count = 0

    def add(self, a: Vector, b: Vector, w: float, d: float, caps: bool = False, up: Vector | None = None) -> None:
        """A bar from a to b, `w` wide and `d` deep along `up`."""
        run = b - a
        length = run.length
        if length < 1e-4:
            return
        axis = run / length
        ref = up or (Vector((0, 0, 1)) if abs(axis.z) < 0.9 else Vector((1, 0, 0)))
        x = ref.cross(axis).normalized() * (w * 0.5)
        y = axis.cross(x).normalized() * (d * 0.5)
        base = len(self.verts)
        corners = (x + y, y - x, -x - y, x - y)
        self.verts += [a + c for c in corners] + [b + c for c in corners]
        for k in range(4):
            j = (k + 1) % 4
            self.faces.append((base + k, base + j, base + 4 + j, base + 4 + k))
            self.uv += [(0.0, 0.0), (0.0, 1.0), (length, 1.0), (length, 0.0)]
            self.strip += [(0.0, k), (0.0, k + 1.0), (length, k + 1.0), (length, float(k))]
            self.ids.append(self.count)
        if caps:
            for ring, end in (((3, 2, 1, 0), 0.0), ((4, 5, 6, 7), length)):
                self.faces.append(tuple(base + k for k in ring))
                self.uv += [(0.0, 0.0), (0.0, 1.0), (d, 1.0), (d, 0.0)]
                self.strip += [(end, 0.4), (end, 0.6), (end + 1e-3, 0.6), (end + 1e-3, 0.4)]
                self.ids.append(self.count)
        self.count += 1

    def path(self, points: list[Vector], w: float, d: float) -> None:
        for a, b in zip(points, points[1:]):
            self.add(a, b, w, d)

    def lattice(self, a: Vector, b: Vector, drop: Vector, panels: int, chord: float, web: float) -> None:
        """A flat girder: chords from a to b and `drop` below them, with posts and crossing webs between."""
        self.add(a, b, chord, chord)
        self.add(a + drop, b + drop, chord, chord)
        for k in range(panels):
            p, q = a.lerp(b, k / panels), a.lerp(b, (k + 1) / panels)
            self.add(p, p + drop, web, web)
            self.add(p, q + drop, web, web * 0.6)
            self.add(p + drop, q, web, web * 0.6)
        self.add(b, b + drop, web, web)

    def link(self, col: bpy.types.Collection, name: str, mat: bpy.types.Material) -> bpy.types.Object:
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.verts, [], self.faces)
        for layer, values in (("UVMap", self.uv), ("Bar", self.strip)):
            mesh.uv_layers.new(name=layer).data.foreach_set("uv", np.asarray(values, dtype=np.float32).ravel())
        mesh.attributes.new("bar", "INT", "FACE").data.foreach_set("value", self.ids)
        mesh.materials.append(mat)
        obj = bpy.data.objects.new(name, mesh)
        obj["bars"] = self.count
        col.objects.link(obj)
    
        return obj


def curve(points: list[tuple[float, float]], per: int = 4) -> list[tuple[float, float]]:
    """A smooth line through (t, h) points."""
    out = [points[0]]
    for i in range(len(points) - 1):
        p0, p1, p2, p3 = points[max(0, i - 1)], points[i], points[i + 1], points[min(len(points) - 1, i + 2)]
        for k in range(1, per + 1):
            u = k / per
            out.append(tuple(0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u ** 3)
                             for a, b, c, d in zip(p0, p1, p2, p3)))
    return out
