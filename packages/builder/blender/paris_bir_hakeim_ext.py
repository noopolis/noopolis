"""The walls of Bir-Hakeim: white tiles, posters and name signs inside, brick between iron posts outside, and the riveted
lattice girder with its five arches that carries them."""
import math
import bpy
import bmesh
from paris_bir_hakeim_plan import (
    HALF_LEN, PIERS, TRUSSES, WALL_IN, WALL_OUT, Bars, add_box, add_lathe, new_obj, to_b,
)

Mats = dict[str, bpy.types.Material]
SIGN_BAYS = {1: (1, 6, 12), -1: (3, 7, 12)}
POSTER = (4.30, 0.25, 3.00)
POSTERS = 4


def _text(col: bpy.types.Collection, name: str, body: str, size: float, s: float, t: float, h: float, side: int, mat: bpy.types.Material) -> None:
    line = bpy.data.curves.new(name=name, type="FONT")
    line.body, line.size, line.align_x, line.extrude, line.resolution_u = body, size, "CENTER", 0.003, 2
    obj = bpy.data.objects.new(name, line)
    col.objects.link(obj)
    obj.location = to_b(s, t, h)
    # The wall at +t faces back along +Y in Blender's frame, the other one along -Y.
    obj.rotation_euler = (math.pi / 2.0, 0.0, math.pi if side > 0 else 0.0)
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.convert(target="MESH")
    obj.data.materials.append(mat)


def _picture(bm: bmesh.types.BMesh, s0: float, s1: float, t: float, h0: float, h1: float, side: int) -> None:
    """A picture facing the tracks that reads from left to right."""
    layer = bm.loops.layers.uv.verify()
    corners = [(s0, h0), (s1, h0), (s1, h1), (s0, h1)]
    verts = [bm.verts.new(to_b(s, t, h)) for s, h in corners]
    uvs = [(1, 0), (0, 0), (0, 1), (1, 1)] if side > 0 else [(0, 0), (1, 0), (1, 1), (0, 1)]
    order = (1, 0, 3, 2) if side > 0 else (0, 1, 2, 3)
    face = bm.faces.new([verts[k] for k in order])
    for loop, k in zip(face.loops, order):
        loop[layer].uv = uvs[k]


