"""Build, render (Cycles Metal GPU), bake AO, and export the G20 Welcome Spot Architecture (venue-welcome-front).

Matched to 5 cm from the arrival photos and the garden photo (solved arrival camera from welcome-spec.json):
  - Warm Florida cream colonnade front (#f0e2c6 measured on the photos):
      * Square molded cream piers + fluted Corinthian columns on travertine plinths (bay width 5.20m)
      * 5cm-accurate white commercial French double glass doors (1.92m pair = two 0.96x2.46m leaves, crisp white stiles/rails,
        0.24m kickplate, paired gleaming polished brass vertical pull handles + backplates at z=1.80m!)
      * Flanking tall side windows (1.05m wide, white horizontal low mid-rail at z=1.27m) + continuous upper transoms (top z=3.85m)
      * Deep shaded porch ceiling (z=4.28m) with dark bronze/walnut 5-blade tropical ceiling fans centered per bay (z=3.92m)
      * Warm sunlit cream interior ballroom behind the glass with pale draped curtains & golden chandelier sconces
  - Wide 5-riser red-carpeted ceremonial steps (width 9.20m, y=7.80..9.70m, rise 0.75m)
  - Ornate black wrought-iron railings left & right with baroque S/C-curls, brass accents & spherical finials

Run headless:
  blender --background --python-exit-code 1 --python packages/builder/blender/doral/build_welcome_front.py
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


def _build_welcome_front_geometry(col: bpy.types.Collection, mats: dict[str, bpy.types.Material]) -> None:
    """Build the three-level Oval Clubhouse and long open-gallery side wings from the solved architectural spec:
      - Level 1 (z=0.85..3.78m): 5-step ceremonial red-carpeted stairs, wrought-iron rails, twin black street lamps,
        white French double glass doors + sidelights (right-center bay swung open into corridor), porch ceiling fans
      - Level 2 (z=3.78..7.80m): giant-order fluted Corinthian columns spanning both storeys, recessed open gallery
        balustrade and dark panoramic ballroom glass across both the oval curve and long straight side wings,
        grand projecting entablature cornice and continuous rooftop balustrade (no solid box wings)
      - Level 3 (z=8.81..14.53m): concentric round top-floor rotunda drum with 8 wide sky-blue multi-pane windows,
        9 paired fluted Corinthian pilasters, upper circular cornice, roof balustrade, and 9 standing marble statues
    """
    z_floor = 0.85
    z_bal2_deck = 3.74
    z_bal2_top = 4.44
    z_cap = 6.95
    z_bal3_bot = 7.80
    z_bal3_top = 8.81
    z_rot_cornice = 12.68
    z_rot_bal_top = 13.38
    z_statue_top = 14.53

    rcx = 0.0
    r_col = 18.492
    rcy_col = 10.20 + r_col          # 28.692m -> center column sits cleanly at (0.0, 10.20)
    r_bal3 = r_col + 0.45            # 18.942m -> front cornice edge at y = 9.75m
    r_wall = r_col - 2.35            # 16.142m -> recessed ground & gallery storefront wall (y_front = 12.55m)
    r_bal2 = r_col - 1.05            # 17.442m -> recessed 2nd-floor open gallery balustrade behind giant columns
    r_drum = 14.762
    rcy_drum = rcy_col - 3.310       # 25.382m -> Level-3 rotunda drum front at y = 10.62m

    a_col1 = 16.691
    a_col2 = 34.417
    d_stat = 13.890
    wing_x0 = r_col * math.sin(math.radians(a_col2))   # 10.45m where oval curve transitions to straight side wings
    wing_y_col = rcy_col - r_col * math.cos(math.radians(a_col2))  # 13.43m
    wing_y_wall = wing_y_col + 2.35                                # 15.78m
    wing_x_max = 26.0

    def arc_xy(cy_c: float, rad: float, ang_deg: float) -> tuple[float, float]:
        a = math.radians(-90.0 + ang_deg)
        return (rcx + rad * math.cos(a), cy_c + rad * math.sin(a))

    # 1. Ground ceremonial steps, curved & wing storefronts, Level-2 gallery deck, grand cornice & side wings
    bm = bmesh.new()
    # Mat idx: 0=cream_stucco, 1=door_white, 2=door_glass, 3=brass, 4=interior_cream, 5=interior_curtain,
    #          6=warm_glow, 7=scarlet_carpet, 8=cream_trim, 9=travertine, 10=porch_soffit, 11=sunlit_pillar, 12=green_edge
    step_w = 9.40
    n_steps = 5
    step_d = 0.44
    step_h = z_floor / n_steps
    n_sx = 32
    for i in range(n_steps):
        z0_s = i * step_h
        z1_s = (i + 1) * step_h
        y0_s = 7.40 + i * step_d
        y1_s = y0_s + step_d + 0.012
        riser_b, riser_t, tread_b = [], [], []
        for ix in range(n_sx + 1):
            u = ix / n_sx
            xs = -step_w * 0.5 + u * step_w
            w_r = 0.006 * math.sin(xs * 2.1 + i * 1.4)
            w_t = 0.005 * math.sin(xs * 1.8 - i * 1.1)
            riser_b.append(bm.verts.new((xs, y0_s + w_r * 0.6, z0_s)))
            riser_t.append(bm.verts.new((xs, y0_s + w_r, z1_s + w_t * 0.4)))
            tread_b.append(bm.verts.new((xs, y1_s, z1_s + w_t)))
        for ix in range(n_sx):
            fr = bm.faces.new((riser_b[ix], riser_b[ix + 1], riser_t[ix + 1], riser_t[ix]))
            fr.material_index = 7
            fr.smooth = True
            ft = bm.faces.new((riser_t[ix], riser_t[ix + 1], tread_b[ix + 1], tread_b[ix]))
            ft.material_index = 7
            ft.smooth = True
        _box_bm(bm, step_w - 0.04, step_d - 0.02, z1_s - 0.015, (0.0, 0.5 * (y0_s + y1_s) + 0.02, (z1_s - 0.015) * 0.5), mat_idx=9)

    # Broad travertine ground terrace deck spanning entire oval & both long side wings + red carpet landing to open door
    _box_bm(bm, 52.0, 7.6, z_floor - 0.02, (0.0, 13.4, (z_floor - 0.02) * 0.5), mat_idx=9)
    _box_bm(bm, step_w + 1.4, 3.85, 0.036, (0.0, 11.45, z_floor + 0.002), mat_idx=7, bevel=0.005)
    # Flanking warm travertine cheek curbs & low garden retaining walls on both sides (matching wide wings)
    for s in (-1.0, 1.0):
        kx = s * (step_w * 0.5 + 0.25)
        for i in range(n_steps):
            zt = (i + 1) * step_h + 0.10
            _box_bm(bm, 0.50, step_d + 0.04, zt, (kx, 7.40 + (i + 0.5) * step_d, zt * 0.5), mat_idx=8, bevel=0.015)
        _box_bm(bm, 16.0, 0.80, 0.32, (s * 15.8, 9.19, 0.16), mat_idx=9, bevel=0.015)

    # Ground-floor white French double glass door bays along the curved front + both straight wings.
    # Right-center bay (+2.55) stays swung open so the interior walk continues straight into the Grand Corridor.
    for bay_cx, bay_y, is_open in [
        (-2.55, 12.50, False),
        ( 2.55, 12.50, True),
        (-7.65, 13.55, False),
        ( 7.65, 13.55, False),
        (-13.40, wing_y_wall, False),
        ( 13.40, wing_y_wall, False),
        (-18.60, wing_y_wall, False),
        ( 18.60, wing_y_wall, False),
    ]:
        _add_double_door_bay(bm, bay_cx, bay_y, z_floor, bay_w=5.10, open_leaves=is_open)

    # Dimly lit warm taupe-ivory ballroom interior behind ground & 2nd-floor bays (no black hole.)
    _box_bm(bm, 24.0, 0.30, 7.0, (-12.5, 18.6, z_floor + 3.5), mat_idx=4)
    _box_bm(bm, 20.0, 0.30, 7.0, (14.5, 18.6, z_floor + 3.5), mat_idx=4)
    _box_bm(bm, 8.0, 0.30, 3.8, (2.55, 18.6, z_bal2_deck + 1.9), mat_idx=4)
    _box_bm(bm, 52.0, 8.5, 0.20, (0.0, 16.5, z_floor - 0.02), mat_idx=9)
    # Interior floors stay behind the curved front and behind both wing walls (no slab edge across the facade)
    for z_in, h_in in ((z_bal2_deck - 0.12, 0.20), (z_cap + 0.10, 0.24)):
        _box_bm(bm, 15.0, 7.0, h_in, (0.0, 16.0, z_in), mat_idx=4)
        for s in (-1.0, 1.0):
            _box_bm(bm, 18.5, 3.6, h_in, (s * 16.75, 17.7, z_in), mat_idx=4)
    # Gallery ceiling beams and drum lamps, seen through the glass
    for k in range(13):
        _box_bm(bm, 0.30, 3.4, 0.26, (-24.0 + k * 4.0, 16.6, z_cap - 0.15), mat_idx=4)
    _box_bm(bm, 50.0, 0.30, 0.26, (0.0, 16.9, z_cap - 0.15), mat_idx=4)
    for lx_d in (-18.0, -9.5, -3.4, 3.4, 9.5, 18.0):
        ly_d = 15.4 if abs(lx_d) < 8.0 else 17.0
        before_d = set(bm.verts)
        _lathe_bm(bm, [(0.02, z_cap - 0.2), (0.02, z_cap - 0.52), (0.48, z_cap - 0.52), (0.48, z_cap - 0.86), (0.02, z_cap - 0.86)], sides=20, mat_idx=6)
        _lathe_bm(bm, [(0.02, z_bal2_deck - 0.2), (0.02, z_bal2_deck - 0.45), (0.30, z_bal2_deck - 0.45), (0.30, z_bal2_deck - 0.66), (0.02, z_bal2_deck - 0.66)], sides=16, mat_idx=6)
        for v in (set(bm.verts) - before_d):
            v.co.x += lx_d
            v.co.y += ly_d
    for sx_i in (-4.0, -1.2, 6.2, 8.8, -8.8):
        _box_bm(bm, 0.38, 0.18, 2.8, (sx_i, 18.35, z_floor + 1.5), mat_idx=5)
        _box_bm(bm, 0.22, 0.12, 0.32, (sx_i, 18.22, z_floor + 2.2), mat_idx=6, bevel=0.02)

    # Helper to extrude a curved front arc segment (from -a_col2 to +a_col2) for galleries & cornices
    def _add_curved_band(bm_t: bmesh.types.BMesh, cy_c: float, r_out: float, r_in: float, z0: float, z1: float, a_deg: float, segs: int, m_idx: int) -> None:
        pts_o = [arc_xy(cy_c, r_out, -a_deg + (i / segs) * 2.0 * a_deg) for i in range(segs + 1)]
        pts_i = [arc_xy(cy_c, r_in, -a_deg + (i / segs) * 2.0 * a_deg) for i in range(segs + 1)]
        vo_b = [bm_t.verts.new((x, y, z0)) for (x, y) in pts_o]
        vo_t = [bm_t.verts.new((x, y, z1)) for (x, y) in pts_o]
        vi_b = [bm_t.verts.new((x, y, z0)) for (x, y) in pts_i]
        vi_t = [bm_t.verts.new((x, y, z1)) for (x, y) in pts_i]
        for i in range(segs):
            for quad in [
                (vo_b[i], vo_b[i + 1], vo_t[i + 1], vo_t[i]),
                (vo_t[i], vo_t[i + 1], vi_t[i + 1], vi_t[i]),
                (vi_b[i], vi_b[i + 1], vo_b[i + 1], vo_b[i]),
                (vi_t[i], vi_t[i + 1], vi_b[i + 1], vi_b[i]),
            ]:
                f = bm_t.faces.new(quad)
                f.material_index = m_idx

    # Level-2 open gallery slab (curving behind giant columns + extending straight along BOTH long side wings.)
    _add_curved_band(bm, rcy_col, r_bal2 + 0.30, r_wall - 0.50, z_bal2_deck - 0.30, z_bal2_deck, a_col2 + 1.0, 28, 8)
    for s in (-1.0, 1.0):
        wing_w = wing_x_max - wing_x0 + 0.6
        wing_cx = s * (wing_x0 + wing_w * 0.5 - 0.3)
        _box_bm(bm, wing_w, 3.4, 0.32, (wing_cx, wing_y_col + 1.6, z_bal2_deck - 0.16), mat_idx=8)

    # Level-2 recessed panoramic dark glass ballroom wall + crisp vertical mullions (curve + open shaded wings.)
    _add_curved_band(bm, rcy_col, r_wall + 0.05, r_wall - 0.08, z_bal2_deck, z_cap - 0.06, a_col2 + 1.0, 28, 2)
    for i in range(13):
        ang = -a_col2 + (i / 12.0) * 2.0 * a_col2
        mx, my = arc_xy(rcy_col, r_wall + 0.09, ang)
        rot_m = Matrix.Translation((mx, my, 0.5 * (z_bal2_deck + z_cap - 0.06))) @ Matrix.Rotation(math.radians(ang), 4, "Z")
        ret = bmesh.ops.create_cube(bm, size=1.0, matrix=rot_m @ Matrix.Diagonal((0.11, 0.14, z_cap - 0.06 - z_bal2_deck, 1.0)))
        for v in ret["verts"]:
            for f in v.link_faces:
                f.material_index = 1
    # Level-2 shaded open gallery inside both straight side wings (warm recessed wall + framed gallery doors, NO grey roof bar.)
    for s in (-1.0, 1.0):
        wing_w = wing_x_max - wing_x0
        wing_cx = s * (wing_x0 + wing_w * 0.5)
        _box_bm(bm, wing_w, 0.18, z_cap - 0.12 - z_bal2_deck, (wing_cx, wing_y_wall + 0.45, 0.5 * (z_bal2_deck + z_cap - 0.12)), mat_idx=10)
        for gx in (13.4, 18.6):
            _box_bm(bm, 2.2, 0.12, 2.2, (s * gx, wing_y_wall + 0.32, z_bal2_deck + 1.15), mat_idx=2)
            _box_bm(bm, 2.38, 0.16, 0.10, (s * gx, wing_y_wall + 0.28, z_bal2_deck + 2.26), mat_idx=1)

    # GRAND MULTI-STEPPED LEVEL-2 ENTABLATURE & PROJECTING CORNICE (bright sunlit cream across curve AND side wings.)
    for z0_c, z1_c, dr_c, m_c in [
        (z_cap - 0.05, z_cap + 0.34, 0.16, 11),
        (z_cap + 0.34, z_cap + 0.54, 0.34, 11),
        (z_cap + 0.54, z_bal3_bot,   0.52, 11),
    ]:
        _add_curved_band(bm, rcy_col, r_col + dr_c, r_wall - 1.2, z0_c, z1_c, a_col2 + 1.5, 32, m_c)
        for s in (-1.0, 1.0):
            wing_w = wing_x_max - wing_x0 + 1.0
            wing_cx = s * (wing_x0 + wing_w * 0.5 - 0.5)
            _box_bm(bm, wing_w, 4.0 + dr_c, z1_c - z0_c, (wing_cx, wing_y_col + 1.7 - dr_c * 0.5, 0.5 * (z0_c + z1_c)), mat_idx=11)

    # Level-2 flat sunlit roof terrace deck behind balustrade (covering both curve & straight side wings; NO box walls.)
    _box_bm(bm, 52.0, 14.0, 0.24, (0.0, 20.0, z_bal3_bot - 0.12), mat_idx=8)

    mesh = bpy.data.meshes.new("Welcome_Colonnade_Front")
    bm.to_mesh(mesh)
    bm.free()
    for _m in [
        mats["cream_stucco"], mats["door_white"], mats["door_glass"], mats["brass"],
        mats["interior_cream"], mats["interior_curtain"], mats["warm_glow"],
        mats["scarlet_carpet"], mats["cream_trim"], mats["travertine"],
        mats["porch_soffit"], mats["sunlit_pillar"], mats["green_edge"],
    ]:
        mesh.materials.append(_m)
    _link(bpy.data.objects.new("Welcome_Colonnade_Front", mesh), col)

    # 2. GIANT-ORDER FLUTED CORINTHIAN COLUMNS spanning Level 1 + Level 2 (z=0.85..6.95m) at exact solved angles.
    giant_col_m = create_corinthian_column_mesh(
        "Welcome_Giant_Column", z_cap - z_floor, 0.36, mats["sunlit_pillar"], mats["travertine"], with_pedestal=True, flutes=18,
    )
    for idx_c, ang_c in enumerate((-a_col2, -a_col1, 0.0, a_col1, a_col2)):
        cx_c, cy_c = arc_xy(rcy_col, r_col, ang_c)
        co = bpy.data.objects.new(f"Welcome_GiantCol_Arc_{idx_c}", giant_col_m)
        co.location = (cx_c, cy_c, z_floor)
        _link(co, col)
    # Straight side-wing giant columns extending both wings cleanly off-frame
    for s in (-1.0, 1.0):
        for k, wx_c in enumerate((15.8, 21.0)):
            co = bpy.data.objects.new(f"Welcome_GiantCol_Wing_{int(s)}_{k}", giant_col_m)
            co.location = (s * wx_c, wing_y_col, z_floor)
            _link(co, col)

    # 3. Dark Walnut/Bronze 5-Blade Tropical Ceiling Fans centered inside ground porch bays
    for idx, fcx in enumerate((-2.55, 2.55, -7.65, 7.65)):
        fy_f = 11.35 if abs(fcx) < 4.0 else 12.25
        _add_ceiling_fan(col, f"Welcome_CeilingFan_{idx}", Vector((fcx, fy_f, 3.45)), mats)

    # 4. Ornate Black Wrought-Iron Scrollwork Railings LEFT & RIGHT flanking the 5 ceremonial steps
    for s, tag in ((-1.0, "Left"), (1.0, "Right")):
        rx = s * (step_w * 0.5 - 0.08)
        _build_curved_wrought_rail(
            col, f"Welcome_IronRail_{tag}",
            Vector((rx, 7.35, 0.05)),
            Vector((rx, 9.65, z_floor + 0.05)),
            0.96, mats,
        )

    # 5. Twin Black Cast-Iron Double-Lantern Street Lamps flanking the garden terrace + trimmed wing hedges.
    lamp_glb = os.path.join(PARTS_ROOT, "cast-iron-lamp", "cast-iron-lamp-near.glb")
    for s in (-1.0, 1.0):
        _import_glb_into(col, lamp_glb, (s * 7.303, 9.103, 0.0), yaw=0.0, scale=(1.05, 1.05, 1.05))

    # 6. CONTINUOUS BALUSTRADES: Level-2 Open Gallery Balustrade (z=3.74..4.44m) + Level-3 Terrace Balustrade (z=7.80..8.81m)
    bal_m2 = create_baluster_mesh("Welcome_Bal2_Baluster", 0.54, mats["cream_trim"])
    bal_m3 = create_baluster_mesh("Welcome_Bal3_Baluster", 0.78, mats["sunlit_pillar"])
    n_bseg = 12
    for i in range(n_bseg):
        a0 = -a_col2 + (i / n_bseg) * 2.0 * a_col2
        a1 = -a_col2 + ((i + 1) / n_bseg) * 2.0 * a_col2
        p2a = Vector((*arc_xy(rcy_col, r_bal2, a0), 0.0))
        p2b = Vector((*arc_xy(rcy_col, r_bal2, a1), 0.0))
        add_balustrade_run(col, p2a, p2b, z_bal2_deck, z_bal2_top - z_bal2_deck, bal_m2, mats["cream_trim"], newel_every=5.5, prefix=f"Welcome_Gal2Bal_{i}_")
        p3a = Vector((*arc_xy(rcy_col, r_bal3, a0), 0.0))
        p3b = Vector((*arc_xy(rcy_col, r_bal3, a1), 0.0))
        add_balustrade_run(col, p3a, p3b, z_bal3_bot, z_bal3_top - z_bal3_bot, bal_m3, mats["sunlit_pillar"], newel_every=4.2, prefix=f"Welcome_Ter3Bal_{i}_")
    # Straight side-wing balustrades on BOTH Level-2 open gallery and Level-3 roof parapet.
    for s in (-1.0, 1.0):
        x_a, x_b = s * wing_x0, s * wing_x_max
        p_l, p_r = (min(x_a, x_b), max(x_a, x_b))
        add_balustrade_run(col, Vector((p_l, wing_y_col + 0.85, 0.0)), Vector((p_r, wing_y_col + 0.85, 0.0)), z_bal2_deck, z_bal2_top - z_bal2_deck, bal_m2, mats["cream_trim"], newel_every=5.2, prefix=f"Wing_Gal2Bal_{int(s)}_")
        add_balustrade_run(col, Vector((p_l, wing_y_col - 0.35, 0.0)), Vector((p_r, wing_y_col - 0.35, 0.0)), z_bal3_bot, z_bal3_top - z_bal3_bot, bal_m3, mats["sunlit_pillar"], newel_every=5.2, prefix=f"Wing_Ter3Bal_{int(s)}_")

    # 7. LEVEL 3: CONCENTRIC ROUND TOP-FLOOR OVAL ROTUNDA DRUM + 8 WIDE BLUE-SKY WINDOWS + 9 PILASTERS + 9 STATUES.
    bm_u = bmesh.new()
    # Mat idx: 0=cream_stucco, 1=sunlit_pillar, 2=door_white, 3=rotunda_sky_glass, 4=iron
    z3_win_bot = z_bal3_top + 0.48     # 9.29m (matches photo window sill exactly)
    z3_win_top = z_rot_cornice - 1.48  # 11.20m (tall bold upper entablature frieze z=11.20..12.68m.)
    a_drum_max = 4.45 * d_stat         # 61.8 deg half-arc matching outer rotunda curve
    n_arc = 40
    # Solid curved thick cylindrical bands (no blue gaps, no square corners sticking outside the drum.)
    for z_lo, z_hi, dr_out, dr_in, midx in [
        (z_bal3_bot,          z3_win_bot,            0.10, -0.70, 0),  # Drum knee wall
        (z3_win_bot,          z3_win_top,           -0.06, -0.30, 3),  # Wide clear sky-blue reflecting windows.
        (z3_win_top,          z_rot_cornice - 0.68,  0.14, -0.75, 0),  # Bold upper entablature frieze
        (z_rot_cornice - 0.68, z_rot_cornice - 0.30, 0.34, -0.75, 1),  # Stepped dentil molding
        (z_rot_cornice - 0.30, z_rot_cornice,        0.54, -0.75, 1),  # Projecting sunlit top circular cornice.
    ]:
        _add_curved_band(bm_u, rcy_drum, r_drum + dr_out, r_drum + dr_in, z_lo, z_hi, a_drum_max, n_arc, midx)
    # Circular flat roof cap strictly INSIDE the rotunda drum radius (no rectangular wings poking out.)
    before_cap = set(bm_u.verts)
    _lathe_bm(bm_u, [(r_drum - 0.15, z_rot_cornice - 0.32), (r_drum - 0.15, z_rot_cornice - 0.04)], sides=48, mat_idx=1, cap_top=True, cap_bottom=True)
    for v in (set(bm_u.verts) - before_cap):
        v.co.y += rcy_drum

    # Crisp white 4x2 / 3x2 French window mullions inside the 8 curved Level-3 sky-blue window bays.
    for i in range(8):
        ang_mid = (-3.5 + i) * d_stat
        bay_span_m = r_drum * math.radians(d_stat) * 0.78
        n_v = 4 if 2 <= i <= 5 else 3
        wx_a, wy_a = arc_xy(rcy_drum, r_drum - 0.01, ang_mid)
        rot_a = Matrix.Translation((wx_a, wy_a, 0.5 * (z3_win_bot + z3_win_top))) @ Matrix.Rotation(math.radians(ang_mid), 4, "Z")
        win_h = z3_win_top - z3_win_bot
        for iv in range(n_v + 1):
            dx_m = (-0.5 + iv / n_v) * bay_span_m
            ret = bmesh.ops.create_cube(bm_u, size=1.0, matrix=rot_a @ Matrix.Translation((dx_m, 0.0, 0.0)) @ Matrix.Diagonal((0.08, 0.14, win_h + 0.06, 1.0)))
            for v in ret["verts"]:
                for f in v.link_faces:
                    f.material_index = 2
        for dz_f in (-0.5, 0.04, 0.5):
            ret = bmesh.ops.create_cube(bm_u, size=1.0, matrix=rot_a @ Matrix.Translation((0.0, 0.0, dz_f * win_h)) @ Matrix.Diagonal((bay_span_m + 0.08, 0.14, 0.08, 1.0)))
            for v in ret["verts"]:
                for f in v.link_faces:
                    f.material_index = 2

    # Small black wrought-iron balustrade pier lanterns along the Level-3 balcony edge
    for li in (-4, -2, 0, 2, 4):
        ang_l = li * d_stat * 0.85
        lx, ly = arc_xy(rcy_col, r_bal3 + 0.04, ang_l)
        _box_bm(bm_u, 0.08, 0.08, 0.52, (lx, ly, z_bal3_top + 0.26), mat_idx=4)
        _box_bm(bm_u, 0.22, 0.22, 0.34, (lx, ly, z_bal3_top + 0.58), mat_idx=4, bevel=0.03)

    u_mesh = bpy.data.meshes.new("Welcome_Oval_Upper")
    bm_u.to_mesh(u_mesh)
    bm_u.free()
    for _m in [mats["cream_stucco"], mats["sunlit_pillar"], mats["door_white"], mats["rotunda_sky_glass"], mats["iron"]]:
        u_mesh.materials.append(_m)
    _link(bpy.data.objects.new("Welcome_Oval_Upper", u_mesh), col)

    # 9 Paired Fluted Corinthian Pilasters + Upper Circular Balustrade + EXACTLY NINE (9) Standing White Statues.
    pil3_m = create_corinthian_column_mesh("Welcome_Oval_Pilaster", z3_win_top - z_bal3_top + 0.35, 0.20, mats["sunlit_pillar"], mats["travertine"], with_pedestal=False, flutes=12)
    bal_m_top = create_baluster_mesh("Welcome_Top_Baluster", 0.54, mats["sunlit_pillar"])
    stat_m = create_parapet_statue_mesh("Welcome_Oval_Statue", mats["sunlit_pillar"])
    for idx_s in range(9):
        ang = (-4 + idx_s) * d_stat
        for dp in (-0.95, 0.95):
            px_p, py_p = arc_xy(rcy_drum, r_drum + 0.14, ang + dp)
            po = bpy.data.objects.new(f"Welcome_OvalPil_{idx_s}_{dp > 0}", pil3_m)
            po.location = (px_p, py_p, z_bal3_top + 0.05)
            po.scale = (0.76, 0.76, 1.0)
            _link(po, col)
        sx_s, sy_s = arc_xy(rcy_drum, r_drum + 0.32, ang)
        so = bpy.data.objects.new(f"Welcome_OvalStatue_{idx_s}", stat_m)
        so.location = (sx_s, sy_s, z_rot_bal_top + 0.06)
        so.rotation_euler = (0.0, 0.0, math.radians(ang))
        so.scale = (0.56, 0.56, 0.56)
        _link(so, col)
        if idx_s < 8:
            ang_n = (-4 + idx_s + 1) * d_stat
            p_a = Vector((*arc_xy(rcy_drum, r_drum + 0.30, ang), 0.0))
            p_b = Vector((*arc_xy(rcy_drum, r_drum + 0.30, ang_n), 0.0))
            add_balustrade_run(col, p_a, p_b, z_rot_cornice, z_rot_bal_top - z_rot_cornice, bal_m_top, mats["sunlit_pillar"], newel_every=4.5, prefix=f"Welcome_TopBal_{idx_s}_")

    # 8. REAL FORMAL COURTYARD GARDEN: limestone slab paving, scalloped fountain pool with a pale stone coping, clipped
    #    hedges on bark mulch, 4 cone trees and the pink, red and white bedding. All outlines are measured on the photo
    #    laid flat with the solved camera (metres, right half, mirrored at x = 0).
    hedge_front = mirrored([(0.0, -5.85), (1.5, -5.80), (2.6, -5.60), (3.2, -5.20), (3.55, -4.40), (3.75, -3.75), (4.4, -3.20), (5.2, -2.65), (5.75, -1.90), (6.1, -1.0), (6.25, -0.40)])
    hedge_pool = mirrored([(0.0, -3.25), (0.9, -3.0), (1.9, -2.8), (2.8, -2.8), (3.3, -2.6), (3.4, -2.2), (3.2, -1.7), (3.25, -1.0), (3.55, 0.0), (3.65, 0.8), (3.5, 1.7), (3.1, 2.3), (3.0, 3.2), (3.0, 3.9), (2.5, 4.4), (1.5, 4.45)])
    hedge_back = mirrored([(0.0, 6.35), (2.6, 6.35), (3.05, 6.1), (3.2, 5.5), (4.0, 5.1), (4.9, 4.5), (5.6, 3.5), (6.0, 2.95)])
    pool_edge = mirrored([(0.0, -2.60), (1.0, -2.45), (1.9, -2.20), (2.5, -1.90), (2.72, -1.35), (2.72, -0.6), (2.6, 0.2), (2.3, 1.0), (2.15, 1.6), (2.1, 2.25), (1.0, 2.30)])
    cones = [(sx * 6.6, 2.75, 1.78, 0.38) for sx in (-1.0, 1.0)] + [(sx * 6.95, 0.20, 1.82, 0.52) for sx in (-1.0, 1.0)]

    plants = PlantMesh(SUN_TO)
    plants.hedge(hedge_front, False, 0.42, 0.50)
    plants.hedge(hedge_pool, True, 0.35, 0.41)
    plants.hedge(hedge_back, False, 0.40, 0.45)
    for s in (-1.0, 1.0):
        plants.hedge([(s * 7.95, 9.20), (s * 15.0, 9.20), (s * 23.4, 9.20)], False, 0.70, 0.96, z0=0.32, density=190.0)
        plants.hedge([(s * 24.68, -14.2), (s * 24.68, -2.0), (s * 24.68, 11.4)], False, 0.44, 0.52, density=150.0)
        plants.hedge([(s * 10.2, -15.17), (s * 17.0, -15.17), (s * 24.0, -15.17)], False, 0.44, 0.52, density=150.0)
    for cx_t, cy_t, h_t, r_t in cones:
        plants.cone(cx_t, cy_t, h_t, r_t)
    keep_out = [(cx_t, cy_t, r_t + 0.10) for cx_t, cy_t, _, r_t in cones]
    rim = smooth_path(hedge_front, False, 0.16)
    rim_n = path_normals(rim, False)
    bed_in = [(x + nx * 0.36, y + ny * 0.36) for (x, y), (nx, ny) in zip(rim, rim_n)]
    bed_out = [(-7.3 * math.cos(a), -8.9 * math.sin(a)) for a in (math.radians(5.0 + 170.0 * i / (len(rim) - 1)) for i in range(len(rim)))]
    plants.bed(bed_in, bed_out, (0.70, 1.45), 170.0, 330.0, keep_out)
    for s in (-1.0, 1.0):
        back = smooth_path([(s * x, y) for x, y in ((3.2, 5.5), (4.0, 5.1), (4.9, 4.5), (5.6, 3.5), (5.95, 3.1))], False, 0.16)
        back_n = path_normals(back, False)
        plants.bed([(x - s * nx * 0.32, y - s * ny * 0.32) for (x, y), (nx, ny) in zip(back, back_n)],
                   [(x - s * nx * 1.25, y - s * ny * 1.25) for (x, y), (nx, ny) in zip(back, back_n)], (0.0, 0.25), 170.0, 330.0, keep_out)
    _link(plants.build("Welcome_Quatrefoil_Garden_Plants", [mats["card_plants"], mats["hedge_tile"], mats["bed_tile"]]), col)

    # Ground that carries the baked sun and shade: 0=garden_stone, 1=pool_coping, 2=mulch
    bm_f = bmesh.new()
    f = bm_f.faces.new([bm_f.verts.new(p) for p in ((-13.0, -12.0, 0.0), (13.0, -12.0, 0.0), (13.0, 9.7, 0.0), (-13.0, 9.7, 0.0))])
    f.material_index = 0

    def _add_ribbon(path: list[tuple[float, float]], closed: bool, o_in: float, o_out: float, z_in: float, z_out: float, m_i: int, uniform: bool = False) -> None:
        nrm = path_normals(path, closed)
        wob = [0.0 if uniform else 0.012 * math.sin(i * 1.7) + 0.02 * math.sin(i * 0.61) for i in range(len(path))]
        va = [bm_f.verts.new((x + nx * (o_in - w), y + ny * (o_in - w), z_in)) for (x, y), (nx, ny), w in zip(path, nrm, wob)]
        vb = [bm_f.verts.new((x + nx * (o_out + w), y + ny * (o_out + w), z_out)) for (x, y), (nx, ny), w in zip(path, nrm, wob)]
        for i in range(len(path) if closed else len(path) - 1):
            j = (i + 1) % len(path)
            fr = bm_f.faces.new((va[i], vb[i], vb[j], va[j]))
            fr.material_index = m_i

    for pts_h, closed, half_t in ((hedge_front, False, 0.21), (hedge_pool, True, 0.175), (hedge_back, False, 0.20)):
        _add_ribbon(smooth_path(pts_h, closed, 0.16), closed, -half_t - 0.17, half_t + 0.17, 0.012, 0.012, 2)
    # Bark under the bedding and around the rim
    for a_in, a_out in zip(zip(bed_in, bed_in[1:]), zip(bed_out, bed_out[1:])):
        grow = 1.035
        fr = bm_f.faces.new([bm_f.verts.new((x, y, 0.010)) for x, y in (a_in[0], (a_out[0][0] * grow, a_out[0][1] * grow), (a_out[1][0] * grow, a_out[1][1] * grow), a_in[1])])
        fr.material_index = 2
    edge = smooth_path(pool_edge, True, 0.16)
    _add_ribbon(edge, True, 0.0, 0.22, 0.35, 0.35, 1, True)
    _add_ribbon(edge, True, 0.22, 0.22, 0.35, 0.0, 1, True)
    _add_ribbon(edge, True, 0.0, 0.0, 0.05, 0.35, 1, True)
    for fc in bm_f.faces:
        fc.normal_update()
        if fc.normal.z < -0.5 and min(v.co.z for v in fc.verts) > 0.005:
            fc.normal_flip()
    f_mesh = bpy.data.meshes.new("Welcome_Garden_Ground")
    bm_f.to_mesh(f_mesh)
    bm_f.free()
    for _m in (mats["garden_stone"], mats["pool_coping"], mats["mulch"]):
        f_mesh.materials.append(_m)
    _link(bpy.data.objects.new("Welcome_Garden_Ground", f_mesh), col)

    # Paving beyond the baked ground, the event runner on the arrival edge and the pool water
    bm_g = bmesh.new()
    for bw, bd, bx, by in ((48.0, 2.5, 0.0, -13.25), (11.0, 23.5, -18.5, -0.25), (11.0, 23.5, 18.5, -0.25), (26.0, 1.8, 0.0, 10.6)):
        _box_bm(bm_g, bw, bd, 0.08, (bx, by, -0.04), mat_idx=0)
    # Event carpet: laid by hand, so its outline and its surface are never quite straight, with a folded edge
    nx_r, ny_r = 90, 18
    rows = []
    for iy in range(ny_r + 1):
        row = []
        for ix in range(nx_r + 1):
            x, y = -9.0 + 18.0 * ix / nx_r, -14.45 + 3.2 * iy / ny_r
            rim = min(ix, nx_r - ix, iy, ny_r - iy)
            sway = 0.012 * math.sin(x * 1.9 + 0.7) + 0.007 * math.sin(x * 4.3)
            lift = 0.004 if rim == 0 else 0.016 + 0.0035 * math.sin(x * 2.3 + y * 1.7) + 0.003 * math.sin(x * 0.9 - y * 3.1)
            row.append(bm_g.verts.new((x + 0.012 * math.sin(y * 3.3), y + sway, lift)))
        rows.append(row)
    for low_r, up_r in zip(rows, rows[1:]):
        for ix in range(nx_r):
            fr = bm_g.faces.new((low_r[ix], low_r[ix + 1], up_r[ix + 1], up_r[ix]))
            fr.material_index, fr.smooth = 2, True
    # Stone kerb round the terrace with a strip of bark outside it, so the paving never ends on bare lawn
    for bw, bd, bx, by in ((48.6, 0.30, 0.0, -14.65), (0.30, 26.3, -24.15, -1.35), (0.30, 26.3, 24.15, -1.35)):
        _box_bm(bm_g, bw, bd, 0.30, (bx, by, -0.11), mat_idx=3, bevel=0.015)
    for bw, bd, bx, by in ((0.70, 26.3, -24.65, -1.35), (0.70, 26.3, 24.65, -1.35), (14.4, 0.70, -17.1, -15.15), (14.4, 0.70, 17.1, -15.15)):
        _box_bm(bm_g, bw, bd, 0.16, (bx, by, -0.06), mat_idx=4)
    fan = [bm_g.verts.new((x, y, 0.15)) for x, y in edge]
    vc_w = bm_g.verts.new((0.0, 0.0, 0.15))
    for i in range(len(fan)):
        fw = bm_g.faces.new((vc_w, fan[i], fan[(i + 1) % len(fan)]))
        fw.material_index = 1
        fw.normal_update()
        if fw.normal.z < 0:
            fw.normal_flip()
    g_mesh = bpy.data.meshes.new("Welcome_Quatrefoil_Garden")
    bm_g.to_mesh(g_mesh)
    bm_g.free()
    for _m in (mats["garden_stone_far"], mats["pool_water"], mats["event_runner"], mats["kerb_far"], mats["mulch_far"]):
        g_mesh.materials.append(_m)
    _link(bpy.data.objects.new("Welcome_Quatrefoil_Garden", g_mesh), col)


def _setup_welcome_lighting(scene: bpy.types.Scene) -> None:
    """Bright warm Florida morning light + bright partly-cloudy sky for crisp glass reflections + subtle warm interior."""
    world = bpy.data.worlds.new("Welcome_Miami_World")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Strength"].default_value = 2.95
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])
    if os.path.exists(HDRI_EXR):
        env = nt.nodes.new("ShaderNodeTexEnvironment")
        env.image = bpy.data.images.load(HDRI_EXR, check_existing=True)
        mp = nt.nodes.new("ShaderNodeMapping")
        mp.inputs["Rotation"].default_value = (0.0, 0.0, math.radians(215.0))
        tc = nt.nodes.new("ShaderNodeTexCoord")
        nt.links.new(tc.outputs["Generated"], mp.inputs["Vector"])
        nt.links.new(mp.outputs["Vector"], env.inputs["Vector"])
        nt.links.new(env.outputs["Color"], bg.inputs["Color"])

    # Bright soft Florida morning sun hitting central pillar (~228), fluted columns, fountain & red carpet cleanly.
    sun_d = bpy.data.lights.new("Welcome_Sun", type="SUN")
    sun_d.energy = 6.8
    sun_d.color = (1.0, 0.94, 0.80)
    sun_d.angle = math.radians(5.5)  # Soft Florida morning sky diffuser matching the arrival photo's gentle shadows.
    sun_o = bpy.data.objects.new("Welcome_Sun", sun_d)
    sun_o.rotation_euler = Vector((-0.22, 0.94, -0.26)).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(sun_o)

    # Subtle warm ballroom interior glow deep behind the reflective French doors
    for idx, lx in enumerate((-2.95, 2.25, 7.45)):
        ld = bpy.data.lights.new(f"Interior_Warm_{idx}", type="AREA")
        ld.size = 2.4
        ld.size_y = 1.8
        ld.energy = 24.0
        ld.color = (1.0, 0.86, 0.66)
        lo = bpy.data.objects.new(f"Interior_Warm_{idx}", ld)
        lo.location = (lx, 15.2, 3.25)
        scene.collection.objects.link(lo)


def _configure_cycles(scene: bpy.types.Scene, samples: int = 96, res: tuple[int, int] = (1440, 960)) -> None:
    scene.render.engine = "CYCLES"
    scene.cycles.device = "GPU"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.refresh_devices()
    for dev in prefs.devices:
        dev.use = (dev.type == "METAL")
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.012
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    scene.cycles.max_bounces = 8
    scene.cycles.diffuse_bounces = 4
    scene.cycles.glossy_bounces = 4
    scene.cycles.transparent_max_bounces = 14
    scene.render.resolution_x = res[0]
    scene.render.resolution_y = res[1]
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Punchy"
    except Exception:
        scene.view_settings.look = "None"
    scene.view_settings.exposure = 0.38


GLTF_SCANNED_SPECS: dict[str, dict] = {
    "Welcome_Sunlit_Pillar": {"folder": "white_plaster_02", "size": 512, "tint": (0.97, 0.95, 0.90), "mix": 0.84, "rough": 0.68, "nor": 0.26},
    "Welcome_Cream_Stucco": {"folder": "beige_wall_001", "size": 512, "tint": (0.94, 0.91, 0.85), "mix": 0.74, "rough": 0.76, "nor": 0.32},
    "Welcome_Cream_Trim": {"folder": "white_plaster_02", "size": 512, "tint": (0.95, 0.92, 0.87), "mix": 0.78, "rough": 0.66, "nor": 0.24},
    "Welcome_Travertine": {"folder": "marble_01", "size": 512, "tint": (0.90, 0.85, 0.76), "mix": 0.70, "rough": 0.56, "nor": 0.26},
    "Welcome_Porch_Soffit": {"folder": "white_plaster_02", "size": 512, "tint": (0.72, 0.66, 0.58), "mix": 0.78, "rough": 0.85, "nor": 0.18},
    "Welcome_Door_White": {"folder": "white_plaster_02", "size": 512, "tint": (0.97, 0.96, 0.94), "mix": 0.90, "rough": 0.36, "nor": 0.08},
    "Welcome_Scarlet_Carpet": {"folder": "white_plaster_02", "picture": "carpet-pile.png", "nor_folder": "fabric_pattern_07", "size": 512, "tint": (1.0, 1.0, 1.0), "mix": 0.0, "rough": 0.97, "nor": 0.60},
    "Welcome_Event_Runner": {"folder": "white_plaster_02", "picture": "carpet-pile.png", "nor_folder": "fabric_pattern_07", "size": 512, "tint": (1.0, 1.0, 1.0), "mix": 0.0, "rough": 0.97, "nor": 0.60},
}


def _prepare_tinted_scan(src_path: str, dst_path: str, size: int, tint: tuple[float, float, float], mix: float, is_color: bool) -> str:
    img = bpy.data.images.load(src_path, check_existing=False)
    img.scale(size, size)
    if is_color:
        px = list(img.pixels[:])
        tr, tg, tb = tint
        imix = 1.0 - mix
        for idx_p in range(0, len(px), 4):
            r0, g0, b0 = px[idx_p], px[idx_p + 1], px[idx_p + 2]
            px[idx_p] = min(1.0, r0 * imix + tr * mix)
            px[idx_p + 1] = min(1.0, g0 * imix + tg * mix)
            px[idx_p + 2] = min(1.0, b0 * imix + tb * mix)
        img.pixels.foreach_set(px)
    img.filepath_raw = dst_path
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)
    return dst_path


def _apply_world_box_uv(obj: bpy.types.Object, density: float = 0.50) -> None:
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    uv_layer = bm.loops.layers.uv.get("UVMap") or bm.loops.layers.uv.new("UVMap")
    glass_idx = next((i for i, m in enumerate(obj.data.materials) if m and m.name == "Welcome_Door_Glass"), -1)
    mw = obj.matrix_world
    for f in bm.faces:
        if f.material_index == glass_idx:
            for loop in f.loops:
                wp = mw @ loop.vert.co
                # The mirrored view runs along the whole front: ground floor in the lower half, gallery in the upper half
                high = f.calc_center_median().z > 3.72
                v = max(0.01, min(0.99, (wp.z - 3.72) / 3.2 if high else (wp.z - 0.85) / 2.9))
                loop[uv_layer].uv = ((wp.x + 26.0) / 52.0, 0.5 * v + (0.5 if high else 0.0))
            continue
        n = (mw.to_3x3() @ f.normal).normalized()
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            wp = mw @ loop.vert.co
            if az >= ax and az >= ay:
                loop[uv_layer].uv = (wp.x * density, wp.y * density)
            elif ax >= ay:
                loop[uv_layer].uv = (wp.y * density, wp.z * density)
            else:
                loop[uv_layer].uv = (wp.x * density, wp.z * density)
    bm.to_mesh(obj.data)
    bm.free()


def _export_welcome_glbs(col: bpy.types.Collection) -> dict:
    """Convert scanned PBR materials to glTF WebP textures, bake Cycles GI lightmap, and export near/mid/far GLBs."""
    os.makedirs(PART_DIR, exist_ok=True)
    os.makedirs(TEX_CACHE, exist_ok=True)
    keep_fine_positions()

    for mname, spec in GLTF_SCANNED_SPECS.items():
        mat = bpy.data.materials.get(mname)
        if not mat or not mat.use_nodes:
            continue
        folder = os.path.join(PBR_ROOT, spec["folder"])
        nor_folder = os.path.join(PBR_ROOT, spec.get("nor_folder", spec["folder"]))
        diff_src = os.path.join(GARDEN_TEX, spec["picture"]) if "picture" in spec else os.path.join(folder, "diff.jpg")
        nor_src = os.path.join(nor_folder, "nor_gl.jpg")
        diff_out = _prepare_tinted_scan(diff_src, os.path.join(TEX_CACHE, f"{mname}_diff.png"), spec["size"], spec["tint"], spec["mix"], True)
        nor_out = _prepare_tinted_scan(nor_src, os.path.join(TEX_CACHE, f"{mname}_nor.png"), spec["size"], (1, 1, 1), 0.0, False) if os.path.exists(nor_src) else None

        nt = mat.node_tree
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.inputs["Roughness"].default_value = spec["rough"]
        bsdf.inputs["Metallic"].default_value = 0.0
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

        nd = nt.nodes.new("ShaderNodeTexImage")
        nd.image = bpy.data.images.load(diff_out, check_existing=True)
        nd.image.colorspace_settings.name = "sRGB"
        nt.links.new(nd.outputs["Color"], bsdf.inputs["Base Color"])

        if nor_out:
            nn = nt.nodes.new("ShaderNodeTexImage")
            nn.image = bpy.data.images.load(nor_out, check_existing=True)
            nn.image.colorspace_settings.name = "Non-Color"
            nmap = nt.nodes.new("ShaderNodeNormalMap")
            nmap.inputs["Strength"].default_value = spec["nor"]
            nt.links.new(nn.outputs["Color"], nmap.inputs["Color"])
            nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    # Clean simple solid materials (interior shadows, fan metal, green border, sky-blue rotunda windows)
    simple_overrides = {
        "Welcome_Green_Edge": ((0.035, 0.085, 0.025, 1.0), 0.92, 0.0),
        "Welcome_Interior_Cream": ((0.62, 0.53, 0.41, 1.0), 0.88, 0.0),
        "Welcome_Interior_Curtain": ((0.66, 0.59, 0.48, 1.0), 0.86, 0.0),
        "Welcome_Fan_Bronze": ((0.06, 0.048, 0.038, 1.0), 0.34, 0.82),
        "Welcome_Fan_Walnut": ((0.04, 0.026, 0.016, 1.0), 0.42, 0.04),
        "Welcome_Rotunda_SkyGlass": ((0.065, 0.24, 0.56, 1.0), 0.10, 0.16),
        "Welcome_Pool_Coping": ((0.50, 0.45, 0.37, 1.0), 0.68, 0.0),
    }

    # Garden textures composed from scanned leaves and blossoms (gen_garden_textures.py) + limestone slabs
    import numpy as np

    def _attach_proc_tex(mat_name: str, rgba_arr: np.ndarray, rough: float, metal: float = 0.0) -> None:
        m = bpy.data.materials.get(mat_name)
        if not m:
            return
        h_t, w_t = rgba_arr.shape[:2]
        out_p = os.path.join(TEX_CACHE, f"{mat_name}_proc.png")
        im_b = bpy.data.images.new(f"{mat_name}_Img", width=w_t, height=h_t, alpha=True)
        im_b.pixels.foreach_set(rgba_arr.astype(np.float32).ravel())
        im_b.filepath_raw = out_p
        im_b.file_format = "PNG"
        im_b.save()
        im_b.colorspace_settings.name = "sRGB"
        nt = m.node_tree
        nt.nodes.clear()
        out_n = nt.nodes.new("ShaderNodeOutputMaterial")
        bs = nt.nodes.new("ShaderNodeBsdfPrincipled")
        bs.inputs["Roughness"].default_value = rough
        bs.inputs["Metallic"].default_value = metal
        nt.links.new(bs.outputs["BSDF"], out_n.inputs["Surface"])
        ti = nt.nodes.new("ShaderNodeTexImage")
        ti.image = im_b
        nt.links.new(ti.outputs["Color"], bs.inputs["Base Color"])

    rng = np.random.default_rng(42)
    S = 512
    for m_n, tex_n, rgh, cut_out in (
        ("Welcome_Card_Plants", "garden-plants.png", 0.80, True),
        ("Welcome_Garden_HedgeTile", "hedge-tile.png", 0.88, False),
        ("Welcome_Garden_BedTile", "flower-tile.png", 0.88, False),
        ("Welcome_Garden_Mulch", "mulch-tile.png", 0.95, False),
        ("Welcome_Garden_MulchFar", "mulch-tile.png", 0.95, False),
        ("Welcome_Pool_Water", "pool-water.png", 0.07, False),
    ):
        nt = bpy.data.materials[m_n].node_tree
        nt.nodes.clear()
        out_n = nt.nodes.new("ShaderNodeOutputMaterial")
        bs = nt.nodes.new("ShaderNodeBsdfPrincipled")
        bs.inputs["Roughness"].default_value = rgh
        if rgh > 0.5:
            bs.inputs["Specular IOR Level"].default_value = 0.0
        nt.links.new(bs.outputs["BSDF"], out_n.inputs["Surface"])
        ti = nt.nodes.new("ShaderNodeTexImage")
        ti.image = bpy.data.images.load(os.path.join(GARDEN_TEX, tex_n), check_existing=True)
        nt.links.new(ti.outputs["Color"], bs.inputs["Base Color"])
        if cut_out:
            snap = nt.nodes.new("ShaderNodeMath")
            snap.operation = "ROUND"
            nt.links.new(ti.outputs["Alpha"], snap.inputs[0])
            nt.links.new(snap.outputs["Value"], bs.inputs["Alpha"])

    # 3. Warm pale limestone ashlar paving slabs with crisp stone joints & subtle per-slab variation.
    st = np.zeros((S, S, 4), dtype=np.float32)
    st[:, :, 3] = 1.0
    rows_s, cols_s = 4, 3
    sh, sw = S // rows_s, S // cols_s
    for r_i in range(rows_s):
        x_off = (sw // 2) if (r_i % 2 == 1) else 0
        for c_i in range(-1, cols_s + 1):
            x0 = max(0, c_i * sw + x_off)
            x1 = min(S, (c_i + 1) * sw + x_off)
            y0, y1 = r_i * sh, min(S, (r_i + 1) * sh)
            if x1 <= x0:
                continue
            tone = 0.82 + 0.10 * ((r_i * 7 + c_i * 13) % 5) / 4.0
            st[y0:y1, x0:x1, 0] = tone * 0.96
            st[y0:y1, x0:x1, 1] = tone * 0.91
            st[y0:y1, x0:x1, 2] = tone * 0.82
            # Subtle warm limestone pore speckle inside each slab
            noise = rng.normal(0.0, 0.018, (y1 - y0, x1 - x0, 1)).astype(np.float32)
            st[y0:y1, x0:x1, :3] = np.clip(st[y0:y1, x0:x1, :3] + noise, 0.0, 1.0)
            # Crisp warm-tan mortar joint lines along slab borders.
            st[y0:min(S, y0 + 5), x0:x1, :3] = (0.62, 0.58, 0.51)
            if x0 > 0:
                st[y0:y1, x0:min(S, x0 + 5), :3] = (0.62, 0.58, 0.51)
    _attach_proc_tex("Welcome_Garden_Stone", st, rough=0.72)
    _attach_proc_tex("Welcome_Garden_FarStone", st, rough=0.72)

    for mname, (rgba, rough, metal) in simple_overrides.items():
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

    # Architectural French door glass: the mirrored garden over the lit rooms behind
    dglass = bpy.data.materials.get("Welcome_Door_Glass")
    if dglass:
        nt = dglass.node_tree
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.inputs["Base Color"].default_value = (0.008, 0.010, 0.009, 1.0)
        bsdf.inputs["Metallic"].default_value = 0.0
        bsdf.inputs["Roughness"].default_value = 0.04
        bsdf.inputs["Alpha"].default_value = 0.58
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
        nt_tex = nt.nodes.new("ShaderNodeTexImage")
        nt_tex.image = bpy.data.images.load(os.path.join(GARDEN_TEX, "glass-view.png"), check_existing=True)
        nt.links.new(nt_tex.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = 1.0
        if hasattr(dglass, "blend_method"):
            dglass.blend_method = "BLEND"

    # Partition Welcome Front into 3 dedicated high-texel lightmap quadrants (~1cm/texel on front columns & door frames.)
    #   Q0: Welcome_Colonnade_Front (hero columns, door frames, porch & steps -> full 1024x1024 resolution, no blotches.)
    #   Q1: Welcome_Oval_Upper (2nd-floor oval house walls, windows & cornices)
    #   Q3: Welcome_Garden_Ground (paving, coping and bark with the shadows of hedges, cones and columns)
    #   Q2: Detail (balustrades, wrought iron rails, fluted columns, oval pilasters, statues & ceiling fans)
    objs = [o for o in col.objects if o.type == "MESH" and len(o.data.polygons) > 0]
    keep_sep = [o for o in objs if any(k in o.name.lower() for k in ("hedge", "boxwood", "lamp", "lantern", "quatrefoil_garden"))]
    for ko in keep_sep:
        if ko.name == "Welcome_Quatrefoil_Garden":
            _apply_world_box_uv(ko, density=0.35)
            # Finer ripples on the pool than slabs on the paving
            uv_w = ko.data.uv_layers.active.data
            for poly in ko.data.polygons:
                if poly.material_index == 1:
                    for li in poly.loop_indices:
                        co = ko.data.vertices[ko.data.loops[li].vertex_index].co
                        uv_w[li].uv = (co.x / 1.7, co.y / 1.7)
    hero_front = next(o for o in objs if o.name == "Welcome_Colonnade_Front")
    oval_upper = next(o for o in objs if o.name == "Welcome_Oval_Upper")
    garden_ground = next(o for o in objs if o.name == "Welcome_Garden_Ground")
    _apply_world_box_uv(garden_ground, density=0.35)
    detail_objs = [o for o in objs if o not in (hero_front, oval_upper, garden_ground) and o not in keep_sep]
    for o in (hero_front, oval_upper):
        o.data = o.data.copy()
        _apply_world_box_uv(o, density=0.50)
    bpy.ops.object.select_all(action="DESELECT")
    for o in detail_objs:
        o.data = o.data.copy()
        _apply_world_box_uv(o, density=0.50)
        o.select_set(True)
    bpy.context.view_layer.objects.active = detail_objs[0]
    bpy.ops.object.join()
    merged_detail = bpy.context.view_layer.objects.active
    merged_detail.name = "Doral_Welcome_Detail"
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Bake 2048px 1024-spp OIDN (albedo+normal) 8px-padded Cycles GI lightmap (one low sun from the right, as in the garden photo)
    scene = bpy.context.scene
    if scene.world and scene.world.use_nodes:
        bg = scene.world.node_tree.nodes.get("Background")
        if bg:
            bg.inputs["Strength"].default_value = 0.72
    for o in scene.objects:
        if o.type == "LIGHT" and o.data.type == "SUN":
            o.data.energy = 3.75
            o.data.color = (1.0, 0.98, 0.93)
            o.rotation_euler = (-SUN_TO).to_track_quat("-Z", "Y").to_euler()
    carpet_mat = bpy.data.materials.get("Welcome_Scarlet_Carpet")
    carpet_link = None
    carpet_bsdf = next((n for n in carpet_mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None) if carpet_mat and carpet_mat.use_nodes else None
    if carpet_bsdf and carpet_bsdf.inputs["Base Color"].is_linked:
        carpet_link = carpet_bsdf.inputs["Base Color"].links[0].from_socket
        carpet_mat.node_tree.links.remove(carpet_bsdf.inputs["Base Color"].links[0])
        carpet_bsdf.inputs["Base Color"].default_value = (0.24, 0.20, 0.17, 1.0)
    bake_objs = [hero_front, oval_upper, merged_detail, garden_ground]
    # Lit rooms behind the glass on both floors
    for lx_r in (-18.0, -9.0, 0.0, 9.0, 18.0):
        for lz_r in (3.52, 6.62):
            lamp = bpy.data.lights.new("Room_Light", type="AREA")
            lamp.shape, lamp.size, lamp.size_y, lamp.energy, lamp.color = "RECTANGLE", 6.0, 1.6, 230.0, (1.0, 0.88, 0.70)
            lamp_o = bpy.data.objects.new("Room_Light", lamp)
            lamp_o.location = (lx_r, 16.4 if abs(lx_r) < 10 else 17.4, lz_r)
            scene.collection.objects.link(lamp_o)
    lm_carrier = bake_venue_gi_lightmap(
        bake_objs,
        os.path.join(SOURCE_DIR, "welcome_lm_gi.png"),
        scene.collection,
        res=2048,
        samples=1024,
        margin=8,
        img_name="WelcomeLmGi",
    )
    if carpet_bsdf and carpet_link is not None:
        carpet_mat.node_tree.links.new(carpet_link, carpet_bsdf.inputs["Base Color"])

    env_carrier = None

    info = {
        "part": PART_ID,
        "origin_gltf": [0.0, 0.0, 0.0],
        "spec": os.path.join(PARTS_ROOT, "oval-house-spec.json"),
        "lods": {},
        "sources": "3-level oval clubhouse and side wings + 2048px 1024-spp OIDN Cycles GI",
    }
    for lod_name, ratio in (("near", 1.0), ("mid", 0.42), ("far", 0.18)):
        bpy.ops.object.select_all(action="DESELECT")
        dup_det = merged_detail.copy()
        dup_det.data = merged_detail.data.copy()
        bpy.context.scene.collection.objects.link(dup_det)
        if ratio < 0.99:
            mod = dup_det.modifiers.new("Decimate", type="DECIMATE")
            mod.ratio = ratio
            mod.delimit = {"UV"}
            bpy.context.view_layer.objects.active = dup_det
            bpy.ops.object.modifier_apply(modifier=mod.name)
        dup_det.data.validate(verbose=False)
        exp_objs = [hero_front, oval_upper, dup_det, garden_ground, lm_carrier] + (keep_sep if lod_name != "far" else [])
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
        bpy.context.view_layer.objects.active = hero_front
        glb_path = os.path.join(PART_DIR, f"{PART_ID}-{lod_name}.glb")
        bpy.ops.export_scene.gltf(
            filepath=glb_path,
            use_selection=True,
            export_format="GLB",
            export_apply=True,
            export_yup=True,
            export_materials="EXPORT",
            export_image_format="WEBP",
            export_image_quality=78,
            export_texcoords=True,
            export_normals=True,
            export_vertex_color="ACTIVE",
            export_meshopt_compression_enable=True,
        )
        size_kb = round(os.path.getsize(glb_path) / 1024.0, 1)
        info["lods"][lod_name] = {"tris": tris, "size_kb": size_kb, "file": os.path.basename(glb_path)}
        print(f"EXPORTED {PART_ID}-{lod_name}.glb | tris={tris} | {size_kb} KB")
        mt = dup_det.data
        bpy.data.objects.remove(dup_det, do_unlink=True)
        bpy.data.meshes.remove(mt, do_unlink=True)

    with open(os.path.join(PART_DIR, "sheet.json"), "w") as f:
        json.dump(info, f, indent=2)
    return info


def _prepare_proof_foreground(scene: bpy.types.Scene) -> bpy.types.Collection:
    """Import real sibling assets (garden, G20 letters, fountain + courtyard palms for glass reflections) for Cycles ground truth."""
    proof_col = bpy.data.collections.new("Proof_Foreground")
    scene.collection.children.link(proof_col)

    # 1. Garden (plants untouched; only lift carpet to arrival-photo sunlit scarlet + dark soil border)
    g_objs = _import_glb_into(proof_col, os.path.join(PARTS_ROOT, "welcome-ground-garden", "welcome-ground-garden-near.glb"), (0.0, 0.0, 0.0), yaw=0.0, scale=(1.0, 1.0, 1.0))
    for o in g_objs:
        if o.type != "MESH":
            continue
        for m in o.data.materials:
            if not m or not m.use_nodes:
                continue
            low = m.name.lower()
            bs = next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
            if not bs:
                continue
            if "kerb" in low or "mulch" in low or "travertine" in low:
                for lk in list(bs.inputs["Base Color"].links):
                    m.node_tree.links.remove(lk)
                bs.inputs["Base Color"].default_value = (0.045, 0.032, 0.022, 1.0)
                bs.inputs["Roughness"].default_value = 0.95
            elif "carpet" in low:
                # Real woven fabric scan with near-no grazing Fresnel specular -> exact arrival-photo sunlit scarlet carpet (~120).
                c_scan = make_scanned_material(
                    "Welcome_Foreground_Woven_Carpet", "fabric_pattern_07",
                    scale=3.4, tint=(0.48, 0.0022, 0.0022), tint_mix=0.96,
                    rough_scale=0.94, rough_bias=0.05, normal_strength=0.45, macro_var=0.05, ao_strength=0.22,
                )
                cb = next(n for n in c_scan.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
                if "Specular IOR Level" in cb.inputs:
                    cb.inputs["Specular IOR Level"].default_value = 0.015
                if "Sheen Weight" in cb.inputs:
                    cb.inputs["Sheen Weight"].default_value = 0.0
                o.data.materials[list(o.data.materials).index(m)] = c_scan

    # 2. G20 letters: satin warm champagne-gold + vivid crimson-red swoosh + dark crimson grooves
    wg_mat = bpy.data.materials.new("G20_WaveRed_Groove_W")
    wg_mat.use_nodes = True
    wg_mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.18, 0.004, 0.004, 1.0)
    wg_mat.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.55
    l_objs = _import_glb_into(proof_col, os.path.join(PARTS_ROOT, "g20-letters", "g20-letters-near.glb"), (-1.85, 3.05, 0.56), yaw=0.0, scale=(0.66, 0.66, 0.66))
    for o in l_objs:
        if o.type != "MESH":
            continue
        if "wave_white" in o.name.lower():
            o.data.materials.clear()
            o.data.materials.append(wg_mat)
            continue
        for m in o.data.materials:
            if not m or not m.use_nodes:
                continue
            bs = next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
            if not bs:
                continue
            low = m.name.lower()
            if "gold" in low or "ring" in low:
                bs.inputs["Base Color"].default_value = (0.98, 0.80, 0.24, 1.0)
                bs.inputs["Metallic"].default_value = 0.86
                bs.inputs["Roughness"].default_value = 0.20
            elif "wave" in low or "red" in low:
                bs.inputs["Base Color"].default_value = (0.72, 0.004, 0.003, 1.0)
                bs.inputs["Metallic"].default_value = 0.0
                bs.inputs["Roughness"].default_value = 0.42
                if "Specular IOR Level" in bs.inputs:
                    bs.inputs["Specular IOR Level"].default_value = 0.04

    # 3. Fountain: fix inverted normals & UV-less broken normalMap -> crisp weathered light-grey limestone PBR scan.
    limestone_mat = make_scanned_material(
        "Welcome_Fountain_Limestone_Scan", "pavement_02",
        scale=0.85, tint=(0.76, 0.75, 0.71), tint_mix=0.68,
        rough_scale=0.72, rough_bias=0.14, normal_strength=0.28, macro_var=0.06, ao_strength=0.25,
    )
    spray_mat = bpy.data.materials.new("Welcome_Fountain_Spray")
    spray_mat.use_nodes = True
    sb = spray_mat.node_tree.nodes["Principled BSDF"]
    sb.inputs["Base Color"].default_value = (0.94, 0.96, 0.98, 1.0)
    sb.inputs["Roughness"].default_value = 0.12
    sb.inputs["Alpha"].default_value = 0.62
    f_objs = _import_glb_into(proof_col, os.path.join(PARTS_ROOT, "horse-fountain", "horse-fountain-near.glb"), (-1.42, 6.05, 0.36), yaw=0.0, scale=(1.04, 1.04, 1.04))
    for o in f_objs:
        if o.type != "MESH":
            continue
        if "stream" in o.name.lower() or "drop" in o.name.lower():
            o.data.materials.clear()
            o.data.materials.append(spray_mat)
        elif "poolwater" in o.name.lower():
            continue
        else:
            bm_f = bmesh.new()
            bm_f.from_mesh(o.data)
            bmesh.ops.recalc_face_normals(bm_f, faces=bm_f.faces)
            bm_f.to_mesh(o.data)
            bm_f.free()
            o.data.materials.clear()
            o.data.materials.append(limestone_mat)

    # 4. Real Doral courtyard palms STRICTLY BEHIND the camera (y < -18.5m!) so they NEVER block lens or cast shadow on pillar,
    #    yet reflect vivid sky-framed palm fronds cleanly inside every French door glass pane.
    palm_a = os.path.join(PARTS_ROOT, "date-palm", "date-palm-near.glb")
    palm_b = os.path.join(PARTS_ROOT, "royal-palm-a", "royal-palm-a-mid.glb")
    for px, py, sc, yw, pth in [
        (-8.5, -19.5, 1.35, 0.4, palm_a),
        (7.5, -19.0, 1.30, 1.9, palm_a),
        (-2.5, -23.5, 1.45, 0.9, palm_b),
        (4.2, -22.5, 1.40, 2.4, palm_b),
        (-13.0, -21.0, 1.35, 1.3, palm_b),
        (13.5, -21.0, 1.35, 0.6, palm_b),
    ]:
        if os.path.exists(pth):
            _import_glb_into(proof_col, pth, (px, py, 0.0), yaw=yw, scale=(sc, sc, sc))

    return proof_col


def main() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    os.makedirs(RENDERS_DIR, exist_ok=True)

    mats = build_doral_materials()
    # Real Poly Haven CC0 PBR material scans at true physical size (no flat colors.)
    mats["sunlit_pillar"] = make_scanned_material(
        "Welcome_Sunlit_Pillar", "white_plaster_02",
        scale=0.45, tint=(1.0, 0.96, 0.84), tint_mix=0.82,
        rough_scale=0.72, rough_bias=0.14, normal_strength=0.35, macro_var=0.05, ao_strength=0.16,
    )
    mats["cream_stucco"] = make_scanned_material(
        "Welcome_Cream_Stucco", "beige_wall_001",
        scale=0.38, tint=(0.88, 0.79, 0.66), tint_mix=0.66,
        rough_scale=0.78, rough_bias=0.12, normal_strength=0.45, macro_var=0.07, ao_strength=0.26,
    )
    mats["cream_trim"] = make_scanned_material(
        "Welcome_Cream_Trim", "white_plaster_02",
        scale=0.50, tint=(0.90, 0.83, 0.70), tint_mix=0.70,
        rough_scale=0.68, rough_bias=0.12, normal_strength=0.30, macro_var=0.05, ao_strength=0.24,
    )
    mats["travertine"] = make_scanned_material(
        "Welcome_Travertine", "marble_01",
        scale=0.55, tint=(0.86, 0.80, 0.68), tint_mix=0.65,
        rough_scale=0.55, rough_bias=0.12, normal_strength=0.30, macro_var=0.05, ao_strength=0.24,
    )
    mats["porch_soffit"] = make_scanned_material(
        "Welcome_Porch_Soffit", "white_plaster_02",
        scale=0.40, tint=(0.66, 0.54, 0.44), tint_mix=0.78,
        rough_scale=0.85, rough_bias=0.08, normal_strength=0.20, macro_var=0.04, ao_strength=0.22,
    )
    mats["door_white"] = make_scanned_material(
        "Welcome_Door_White", "white_plaster_02",
        scale=0.90, tint=(0.94, 0.91, 0.87), tint_mix=0.88,
        rough_scale=0.32, rough_bias=0.14, normal_strength=0.08, macro_var=0.02, ao_strength=0.14,
    )
    mats["scarlet_carpet"] = make_scanned_material(
        "Welcome_Scarlet_Carpet", "fabric_pattern_07",
        scale=3.2, tint=(0.48, 0.0012, 0.0010), tint_mix=0.96,
        rough_scale=0.94, rough_bias=0.05, normal_strength=0.55, macro_var=0.06, ao_strength=0.28,
    )
    sc_b = next(n for n in mats["scarlet_carpet"].node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    if "Specular IOR Level" in sc_b.inputs:
        sc_b.inputs["Specular IOR Level"].default_value = 0.015
    if "Sheen Weight" in sc_b.inputs:
        sc_b.inputs["Sheen Weight"].default_value = 0.0
    mats["green_edge"] = make_scanned_material(
        "Welcome_Green_Edge", "fabric_pattern_07",
        scale=2.5, tint=(0.035, 0.085, 0.025), tint_mix=0.88,
        rough_scale=0.90, rough_bias=0.06, normal_strength=0.30, macro_var=0.05, ao_strength=0.20,
    )
    mats["interior_cream"] = make_scanned_material(
        "Welcome_Interior_Cream", "white_plaster_02",
        scale=0.40, tint=(0.030, 0.028, 0.024), tint_mix=0.92,
        rough_scale=0.85, rough_bias=0.08, normal_strength=0.10, macro_var=0.02, ao_strength=0.20,
    )
    mats["interior_curtain"] = make_scanned_material(
        "Welcome_Interior_Curtain", "fabric_pattern_07",
        scale=2.0, tint=(0.065, 0.058, 0.050), tint_mix=0.88,
        rough_scale=0.85, rough_bias=0.06, normal_strength=0.25, macro_var=0.02, ao_strength=0.20,
    )
    mats["warm_glow"] = make_emissive("Welcome_Warm_Glow", (1.0, 0.82, 0.56), strength=1.8)
    mats["fan_bronze"] = make_metal("Welcome_Fan_Bronze", (0.07, 0.055, 0.045), metallic=0.82, roughness=0.34)
    mats["fan_walnut"] = make_scanned_material(
        "Welcome_Fan_Walnut", "wood_table_worn",
        scale=1.2, tint=(0.05, 0.032, 0.020), tint_mix=0.80,
        rough_scale=0.42, rough_bias=0.10, normal_strength=0.25, macro_var=0.03, ao_strength=0.20,
    )
    # Physical architectural float glass: dark interior depth + crisp clear Fresnel reflections of bright sky & palms.
    dglass = bpy.data.materials.new("Welcome_Door_Glass")
    dglass.use_nodes = True
    gb = dglass.node_tree.nodes["Principled BSDF"]
    gb.inputs["Base Color"].default_value = (0.006, 0.009, 0.008, 1.0)
    gb.inputs["Roughness"].default_value = 0.015
    gb.inputs["IOR"].default_value = 1.52
    if "Specular IOR Level" in gb.inputs:
        gb.inputs["Specular IOR Level"].default_value = 0.58
    if "Transmission Weight" in gb.inputs:
        gb.inputs["Transmission Weight"].default_value = 0.14
    if "Coat Weight" in gb.inputs:
        gb.inputs["Coat Weight"].default_value = 0.65
        gb.inputs["Coat IOR"].default_value = 1.56
        gb.inputs["Coat Roughness"].default_value = 0.015
    mats["door_glass"] = dglass
    rglass = bpy.data.materials.new("Welcome_Rotunda_SkyGlass")
    rglass.use_nodes = True
    rb = rglass.node_tree.nodes["Principled BSDF"]
    rb.inputs["Base Color"].default_value = (0.065, 0.24, 0.56, 1.0)
    rb.inputs["Roughness"].default_value = 0.10
    rb.inputs["Metallic"].default_value = 0.16
    mats["rotunda_sky_glass"] = rglass
    for k_m, m_n, col_m, rgh in [
        ("garden_stone", "Welcome_Garden_Stone", (0.94, 0.90, 0.82, 1.0), 0.72),
        ("pool_coping", "Welcome_Pool_Coping", (0.50, 0.45, 0.37, 1.0), 0.68),
        ("pool_water", "Welcome_Pool_Water", (0.24, 0.58, 0.68, 1.0), 0.07),
        ("garden_stone_far", "Welcome_Garden_FarStone", (0.94, 0.90, 0.82, 1.0), 0.72),
        ("card_plants", "Welcome_Card_Plants", (0.19, 0.30, 0.078, 1.0), 0.80),
        ("hedge_tile", "Welcome_Garden_HedgeTile", (0.11, 0.19, 0.048, 1.0), 0.88),
        ("bed_tile", "Welcome_Garden_BedTile", (0.03, 0.08, 0.02, 1.0), 0.88),
        ("mulch", "Welcome_Garden_Mulch", (0.30, 0.09, 0.05, 1.0), 0.95),
        ("kerb_far", "Welcome_Kerb_Far", (0.62, 0.57, 0.48, 1.0), 0.70),
        ("mulch_far", "Welcome_Garden_MulchFar", (0.30, 0.09, 0.05, 1.0), 0.95),
        ("event_runner", "Welcome_Event_Runner", (0.76, 0.105, 0.110, 1.0), 0.95),
    ]:
        gm = bpy.data.materials.new(m_n)
        gm.use_nodes = True
        gbs = gm.node_tree.nodes["Principled BSDF"]
        gbs.inputs["Base Color"].default_value = col_m
        gbs.inputs["Roughness"].default_value = rgh
        mats[k_m] = gm

    col = bpy.data.collections.new("Venue_WelcomeFront")
    scene.collection.children.link(col)
    _build_welcome_front_geometry(col, mats)
    _setup_welcome_lighting(scene)

    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)
    print(f"SAVED {BLEND_OUT}")

    _configure_cycles(scene, samples=int(os.environ.get("SAMPLES", "96")), res=(1280, 854))
    if os.environ.get("RENDER_CYCLES") == "1" or os.environ.get("RENDER_ONLY") == "1":
        proof_col = _prepare_proof_foreground(scene)

        if os.environ.get("RENDER_CYCLES") == "1" or os.environ.get("RENDER_ONLY") == "1":
            # 1. Render final-quality Cycles path-traced ground truth from EXACT arrival-photo camera (identical to live Builder.)
            cd = bpy.data.cameras.new("Cam_Welcome_Arrival")
            cd.lens = 92.0
            cd.sensor_width = 36.0
            co = bpy.data.objects.new("Cam_Welcome_Arrival", cd)
            co.location = Vector((0.0, -13.40, 1.72))
            co.rotation_euler = (Vector((-0.35, 12.40, 1.48)) - co.location).to_track_quat("-Z", "Y").to_euler()
            scene.collection.objects.link(co)
            scene.camera = co
            out_img = os.path.join(RENDERS_DIR, "welcome-r7-cycles.png")
            scene.render.filepath = out_img
            bpy.ops.render.render(write_still=True)
            print("RENDERED", out_img)

        for o in list(proof_col.objects):
            bpy.data.objects.remove(o, do_unlink=True)
        bpy.data.collections.remove(proof_col)

    if os.environ.get("RENDER_ONLY") == "1":
        return

    info = _export_welcome_glbs(col)
    print("WELCOME_EXPORT_DONE", json.dumps(info["lods"]))


if __name__ == "__main__":
    main()
