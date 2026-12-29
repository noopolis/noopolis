"""Hotel front at the arrival drive (blender -b --factory-startup --python build_arrival_houses.py).

Valet house, connecting passage, wide tiled canopy, coral stone hall, long wing with its round bay, glass pavilion and
the golf shop on the right. Places and heights are read from one solved picture: `at` turns a picture column and a
distance into a place on the ground, `up` a picture row into a height. Metres, x east, y north.
"""
from __future__ import annotations

import json
import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector

THIS_DIR = os.path.dirname(os.path.abspath(__file__))
if THIS_DIR not in sys.path:
    sys.path.insert(0, THIS_DIR)

from arrival_house_kit import (CORAL, CURTAIN, DARK, EAVE, FLOOR, FOOT, FRAME, GROUND, House, IRON, LAMPS, PANE, POINT, POST, SOFFIT, STUCCO, STUCCO_GABLE, STUCCO_SHOP, STUCCO_WING, TILE, TRIM, WOOD, YAW, at,
                               face_outward, materials, surface_uv, up)
from build_welcome_front import PARTS_ROOT, TEX_CACHE
from glb_precision import keep_fine_positions

PART_ID = "doral-arrival-houses"
PART_DIR = os.path.join(PARTS_ROOT, PART_ID)


def valet_house(bm: bmesh.types.BMesh) -> None:
    h = House(bm, at(55, 64.0), at(235, 71.0))
    eave, ridge = up(197, 64.0), up(187, 71.5)
    wide = h.length
    h.roof((0.0, wide), (0.0, 10.5), (wide * 0.36, wide * 0.62), 5.2, eave, ridge, 0.50)
    wall, top = 1.25, eave - 0.54
    h.box((h.a(80, 1.6), wide - 1.0), (wall + 0.35, 4.6), (FOOT, top), STUCCO)
    h.shrubs((-0.6, h.a(74, 5.0)), (4.4, 5.6), 3.0)
    p0, p1 = h.a(95, wall), h.a(186, wall)
    h.box((p0, p1), (wall, wall + 0.40), (FOOT, top - 0.10), STUCCO, 0.03)
    for u in (74, 207):
        x = h.a(u, 0.9)
        h.box((x - 0.29, x + 0.29), (0.61, 1.19), (FOOT, top - 0.75), TRIM, 0.04)
        for k, grow in enumerate((0.34, 0.41, 0.50)):
            h.box((x - grow, x + grow), (0.9 - grow, 0.9 + grow), (top - 0.75 + k * 0.25, top - 0.50 + k * 0.25), TRIM, 0.04)
    for u in (105.5, 177):
        h.lantern(h.a(u, wall), wall, up(231, 66.5), 1.5)
    # Round coat of arms of plaster between the lanterns
    cx, cz = h.a(142, wall), up(228, 67.0)
    for k in range(22):
        t = k * math.tau / 22
        r = 0.56 if k % 2 else 0.64
        x, z = cx + r * math.cos(t), cz + r * math.sin(t) * 1.05
        h.box((x - 0.10, x + 0.10), (wall - 0.08, wall + 0.01), (z - 0.10, z + 0.10), TRIM, 0.03)
    h.box((cx - 0.26, cx + 0.26), (wall - 0.06, wall + 0.01), (cz - 0.34, cz + 0.32), TRIM, 0.05)
    h.shrubs((h.a(80, 0.5), h.a(203, 0.5)), (0.0, 0.9), up(278, 67.0))
    h.done()
    # Passage to the main house: white beam over a deep dark drive, small tiled roof in front of the stone hall behind it
    p = House(bm, at(206, 79.0), at(268, 79.0))
    wide, beam = p.length, up(225, 79.0)
    p.box((-1.5, wide), (0.0, 0.7), (beam, up(218, 79.0)), TRIM, 0.03)
    p.box((-1.5, wide), (0.7, 3.2), (beam, up(219, 79.0)), SOFFIT)
    p.box((-3.0, wide), (3.0, 3.2), (FOOT, beam), DARK)
    p.box((p.a(254), wide), (0.05, 0.7), (FOOT, beam), STUCCO)
    p.done()
    s = House(bm, at(158, 80.5), at(229, 80.5))
    s.roof((0.0, s.length), (0.0, 5.0), (s.length * 0.35, s.length * 0.66), 2.6, up(177.5, 80.5), up(168, 83.0), 0.35)
    s.box((0.5, s.length - 0.5), (0.7, 4.4), (up(221, 80.5), up(177.5, 80.5) - 0.38), STUCCO)
    s.done()


