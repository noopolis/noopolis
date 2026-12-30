"""The outside of the plenary hall (blender -b --factory-startup --python build_hall_outside.py).

Outlines and roofs come from the city map and the public air picture: a foyer with glass doors on its paved terrace, a
flat roof with a parapet all round, the big hipped tile roof with its small lantern, and the square arrival canopy.
Walls, trim, tiles and doors are those of the lodges. Metres from the origin of the court (x right, y away).
"""
from __future__ import annotations

import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Vector

THIS_DIR = os.path.dirname(os.path.abspath(__file__))
if THIS_DIR not in sys.path:
    sys.path.insert(0, THIS_DIR)

import build_court_lodges as kit
from build_court_lodges import FLOOR, LAMP, RECESS, STUCCO, TILE, TRIM, Side, _box, _chair, _room, _roof_face
from classical_parts import _lathe_bm

DECK = len(kit.NAMES)
kit.PLAIN["Lodge_RoofDeck"] = ((0.36, 0.35, 0.33), 0.92, 0.0, 0.0)
kit.PLAIN["Lodge_Plant"] = ((0.55, 0.56, 0.56), 0.55, 0.2, 0.0)
kit.NAMES += ["Lodge_RoofDeck", "Lodge_Plant"]
PLANT = DECK + 1

FOYER = [(29.5, -181.9), (29.5, -170.4), (93.6, -170.4), (93.6, -181.9)]
MAIN = [(25.2, -188.2), (29.8, -188.2), (29.8, -181.0), (91.7, -181.0), (91.9, -185.0), (109.7, -185.3), (112.1, -240.2),
        (103.9, -240.2), (103.9, -253.9), (11.0, -254.2), (10.8, -203.5), (10.8, -188.2)]
ROOF, RIDGE = (28.3, -225.6, 95.8, -185.5), ((49.7, -205.6), (74.6, -205.6))
CANOPY = (111.4, -191.5, 127.2, -172.6)
FOYER_HIGH, MAIN_HIGH, ROOF_FOOT, RIDGE_HIGH = 6.6, 8.2, 9.3, 15.7


def _ring(points: list[tuple[float, float]]) -> list[Vector]:
    ring = [Vector((x, y, 0.0)) for x, y in points]
    if sum(a.x * b.y - b.x * a.y for a, b in zip(ring, ring[1:] + ring[:1])) < 0:
        ring.reverse()
    return ring


def _flat(bm: bmesh.types.BMesh, ring: list[Vector], z: float, mat: int) -> None:
    f = bm.faces.new([bm.verts.new((p.x, p.y, z)) for p in ring])
    f.material_index = mat
    f.normal_update()
    if f.normal.z < 0:
        f.normal_flip()


def _wall(side: Side, high: float, rng: random.Random, glazed: bool) -> None:
    """One side: a stone foot, pilasters, tall glass doors or framed blind panels between them, cornice and parapet."""
    bm, rooms, length = bmesh.new(), bmesh.new(), side.length
    top = high - 0.95
    for d, z in (((-0.10, 0.30), (0.0, 0.55)), ((-0.16, 0.30), (top - 0.42, top - 0.30)), ((-0.26, 0.30), (top - 0.30, top - 0.12)),
                 ((-0.42, 0.30), (top - 0.12, top)), ((-0.14, 0.30), (high - 0.16, high))):
        if not (glazed and z[0] == 0.0):
            _box(bm, (d[0], length - d[0]) if length > 4 else (0.0, length), d, z, TRIM)
    _box(bm, (0.0, length), (-0.04, 0.24), (top, high - 0.16), STUCCO)
    count = max(1, round(length / (4.6 if glazed else 5.6)))
    step = length / count
    for i in range(count + 1):
        a = min(max(i * step, 0.36), length - 0.36)
        _box(bm, (a - 0.36, a + 0.36), (-0.17, 0.10), (0.0, 0.50), TRIM, 0.02)
        _box(bm, (a - 0.29, a + 0.29), (-0.11, 0.10), (0.50, top - 0.72), TRIM)
        _box(bm, (a - 0.35, a + 0.35), (-0.18, 0.10), (top - 0.72, top - 0.42), TRIM, 0.02)
        if glazed and 0 < i < count:
            _box(bm, (a - 0.09, a + 0.09), (-0.30, -0.11), (2.35, 2.80), LAMP)
    for i in range(count):
        a0, a1 = i * step, (i + 1) * step
        if length < 4:
            _box(bm, (a0, a1), (0.0, 0.30), (0.0, top), STUCCO)
            continue
        if glazed:
            w0, w1, z0, z1 = a0 + 0.72, a1 - 0.72, 0.06, 4.15
        else:
            w0, w1, z0, z1 = a0 + 1.35, a1 - 1.35, 1.15, 5.35
        for a, z in (((a0, w0), (0.0, top)), ((w1, a1), (0.0, top)), ((w0, w1), (z1 + 0.09, top)), ((w0, w1), (0.0, z0))):
            _box(bm, a, (0.0, 0.30), z, STUCCO)
        # A flat white surround with a small ledge over it
        for a, z in (((w0 - 0.22, w0), (z0, z1 + 0.30)), ((w1, w1 + 0.22), (z0, z1 + 0.30)), ((w0, w1), (z1 + 0.09, z1 + 0.30))):
            _box(bm, a, (-0.05, 0.05), z, TRIM)
        _box(bm, (w0 - 0.32, w1 + 0.32), (-0.16, 0.05), (z1 + 0.30, z1 + 0.42), TRIM)
        if glazed or i % 2 == 0:
            _room(rooms, rng, w0 + 0.09, w1 - 0.09, z0, z1 - z0, 4 if glazed else 2, deep=3.2 if glazed else 0.9)
            for bar in ((2.45,) if glazed else (2.50, 3.90)):
                _box(rooms, (w0, w1), (RECESS - 0.03, RECESS + 0.09), (bar, bar + 0.09), kit.FRAME)
        else:
            _box(bm, (w0, w1), (0.12, 0.30), (z0, z1 + 0.09), STUCCO)
    bmesh.ops.translate(rooms, verts=rooms.verts, vec=(0.0, 0.16 - RECESS, 0.0))
    side.add(rooms)
    side.add(bm)


