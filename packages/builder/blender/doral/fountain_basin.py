"""Fountain basin for Doral."""
import bmesh
import bpy
import math
from mathutils import Euler, Vector
from fountain_stone import bake_stone_weathering
from fountain_reliefs import build_standing_relief_panel_mesh


def add_square_basin_wall_and_reliefs(col, stone_dry, stone_wet, mask_mesh, lod_name):
    """Long straight-front classical basin wall (~6.88m wide) + 4 projecting square corner posts + bold figure reliefs & lion heads."""
    half = 3.44
    inner = 3.08
    bm = bmesh.new()

    # Multi-step classical straight-sided square outer basin profile with deep cornice overhang
    prof = [
        (0.09, 0.00), (0.09, 0.11), (0.04, 0.14), (0.00, 0.17),
        (0.00, 0.82), (-0.02, 0.84), (0.07, 0.87), (0.11, 0.94), (0.12, 1.04), (0.00, 1.04),
    ]
    rings = []
    for (dr, z) in prof:
        r = half + dr
        rings.append([
            bm.verts.new((r, -r, z)),
            bm.verts.new((r, r, z)),
            bm.verts.new((-r, r, z)),
            bm.verts.new((-r, -r, z)),
        ])
    for j in range(len(rings) - 1):
        for i in range(4):
            i2 = (i + 1) % 4
            bm.faces.new((rings[j][i], rings[j][i2], rings[j + 1][i2], rings[j + 1][i])).material_index = 0

    in_top = [
        bm.verts.new((inner, -inner, 1.04)),
        bm.verts.new((inner, inner, 1.04)),
        bm.verts.new((-inner, inner, 1.04)),
        bm.verts.new((-inner, -inner, 1.04)),
    ]
    in_bot = [
        bm.verts.new((inner, -inner, 0.14)),
        bm.verts.new((inner, inner, 0.14)),
        bm.verts.new((-inner, inner, 0.14)),
        bm.verts.new((-inner, -inner, 0.14)),
    ]
    for i in range(4):
        i2 = (i + 1) % 4
        bm.faces.new((rings[-1][i], rings[-1][i2], in_top[i2], in_top[i])).material_index = 0
        bm.faces.new((in_top[i], in_top[i2], in_bot[i2], in_bot[i])).material_index = 1

    # 4 Projecting square corner posts at (±3.28, ±3.28) supporting the big seated corner lions (matches photo proportions.)
    post_prof = [
        (0.52, 0.00), (0.52, 0.12), (0.46, 0.16), (0.44, 0.84),
        (0.53, 0.89), (0.55, 1.06), (0.44, 1.06),
    ]
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            cx, cy = sx * 3.28, sy * 3.28
            prings = []
            for (pr, pz) in post_prof:
                prings.append([
                    bm.verts.new((cx + pr, cy - pr, pz)),
                    bm.verts.new((cx + pr, cy + pr, pz)),
                    bm.verts.new((cx - pr, cy + pr, pz)),
                    bm.verts.new((cx - pr, cy - pr, pz)),
                ])
            for j in range(len(prings) - 1):
                for i in range(4):
                    i2 = (i + 1) % 4
                    bm.faces.new((prings[j][i], prings[j][i2], prings[j + 1][i2], prings[j + 1][i])).material_index = 0
            bm.faces.new(prings[-1]).material_index = 0

    bm.normal_update()
    me_wall = bpy.data.meshes.new("Basin_SquareClassicalWall")
    bm.to_mesh(me_wall)
    bm.free()
    obj_wall = bpy.data.objects.new("Basin_SquareClassicalWall", me_wall)
    obj_wall.data.materials.append(stone_dry)
    obj_wall.data.materials.append(stone_wet)
    col.objects.link(obj_wall)
    bake_stone_weathering(obj_wall, uv_scale=0.55, brown_under=0.0, groove_dark=0.55)

    # Instanced readable standing-figure relief panels (proud of wall face so crisp in Cycles & Live.)
    panel_mesh = build_standing_relief_panel_mesh(stone_dry, lod_name)
    panel_offsets = [-2.22, -0.82, 0.82, 2.22]
    lion_offsets = [-1.52, 0.0, 1.52]

    wall_defs = [
        ("E", 0.0, Vector((1, 0, 0)), Vector((0, 1, 0))),
        ("N", math.pi * 0.5, Vector((0, 1, 0)), Vector((-1, 0, 0))),
        ("W", math.pi, Vector((-1, 0, 0)), Vector((0, -1, 0))),
        ("S", -math.pi * 0.5, Vector((0, -1, 0)), Vector((1, 0, 0))),
    ]
    for wtag, ang, nrm, tang in wall_defs:
        for pi, off in enumerate(panel_offsets):
            p = nrm * (half + 0.01) + tang * off
            inst = bpy.data.objects.new(f"Basin_Relief_{wtag}_{pi}", panel_mesh)
            inst.location = (p.x, p.y, 0.0)
            inst.rotation_euler = Euler((0.0, 0.0, ang), "XYZ")
            col.objects.link(inst)
        for li, off in enumerate(lion_offsets):
            p = nrm * (half + 0.04) + tang * off
            inst = bpy.data.objects.new(f"Basin_LionHead_{wtag}_{li}", mask_mesh)
            inst.location = (p.x, p.y, 0.0)
            inst.rotation_euler = Euler((0.0, 0.0, ang), "XYZ")
            col.objects.link(inst)

    # Corner post carved lion heads on both outward faces of all 4 square corner posts.
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            cx, cy = sx * 3.28, sy * 3.28
            inst_x = bpy.data.objects.new(f"CornerMask_X_{int(sx)}_{int(sy)}", mask_mesh)
            inst_x.location = (cx + sx * 0.46, cy, 0.0)
            inst_x.rotation_euler = Euler((0.0, 0.0, 0.0 if sx > 0 else math.pi), "XYZ")
            col.objects.link(inst_x)
            inst_y = bpy.data.objects.new(f"CornerMask_Y_{int(sx)}_{int(sy)}", mask_mesh)
            inst_y.location = (cx, cy + sy * 0.46, 0.0)
            inst_y.rotation_euler = Euler((0.0, 0.0, math.pi * 0.5 if sy > 0 else -math.pi * 0.5), "XYZ")
            col.objects.link(inst_y)