def coral_hall(bm: bmesh.types.BMesh) -> None:
    h = House(bm, at(243, 85.0), at(690, 119.7))
    top, wide = up(137, 85.0), h.length
    h.box((0.15, wide), (0.15, 19.5), (FOOT, top), CORAL)
    h.rubble([(0.0, 0.0), (wide, 0.0)], (6.0, top))
    h.rubble([(0.0, 19.5), (0.0, 0.0)], (6.0, top))
    h.box((-0.12, wide + 0.12), (-0.12, 19.62), (top, top + 0.28), TRIM, 0.03)
    a0, a1 = h.a(427, 6.0), h.a(482, 6.0)
    h.box((a0, a1), (6.0, 11.0), (top + 0.2, up(141, 107.0)), STUCCO)
    for u in (435, 458):
        x = h.a(u, 7.0)
        for grow, z0, z1 in ((0.62, 141, 126), (0.80, 134, 131), (0.80, 126, 123)):
            h.box((x - grow, x + grow), (7.6 - grow, 7.6 + grow), (up(z0, 107.0) - 0.05, up(z1, 107.0)), STUCCO)
    h.done()


def canopy(bm: bmesh.types.BMesh) -> None:
    near = at(362, 60.0)
    h = House(bm, near, near + (at(645, 69.5) - near).normalized() * 19.6)
    eave, ridge, deep, wide = up(189, 60.0), up(178, 70.5), 17.5, h.length
    h.roof((0.0, wide), (0.0, deep), (6.0, wide - 6.0), deep / 2, eave, ridge, 0.55, EAVE)
    top = eave - 0.60
    for a in (1.0, 4.4, 9.6, 14.6, wide - 1.0):
        h.column(a, 1.0, top, 0.27, mat=POST)
        h.column(a, deep - 1.2, top, 0.27, mat=POST)
    for a in (1.0, wide - 1.0):
        h.column(a, 6.4, top, 0.27, mat=POST)
        h.column(a, 11.6, top, 0.27, mat=POST)
    for k in range(5):
        for d in (2.4, 6.6, 10.8, 15.0):
            x = 2.2 + k * (wide - 4.4) / 4
            h.box((x - 0.09, x + 0.09), (d - 0.09, d + 0.09), (top - 0.03, top + 0.01), POINT)
    # Paved floor under it, level with the drive in front
    h.box((0.5, 29.5), (0.6, deep + 1.7), (FOOT, GROUND + 0.01), FLOOR)
    # Entrance hall behind it: brown wood and glass doors in the shade, two rows of small lanterns
    back, low = deep + 1.6, eave - 0.35
    a0, a1 = h.a(262, back), wide + 7.0
    h.roof((a0 - 0.6, a1 + 1.0), (back - 1.0, back + 15.0), (a0 + 7.0, a1 - 7.0), back + 7.0, low, low + 0.9, 0.5)
    h.box((a0, 0.6), (back, back + 1.2), (FOOT, low - 0.52), STUCCO)
    h.box((0.6, a1), (back, back + 13.6), (FOOT, low - 0.52), STUCCO)
    h.box((0.6, wide - 0.6), (back - 0.12, back + 0.02), (FOOT, low - 0.60), WOOD)
    for k in range(6):
        x = 1.6 + k * (wide - 5.4) / 5
        h.window((x, x + 2.2), back - 0.16, (GROUND + 0.1, 3.5), 2, 2, frame=WOOD, bar=0.06)
        if k % 2 == 0:
            h.box((x + 0.95, x + 1.25), (back - 0.30, back - 0.27), (2.5, 2.72), POINT)
        h.lantern(x - 0.45, back - 0.14, 3.6, 1.5, 60.0)
    for k in range(max(1, int((-0.6 - a0) / 2.2))):
        x = a0 + 0.7 + k * 2.2
        h.window((x, x + 1.5), back, (up(222, 80.0), up(217, 80.0)), 1, frame=TRIM)
        h.box((x, x + 1.6), (back - 0.02, back + 0.05), (1.9, up(231, 80.0)), DARK)
        h.lantern(x + 0.8, back - 0.02, 3.0, 1.3, 45.0)
    h.shrubs((a0, -0.4), (back - 1.6, back - 0.6), 1.7)
    h.done()


