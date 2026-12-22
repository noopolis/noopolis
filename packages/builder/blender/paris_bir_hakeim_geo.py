"""Geometry builders for Paris Metro Line 6 Bir-Hakeim station (platforms, ballast tracks, lattice roof, tiled walls, MP89 train)."""
import math
import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector

HALF_LEN = 41.2
TRACK_HALF = 3.05
OUTER_HALF = 8.26
TRACK_BED_Z = -0.96
BAY_COUNT = 14
BAY_STEP = (HALF_LEN * 2.0) / BAY_COUNT

# Straight-pitched Bir-Hakeim roof profile (no round arch):
EAVE_OUT_T, EAVE_OUT_Z = 8.22, 3.68
EAVE_IN_T, EAVE_IN_Z = 4.30, 4.95
MID_T, MID_Z = 2.05, 6.62
RIDGE_T, RIDGE_Z = 0.0, 7.42


def to_b(s: float, t: float, h: float) -> Vector:
    """Maps station (s along track, t across track, h above platY) to Blender XYZ so glTF Y-up matches world."""
    return Vector((s, -t, h))


def new_bm_obj(col: bpy.types.Collection, name: str, bm: bmesh.types.BMesh, mat: bpy.types.Material, uv_scale: float = 1.0) -> bpy.types.Object:
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    uv_layer = bm.loops.layers.uv.verify()
    for face in bm.faces:
        n = face.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in face.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                u, v = co.x * uv_scale, co.y * uv_scale
            elif ay >= ax:
                u, v = co.x * uv_scale, co.z * uv_scale
            else:
                u, v = co.y * uv_scale, co.z * uv_scale
            loop[uv_layer].uv = (u, v)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    col.objects.link(obj)
    return obj


def add_box(bm: bmesh.types.BMesh, s0: float, s1: float, t0: float, t1: float, z0: float, z1: float) -> None:
    p0, p1 = to_b(s0, t0, z0), to_b(s1, t1, z1)
    cx, cy, cz = (p0.x + p1.x) * 0.5, (p0.y + p1.y) * 0.5, (p0.z + p1.z) * 0.5
    sx, sy, sz = max(1e-4, abs(p1.x - p0.x)), max(1e-4, abs(p1.y - p0.y)), max(1e-4, abs(p1.z - p0.z))
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((cx, cy, cz)) @ Matrix.Diagonal((sx, sy, sz, 1.0)))


def add_strut(bm: bmesh.types.BMesh, a: Vector, b: Vector, w: float, h: float) -> None:
    delta = b - a
    length = delta.length
    if length < 1e-4:
        return
    mid = (a + b) * 0.5
    z_axis = delta.normalized()
    ref = Vector((0, 0, 1)) if abs(z_axis.z) < 0.92 else Vector((1, 0, 0))
    x_axis = ref.cross(z_axis).normalized()
    y_axis = z_axis.cross(x_axis).normalized()
    rot = Matrix((
        (x_axis.x * w, y_axis.x * h, z_axis.x * length, mid.x),
        (x_axis.y * w, y_axis.y * h, z_axis.y * length, mid.y),
        (x_axis.z * w, y_axis.z * h, z_axis.z * length, mid.z),
        (0.0, 0.0, 0.0, 1.0),
    ))
    bmesh.ops.create_cube(bm, size=1.0, matrix=rot)


def add_quad(bm: bmesh.types.BMesh, p0: Vector, p1: Vector, p2: Vector, p3: Vector) -> None:
    try:
        bm.faces.new([bm.verts.new(p) for p in (p0, p1, p2, p3)])
    except ValueError:
        pass


