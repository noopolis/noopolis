"""Builds and Cycles-bakes Paris Metro Line 6 Bir-Hakeim station GLB with dual GI lightmaps."""
import math
import os
import sys
import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from station_bake_utils import (
    bake_station_dual_lightmaps,
    make_asphalt_maps,
    make_ballast_maps,
    make_limestone_maps,
    make_metro_tile_maps,
    make_pbr_material,
    make_steel_maps,
    make_tactile_stud_maps,
    make_timber_sleeper_maps,
    make_wood_plank_maps,
    save_image,
)

HALF_LEN = 41.2
TRACK_HALF = 3.05
OUTER_HALF = 8.26
TRACK_BED_Z = -0.96
BAY_COUNT = 14
BAY_STEP = (HALF_LEN * 2.0) / BAY_COUNT

# Exact straight-pitched Bir-Hakeim roof profile (no round arch):
# outer wall -> wood eaves knee -> lower glass pitch -> upper ridge pitch.
EAVE_OUT_T, EAVE_OUT_Z = 8.22, 3.68
EAVE_IN_T, EAVE_IN_Z = 4.30, 4.95
MID_T, MID_Z = 2.05, 6.62
RIDGE_T, RIDGE_Z = 0.0, 7.42


def to_b(s: float, t: float, h: float) -> Vector:
    """Maps station (s along track, t across track, h above platY) to Blender XYZ so glTF Y-up matches world."""
    return Vector((s, -t, h))


def _new_bm_obj(col: bpy.types.Collection, name: str, bm: bmesh.types.BMesh, mat: bpy.types.Material, uv_scale: float = 1.0) -> bpy.types.Object:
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


def _add_box(bm: bmesh.types.BMesh, s0: float, s1: float, t0: float, t1: float, z0: float, z1: float) -> None:
    p0, p1 = to_b(s0, t0, z0), to_b(s1, t1, z1)
    cx, cy, cz = (p0.x + p1.x) * 0.5, (p0.y + p1.y) * 0.5, (p0.z + p1.z) * 0.5
    sx, sy, sz = max(1e-4, abs(p1.x - p0.x)), max(1e-4, abs(p1.y - p0.y)), max(1e-4, abs(p1.z - p0.z))
    mat = Matrix.Translation((cx, cy, cz)) @ Matrix.Diagonal((sx, sy, sz, 1.0))
    bmesh.ops.create_cube(bm, size=1.0, matrix=mat)


def _add_strut(bm: bmesh.types.BMesh, a: Vector, b: Vector, w: float, h: float) -> None:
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


def _add_quad(bm: bmesh.types.BMesh, p0: Vector, p1: Vector, p2: Vector, p3: Vector) -> None:
    verts = [bm.verts.new(p) for p in (p0, p1, p2, p3)]
    try:
        bm.faces.new(verts)
    except ValueError:
        pass


def _make_poster_texture(out_dir: str, idx: int) -> bpy.types.Image:
    """Generates rich brand-free Parisian cultural exhibition poster art (warm photographic tones)."""
    w, h = 384, 224
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    u, v = xx / float(w), yy / float(h)
    palettes = [
        ((0.66, 0.30, 0.20), (0.90, 0.64, 0.34), (0.16, 0.17, 0.20), (0.94, 0.91, 0.86)),
        ((0.24, 0.36, 0.50), (0.86, 0.52, 0.30), (0.14, 0.16, 0.20), (0.94, 0.92, 0.88)),
        ((0.26, 0.46, 0.36), (0.88, 0.72, 0.36), (0.15, 0.18, 0.17), (0.94, 0.92, 0.88)),
        ((0.54, 0.26, 0.32), (0.90, 0.64, 0.38), (0.16, 0.15, 0.18), (0.94, 0.91, 0.86)),
    ]
    c_bg, c_acc, c_dark, c_lit = palettes[idx % len(palettes)]
    rng = np.random.default_rng(200 + idx * 19)
    paper = rng.normal(0.0, 0.015, size=(h, w)).astype(np.float32)

    img = np.ones((h, w, 4), dtype=np.float32)
    # Split left photographic/graphic composition + right dark typographic panel (classic Paris metro 4x3 billboard)
    split = u > 0.60
    grad = 0.72 + 0.36 * (1.0 - np.hypot(u - 0.30, v - 0.52))
    for c in range(3):
        img[:, :, c] = np.where(split, c_dark[c], c_bg[c] * grad) + paper

    # Bold organic sun/arch/figure focal silhouette on left artwork area
    cx, cy = 0.28 + (idx % 2) * 0.05, 0.54
    disc = np.hypot((u - cx) * 1.45, (v - cy)) < 0.24
    ring = (np.hypot((u - cx) * 1.45, (v - cy)) < 0.33) & (~disc) & (v > 0.30)
    horizon = (u < 0.60) & (v < 0.26)
    for c in range(3):
        img[:, :, c] = np.where(disc, c_lit[c] * (0.82 + 0.18 * v), img[:, :, c])
        img[:, :, c] = np.where(ring, c_acc[c], img[:, :, c])
        img[:, :, c] = np.where(horizon, c_dark[c] * 1.35, img[:, :, c])

    # Crisp clean typographic lines on right dark column (abstract graphic bars, zero real brands)
    for row_v, w_bar, col_bar in ((0.76, 0.24, c_acc), (0.64, 0.28, c_lit), (0.55, 0.22, c_lit), (0.42, 0.26, c_acc), (0.28, 0.18, c_lit)):
        bar = (u > 0.65) & (u < 0.65 + w_bar) & (np.abs(v - row_v) < 0.022)
        for c in range(3):
            img[:, :, c] = np.where(bar, col_bar[c], img[:, :, c])

    # Crisp white outer poster paper margin
    margin = (u < 0.025) | (u > 0.975) | (v < 0.035) | (v > 0.965)
    img[margin, :3] = 0.88
    return save_image(f"ParisPoster_{idx}", np.clip(img, 0.02, 0.96), out_dir, "sRGB")