def wing(bm: bmesh.types.BMesh) -> None:
    h = House(bm, Vector((-39.6, 0.5, 0.0)), Vector((-39.6, 20.6, 0.0)))
    eave, ridge, wide = up(208, 96.0), up(192, 104.0), h.length
    h.box((0.0, wide), (0.0, 14.0), (FOOT, eave - 0.45), STUCCO_WING)
    h.roof((-6.0, wide + 6.6), (-1.2, 15.0), (0.0, wide + 6.6), 8.9, eave, ridge, 0.55)
    # Low tiled porch over a dark lobby door, white posts
    a0, a1, out = h.a(640, -8.0), h.a(792, -8.0), -8.0
    low = up(227, 88.0)
    h.roof((a0, a1), (out, -0.05), (a0 + 3.0, a1 - 3.2), -1.6, low, up(214.5, 94.0), 0.4)
    for u in (672, 716, 746, 779):
        h.column(h.a(u, out + 0.8), out + 0.8, low - 0.45, 0.22, mat=POST)
    h.box((a0 + 0.6, a1 - 0.6), (out + 0.3, 0.0), (FOOT, GROUND), FLOOR)
    h.box((a0 + 1.5, a1 - 1.8), (-0.10, 0.02), (FOOT, low - 0.45), WOOD)
    for u in (690, 730, 752):
        x = h.a(u)
        h.window((x - 1.0, x + 1.0), -0.12, (GROUND + 0.1, 3.4), 2, 1, frame=WOOD)
        h.box((x + 0.3, x + 0.5), (-0.24, -0.21), (2.3, 2.5), POINT)
    h.shrubs((h.a(792, -1.4), wide + 1.0), (-1.8, -0.6), 2.0)
    # White clerestory with four small windows, and the little roof lantern
    m0, m1 = h.a(712, 12.0), h.a(832, 12.0)
    t = up(174, 109.0)
    h.box((m0, m1), (12.0, 18.0), (eave, t - 0.30), STUCCO_GABLE)
    h.roof((m0 - 0.5, m1 + 0.5), (11.5, 18.5), (m0 + 2.0, m1 - 2.0), 15.0, t, up(169, 112.0), 0.3)
    for u in (783, 795, 807, 819):
        x = h.a(u, 12.0)
        h.box((x - 0.22, x + 0.22), (11.94, 12.0), (up(190, 109.0), up(183, 109.0)), PANE)
    x = h.a(912, 9.0)
    h.box((x - 0.55, x + 0.55), (9.0, 10.1), (eave, up(174, 106.0)), STUCCO_GABLE)
    h.roof((x - 0.9, x + 0.9), (8.65, 10.45), (x - 0.1, x + 0.1), 9.55, up(174, 106.0), up(170, 106.0), 0.15)
    h.done()
    # Round bay: pilasters with tall dark panes between them, a roof that fans out from its ridge
    ring = [Vector((*p, 0.0)) for p in ((-39.55, 20.7), (-38.7, 23.2), (-38.2, 25.8), (-38.3, 28.4), (-39.2, 30.7), (-41.2, 32.6), (-44.0, 33.6))]
    centre = Vector((-48.5, 27.2, 0.0))
    for p, q in zip(ring, ring[1:]):
        s = House(bm, p, q)
        s.box((0.0, s.length), (0.0, 0.5), (5.9, eave - 0.45), STUCCO_WING)
        s.box((0.0, s.length), (0.0, 0.5), (FOOT, 0.9), STUCCO_WING)
        s.box((-0.32, 0.32), (-0.22, 0.45), (FOOT, eave - 0.45), TRIM, 0.02)
        s.window((0.34, s.length - 0.34), 0.30, (0.9, 5.9), 2, 3, frame=TRIM)
        s.box((0.4, 1.0), (0.32, 0.34), (0.95, 5.8), CURTAIN)
        s.box((-0.4, s.length + 0.4), (-1.0, 0.5), (eave - 0.40, eave - 0.02), TRIM)
        s.box((-0.3, s.length + 0.3), (-0.8, 0.5), (eave - 0.46, eave - 0.40), SOFFIT)
        s.tile_ends((-0.35, -1.1), (s.length + 0.35, -1.1), eave)
        s.shrubs((0.0, s.length), (-1.3, -0.4), 1.5)
        s.done()
        out = [Vector((*(centre + (c - centre) * 1.115).to_2d(), eave)) for c in (p, q)]
        top = [Vector((*(centre + (c - centre) * 0.02).to_2d(), ridge)) for c in (p, q)]
        bm.faces.new([bm.verts.new(c) for c in (*out, top[1], top[0])]).material_index = TILE