def build_inside(col: bpy.types.Collection, mats: Mats) -> None:
    tile, skirt, frame, navy, brown, white = (bmesh.new() for _ in range(6))
    pictures = [bmesh.new() for _ in range(POSTERS + 1)]
    for side in (1, -1):
        for i, (sa, sb) in enumerate(zip(TRUSSES, TRUSSES[1:])):
            sc = (sa + sb) / 2.0
            add_box(tile, sa, sb, side * WALL_IN, side * (WALL_IN + 0.05), -0.10, 4.62)
            add_box(skirt, sa, sb, side * (WALL_IN - 0.02), side * WALL_IN, 0.0, 0.10)
            face = side * (WALL_IN - 0.035)
            if i in SIGN_BAYS[side]:
                add_box(navy, sc - 1.05, sc + 1.05, side * WALL_IN, face, 2.34, 2.86)
                add_box(white, sc - 1.09, sc + 1.09, side * WALL_IN, side * (WALL_IN - 0.028), 2.13, 2.90)
                add_box(brown, sc - 1.05, sc + 1.05, side * WALL_IN, face, 2.17, 2.32)
                _text(col, f"BH_SignTxt_Main_{side}_{i}", "Bir-Hakeim", 0.40, sc, face - side * 0.006, 2.47, side, mats["sign_white"])
                _text(col, f"BH_SignTxt_Sub_{side}_{i}", "Tour Eiffel", 0.135, sc, face - side * 0.006, 2.20, side, mats["sign_white"])
                add_box(frame, sc - 1.72, sc + 1.72, side * WALL_IN, face, 0.62, 1.98)
                _picture(pictures[POSTERS], sc - 1.66, sc + 1.66, face - side * 0.004, 0.68, 1.92, side)
                continue
            half, low, high = POSTER[0] / 2, POSTER[1], POSTER[2]
            add_box(frame, sc - half - 0.05, sc + half + 0.05, side * WALL_IN, face, low - 0.05, high + 0.05)
            _picture(pictures[(i * 3 + (0 if side > 0 else 1) + i // 5) % POSTERS], sc - half, sc + half, face - side * 0.004, low, high, side)
    new_obj(col, "BH_MetroTileWalls", tile, mats["metro_tile"], uv_scale=0.80)
    new_obj(col, "BH_WallSkirt", skirt, mats["wall_skirt"])
    new_obj(col, "BH_WallFrames", frame, mats["wall_skirt"])
    new_obj(col, "BH_SignNavy", navy, mats["sign_navy"])
    new_obj(col, "BH_SignBrown", brown, mats["sign_brown"])
    new_obj(col, "BH_SignLine", white, mats["enamel_white"])
    for k, bm in enumerate(pictures):
        new_obj(col, f"BH_Poster_{k}", bm, mats[f"poster_{k}"], keep_uv=True, panels=0)


def girder_foot(s: float) -> float:
    """Underside of the lattice girder: arched between the pillars."""
    span = PIERS[1] - PIERS[0]
    u = ((s - PIERS[0]) % span) / span * 2.0 - 1.0
    return -1.02 - 0.86 * abs(u) ** 2.4


def build_outside(col: bpy.types.Collection, mats: Mats) -> None:
    brick, plate, posts, cornice = (bmesh.new() for _ in range(4))
    heavy = Bars()
    top = 1.12
    for side in (1, -1):
        add_box(brick, -HALF_LEN, HALF_LEN, side * (WALL_IN + 0.06), side * WALL_OUT, top, 4.90)
        add_box(plate, -HALF_LEN, HALF_LEN, side * (WALL_IN + 0.06), side * (WALL_IN + 0.12), -0.30, top)
        add_box(plate, -HALF_LEN, HALF_LEN, side * (WALL_IN - 0.02), side * (WALL_IN + 0.40), -0.30, -0.18)
        add_box(posts, -HALF_LEN, HALF_LEN, side * (WALL_IN + 0.10), side * (WALL_OUT + 0.10), top - 0.10, top + 0.05)
        add_box(cornice, -HALF_LEN, HALF_LEN, side * (WALL_IN + 0.04), side * (WALL_OUT + 0.26), 4.88, 5.00)
        add_box(cornice, -HALF_LEN, HALF_LEN, side * (WALL_OUT + 0.02), side * (WALL_OUT + 0.12), 4.76, 4.88)
        for a, b in zip(PIERS, PIERS[1:]):
            for k in range(1, 7):
                s = a + (b - a) * k / 7.0
                add_box(posts, s - 0.030, s + 0.030, side * WALL_OUT, side * (WALL_OUT + 0.035), top, 4.80)
            panels = 16
            line = [a + (b - a) * k / panels for k in range(panels + 1)]
            for t in (WALL_OUT + 0.02, WALL_OUT + 0.14):
                heavy.path([to_b(s, side * t, girder_foot(s)) for s in line], 0.05, 0.16)
                heavy.add(to_b(a, side * t, top - 0.10), to_b(b, side * t, top - 0.10), 0.05, 0.16)
            for k, (p, q) in enumerate(zip(line, line[1:])):
                t = side * (WALL_OUT + 0.08)
                heavy.add(to_b(p, t, girder_foot(p)), to_b(p, t, top - 0.12), 0.16, 0.07)
                ends = (p, q) if k < panels / 2 else (q, p)
                heavy.add(to_b(ends[0], t, top - 0.14), to_b(ends[1], t, girder_foot(ends[1])), 0.12, 0.05)
        for s in PIERS[1:-1]:
            add_box(posts, s - 0.17, s + 0.17, side * WALL_OUT, side * (WALL_OUT + 0.20), -1.95, 5.06)
            add_box(posts, s - 0.24, s + 0.24, side * WALL_OUT, side * (WALL_OUT + 0.27), 5.06, 5.16)
            add_lathe(posts, s, side * (WALL_OUT + 0.10), [(0.10, 5.16), (0.15, 5.30), (0.06, 5.46), (0.09, 5.56), (0.01, 5.74)], sides=8)
    new_obj(col, "BH_ExteriorWalls", brick, mats["exterior_brick"], uv_scale=0.2124)
    new_obj(col, "BH_ExteriorPlates", plate, mats["exterior_cream"], uv_scale=0.4)
    new_obj(col, "BH_ExteriorFrames", posts, mats["exterior_steel"], uv_scale=0.6)
    new_obj(col, "BH_ExteriorCornice", cornice, mats["exterior_dark"], uv_scale=0.6)
    heavy.link(col, "BH_ExteriorGirder", mats["exterior_riveted"])


