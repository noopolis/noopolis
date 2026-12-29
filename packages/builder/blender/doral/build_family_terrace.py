"""Build, render (Cycles Metal GPU), bake AO, and export the PnP-solved G20 Family Photo Terrace & South Clubhouse.

Matched via 16-point PnP camera solve (RMS 4.68 px @ 1280x720, terrace-spec.json) to the photo:
  - Camera low on the right (pos=(4.751,-8.282,2.250), yaw=-20.30 deg, pitch=+0.92 deg, roll=+0.34 deg, lens=24.67mm)
  - Flared 6-step red-carpeted ceremonial staircase angled across the frame, smooth velvet carpet with crisp step
    risers and gentle cloth folds (zero water-wave bump), sweeping curved ornate wrought-iron railings left & right
  - Models' official g20-letters GLB (flat front, sharp edges, equal-height G-2-0, dark navy MIAMI 2026 base) at the
    foot of the stairs and mounted on the twin boxwood hedges
  - Long, low, TWO-storey warm cream South Clubhouse partly in soft bounce shade (west-southwest sun):
      * Flat 2-storey left wing with giant-order tall cream pillars, recessed 2nd-floor balcony balustrade, flat roof rail
      * Single curved Crystal Ballroom balcony on the right (center=(7.08,29.23), R=17.26m) with ~40 dense national flags
        and one low curved rotunda drum behind the flags (top cornice z=9.72m), then open sky
  - Real sibling assets: nature's leaf-card doral-hedge, date-palm & date-palm-b, models' cast-iron-lamp,
    yellow-tinted garden-umbrella cluster on left, and classical limestone bowl overflowing with red poinsettias.

Run headless:
  blender --background --python-exit-code 1 --python packages/builder/blender/doral/build_family_terrace.py
"""
from __future__ import annotations

import json
import math
import os
import sys
import bmesh
import bpy
from mathutils import Matrix, Vector

THIS_DIR = os.path.dirname(os.path.abspath(__file__))
if THIS_DIR not in sys.path:
    sys.path.insert(0, THIS_DIR)

from materials import PBR_ROOT, build_doral_materials, make_metal, make_scanned_material
from classical_parts import (
    TAU, _box_bm, _lathe_bm, _link,
    add_balustrade_run, add_pleated_flag,
    create_baluster_mesh, create_corinthian_column_mesh, create_parapet_statue_mesh,
)
from venue_lightmap import bake_venue_gi_lightmap

SOURCE_DIR = os.environ.get("DORAL_SOURCES", "") + "/blender"
RENDERS_DIR = os.path.join(SOURCE_DIR, "renders")
BLEND_OUT = os.path.join(SOURCE_DIR, "doral-family-terrace.blend")
PARTS_ROOT = os.environ.get("DORAL_PARTS", "")
PART_ID = "venue-family-terrace"
PART_DIR = os.path.join(PARTS_ROOT, PART_ID)
HDRI_EXR = os.environ.get("DORAL_ASSETS", "") + "/hdri/kloofendal_43d_clear_puresky_2k.exr"

# Exact PnP-solved geometry & camera constants from terrace-spec.json (RMS 4.68 px @ 1280x720):
CAM_POS = Vector((4.7507, -8.2822, 2.2503))
CAM_YAW = math.radians(-20.300)
CAM_PITCH = math.radians(0.918)
CAM_ROLL = math.radians(0.341)
CAM_LENS = 24.673

RCX, RCY = 7.08, 29.23
R_BAL = 17.26
R_DRUM = 15.66
Z_TOP = 1.00
Z_BAL2 = 3.72
Z_ENTAB = 6.02
Z_ROT = 9.72

G20_40_FLAGS = [
    ((0.46, 0.67, 0.86), (0.95, 0.95, 0.95), (0.46, 0.67, 0.86)),
    ((0.02, 0.13, 0.42), (0.95, 0.95, 0.95), (0.82, 0.06, 0.14)),
    ((0.02, 0.52, 0.22), (0.96, 0.82, 0.05), (0.03, 0.16, 0.46)),
    ((0.80, 0.10, 0.10), (0.96, 0.96, 0.96), (0.80, 0.10, 0.10)),
    ((0.82, 0.10, 0.07), (0.96, 0.82, 0.12), (0.82, 0.10, 0.07)),
    ((0.03, 0.18, 0.58), (0.96, 0.80, 0.08), (0.03, 0.18, 0.58)),
    ((0.03, 0.22, 0.60), (0.95, 0.95, 0.95), (0.84, 0.14, 0.14)),
    ((0.08, 0.08, 0.08), (0.80, 0.06, 0.06), (0.96, 0.78, 0.06)),
    ((0.95, 0.52, 0.12), (0.96, 0.96, 0.96), (0.06, 0.48, 0.12)),
    ((0.80, 0.08, 0.12), (0.96, 0.96, 0.96), (0.96, 0.96, 0.96)),
    ((0.03, 0.50, 0.24), (0.96, 0.96, 0.96), (0.78, 0.12, 0.16)),
    ((0.96, 0.96, 0.96), (0.76, 0.04, 0.14), (0.96, 0.96, 0.96)),
    ((0.96, 0.96, 0.96), (0.04, 0.20, 0.52), (0.78, 0.08, 0.14)),
    ((0.03, 0.40, 0.24), (0.96, 0.96, 0.96), (0.78, 0.08, 0.12)),
    ((0.96, 0.96, 0.96), (0.04, 0.22, 0.60), (0.80, 0.10, 0.10)),
    ((0.04, 0.42, 0.20), (0.95, 0.95, 0.95), (0.04, 0.42, 0.20)),
    ((0.84, 0.06, 0.10), (0.96, 0.96, 0.96), (0.84, 0.06, 0.10)),
    ((0.03, 0.14, 0.42), (0.96, 0.96, 0.96), (0.78, 0.08, 0.14)),
    ((0.18, 0.20, 0.42), (0.96, 0.96, 0.96), (0.74, 0.10, 0.16)),
    ((0.05, 0.48, 0.18), (0.94, 0.80, 0.06), (0.05, 0.48, 0.18)),
]