def _make_materials(tex_dir: str) -> dict[str, bpy.types.Material]:
    asph_d, asph_r, asph_n = make_asphalt_maps(tex_dir, "ParisAsphalt", size=512)
    bal_d, bal_r, bal_n = make_ballast_maps(tex_dir, "ParisBallast", size=512)
    tile_d, tile_r, tile_n = make_metro_tile_maps(tex_dir, "ParisMetroTile", size=512)
    wood_d, wood_r, wood_n = make_wood_plank_maps(tex_dir, "ParisWoodEaves", size=512)
    tact_d, tact_n = make_tactile_stud_maps(tex_dir, "ParisTactile", size=256)
    lime_d, lime_n = make_limestone_maps(tex_dir, "ParisLimestone", size=256)
    steel_d, steel_r, steel_n = make_steel_maps(tex_dir, "ParisSteel", (0.50, 0.49, 0.48), size=256, rough_base=0.48)
    steel_dk_d, steel_dk_r, steel_dk_n = make_steel_maps(tex_dir, "ParisSteelDark", (0.36, 0.36, 0.35), size=256, rough_base=0.52)
    slp_d, slp_n = make_timber_sleeper_maps(tex_dir, "ParisSleeper", size=256)
    apron_d, apron_r, apron_n = make_steel_maps(tex_dir, "ParisApron", (0.48, 0.47, 0.45), size=256, rough_base=0.78)

    mats = {
        "asphalt": make_pbr_material("ParisAsphalt", asph_d, asph_r, asph_n, metallic=0.0, normal_strength=1.15),
        "limestone": make_pbr_material("ParisLimestone", lime_d, None, lime_n, roughness=0.68, normal_strength=0.9),
        "tactile": make_pbr_material("ParisTactile", tact_d, None, tact_n, roughness=0.62, normal_strength=1.35),
        "apron": make_pbr_material("ParisApron", apron_d, apron_r, apron_n, roughness=0.82, normal_strength=0.9),
        "ballast": make_pbr_material("ParisBallast", bal_d, bal_r, bal_n, roughness=0.88, normal_strength=1.6),
        "sleeper": make_pbr_material("ParisSleeper", slp_d, None, slp_n, roughness=0.78, normal_strength=1.1),
        "rail_top": make_pbr_material("ParisRailTop", base_color=(0.46, 0.45, 0.44), metallic=0.78, roughness=0.30),
        "rail_side": make_pbr_material("ParisRailSide", base_color=(0.18, 0.12, 0.09), metallic=0.30, roughness=0.78),
        "tire_track": make_pbr_material("ParisTireTrack", base_color=(0.28, 0.27, 0.26), metallic=0.55, roughness=0.42),
        "metro_tile": make_pbr_material("ParisMetroTile", tile_d, tile_r, tile_n, roughness=0.22, normal_strength=1.15),
        "wall_skirt": make_pbr_material("ParisWallSkirt", base_color=(0.14, 0.14, 0.14), roughness=0.58),
        "wood_eaves": make_pbr_material("ParisWoodEaves", wood_d, wood_r, wood_n, roughness=0.74, normal_strength=1.05),
        "steel": make_pbr_material("ParisSteel", steel_d, steel_r, steel_n, metallic=0.42, roughness=0.48, normal_strength=0.85),
        "steel_dark": make_pbr_material("ParisSteelDark", steel_dk_d, steel_dk_r, steel_dk_n, metallic=0.44, roughness=0.52, normal_strength=0.8),
        "railing": make_pbr_material("ParisRailing", base_color=(0.18, 0.19, 0.20), metallic=0.58, roughness=0.38),
        "enamel_blue": make_pbr_material("ParisEnamelBlue", base_color=(0.12, 0.27, 0.48), metallic=0.28, roughness=0.24),
        "enamel_white": make_pbr_material("ParisEnamelWhite", base_color=(0.90, 0.89, 0.86), roughness=0.22),
        "lamp_bulb": make_pbr_material("ParisLampBulb_Glow", base_color=(1.0, 0.97, 0.90), emission_color=(1.0, 0.96, 0.88), emission_strength=3.0),
        "tube_glow": make_pbr_material("ParisTube_Glow", base_color=(1.0, 0.97, 0.92), emission_color=(1.0, 0.96, 0.90), emission_strength=2.4),
        "skylight_glass": make_pbr_material(
            "DaylightGlass_Skylight", base_color=(0.70, 0.71, 0.71), roughness=0.26, alpha=0.82,
            emission_color=(0.72, 0.73, 0.73), emission_strength=0.52,
        ),
        "yellow_gable": make_pbr_material(
            "YellowGable_Glass", base_color=(0.90, 0.78, 0.24), roughness=0.24, alpha=0.82,
            emission_color=(0.90, 0.80, 0.30), emission_strength=0.76,
        ),
        "lift_green": make_pbr_material("ParisLiftGreen_Glass", base_color=(0.24, 0.50, 0.34), roughness=0.24, alpha=0.55),
        "train_body": make_pbr_material("ParisTrainBody", base_color=(0.11, 0.12, 0.12), metallic=0.25, roughness=0.26),
        "train_roof": make_pbr_material("ParisTrainRoof", base_color=(0.76, 0.77, 0.75), roughness=0.45),
        "train_mint": make_pbr_material("ParisTrainMint", base_color=(0.24, 0.66, 0.54), roughness=0.30),
        "train_glass": make_pbr_material("ParisTrainGlass", base_color=(0.08, 0.11, 0.13), metallic=0.35, roughness=0.08),
        "train_headlight": make_pbr_material("ParisTrainHeadlight_Glow", base_color=(1.0, 0.96, 0.84), emission_color=(1.0, 0.96, 0.84), emission_strength=4.0),
        "sign_navy": make_pbr_material("ParisSignNavy", base_color=(0.08, 0.14, 0.28), roughness=0.26),
        "sign_brown": make_pbr_material("ParisSignBrown", base_color=(0.34, 0.20, 0.10), roughness=0.30),
        "sign_white": make_pbr_material("ParisSignWhite", base_color=(0.94, 0.94, 0.92), emission_color=(0.95, 0.95, 0.93), emission_strength=0.45),
        "shell_seat": make_pbr_material("ParisShellSeat", base_color=(0.86, 0.85, 0.82), roughness=0.28),
        "warn_yellow": make_pbr_material("ParisWarnYellow", base_color=(0.84, 0.68, 0.16), roughness=0.45),
    }
    for i in range(4):
        p_img = _make_poster_texture(tex_dir, i)
        mats[f"poster_{i}"] = make_pbr_material(f"ParisPoster_{i}", p_img, roughness=0.26)
    return mats


