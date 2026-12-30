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

from materials import PBR_ROOT, build_doral_materials, make_emissive, make_metal, make_scanned_material
from classical_parts import (
    TAU, _box_bm, _lathe_bm, _link,
    add_balustrade_run, create_baluster_mesh, create_corinthian_column_mesh, create_parapet_statue_mesh,
)
from build_family_terrace import _build_curved_wrought_rail, _import_glb_into
from garden_plants import PlantMesh, mirrored, path_normals, smooth_path
from glb_precision import keep_fine_positions
from venue_lightmap import add_lightmap_carrier_quad, bake_venue_gi_lightmap

SOURCE_DIR = os.environ.get("DORAL_SOURCES", "") + "/blender"
RENDERS_DIR = os.path.join(SOURCE_DIR, "renders")
TEX_CACHE = os.path.join(SOURCE_DIR, "baked-tex-welcome")
BLEND_OUT = os.path.join(SOURCE_DIR, "doral-welcome-front.blend")
PARTS_ROOT = os.environ.get("DORAL_PARTS", "")
PART_ID = "venue-welcome-front"
PART_DIR = os.path.join(PARTS_ROOT, PART_ID)
GARDEN_TEX = os.path.join(PBR_ROOT, "plants", "garden")
# Towards the sun, from the 2.4 m shadow of the right front cone in the garden photo (31.5 degrees high, on the right)
SUN_TO = Vector((1.0, -0.10, 0.613)).normalized()
HDRI_EXR = os.path.join(PBR_ROOT, "kloofendal_48d_partly_cloudy_puresky_2k.hdr")


def _add_ceiling_fan(col: bpy.types.Collection, name: str, pos: Vector, mats: dict[str, bpy.types.Material]) -> None:
    """Dark walnut/bronze 5-blade tropical porch ceiling fan (visible directly at top of arrival photos!)."""
    bm = bmesh.new()
    # Downrod from ceiling (z=+0.36) to motor housing (z=0), plus central bronze motor drum
    _lathe_bm(bm, [
        (0.06, 0.36), (0.06, 0.31), (0.018, 0.30), (0.018, 0.08),
        (0.145, 0.06), (0.155, 0.0), (0.140, -0.055), (0.075, -0.085), (0.005, -0.095),
    ], sides=16, mat_idx=0, cap_top=True, cap_bottom=True)
    # 5 dark walnut tropical fan blades (span 1.42m, slight 10 deg pitch.)
    for k in range(5):
        a = k * TAU / 5.0 + 0.25
        m_blade = (
            Matrix.Rotation(a, 4, "Z")
            @ Matrix.Translation((0.42, 0.0, 0.0))
            @ Matrix.Rotation(math.radians(10.0), 4, "X")
            @ Matrix.Diagonal((0.56, 0.145, 0.014, 1.0))
        )
        ret = bmesh.ops.create_cube(bm, size=1.0, matrix=m_blade)
        for v in ret["verts"]:
            for f in v.link_faces:
                f.material_index = 1
        # Brass blade iron bracket
        m_br = Matrix.Rotation(a, 4, "Z") @ Matrix.Translation((0.18, 0.0, -0.012)) @ Matrix.Diagonal((0.12, 0.045, 0.012, 1.0))
        ret2 = bmesh.ops.create_cube(bm, size=1.0, matrix=m_br)
        for v in ret2["verts"]:
            for f in v.link_faces:
                f.material_index = 2

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for _m in [mats["fan_bronze"], mats["fan_walnut"], mats["brass"]]:
        mesh.materials.append(_m)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = pos
    _link(obj, col)