def _import_glb_into(
    col: bpy.types.Collection,
    glb_path: str,
    loc: tuple[float, float, float],
    yaw: float = 0.0,
    scale: tuple[float, float, float] = (1.0, 1.0, 1.0),
    tint_canopy: tuple[float, float, float] | None = None,
    darken_factor: float = 1.0,
    hedge_palette: bool = False,
) -> list[bpy.types.Object]:
    if not os.path.exists(glb_path):
        return []
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=glb_path)
    new_objs = list(set(bpy.data.objects) - before)
    for o in new_objs:
        if o.parent is None:
            o.location = loc
            o.rotation_euler = (0.0, 0.0, yaw)
            o.scale = scale
        if (tint_canopy is not None or darken_factor < 0.99 or hedge_palette) and o.type == "MESH":
            for i, m in enumerate(o.data.materials):
                if not m:
                    continue
                if tint_canopy is not None and ("canopy" in m.name.lower() or "fabric" in m.name.lower() or "cloth" in m.name.lower() or i == 0):
                    mc = m.copy()
                    if mc.use_nodes:
                        bs = next((n for n in mc.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
                        if bs:
                            for lk in list(bs.inputs["Base Color"].links):
                                mc.node_tree.links.remove(lk)
                            bs.inputs["Base Color"].default_value = (*tint_canopy, 1.0)
                    o.data.materials[i] = mc
                elif hedge_palette or darken_factor < 0.99:
                    mc = m.copy()
                    if mc.use_nodes:
                        nt = mc.node_tree
                        bs = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
                        if bs:
                            mn = m.name.lower()
                            if hedge_palette:
                                if "sun" in mn:
                                    mul = (0.86, 0.84, 0.54)
                                elif "core" in mn:
                                    mul = (0.26, 0.27, 0.19)
                                else:
                                    mul = (0.42, 0.43, 0.29)
                            else:
                                mul = (darken_factor, darken_factor, darken_factor)
                            bc = bs.inputs["Base Color"]
                            if bc.is_linked:
                                src = bc.links[0].from_socket
                                nt.links.remove(bc.links[0])
                                mix = nt.nodes.new("ShaderNodeMix")
                                mix.data_type = "RGBA"
                                mix.blend_type = "MULTIPLY"
                                mix.inputs["Factor"].default_value = 1.0
                                mix.inputs["B"].default_value = (mul[0], mul[1], mul[2], 1.0)
                                nt.links.new(src, mix.inputs["A"])
                                nt.links.new(mix.outputs["Result"], bc)
                            else:
                                c = bc.default_value
                                bc.default_value = (c[0] * mul[0], c[1] * mul[1], c[2] * mul[2], c[3])
                    o.data.materials[i] = mc
        for c in list(o.users_collection):
            c.objects.unlink(o)
        col.objects.link(o)
    return new_objs


def _build_curved_wrought_rail(
    col: bpy.types.Collection,
    name: str,
    p0: Vector,
    p1: Vector,
    h_rail: float,
    mats: dict[str, bpy.types.Material],
) -> None:
    """Sweeping curved ornate black wrought-iron balustrade with baroque S/C-curls & brass finials."""
    bm = bmesh.new()
    vec = p1 - p0
    horiz_len = math.hypot(vec.x, vec.y)
    yaw = math.atan2(vec.y, vec.x)

    def z_curve(t: float) -> float:
        return vec.z * (3 * t * t - 2 * t * t * t)

    n_seg = 20
    for z_off, rad, m_idx in ((h_rail, 0.034, 1), (h_rail - 0.09, 0.018, 0), (0.08, 0.020, 0)):
        for i in range(n_seg):
            t0, t1 = i / n_seg, (i + 1) / n_seg
            a = Vector((t0 * horiz_len, 0.0, z_curve(t0) + z_off))
            b = Vector((t1 * horiz_len, 0.0, z_curve(t1) + z_off))
            dv = b - a
            q = Vector((0, 0, 1)).rotation_difference(dv.normalized())
            m = Matrix.Translation((a + b) * 0.5) @ q.to_matrix().to_4x4()
            ret = bmesh.ops.create_cone(bm, cap_ends=True, segments=8, radius1=rad, radius2=rad, depth=dv.length + 0.008, matrix=m)
            for v in ret["verts"]:
                for f in v.link_faces:
                    f.material_index = m_idx
                    f.smooth = True

    # End posts with gleaming brass urn finials (matching exact bottom & top posts of the photo.)
    for frac in (0.0, 0.07, 1.0):
        px = frac * horiz_len
        pz = z_curve(frac)
        _box_bm(bm, 0.068, 0.068, h_rail + 0.04, (px, 0.0, pz + h_rail * 0.5), mat_idx=0)
        if frac in (0.0, 1.0):
            before_f = set(bm.verts)
            _lathe_bm(bm, [
                (0.062, pz + h_rail + 0.02), (0.085, pz + h_rail + 0.07),
                (0.032, pz + h_rail + 0.12), (0.062, pz + h_rail + 0.18), (0.006, pz + h_rail + 0.25),
            ], sides=14, mat_idx=1, cap_top=True)
            for v in (set(bm.verts) - before_f):
                v.co.x += px

    # Dense baroque spiral S-curls & C-scrolls with warm gold leaf accents filling the panel
    n_bays = max(8, int(horiz_len / 0.36))
    for k in range(n_bays):
        u0 = 0.08 + 0.90 * ((k + 0.5) / n_bays)
        cx = u0 * horiz_len
        cz = z_curve(u0) + h_rail * 0.48
        s_pts = [Vector((cx + ((j / 10.0) * 2.0 - 1.0) * 0.16 + 0.05 * math.sin(((j / 10.0) * 2.0 - 1.0) * math.pi), 0.0, cz + ((j / 10.0) * 2.0 - 1.0) * 0.34)) for j in range(11)]
        for j in range(len(s_pts) - 1):
            dv = s_pts[j + 1] - s_pts[j]
            qt = Vector((0, 0, 1)).rotation_difference(dv.normalized())
            m = Matrix.Translation((s_pts[j] + s_pts[j + 1]) * 0.5) @ qt.to_matrix().to_4x4()
            ret = bmesh.ops.create_cone(bm, cap_ends=True, segments=5, radius1=0.013, radius2=0.013, depth=dv.length + 0.005, matrix=m)
            for v in ret["verts"]:
                for f in v.link_faces:
                    f.material_index = 0
        for sx_off, sz_off, rad_s in ((-0.10, 0.18, 0.115), (0.10, -0.18, 0.115), (0.11, 0.16, 0.085), (-0.11, -0.16, 0.085)):
            n_r = 9
            for j in range(n_r):
                a0, a1 = j * TAU / n_r, (j + 1) * TAU / n_r
                q0 = Vector((cx + sx_off + rad_s * math.cos(a0), 0.0, cz + sz_off + rad_s * math.sin(a0)))
                q1 = Vector((cx + sx_off + rad_s * math.cos(a1), 0.0, cz + sz_off + rad_s * math.sin(a1)))
                dv = q1 - q0
                qt = Vector((0, 0, 1)).rotation_difference(dv.normalized())
                m = Matrix.Translation((q0 + q1) * 0.5) @ qt.to_matrix().to_4x4()
                ret = bmesh.ops.create_cone(bm, cap_ends=True, segments=5, radius1=0.011, radius2=0.011, depth=dv.length + 0.004, matrix=m)
                for v in ret["verts"]:
                    for f in v.link_faces:
                        f.material_index = 0
        ret = bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.032, matrix=Matrix.Translation((cx, 0.0, cz)))
        for v in ret["verts"]:
            for f in v.link_faces:
                f.material_index = 1

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mats["iron"])
    mesh.materials.append(mats["brass"])
    obj = bpy.data.objects.new(name, mesh)
    obj.location = (p0.x, p0.y, p0.z)
    obj.rotation_euler = (0.0, 0.0, yaw)
    _link(obj, col)


def _add_poinsettia_bowl(bm: bmesh.types.BMesh, cx: float, cy: float, z_base: float, m_stone: int, m_red: int, m_leaf: int) -> None:
    """Classical carved limestone urn overflowing with real layered pointed crimson poinsettia star-bracts & foliage."""
    before_u = set(bm.verts)
    _lathe_bm(bm, [
        (0.32, z_base), (0.30, z_base + 0.08), (0.16, z_base + 0.22),
        (0.42, z_base + 0.44), (0.52, z_base + 0.62), (0.46, z_base + 0.68), (0.38, z_base + 0.60),
    ], sides=18, mat_idx=m_stone, cap_bottom=True)
    for v in (set(bm.verts) - before_u):
        v.co.x += cx
        v.co.y += cy

    def _add_petal(origin: Vector, yaw_a: float, pitch_a: float, length: float, width: float, mat_idx: int) -> None:
        rot = Matrix.Rotation(yaw_a, 4, "Z") @ Matrix.Rotation(pitch_a, 4, "Y")
        # Pointed arched botanical bract/leaf (5 verts: base, left-mid, right-mid, center-mid-ridge, pointed tip)
        pts = [
            Vector((0.0, 0.0, 0.0)),
            Vector((length * 0.42, -width * 0.5, length * 0.06)),
            Vector((length * 0.42, width * 0.5, length * 0.06)),
            Vector((length, 0.0, -length * 0.14)),
            Vector((length * 0.45, 0.0, length * 0.11)),
        ]
        vs = [bm.verts.new(origin + (rot @ p)) for p in pts]
        for tri in ((vs[0], vs[1], vs[4]), (vs[0], vs[4], vs[2]), (vs[1], vs[3], vs[4]), (vs[4], vs[3], vs[2])):
            f = bm.faces.new(tri)
            f.material_index = mat_idx
            f.smooth = True

    # Lower collar of radiating pointed dark-green poinsettia foliage leaves spilling over the urn rim
    for k in range(22):
        ang = k * TAU / 22.0 + 0.12
        org = Vector((cx + 0.34 * math.cos(ang), cy + 0.34 * math.sin(ang), z_base + 0.64))
        _add_petal(org, ang, math.radians(18.0 + (k % 3) * 10.0), 0.28, 0.11, m_leaf)

    # 16 multi-whorl star-shaped crimson poinsettia flowers (8 pointed bracts each!) lushly overflowing the right-edge urn
    bloom_specs = []
    for k in range(10):
        ang = k * TAU / 10.0
        bloom_specs.append((0.38 * math.cos(ang), 0.38 * math.sin(ang), 0.78, ang, 0.30))
    for k in range(6):
        ang = k * TAU / 6.0 + 0.32
        bloom_specs.append((0.22 * math.cos(ang), 0.22 * math.sin(ang), 0.98, ang, 0.16))
    bloom_specs.append((0.0, 0.0, 1.12, 0.4, 0.04))
    for bx, by, bz, bang, tilt in bloom_specs:
        org = Vector((cx + bx, cy + by, z_base + bz))
        for b_i in range(7):
            pa = bang + b_i * TAU / 7.0
            _add_petal(org, pa, math.radians(10.0) + tilt * math.cos(pa - bang), 0.26, 0.105, m_red)
        for b_i in range(5):
            pa = bang + b_i * TAU / 5.0 + 0.35
            _add_petal(org + Vector((0, 0, 0.03)), pa, math.radians(-8.0) + tilt * 0.4, 0.16, 0.068, m_red)