def _build_platforms(col: bpy.types.Collection, mats: dict[str, bpy.types.Material]) -> None:
    bm_asph = bmesh.new()
    bm_lime = bmesh.new()
    bm_tact = bmesh.new()
    bm_apron = bmesh.new()
    bm_warn = bmesh.new()

    segs = 28
    ds = (HALF_LEN * 2.0) / segs
    for side in (1, -1):
        t_in = side * TRACK_HALF
        t_lip = side * (TRACK_HALF - 0.04)
        t_cop = side * (TRACK_HALF + 0.40)
        t_tact = side * (TRACK_HALF + 0.84)
        t_out = side * OUTER_HALF

        # Subdivided platform slabs so Cycles GI lightmap captures sharp shadows under railings, columns & benches
        for i in range(segs):
            sa = -HALF_LEN + i * ds
            sb = sa + ds
            _add_box(bm_lime, sa, sb, min(t_lip, t_cop), max(t_lip, t_cop), -0.06, 0.010)
            _add_box(bm_tact, sa, sb, min(t_cop, t_tact), max(t_cop, t_tact), -0.02, 0.011)
            for k in range(2):
                ta = t_tact + (t_out - t_tact) * (k / 2.0)
                tb = t_tact + (t_out - t_tact) * ((k + 1) / 2.0)
                _add_box(bm_asph, sa, sb, min(ta, tb), max(ta, tb), -0.06, 0.008)

        # Platform track-facing concrete apron wall + yellow electrical warning plates
        _add_box(bm_apron, -HALF_LEN, HALF_LEN, min(t_in, t_in + side * 0.14), max(t_in, t_in + side * 0.14), TRACK_BED_Z - 0.12, -0.06)
        for s_w in (-26.0, -10.0, 6.0, 22.0):
            _add_box(bm_warn, s_w - 0.24, s_w + 0.24, t_in - side * 0.02, t_in + side * 0.01, -0.14, -0.05)

    _new_bm_obj(col, "BH_Asphalt", bm_asph, mats["asphalt"], uv_scale=0.22)
    _new_bm_obj(col, "BH_Coping", bm_lime, mats["limestone"], uv_scale=0.55)
    _new_bm_obj(col, "BH_Tactile", bm_tact, mats["tactile"], uv_scale=1.25)
    _new_bm_obj(col, "BH_Apron", bm_apron, mats["apron"], uv_scale=0.45)
    _new_bm_obj(col, "BH_ApronWarn", bm_warn, mats["warn_yellow"], uv_scale=1.0)


def _build_tracks(col: bpy.types.Collection, mats: dict[str, bpy.types.Material]) -> None:
    # Undulating 3D ballast bed with crisp crushed granite stone normal/albedo map
    bm_bal = bmesh.new()
    nx, ny = 64, 14
    rng = np.random.default_rng(17)
    grid = []
    for ix in range(nx + 1):
        s = -HALF_LEN + (HALF_LEN * 2.0) * (ix / nx)
        row = []
        for iy in range(ny + 1):
            t = -TRACK_HALF + (TRACK_HALF * 2.0) * (iy / ny)
            # Raised ballast crowns under each track (-1.55, +1.55) and slightly deeper drainage trough at t=0
            crown = max(0.0, 1.0 - min(abs(t + 1.55), abs(t - 1.55)) / 1.45) * 0.07
            bump = float(rng.uniform(-0.028, 0.032))
            row.append(bm_bal.verts.new(to_b(s, t, TRACK_BED_Z + crown + bump)))
        grid.append(row)
    for ix in range(nx):
        for iy in range(ny):
            bm_bal.faces.new((grid[ix][iy], grid[ix + 1][iy], grid[ix + 1][iy + 1], grid[ix][iy + 1]))
    _new_bm_obj(col, "BH_Ballast", bm_bal, mats["ballast"], uv_scale=0.52)

    bm_slp = bmesh.new()
    bm_rtop = bmesh.new()
    bm_rside = bmesh.new()
    bm_tire = bmesh.new()

    for track_t in (-1.55, 1.55):
        # 3D creosote timber sleepers every 0.62m along both tracks
        s = -HALF_LEN + 0.35
        while s < HALF_LEN - 0.35:
            _add_box(bm_slp, s - 0.11, s + 0.11, track_t - 1.12, track_t + 1.12, TRACK_BED_Z + 0.01, TRACK_BED_Z + 0.14)
            s += 0.62

        # Twin raised 3D steel running rails (rusted brown web + shiny metallic rail head)
        for off in (-0.72, 0.72):
            rt = track_t + off
            _add_box(bm_rside, -HALF_LEN, HALF_LEN, rt - 0.032, rt + 0.032, TRACK_BED_Z + 0.14, TRACK_BED_Z + 0.25)
            _add_box(bm_rtop, -HALF_LEN, HALF_LEN, rt - 0.042, rt + 0.042, TRACK_BED_Z + 0.25, TRACK_BED_Z + 0.29)

        # Paris Line 6 steel rubber-tire running plates (pistes de roulement) + outer lateral guide bars
        for off in (-0.98, 0.98):
            pt = track_t + off
            _add_box(bm_rside, -HALF_LEN, HALF_LEN, pt - 0.08, pt + 0.08, TRACK_BED_Z + 0.14, TRACK_BED_Z + 0.20)
            _add_box(bm_tire, -HALF_LEN, HALF_LEN, pt - 0.085, pt + 0.085, TRACK_BED_Z + 0.20, TRACK_BED_Z + 0.23)
        for off in (-1.22, 1.22):
            gt = track_t + off
            _add_box(bm_rside, -HALF_LEN, HALF_LEN, gt - 0.022, gt + 0.022, TRACK_BED_Z + 0.20, TRACK_BED_Z + 0.36)
            _add_box(bm_tire, -HALF_LEN, HALF_LEN, gt - 0.028, gt + 0.028, TRACK_BED_Z + 0.36, TRACK_BED_Z + 0.39)

    _new_bm_obj(col, "BH_Sleepers", bm_slp, mats["sleeper"], uv_scale=0.8)
    _new_bm_obj(col, "BH_RailWebs", bm_rside, mats["rail_side"], uv_scale=0.5)
    _new_bm_obj(col, "BH_RailTops", bm_rtop, mats["rail_top"], uv_scale=0.5)
    _new_bm_obj(col, "BH_TireTracks", bm_tire, mats["tire_track"], uv_scale=0.5)


