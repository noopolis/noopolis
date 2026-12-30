"""Place the posed library figures. The lower detail casting also supplies the shadow silhouette."""
from functools import lru_cache
import os
from pathlib import Path
import math
import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector
from masonry_mesh import Masonry


# Beasts of bronze; one unit is their height with what they carry. The rider sits on a great cat that paces along +u.
def beast(tall: float, back: float) -> list:
    """The body, four legs, tail and head of a cat with its shoulders at `tall`."""
    legs = [((u, v, tall * 0.8), (u + lean, v, 0.03), 0.055, 0.035) for u, v, lean in ((0.26, 0.09, 0.12), (0.26, -0.09, -0.04), (-0.28, 0.09, -0.10), (-0.28, -0.09, 0.08))]
    return legs + [((u, v, 0.02), (u + 0.05, v, 0.02), 0.04, 0.035) for u, v in ((0.38, 0.09), (0.22, -0.09), (-0.38, 0.09), (-0.20, -0.09))] + [
        ((0.26, 0, tall), (-0.02, 0, tall * back), 0.125, 0.10), ((-0.02, 0, tall * back), (-0.30, 0, tall * 0.98), 0.10, 0.11),
        ((0.30, 0, tall * 1.05), (0.46, 0, tall * 1.38), 0.12, 0.10), ((0.48, 0, tall * 1.42), (0.62, 0, tall * 1.36), 0.10, 0.055),
        ((-0.38, 0, tall * 0.95), (-0.52, 0, tall * 0.45), 0.03, 0.025), ((-0.52, 0, tall * 0.45), (-0.60, 0, tall * 0.55), 0.025, 0.03)]
RIDER = beast(0.46, 0.92)
GRIFFIN = beast(0.58, 0.94) + [((0.10, way * 0.10, 0.62), (-0.18, way * 0.22, 1.0 - k * 0.12), 0.05, 0.022) for way in (-1, 1) for k in range(3)]


def limb(bm: bmesh.types.BMesh, a, b, ra: float, rb: float) -> None:
    a, b = Vector(a), Vector(b)
    run = b - a
    turn = run.to_track_quat("Z", "Y").to_matrix().to_4x4() if run.length > 1e-5 else Matrix()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=14, radius1=ra, radius2=rb, depth=max(run.length, 1e-4), matrix=Matrix.Translation((a + b) / 2) @ turn)
    for p, r in ((a, ra), (b, rb)):
        bmesh.ops.create_uvsphere(bm, u_segments=14, v_segments=9, radius=r, matrix=Matrix.Translation(p))


def melted(limbs, triangles: int, folds: float) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """One smooth skin round the limbs with folds in its cloth, thinned to a number of triangles."""
    bm = bmesh.new()
    for a, b, ra, rb in limbs:
        limb(bm, a, b, ra, rb)
    mesh = bpy.data.meshes.new("figure")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("figure", mesh)
    bpy.context.scene.collection.objects.link(obj)

    def apply(kind: str, **settings) -> None:
        modifier = obj.modifiers.new(kind, kind)
        for key, value in settings.items():
            setattr(modifier, key, value)
        shaped = bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        obj.modifiers.clear()
        obj.data = shaped

    apply("REMESH", mode="VOXEL", voxel_size=0.012)
    apply("SMOOTH", factor=0.5, iterations=6)
    for v in obj.data.vertices:
        u, w, h = v.co
        if h < 0.72:
            q, r = math.atan2(w, u), math.hypot(u, w)
            if r > 1e-4:
                push = folds * (math.sin(q * 9 + h * 4.0) + 0.5 * math.sin(q * 17 - h * 7.0)) * min(1.0, (0.72 - h) * 4)
                v.co.x += push * u / r
                v.co.y += push * w / r
    for v in obj.data.vertices:
        v.co.z = max(v.co.z, 0.0)
    apply("DECIMATE", ratio=triangles / max(1, sum(len(p.vertices) - 2 for p in obj.data.polygons)))
    apply("TRIANGULATE")
    data = obj.data
    points = np.array([v.co[:] for v in data.vertices])
    tris = np.array([p.vertices[:] for p in data.polygons])
    bpy.data.objects.remove(obj)
    flat = np.cross(points[tris[:, 1]] - points[tris[:, 0]], points[tris[:, 2]] - points[tris[:, 0]])
    normals = np.zeros_like(points)
    for k in range(3):
        np.add.at(normals, tris[:, k], flat)
    return points, normals, tris


