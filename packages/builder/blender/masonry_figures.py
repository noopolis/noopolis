"""Stone figures for roofs, niches and gables: a few bodies in robes, melted together from simple solids and thinned out.

A figure is one metre tall, stands at the origin and looks along +u.
"""
import math
import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector
from masonry_mesh import Masonry
from masonry_carving import likeness, reclining, robed

# Each limb: from, to, the radius at both ends; (u, v, h) with +v the figure's left.
STANDING = {
    "legs": [((0.00, 0.0, 0.03), (0.0, 0.0, 0.50), 0.125, 0.090), ((0.05, -0.05, 0.02), (0.04, -0.04, 0.46), 0.06, 0.07), ((0, 0, 0), (0, 0, 0.03), 0.13, 0.13)],
    "trunk": [((0.0, 0.0, 0.50), (0.0, 0.0, 0.72), 0.085, 0.092), ((0.0, -0.085, 0.77), (0.0, 0.085, 0.77), 0.045, 0.045), ((0.0, 0.0, 0.78), (0.01, 0.0, 0.87), 0.035, 0.032)],
    "head": [((0.012, 0.0, 0.90), (0.0, 0.0, 0.945), 0.046, 0.052)],
    "cloak": [((-0.05, 0.05, 0.10), (-0.05, 0.05, 0.74), 0.07, 0.05), ((-0.03, -0.09, 0.30), (-0.02, -0.07, 0.72), 0.03, 0.05)],
}
ARMS = {
    "book": [((0.0, 0.105, 0.76), (0.03, 0.14, 0.60), 0.034, 0.030), ((0.03, 0.14, 0.60), (0.12, 0.04, 0.63), 0.030, 0.024), ((0.12, 0.02, 0.60), (0.12, 0.06, 0.70), 0.035, 0.035),
             ((0.0, -0.105, 0.76), (0.0, -0.15, 0.58), 0.034, 0.028), ((0.0, -0.15, 0.58), (0.06, -0.14, 0.44), 0.028, 0.024)],
    "raised": [((0.0, -0.10, 0.77), (0.03, -0.17, 0.88), 0.032, 0.028), ((0.03, -0.17, 0.88), (0.05, -0.15, 1.03), 0.028, 0.022), ((0.05, -0.15, 1.03), (0.02, -0.10, 1.24), 0.018, 0.012),
               ((0.0, 0.105, 0.76), (0.0, 0.15, 0.60), 0.034, 0.028), ((0.0, 0.15, 0.60), (0.08, 0.10, 0.50), 0.028, 0.03)],
}
SEATED = [
    ((-0.12, 0.0, 0.12), (0.06, 0.0, 0.12), 0.24, 0.22), ((0.0, 0.0, 0.0), (0.0, 0.0, 0.05), 0.34, 0.32),
    ((-0.10, 0.0, 0.36), (-0.06, 0.0, 0.66), 0.13, 0.12), ((-0.06, -0.12, 0.72), (-0.06, 0.12, 0.72), 0.065, 0.065), ((-0.05, 0.0, 0.74), (-0.03, 0.0, 0.84), 0.05, 0.05),
    ((-0.02, 0.0, 0.88), (-0.03, 0.0, 0.94), 0.066, 0.072),
    ((-0.08, 0.09, 0.38), (0.20, 0.13, 0.42), 0.095, 0.08), ((0.20, 0.13, 0.42), (0.20, 0.13, 0.05), 0.08, 0.10),
    ((-0.08, -0.09, 0.38), (0.17, -0.14, 0.38), 0.095, 0.08), ((0.17, -0.14, 0.38), (0.24, -0.16, 0.05), 0.08, 0.10),
    ((-0.06, 0.15, 0.71), (0.02, 0.25, 0.55), 0.05, 0.042), ((0.02, 0.25, 0.55), (0.17, 0.22, 0.52), 0.042, 0.035),
    ((-0.06, -0.15, 0.71), (0.04, -0.27, 0.74), 0.05, 0.042), ((0.04, -0.27, 0.74), (0.16, -0.32, 0.82), 0.040, 0.03),
    # A child beside the knee.
    ((0.06, 0.33, 0.03), (0.06, 0.32, 0.34), 0.085, 0.065), ((0.07, 0.31, 0.42), (0.07, 0.31, 0.44), 0.055, 0.055),
]

# Beasts of bronze; one unit is their height with what they carry. The rider sits on a great cat that paces along +u.
def beast(tall: float, back: float) -> list:
    """The body, four legs, tail and head of a cat with its shoulders at `tall`."""
    legs = [((u, v, tall * 0.8), (u + lean, v, 0.03), 0.055, 0.035) for u, v, lean in ((0.26, 0.09, 0.12), (0.26, -0.09, -0.04), (-0.28, 0.09, -0.10), (-0.28, -0.09, 0.08))]
    return legs + [((u, v, 0.02), (u + 0.05, v, 0.02), 0.04, 0.035) for u, v in ((0.38, 0.09), (0.22, -0.09), (-0.38, 0.09), (-0.20, -0.09))] + [
        ((0.26, 0, tall), (-0.02, 0, tall * back), 0.125, 0.10), ((-0.02, 0, tall * back), (-0.30, 0, tall * 0.98), 0.10, 0.11),
        ((0.30, 0, tall * 1.05), (0.46, 0, tall * 1.38), 0.12, 0.10), ((0.48, 0, tall * 1.42), (0.62, 0, tall * 1.36), 0.10, 0.055),
        ((-0.38, 0, tall * 0.95), (-0.52, 0, tall * 0.45), 0.03, 0.025), ((-0.52, 0, tall * 0.45), (-0.60, 0, tall * 0.55), 0.025, 0.03)]