def build_platforms(col: bpy.types.Collection, mats: dict[str, bpy.types.Material]) -> None:
    bm_asph, bm_lime, bm_tact, bm_apron, bm_warn = bmesh.new(), bmesh.new(), bmesh.new(), bmesh.new(), bmesh.new()
    segs = 28
    ds = (HALF_LEN * 2.0) / segs
    for side in (1, -1):
        t_in, t_lip = side * TRACK_HALF, side * (TRACK_HALF - 0.04)
        t_cop, t_tact, t_out = side * (TRACK_HALF + 0.40), side * (TRACK_HALF + 0.84), side * OUTER_HALF
        for i in range(segs):
            sa, sb = -HALF_LEN + i * ds, -HALF_LEN + (i + 1) * ds
            add_box(bm_lime, sa, sb, min(t_lip, t_cop), max(t_lip, t_cop), -0.06, 0.010)
            add_box(bm_tact, sa, sb, min(t_cop, t_tact), max(t_cop, t_tact), -0.02, 0.011)
            for k in range(2):
                ta = t_tact + (t_out - t_tact) * (k / 2.0)
                tb = t_tact + (t_out - t_tact) * ((k + 1) / 2.0)
                add_box(bm_asph, sa, sb, min(ta, tb), max(ta, tb), -0.06, 0.008)
        add_box(bm_apron, -HALF_LEN, HALF_LEN, min(t_in, t_in + side * 0.14), max(t_in, t_in + side * 0.14), TRACK_BED_Z - 0.12, -0.06)
        for s_w in (-26.0, -10.0, 6.0, 22.0):
            add_box(bm_warn, s_w - 0.24, s_w + 0.24, t_in - side * 0.02, t_in + side * 0.01, -0.14, -0.05)

    new_bm_obj(col, "BH_Asphalt", bm_asph, mats["asphalt"], uv_scale=0.35)
    new_bm_obj(col, "BH_Coping", bm_lime, mats["limestone"], uv_scale=0.55)
    new_bm_obj(col, "BH_Tactile", bm_tact, mats["tactile"], uv_scale=1.25)
    new_bm_obj(col, "BH_Apron", bm_apron, mats["apron"], uv_scale=0.45)
    new_bm_obj(col, "BH_ApronWarn", bm_warn, mats["warn_yellow"], uv_scale=1.0)


def build_tracks(col: bpy.types.Collection, mats: dict[str, bpy.types.Material]) -> None:
    """High-density undulating grey granite ballast bed, grey wood sleepers, iron rail clips and Line 6 tire tracks."""
    bm_bal = bmesh.new()
    nx, ny = 128, 26
    rng = np.random.default_rng(17)
    grid = []
    for ix in range(nx + 1):
        s = -HALF_LEN + (HALF_LEN * 2.0) * (ix / nx)
        row = []
        for iy in range(ny + 1):
            t = -TRACK_HALF + (TRACK_HALF * 2.0) * (iy / ny)
            d_tr = min(abs(t + 1.55), abs(t - 1.55))
            crown = max(0.0, 1.0 - d_tr / 1.38) * 0.085
            bump = float(rng.uniform(-0.022, 0.026))
            row.append(bm_bal.verts.new(to_b(s, t, TRACK_BED_Z + crown + bump)))
        grid.append(row)
    for ix in range(nx):
        for iy in range(ny):
            bm_bal.faces.new((grid[ix][iy], grid[ix + 1][iy], grid[ix + 1][iy + 1], grid[ix][iy + 1]))
    new_bm_obj(col, "BH_Ballast", bm_bal, mats["ballast"], uv_scale=0.88)

    bm_slp, bm_rtop, bm_rside, bm_tire = bmesh.new(), bmesh.new(), bmesh.new(), bmesh.new()
    for track_t in (-1.55, 1.55):
        s = -HALF_LEN + 0.32
        while s < HALF_LEN - 0.32:
            # Weathered silver-grey wood sleeper + dark iron rail-seat tie plates
            add_box(bm_slp, s - 0.115, s + 0.115, track_t - 1.14, track_t + 1.14, TRACK_BED_Z + 0.02, TRACK_BED_Z + 0.145)
            for off in (-0.72, 0.72):
                add_box(bm_rside, s - 0.07, s + 0.07, track_t + off - 0.09, track_t + off + 0.09, TRACK_BED_Z + 0.142, TRACK_BED_Z + 0.165)
            s += 0.60
        for off in (-0.72, 0.72):
            rt = track_t + off
            add_box(bm_rside, -HALF_LEN, HALF_LEN, rt - 0.032, rt + 0.032, TRACK_BED_Z + 0.15, TRACK_BED_Z + 0.255)
            add_box(bm_rtop, -HALF_LEN, HALF_LEN, rt - 0.044, rt + 0.044, TRACK_BED_Z + 0.255, TRACK_BED_Z + 0.295)
        for off in (-0.98, 0.98):
            pt = track_t + off
            add_box(bm_rside, -HALF_LEN, HALF_LEN, pt - 0.08, pt + 0.08, TRACK_BED_Z + 0.145, TRACK_BED_Z + 0.205)
            add_box(bm_tire, -HALF_LEN, HALF_LEN, pt - 0.088, pt + 0.088, TRACK_BED_Z + 0.205, TRACK_BED_Z + 0.235)
        for off in (-1.22, 1.22):
            gt = track_t + off
            add_box(bm_rside, -HALF_LEN, HALF_LEN, gt - 0.022, gt + 0.022, TRACK_BED_Z + 0.20, TRACK_BED_Z + 0.36)
            add_box(bm_tire, -HALF_LEN, HALF_LEN, gt - 0.028, gt + 0.028, TRACK_BED_Z + 0.36, TRACK_BED_Z + 0.39)

    new_bm_obj(col, "BH_Sleepers", bm_slp, mats["sleeper"], uv_scale=0.95)
    new_bm_obj(col, "BH_RailWebs", bm_rside, mats["rail_side"], uv_scale=0.5)
    new_bm_obj(col, "BH_RailTops", bm_rtop, mats["rail_top"], uv_scale=0.5)
    new_bm_obj(col, "BH_TireTracks", bm_tire, mats["tire_track"], uv_scale=0.5)