def _add_lattice_segment(bm_chord: bmesh.types.BMesh, bm_web: bmesh.types.BMesh, p0: Vector, p1: Vector, depth: float, panels: int) -> None:
    """Adds an authentic Parisian riveted open-web lattice truss segment (top/bottom chords + Warren diagonals)."""
    d_vec = Vector((0.0, 0.0, -depth))
    _add_strut(bm_chord, p0, p1, 0.085, 0.085)
    _add_strut(bm_chord, p0 + d_vec, p1 + d_vec, 0.080, 0.080)
    for k in range(panels):
        f0, f1 = k / panels, (k + 1) / panels
        a_top = p0.lerp(p1, f0)
        b_top = p0.lerp(p1, f1)
        a_bot = a_top + d_vec
        b_bot = b_top + d_vec
        _add_strut(bm_web, a_top, a_bot, 0.034, 0.034)
        if k % 2 == 0:
            _add_strut(bm_web, a_bot, b_top, 0.032, 0.032)
        else:
            _add_strut(bm_web, a_top, b_bot, 0.032, 0.032)
    _add_strut(bm_web, p1, p1 + d_vec, 0.036, 0.036)


def _build_roof_and_structure(col: bpy.types.Collection, mats: dict[str, bpy.types.Material]) -> list[dict]:
    bm_steel = bmesh.new()
    bm_dark = bmesh.new()
    bm_wood = bmesh.new()
    bm_glass = bmesh.new()
    bm_gable = bmesh.new()
    bm_lamp_blue = bmesh.new()
    bm_lamp_white = bmesh.new()
    bm_lamp_bulb = bmesh.new()
    lamp_specs: list[dict] = []

    for i in range(BAY_COUNT + 1):
        s = -HALF_LEN + i * BAY_STEP
        for side in (1, -1):
            col_t = side * (OUTER_HALF - 0.22)
            # Riveted outer H-column
            _add_box(bm_steel, s - 0.13, s + 0.13, col_t - 0.13, col_t + 0.13, 0.0, EAVE_OUT_Z)

            # Curved open-lattice steel haunch bracket (console en treillis) from wall column up to wood eaves
            outer_pts = [
                to_b(s, col_t - side * 0.04, 1.90),
                to_b(s, col_t - side * 0.35, 2.75),
                to_b(s, col_t - side * 0.92, 3.45),
                to_b(s, col_t - side * 1.72, 3.92),
                to_b(s, side * EAVE_IN_T, EAVE_IN_Z - 0.34),
            ]
            top_eave_a = to_b(s, col_t, EAVE_OUT_Z)
            top_eave_b = to_b(s, side * EAVE_IN_T, EAVE_IN_Z)
            _add_strut(bm_steel, top_eave_a, top_eave_b, 0.08, 0.11)
            for k in range(len(outer_pts) - 1):
                _add_strut(bm_dark, outer_pts[k], outer_pts[k + 1], 0.055, 0.055)
                frac = (k + 1) / len(outer_pts)
                top_pt = top_eave_a.lerp(top_eave_b, frac)
                _add_strut(bm_steel, outer_pts[k + 1], top_pt, 0.032, 0.032)
                _add_strut(bm_steel, outer_pts[k], top_pt, 0.028, 0.028)

            # Straight-pitched open-web steel lattice trusses over the central skylight (NO round arch!)
            p_eave = to_b(s, side * EAVE_IN_T, EAVE_IN_Z)
            p_mid = to_b(s, side * MID_T, MID_Z)
            p_ridge = to_b(s, side * RIDGE_T, RIDGE_Z)
            _add_lattice_segment(bm_steel, bm_dark, p_eave, p_mid, 0.38, 6)
            _add_lattice_segment(bm_steel, bm_dark, p_mid, p_ridge, 0.36, 5)

        # Yellow glass end gable at both far ends of the Bir-Hakeim shed (open end below 4.95m!)
        if i == 0 or i == BAY_COUNT:
            for side in (1, -1):
                g_eave = to_b(s, side * EAVE_IN_T, EAVE_IN_Z)
                g_mid = to_b(s, side * MID_T, MID_Z)
                g_ridge = to_b(s, 0.0, RIDGE_Z)
                b_eave = to_b(s, side * EAVE_IN_T, EAVE_IN_Z - 0.04)
                b_mid = to_b(s, side * MID_T, EAVE_IN_Z - 0.04)
                b_ridge = to_b(s, 0.0, EAVE_IN_Z - 0.04)
                _add_quad(bm_gable, g_eave, g_mid, b_mid, b_eave)
                _add_quad(bm_gable, g_mid, g_ridge, b_ridge, b_mid)
                # Horizontal bottom beam + crisp vertical steel gable mullions
                _add_strut(bm_dark, b_eave, b_ridge, 0.09, 0.11)
                for m in range(1, 8):
                    tm = side * (EAVE_IN_T * m / 8.0)
                    at = abs(tm)
                    if at >= MID_T:
                        zm = EAVE_IN_Z + (MID_Z - EAVE_IN_Z) * (EAVE_IN_T - at) / (EAVE_IN_T - MID_T)
                    else:
                        zm = MID_Z + (RIDGE_Z - MID_Z) * (MID_T - at) / MID_T
                    _add_strut(bm_dark, to_b(s, tm, EAVE_IN_Z - 0.04), to_b(s, tm, zm), 0.036, 0.042)

    # Longitudinal wood eaves planks, lattice purlins, skylight glass panes, glazing bars & blue enamel lamps
    for i in range(BAY_COUNT):
        sa = -HALF_LEN + i * BAY_STEP
        sb = sa + BAY_STEP
        sc = (sa + sb) * 0.5
        for side in (1, -1):
            # Straight warm painted wood eaves planks (solid thin roof slab so light doesn't leak from above)
            eo_a, eo_b = to_b(sa, side * EAVE_OUT_T, EAVE_OUT_Z), to_b(sb, side * EAVE_OUT_T, EAVE_OUT_Z)
            ei_a, ei_b = to_b(sa, side * EAVE_IN_T, EAVE_IN_Z), to_b(sb, side * EAVE_IN_T, EAVE_IN_Z)
            if side > 0:
                _add_quad(bm_wood, eo_a, eo_b, ei_b, ei_a)
                _add_quad(bm_dark, eo_a + Vector((0, 0, 0.08)), ei_a + Vector((0, 0, 0.08)), ei_b + Vector((0, 0, 0.08)), eo_b + Vector((0, 0, 0.08)))
            else:
                _add_quad(bm_wood, eo_b, eo_a, ei_a, ei_b)
                _add_quad(bm_dark, eo_b + Vector((0, 0, 0.08)), ei_b + Vector((0, 0, 0.08)), ei_a + Vector((0, 0, 0.08)), eo_a + Vector((0, 0, 0.08)))

            # Longitudinal lattice eaves girder along t = +-EAVE_IN_T
            _add_lattice_segment(bm_steel, bm_dark, to_b(sa, side * EAVE_IN_T, EAVE_IN_Z), to_b(sb, side * EAVE_IN_T, EAVE_IN_Z), 0.36, 6)
            # Longitudinal steel purlins along mid-slope & intermediate ribs
            for pt_t, pt_z in ((MID_T, MID_Z), (3.18, 5.78), (1.02, 7.02)):
                _add_strut(bm_steel, to_b(sa, side * pt_t, pt_z - 0.06), to_b(sb, side * pt_t, pt_z - 0.06), 0.055, 0.075)

            # Frosted/ribbed pitched skylight glass panels + crisp thin steel glazing bars (6 panes per bay)
            m_a, m_b = to_b(sa, side * MID_T, MID_Z), to_b(sb, side * MID_T, MID_Z)
            r_a, r_b = to_b(sa, 0.0, RIDGE_Z), to_b(sb, 0.0, RIDGE_Z)
            _add_quad(bm_glass, ei_a, ei_b, m_b, m_a)
            _add_quad(bm_glass, m_a, m_b, r_b, r_a)
            for j in range(1, 6):
                sj = sa + (BAY_STEP * j) / 6.0
                _add_strut(bm_dark, to_b(sj, side * EAVE_IN_T, EAVE_IN_Z - 0.02), to_b(sj, side * MID_T, MID_Z - 0.02), 0.024, 0.032)
                _add_strut(bm_dark, to_b(sj, side * MID_T, MID_Z - 0.02), to_b(sj, 0.0, RIDGE_Z - 0.02), 0.024, 0.032)

            # Iconic Parisian blue enamel pendant lamp hanging on a vertical rod under the eaves
            lamp_t = side * 4.88
            lamp_z_top = EAVE_IN_Z - (abs(lamp_t) - EAVE_IN_T) / (EAVE_OUT_T - EAVE_IN_T) * (EAVE_IN_Z - EAVE_OUT_Z)
            lamp_z = 3.46
            # Vertical navy-blue conduit rod
            _add_strut(bm_lamp_blue, to_b(sc, lamp_t, lamp_z + 0.14), to_b(sc, lamp_t, lamp_z_top), 0.022, 0.022)
            # Bell collar
            bmesh.ops.create_cone(
                bm_lamp_blue, cap_ends=True, cap_tris=False, segments=14,
                radius1=0.075, radius2=0.045, depth=0.14,
                matrix=Matrix.Translation(to_b(sc, lamp_t, lamp_z + 0.12)),
            )
            # Flared blue enamel conical outer shade
            bmesh.ops.create_cone(
                bm_lamp_blue, cap_ends=False, cap_tris=False, segments=18,
                radius1=0.255, radius2=0.075, depth=0.115,
                matrix=Matrix.Translation(to_b(sc, lamp_t, lamp_z + 0.01)),
            )
            # Bright white enamel inner reflector disc + glowing warm-white bulb
            bmesh.ops.create_cone(
                bm_lamp_white, cap_ends=True, cap_tris=False, segments=16,
                radius1=0.245, radius2=0.070, depth=0.095,
                matrix=Matrix.Translation(to_b(sc, lamp_t, lamp_z + 0.002)),
            )
            bmesh.ops.create_icosphere(
                bm_lamp_bulb, subdivisions=2, radius=0.048,
                matrix=Matrix.Translation(to_b(sc, lamp_t, lamp_z - 0.035)),
            )
            lamp_specs.append({
                "type": "POINT",
                "pos": tuple(to_b(sc, lamp_t, lamp_z - 0.12)),
                "energy": 210.0,
                "color": (1.0, 0.97, 0.92),
                "radius": 0.24,
            })

        # Central ridge beam
        _add_strut(bm_dark, to_b(sa, 0.0, RIDGE_Z - 0.05), to_b(sb, 0.0, RIDGE_Z - 0.05), 0.085, 0.095)

    _new_bm_obj(col, "BH_SteelTrusses", bm_steel, mats["steel"], uv_scale=0.6)
    _new_bm_obj(col, "BH_SteelWeb", bm_dark, mats["steel_dark"], uv_scale=0.6)
    _new_bm_obj(col, "BH_WoodEaves", bm_wood, mats["wood_eaves"], uv_scale=0.32)
    _new_bm_obj(col, "BH_SkylightGlass", bm_glass, mats["skylight_glass"], uv_scale=0.25)
    _new_bm_obj(col, "BH_YellowGable", bm_gable, mats["yellow_gable"], uv_scale=0.4)
    _new_bm_obj(col, "BH_LampBlue", bm_lamp_blue, mats["enamel_blue"], uv_scale=1.0)
    _new_bm_obj(col, "BH_LampWhite", bm_lamp_white, mats["enamel_white"], uv_scale=1.0)
    _new_bm_obj(col, "BH_LampBulb", bm_lamp_bulb, mats["lamp_bulb"], uv_scale=1.0)
    return lamp_specs