RIDER = beast(0.46, 0.92) + [((-0.04, 0, 0.52), (-0.02, 0, 0.76), 0.075, 0.07), ((-0.02, 0, 0.80), (0.0, 0, 0.86), 0.03, 0.03), ((0.01, 0, 0.92), (0.0, 0, 0.94), 0.05, 0.052),
    ((-0.02, 0.09, 0.52), (0.14, 0.15, 0.42), 0.05, 0.04), ((0.14, 0.15, 0.42), (0.10, 0.15, 0.24), 0.04, 0.03), ((-0.02, -0.09, 0.52), (0.14, -0.15, 0.42), 0.05, 0.04), ((0.14, -0.15, 0.42), (0.10, -0.15, 0.24), 0.04, 0.03),
    ((-0.02, 0.09, 0.75), (0.10, 0.17, 0.66), 0.03, 0.025), ((0.10, 0.17, 0.66), (0.22, 0.10, 0.70), 0.025, 0.02), ((-0.02, -0.09, 0.75), (0.10, -0.16, 0.66), 0.03, 0.025), ((0.10, -0.16, 0.66), (0.22, -0.05, 0.70), 0.025, 0.02)]
CARVINGS = {"reader": robed(-1), "mantle": robed(1), "reaching": reclining(1), "resting": reclining(-1)}
GRIFFIN = beast(0.58, 0.94) + [((0.10, way * 0.10, 0.62), (-0.18, way * 0.22, 1.0 - k * 0.12), 0.05, 0.022) for way in (-1, 1) for k in range(3)]


def limb(bm: bmesh.types.BMesh, a, b, ra: float, rb: float) -> None:
    a, b = Vector(a), Vector(b)
    run = b - a
    turn = run.to_track_quat("Z", "Y").to_matrix().to_4x4() if run.length > 1e-5 else Matrix()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=14, radius1=ra, radius2=rb, depth=max(run.length, 1e-4), matrix=Matrix.Translation((a + b) / 2) @ turn)
    for p, r in ((a, ra), (b, rb)):
        bmesh.ops.create_uvsphere(bm, u_segments=14, v_segments=9, radius=r, matrix=Matrix.Translation(p))


def melted(limbs, triangles: int, folds: float, mantle: int = 0) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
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

    apply("REMESH", mode="VOXEL", voxel_size=0.007 if mantle else 0.012)
    apply("SMOOTH", factor=0.5, iterations=6)
    for v in obj.data.vertices:
        u, w, h = v.co
        if mantle and 0.1 < h < 0.78 and u > 0:
            # Folds hang clear of the legs, then gather diagonally to the high shoulder.
            fold = math.sin(104 * w - 12 * h + 1.5 * math.sin(h * 6))
            sash = math.sin(105 * (h + 0.56 * w * mantle + 2.4 * w * w))
            across = max(0.0, min(1.0, (h - 0.38) * 8))
            v.co.x += 0.013 * (fold * (1 - across) + sash * across) * min(1.0, u * 14)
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


class Figures:
    """Puts figures up; each body is made once."""

    def __init__(self, mesh: Masonry) -> None:
        self.mesh, self.made = mesh, {}

    def body(self, kind: str, triangles: int):
        if (kind, triangles) not in self.made:
            limbs = CARVINGS.get(kind) or {"seated": SEATED, "rider": RIDER, "griffin": GRIFFIN}.get(kind) or [limb for part in STANDING.values() for limb in part] + ARMS[kind]
            self.made[kind, triangles] = melted(limbs, triangles, {"seated": 0.010, "rider": 0.003, "griffin": 0.003}.get(kind, 0.007), {"reader": -1, "mantle": 1}.get(kind, 0))
        return self.made[kind, triangles]

    def put(self, kind: str, u: float, v: float, h: float, turn: float, tall: float, finish: str = "statue", triangles: int = 340, wide: float = 1.12, deep: float | None = None) -> None:
        """Stands a figure `tall` metres high, looking along `turn`, stouter by `wide` and as deep as `deep`."""
        points, normals, tris = self.body(kind, triangles)
        self.mesh.fresh()
        with self.mesh.at(u, v, h, turn, (tall * (deep or wide), tall * wide, tall)):
            self.mesh.add(points, tris, normals, finish)
            if kind in ("reader", "mantle"):
                likeness(self.mesh, kind == "reader", finish)
            if kind == "reader":
                for s in (-1, 1):
                    with self.mesh.at(0.152, -0.034, 0.67, -s * 0.28):
                        self.mesh.box(0, 0.03, min(0, s * 0.088), max(0, s * 0.088), -0.044, 0.056, finish, bottom=True)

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