def _add_lattice(bm_chord: bmesh.types.BMesh, bm_web: bmesh.types.BMesh, p0: Vector, p1: Vector, depth: float, panels: int) -> None:
    d_vec = Vector((0.0, 0.0, -depth))
    add_strut(bm_chord, p0, p1, 0.085, 0.085)
    add_strut(bm_chord, p0 + d_vec, p1 + d_vec, 0.080, 0.080)
    for k in range(panels):
        f0, f1 = k / panels, (k + 1) / panels
        a_top, b_top = p0.lerp(p1, f0), p0.lerp(p1, f1)
        a_bot, b_bot = a_top + d_vec, b_top + d_vec
        add_strut(bm_web, a_top, a_bot, 0.034, 0.034)
        add_strut(bm_web, a_bot if k % 2 == 0 else a_top, b_top if k % 2 == 0 else b_bot, 0.032, 0.032)
    add_strut(bm_web, p1, p1 + d_vec, 0.036, 0.036)


def build_roof_and_structure(col: bpy.types.Collection, mats: dict[str, bpy.types.Material]) -> list[dict]:
    bm_steel, bm_dark, bm_wood, bm_glass, bm_gable = bmesh.new(), bmesh.new(), bmesh.new(), bmesh.new(), bmesh.new()
    bm_lblue, bm_lwhite, bm_lbulb = bmesh.new(), bmesh.new(), bmesh.new()
    lamp_specs: list[dict] = []

    for i in range(BAY_COUNT + 1):
        s = -HALF_LEN + i * BAY_STEP
        for side in (1, -1):
            col_t = side * (OUTER_HALF - 0.22)
            add_box(bm_steel, s - 0.13, s + 0.13, col_t - 0.13, col_t + 0.13, 0.0, EAVE_OUT_Z)
            outer_pts = [
                to_b(s, col_t - side * 0.04, 1.90), to_b(s, col_t - side * 0.35, 2.75),
                to_b(s, col_t - side * 0.92, 3.45), to_b(s, col_t - side * 1.72, 3.92),
                to_b(s, side * EAVE_IN_T, EAVE_IN_Z - 0.34),
            ]
            top_a, top_b = to_b(s, col_t, EAVE_OUT_Z), to_b(s, side * EAVE_IN_T, EAVE_IN_Z)
            add_strut(bm_steel, top_a, top_b, 0.08, 0.11)
            for k in range(len(outer_pts) - 1):
                add_strut(bm_dark, outer_pts[k], outer_pts[k + 1], 0.055, 0.055)
                top_pt = top_a.lerp(top_b, (k + 1) / len(outer_pts))
                add_strut(bm_steel, outer_pts[k + 1], top_pt, 0.032, 0.032)
                add_strut(bm_steel, outer_pts[k], top_pt, 0.028, 0.028)
            _add_lattice(bm_steel, bm_dark, to_b(s, side * EAVE_IN_T, EAVE_IN_Z), to_b(s, side * MID_T, MID_Z), 0.38, 6)
            _add_lattice(bm_steel, bm_dark, to_b(s, side * MID_T, MID_Z), to_b(s, side * RIDGE_T, RIDGE_Z), 0.36, 5)

        if i == 0 or i == BAY_COUNT:
            for side in (1, -1):
                g_e, g_m, g_r = to_b(s, side * EAVE_IN_T, EAVE_IN_Z), to_b(s, side * MID_T, MID_Z), to_b(s, 0.0, RIDGE_Z)
                b_e, b_m, b_r = to_b(s, side * EAVE_IN_T, EAVE_IN_Z - 0.04), to_b(s, side * MID_T, EAVE_IN_Z - 0.04), to_b(s, 0.0, EAVE_IN_Z - 0.04)
                add_quad(bm_gable, g_e, g_m, b_m, b_e)
                add_quad(bm_gable, g_m, g_r, b_r, b_m)
                add_strut(bm_dark, b_e, b_r, 0.09, 0.11)
                for m in range(1, 8):
                    tm = side * (EAVE_IN_T * m / 8.0)
                    at = abs(tm)
                    zm = EAVE_IN_Z + (MID_Z - EAVE_IN_Z) * (EAVE_IN_T - at) / (EAVE_IN_T - MID_T) if at >= MID_T else MID_Z + (RIDGE_Z - MID_Z) * (MID_T - at) / MID_T
                    add_strut(bm_dark, to_b(s, tm, EAVE_IN_Z - 0.04), to_b(s, tm, zm), 0.036, 0.042)

    for i in range(BAY_COUNT):
        sa, sb = -HALF_LEN + i * BAY_STEP, -HALF_LEN + (i + 1) * BAY_STEP
        sc = (sa + sb) * 0.5
        for side in (1, -1):
            eo_a, eo_b = to_b(sa, side * EAVE_OUT_T, EAVE_OUT_Z), to_b(sb, side * EAVE_OUT_T, EAVE_OUT_Z)
            ei_a, ei_b = to_b(sa, side * EAVE_IN_T, EAVE_IN_Z), to_b(sb, side * EAVE_IN_T, EAVE_IN_Z)
            if side > 0:
                add_quad(bm_wood, eo_a, eo_b, ei_b, ei_a)
                add_quad(bm_dark, eo_a + Vector((0, 0, 0.08)), ei_a + Vector((0, 0, 0.08)), ei_b + Vector((0, 0, 0.08)), eo_b + Vector((0, 0, 0.08)))
            else:
                add_quad(bm_wood, eo_b, eo_a, ei_a, ei_b)
                add_quad(bm_dark, eo_b + Vector((0, 0, 0.08)), ei_b + Vector((0, 0, 0.08)), ei_a + Vector((0, 0, 0.08)), eo_a + Vector((0, 0, 0.08)))
            _add_lattice(bm_steel, bm_dark, to_b(sa, side * EAVE_IN_T, EAVE_IN_Z), to_b(sb, side * EAVE_IN_T, EAVE_IN_Z), 0.36, 6)
            for pt_t, pt_z in ((MID_T, MID_Z), (3.18, 5.78), (1.02, 7.02)):
                add_strut(bm_steel, to_b(sa, side * pt_t, pt_z - 0.06), to_b(sb, side * pt_t, pt_z - 0.06), 0.055, 0.075)
            m_a, m_b = to_b(sa, side * MID_T, MID_Z), to_b(sb, side * MID_T, MID_Z)
            r_a, r_b = to_b(sa, 0.0, RIDGE_Z), to_b(sb, 0.0, RIDGE_Z)
            if side > 0:
                add_quad(bm_glass, ei_a, ei_b, m_b, m_a)
                add_quad(bm_glass, m_a, m_b, r_b, r_a)
            else:
                add_quad(bm_glass, ei_b, ei_a, m_a, m_b)
                add_quad(bm_glass, m_b, m_a, r_a, r_b)
            for j in range(1, 6):
                sj = sa + (BAY_STEP * j) / 6.0
                add_strut(bm_dark, to_b(sj, side * EAVE_IN_T, EAVE_IN_Z - 0.02), to_b(sj, side * MID_T, MID_Z - 0.02), 0.024, 0.032)
                add_strut(bm_dark, to_b(sj, side * MID_T, MID_Z - 0.02), to_b(sj, 0.0, RIDGE_Z - 0.02), 0.024, 0.032)

            lamp_t = side * 4.88
            lamp_z_top = EAVE_IN_Z - (abs(lamp_t) - EAVE_IN_T) / (EAVE_OUT_T - EAVE_IN_T) * (EAVE_IN_Z - EAVE_OUT_Z)
            lamp_z = 3.46
            add_strut(bm_lblue, to_b(sc, lamp_t, lamp_z + 0.14), to_b(sc, lamp_t, lamp_z_top), 0.022, 0.022)
            bmesh.ops.create_cone(bm_lblue, cap_ends=True, cap_tris=False, segments=14, radius1=0.075, radius2=0.045, depth=0.14, matrix=Matrix.Translation(to_b(sc, lamp_t, lamp_z + 0.12)))
            bmesh.ops.create_cone(bm_lblue, cap_ends=False, cap_tris=False, segments=18, radius1=0.255, radius2=0.075, depth=0.115, matrix=Matrix.Translation(to_b(sc, lamp_t, lamp_z + 0.01)))
            bmesh.ops.create_cone(bm_lwhite, cap_ends=True, cap_tris=False, segments=16, radius1=0.245, radius2=0.070, depth=0.095, matrix=Matrix.Translation(to_b(sc, lamp_t, lamp_z + 0.002)))
            bmesh.ops.create_icosphere(bm_lbulb, subdivisions=2, radius=0.048, matrix=Matrix.Translation(to_b(sc, lamp_t, lamp_z - 0.035)))
            lamp_specs.append({"type": "POINT", "pos": tuple(to_b(sc, lamp_t, lamp_z - 0.12)), "energy": 28.0, "color": (1.0, 0.97, 0.91), "radius": 0.32})
            # Upward daylight bounce from bright limestone coping onto the painted cream roof eaves planks
            lamp_specs.append({"type": "AREA", "pos": tuple(to_b(sc, side * 5.65, 2.25)), "sx": 5.8, "sy": 2.8, "energy": 36.0, "color": (1.0, 0.975, 0.92), "rot": (math.pi, 0.0, 0.0)})
        add_strut(bm_dark, to_b(sa, 0.0, RIDGE_Z - 0.05), to_b(sb, 0.0, RIDGE_Z - 0.05), 0.085, 0.095)

    new_bm_obj(col, "BH_SteelTrusses", bm_steel, mats["steel"], uv_scale=0.6)
    new_bm_obj(col, "BH_SteelWeb", bm_dark, mats["steel_dark"], uv_scale=0.6)
    new_bm_obj(col, "BH_WoodEaves", bm_wood, mats["wood_eaves"], uv_scale=0.35)
    sky_obj = new_bm_obj(col, "BH_SkylightGlass", bm_glass, mats["skylight_glass"], uv_scale=0.28)
    sky_obj.visible_shadow = False
    gable_obj = new_bm_obj(col, "BH_YellowGable", bm_gable, mats["yellow_gable"], uv_scale=0.4)
    gable_obj.visible_shadow = False
    new_bm_obj(col, "BH_LampBlue", bm_lblue, mats["enamel_blue"], uv_scale=1.0)
    new_bm_obj(col, "BH_LampWhite", bm_lwhite, mats["enamel_white"], uv_scale=1.0)
    new_bm_obj(col, "BH_LampBulb", bm_lbulb, mats["lamp_bulb"], uv_scale=1.0)
    return lamp_specs


