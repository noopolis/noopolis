"""Place the posed library figures. The lower detail casting also supplies the shadow silhouette."""
from functools import lru_cache
import json
import os
import subprocess
from pathlib import Path
import math
import bpy
import numpy as np
from masonry_mesh import Masonry


FITTED = ("poet", "lyre", "drama", "tablet", "scroll", "panther", "lion", "gable", "french-gable", "german-gable")


@lru_cache(maxsize=1)
def silhouettes():
    script = Path(__file__).resolve().parents[1] / "scripts/stone-people.ts"
    return json.loads(subprocess.check_output(["node", "--conditions=noopolis-source", str(script), "--portico", *FITTED]))


@lru_cache(maxsize=None)
def casting(kind, budget):
    """Use the same pose for the shadow and the nearby cut. Keep an exact foot even after reduction."""
    if kind in FITTED:
        group = silhouettes()[kind]
        points = np.array(group["points"])[:, [2, 0, 1]]
        triangles = np.array(group["faces"]).reshape(-1, 3)
        # Rejoin the seams of the tangent map before reducing the shadow.
        points, back = np.unique(points, axis=0, return_inverse=True)
        triangles = back.ravel()[triangles]
    else:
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
    if kind in FITTED:
        vertices[:, 2] -= vertices[:, 2].min()
        return vertices, normals, faces, 1., np.zeros(3)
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

    def put(self, kind: str, u: float, v: float, h: float, turn: float, tall: float, finish: str = "statue", triangles: int = 340, wide: float = 1.12, deep: float | None = None) -> None:
        m = self.mesh
        m.fresh()
        niche = kind in ("reader", "mantle") and deep is None
        shape = kind
        budget = 2410 if niche and triangles > 1000 else triangles
        points, normals, faces, scale, origin = casting(shape, budget)
        if shape in ("mantle", "reader") and not niche:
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
            if kind in FITTED:
                # The close file is Y up, +Z forward. Store its transform with the silhouette.
                placement = placement[:, [1, 2, 0, 3]]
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
