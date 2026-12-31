"""Builds the stone landmarks of the Gendarmenmarkt: one GLB each, one mesh each, no pictures.

COLOR_0 holds, for each corner, the finish by its number, the open sky it sees, and a seed for the tone of its stone.
"""
import json
import math
import os
import struct
import sys
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gendarmenmarkt_dome import FRENCH, GERMAN, build_tower
from gendarmenmarkt_theatre import build_theatre
from masonry_figures import Figures
from masonry_mesh import Masonry

OUT = os.environ.get("GENDARMENMARKT_OUT", "/tmp/gendarmenmarkt")
RAYS, REACH = int(os.environ.get("GENDARMENMARKT_RAYS", "48")), 14.0


def open_sky(points: np.ndarray, normals: np.ndarray, triangles: np.ndarray) -> np.ndarray:
    """The share of the light from all round that reaches each corner past the building itself and the ground. It is taken
    a little inside the faces round the corner, and not where another part covers the face."""
    tree = BVHTree.FromPolygons(points.tolist(), triangles.tolist(), epsilon=0.0)
    k = np.arange(RAYS) + 0.5
    up, turn = np.sqrt(1 - k / RAYS), k * math.pi * (3 - math.sqrt(5))
    flat = np.sqrt(1 - up * up)
    local = np.column_stack((flat * np.cos(turn), flat * np.sin(turn), up))

    def light(p: np.ndarray, n: np.ndarray) -> float | None:
        side = np.cross(n, (0, 0, 1) if abs(n[2]) < 0.9 else (1, 0, 0))
        side /= np.linalg.norm(side)
        start, total, behind = Vector(p + n * 0.03), 0.0, 0
        for ray in local @ np.array((side, np.cross(n, side), n)):
            ray = Vector(ray)
            hit = tree.ray_cast(start, ray, REACH)
            if hit[0] is None:
                # Cloud cover is brightest overhead. A downward ray sees light returned by paving.
                total += 0.68 + 0.32 * ray.z if ray.z > 0 else 0.29
                continue
            behind += hit[1].dot(ray) > 0
            # Lit treads return more than soffits. A tight crevice sees little of either.
            gap = hit[3]
            bounce = 0.045 + 0.21 * max(0.0, hit[1].z)
            total += bounce * gap / (gap + 0.7) + 0.11 * gap / REACH
        return None if behind > RAYS * 0.3 else min(1.0, total / RAYS / 0.71)

    _, group = np.unique(np.column_stack((np.round(points * 200), np.round(normals * 10))).astype(np.int64), axis=0, return_inverse=True)
    group = group.ravel()
    sums, weights = np.zeros(group.max() + 1), np.zeros(group.max() + 1)
    for tri in triangles:
        p, n = points[tri], normals[tri]
        size = max(np.linalg.norm(p[0] - p[1]), np.linalg.norm(p[1] - p[2]), np.linalg.norm(p[2] - p[0]))
        middle, facing = p.mean(axis=0), n.mean(axis=0)
        facing /= max(np.linalg.norm(facing), 1e-9)
        samples = [(slice(None), light(middle, facing), 0.25 if size > 0.4 else 1.0)]
        if size > 0.4:
            samples += [(k, light(p[k] * 0.91 + middle * 0.09, n[k]), 1.0) for k in range(3)]
        for at, value, weight in samples:
            if value is not None:
                np.add.at(sums, group[tri[at]], value * weight)
                np.add.at(weights, group[tri[at]], weight)
    return np.where(weights > 0, sums / np.maximum(weights, 1e-9), 0.3)[group]


def thin_faces(points: np.ndarray, triangles: np.ndarray, share: np.ndarray) -> np.ndarray:
    """A face thinner than a hand is less than a pixel wide from the street, where full shade shows as black dashes: it
    takes the light of the broad faces round it. Zero for the corners of every other face."""
    p, q, r = (points[triangles[:, k]] for k in range(3))
    longest = np.max([np.linalg.norm(q - p, axis=1), np.linalg.norm(r - q, axis=1), np.linalg.norm(p - r, axis=1)], axis=0)
    slim = np.linalg.norm(np.cross(q - p, r - p), axis=1) < 0.13 * longest
    thin, broad = np.unique(triangles[slim & (longest > 0.5)]), np.unique(triangles[~slim])
    tree = KDTree(len(broad))
    for k in broad:
        tree.insert(points[k], int(k))
    tree.balance()
    out = np.zeros(len(points))
    for k in thin:
        near = [share[i] for _, i, _ in tree.find_n(points[k], 6)]
        out[k] = float(np.mean(near))
    return out