def back_houses(bm: bmesh.types.BMesh) -> None:
    """A low roof behind the stone hall: only the air view shows it."""
    for (x0, y0), (x1, y1) in (((-80.0, -34.0), (-80.0, 0.0)),):
        h = House(bm, Vector((x0, y0, 0.0)), Vector((x1, y1, 0.0)))
        h.box((0.8, h.length - 0.8), (0.8, 13.2), (FOOT, 4.9), STUCCO)
        h.roof((0.0, h.length), (0.0, 14.0), (6.0, h.length - 6.0), 7.0, 5.4, 7.6, 0.45)
        for k in range(int(h.length / 4) - 1):
            h.box((3.0 + k * 4, 4.6 + k * 4), (0.76, 0.80), (1.4, 3.6), PANE)
        h.done()


def glass_pavilion(bm: bmesh.types.BMesh) -> None:
    ring = [at(922, 108.0), at(960, 103.5), at(1000, 101.5), at(1040, 101.5), at(1072, 103.5), at(1093, 107.0), at(1096, 122.0)]
    eave = up(241, 102.0)
    centre = at(1010, 118.0)
    for k, (p, q) in enumerate(zip(ring, ring[1:])):
        s = House(bm, p, q)
        s.box((-0.20, 0.20), (-0.12, 0.35), (FOOT, eave - 0.35), TRIM, 0.02)
        s.box((0.0, s.length), (0.0, 0.4), (FOOT, 0.7), STUCCO)
        s.box((0.0, s.length), (0.0, 0.4), (eave - 0.9, eave - 0.35), STUCCO)
        if k == 0:
            s.box((0.0, s.length), (0.02, 0.3), (0.7, eave - 0.9), STUCCO)
        else:
            s.window((0.2, s.length - 0.2), 0.20, (0.7, eave - 0.9), 3, 3, bar=0.045)
            for c in range(3):
                x = 0.3 + (s.length - 0.6) * c / 3
                s.box((x, x + (s.length - 0.6) * 0.16), (0.13, 0.16), (1.6, eave - 1.0), CURTAIN)
        s.box((-0.4, s.length + 0.4), (-0.8, 0.4), (eave - 0.35, eave - 0.02), TRIM)
        s.tile_ends((-0.3, -0.85), (s.length + 0.3, -0.85), eave)
        s.done()
        out = [Vector((*(centre + (c - centre) * 1.055).to_2d(), eave)) for c in (p, q)]
        top = Vector((*centre.to_2d(), up(224, 116.0)))
        bm.faces.new([bm.verts.new(c) for c in (*out, top)]).material_index = TILE