def _add_double_door_bay(
    bm: bmesh.types.BMesh,
    cx: float,
    y_wall: float,
    z_floor: float,
    bay_w: float = 5.20,
    open_leaves: bool = False,
) -> None:
    """Build ONE 5cm-accurate white commercial French double-door & flanking side-window bay (arrival photos!):
      - Center double glass doors: 1.92m total width (two 0.96m x 2.46m leaves), white stiles (0.11m), center meeting
        stiles (0.10m each), top rail (0.12m), bottom kickplate (0.24m), tall clear glass pane per leaf
      - Paired gleaming polished brass vertical pull handles + rectangular backplates centered at z_floor + 1.05m = 1.80m!
      - Flanking side windows (sidelights): 1.05m wide x 2.46m tall each, with low white horizontal mid-rail at z_floor + 0.52m
      - Continuous upper glazed transom band (z_floor + 2.46..3.10m = 3.21..3.85m)
    Mat idx: 0=cream_stucco, 1=door_white, 2=door_glass, 3=brass, 4=interior_cream, 5=interior_curtain, 6=warm_glow
    """
    door_w = 1.92
    leaf_w = 0.96
    door_h = 2.46
    side_w = 1.05
    transom_h = 0.44
    total_w = door_w + 2.0 * side_w + 0.24  # 4.26m storefront opening inside 5.20m bay
    total_h = door_h + transom_h            # 2.90m opening height (top at z = 3.65m.)

    # Surrounding warm cream stucco piers left/right of opening & header lintel above opening
    pier_side = (bay_w - total_w) * 0.5
    if pier_side > 0.02:
        for s in (-1.0, 1.0):
            _box_bm(bm, pier_side, 0.34, 3.60, (cx + s * (total_w * 0.5 + pier_side * 0.5), y_wall + 0.08, z_floor + 1.80), mat_idx=0)
    _box_bm(bm, bay_w, 0.36, 0.48, (cx, y_wall + 0.08, z_floor + total_h + 0.24), mat_idx=0)

    # Outer crisp white aluminum storefront frame jambs, sill, transom bar & top header
    frame_d = 0.14
    _box_bm(bm, total_w + 0.08, frame_d, 0.09, (cx, y_wall, z_floor + total_h - 0.045), mat_idx=1)       # Top transom header
    _box_bm(bm, total_w + 0.08, frame_d, 0.10, (cx, y_wall, z_floor + door_h + 0.03), mat_idx=1)         # Mid transom bar (z=3.24)
    for s in (-1.0, 1.0):
        # Outer sidelight jambs
        _box_bm(bm, 0.09, frame_d, total_h, (cx + s * (total_w * 0.5 - 0.045), y_wall, z_floor + total_h * 0.5), mat_idx=1)
        # Main vertical mullions separating double doors from flanking sidelights (x = +-0.99m.)
        _box_bm(bm, 0.11, frame_d, total_h, (cx + s * (door_w * 0.5 + 0.055), y_wall, z_floor + total_h * 0.5), mat_idx=1)
        # Sidelight low horizontal rail (z = z_floor + 0.52m = 1.27m - crisp detail behind Monica Crowley.)
        sx = cx + s * (door_w * 0.5 + 0.11 + side_w * 0.5)
        _box_bm(bm, side_w, 0.09, 0.09, (sx, y_wall, z_floor + 0.52), mat_idx=1)
        _box_bm(bm, side_w, 0.09, 0.08, (sx, y_wall, z_floor + 0.04), mat_idx=1)

    # TWO WHITE COMMERCIAL DOUBLE GLASS DOOR LEAVES (each 0.96m wide x 2.46m tall, measured to 5 cm.)
    if open_leaves:
        # Swung inward (+Y, 76 deg) into the Grand Summit Corridor so leaders & camera walk straight through.
        for s in (-1.0, 1.0):
            hinge_x = cx + s * (door_w * 0.5 - 0.02)
            ang = -s * math.radians(76.0)
            m_hinge = Matrix.Translation((hinge_x, y_wall + 0.04, z_floor)) @ Matrix.Rotation(ang, 4, "Z")
            dx_in = -s * leaf_w * 0.5
            # Outer/inner stiles, top rail, bottom kickplate, glass pane, and brass handle on open leaf
            leaf_parts = [
                (0.11, 0.075, door_h, -s * 0.055, 0.0, door_h * 0.5, 1),
                (0.10, 0.075, door_h, -s * (leaf_w - 0.050), 0.0, door_h * 0.5, 1),
                (leaf_w, 0.075, 0.12, dx_in, 0.0, door_h - 0.06, 1),
                (leaf_w, 0.075, 0.24, dx_in, 0.0, 0.12, 1),
                (leaf_w - 0.20, 0.008, door_h - 0.34, dx_in, 0.0, 0.24 + (door_h - 0.34) * 0.5, 2),
                (0.05, 0.09, 0.38, -s * (leaf_w - 0.06), 0.0, 1.05, 3),
            ]
            for pw, pd, ph, px, py, pz, midx in leaf_parts:
                mat_p = m_hinge @ Matrix.Translation((px, py, pz)) @ Matrix.Diagonal((pw, pd, ph, 1.0))
                ret = bmesh.ops.create_cube(bm, size=1.0, matrix=mat_p)
                for v in ret["verts"]:
                    for f in v.link_faces:
                        f.material_index = midx
        # Glass ONLY in flanking sidelights and upper transom (center 1.92m doorway is physically open.)
        for s in (-1.0, 1.0):
            sx = cx + s * (door_w * 0.5 + 0.11 + side_w * 0.5)
            _box_bm(bm, side_w - 0.04, 0.003, door_h - 0.08, (sx, y_wall + 0.015, z_floor + door_h * 0.5), mat_idx=2)
        _box_bm(bm, total_w - 0.10, 0.003, transom_h - 0.06, (cx, y_wall + 0.015, z_floor + door_h + transom_h * 0.5), mat_idx=2)
    else:
        for s in (-1.0, 1.0):
            lx = cx + s * (leaf_w * 0.5)
            # Outer stile (0.11m), inner meeting stile (0.10m), top rail (0.12m), tall bottom kickplate (0.24m)
            _box_bm(bm, 0.11, 0.075, door_h, (lx + s * (leaf_w * 0.5 - 0.055), y_wall - 0.01, z_floor + door_h * 0.5), mat_idx=1)
            _box_bm(bm, 0.10, 0.075, door_h, (lx - s * (leaf_w * 0.5 - 0.050), y_wall - 0.01, z_floor + door_h * 0.5), mat_idx=1)
            _box_bm(bm, leaf_w, 0.075, 0.12, (lx, y_wall - 0.01, z_floor + door_h - 0.06), mat_idx=1)
            _box_bm(bm, leaf_w, 0.075, 0.24, (lx, y_wall - 0.01, z_floor + 0.12), mat_idx=1)
            # Gleaming POLISHED BRASS vertical pull handle + rectangular escutcheon backplate on center stile (z = 1.80m.)
            hx = cx + s * 0.058
            hz = z_floor + 1.05  # Exact 1.05m above porch floor = 1.80m world Z (matches arrival photos.)
            _box_bm(bm, 0.052, 0.014, 0.42, (hx, y_wall - 0.052, hz), mat_idx=3, bevel=0.004)
            for dz_h in (-0.15, 0.15):
                _box_bm(bm, 0.022, 0.058, 0.022, (hx, y_wall - 0.082, hz + dz_h), mat_idx=3)
            before_h = set(bm.verts)
            _lathe_bm(bm, [(0.013, hz - 0.165), (0.013, hz + 0.165)], sides=10, mat_idx=3, cap_bottom=True, cap_top=True)
            for v in (set(bm.verts) - before_h):
                v.co.x += hx
                v.co.y += y_wall - 0.108

        # Thin 3mm architectural dark glossy glass pane (no grey refraction washout -> deep dark glass showing curtains & warm glow.)
        _box_bm(bm, total_w - 0.10, 0.003, total_h - 0.08, (cx, y_wall + 0.015, z_floor + total_h * 0.5), mat_idx=2)

    # Interior pleated champagne curtains framing inside edges of the sidelight windows + warm interior drapes
    for s in (-1.0, 1.0):
        cur_x = cx + s * (total_w * 0.5 - 0.24)
        for p in range(5):
            _box_bm(bm, 0.09, 0.14, total_h - 0.12, (cur_x - s * p * 0.075, y_wall + 0.25 + (p % 2) * 0.04, z_floor + total_h * 0.5), mat_idx=5, bevel=0.02)
