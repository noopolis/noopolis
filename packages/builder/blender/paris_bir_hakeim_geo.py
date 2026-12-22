"""Geometry builders for Paris Metro Line 6 Bir-Hakeim station (viaduct columns, platforms, cut-in stairs, ballast tracks, zinc/glass roof, tiled interior and stone/iron exterior)."""
import math
import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector

HALF_LEN = 41.2
# Rail axes at +/-1.60 m; real Line 6 train width 2.44 m spans +/-2.82 m; platform coping lip at +/-2.90 m leaves 8 cm gap.
TRACK_AXIS = 1.60
TRACK_HALF = 2.94
LIP_OFFSET = 2.90
OUTER_HALF = 8.26
# Rail tops at TRACK_BED_Z + 0.295 = -0.768 m: where the live wheels run (0.32 map units under the platform).
TRACK_BED_Z = -1.063
GROUND_DROP_Z = -6.72
BAY_COUNT = 14
BAY_STEP = (HALF_LEN * 2.0) / BAY_COUNT

# Straight-pitched Bir-Hakeim roof profile:
EAVE_OUT_T, EAVE_OUT_Z = 8.22, 3.68
EAVE_IN_T, EAVE_IN_Z = 4.30, 4.95
MID_T, MID_Z = 2.05, 6.62
RIDGE_T, RIDGE_Z = 0.0, 7.42

# Real cut-in stairwells on both platforms, strictly clear of benches (-16.5, -1.5, +16.0) and walking lanes.
STAIR_WELLS = {
    1: (3.5, 11.5, 5.75, 7.90),
    -1: (-11.5, -3.5, -7.90, -5.75),
}


def to_b(s: float, t: float, h: float) -> Vector:
    """Maps station (s along track, t across track, h above platY) to Blender XYZ so glTF Y-up matches world."""
    return Vector((s, -t, h))


def new_bm_obj(col: bpy.types.Collection, name: str, bm: bmesh.types.BMesh, mat: bpy.types.Material, uv_scale: float = 1.0, panels: int = 0) -> bpy.types.Object:
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if panels:
        # Open roof panels have no inside, so the solver turns some of them round: face them all up (+1) or down (-1).
        bmesh.ops.reverse_faces(bm, faces=[f for f in bm.faces if any(e.is_boundary for e in f.edges) and f.normal.z * panels < 0])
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