def _add_wind_flag(
    col: bpy.types.Collection,
    pos: Vector,
    yaw: float,
    stripe_mats: list[bpy.types.Material],
    mat_brass: bpy.types.Material,
    name: str,
    pole_h: float = 2.95,
    phase: float = 0.0,
    fw: float = 0.56,
    fh: float = 1.62,
) -> None:
    """Tall upright ceremonial flag on a slender pole with finial and soft vertical gravity folds (non-mirrored, double-sided)."""
    bm = bmesh.new()
    # Tall upright white/brass flagpole rising cleanly above the flag with spear finial.
    _lathe_bm(bm, [
        (0.036, 0.0), (0.024, 0.15), (0.020, pole_h),
        (0.048, pole_h + 0.07), (0.018, pole_h + 0.14), (0.005, pole_h + 0.24),
    ], sides=10, mat_idx=0, cap_top=True, cap_bottom=True)
    # Vertically hanging upright draped flag beside the pole with 3 soft natural cloth folds (no flat patch ribbon.)
    nx, nz = 12, 10
    z_top = pole_h - 0.10
    grid = []
    for iz in range(nz + 1):
        v = iz / nz
        # Natural vertical gravity flare: tucked tighter near pole top, gently fuller & fluttering lower down
        w_row = fw * (0.72 + 0.34 * (v ** 0.65))
        row = []
        for ix in range(nx + 1):
            u = ix / nx
            x = 0.032 + u * w_row
            # Soft 3-pleat vertical drapery folds + gentle Miami breeze ripple
            fold = (
                0.055 * math.sin(u * 3.0 * math.pi + phase) * (0.25 + 0.75 * v)
                + 0.024 * math.cos(u * 5.0 * math.pi - v * 2.2 + phase) * u
            )
            z = z_top - v * fh - 0.12 * (u ** 1.2) * (0.25 + 0.75 * v)
            row.append(bm.verts.new((x, fold, z)))
        grid.append(row)
    for iz in range(nz):
        band = min(len(stripe_mats) - 1, int((iz / nz) * len(stripe_mats)))
        for ix in range(nx):
            f = bm.faces.new((grid[iz][ix], grid[iz][ix + 1], grid[iz + 1][ix + 1], grid[iz + 1][ix]))
            f.material_index = 1 + band
            f.smooth = True
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mat_brass)
    for m in stripe_mats:
        mesh.materials.append(m)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = pos
    obj.rotation_euler = (0, 0, yaw)
    # 4mm Solidify gives both front and back clean outward normals (no mirrored/black patches in Cycles GI bake or Three.js.)
    sol = obj.modifiers.new("SolidifyFlag", type="SOLIDIFY")
    sol.thickness = 0.005
    sol.offset = 0.0
    _link(obj, col)