def _hip(bm: bmesh.types.BMesh, rect: tuple[float, float, float, float], ridge, foot: float, high: float, over: float = 0.9) -> None:
    x0, y0, x1, y1 = rect[0] - over, rect[1] - over, rect[2] + over, rect[3] + over
    c = [Vector(p) for p in ((x0, y0, foot), (x1, y0, foot), (x1, y1, foot), (x0, y1, foot))]
    a, b = (Vector((*p, high)) for p in ridge)
    for face in ([c[0], c[1], b, a], [c[2], c[3], a, b], [c[1], c[2], b], [c[3], c[0], a]):
        _roof_face(bm, face)
    low = [p - Vector((0, 0, 0.26)) for p in c]
    for i in range(4):
        _roof_face(bm, [low[i], low[(i + 1) % 4], c[(i + 1) % 4], c[i]], TRIM)
    _roof_face(bm, list(reversed(low)), TRIM)
    for p, q in ((c[0], a), (c[3], a), (c[1], b), (c[2], b), *([(a, b)] if (a - b).length > 0.1 else [])):
        run = q - p
        turn = Vector((0, 0, 1)).rotation_difference(run.normalized()).to_matrix().to_4x4()
        turn.translation = (p + q) / 2 + Vector((0, 0, 0.03))
        made = bmesh.ops.create_cone(bm, cap_ends=True, segments=8, radius1=0.15, radius2=0.15, depth=run.length, matrix=turn)
        for f in {f for v in made["verts"] for f in v.link_faces}:
            f.material_index, f.smooth = TILE, True


def _merge(bm: bmesh.types.BMesh, part: bmesh.types.BMesh, x: float, y: float) -> None:
    bmesh.ops.translate(part, verts=part.verts, vec=(x, y, 0.0))
    mesh = bpy.data.meshes.new("part")
    part.to_mesh(mesh)
    part.free()
    bm.from_mesh(mesh)
    bpy.data.meshes.remove(mesh)


def _column(bm: bmesh.types.BMesh, x: float, y: float, high: float) -> None:
    _box(bm, (x - 0.42, x + 0.42), (y - 0.42, y + 0.42), (0.0, 0.55), TRIM, 0.02)
    shaft = bmesh.new()
    _lathe_bm(shaft, [(0.37, 0.55), (0.37, 0.65), (0.31, 0.74), (0.28, high - 0.62), (0.32, high - 0.56), (0.29, high - 0.50), (0.38, high - 0.26)], sides=20, mat_idx=TRIM)
    _merge(bm, shaft, x, y)
    _box(bm, (x - 0.44, x + 0.44), (y - 0.44, y + 0.44), (high - 0.26, high), TRIM)