def _add_wall_enamel_sign(col: bpy.types.Collection, mats: dict[str, bpy.types.Material], s_pos: float, side: int, idx: int) -> None:
    """Adds a crisp Bir-Hakeim / Tour Eiffel RATP navy+brown wall enamel nameplate with extruded font letters."""
    wall_t = side * (OUTER_HALF - 0.12)
    face_t = wall_t - side * 0.045
    bm_navy, bm_brown, bm_w = bmesh.new(), bmesh.new(), bmesh.new()
    w = 1.56
    _add_box(bm_navy, s_pos - w / 2, s_pos + w / 2, min(wall_t, face_t), max(wall_t, face_t), 2.38, 2.86)
    _add_box(bm_brown, s_pos - w / 2 + 0.02, s_pos + w / 2 - 0.02, min(face_t, face_t - side * 0.008), max(face_t, face_t - side * 0.008), 2.18, 2.38)
    _add_box(bm_w, s_pos - w / 2 + 0.02, s_pos + w / 2 - 0.02, min(face_t, face_t - side * 0.010), max(face_t, face_t - side * 0.010), 2.37, 2.39)
    _new_bm_obj(col, f"BH_SignNavy_{idx}", bm_navy, mats["sign_navy"], uv_scale=1.0)
    _new_bm_obj(col, f"BH_SignBrown_{idx}", bm_brown, mats["sign_brown"], uv_scale=1.0)
    _new_bm_obj(col, f"BH_SignLine_{idx}", bm_w, mats["sign_white"], uv_scale=1.0)

    for text, size, z_c, tag in (("Bir-Hakeim", 0.24, 2.54, "Main"), ("Tour Eiffel", 0.115, 2.24, "Sub")):
        curve = bpy.data.curves.new(name=f"SignTxt_{tag}_{idx}", type="FONT")
        curve.body = text
        curve.size = size
        curve.align_x = "CENTER"
        curve.extrude = 0.004
        tobj = bpy.data.objects.new(f"BH_SignTxt_{tag}_{idx}", curve)
        col.objects.link(tobj)
        tobj.location = to_b(s_pos, face_t - side * 0.012, z_c)
        # Rotate text to lie flat against the tiled wall facing inward toward tracks
        tobj.rotation_euler = (math.pi / 2.0, 0.0, 0.0 if side > 0 else math.pi)
        bpy.ops.object.select_all(action="DESELECT")
        tobj.select_set(True)
        bpy.context.view_layer.objects.active = tobj
        bpy.ops.object.convert(target="MESH")
        tobj.data.materials.append(mats["sign_white"])