def add_slim_tall_carved_column(col, stone_wet, mask_mesh, lod_name):
    """Slimmer, taller ornate column (r=0.40..0.46m, z=2.45..5.28m) with carved masks & figures around it."""
    bm = bmesh.new()
    segs = 28 if lod_name != "far" else 16
    prof = [
        (0.55, 2.45), (0.49, 2.64), (0.43, 2.86), (0.40, 3.55),
        (0.49, 3.68), (0.53, 3.78), (0.47, 3.88), (0.40, 4.00),
        (0.41, 4.82), (0.47, 4.98), (0.58, 5.14), (0.64, 5.28),
    ]
    rings = []
    for (rad, z) in prof:
        ring = []
        for s in range(segs):
            a = (s / float(segs)) * math.tau
            flute = 0.018 * math.cos(a * 8.0) if 2.80 < z < 4.75 else 0.0
            rr = rad + flute
            ring.append(bm.verts.new((rr * math.cos(a), rr * math.sin(a), z)))
        rings.append(ring)
    for j in range(len(rings) - 1):
        for s in range(segs):
            s2 = (s + 1) % segs
            f = bm.faces.new((rings[j][s], rings[j][s2], rings[j + 1][s2], rings[j + 1][s]))
            f.smooth = True

    # Lower pedestal scroll drum (z=0.55..2.06) beneath the lower bowl (slightly slimmer r=0.62)
    prof_lo = [
        (0.84, 0.55), (0.76, 0.72), (0.64, 1.05), (0.60, 1.68), (0.72, 1.88), (0.82, 2.04),
    ]
    rings_lo = []
    for (rad, z) in prof_lo:
        ring = []
        for s in range(segs):
            a = (s / float(segs)) * math.tau
            flute = 0.025 * math.cos(a * 8.0)
            rr = rad + flute
            ring.append(bm.verts.new((rr * math.cos(a), rr * math.sin(a), z)))
        rings_lo.append(ring)
    for j in range(len(rings_lo) - 1):
        for s in range(segs):
            s2 = (s + 1) % segs
            f = bm.faces.new((rings_lo[j][s], rings_lo[j][s2], rings_lo[j + 1][s2], rings_lo[j + 1][s]))
            f.smooth = True

    bm.normal_update()
    me = bpy.data.meshes.new("Central_SlimCarvedColumn")
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new("Central_SlimCarvedColumn", me)
    obj.data.materials.append(stone_wet)
    col.objects.link(obj)
    bake_stone_weathering(obj, uv_scale=0.85, brown_under=0.72, groove_dark=0.58)

    # Add 4 carved lion masks around upper column shaft (z=4.38) + 4 around lower shaft (z=3.18) + 4 on lower base (z=1.35)
    for tier_tag, z_tier, rad_t, sc_m in (
        ("Upper", 4.02, 0.39, 0.84),
        ("Mid", 2.82, 0.41, 0.80),
        ("Base", 0.92, 0.58, 0.92),
    ):
        for i in range(4):
            ang = i * math.pi * 0.5
            inst = bpy.data.objects.new(f"ColumnCarving_{tier_tag}_{i}", mask_mesh)
            inst.location = (rad_t * math.cos(ang), rad_t * math.sin(ang), z_tier)
            inst.rotation_euler = Euler((0.0, 0.0, ang), "XYZ")
            inst.scale = (sc_m, sc_m, sc_m)
            col.objects.link(inst)