def golf_shop(bm: bmesh.types.BMesh) -> None:
    far = 88.0
    h = House(bm, at(1172, far), at(1560, 78.3))
    # The survey gives the eave 5.9 m and the ridge 10.4 m over the ground; the picture leans and shows both lower
    wide, seen, eave = h.length, h.high(1290, 250, -1.4), GROUND + 5.9
    head = eave - 0.40

    def high(u: float, v: float, d: float) -> float:
        return eave + (h.high(u, v, d) - seen) * 0.93

    def z(v: float) -> float:
        return GROUND + (331.0 - v) / 76.0 * (head - GROUND)

    # Lower roof with wide eaves; the gable of the upper hall stands behind it
    back = 5.0
    top = high(1340, 225, back)
    a0, a1, inner = -0.9, wide + 1.0, h.a(1252, back)
    h.face([(a0, -1.4, eave), (a1, -1.4, eave), (a1, back, top), (inner, back, top)], TILE)
    h.face([(a0, 18.0, eave), (a0, -1.4, eave), (inner, back, top), (inner, 18.0, top)], TILE)
    h.cap(Vector((a0, -1.4, eave)), Vector((inner, back, top)))
    h.tile_ends((a0, -1.4), (a1, -1.4), eave)
    h.tile_ends((a0, 18.0), (a0, -1.4), eave)
    h.box((a0 + 0.06, a1), (-1.34, 18.0), (eave - 0.34, eave - 0.01), FRAME)
    h.box((a0 + 0.3, a1 - 0.3), (-1.10, 17.8), (eave - 0.40, eave - 0.34), SOFFIT)
    left, peak, right = ((h.a(u, back), high(u, v, back)) for u, v in ((1196, 230), (1347, 191.5), (1560, 219)))
    base = top - 0.8
    h.face([(left[0] + 0.5, back, base), (right[0], back, base), (right[0], back, right[1]), (peak[0], back, peak[1]), (left[0] + 0.5, back, left[1])], STUCCO_GABLE)
    h.face([(left[0] + 0.5, 18.0, base), (left[0] + 0.5, back, base), (left[0] + 0.5, back, left[1]), (left[0] + 0.5, 18.0, left[1])], STUCCO_GABLE)
    for (xa, za), (xb, zb) in ((left, peak), (peak, right)):
        for lift, front, deep, mat in ((0.0, back - 0.55, 0.20, FRAME), (0.20, back - 0.75, 0.10, TILE)):
            low = [(xa, front, za + lift), (xb, front, zb + lift), (xb, front, zb + lift + deep), (xa, front, za + lift + deep)]
            h.face(low, mat)
            h.face([low[1], low[0], (xa, 18.0, za + lift), (xb, 18.0, zb + lift)], mat)
            h.face([low[3], low[2], (xb, 18.0, zb + lift + deep), (xa, 18.0, za + lift + deep)], mat)
    v0, v1 = h.a(1338, back), h.a(1358, back)
    h.box((v0 - 0.10, v1 + 0.10), (back - 0.06, back + 0.02), (high(1348, 215, back), high(1348, 197, back)), TRIM)
    for k in range(9):
        w = high(1348, 214 - 16 * k / 9, back)
        h.box((v0, v1), (back - 0.10, back - 0.05), (w + 0.02, w + 0.11), STUCCO)
    # Walls: set-back left end, middle with the balcony porch, right end with a niche
    m0, m1 = h.a(1220), h.a(1462)
    h.box((0.0, wide), (1.2, 17.0), (FOOT, head), STUCCO_SHOP)
    h.box((m0, m1), (0.0, 1.25), (FOOT, head), STUCCO_SHOP, 0.02)
    for u0, u1 in ((1172, 1181), (1474, 1491)):
        for v0, v1 in ((256, 288), (294, 320)):
            h.window((h.a(u0, 1.2), h.a(u1, 1.2)), 1.2, (z(v1), z(v0)), 1, frame=IRON, bar=0.04)
    h.window((h.a(1261), h.a(1347)), 0.0, (z(279), z(256.5)), 6, bar=0.11)
    h.box((h.a(1256), h.a(1352)), (-0.16, 0.0), (z(281), z(279)), FRAME)
    out, p0, p1 = -2.4, h.a(1212, -2.4), h.a(1350, -2.4)
    h.box((p0, p1), (out, 0.0), (z(294), z(290)), STUCCO_SHOP, 0.02)
    h.box((p0 + 0.12, p1 - 0.12), (out + 0.10, out + 0.24), (z(290), z(280)), STUCCO_SHOP)
    h.box((p0 + 0.12, p0 + 0.26), (out + 0.10, 0.0), (z(290), z(280)), STUCCO_SHOP)
    h.box((p0, p1), (out, out + 0.34), (z(280), z(278)), STUCCO_SHOP, 0.02)
    for k in range(9):
        x = p0 + 0.5 + (p1 - p0 - 1.0) * k / 8
        h.box((x - 0.10, x + 0.10), (out + 0.03, out + 0.12), (z(290), z(280)), STUCCO_SHOP)
    for u in (1221, 1252, 1284, 1317, 1344):
        x = h.a(u, out + 0.45)
        h.column(x, out + 0.45, z(294), 0.19, 1.4)
    for u0, u1 in ((1266, 1284), (1290, 1312), (1318, 1334)):
        h.window((h.a(u0), h.a(u1)), -0.02, (z(329), z(297)), 2, bar=0.05, sash=True)
    n0, n1 = h.a(1424), h.a(1450)
    h.box((n0 - 0.15, n1 + 0.15), (-0.06, 0.0), (FOOT, z(276)), TRIM)
    h.box((n0, n1), (-0.10, -0.05), (FOOT, z(279)), STUCCO_SHOP)
    h.lantern((n0 + n1) / 2, -0.10, z(296), 1.6)
    for u in (1379, 1399, 1409):
        x = h.a(u)
        h.box((x - 0.03, x + 0.03), (-0.03, 0.0), (FOOT, head), TRIM)
    h.shrubs((h.a(1385, -1.2), h.a(1500, -1.2)), (-1.6, -0.7), 0.95)
    h.shrubs((h.a(1184, 0.2), h.a(1212, 0.2)), (-0.4, 0.8), 1.0)
    h.done()