def build_platforms_and_stairs(col: bpy.types.Collection, mats: dict[str, bpy.types.Material]) -> None:
    """Platforms with exact 8 cm gap to 2.44 m trains, real floor-cut descending stairs to closed landings with doors, and end railings."""
    bm_asph, bm_lime, bm_tact, bm_apron, bm_warn = (bmesh.new() for _ in range(5))
    bm_stair_stone, bm_stair_wall, bm_door, bm_rail = (bmesh.new() for _ in range(4))

    for side in (1, -1):
        t_in, t_lip = side * TRACK_HALF, side * LIP_OFFSET
        t_cop, t_tact, t_out = side * (TRACK_HALF + 0.40), side * (TRACK_HALF + 0.84), side * OUTER_HALF
        ws0, ws1, wt0, wt1 = STAIR_WELLS[side]
        s_cuts = sorted({-HALF_LEN, -28.0, -14.0, ws0, ws1, 14.0, 28.0, HALF_LEN})
        t_well_near = wt0 if side > 0 else wt1
        t_well_far = wt1 if side > 0 else wt0
        t_bands = sorted([t_tact, t_well_near, t_well_far, t_out])

        for sa, sb in zip(s_cuts, s_cuts[1:]):
            if sb - sa < 0.05:
                continue
            add_box(bm_lime, sa, sb, min(t_lip, t_cop), max(t_lip, t_cop), -0.06, 0.010)
            add_box(bm_tact, sa, sb, min(t_cop, t_tact), max(t_cop, t_tact), -0.02, 0.011)
            in_well_s = (sa >= ws0 - 0.01 and sb <= ws1 + 0.01)
            for ta, tb in zip(t_bands, t_bands[1:]):
                in_well_t = (ta >= wt0 - 0.01 and tb <= wt1 + 0.01)
                if in_well_s and in_well_t:
                    continue  # Real floor cutout for descending stairwell!
                add_box(bm_asph, sa, sb, ta, tb, -0.06, 0.008)

        add_box(bm_apron, -HALF_LEN, HALF_LEN, min(t_in, t_in + side * 0.14), max(t_in, t_in + side * 0.14), TRACK_BED_Z - 0.12, -0.06)
        for s_w in (-26.0, -10.0, 6.0, 22.0):
            add_box(bm_warn, s_w - 0.24, s_w + 0.24, min(t_in - side * 0.01, t_in + side * 0.01), max(t_in - side * 0.01, t_in + side * 0.01), -0.14, -0.05)

        # Build real descending steps, enclosed tiled stairwell walls, closed bottom landing, and framed access door.
        steps = 12
        land_z = -2.40
        stair_len = 5.4
        entry_s = ws0 if side > 0 else ws1
        dir_s = 1.0 if side > 0 else -1.0
        for k in range(steps):
            sa = entry_s + dir_s * (k / steps) * stair_len
            sb = entry_s + dir_s * ((k + 1) / steps) * stair_len
            z_top = -(k + 1) * (abs(land_z) / steps)
            add_box(bm_stair_stone, min(sa, sb), max(sa, sb), wt0, wt1, land_z - 0.12, z_top)
        # Closed lower concourse landing floor and enclosing stairwell walls + soffit.
        l_s0 = entry_s + dir_s * stair_len
        l_s1 = ws1 if side > 0 else ws0
        add_box(bm_stair_stone, min(l_s0, l_s1), max(l_s0, l_s1), wt0, wt1, land_z - 0.14, land_z)
        add_box(bm_stair_wall, ws0, ws1, t_well_near - side * 0.10, t_well_near, land_z - 0.14, 0.02)
        add_box(bm_stair_wall, ws0, ws1, t_well_far, t_well_far + side * 0.10, land_z - 0.14, 0.02)
        add_box(bm_stair_wall, l_s1 - dir_s * 0.12, l_s1 + dir_s * 0.04, wt0, wt1, land_z - 0.14, 0.02)
        # First riser: closes the gap between the platform slab and the first step.
        add_box(bm_stair_stone, entry_s - 0.04, entry_s + 0.04, wt0, wt1, -0.24, 0.004)
        # Framed dark-steel & glazed lower concourse access door at the closed landing end.
        door_s = l_s1 - dir_s * 0.16
        t_mid = (wt0 + wt1) * 0.5
        add_box(bm_rail, door_s - 0.04, door_s + 0.04, t_mid - 0.88, t_mid + 0.88, land_z, land_z + 2.18)
        add_box(bm_door, door_s - 0.05, door_s + 0.05, t_mid - 0.76, t_mid + 0.76, land_z + 0.04, land_z + 2.08)

        # Dark-iron stair railings strictly along the 3 closed edges of the real stairwell cutout (entry end open!).
        rt = t_well_near - side * 0.04
        end_s = ws1 if side > 0 else ws0
        t_wall = side * (OUTER_HALF - 0.18)
        for hz, rad in ((1.04, 0.046), (0.92, 0.024), (0.14, 0.028)):
            add_strut(bm_rail, to_b(ws0, rt, hz), to_b(ws1, rt, hz), rad, rad)
            add_strut(bm_rail, to_b(end_s, rt, hz), to_b(end_s, t_wall, hz), rad, rad)
        sp = ws0
        while sp <= ws1 + 0.01:
            add_strut(bm_rail, to_b(sp, rt, 0.01), to_b(sp, rt, 1.04), 0.020, 0.020)
            sp += 0.22
        for k in range(1, 10):
            tk = rt + (t_wall - rt) * (k / 10.0)
            add_strut(bm_rail, to_b(end_s, tk, 0.01), to_b(end_s, tk, 1.04), 0.020, 0.020)

        # Solid dark-iron safety end railings closing BOTH elevated platform ends (s = -HALF_LEN and +HALF_LEN).
        for s_end in (-HALF_LEN + 0.14, HALF_LEN - 0.14):
            t_e0 = side * (TRACK_HALF + 0.08)
            t_e1 = side * (OUTER_HALF - 0.18)
            for hz, rad in ((1.12, 0.048), (0.60, 0.026), (0.12, 0.030)):
                add_strut(bm_rail, to_b(s_end, t_e0, hz), to_b(s_end, t_e1, hz), rad, rad)
            n_bal = 22
            for k in range(n_bal + 1):
                tk = t_e0 + (t_e1 - t_e0) * (k / n_bal)
                add_strut(bm_rail, to_b(s_end, tk, 0.01), to_b(s_end, tk, 1.12), 0.022, 0.022)

    new_bm_obj(col, "BH_Asphalt", bm_asph, mats["asphalt"], uv_scale=0.35)
    new_bm_obj(col, "BH_Coping", bm_lime, mats["limestone"], uv_scale=0.55)
    new_bm_obj(col, "BH_Tactile", bm_tact, mats["tactile"], uv_scale=1.25)
    new_bm_obj(col, "BH_Apron", bm_apron, mats["apron"], uv_scale=0.45)
    new_bm_obj(col, "BH_ApronWarn", bm_warn, mats["warn_yellow"], uv_scale=1.0)
    new_bm_obj(col, "BH_StairSteps", bm_stair_stone, mats["limestone"], uv_scale=0.55)
    new_bm_obj(col, "BH_StairWalls", bm_stair_wall, mats["metro_tile"], uv_scale=0.75)
    new_bm_obj(col, "BH_StairDoor", bm_door, mats["exterior_stone"], uv_scale=0.5)
    new_bm_obj(col, "BH_StairRailings", bm_rail, mats["railing"], uv_scale=1.0)