def write(path: str, name: str, mesh: Masonry, light: dict) -> None:
    points, normals, finish, seed, triangles = mesh.arrays()
    p, q, r = (points[triangles[:, k]] for k in range(3))
    triangles = triangles[np.linalg.norm(np.cross(q - p, r - p), axis=1) > 1e-6]
    share = open_sky(points, normals, triangles)
    share = np.maximum(share, 0.72 * thin_faces(points, triangles, share))
    # Alpha holds the index into the list of poses. A plain block is never replaced.
    pose = np.full(len(seed), 255, np.uint8)
    for k, (start, stop, _, _) in enumerate(mesh.casts):
        pose[start:stop] = k
    light = {**light, "casts": [[name, *matrix] for _, _, name, matrix in mesh.casts]}
    colour = np.column_stack((finish, np.round(share * 255), seed, pose)).astype(np.uint8)
    # Corners that are the same in all they hold are one.
    data = np.column_stack((np.round(points * 2048), np.round(normals * 127), colour)).astype(np.int64)
    _, first, back = np.unique(data, axis=0, return_index=True, return_inverse=True)
    order = np.argsort(first)
    place = np.empty(len(order), int)
    place[order] = np.arange(len(order))
    triangles = place[back.ravel()][triangles]
    points, normals, colour = (a[first[order]] for a in (points, normals, colour))
    turned = lambda a: np.column_stack((a[:, 0], a[:, 2], -a[:, 1])).astype("<f4")
    position, normal = turned(points), turned(normals)
    blobs = [position.tobytes(), normal.tobytes(), colour.tobytes(), triangles.astype("<u4").tobytes()]
    views, at = [], 0
    for k, blob in enumerate(blobs):
        views.append({"buffer": 0, "byteOffset": at, "byteLength": len(blob), "target": 34963 if k == 3 else 34962})
        at += len(blob)
    count = len(position)
    doc = {
        "asset": {"version": "2.0", "generator": "noopolis blender/build_gendarmenmarkt.py"}, "scene": 0,
        "scenes": [{"nodes": [0]}], "nodes": [{"name": f"Stone_{name}", "mesh": 0, "extras": light}], "materials": [{"name": "Stone"}],
        "meshes": [{"name": name, "primitives": [{"attributes": {"POSITION": 0, "NORMAL": 1, "COLOR_0": 2}, "indices": 3, "material": 0}]}],
        "accessors": [
            {"bufferView": 0, "componentType": 5126, "count": count, "type": "VEC3", "min": position.min(0).tolist(), "max": position.max(0).tolist()},
            {"bufferView": 1, "componentType": 5126, "count": count, "type": "VEC3"},
            {"bufferView": 2, "componentType": 5121, "normalized": True, "count": count, "type": "VEC4"},
            {"bufferView": 3, "componentType": 5125, "count": triangles.size, "type": "SCALAR"}],
        "bufferViews": views, "buffers": [{"byteLength": at}],
    }
    text = json.dumps(doc, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    body = b"".join(blobs)
    with open(path, "wb") as out:
        out.write(struct.pack("<III", 0x46546C67, 2, 28 + len(text) + len(body)) + struct.pack("<II", len(text), 0x4E4F534A) + text + struct.pack("<II", len(body), 0x004E4942) + body)
    print(f"{name}: {len(triangles)} triangles, {count} corners, {os.path.getsize(path) / 1e6:.2f} MB before packing")


# Each building, the tone of its stone and the bands its floodlights reach after dusk: foot, top, strength, how fast the
# light thins out.
TOWER = {"tint": [0.94, 0.99, 1.075], "flood": [[0.0, 26.4, 1.40, 0.048], [26.4, 41.5, 1.89, 0.034], [41.6, 48.5, 1.11, 0.10], [49.0, 67.0, 0.12, 0.05]]}
THEATRE = {"tint": [0.87, 0.846, 0.83], "flood": [[4.5, 22.9, 2.24, 0.026], [23.0, 32.6, 1.94, 0.026], [0.0, 4.5, 0.57, 0.095]]}
BUILDINGS = {
    "franzoesischer-dom": (lambda m, f: build_tower(m, f, FRENCH), TOWER),
    "deutscher-dom": (lambda m, f: build_tower(m, f, GERMAN), TOWER),
    "konzerthaus": (build_theatre, THEATRE),
}


def main() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    os.makedirs(OUT, exist_ok=True)
    asked = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    for name, (build, light) in BUILDINGS.items():
        if asked and name not in asked:
            continue
        mesh = Masonry()
        build(mesh, Figures(mesh))
        write(os.path.join(OUT, f"{name}-raw.glb"), name, mesh, light)


if __name__ == "__main__":
    main()