def _build_south_clubhouse_and_rotunda(col: bpy.types.Collection, mats: dict[str, bpy.types.Material]) -> None:
    """Exact PnP-matched South Clubhouse:
      - Flat, low TWO-storey sunlit cream left wing (x=-26.0..-2.40, y=14.80, z=1.00..6.45m, roof balustrade z=7.25m)
      - REAL recessed 3.8m-deep colonnade gallery behind the columns with warm cream walls, tall white-framed French
        glass doors, warm interior room glow and recessed 2nd-floor balcony doors (NO black hole!)
      - Single curved Crystal Ballroom balcony on right (RCX=7.08, RCY=29.23, R_BAL=17.26m) with 40 tall upright
        folded national flags on poles and ONE low curved rotunda drum behind the flags!
    """
    bal_mesh = create_baluster_mesh("Terrace_Club_Baluster", 0.68, mats["cream_trim"])
    col_tall_mesh = create_corinthian_column_mesh("Terrace_Giant_Col", Z_ENTAB - Z_TOP - 0.32, 0.30, mats["cream_trim"], mats["travertine"], with_pedestal=False, flutes=14)
    pil_rot_mesh = create_corinthian_column_mesh("Terrace_Rot_Pil", Z_ROT - Z_ENTAB - 0.45, 0.22, mats["cream_trim"], mats["travertine"], with_pedestal=False, flutes=12)
    statue_mesh = create_parapet_statue_mesh("Terrace_Rotunda_Statue", mats["cream_trim"])

    bm = bmesh.new()
    # Mat idx: 0=cream_stucco, 1=cream_trim, 2=gallery_wall_warm, 3=sky_glass, 4=window_frame, 5=green_screen, 6=gallery_door_glow
    # 1. Flat Low Two-Storey Left Wing WITH REAL 3.8m RECESSED LIT GALLERY (x = -26.0 .. -2.40)
    _box_bm(bm, 24.6, 3.8, Z_ENTAB - Z_TOP, (-14.5, 20.8, (Z_TOP + Z_ENTAB) * 0.5), mat_idx=0)
    # Recessed warm cream stucco gallery back wall (y = 18.8m -> 4.0m behind columns, real depth.)
    _box_bm(bm, 24.4, 0.30, Z_ENTAB - Z_TOP, (-14.5, 18.85, (Z_TOP + Z_ENTAB) * 0.5), mat_idx=2)
    # Warm cream recessed 2nd-floor gallery deck, ceiling soffit & main projecting entablature cornice at z=6.02m.
    _box_bm(bm, 24.4, 4.1, 0.34, (-14.5, 16.8, Z_BAL2 - 0.17), mat_idx=1)
    _box_bm(bm, 24.8, 4.4, 0.46, (-14.5, 16.7, Z_ENTAB - 0.12), mat_idx=1)
    _box_bm(bm, 24.8, 0.36, 0.16, (-14.5, 14.50, Z_ENTAB + 0.08), mat_idx=1)
    _box_bm(bm, 24.8, 0.24, 0.10, (-14.5, 14.56, Z_ENTAB - 0.34), mat_idx=1)
    # Tall crisp white-framed French double glass doors with warm interior glow on BOTH ground & 2nd floor of left gallery.
    for i in range(6):
        gx = -23.0 + i * 3.8
        for z_base_d, dh_d in ((Z_TOP, 2.52), (Z_BAL2, 2.22)):
            zc_d = z_base_d + dh_d * 0.5
            # Warm sunlit interior ballroom visible through glass doors
            _box_bm(bm, 2.30, 0.08, dh_d - 0.06, (gx, 18.66, zc_d), mat_idx=6)
            # Crisp white French door outer frame, center meeting stiles & horizontal muntins
            _box_bm(bm, 2.48, 0.14, 0.10, (gx, 18.60, z_base_d + dh_d - 0.02), mat_idx=4)
            _box_bm(bm, 2.48, 0.14, 0.10, (gx, 18.60, z_base_d + 0.05), mat_idx=4)
            for mx in (-1.20, -0.58, -0.04, 0.04, 0.58, 1.20):
                _box_bm(bm, 0.07, 0.14, dh_d, (gx + mx, 18.60, zc_d), mat_idx=4)
            for hz in (0.35, 0.68):
                _box_bm(bm, 2.36, 0.12, 0.055, (gx, 18.60, z_base_d + dh_d * hz), mat_idx=4)
    # Iconic dark green rooftop louver box on left wing
    _box_bm(bm, 1.65, 1.65, 1.25, (-4.9, 16.4, Z_ENTAB + 0.80), mat_idx=5)

    # 2. Single Curved Crystal Ballroom Balcony & Low Rotunda Drum on Right (RCX=7.08, RCY=29.23)
    sides = 48
    for z_lo, z_hi, rad_s, m_idx in [
        (Z_TOP, Z_ENTAB, R_BAL - 3.6, 2),                   # Real recessed warm shaded 2-storey gallery back wall
        (Z_BAL2 - 0.28, Z_BAL2, R_BAL - 0.35, 1),           # Recessed 2nd-floor gallery slab behind tall columns
        (Z_ENTAB - 0.48, Z_ENTAB + 0.04, R_BAL + 0.55, 1),  # Projecting curved balcony frieze matching photo z=6.02.
        (Z_ENTAB + 0.04, Z_ENTAB + 0.16, R_BAL + 0.61, 1),  # Subtle cornice lip casting soft photo-accurate frieze shadow.
        (Z_ENTAB + 0.16, Z_ENTAB + 0.95, R_DRUM + 0.10, 0), # Rotunda lower knee wall behind flags
        (Z_ENTAB + 0.95, Z_ROT - 0.48, R_DRUM - 0.05, 3),   # Single row of pale sky-reflecting Crystal Ballroom windows
        (Z_ROT - 0.48, Z_ROT + 0.14, R_DRUM + 0.46, 1),     # Single low curved rotunda top cornice (then OPEN SKY.)
    ]:
        before_l = set(bm.verts)
        _lathe_bm(bm, [(rad_s, z_lo), (rad_s, z_hi)], sides=sides, mat_idx=m_idx, cap_top=(m_idx == 1), cap_bottom=(m_idx == 1))
        for v in (set(bm.verts) - before_l):
            v.co.x += RCX
            v.co.y += RCY

    # Dark ceremonial guard silhouette band tucked behind flag balcony rail (matches dark strip at flag bases in photo.)
    before_g = set(bm.verts)
    _lathe_bm(bm, [(R_BAL - 0.32, Z_ENTAB + 0.18), (R_BAL - 0.32, Z_ENTAB + 1.05)], sides=sides, mat_idx=6, cap_top=True)
    for v in (set(bm.verts) - before_g):
        v.co.x += RCX
        v.co.y += RCY

    # Warm-lit white-framed French glass doors curving inside BOTH ground & 2nd floor of the right Crystal Ballroom gallery.
    for i in range(9):
        a = math.radians(-128.0) + (i / 8.0) * math.radians(60.0)
        rad_d = R_BAL - 3.45
        for z_base_d, dh_d in ((Z_TOP, 2.52), (Z_BAL2, 2.22)):
            zc_d = z_base_d + dh_d * 0.5
            m_d = Matrix.Translation((RCX + math.cos(a) * rad_d, RCY + math.sin(a) * rad_d, zc_d)) @ Matrix.Rotation(a, 4, "Z")
            # Warm lit glass door panel
            ret = bmesh.ops.create_cube(bm, size=1.0, matrix=m_d @ Matrix.Diagonal((0.08, 1.85, dh_d - 0.08, 1.0)))
            for v in ret["verts"]:
                for f in v.link_faces:
                    f.material_index = 6
            # Crisp white French door mullions & transoms
            for my in (-0.92, -0.04, 0.04, 0.92):
                ret2 = bmesh.ops.create_cube(bm, size=1.0, matrix=m_d @ Matrix.Translation((0.05, my, 0.0)) @ Matrix.Diagonal((0.10, 0.07, dh_d, 1.0)))
                for v in ret2["verts"]:
                    for f in v.link_faces:
                        f.material_index = 4
            for mz in (-dh_d * 0.48, -dh_d * 0.12, dh_d * 0.22, dh_d * 0.48):
                ret3 = bmesh.ops.create_cube(bm, size=1.0, matrix=m_d @ Matrix.Translation((0.05, 0.0, mz)) @ Matrix.Diagonal((0.10, 1.92, 0.065, 1.0)))
                for v in ret3["verts"]:
                    for f in v.link_faces:
                        f.material_index = 4

    # Window muntins along the single curved rotunda drum
    for i in range(sides):
        a = (i + 0.5) * TAU / sides
        if not (-math.radians(145.0) <= (a - TAU if a > math.pi else a) <= -math.radians(45.0)):
            continue
        m = Matrix.Translation((RCX + math.cos(a) * (R_DRUM + 0.02), RCY + math.sin(a) * (R_DRUM + 0.02), 0.5 * (Z_ENTAB + 0.90 + Z_ROT - 0.48))) @ Matrix.Rotation(a, 4, "Z")
        for dz in (-0.30, 0.32):
            ret = bmesh.ops.create_cube(bm, size=1.0, matrix=m @ Matrix.Translation((0, 0, dz)) @ Matrix.Diagonal((0.08, 1.9, 0.06, 1.0)))
            for v in ret["verts"]:
                for f in v.link_faces:
                    f.material_index = 4

    mesh = bpy.data.meshes.new("South_Clubhouse_And_Rotunda")
    bm.to_mesh(mesh)
    bm.free()
    for _m in [
        mats["cream_stucco"], mats["cream_trim"], mats["gallery_wall_warm"],
        mats["sky_glass"], mats["window_frame"], mats["green_screen"], mats["gallery_door_glow"],
    ]:
        mesh.materials.append(_m)
    _link(bpy.data.objects.new("South_Clubhouse_And_Rotunda", mesh), col)

    # 3. Left Wing Giant-Order Columns (4 wide-spaced columns; NO ground/mid-level rail on left wing matching photo.)
    for i in range(4):
        cx_c = -22.8 + i * 6.55
        co = bpy.data.objects.new(f"Wing_GiantCol_{i}", col_tall_mesh)
        co.location = (cx_c, 14.80, Z_TOP)
        _link(co, col)
    add_balustrade_run(col, Vector((-25.5, 14.70, 0.0)), Vector((-2.40, 14.70, 0.0)), Z_ENTAB + 0.16, 0.80, bal_mesh, mats["cream_trim"], newel_every=6.55, prefix="Wing_RoofBal_")

    # 4. Curved Crystal Ballroom Colonnade (6 wide-spaced columns), Single Flag Balcony Balustrade, Low Rotunda Pilasters,
    #    Roofline Statues & ONE EVEN ROW of 40 upright colorful national flags.
    n_cols_arc = 5
    a0_arc, a1_arc = math.radians(-125.0), math.radians(-68.0)
    for i in range(n_cols_arc + 1):
        a = a0_arc + (i / n_cols_arc) * (a1_arc - a0_arc)
        px, py = RCX + math.cos(a) * R_BAL, RCY + math.sin(a) * R_BAL
        cg = bpy.data.objects.new(f"Rot_GiantCol_{i}", col_tall_mesh)
        cg.location = (px, py, Z_TOP)
        _link(cg, col)
        for d_p in (-0.014, 0.014):
            ap = a + d_p
            cp = bpy.data.objects.new(f"Rot_Pil_{i}_{d_p > 0}", pil_rot_mesh)
            cp.location = (RCX + math.cos(ap) * (R_DRUM + 0.06), RCY + math.sin(ap) * (R_DRUM + 0.06), Z_ENTAB + 0.20)
            cp.scale = (0.72, 0.72, 1.0)
            _link(cp, col)
        st = bpy.data.objects.new(f"Rot_Statue_{i}", statue_mesh)
        st.location = (RCX + math.cos(a) * (R_DRUM + 0.25), RCY + math.sin(a) * (R_DRUM + 0.25), Z_ROT + 0.72)
        st.rotation_euler = (0.0, 0.0, a)
        st.scale = (0.56, 0.56, 0.56)
        _link(st, col)

    n_bal_seg = 10
    for i in range(n_bal_seg):
        a = a0_arc + (i / n_bal_seg) * (a1_arc - a0_arc)
        an = a0_arc + ((i + 1) / n_bal_seg) * (a1_arc - a0_arc)
        bal_specs = [
            (R_BAL + 0.16, Z_ENTAB + 0.14, 0.78, f"RotBalFlag_{i}_"),
            (R_DRUM + 0.24, Z_ROT + 0.14, 0.60, f"RotBalRoof_{i}_"),
        ]
        # Recessed 2nd-floor balcony rail sits ONLY deep inside the right curved loggia behind columns (matching photo.)
        if a >= math.radians(-105.0):
            bal_specs.append((R_BAL - 1.55, Z_BAL2, 0.78, f"RotBal2_{i}_"))
        for rad_b, zb, hb, pfx in bal_specs:
            p_a = Vector((RCX + math.cos(a) * rad_b, RCY + math.sin(a) * rad_b, 0.0))
            p_b = Vector((RCX + math.cos(an) * rad_b, RCY + math.sin(an) * rad_b, 0.0))
            add_balustrade_run(col, p_a, p_b, zb, hb, bal_mesh, mats["cream_trim"], newel_every=5.0, prefix=pfx)

    # ONE EVEN ROW of 40 slender upright national flags tucked cleanly between balcony balustrade and upper cornice.
    flag_mat_cache: dict[tuple[float, float, float], bpy.types.Material] = {}

    def cloth_for(rgb: tuple[float, float, float]) -> bpy.types.Material:
        # Deepen flag colors slightly so under bright Florida sun they read vivid and saturated (not pastel.)
        key = (round(rgb[0] * 0.72, 2), round(rgb[1] * 0.72, 2), round(rgb[2] * 0.72, 2))
        if key not in flag_mat_cache:
            m = bpy.data.materials.new(f"TFlag_{int(key[0]*255)}_{int(key[1]*255)}_{int(key[2]*255)}")
            m.use_nodes = True
            bs = m.node_tree.nodes["Principled BSDF"]
            bs.inputs["Base Color"].default_value = (*key, 1.0)
            bs.inputs["Roughness"].default_value = 0.84
            if "Sheen Weight" in bs.inputs:
                bs.inputs["Sheen Weight"].default_value = 0.0
            flag_mat_cache[key] = m
        return flag_mat_cache[key]

    for i in range(40):
        a = math.radians(-124.0) + (i / 39.0) * math.radians(52.0)
        fx = RCX + math.cos(a) * (R_BAL - 0.18)
        fy = RCY + math.sin(a) * (R_BAL - 0.18)
        c1, c2, c3 = G20_40_FLAGS[i % len(G20_40_FLAGS)]
        # Slender upright flagpoles with softly draped flags tucked cleanly below the top rotunda cornice.
        h_var = 2.38 + 0.04 * math.sin(i * 1.3)
        turn_var = a + 0.62 + 0.22 * math.sin(i * 1.9)
        _add_wind_flag(
            col, Vector((fx, fy, Z_ENTAB + 0.14)), turn_var,
            [cloth_for(c1), cloth_for(c2), cloth_for(c3)],
            mats["brass"], f"Terrace_Flag40_{i}", pole_h=h_var, phase=i * 0.95, fw=0.36, fh=1.26,
        )