def _build_walls_posters_and_furniture(col: bpy.types.Collection, mats: dict[str, bpy.types.Material], lamp_specs: list[dict]) -> None:
    bm_tile = bmesh.new()
    bm_skirt = bmesh.new()
    bm_frame = bmesh.new()
    bm_tube = bmesh.new()
    bm_rail = bmesh.new()
    bm_seat = bmesh.new()
    bm_lift = bmesh.new()
    poster_bms = [bmesh.new() for _ in range(4)]

    for side in (1, -1):
        wall_t = side * (OUTER_HALF - 0.08)
        in_t = wall_t - side * 0.08
        # Full-height tiled outer wall + dark plinth + dark metal ventilation grilles above poster zone
        for i in range(BAY_COUNT):
            sa = -HALF_LEN + i * BAY_STEP
            sb = sa + BAY_STEP
            _add_box(bm_skirt, sa, sb, min(wall_t + side * 0.08, in_t), max(wall_t + side * 0.08, in_t), -0.35, 0.24)
            _add_box(bm_tile, sa, sb, min(wall_t + side * 0.08, in_t), max(wall_t + side * 0.08, in_t), 0.24, EAVE_OUT_Z + 0.04)
            # Dark ventilated equipment grilles high on wall above posters (characteristic of Bir-Hakeim!)
            _add_box(bm_frame, sa + 0.35, sb - 0.35, min(in_t, in_t - side * 0.09), max(in_t, in_t - side * 0.09), 3.04, 3.52)

        # Brand-free Parisian graphic art billboards + wall-washer fluorescent tubes directly above each poster
        for b in range(1, BAY_COUNT - 1, 2):
            sc = -HALF_LEN + (b + 0.5) * BAY_STEP
            # Skip poster right where wall nameplate sits on left wall at bay 5
            if side < 0 and b == 5:
                continue
            pw, ph, py0 = 3.70, 2.02, 0.66
            ft = in_t - side * 0.03
            _add_box(bm_frame, sc - pw / 2 - 0.07, sc + pw / 2 + 0.07, min(in_t, ft), max(in_t, ft), py0 - 0.07, py0 + ph + 0.07)
            # Poster face quad with exact [0..1] UVs
            p_bm = poster_bms[(b + (0 if side > 0 else 2)) % 4]
            uv_l = p_bm.loops.layers.uv.verify()
            pf = ft - side * 0.012
            v0 = p_bm.verts.new(to_b(sc - pw / 2, pf, py0))
            v1 = p_bm.verts.new(to_b(sc + pw / 2, pf, py0))
            v2 = p_bm.verts.new(to_b(sc + pw / 2, pf, py0 + ph))
            v3 = p_bm.verts.new(to_b(sc - pw / 2, pf, py0 + ph))
            face = p_bm.faces.new((v0, v1, v2, v3) if side > 0 else (v1, v0, v3, v2))
            for lp, uv in zip(face.loops, ((0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0))):
                lp[uv_l].uv = uv

            # Twin warm wall-washer fluorescent tube hoods directly above the billboard
            lt = in_t - side * 0.24
            for ds_t in (-0.95, 0.95):
                _add_box(bm_frame, sc + ds_t - 0.68, sc + ds_t + 0.68, lt - 0.06, lt + 0.06, py0 + ph + 0.24, py0 + ph + 0.30)
                _add_box(bm_tube, sc + ds_t - 0.62, sc + ds_t + 0.62, lt - 0.035, lt + 0.035, py0 + ph + 0.20, py0 + ph + 0.24)
            lamp_specs.append({
                "type": "AREA",
                "pos": tuple(to_b(sc, in_t - side * 0.32, py0 + ph + 0.16)),
                "sx": 3.0, "sy": 0.25,
                "energy": 165.0,
                "color": (1.0, 0.98, 0.94),
                "rot": (0.35 * side, 0.0, 0.0),
            })

        # White tiled bench banquettes + individual sculpted white shell seats along the metro-tile wall
        for s_b in (-16.5, -1.5, 16.0):
            bt0 = in_t - side * 0.48
            _add_box(bm_tile, s_b - 1.45, s_b + 1.45, min(in_t, bt0), max(in_t, bt0), 0.0, 0.40)
            for dx in (-0.92, 0.0, 0.92):
                st = in_t - side * 0.25
                _add_box(bm_seat, s_b + dx - 0.22, s_b + dx + 0.22, st - 0.18, st + 0.18, 0.40, 0.45)
                _add_box(bm_seat, s_b + dx - 0.22, s_b + dx + 0.22, min(in_t - side * 0.06, in_t - side * 0.11), max(in_t - side * 0.06, in_t - side * 0.11), 0.44, 0.80)

        # Black Parisian tubular steel stairwell railings with vertical pickets
        rs0, rs1 = (-9.0, -0.5) if side < 0 else (-2.8, 5.2)
        rt = side * (TRACK_HALF + 2.55)
        _add_strut(bm_rail, to_b(rs0, rt, 1.04), to_b(rs1, rt, 1.04), 0.048, 0.048)
        _add_strut(bm_rail, to_b(rs0, rt, 0.92), to_b(rs1, rt, 0.92), 0.026, 0.026)
        _add_strut(bm_rail, to_b(rs0, rt, 0.14), to_b(rs1, rt, 0.14), 0.032, 0.032)
        _add_strut(bm_rail, to_b(rs0, rt, 1.04), to_b(rs0, in_t, 1.04), 0.048, 0.048)
        _add_strut(bm_rail, to_b(rs1, rt, 1.04), to_b(rs1, in_t, 1.04), 0.048, 0.048)
        sp = rs0
        while sp <= rs1 + 0.01:
            _add_strut(bm_rail, to_b(sp, rt, 0.01), to_b(sp, rt, 1.04), 0.020, 0.020)
            sp += 0.22

    # Green glass elevator enclosure mid-right platform (matches _4.jpg!)
    _add_box(bm_lift, 6.2, 9.0, 6.10, 7.95, 0.0, 2.65)
    _add_box(bm_frame, 6.15, 9.05, 6.05, 8.00, 2.65, 2.82)

    _new_bm_obj(col, "BH_MetroTileWalls", bm_tile, mats["metro_tile"], uv_scale=0.65)
    _new_bm_obj(col, "BH_WallSkirt", bm_skirt, mats["wall_skirt"], uv_scale=0.5)
    _new_bm_obj(col, "BH_WallFrames", bm_frame, mats["steel_dark"], uv_scale=0.6)
    _new_bm_obj(col, "BH_PosterTubes", bm_tube, mats["tube_glow"], uv_scale=1.0)
    _new_bm_obj(col, "BH_StairRailings", bm_rail, mats["railing"], uv_scale=1.0)
    _new_bm_obj(col, "BH_ShellSeats", bm_seat, mats["shell_seat"], uv_scale=1.0)
    _new_bm_obj(col, "BH_LiftGreen", bm_lift, mats["lift_green"], uv_scale=0.5)

    for i, p_bm in enumerate(poster_bms):
        if len(p_bm.faces):
            mesh = bpy.data.meshes.new(f"BH_Poster_{i}")
            p_bm.to_mesh(mesh)
            p_bm.free()
            mesh.materials.append(mats[f"poster_{i}"])
            obj = bpy.data.objects.new(f"BH_Poster_{i}", mesh)
            col.objects.link(obj)
        else:
            p_bm.free()

    # Bir-Hakeim / Tour Eiffel wall enamel plaques (left wall mid-distance matching _4.jpg + far right)
    _add_wall_enamel_sign(col, mats, -8.5, -1, 0)
    _add_wall_enamel_sign(col, mats, 16.0, -1, 1)
    _add_wall_enamel_sign(col, mats, 16.0, 1, 2)