@lru_cache(maxsize=None)
def casting(kind, budget):
    """Use the same pose for the shadow and the nearby cut. Keep an exact foot even after reduction."""
    source = Path(os.environ.get("STONE_CASTS", "/tmp/stone-casts")) / (kind + ".npz")
    with np.load(source) as item:
        points, triangles = item["p"], item["faces"]
    low = bpy.data.meshes.new("cast")
    low.from_pydata(points.tolist(), [], triangles.tolist())
    obj = bpy.data.objects.new("cast", low)
    bpy.context.scene.collection.objects.link(obj)
    if budget < len(triangles):
        reduce = obj.modifiers.new("cast", "DECIMATE")
        reduce.ratio = budget / len(triangles)
        reduce.use_collapse_triangulate = True
    cut = obj.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
    vertices = np.array([v.co[:] for v in cut.vertices])
    normals = np.array([v.normal[:] for v in cut.vertices])
    faces = np.array([p.vertices[:] for p in cut.polygons])
    bpy.data.objects.remove(obj)
    bpy.data.meshes.remove(low)
    # A raised arm crosses the head. All other heights refer to the top of the hair.
    height = 1.24 if kind == "raised" else 1.
    scale = height / np.ptp(points[:, 2])
    if kind in ("reader", "mantle"):
        origin = np.array((points[:, 0].min(), 0, points[:, 2].min()))
    else:
        origin = np.array((0, 0, points[:, 2].min()))
    vertices = (vertices - origin) * scale
    vertices[:, 2] -= vertices[:, 2].min()
    if kind in ("reader", "mantle"):
        vertices[:, 0] -= vertices[:, 0].min()
    return vertices, normals, faces, scale, origin


class Figures:
    """The cut in each room uses that room's placement and finish, even if the body is shared."""

    def __init__(self, mesh: Masonry) -> None:
        self.mesh = mesh
        self.beasts = {}

    def put(self, kind: str, u: float, v: float, h: float, turn: float, tall: float, finish: str = "statue", triangles: int = 340, wide: float = 1.12, deep: float | None = None) -> None:
        m = self.mesh
        m.fresh()
        if kind in ("rider", "griffin"):
            if (kind, triangles) not in self.beasts:
                self.beasts[kind, triangles] = melted(RIDER if kind == "rider" else GRIFFIN, triangles if kind == "griffin" else 590, .003)
            p, n, f = self.beasts[kind, triangles]
            with m.at(u, v, h, turn, (tall * wide, tall * wide, tall)):
                m.add(p, f, n, finish)
                if kind == "rider":
                    self.put("mounted", -.055, 0, .185, 0., .81, finish, 280, 1.15)
            return
        niche = kind in ("reader", "mantle") and deep is None
        shape = {"mounted": "rider"}.get(kind, kind)
        budget = 2410 if niche else triangles
        points, normals, faces, scale, origin = casting(shape, budget)
        if shape == "mantle" and not niche:
            points = points.copy()
            points[:, 0] += origin[0] * scale
            origin = origin.copy()
            origin[0] = 0
        if niche:
            deep = .93
        with m.at(u, v, h, turn, (tall * (deep or wide), tall * wide, tall)):
            first = m.count
            m.add(points, faces, normals, finish)
            placement = np.column_stack((m.turn * scale, m.move - m.turn @ (origin * scale)))
            m.casts.append((first, m.count, shape, placement.round(6).ravel().tolist()))

    def relief(self, side, s0: float, s1: float, h0: float, apex: float) -> None:
        """A scene in a gable: flat figures as tall as the slope lets them."""
        mid, half = (s0 + s1) / 2, (s1 - s0) / 2
        turn = math.atan2(side.out[1], side.out[0])
        for k, (at, kind) in enumerate(((0.0, "raised"), (-0.13, "book"), (0.14, "book"), (0.27, "seated"), (-0.28, "seated"), (-0.42, "book"), (0.43, "seated"), (0.56, "seated"), (-0.56, "seated"))):
            room = (apex - h0) * (1 - abs(at)) - 0.95
            tall = min(room * 0.92, 2.9) / (1.24 if kind == "raised" else 1.0)
            if tall > 0.5:
                u, v, _ = side.point(mid + at * half, 0, 0.02)
                self.put(kind, u, v, h0 + 0.12, turn + (0.5 if k % 2 else -0.4), tall, "relief", 180, 1.2, 0.42)