def _canopy(bm: bmesh.types.BMesh) -> None:
    """The square drive-under roof: a pair of columns at each corner, one between, beams, a flat ceiling with lamps."""
    x0, y0, x1, y1 = CANOPY
    high, xs, ys = 4.7, (x0 + 0.6, (x0 + x1) / 2, x1 - 0.6), (y0 + 0.6, (y0 + y1) / 2, y1 - 0.6)
    for i, x in enumerate(xs):
        for j, y in enumerate(ys):
            if (i, j) != (1, 1) and i != 1:
                _column(bm, x, y, high)
                if j != 1:
                    _column(bm, x, y + (1.35 if j == 0 else -1.35), high)
    for y in (ys[0], ys[2]):
        _box(bm, (x0, x1), (y - 0.45, y + 0.45), (high, high + 0.85), TRIM)
    for x in (xs[0], xs[2]):
        _box(bm, (x - 0.45, x + 0.45), (y0, y1), (high, high + 0.85), TRIM)
    _box(bm, (x0 + 0.5, x1 - 0.5), (y0 + 0.5, y1 - 0.5), (high + 0.35, high + 0.45), STUCCO)
    for x in (x0 + 4.2, x1 - 4.2):
        for y in (y0 + 4.5, (y0 + y1) / 2, y1 - 4.5):
            _box(bm, (x - 0.16, x + 0.16), (y - 0.16, y + 0.16), (high + 0.32, high + 0.35), LAMP)
    _hip(bm, CANOPY, (((x0 + x1) / 2, (y0 + y1) / 2 - 1.5), ((x0 + x1) / 2, (y0 + y1) / 2 + 1.5)), high + 1.05, 8.4, 0.7)
    # The covered way from the drive to the foyer doors
    _box(bm, (92.0, x0), (-184.6, -176.6), (4.55, 5.05), TRIM)
    _box(bm, (92.0, x0), (-184.6, -176.6), (0.0, 0.06), FLOOR)
    for x in (95.6, 101.0, 106.4):
        for y in (-184.1, -177.1):
            _column(bm, x, y, 4.55)


def build_hall(name: str, _outline, mats: list[bpy.types.Material], seed: int) -> bpy.types.Object:
    bm, rng = bmesh.new(), random.Random(seed)
    for points, high in ((FOYER, FOYER_HIGH), (MAIN, MAIN_HIGH)):
        ring = _ring(points)
        for a, b in zip(ring, ring[1:] + ring[:1]):
            hidden = points is FOYER and abs(a.y - b.y) < 0.1 and a.y < -175 or points is MAIN and abs(a.y - b.y) < 0.1 and abs(a.y + 181.0) < 0.1
            if not hidden:
                _wall(Side(bm, a, b), high, rng, glazed=points is FOYER)
        _flat(bm, ring, high - 0.55, DECK)
    # The wall over the foyer's roof, under the eaves of the big one
    x0, y0, x1, y1 = ROOF
    _box(bm, (29.8, 91.7), (-181.3, -181.0), (FOYER_HIGH - 0.6, MAIN_HIGH), STUCCO)
    _box(bm, (29.6, 91.9), (-181.4, -180.8), (MAIN_HIGH - 0.16, MAIN_HIGH), TRIM)
    _box(bm, (x0, x1), (y0, y1), (MAIN_HIGH - 0.6, ROOF_FOOT - 0.2), STUCCO)
    _hip(bm, ROOF, RIDGE, ROOF_FOOT, RIDGE_HIGH)
    lantern = bmesh.new()
    _lathe_bm(lantern, [(1.75, 14.4), (1.75, 16.3), (2.05, 16.4), (2.05, 16.6), (0.12, 18.1), (0.05, 18.9)], sides=8, mat_idx=TRIM)
    _merge(bm, lantern, 62.9, -202.4)
    # Air machines on the flat roof along the south side
    for k in range(11):
        x = 27.0 + k * 6.4 + 1.1 * math.sin(k * 5.1)
        _box(bm, (x - 1.1, x + 1.1), (-231.6, -229.4), (MAIN_HIGH - 0.55, MAIN_HIGH + 0.85 + 0.2 * (k % 3)), PLANT)
    # Terrace before the foyer: paved, a low wall with a gap at the middle, chairs
    _box(bm, (29.5, 93.6), (-170.4, -161.6), (0.0, 0.06), FLOOR)
    for a in ((29.5, 57.4), (65.6, 93.6)):
        _box(bm, a, (-161.9, -161.6), (0.0, 0.62), STUCCO)
        _box(bm, (a[0] - 0.08, a[1] + 0.08), (-162.0, -161.5), (0.62, 0.74), TRIM)
    for x in (57.4, 65.6):
        _box(bm, (x - 0.4, x + 0.4), (-162.15, -161.35), (0.0, 1.05), TRIM, 0.03)
    chairs = bmesh.new()
    for k in range(12):
        x = 33.5 + k * 5.05
        if abs(x - 61.5) > 5:
            _chair(chairs, x - 0.7, -165.6)
            _chair(chairs, x + 0.7, -165.6)
    bmesh.ops.translate(chairs, verts=chairs.verts, vec=(0.0, 0.0, -0.09))
    _merge(bm, chairs, 0.0, 0.0)
    _canopy(bm)
    bm.normal_update()
    kit._surface_uv(bm)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for mat in mats:
        mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


if __name__ == "__main__":
    kit.main("venue-hall-outside", {"Hall": []}, "hall_outside_lm_gi", (1.0, 0.35), build_hall)