def _build_family_terrace_geometry(col: bpy.types.Collection, mats: dict[str, bpy.types.Material]) -> None:
    """Build flared 6-step red-carpet staircase, cheek walls, curved baroque iron rails, flower bowls,
    models' official g20-letters, real leaf hedges, lamp posts, yellow umbrellas, and PnP-matched South Clubhouse.
    """
    bm = bmesh.new()
    # 1. Broad lush dark-red velvet carpeted arrival forecourt with SOFT PHYSICAL CLOTH FOLDS (not a flat red sheet.)
    nx_c, ny_c = 44, 24
    c_grid = []
    for iy in range(ny_c + 1):
        vy = iy / ny_c
        yc = -12.5 + vy * 12.6
        row = []
        for ix in range(nx_c + 1):
            ux = ix / nx_c
            xc = -11.5 + ux * 23.0
            # Soft natural velvet carpet undulations & gentle diagonal footstep/runner creases.
            fold_z = (
                0.011 * math.sin(xc * 1.15 + yc * 0.75) * math.cos(yc * 0.65 - xc * 0.40)
                + 0.007 * math.sin(xc * 2.4 - yc * 1.8)
                + 0.004 * math.cos(xc * 4.2 + yc * 2.9)
            )
            row.append(bm.verts.new((xc, yc, 0.015 + fold_z)))
        c_grid.append(row)
    for iy in range(ny_c):
        for ix in range(nx_c):
            fc = bm.faces.new((c_grid[iy][ix], c_grid[iy][ix + 1], c_grid[iy + 1][ix + 1], c_grid[iy + 1][ix]))
            fc.material_index = 0
            fc.smooth = True

    # 2. Flared 6-step ceremonial staircase with CLEAN smooth draped scarlet carpet (no dark blotches.)
    n_steps = 6
    step_h = Z_TOP / n_steps
    n_sx = 24
    for i in range(n_steps):
        t0, t1 = i / n_steps, (i + 1) / n_steps
        xL = -6.95 + t0 * (-5.90 - (-6.95))
        xR = 6.45 + t0 * (4.66 - 6.45)
        y0 = t0 * 2.35
        y1 = t1 * 2.35 + 0.015
        z0 = i * step_h
        z1 = (i + 1) * step_h
        rb, rt, tb = [], [], []
        for ix in range(n_sx + 1):
            u = ix / n_sx
            xs = xL + u * (xR - xL)
            # Subtle organic carpet runner ripple without jagged folds that cause dark blotches
            fold_y = 0.005 * math.sin(xs * 1.8 + i * 1.2)
            fold_z = 0.004 * math.sin(xs * 1.6 - i * 1.0)
            rb.append(bm.verts.new((xs, y0 + fold_y * 0.5, z0)))
            rt.append(bm.verts.new((xs, y0 + fold_y, z1 + fold_z * 0.5)))
            tb.append(bm.verts.new((xs, y1, z1 + fold_z)))
        for ix in range(n_sx):
            fr = bm.faces.new((rb[ix], rb[ix + 1], rt[ix + 1], rt[ix]))
            fr.material_index = 5
            fr.smooth = False
            ft = bm.faces.new((rt[ix], rt[ix + 1], tb[ix + 1], tb[ix]))
            ft.material_index = 0
            ft.smooth = False
        _box_bm(bm, (xR - xL) - 0.05, (y1 - y0) - 0.03, z1 - 0.015, (0.5 * (xL + xR), 0.5 * (y0 + y1) + 0.02, (z1 - 0.015) * 0.5), mat_idx=2)

    # Upper red-carpet landing cleanly 3.5cm above sunlit cream terrace deck (no coplanar bake Z-fighting.)
    _box_bm(bm, 54.0, 28.0, Z_TOP - 0.06, (-2.0, 16.3, (Z_TOP - 0.06) * 0.5), mat_idx=2)
    _box_bm(bm, 11.4, 9.5, 0.04, (-0.6, 7.1, Z_TOP + 0.005), mat_idx=0, bevel=0.006)

    # 3. Smooth continuous sloped white cheek walls cleanly BEHIND both curved iron rails + right-edge poinsettia bowl.
    def _add_sloped_cheek(p_a: tuple[float, float], p_b: tuple[float, float], h_a: float, h_b: float, thick: float, out_sign: float) -> None:
        dx, dy = p_b[0] - p_a[0], p_b[1] - p_a[1]
        L = math.hypot(dx, dy)
        # Outward normal pointing away from the stairs
        nx, ny = (dy / L) * out_sign, (-dx / L) * out_sign
        v0 = bm.verts.new((p_a[0], p_a[1], 0.0))
        v1 = bm.verts.new((p_b[0], p_b[1], 0.0))
        v2 = bm.verts.new((p_b[0], p_b[1], h_b))
        v3 = bm.verts.new((p_a[0], p_a[1], h_a))
        v4 = bm.verts.new((p_a[0] + nx * thick, p_a[1] + ny * thick, 0.0))
        v5 = bm.verts.new((p_b[0] + nx * thick, p_b[1] + ny * thick, 0.0))
        v6 = bm.verts.new((p_b[0] + nx * thick, p_b[1] + ny * thick, h_b))
        v7 = bm.verts.new((p_a[0] + nx * thick, p_a[1] + ny * thick, h_a))
        for quad in [(v0, v1, v2, v3), (v5, v4, v7, v6), (v3, v2, v6, v7), (v4, v0, v3, v7), (v1, v5, v6, v2)]:
            f = bm.faces.new(quad)
            f.material_index = 1

    # Right smooth sloped cheek wall sitting cleanly OUTSIDE right iron rail + exact ray-solved right-edge poinsettia urn.
    _add_sloped_cheek((6.68, -0.05), (4.92, 2.38), 1.02, 1.85, 0.45, out_sign=1.0)
    _box_bm(bm, 4.5, 0.55, 1.32, (8.9, 0.15, 0.66), mat_idx=1, bevel=0.02)
    _box_bm(bm, 0.88, 0.88, 1.84, (7.02, -0.35, 0.92), mat_idx=1, bevel=0.02)
    _add_poinsettia_bowl(bm, 7.00, -0.35, 1.84, m_stone=1, m_red=4, m_leaf=3)

    # Left smooth sloped cheek wall cleanly OUTSIDE (-0.18m left of) the left iron rail + horizontal retaining wall
    _add_sloped_cheek((-7.18, 0.48), (-6.12, 2.60), 1.02, 1.82, 0.45, out_sign=-1.0)
    _box_bm(bm, 9.5, 0.55, 1.28, (-11.9, 1.40, 0.64), mat_idx=1, bevel=0.02)

    mesh = bpy.data.meshes.new("Family_Terrace_Stairs_And_Walls")
    bm.to_mesh(mesh)
    bm.free()
    for _m in [mats["scarlet_carpet"], mats["cream_trim"], mats["travertine"], mats["poinsettia_leaf"], mats["poinsettia_red"], mats["scarlet_riser"]]:
        mesh.materials.append(_m)
    _link(bpy.data.objects.new("Family_Terrace_Stairs_And_Walls", mesh), col)

    # 4. Sweeping curved ornate wrought-iron scrollwork balustrades on exact PnP rail posts + far-left cheek finial post.
    _build_curved_wrought_rail(col, "Terrace_Wrought_Rail_R", Vector((6.45, 0.0, 0.0)), Vector((4.66, 2.22, 0.98)), 1.06, mats)
    _build_curved_wrought_rail(col, "Terrace_Wrought_Rail_L", Vector((-6.95, 0.48, 0.0)), Vector((-5.90, 2.55, 0.98)), 1.04, mats)
    _build_curved_wrought_rail(col, "Terrace_Wrought_Post_FarL", Vector((-8.65, 0.52, 0.0)), Vector((-8.55, 0.54, 0.0)), 1.04, mats)

    # 5. Models' official G20 MIAMI 2026 letters with rich glowing burnt copper-orange gold & vivid crimson-red swoosh.
    wave_groove_mat = bpy.data.materials.new("G20_WaveRed_Groove")
    wave_groove_mat.use_nodes = True
    wg_bs = wave_groove_mat.node_tree.nodes["Principled BSDF"]
    wg_bs.inputs["Base Color"].default_value = (0.20, 0.002, 0.002, 1.0)
    wg_bs.inputs["Roughness"].default_value = 0.55

    def _style_g20_metal_swoosh(objs_g: list[bpy.types.Object]) -> None:
        for o in objs_g:
            if o.type != "MESH":
                continue
            if "wave_white" in o.name.lower():
                o.data.materials.clear()
                o.data.materials.append(wave_groove_mat)
                continue
            for m in o.data.materials:
                if not m or not m.use_nodes:
                    continue
                bs = next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
                if not bs:
                    continue
                low = m.name.lower()
                if "gold" in low or "ring" in low:
                    bs.inputs["Base Color"].default_value = (0.94, 0.22, 0.015, 1.0)
                    bs.inputs["Metallic"].default_value = 0.42
                    bs.inputs["Roughness"].default_value = 0.28
                elif "wave" in low or "red" in low:
                    bs.inputs["Base Color"].default_value = (0.86, 0.004, 0.003, 1.0)
                    bs.inputs["Metallic"].default_value = 0.0
                    bs.inputs["Roughness"].default_value = 0.42

    g20_near = os.path.join(PARTS_ROOT, "g20-letters", "g20-letters-near.glb")
    g20_mid = os.path.join(PARTS_ROOT, "g20-letters", "g20-letters-middle.glb")
    _style_g20_metal_swoosh(_import_glb_into(col, g20_near, (-0.78, -1.82, 0.0), yaw=0.0, scale=(0.71, 0.71, 0.71)))
    _style_g20_metal_swoosh(_import_glb_into(col, g20_mid, (5.96, 2.60, 1.81), yaw=math.radians(-16.0), scale=(0.58, 0.58, 0.58)))
    _style_g20_metal_swoosh(_import_glb_into(col, g20_mid, (-7.85, 3.65, 1.56), yaw=math.radians(8.0), scale=(0.56, 0.56, 0.56)))

    # 6. Build exact PnP-matched low 2-storey South Clubhouse & single curved Crystal Ballroom flag balcony.
    _build_south_clubhouse_and_rotunda(col, mats)

    # 7. Real sibling leaf hedges with sunlit top crown + deep shaded leaves (matches photo p10/50/90!), lamp & umbrellas.
    hedge_glb = os.path.join(PARTS_ROOT, "doral-hedge", "doral-hedge-near.glb")
    _import_glb_into(col, hedge_glb, (6.05, 3.45, Z_TOP), yaw=math.radians(-16.0), scale=(1.18, 0.85, 1.16), hedge_palette=True)
    _import_glb_into(col, hedge_glb, (-8.10, 4.35, Z_TOP), yaw=math.radians(4.0), scale=(1.15, 0.85, 1.05), hedge_palette=True)
    _import_glb_into(col, hedge_glb, (-13.5, 4.55, Z_TOP), yaw=0.0, scale=(1.22, 0.85, 0.92), hedge_palette=True)
    _import_glb_into(col, hedge_glb, (-11.6, 1.95, Z_TOP - 0.14), yaw=0.0, scale=(1.58, 0.76, 0.64), hedge_palette=True)

    lamp_glb = os.path.join(PARTS_ROOT, "cast-iron-lamp", "cast-iron-lamp-near.glb")
    _import_glb_into(col, lamp_glb, (-14.2, 7.6, Z_TOP), yaw=0.2, scale=(1.15, 1.15, 1.15))

    umb_glb = os.path.join(PARTS_ROOT, "garden-umbrella", "garden-umbrella-near.glb")
    yellow_canopy = (0.88, 0.72, 0.24)
    _import_glb_into(col, umb_glb, (-15.2, 6.2, Z_TOP), yaw=0.2, scale=(1.15, 1.15, 1.15), tint_canopy=yellow_canopy)
    _import_glb_into(col, umb_glb, (-18.4, 5.4, Z_TOP), yaw=0.9, scale=(1.12, 1.12, 1.12), tint_canopy=yellow_canopy)