def build_tracks(col: bpy.types.Collection, mats: dict[str, bpy.types.Material]) -> None:
    """High-density undulating grey granite ballast bed, grey wood sleepers, iron rail clips and Line 6 tire tracks at +/-1.60 m."""
    bm_bal = bmesh.new()
    nx, ny = 128, 26
    rng = np.random.default_rng(17)
    grid = []
    for ix in range(nx + 1):
        s = -HALF_LEN + (HALF_LEN * 2.0) * (ix / nx)
        row = []
        for iy in range(ny + 1):
            t = -TRACK_HALF + (TRACK_HALF * 2.0) * (iy / ny)
            d_tr = min(abs(t + TRACK_AXIS), abs(t - TRACK_AXIS))
            crown = max(0.0, 1.0 - d_tr / 1.38) * 0.085
            bump = float(rng.uniform(-0.022, 0.026))
            row.append(bm_bal.verts.new(to_b(s, t, TRACK_BED_Z + crown + bump)))
        grid.append(row)
    for ix in range(nx):
        for iy in range(ny):
            bm_bal.faces.new((grid[ix][iy], grid[ix + 1][iy], grid[ix + 1][iy + 1], grid[ix][iy + 1]))
    new_bm_obj(col, "BH_Ballast", bm_bal, mats["ballast"], uv_scale=0.88)

    bm_slp, bm_rtop, bm_rside, bm_tire = bmesh.new(), bmesh.new(), bmesh.new(), bmesh.new()
    for track_t in (-TRACK_AXIS, TRACK_AXIS):
        s = -HALF_LEN + 0.32
        while s < HALF_LEN - 0.32:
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
        for off in (-1.20, 1.20):
            gt = track_t + off
            add_box(bm_rside, -HALF_LEN, HALF_LEN, gt - 0.022, gt + 0.022, TRACK_BED_Z + 0.20, TRACK_BED_Z + 0.34)
            add_box(bm_tire, -HALF_LEN, HALF_LEN, gt - 0.028, gt + 0.028, TRACK_BED_Z + 0.34, TRACK_BED_Z + 0.37)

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
    bm_steel, bm_dark, bm_wood, bm_zinc, bm_glass, bm_gable = (bmesh.new() for _ in range(6))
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
            z_off = Vector((0.0, 0.0, 0.10))
            # Underside cream painted wood eaves + exterior Parisian grey standing-seam zinc roof cladding!
            if side > 0:
                add_quad(bm_wood, eo_a, eo_b, ei_b, ei_a)
                add_quad(bm_zinc, eo_a + z_off, ei_a + z_off, ei_b + z_off, eo_b + z_off)
            else:
                add_quad(bm_wood, eo_b, eo_a, ei_a, ei_b)
                add_quad(bm_zinc, eo_b + z_off, ei_b + z_off, ei_a + z_off, eo_a + z_off)
            for j in range(5):
                sj = sa + (BAY_STEP * (j + 0.5)) / 5.0
                add_strut(bm_zinc, to_b(sj, side * EAVE_OUT_T, EAVE_OUT_Z + 0.13), to_b(sj, side * EAVE_IN_T, EAVE_IN_Z + 0.13), 0.032, 0.045)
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
                add_strut(bm_dark, to_b(sj, side * EAVE_IN_T, EAVE_IN_Z), to_b(sj, side * MID_T, MID_Z), 0.030, 0.056)
                add_strut(bm_dark, to_b(sj, side * MID_T, MID_Z), to_b(sj, 0.0, RIDGE_Z), 0.030, 0.056)

            lamp_t = side * 4.88
            lamp_z_top = EAVE_IN_Z - (abs(lamp_t) - EAVE_IN_T) / (EAVE_OUT_T - EAVE_IN_T) * (EAVE_IN_Z - EAVE_OUT_Z)
            lamp_z = 3.46
            add_strut(bm_lblue, to_b(sc, lamp_t, lamp_z + 0.14), to_b(sc, lamp_t, lamp_z_top), 0.022, 0.022)
            bmesh.ops.create_cone(bm_lblue, cap_ends=True, cap_tris=False, segments=14, radius1=0.075, radius2=0.045, depth=0.14, matrix=Matrix.Translation(to_b(sc, lamp_t, lamp_z + 0.12)))
            bmesh.ops.create_cone(bm_lblue, cap_ends=False, cap_tris=False, segments=18, radius1=0.255, radius2=0.075, depth=0.115, matrix=Matrix.Translation(to_b(sc, lamp_t, lamp_z + 0.01)))
            bmesh.ops.create_cone(bm_lwhite, cap_ends=True, cap_tris=False, segments=16, radius1=0.245, radius2=0.070, depth=0.095, matrix=Matrix.Translation(to_b(sc, lamp_t, lamp_z + 0.002)))
            bmesh.ops.create_icosphere(bm_lbulb, subdivisions=2, radius=0.048, matrix=Matrix.Translation(to_b(sc, lamp_t, lamp_z - 0.035)))
            lamp_specs.append({"type": "POINT", "pos": tuple(to_b(sc, lamp_t, lamp_z - 0.12)), "energy": 34.0, "color": (1.0, 0.96, 0.89), "radius": 0.35})
            # Continuous upward warm bounce across ALL 14 bays so painted cream eaves have zero dark band at night.
            lamp_specs.append({"type": "AREA", "pos": tuple(to_b(sc, side * 6.05, 2.35)), "sx": 6.0, "sy": 3.2, "energy": 44.0, "color": (1.0, 0.97, 0.91), "rot": (math.pi, 0.0, 0.0)})
        add_strut(bm_dark, to_b(sa, 0.0, RIDGE_Z - 0.05), to_b(sb, 0.0, RIDGE_Z - 0.05), 0.085, 0.095)

    new_bm_obj(col, "BH_SteelTrusses", bm_steel, mats["steel"], uv_scale=0.6)
    new_bm_obj(col, "BH_SteelWeb", bm_dark, mats["steel_dark"], uv_scale=0.6)
    new_bm_obj(col, "BH_WoodEaves", bm_wood, mats["wood_eaves"], uv_scale=0.35, panels=-1)
    new_bm_obj(col, "BH_RoofZinc", bm_zinc, mats["roof_zinc"], uv_scale=0.35, panels=1)
    sky_obj = new_bm_obj(col, "BH_SkylightGlass", bm_glass, mats["skylight_glass"], uv_scale=0.28, panels=1)
    sky_obj.visible_shadow = False
    gable_obj = new_bm_obj(col, "BH_YellowGable", bm_gable, mats["yellow_gable"], uv_scale=0.4)
    gable_obj.visible_shadow = False
    new_bm_obj(col, "BH_LampBlue", bm_lblue, mats["enamel_blue"], uv_scale=1.0)
    new_bm_obj(col, "BH_LampWhite", bm_lwhite, mats["enamel_white"], uv_scale=1.0)
    new_bm_obj(col, "BH_LampBulb", bm_lbulb, mats["lamp_bulb"], uv_scale=1.0)
    return lamp_specs