def _build_distant_metro_train(col: bpy.types.Collection, mats: dict[str, bpy.types.Material]) -> None:
    """Adds an authentic RATP Line 6 MP89 metro train far down the track under the yellow glass gable."""
    bm_body, bm_roof, bm_mint, bm_glass, bm_hl = bmesh.new(), bmesh.new(), bmesh.new(), bmesh.new(), bmesh.new()
    s0, s1 = 23.0, 41.0
    tc = 1.55  # Right/inbound track under the yellow glass gable (matches photo _4.jpg!)
    hw = 1.18
    z_floor = TRACK_BED_Z + 0.42
    z_top = z_floor + 2.86
    # Main dark charcoal car body & bogie skirt
    _add_box(bm_body, s0 + 0.45, s1, tc - hw, tc + hw, z_floor + 0.22, z_top - 0.18)
    _add_box(bm_body, s0 + 0.05, s0 + 0.50, tc - hw + 0.04, tc + hw - 0.04, z_floor + 0.24, z_floor + 1.38)
    _add_box(bm_body, s0 + 0.45, s1, tc - hw + 0.18, tc + hw - 0.18, z_floor - 0.16, z_floor + 0.24)
    # Pale cream-grey roof cap
    _add_box(bm_roof, s0 + 0.30, s1, tc - hw + 0.06, tc + hw - 0.06, z_top - 0.18, z_top + 0.08)
    # RATP turquoise-mint waist stripe wrapping front & sides
    _add_box(bm_mint, s0 + 0.02, s0 + 0.52, tc - hw - 0.01, tc + hw + 0.01, z_floor + 0.88, z_floor + 1.16)
    _add_box(bm_mint, s0 + 0.45, s1, tc - hw - 0.015, tc + hw + 0.015, z_floor + 0.88, z_floor + 1.16)
    # Angled dark glossy cab windshield & side windows
    _add_quad(
        bm_glass,
        to_b(s0 + 0.04, tc - hw + 0.10, z_floor + 1.36),
        to_b(s0 + 0.04, tc + hw - 0.10, z_floor + 1.36),
        to_b(s0 + 0.38, tc + hw - 0.10, z_top - 0.20),
        to_b(s0 + 0.38, tc - hw + 0.10, z_top - 0.20),
    )
    _add_box(bm_glass, s0 + 0.55, s1 - 0.4, tc - hw - 0.012, tc + hw + 0.012, z_floor + 1.36, z_top - 0.44)
    # Twin warm-white front headlights
    for dt in (-0.72, 0.72):
        _add_box(bm_hl, s0 - 0.01, s0 + 0.06, tc + dt - 0.11, tc + dt + 0.11, z_floor + 0.62, z_floor + 0.76)

    _new_bm_obj(col, "BH_TrainBody", bm_body, mats["train_body"], uv_scale=0.5)
    _new_bm_obj(col, "BH_TrainRoof", bm_roof, mats["train_roof"], uv_scale=0.5)
    _new_bm_obj(col, "BH_TrainMint", bm_mint, mats["train_mint"], uv_scale=0.5)
    _new_bm_obj(col, "BH_TrainGlass", bm_glass, mats["train_glass"], uv_scale=0.5)
    _new_bm_obj(col, "BH_TrainHeadlights", bm_hl, mats["train_headlight"], uv_scale=1.0)