def _add_wall_enamel_sign(col: bpy.types.Collection, mats: dict[str, bpy.types.Material], s_pos: float, side: int, idx: int) -> None:
    wall_t, face_t = side * (OUTER_HALF - 0.12), side * (OUTER_HALF - 0.165)
    bm_navy, bm_brown, bm_w = bmesh.new(), bmesh.new(), bmesh.new()
    w = 1.56
    add_box(bm_navy, s_pos - w / 2, s_pos + w / 2, min(wall_t, face_t), max(wall_t, face_t), 2.38, 2.86)
    add_box(bm_brown, s_pos - w / 2 + 0.02, s_pos + w / 2 - 0.02, min(face_t, face_t - side * 0.008), max(face_t, face_t - side * 0.008), 2.18, 2.38)
    add_box(bm_w, s_pos - w / 2 + 0.02, s_pos + w / 2 - 0.02, min(face_t, face_t - side * 0.010), max(face_t, face_t - side * 0.010), 2.37, 2.39)
    new_bm_obj(col, f"BH_SignNavy_{idx}", bm_navy, mats["sign_navy"], uv_scale=1.0)
    new_bm_obj(col, f"BH_SignBrown_{idx}", bm_brown, mats["sign_brown"], uv_scale=1.0)
    new_bm_obj(col, f"BH_SignLine_{idx}", bm_w, mats["sign_white"], uv_scale=1.0)
    for text, size, z_c, tag in (("Bir-Hakeim", 0.24, 2.54, "Main"), ("Tour Eiffel", 0.115, 2.24, "Sub")):
        curve = bpy.data.curves.new(name=f"SignTxt_{tag}_{idx}", type="FONT")
        curve.body, curve.size, curve.align_x, curve.extrude = text, size, "CENTER", 0.004
        tobj = bpy.data.objects.new(f"BH_SignTxt_{tag}_{idx}", curve)
        col.objects.link(tobj)
        tobj.location = to_b(s_pos, face_t - side * 0.012, z_c)
        tobj.rotation_euler = (math.pi / 2.0, 0.0, 0.0 if side > 0 else math.pi)
        bpy.ops.object.select_all(action="DESELECT")
        tobj.select_set(True)
        bpy.context.view_layer.objects.active = tobj
        bpy.ops.object.convert(target="MESH")
        tobj.data.materials.append(mats["sign_white"])


