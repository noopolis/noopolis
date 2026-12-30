"""Raised G20 summit sign built from g20-logo.json (one unit is a pixel of the drawing, y down)."""
from __future__ import annotations

import json
import math
import os
from collections.abc import Callable

import bpy

SIGN = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "g20-logo.json"), encoding="utf8"))
Ring = list[tuple[float, float]]


def _ribbon(line: Ring, width: float) -> Ring:
    """Closed outline of a groove drawn along an open line."""
    left, right = [], []
    for i, (x, y) in enumerate(line):
        (ax, ay), (bx, by) = line[max(0, i - 1)], line[min(len(line) - 1, i + 1)]
        d = math.hypot(bx - ax, by - ay) or 1.0
        ox, oy = -(by - ay) / d * width / 2, (bx - ax) / d * width / 2
        left.append((x + ox, y + oy))
        right.append((x - ox, y - oy))
    return left + right[::-1]


def add_g20_sign(
    col: bpy.types.Collection,
    name: str,
    foot: tuple[float, float],
    scale: float,
    wall_y: Callable[[float], float],
    depth: float,
    mats: dict[str, bpy.types.Material],
    font: str,
    facing: float = -1.0,
) -> None:
    """Mount the sign on a wall: foot is (x, z) of the lower left corner of the 2, scale is metres per unit.

    wall_y gives the wall face at x, facing is -1 for a sign that looks to -y. mats holds gold, red and line.
    """

    def place(obj: bpy.types.Object, lift: float, mat: bpy.types.Material) -> None:
        obj.data.materials.clear()
        obj.data.materials.append(mat)
        for v in obj.data.vertices:
            px, pz, out = v.co.x, v.co.y, v.co.z
            x = foot[0] + (px - 490.0) * scale * -facing
            v.co = (x, wall_y(x) + facing * (lift + out), foot[1] + (428.0 - pz) * scale)
        obj.data.flip_normals()
        obj.data.update()

    def solid(tag: str, rings: list[Ring], thick: float, lift: float, bevel: float, mat: bpy.types.Material) -> None:
        cu = bpy.data.curves.new(f"{name}_{tag}", "CURVE")
        cu.dimensions, cu.fill_mode = "2D", "BOTH"
        cu.extrude, cu.bevel_depth, cu.bevel_resolution = thick / 2 - bevel, bevel / scale, 1
        cu.offset = -bevel / scale
        for ring in rings:
            sp = cu.splines.new("POLY")
            sp.points.add(len(ring) - 1)
            for p, (x, y) in zip(sp.points, ring):
                p.co = (x, y, 0.0, 1.0)
            sp.use_cyclic_u = True
        tmp = bpy.data.objects.new(f"{name}_{tag}_curve", cu)
        col.objects.link(tmp)
        mesh = bpy.data.meshes.new_from_object(tmp.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        bpy.data.objects.remove(tmp)
        # The bevel is drawn in units, its height goes back to metres
        top = max(abs(v.co.z) for v in mesh.vertices)
        for v in mesh.vertices:
            v.co.z = v.co.z / top * thick / 2 + thick / 2
        obj = bpy.data.objects.new(f"{name}_{tag}", mesh)
        col.objects.link(obj)
        place(obj, lift, mat)

    bevel = min(0.004, 5.0 * scale)
    for i, ring in enumerate(SIGN["gold"]):
        solid(f"Gold{i}", [ring], depth, 0.0, bevel, mats["gold"])
    solid("Zero", SIGN["goldRing"], depth, 0.0, bevel, mats["gold"])
    for i, ring in enumerate(SIGN["red"]):
        solid(f"Wave{i}", [ring], depth * 1.15, 0.0, bevel, mats["red"])
    for i, line in enumerate(SIGN["lines"]):
        solid(f"Line{i}", [_ribbon(line, 4.5)], 0.0016, depth, 0.0, mats["line"])
    for i, (cx, cy) in enumerate(SIGN["stars"]):
        star = [(cx + r * math.sin(a), cy - r * math.cos(a)) for k in range(10) for r, a in ((10.0 if k % 2 == 0 else 4.2, k * math.pi / 5),)]
        solid(f"Star{i}", [star], 0.0016, depth, 0.0, mats["line"])

    # FREEDOM 250 along the upper half of the ring, letter by letter
    text = SIGN["ringText"]
    (cx, cy), (rx, ry), (a0, a1) = text["center"], text["radius"], text["angles"]
    face = bpy.data.fonts.load(font, check_existing=True)
    for i, ch in enumerate(text["text"]):
        if ch == " ":
            continue
        a = math.radians(a0 + (a1 - a0) * i / (len(text["text"]) - 1))
        cu = bpy.data.curves.new(f"{name}_Letter{i}", "FONT")
        cu.body, cu.size, cu.font, cu.align_x, cu.align_y = ch, 40.0, face, "CENTER", "CENTER"
        tmp = bpy.data.objects.new(f"{name}_Letter{i}_curve", cu)
        col.objects.link(tmp)
        mesh = bpy.data.meshes.new_from_object(tmp.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        bpy.data.objects.remove(tmp)
        ox, oy, turn = cx + rx * math.cos(a), cy + ry * math.sin(a), a + math.pi / 2
        for v in mesh.vertices:
            lx, ly = v.co.x, -v.co.y
            v.co = (ox + lx * math.cos(turn) - ly * math.sin(turn), oy + lx * math.sin(turn) + ly * math.cos(turn), 0.0)
        mesh.flip_normals()
        obj = bpy.data.objects.new(f"{name}_Letter{i}", mesh)
        col.objects.link(obj)
        place(obj, depth + 0.0012, mats["line"])