def main() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    out_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../src/worlds/shared/three/landmarks")
    tex_dir = "/tmp/paris_bh_bake_tex"
    os.makedirs(tex_dir, exist_ok=True)
    os.makedirs(out_dir, exist_ok=True)

    mats = _make_materials(tex_dir)
    col = bpy.data.collections.new("Station_ParisBirHakeim")
    bpy.context.scene.collection.children.link(col)

    _build_platforms(col, mats)
    _build_tracks(col, mats)
    lamp_specs = _build_roof_and_structure(col, mats)
    _build_walls_posters_and_furniture(col, mats, lamp_specs)
    _build_distant_metro_train(col, mats)

    # Bake neutral-warm Cycles Metal GPU dual GI lightmaps (Sky bounce + Lamp bounce, zero blue tint!)
    bake_station_dual_lightmaps(
        col=col,
        glass_mats=[mats["skylight_glass"], mats["yellow_gable"]],
        lamp_specs=lamp_specs,
        out_dir=os.path.join(tex_dir, "lm"),
        prefix="ParisBH",
        res=1024,
        sky_strength=1.50,
        sky_tint=(1.00, 0.99, 0.975),
        samples=40,
    )

    root = bpy.data.objects.new("Station_ParisBirHakeim", None)
    bpy.context.scene.collection.objects.link(root)
    for obj in list(col.objects):
        obj.parent = root
    for obj in list(bpy.data.objects):
        if obj.type in ("CAMERA", "LIGHT"):
            bpy.data.objects.remove(obj, do_unlink=True)

    raw_glb = os.path.join(tex_dir, "paris-bir-hakeim-raw.glb")
    bpy.ops.export_scene.gltf(
        filepath=raw_glb,
        export_format="GLB",
        export_image_format="WEBP",
        export_image_quality=84,
        export_yup=True,
        export_apply=True,
        export_normals=True,
        export_texcoords=True,
        export_materials="EXPORT",
    )
    tris = sum(len(o.data.polygons) for o in bpy.data.objects if o.type == "MESH")
    print(f"Exported raw GLB {raw_glb}: {os.path.getsize(raw_glb) / 1024:.1f} KB, {tris} faces")


if __name__ == "__main__":
    main()