def build_walls_posters_and_furniture(col: bpy.types.Collection, mats: dict[str, bpy.types.Material], lamp_specs: list[dict]) -> None:
    bm_tile, bm_skirt, bm_frame, bm_tube, bm_rail, bm_seat, bm_lift = (bmesh.new() for _ in range(7))
    poster_bms = [bmesh.new() for _ in range(4)]

    for side in (1, -1):
        wall_t, in_t = side * (OUTER_HALF - 0.08), side * (OUTER_HALF - 0.16)
        for i in range(BAY_COUNT):
            sa, sb = -HALF_LEN + i * BAY_STEP, -HALF_LEN + (i + 1) * BAY_STEP
            add_box(bm_skirt, sa, sb, min(wall_t + side * 0.08, in_t), max(wall_t + side * 0.08, in_t), -0.35, 0.24)
            add_box(bm_tile, sa, sb, min(wall_t + side * 0.08, in_t), max(wall_t + side * 0.08, in_t), 0.24, EAVE_OUT_Z + 0.04)
            add_box(bm_frame, sa + 0.35, sb - 0.35, min(in_t, in_t - side * 0.09), max(in_t, in_t - side * 0.09), 3.04, 3.52)

        for b in range(1, BAY_COUNT - 1, 2):
            sc = -HALF_LEN + (b + 0.5) * BAY_STEP
            if side < 0 and b == 5:
                continue
            pw, ph, py0, ft = 3.70, 2.02, 0.66, in_t - side * 0.03
            add_box(bm_frame, sc - pw / 2 - 0.07, sc + pw / 2 + 0.07, min(in_t, ft), max(in_t, ft), py0 - 0.07, py0 + ph + 0.07)
            p_bm = poster_bms[(b + (0 if side > 0 else 2)) % 4]
            uv_l = p_bm.loops.layers.uv.verify()
            pf = ft - side * 0.012
            v0, v1 = p_bm.verts.new(to_b(sc - pw / 2, pf, py0)), p_bm.verts.new(to_b(sc + pw / 2, pf, py0))
            v2, v3 = p_bm.verts.new(to_b(sc + pw / 2, pf, py0 + ph)), p_bm.verts.new(to_b(sc - pw / 2, pf, py0 + ph))
            face = p_bm.faces.new((v0, v1, v2, v3) if side > 0 else (v1, v0, v3, v2))
            for lp, uv in zip(face.loops, ((0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0))):
                lp[uv_l].uv = uv
            lt = in_t - side * 0.24
            for ds_t in (-0.95, 0.95):
                add_box(bm_frame, sc + ds_t - 0.68, sc + ds_t + 0.68, lt - 0.06, lt + 0.06, py0 + ph + 0.24, py0 + ph + 0.30)
                add_box(bm_tube, sc + ds_t - 0.62, sc + ds_t + 0.62, lt - 0.035, lt + 0.035, py0 + ph + 0.20, py0 + ph + 0.24)
            lamp_specs.append({"type": "AREA", "pos": tuple(to_b(sc, in_t - side * 0.32, py0 + ph + 0.16)), "sx": 3.0, "sy": 0.25, "energy": 28.0, "color": (1.0, 0.97, 0.92), "rot": (0.35 * side, 0.0, 0.0)})

        for s_b in (-16.5, -1.5, 16.0):
            bt0 = in_t - side * 0.48
            add_box(bm_tile, s_b - 1.45, s_b + 1.45, min(in_t, bt0), max(in_t, bt0), 0.0, 0.40)
            for dx in (-0.92, 0.0, 0.92):
                st = in_t - side * 0.25
                add_box(bm_seat, s_b + dx - 0.22, s_b + dx + 0.22, st - 0.18, st + 0.18, 0.40, 0.45)
                add_box(bm_seat, s_b + dx - 0.22, s_b + dx + 0.22, min(in_t - side * 0.06, in_t - side * 0.11), max(in_t - side * 0.06, in_t - side * 0.11), 0.44, 0.80)

        rs0, rs1 = (-9.0, -0.5) if side < 0 else (-2.8, 5.2)
        rt = side * (TRACK_HALF + 2.55)
        add_strut(bm_rail, to_b(rs0, rt, 1.04), to_b(rs1, rt, 1.04), 0.048, 0.048)
        add_strut(bm_rail, to_b(rs0, rt, 0.92), to_b(rs1, rt, 0.92), 0.026, 0.026)
        add_strut(bm_rail, to_b(rs0, rt, 0.14), to_b(rs1, rt, 0.14), 0.032, 0.032)
        add_strut(bm_rail, to_b(rs0, rt, 1.04), to_b(rs0, in_t, 1.04), 0.048, 0.048)
        add_strut(bm_rail, to_b(rs1, rt, 1.04), to_b(rs1, in_t, 1.04), 0.048, 0.048)
        sp = rs0
        while sp <= rs1 + 0.01:
            add_strut(bm_rail, to_b(sp, rt, 0.01), to_b(sp, rt, 1.04), 0.020, 0.020)
            sp += 0.22

    add_box(bm_lift, 6.2, 9.0, 6.10, 7.95, 0.0, 2.65)
    add_box(bm_frame, 6.15, 9.05, 6.05, 8.00, 2.65, 2.82)

    new_bm_obj(col, "BH_MetroTileWalls", bm_tile, mats["metro_tile"], uv_scale=0.80)
    new_bm_obj(col, "BH_WallSkirt", bm_skirt, mats["wall_skirt"], uv_scale=0.5)
    new_bm_obj(col, "BH_WallFrames", bm_frame, mats["steel_dark"], uv_scale=0.6)
    new_bm_obj(col, "BH_PosterTubes", bm_tube, mats["tube_glow"], uv_scale=1.0)
    new_bm_obj(col, "BH_StairRailings", bm_rail, mats["railing"], uv_scale=1.0)
    new_bm_obj(col, "BH_ShellSeats", bm_seat, mats["shell_seat"], uv_scale=1.0)
    new_bm_obj(col, "BH_LiftGreen", bm_lift, mats["lift_green"], uv_scale=0.5)

    for i, p_bm in enumerate(poster_bms):
        if len(p_bm.faces):
            mesh = bpy.data.meshes.new(f"BH_Poster_{i}")
            p_bm.to_mesh(mesh)
            p_bm.free()
            mesh.materials.append(mats[f"poster_{i}"])
            col.objects.link(bpy.data.objects.new(f"BH_Poster_{i}", mesh))
        else:
            p_bm.free()
    _add_wall_enamel_sign(col, mats, -8.5, -1, 0)
    _add_wall_enamel_sign(col, mats, 16.0, -1, 1)
    _add_wall_enamel_sign(col, mats, 16.0, 1, 2)