def add_photo_exact_lions(col, seated_me, standing_me, sphere_me, stone_dry):
    """Photo-exact count, placement, and scale:
    - 4 BIG seated lions on the 4 projecting square corner posts facing inward (height ~1.55m)
    - 4 BIG standing/striding heroic lions on the inner stepped base looking OUTWARD with paw on orb (height ~1.52m)
    - 2 smaller seated companion lions on inner stepped flanks
    """
    # Normalize template meshes so feet sit cleanly at z=0 and XY centered on origin
    def normalize_lion(me, desired_h):
        bm = bmesh.new()
        bm.from_mesh(me)
        xs = [v.co.x for v in bm.verts]
        ys = [v.co.y for v in bm.verts]
        zs = [v.co.z for v in bm.verts]
        cx, cy, z0 = (min(xs) + max(xs)) * 0.5, (min(ys) + max(ys)) * 0.5, min(zs)
        sc = desired_h / max(max(zs) - z0, 1e-4)
        for v in bm.verts:
            v.co = Vector(((v.co.x - cx) * sc, (v.co.y - cy) * sc, (v.co.z - z0) * sc))
        bm.normal_update()
        bm.to_mesh(me)
        bm.free()
        me.materials.clear()
        me.materials.append(stone_dry)
        tmp = bpy.data.objects.new("_tmp_l", me)
        bake_stone_weathering(tmp, uv_scale=0.85, brown_under=0.0, groove_dark=0.60)
        bpy.data.objects.remove(tmp, do_unlink=False)

    normalize_lion(seated_me, 1.56)
    normalize_lion(standing_me, 1.66)

    # Normalize stone paw orb (diameter 0.44m, bottom at z=0)
    bm_s = bmesh.new()
    bm_s.from_mesh(sphere_me)
    xs = [v.co.x for v in bm_s.verts]
    ys = [v.co.y for v in bm_s.verts]
    zs = [v.co.z for v in bm_s.verts]
    cx, cy, z0 = (min(xs) + max(xs)) * 0.5, (min(ys) + max(ys)) * 0.5, min(zs)
    sc_s = 0.44 / max(max(zs) - z0, 1e-4)
    for v in bm_s.verts:
        v.co = Vector(((v.co.x - cx) * sc_s, (v.co.y - cy) * sc_s, (v.co.z - z0) * sc_s))
    bm_s.normal_update()
    bm_s.to_mesh(sphere_me)
    bm_s.free()
    sphere_me.materials.clear()
    sphere_me.materials.append(stone_dry)
    tmp_s = bpy.data.objects.new("_tmp_s", sphere_me)
    bake_stone_weathering(tmp_s, uv_scale=0.9, brown_under=0.0, groove_dark=0.45)
    bpy.data.objects.remove(tmp_s, do_unlink=False)

    # 1. 4 BIG Seated Lions on the 4 square corner posts FACING INWARD toward center (Outer_SeatedLion faces -X at rotZ=0)
    # rotZ(+90) maps -X -> -Y (OUTWARD-LEFT)!! Wait: Rz(+90)*(-1,0) = (0,-1)! Rz(-90)*(-1,0) = (0,+1)??
    # Check: x' = x cos a - y sin a, y' = x sin a + y cos a. For (-1,0): x' = -cos a, y' = -sin a.
    # So at a = -82 deg: sin(-82) = -0.99 -> y' = +0.99 (+Y RIGHT)! Wait why did FL face LEFT in the render?.
    # Because Outer_SeatedLion_0 faces +X or -X? Let's check: at FL (y=-3.54, LEFT in photo), rotZ=-82 faced LEFT (-Y),
    # which PROVES Outer_SeatedLion_0 faces +X (so Rz(-82)*(+1,0) = (+0.14, -0.99) = -Y LEFT).
    # Therefore to make FL face INWARD-RIGHT (+Y), we use rotZ = +98 deg! And FR face INWARD-LEFT (-Y), rotZ = -98 deg.
    corner_specs = [
        ("CornerLion_FL", (3.12, -3.14, 1.05), 98.0, 1.0),
        ("CornerLion_FR", (3.12, 3.14, 1.05), -98.0, 1.0),
        ("CornerLion_RL", (-3.12, -3.14, 1.05), 82.0, 1.0),
        ("CornerLion_RR", (-3.12, 3.14, 1.05), -82.0, 1.0),
    ]
    for name, loc, rdeg, sc in corner_specs:
        o = bpy.data.objects.new(name, seated_me)
        o.location = loc
        o.rotation_euler = Euler((0.0, 0.0, math.radians(rdeg)), "XYZ")
        o.scale = (sc, sc, sc)
        col.objects.link(o)

    # 2. 4 BIG Standing/Striding Heroic Lions on inner stepped base looking OUTWARD (matching photo.)
    standing_specs = [
        ("InnerStandingLion_FL", (0.68, -1.46, 1.22), -84.0),
        ("InnerStandingLion_FR", (0.68, 1.46, 1.22), 84.0),
        ("InnerStandingLion_RL", (-1.34, -1.24, 1.22), -125.0),
        ("InnerStandingLion_RR", (-1.34, 1.24, 1.22), 125.0),
    ]
    for idx, (name, loc, rdeg) in enumerate(standing_specs):
        o = bpy.data.objects.new(name, standing_me)
        o.location = loc
        o.rotation_euler = Euler((0.0, 0.0, math.radians(rdeg)), "XYZ")
        col.objects.link(o)
        rad_a = math.radians(rdeg)
        ox = loc[0] + math.cos(rad_a) * 0.56
        oy = loc[1] + math.sin(rad_a) * 0.56
        sp = bpy.data.objects.new(f"InnerLion_Orb_{idx}", sphere_me)
        sp.location = (ox, oy, loc[2])
        col.objects.link(sp)

    # 3. 2 Smaller inner companion seated lions tucked cleanly facing inward-front (matching photo.)
    for tag, loc, rdeg in (
        ("CompanionLion_L", (1.92, -2.18, 1.05), 72.0),
        ("CompanionLion_R", (1.92, 2.18, 1.05), -72.0),
    ):
        o = bpy.data.objects.new(tag, seated_me)
        o.location = loc
        o.rotation_euler = Euler((0.0, 0.0, math.radians(rdeg)), "XYZ")
        o.scale = (0.76, 0.76, 0.76)
        col.objects.link(o)

    # Inner stepped plinth supporting the 4 standing lions (z=0.55..1.24)
    bm_p = bmesh.new()
    for (hw_x, hw_y, z0, z1) in (
        (2.15, 2.34, 0.52, 0.96),
        (1.88, 2.08, 0.96, 1.23),
    ):
        bmesh.ops.create_cube(bm_p, size=1.0)
        for v in bm_p.verts[-8:]:
            v.co = Vector((v.co.x * hw_x * 2.0, v.co.y * hw_y * 2.0, z0 + (v.co.z + 0.5) * (z1 - z0)))
    bm_p.normal_update()
    me_p = bpy.data.meshes.new("Inner_SteppedLionBase")
    bm_p.to_mesh(me_p)
    bm_p.free()
    o_p = bpy.data.objects.new("Inner_SteppedLionBase", me_p)
    o_p.data.materials.append(stone_dry)
    col.objects.link(o_p)
    bake_stone_weathering(o_p, uv_scale=0.6, brown_under=0.0, groove_dark=0.52)