def _setup_shaded_cream_miami_lighting(scene: bpy.types.Scene) -> None:
    """Bright sunlit Miami morning sky + warm front-angled sun matching the photo:
    South Clubhouse glows warm sunlit Florida cream (~200-220) while recessed colonnade stays in deep cool shade!
    """
    world = bpy.data.worlds.new("Terrace_Miami_World")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Strength"].default_value = 1.85
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])
    if os.path.exists(HDRI_EXR):
        env = nt.nodes.new("ShaderNodeTexEnvironment")
        env.image = bpy.data.images.load(HDRI_EXR, check_existing=True)
        mp = nt.nodes.new("ShaderNodeMapping")
        mp.inputs["Rotation"].default_value = (0.0, 0.0, math.radians(155.0))
        tc = nt.nodes.new("ShaderNodeTexCoord")
        nt.links.new(tc.outputs["Generated"], mp.inputs["Vector"])
        nt.links.new(mp.outputs["Vector"], env.inputs["Vector"])
        nt.links.new(env.outputs["Color"], bg.inputs["Color"])

    # Warm front-angled Miami sun shining ONTO the +Y South Clubhouse facade (warm champagne cream + crisp deep gallery shade.)
    sun_d = bpy.data.lights.new("Miami_Raking_Sun", type="SUN")
    sun_d.energy = 4.4
    sun_d.color = (1.0, 0.90, 0.74)
    sun_d.angle = math.radians(2.2)
    sun_o = bpy.data.objects.new("Miami_Raking_Sun", sun_d)
    sun_o.rotation_euler = Vector((0.34, 0.64, -0.68)).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(sun_o)

    # Restrained interior gallery lights so recessed colonnade reads in deep realistic shade behind sunlit columns.
    for gx in (-20.0, -13.0, -6.0):
        for gz in (Z_TOP + 2.35, Z_BAL2 + 1.95):
            ld = bpy.data.lights.new(f"GalLamp_W_{int(gx)}_{int(gz)}", type="POINT")
            ld.energy = 24.0
            ld.color = (1.0, 0.84, 0.62)
            ld.shadow_soft_size = 0.65
            lo = bpy.data.objects.new(f"GalLamp_W_{int(gx)}_{int(gz)}", ld)
            lo.location = (gx, 16.8, gz)
            scene.collection.objects.link(lo)
    for k in range(5):
        a = math.radians(-122.0) + (k / 4.0) * math.radians(52.0)
        for gz in (Z_TOP + 2.35, Z_BAL2 + 1.95):
            ld = bpy.data.lights.new(f"GalLamp_R_{k}_{int(gz)}", type="POINT")
            ld.energy = 28.0
            ld.color = (1.0, 0.86, 0.66)
            ld.shadow_soft_size = 0.65
            lo = bpy.data.objects.new(f"GalLamp_R_{k}_{int(gz)}", ld)
            lo.location = (RCX + math.cos(a) * (R_BAL - 1.9), RCY + math.sin(a) * (R_BAL - 1.9), gz)
            scene.collection.objects.link(lo)


def _configure_cycles(scene: bpy.types.Scene, samples: int = 72) -> None:
    scene.render.engine = "CYCLES"
    scene.cycles.device = "GPU"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.refresh_devices()
    for dev in prefs.devices:
        dev.use = (dev.type == "METAL")
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.014
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    scene.cycles.transparent_max_bounces = 16
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        scene.view_settings.look = "None"
    scene.view_settings.exposure = -0.10


def _bake_scanned_pbr_for_gltf(
    mat_name: str,
    folder: str,
    tint: tuple[float, float, float],
    mix: float,
    rough: float,
    nor_str: float,
    nor_folder: str | None = None,
    pure_mul_tint: bool = False,
) -> None:
    """Re-link a scanned Poly Haven PBR texture directly into Principled BSDF so glTF preserves real stucco/cloth scans."""
    mat = bpy.data.materials.get(mat_name)
    if not mat or not mat.use_nodes:
        return
    cache = os.path.join(SOURCE_DIR, "baked-tex-terrace")
    os.makedirs(cache, exist_ok=True)
    src_diff = os.path.join(PBR_ROOT, folder, "diff.jpg")
    nf = nor_folder or folder
    src_nor = os.path.join(PBR_ROOT, nf, "nor_gl.jpg")
    dst_diff = os.path.join(cache, f"{mat_name}_diff.png")
    img = bpy.data.images.load(src_diff, check_existing=False)
    img.scale(512, 512)
    px = list(img.pixels[:])
    tr, tg, tb = tint
    imix = 1.0 - mix
    if pure_mul_tint:
        # Smooth fine woven scarlet velvet (no repeating wave blotches; subtle pile grain only.)
        for y_i in range(512):
            for x_i in range(512):
                i = (y_i * 512 + x_i) * 4
                lum_src = 0.30 * px[i] + 0.59 * px[i + 1] + 0.11 * px[i + 2]
                pile = max(0.84, min(1.12, 0.96 + 0.24 * (lum_src - 0.5)))
                px[i] = min(1.0, tr * pile)
                px[i + 1] = min(1.0, tg * pile)
                px[i + 2] = min(1.0, tb * pile)
    else:
        for i in range(0, len(px), 4):
            px[i] = min(1.0, px[i] * imix + tr * mix)
            px[i + 1] = min(1.0, px[i + 1] * imix + tg * mix)
            px[i + 2] = min(1.0, px[i + 2] * imix + tb * mix)
    img.pixels.foreach_set(px)
    img.filepath_raw = dst_diff
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = rough
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = 0.0
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    td = nt.nodes.new("ShaderNodeTexImage")
    td.image = bpy.data.images.load(dst_diff, check_existing=True)
    td.image.colorspace_settings.name = "sRGB"
    nt.links.new(td.outputs["Color"], bsdf.inputs["Base Color"])
    if os.path.exists(src_nor) and nor_str > 0.0:
        dst_nor = os.path.join(cache, f"{mat_name}_nor.png")
        if not os.path.exists(dst_nor):
            ni = bpy.data.images.load(src_nor, check_existing=False)
            ni.scale(512, 512)
            ni.filepath_raw = dst_nor
            ni.file_format = "PNG"
            ni.save()
            bpy.data.images.remove(ni)
        tn = nt.nodes.new("ShaderNodeTexImage")
        tn.image = bpy.data.images.load(dst_nor, check_existing=True)
        tn.image.colorspace_settings.name = "Non-Color"
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nm.inputs["Strength"].default_value = nor_str
        nt.links.new(tn.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])


def _apply_world_box_uv(obj: bpy.types.Object, density: float = 0.35) -> None:
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    uv = bm.loops.layers.uv.get("UVMap") or bm.loops.layers.uv.new("UVMap")
    mw = obj.matrix_world
    for f in bm.faces:
        n = (mw.to_3x3() @ f.normal).normalized()
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            wp = mw @ loop.vert.co
            if az >= ax and az >= ay:
                loop[uv].uv = (wp.x * density, wp.y * density)
            elif ax >= ay:
                loop[uv].uv = (wp.y * density, wp.z * density)
            else:
                loop[uv].uv = (wp.x * density, wp.z * density)
    bm.to_mesh(obj.data)
    bm.free()