def build_distant_metro_train(col: bpy.types.Collection, mats: dict[str, bpy.types.Material]) -> None:
    """Adds an RATP Line 6 MP89 metro train far down the track under the yellow glass gable."""
    bm_body, bm_roof, bm_mint, bm_glass, bm_hl = (bmesh.new() for _ in range(5))
    s0, s1, tc, hw = 23.0, 41.0, 1.55, 1.18
    z_floor, z_top = TRACK_BED_Z + 0.42, TRACK_BED_Z + 3.28
    add_box(bm_body, s0 + 0.45, s1, tc - hw, tc + hw, z_floor + 0.22, z_top - 0.18)
    add_box(bm_body, s0 + 0.05, s0 + 0.50, tc - hw + 0.04, tc + hw - 0.04, z_floor + 0.24, z_floor + 1.38)
    add_box(bm_body, s0 + 0.45, s1, tc - hw + 0.18, tc + hw - 0.18, z_floor - 0.16, z_floor + 0.24)
    add_box(bm_roof, s0 + 0.30, s1, tc - hw + 0.06, tc + hw - 0.06, z_top - 0.18, z_top + 0.08)
    add_box(bm_mint, s0 + 0.02, s0 + 0.52, tc - hw - 0.01, tc + hw + 0.01, z_floor + 0.88, z_floor + 1.16)
    add_box(bm_mint, s0 + 0.45, s1, tc - hw - 0.015, tc + hw + 0.015, z_floor + 0.88, z_floor + 1.16)
    add_quad(bm_glass, to_b(s0 + 0.04, tc - hw + 0.10, z_floor + 1.36), to_b(s0 + 0.04, tc + hw - 0.10, z_floor + 1.36), to_b(s0 + 0.38, tc + hw - 0.10, z_top - 0.20), to_b(s0 + 0.38, tc - hw + 0.10, z_top - 0.20))
    add_box(bm_glass, s0 + 0.55, s1 - 0.4, tc - hw - 0.012, tc + hw + 0.012, z_floor + 1.36, z_top - 0.44)
    for dt in (-0.72, 0.72):
        add_box(bm_hl, s0 - 0.01, s0 + 0.06, tc + dt - 0.11, tc + dt + 0.11, z_floor + 0.62, z_floor + 0.76)

    new_bm_obj(col, "BH_TrainBody", bm_body, mats["train_body"], uv_scale=0.5)
    new_bm_obj(col, "BH_TrainRoof", bm_roof, mats["train_roof"], uv_scale=0.5)
    new_bm_obj(col, "BH_TrainMint", bm_mint, mats["train_mint"], uv_scale=0.5)
    new_bm_obj(col, "BH_TrainGlass", bm_glass, mats["train_glass"], uv_scale=0.5)
    new_bm_obj(col, "BH_TrainHeadlights", bm_hl, mats["train_headlight"], uv_scale=1.0)