def main() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    os.makedirs(PART_DIR, exist_ok=True)
    os.makedirs(TEX_CACHE, exist_ok=True)
    bm = bmesh.new()
    for build in (valet_house, coral_hall, canopy, wing, back_houses, glass_pavilion, golf_shop):
        build(bm)
    bmesh.ops.recalc_face_normals(bm, faces=[f for f in bm.faces if f.material_index != TILE])
    bm.normal_update()
    face_outward(bm)
    bm.normal_update()
    surface_uv(bm)
    mesh = bpy.data.meshes.new("Arrival_Houses")
    bm.to_mesh(mesh)
    bm.free()
    for mat in materials():
        mesh.materials.append(mat)
    bpy.context.scene.collection.objects.link(bpy.data.objects.new("Arrival_Houses", mesh))
    keep_fine_positions()
    path = os.path.join(PART_DIR, f"{PART_ID}-unlit.glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", export_yup=True, export_apply=True, export_texcoords=True, export_normals=True)
    tris = sum(len(p.vertices) - 2 for p in mesh.polygons)
    with open(os.path.join(PART_DIR, "lamps.json"), "w", encoding="utf-8") as file:
        json.dump(LAMPS, file)
    print("HOUSES_DONE", json.dumps({"tris": tris, "size_kb": round(os.path.getsize(path) / 1024, 1)}))


if __name__ == "__main__":
    main()