def _export_terrace_glbs(col: bpy.types.Collection) -> dict:
    os.makedirs(PART_DIR, exist_ok=True)
    all_meshes = [o for o in col.objects if o.type == "MESH" and len(o.data.polygons) > 0]
    keep_sep = [o for o in all_meshes if any(k in o.name.lower() for k in ("hedge", "boxwood", "ficus", "lamp", "umbrella", "canopy", "pole", "letter", "g_star", "g_wave", "text", "cube"))]
    stairs_obj = next((o for o in all_meshes if o.name == "Family_Terrace_Stairs_And_Walls"), None)
    flag_objs = [o for o in all_meshes if o.name.startswith("Terrace_Flag40_")]
    arch_objs = [o for o in all_meshes if o not in keep_sep and o != stairs_obj and o not in flag_objs]

    # Attach real Poly Haven scanned warm limestone-ivory stucco & smooth blazing warm scarlet velvet carpet.
    _bake_scanned_pbr_for_gltf("Terrace_Cream_Stucco", "beige_wall_001", (0.86, 0.73, 0.64), 0.80, 0.78, 0.22)
    _bake_scanned_pbr_for_gltf("Terrace_Cream_Trim", "white_plaster_02", (0.90, 0.78, 0.68), 0.84, 0.70, 0.14)
    _bake_scanned_pbr_for_gltf("Terrace_Scarlet_Carpet", "white_plaster_02", (0.86, 0.0008, 0.0002), 1.0, 0.99, 0.36, nor_folder="fabric_pattern_07", pure_mul_tint=True)
    _bake_scanned_pbr_for_gltf("Terrace_Scarlet_Carpet_Riser", "white_plaster_02", (0.44, 0.0006, 0.0001), 1.0, 0.99, 0.32, nor_folder="fabric_pattern_07", pure_mul_tint=True)

    for mname, (rgba, rough, metal) in {
        "Terrace_Gallery_Wall_Warm": ((0.20, 0.17, 0.14, 1.0), 0.88, 0.0),
        "Terrace_Gallery_Door_Glow": ((0.018, 0.016, 0.015, 1.0), 0.24, 0.08),
        "Terrace_Sky_Glass": ((0.48, 0.62, 0.78, 1.0), 0.08, 0.32),
        "Terrace_Poinsettia_Red": ((0.56, 0.001, 0.001, 1.0), 0.48, 0.0),
        "Terrace_Poinsettia_Leaf": ((0.015, 0.055, 0.012, 1.0), 0.78, 0.0),
        "Terrace_Green_Screen": ((0.04, 0.09, 0.05, 1.0), 0.82, 0.0),
    }.items():
        mat = bpy.data.materials.get(mname)
        if mat and mat.use_nodes:
            bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
            if bsdf:
                for inp_n in ("Base Color", "Roughness", "Normal"):
                    inp = bsdf.inputs.get(inp_n)
                    if inp and inp.is_linked:
                        for lk in list(inp.links):
                            mat.node_tree.links.remove(lk)
                bsdf.inputs["Base Color"].default_value = rgba
                bsdf.inputs["Roughness"].default_value = rough
                bsdf.inputs["Metallic"].default_value = metal
                if mname == "Terrace_Gallery_Door_Glow" and "Emission Strength" in bsdf.inputs:
                    bsdf.inputs["Emission Color"].default_value = (1.0, 0.82, 0.58, 1.0)
                    bsdf.inputs["Emission Strength"].default_value = 0.035

    def _join_list(objs: list[bpy.types.Object], name: str, uv_d: float = 0.35) -> bpy.types.Object:
        bpy.ops.object.select_all(action="DESELECT")
        for o in objs:
            o.data = o.data.copy()
            if uv_d > 0:
                _apply_world_box_uv(o, uv_d)
            o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        bpy.ops.object.join()
        m_o = bpy.context.view_layer.objects.active
        m_o.name = name
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        return m_o

    # CRITICAL FIX: Keep South_Clubhouse_And_Rotunda (Left Wing + Rotunda + Gallery) in its OWN dedicated 1024x1024 GI quadrant
    # separate from the 1,000 tiny balusters/columns/statues -> no brown UV bleed onto Left Wing, crisp warm cream matching Cycles.
    shell_obj = next((o for o in arch_objs if o.name == "South_Clubhouse_And_Rotunda"), None)
    detail_objs = [o for o in arch_objs if o != shell_obj]
    if shell_obj:
        _apply_world_box_uv(shell_obj, 0.35)
    merged_arch = _join_list(detail_objs, "Doral_Family_Terrace_Arch", 0.35)
    # Apply Solidify on all 40 flags before joining so every flag is 2-sided with clean outward normals.
    for fo in flag_objs:
        bpy.ops.object.select_all(action="DESELECT")
        fo.select_set(True)
        bpy.context.view_layer.objects.active = fo
        for mod in list(fo.modifiers):
            bpy.ops.object.modifier_apply(modifier=mod.name)
    merged_flags = _join_list(flag_objs, "Doral_Family_Terrace_Flags40", 0.0)
    if stairs_obj:
        _apply_world_box_uv(stairs_obj, 0.45)

    # Decimate ONLY balustrade/column detail before GI bake (NEVER decimate shell_obj or red steps.)
    mod_pre = merged_arch.modifiers.new("DecimateNear", type="DECIMATE")
    mod_pre.ratio = 0.65
    bpy.context.view_layer.objects.active = merged_arch
    bpy.ops.object.modifier_apply(modifier=mod_pre.name)

    # Bake 2048px 4-quadrant Cycles Metal GPU GI lightmap:
    #   Q0 = South_Clubhouse_And_Rotunda (Left Wing + Rotunda + Lit Gallery -> full 1024px resolution, warm cream.)
    #   Q1 = Family_Terrace_Stairs_And_Walls (single unbroken foreground carpet + 6 crisp steps -> no lighter rectangle.)
    #   Q2 = Doral_Family_Terrace_Arch (giant columns, balustrades, statues, wrought iron rails)
    #   Q3 = Doral_Family_Terrace_Flags40 (40 tall upright solidified folded national flags on poles)
    scene = bpy.context.scene
    t_carpet = bpy.data.materials.get("Terrace_Scarlet_Carpet")
    saved_links = []
    t_bsdf = next((n for n in t_carpet.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None) if t_carpet and t_carpet.use_nodes else None
    if t_bsdf:
        for lk in list(t_bsdf.inputs["Base Color"].links):
            saved_links.append((lk.from_socket, lk.to_socket))
            t_carpet.node_tree.links.remove(lk)
        t_bsdf.inputs["Base Color"].default_value = (0.20, 0.17, 0.15, 1.0)
    bake_targets = ([shell_obj] if shell_obj else []) + ([stairs_obj] if stairs_obj else []) + [merged_arch, merged_flags]
    lm_carrier = bake_venue_gi_lightmap(
        bake_targets,
        os.path.join(SOURCE_DIR, "terrace_lm_gi.png"),
        scene.collection,
        res=2048,
        samples=1024,
        margin=8,
        img_name="TerraceLmGi",
    )
    if t_bsdf:
        for fs, ts in saved_links:
            t_carpet.node_tree.links.new(fs, ts)

    info = {
        "part": PART_ID,
        "origin_gltf": [0.0, 0.0, 0.0],
        "spec": os.path.join(PARTS_ROOT, "terrace-spec.json"),
        "lods": {},
        "sources": "the photo (16-pt PnP 4.68px RMS) + scanned PBR stucco/cloth + 2048px 4-quadrant Cycles GI lightmap",
    }
    extra_baked = ([shell_obj] if shell_obj else []) + [merged_flags] + ([stairs_obj] if stairs_obj else [])
    for lod_name, ratio in (("near", 1.0), ("mid", 0.45), ("far", 0.18)):
        bpy.ops.object.select_all(action="DESELECT")
        dup = merged_arch.copy()
        dup.data = merged_arch.data.copy()
        bpy.context.scene.collection.objects.link(dup)
        if ratio < 0.99:
            mod = dup.modifiers.new("Decimate", type="DECIMATE")
            mod.ratio = ratio
            mod.delimit = {"UV"}
            bpy.context.view_layer.objects.active = dup
            bpy.ops.object.modifier_apply(modifier=mod.name)
        dup.data.validate(verbose=False)
        exp_objs = [dup, lm_carrier] + extra_baked + (keep_sep if lod_name != "far" else [])
        tris = 0
        for eo in exp_objs:
            bm = bmesh.new()
            bm.from_mesh(eo.data)
            bmesh.ops.triangulate(bm, faces=bm.faces)
            tris += len(bm.faces)
            bm.free()

        bpy.ops.object.select_all(action="DESELECT")
        for eo in exp_objs:
            eo.select_set(True)
        bpy.context.view_layer.objects.active = dup
        glb_path = os.path.join(PART_DIR, f"{PART_ID}-{lod_name}.glb")
        bpy.ops.export_scene.gltf(
            filepath=glb_path,
            use_selection=True,
            export_format="GLB",
            export_apply=True,
            export_yup=True,
            export_materials="EXPORT",
            export_image_format="WEBP",
            export_image_quality=76,
            export_texcoords=True,
            export_normals=True,
            export_vertex_color="ACTIVE",
            export_meshopt_compression_enable=True,
        )
        size_kb = round(os.path.getsize(glb_path) / 1024.0, 1)
        info["lods"][lod_name] = {"tris": tris, "size_kb": size_kb, "file": os.path.basename(glb_path)}
        print(f"EXPORTED {PART_ID}-{lod_name}.glb | tris={tris} | {size_kb} KB")
        mt = dup.data
        bpy.data.objects.remove(dup, do_unlink=True)
        bpy.data.meshes.remove(mt, do_unlink=True)

    with open(os.path.join(PART_DIR, "sheet.json"), "w") as f:
        json.dump(info, f, indent=2)
    return info


def main() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    os.makedirs(RENDERS_DIR, exist_ok=True)

    def _folded_velvet_carpet() -> bpy.types.Material:
        # Smooth plush scarlet event carpet with ultra-subtle soft cloth pile variation (no stripes, no water-wave bump.)
        m = bpy.data.materials.new("Terrace_Scarlet_Carpet")
        m.use_nodes = True
        nt = m.node_tree
        b = nt.nodes["Principled BSDF"]
        b.inputs["Roughness"].default_value = 0.94
        if "Specular IOR Level" in b.inputs:
            b.inputs["Specular IOR Level"].default_value = 0.06
        if "Sheen Weight" in b.inputs:
            b.inputs["Sheen Weight"].default_value = 0.0
        tc = nt.nodes.new("ShaderNodeTexCoord")
        n_soft = nt.nodes.new("ShaderNodeTexNoise")
        n_soft.inputs["Scale"].default_value = 0.45
        n_soft.inputs["Detail"].default_value = 3.0
        ramp = nt.nodes.new("ShaderNodeValToRGB")
        ramp.color_ramp.elements[0].position = 0.25
        ramp.color_ramp.elements[0].color = (0.20, 0.0005, 0.0008, 1.0)
        ramp.color_ramp.elements[1].position = 0.78
        ramp.color_ramp.elements[1].color = (0.27, 0.0012, 0.0016, 1.0)
        nt.links.new(tc.outputs["Object"], n_soft.inputs["Vector"])
        nt.links.new(n_soft.outputs["Fac"], ramp.inputs["Fac"])
        nt.links.new(ramp.outputs["Color"], b.inputs["Base Color"])
        n_grain = nt.nodes.new("ShaderNodeTexNoise")
        n_grain.inputs["Scale"].default_value = 220.0
        n_grain.inputs["Detail"].default_value = 6.0
        bmp = nt.nodes.new("ShaderNodeBump")
        bmp.inputs["Strength"].default_value = 0.025
        bmp.inputs["Distance"].default_value = 0.004
        nt.links.new(tc.outputs["Object"], n_grain.inputs["Vector"])
        nt.links.new(n_grain.outputs["Fac"], bmp.inputs["Height"])
        nt.links.new(bmp.outputs["Normal"], b.inputs["Normal"])
        return m

    def _solid_mat(name: str, rgb: tuple[float, float, float], rough: float, bump_s: float = 0.0, bump_str: float = 0.0, metal: float = 0.0) -> bpy.types.Material:
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        nt = m.node_tree
        b = nt.nodes["Principled BSDF"]
        b.inputs["Base Color"].default_value = (*rgb, 1.0)
        b.inputs["Roughness"].default_value = rough
        b.inputs["Metallic"].default_value = metal
        if "Sheen Weight" in b.inputs:
            b.inputs["Sheen Weight"].default_value = 0.0
        if bump_s > 0.0:
            ns = nt.nodes.new("ShaderNodeTexNoise")
            ns.inputs["Scale"].default_value = bump_s
            ns.inputs["Detail"].default_value = 5.0
            bmp = nt.nodes.new("ShaderNodeBump")
            bmp.inputs["Strength"].default_value = bump_str
            bmp.inputs["Distance"].default_value = 0.012
            nt.links.new(ns.outputs["Fac"], bmp.inputs["Height"])
            nt.links.new(bmp.outputs["Normal"], b.inputs["Normal"])
        return m

    mats = build_doral_materials()
    mats["scarlet_carpet"] = _folded_velvet_carpet()
    mats["scarlet_riser"] = _solid_mat("Terrace_Scarlet_Carpet_Riser", (0.14, 0.0005, 0.0007), 0.94, 180.0, 0.025)
    # Real Poly Haven scanned sunlit Florida warm champagne-cream stucco & limestone trim (NEVER flat grey.)
    mats["cream_stucco"] = make_scanned_material(
        "Terrace_Cream_Stucco", "beige_wall_001", scale=0.35, tint=(0.92, 0.80, 0.62), tint_mix=0.80,
        rough_scale=0.80, rough_bias=0.14, normal_strength=0.25, macro_var=0.02, ao_strength=0.18,
    )
    mats["cream_trim"] = make_scanned_material(
        "Terrace_Cream_Trim", "white_plaster_02", scale=0.45, tint=(0.95, 0.85, 0.69), tint_mix=0.84,
        rough_scale=0.72, rough_bias=0.12, normal_strength=0.16, macro_var=0.02, ao_strength=0.15,
    )
    mats["gallery_wall_warm"] = _solid_mat("Terrace_Gallery_Wall_Warm", (0.36, 0.31, 0.25), 0.86)
    mats["gallery_door_glow"] = _solid_mat("Terrace_Gallery_Door_Glow", (0.22, 0.17, 0.14), 0.18, metal=0.14)
    bs_gd = next(n for n in mats["gallery_door_glow"].node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    if "Emission Strength" in bs_gd.inputs:
        bs_gd.inputs["Emission Color"].default_value = (1.0, 0.84, 0.62, 1.0)
        bs_gd.inputs["Emission Strength"].default_value = 0.14
    mats["sky_glass"] = _solid_mat("Terrace_Sky_Glass", (0.44, 0.62, 0.80), 0.06, metal=0.36)
    mats["green_screen"] = _solid_mat("Terrace_Green_Screen", (0.045, 0.105, 0.055), 0.82)
    mats["poinsettia_red"] = _solid_mat("Terrace_Poinsettia_Red", (0.48, 0.004, 0.006), 0.54, 30.0, 0.12)
    mats["poinsettia_leaf"] = _solid_mat("Terrace_Poinsettia_Leaf", (0.025, 0.078, 0.018), 0.78, 30.0, 0.14)

    col = bpy.data.collections.new("Venue_FamilyTerrace")
    scene.collection.children.link(col)
    _build_family_terrace_geometry(col, mats)
    _setup_shaded_cream_miami_lighting(scene)

    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)
    print(f"SAVED {BLEND_OUT}")

    # Exact 16-point PnP solved camera from terrace-spec.json (RMS 4.68 px @ 1280x720.)
    _configure_cycles(scene, samples=int(os.environ.get("SAMPLES", "72")))
    if os.environ.get("RENDER_CYCLES") == "1" or os.environ.get("RENDER_ONLY") == "1":
        proof_col = bpy.data.collections.new("Proof_Palms")
        scene.collection.children.link(proof_col)
        _import_glb_into(proof_col, os.path.join(PARTS_ROOT, "date-palm", "date-palm-near.glb"), (-8.6, 8.8, Z_TOP), yaw=0.25, scale=(1.15, 1.15, 1.15))
        _import_glb_into(proof_col, os.path.join(PARTS_ROOT, "date-palm-b", "date-palm-b-near.glb"), (-22.0, 11.5, Z_TOP), yaw=1.8, scale=(0.62, 0.62, 0.62))
        _import_glb_into(proof_col, os.path.join(PARTS_ROOT, "date-palm-b", "date-palm-b-near.glb"), (6.8, -1.6, Z_TOP + 0.6), yaw=2.2, scale=(1.05, 1.05, 1.05))
        cd = bpy.data.cameras.new("Cam_Family_Photo")
        cd.lens = CAM_LENS
        cd.sensor_width = 36.0
        co = bpy.data.objects.new("Cam_Family_Photo", cd)
        co.location = CAM_POS
        cyw, syw = math.cos(CAM_YAW), math.sin(CAM_YAW)
        cp, sp = math.cos(CAM_PITCH), math.sin(CAM_PITCH)
        cr, sr = math.cos(CAM_ROLL), math.sin(CAM_ROLL)
        fwd = Vector((syw * cp, cyw * cp, sp))
        r0 = Vector((cyw, -syw, 0.0))
        u0 = r0.cross(fwd)
        right = r0 * cr + u0 * sr
        up = -r0 * sr + u0 * cr
        rot_m = Matrix((
            (right.x, up.x, -fwd.x, 0.0),
            (right.y, up.y, -fwd.y, 0.0),
            (right.z, up.z, -fwd.z, 0.0),
            (0.0, 0.0, 0.0, 1.0),
        ))
        co.rotation_euler = rot_m.to_euler()
        scene.collection.objects.link(co)
        scene.camera = co
        out_img = os.path.join(RENDERS_DIR, "family-terrace-cycles.png")
        scene.render.filepath = out_img
        bpy.ops.render.render(write_still=True)
        print("RENDERED", out_img)
        for o in list(proof_col.objects):
            bpy.data.objects.remove(o, do_unlink=True)
        bpy.data.collections.remove(proof_col)

    if os.environ.get("RENDER_ONLY") == "1":
        return

    info = _export_terrace_glbs(col)
    print("TERRACE_EXPORT_DONE", json.dumps(info["lods"]))


if __name__ == "__main__":
    main()
