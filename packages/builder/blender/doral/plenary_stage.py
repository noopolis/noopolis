"""Plenary stage for Doral."""
from __future__ import annotations
import bmesh
import bpy
import math
from classical_parts import TAU, _box_bm, _lathe_bm, _link
from g20_logo import add_g20_sign
from mathutils import Vector
from plenary_materials import (
    FLAG_FLY, FLAG_HOIST, FLAG_PHASE, FLAG_STEP, FONT_SANS,
    LEFT_FLAG_CODES, RIGHT_FLAG_CODES, _flag_crease,
)
from plenary_lettering import _add_3d_text, _build_3d_faceted_star, _strut_bm


def _build_stage_wall_and_room(col: bpy.types.Collection, mats: dict[str, bpy.types.Material]) -> None:
    """Build the curved G20 MIAMI 2026 stage wall, embossed G20 right/left columns, taupe curtains, flags, carpet & ceiling."""
    # 1. Floor (woven navy carpet) + ballroom enclosure walls with double champagne-gold horizontal bands (the TV pictures)
    bm_r = bmesh.new()
    _box_bm(bm_r, 38.0, 26.0, 0.08, (0, 0, -0.04), mat_idx=0)
    _box_bm(bm_r, 38.0, 26.0, 0.25, (0, 0, 5.45), mat_idx=3)
    # Enclosure walls WITH real open architectural doorways (South y=-11.5 x=0 from Grand Corridor; West x=-18.5 y=0 to Bilateral VIP Vestibule.)
    # South wall split around central 3.2m x 3.4m open ballroom doorway
    _box_bm(bm_r, 17.4, 0.25, 5.4, (-10.3, -11.5, 2.7), mat_idx=1)
    _box_bm(bm_r, 17.4, 0.25, 5.4, (10.3, -11.5, 2.7), mat_idx=1)
    _box_bm(bm_r, 3.4, 0.25, 2.0, (0.0, -11.5, 4.4), mat_idx=1)
    # West wall split around 2.4m x 2.95m open VIP Vestibule doorway
    _box_bm(bm_r, 0.25, 10.8, 5.4, (-18.5, -6.6, 2.7), mat_idx=1)
    _box_bm(bm_r, 0.25, 10.8, 5.4, (-18.5, 6.6, 2.7), mat_idx=1)
    _box_bm(bm_r, 0.25, 2.6, 2.45, (-18.5, 0.0, 4.18), mat_idx=1)
    # Solid East & North enclosure walls
    for wx, wy, sx, sy in [(18.5, 0, 0.25, 24.0), (0, 12.2, 38.0, 0.25)]:
        _box_bm(bm_r, sx, sy, 5.4, (wx, wy, 2.7), mat_idx=1)
    # Ceiling coffer beams + recessed stepped coffer trim & molded architectural pilasters on side/south walls
    for bx in (-12.0, -6.0, 0.0, 6.0, 12.0):
        _box_bm(bm_r, 0.52, 24.0, 0.30, (bx, 0, 5.22), mat_idx=3)
        _box_bm(bm_r, 0.64, 24.0, 0.08, (bx, 0, 5.36), mat_idx=2)
    for by in (-8.0, -2.5, 3.0, 8.5):
        _box_bm(bm_r, 36.0, 0.52, 0.30, (0, by, 5.22), mat_idx=3)
        _box_bm(bm_r, 36.0, 0.64, 0.08, (0, by, 5.36), mat_idx=2)
    # Architectural side-wall & south-wall classical pilasters, wainscot rails, and doorway architraves
    for py_p in (-9.6, -6.4, -3.2, 3.2, 6.4, 9.6):
        for sx_w in (-1.0, 1.0):
            wx_p = sx_w * 18.28
            _box_bm(bm_r, 0.18, 0.44, 5.25, (wx_p, py_p, 2.62), mat_idx=1)
            _box_bm(bm_r, 0.24, 0.54, 0.26, (wx_p, py_p, 0.13), mat_idx=2)
            _box_bm(bm_r, 0.24, 0.54, 0.22, (wx_p, py_p, 5.02), mat_idx=2)
    for px_p in (-15.0, -11.2, -7.4, -3.6, 7.4, 11.2, 15.0):
        _box_bm(bm_r, 0.44, 0.18, 5.25, (px_p, -11.28, 2.62), mat_idx=1)
        _box_bm(bm_r, 0.54, 0.24, 0.26, (px_p, -11.28, 0.13), mat_idx=2)
        _box_bm(bm_r, 0.54, 0.24, 0.22, (px_p, -11.28, 5.02), mat_idx=2)
    # Molded doorway architraves + lit vestibule backing alcoves behind West & South doorways (no dark holes)
    _box_bm(bm_r, 0.22, 2.90, 0.26, (-18.32, 0.0, 3.08), mat_idx=2)
    _box_bm(bm_r, 0.20, 0.20, 3.05, (-18.32, -1.35, 1.52), mat_idx=1)
    _box_bm(bm_r, 0.20, 0.20, 3.05, (-18.32, 1.35, 1.52), mat_idx=1)
    _box_bm(bm_r, 0.25, 4.4, 4.4, (-21.8, 0.0, 2.2), mat_idx=1)
    _box_bm(bm_r, 3.6, 4.4, 0.18, (-20.2, 0.0, 4.35), mat_idx=1)
    _box_bm(bm_r, 3.6, 4.4, 0.10, (-20.2, 0.0, -0.05), mat_idx=0)
    for side in (-1.0, 1.0):
        _box_bm(bm_r, 3.3, 0.2, 4.4, (-20.2, side * 2.1, 2.2), mat_idx=1)
        _box_bm(bm_r, 0.2, 3.3, 4.6, (side * 2.4, -13.2, 2.3), mat_idx=1)
    _box_bm(bm_r, 3.70, 0.22, 0.26, (0.0, -11.32, 3.55), mat_idx=2)
    _box_bm(bm_r, 0.22, 0.20, 3.50, (-1.75, -11.32, 1.75), mat_idx=1)
    _box_bm(bm_r, 0.22, 0.20, 3.50, (1.75, -11.32, 1.75), mat_idx=1)
    _box_bm(bm_r, 5.0, 0.25, 4.6, (0.0, -14.8, 2.3), mat_idx=1)
    _box_bm(bm_r, 5.0, 3.6, 0.18, (0.0, -13.2, 4.55), mat_idx=1)
    _box_bm(bm_r, 5.0, 3.6, 0.10, (0.0, -13.2, -0.05), mat_idx=0)

    # Explicit world UVs on patterned ballroom carpet (2.4m repeat) & walls
    uv_r = bm_r.loops.layers.uv.new("UVMap")
    for f in bm_r.faces:
        if f.material_index == 0:
            for lp in f.loops:
                lp[uv_r].uv = (lp.vert.co.x / 2.4, lp.vert.co.y / 2.4)
        else:
            n = f.normal
            ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
            for lp in f.loops:
                co = lp.vert.co
                if az >= ax and az >= ay:
                    lp[uv_r].uv = (co.x * 0.4, co.y * 0.4)
                elif ax >= ay:
                    lp[uv_r].uv = (co.y * 0.4, co.z * 0.4)
                else:
                    lp[uv_r].uv = (co.x * 0.4, co.z * 0.4)

    rmesh = bpy.data.meshes.new("Plenary_Ballroom_Shell")
    bm_r.to_mesh(rmesh)
    bm_r.free()
    for _m in [mats["carpet"], mats["ivory_wall"], mats["gold_band"], mats["ceiling_white"]]:
        rmesh.materials.append(_m)
    _link(bpy.data.objects.new("Plenary_Ballroom_Shell", rmesh), col)

    # 1b. Ceiling lamps (recessed downlights), 4 grand crystal chandeliers, wall sconces, overhead trusses & summit screens
    bm_fix = bmesh.new()
    # Mat idx: 0=truss_dark, 1=ceil_lamp, 2=crystal_glow, 3=gold_band, 4=summit_screen
    # 24 recessed circular ceiling downlight cans arrayed across coffer bays (z = 5.31m)
    for lx_c in (-15.0, -9.0, -3.0, 3.0, 9.0, 15.0):
        for ly_c in (-9.6, -5.2, 0.25, 5.75):
            if abs(lx_c) == 9.0 and ly_c == -5.2:
                continue  # a chandelier hangs here
            before_dl = set(bm_fix.verts)
            _lathe_bm(bm_fix, [(0.19, 5.29), (0.19, 5.32), (0.14, 5.32), (0.14, 5.30)], sides=12, mat_idx=0)
            _lathe_bm(bm_fix, [(0.135, 5.305), (0.01, 5.305)], sides=12, mat_idx=1, cap_bottom=True)
            for v in (set(bm_fix.verts) - before_dl):
                v.co.x += lx_c
                v.co.y += ly_c
    # 4 grand tiered crystal-and-champagne ballroom chandeliers in main bays
    for ch_x, ch_y in ((-9.0, -5.2), (9.0, -5.2), (-9.0, 4.55), (9.0, 4.55)):
        before_ch = set(bm_fix.verts)
        _lathe_bm(bm_fix, [(0.16, 5.32), (0.06, 5.20), (0.04, 4.55)], sides=12, mat_idx=3)
        for rad_tier, z_tier, h_tier in ((1.15, 4.98, 0.22), (0.86, 4.74, 0.22), (0.52, 4.52, 0.20)):
            _lathe_bm(bm_fix, [(rad_tier, z_tier), (rad_tier * 0.96, z_tier - h_tier), (rad_tier * 0.86, z_tier - h_tier), (rad_tier * 0.90, z_tier)], sides=20, mat_idx=2)
            _lathe_bm(bm_fix, [(rad_tier * 1.01, z_tier + 0.02), (rad_tier * 1.01, z_tier - 0.02)], sides=20, mat_idx=3)
        for v in (set(bm_fix.verts) - before_ch):
            v.co.x += ch_x
            v.co.y += ch_y
    # 2 slim matte-black overhead broadcast lighting trusses + studio spot cans
    for ty_tr in (-2.2, 2.2):
        for cy_t, cz_t in ((-0.13, 4.56), (0.13, 4.56), (-0.13, 4.82), (0.13, 4.82)):
            _box_bm(bm_fix, 22.0, 0.045, 0.045, (0.0, ty_tr + cy_t, cz_t), mat_idx=0)
        for k in range(56):
            x0, x1 = -11.0 + k * 22.0 / 56, -11.0 + (k + 1) * 22.0 / 56
            up = k % 2 == 0
            for a, b in (((-0.13, 4.56), (-0.13, 4.82)), ((0.13, 4.56), (0.13, 4.82)), ((-0.13, 4.56), (0.13, 4.56)), ((-0.13, 4.82), (0.13, 4.82))):
                (ya, za), (yb, zb) = (a, b) if up else (b, a)
                _strut_bm(bm_fix, (x0, ty_tr + ya, za), (x1, ty_tr + yb, zb), 0.011)
        for sx_tr in (-9.5, -5.0, 0.0, 5.0, 9.5):
            rod = 0.219 if sx_tr == 0.0 else 0.469
            _box_bm(bm_fix, 0.06, 0.06, rod, (sx_tr, ty_tr, 4.845 + rod / 2), mat_idx=0)
            _box_bm(bm_fix, 0.16, 0.22, 0.16, (sx_tr, ty_tr, 4.46), mat_idx=0)
            _box_bm(bm_fix, 0.12, 0.04, 0.12, (sx_tr, ty_tr + (0.12 if ty_tr < 0 else -0.12), 4.46), mat_idx=1)
    # Warm double-shade architectural wall sconces along West, East, and South pilasters
    for sy_sc in (-8.0, 8.0):
        for sx_w in (-1.0, 1.0):
            _box_bm(bm_fix, 0.08, 0.22, 0.42, (sx_w * 18.334, sy_sc, 2.55), mat_idx=3)
            _box_bm(bm_fix, 0.10, 0.14, 0.28, (sx_w * 18.25, sy_sc, 2.60), mat_idx=1)
    for sx_sc in (-13.1, -9.3, -5.5, 5.5, 9.3, 13.1):
        _box_bm(bm_fix, 0.22, 0.08, 0.42, (sx_sc, -11.334, 2.55), mat_idx=3)
        _box_bm(bm_fix, 0.14, 0.10, 0.28, (sx_sc, -11.25, 2.60), mat_idx=1)
    # 4 large wall-mounted widescreen summit broadcast displays (West & East walls) + 2 truss-hung repeater screens
    uv_fix = bm_fix.loops.layers.uv.new("UVMap")
    def _add_screen_panel(cx_s: float, cy_s: float, cz_s: float, w_s: float, h_s: float, facing: str) -> None:
        hw, hh = w_s * 0.5, h_s * 0.5
        if facing in ("+X", "-X"):
            sgn = 1.0 if facing == "+X" else -1.0
            _box_bm(bm_fix, 0.10, w_s + 0.14, h_s + 0.14, (cx_s - sgn * 0.05, cy_s, cz_s), mat_idx=0)
            fx = cx_s + sgn * 0.015
            pts_q = [(fx, cy_s - hw, cz_s - hh), (fx, cy_s + hw, cz_s - hh), (fx, cy_s + hw, cz_s + hh), (fx, cy_s - hw, cz_s + hh)]
            if facing == "-X":
                pts_q = [pts_q[1], pts_q[0], pts_q[3], pts_q[2]]
        else:
            sgn = 1.0 if facing == "+Y" else -1.0
            _box_bm(bm_fix, w_s + 0.14, 0.10, h_s + 0.14, (cx_s, cy_s - sgn * 0.05, cz_s), mat_idx=0)
            fy = cy_s + sgn * 0.015
            pts_q = [(cx_s - hw, fy, cz_s - hh), (cx_s + hw, fy, cz_s - hh), (cx_s + hw, fy, cz_s + hh), (cx_s - hw, fy, cz_s + hh)]
            if facing == "+Y":
                pts_q = [pts_q[1], pts_q[0], pts_q[3], pts_q[2]]
        vs = [bm_fix.verts.new(p) for p in pts_q]
        f = bm_fix.faces.new(vs)
        f.material_index = 4
        for lp, uv in zip(f.loops, [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)]):
            lp[uv_fix].uv = uv
    _add_screen_panel(-18.08, -4.8, 3.25, 3.80, 2.14, "+X")
    _add_screen_panel(-18.08,  4.8, 3.25, 3.80, 2.14, "+X")
    _add_screen_panel( 18.08, -4.8, 3.25, 3.80, 2.14, "-X")
    _add_screen_panel( 18.08,  4.8, 3.25, 3.80, 2.14, "-X")
    # Two pairs hang back to back from the south truss
    for sx_p in (-8.4, 8.4):
        _add_screen_panel(sx_p, -2.26, 3.80, 2.50, 1.40, "-Y")
        _add_screen_panel(sx_p, -2.05, 3.80, 2.50, 1.40, "+Y")

    fmesh_fix = bpy.data.meshes.new("Plenary_Ballroom_Fixtures")
    bm_fix.to_mesh(fmesh_fix)
    bm_fix.free()
    for _m in [mats["truss_dark"], mats["ceil_lamp"], mats["crystal_glow"], mats["gold_band"], mats["summit_screen"]]:
        fmesh_fix.materials.append(_m)
    _link(bpy.data.objects.new("Plenary_Ballroom_Fixtures", fmesh_fix), col)

    # 2. Curved Warm-Ivory G20 MIAMI 2026 Stage Wall (x = -5.85 .. +2.35, right seam lands cleanly behind seat 0)
    bm_s = bmesh.new()
    uv_s = bm_s.loops.layers.uv.new("UVMap")
    segs = 36
    w_stage = 8.20
    h_stage = 4.80
    x_center_stage = -1.75
    y_stage = 9.05

    def stage_xy(u_frac: float) -> tuple[float, float, float]:
        t = (u_frac - 0.5) * 2.0
        x = x_center_stage + t * (w_stage * 0.5)
        y = y_stage - 0.42 * (t ** 2)
        yaw = math.atan2(-0.84 * t, w_stage * 0.5)
        return x, y, yaw

    cols_v = []
    for i in range(segs + 1):
        uf = i / segs
        x, y, _ = stage_xy(uf)
        cols_v.append((bm_s.verts.new((x, y, 0.0)), bm_s.verts.new((x, y, h_stage)), uf))
    for i in range(segs):
        v0b, v0t, u0 = cols_v[i]
        v1b, v1t, u1 = cols_v[i + 1]
        f = bm_s.faces.new((v0b, v1b, v1t, v0t))
        f.material_index = 0
        f.smooth = True
        for loop, uv in zip(f.loops, [(u0, 0.0), (u1, 0.0), (u1, 1.0), (u0, 1.0)]):
            loop[uv_s].uv = uv
    smesh = bpy.data.meshes.new("Plenary_Stage_Wall")
    bm_s.to_mesh(smesh)
    bm_s.free()
    smesh.materials.append(mats["stage_mat"])
    _link(bpy.data.objects.new("Plenary_Stage_Wall", smesh), col)

    def wall_y(x: float) -> float:
        return y_stage - 0.42 * ((x - x_center_stage) / (w_stage * 0.5)) ** 2

    def wall_yaw(x: float) -> float:
        return math.atan2(-0.84 * (x - x_center_stage) / (w_stage * 0.5), w_stage * 0.5)

    # 3. Ten raised stars on the lower band, 42 cm apart, lowest near the middle of the wall
    for i in range(10):
        x = 1.87 + (i - 9) * 0.4189
        z_star = 1.440 + 0.092 * (x + 0.03) ** 2
        _build_3d_faceted_star(col, f"Stage_Star_{i}", Vector((x, wall_y(x) - 0.028, z_star)), wall_yaw(x), 0.112, mats["star_pearl"], mats["star_shade"], mats["white_letters"])

    # 4. Raised letters and the G20 sign above them, both bent to the wall
    _add_3d_text(
        col, "Stage_Text_MIAMI2026", "MIAMI 2026", Vector((-1.259, 0.0, 2.727)),
        0.430, 0.022, mats["white_letters"], side_mat=mats["letters_side"], space_char=1.34, width=1.91,
    )
    text_obj = bpy.data.objects["Stage_Text_MIAMI2026"]
    to_world = text_obj.matrix_world.copy()
    for v in text_obj.data.vertices:
        q = to_world @ v.co
        q.y += wall_y(q.x) - 0.026
        v.co = to_world.inverted() @ q
    add_g20_sign(col, "Stage_Sign_G20", (-1.662, 3.124), 0.003166, wall_y, 0.045,
                 {"gold": mats["sign_gold"], "red": mats["sign_red"], "line": mats["sign_line"]}, FONT_SANS)

    # Plain oak base under the painted wall, white posts at both ends, and the two grooved columns with a grey sign
    bm_b = bmesh.new()
    for i in range(12):
        x0, x1 = (x_center_stage + w_stage * (q / 12.0 - 0.5) for q in (i, i + 1))
        pts_b = [(x0, wall_y(x0) - 0.030, 0.0), (x1, wall_y(x1) - 0.030, 0.0), (x1, wall_y(x1) - 0.030, 0.40), (x0, wall_y(x0) - 0.030, 0.40)]
        bm_b.faces.new([bm_b.verts.new(q) for q in pts_b]).material_index = 0
        lid = [(x0, wall_y(x0) - 0.030, 0.40), (x1, wall_y(x1) - 0.030, 0.40), (x1, wall_y(x1), 0.40), (x0, wall_y(x0), 0.40)]
        bm_b.faces.new([bm_b.verts.new(q) for q in lid]).material_index = 0
    col_w, col_y = 1.40, 8.57
    for side, cx in ((1.0, 3.045), (-1.0, -6.545)):
        _box_bm(bm_b, 0.205, 0.55, h_stage, (cx - side * 0.803, col_y + 0.205, h_stage * 0.5), mat_idx=1, bevel=0.006)
        grooves = (cx - 0.228, cx + 0.196)
        _box_bm(bm_b, col_w - 0.01, 0.30, h_stage, (cx, col_y + 0.162, h_stage * 0.5), mat_idx=3)
        _box_bm(bm_b, col_w, 0.012, h_stage - 2.548, (cx, col_y + 0.006, (h_stage + 2.548) * 0.5), mat_idx=2)
        edges = (cx - col_w * 0.5, grooves[0] - 0.022, grooves[0] + 0.022, grooves[1] - 0.022, grooves[1] + 0.022, cx + col_w * 0.5)
        for x0, x1 in zip(edges[::2], edges[1::2]):
            _box_bm(bm_b, x1 - x0, 0.012, 2.548, ((x0 + x1) * 0.5, col_y + 0.006, 1.274), mat_idx=2)
        add_g20_sign(col, f"Stage_Column_Sign_{'R' if side > 0 else 'L'}", (cx - 0.166, 2.852), 0.00104, lambda _x: col_y, 0.016,
                     {"gold": mats["sign_grey"], "red": mats["sign_grey"], "line": mats["sign_grey_line"]}, FONT_SANS)
    bmesh.ops.recalc_face_normals(bm_b, faces=bm_b.faces)
    uv_b = bm_b.loops.layers.uv.new("UVMap")
    for f in bm_b.faces:
        for lp in f.loops:
            lp[uv_b].uv = ((lp.vert.co.x + lp.vert.co.y) * 0.5, lp.vert.co.z / h_stage)
    bmesh_b = bpy.data.meshes.new("Stage_G20_Column")
    bm_b.to_mesh(bmesh_b)
    bm_b.free()
    for _m in (mats["base_oak"], mats["ivory_wall"], mats["column_mat"], mats["sign_grey"]):
        bmesh_b.materials.append(_m)
    _link(bpy.data.objects.new("Stage_G20_Column", bmesh_b), col)

    # The same grey sign on the plain wall behind the south-east seats
    add_g20_sign(col, "Stage_Column_Sign_South", (4.10, 1.22), 0.00104, lambda _x: -11.374, 0.016,
                 {"gold": mats["sign_grey"], "red": mats["sign_grey"], "line": mats["sign_grey_line"]}, FONT_SANS, facing=1.0)

    # 6. Warm Medium-Grey Deeply Pleated Ballroom Curtains behind the flags (clear vertical light-and-shadow pleats.)
    def add_pleated_curtain(name: str, x0: float, x1: float, y_base: float) -> None:
        bm_c = bmesh.new()
        uv_c = bm_c.loops.layers.uv.new("UVMap")
        run = x1 - x0
        n_x = int(run / 0.018)
        n_z = 3
        grid = []
        for iz in range(n_z + 1):
            v = iz / n_z
            z = v * 5.05
            row = []
            for ix in range(n_x + 1):
                t = ix / n_x
                x = x0 + t * run
                # Soft pleats 16 cm apart, never quite even, a little deeper toward the floor
                pleat = x / 0.16 + (1.6 * math.sin(x * 2.3) + 1.1 * math.sin(x * 5.1 + 0.25 * z)) / TAU
                s1 = math.sin(pleat * TAU)
                y = y_base + (0.040 + 0.010 * math.sin(x * 3.7)) * (1.12 - 0.12 * v) * s1 + 0.02 * math.sin(x * 1.3)
                row.append((bm_c.verts.new((x, y, z)), pleat, z / 0.64))
            grid.append(row)
        for iz in range(n_z):
            for ix in range(n_x):
                v00, u00, w00 = grid[iz][ix]
                v10, u10, w10 = grid[iz][ix + 1]
                v11, u11, w11 = grid[iz + 1][ix + 1]
                v01, u01, w01 = grid[iz + 1][ix]
                f = bm_c.faces.new((v00, v10, v11, v01))
                f.material_index = 0
                f.smooth = True
                for loop, uv in zip(f.loops, [(u00, w00), (u10, w10), (u11, w11), (u01, w01)]):
                    loop[uv_c].uv = uv
        mesh_c = bpy.data.meshes.new(name)
        bm_c.to_mesh(mesh_c)
        bm_c.free()
        mesh_c.materials.append(mats["curtain_taupe"])
        _link(bpy.data.objects.new(name, mesh_c), col)

    add_pleated_curtain("Curtain_Right_Bay", 3.72, 17.8, 9.35)
    add_pleated_curtain("Curtain_Left_Bay", -17.8, -7.22, 9.35)

    # 7. 23 Organic Gravity-Draped National Flags with deep natural cloth creases on gold-tipped brass poles.
    def add_draped_flag(name: str, x: float, y: float, code: str) -> None:
        bm_f = bmesh.new()
        uv_f = bm_f.loops.layers.uv.new("UVMap")
        pole_h = 2.80
        _lathe_bm(bm_f, [
            (0.16, 0.0), (0.15, 0.045), (0.10, 0.09), (0.020, 0.13),
            (0.014, pole_h), (0.019, pole_h + 0.03), (0.010, pole_h + 0.07),
            (0.021, pole_h + 0.13), (0.011, pole_h + 0.21), (0.002, pole_h + 0.30),
        ], sides=12, mat_idx=0, cap_bottom=True, cap_top=True)

        # The cloth hangs from its upper hoist corner and wraps the pole as a cone. a is the angle between the fly
        # (0) and the hoist (90 degrees), r the distance from that corner, 32 degrees faces the room
        nx, nz = 52, 22
        hoist, fly = FLAG_HOIST, FLAG_FLY
        grid = []
        for iz in range(nz + 1):
            row = []
            for ix in range(nx + 1):
                a = math.radians(90.0 * ix / nx)
                r = iz / nz * min(fly / max(math.cos(a), 1e-6), hoist / max(math.sin(a), 1e-6))
                turn = (math.radians(32.0) - a) * 6.3
                wide = 0.030 + 0.195 * math.tanh(1.02 * r)
                wide *= 1.0 - 0.35 * max(0.0, abs(turn) - math.pi) / math.pi
                crease = float(_flag_crease(a, r, FLAG_PHASE[code]))
                fx = wide * math.sin(turn) * (1.0 - 0.14 * crease)
                fy = -(0.62 * wide * math.cos(turn)) * (1.0 - 0.62 * crease)
                row.append((bm_f.verts.new((fx, fy, pole_h - 0.01 - 0.985 * r)), r * math.cos(a) / fly, 1.0 - r * math.sin(a) / hoist))
            grid.append(row)
        for iz in range(nz):
            for ix in range(nx):
                ring = [grid[iz][ix], grid[iz][ix + 1], grid[iz + 1][ix + 1], grid[iz + 1][ix]]
                f = bm_f.faces.new([q[0] for q in ring])
                f.material_index = 1
                f.smooth = True
                for loop, q in zip(f.loops, ring):
                    loop[uv_f].uv = (q[1], q[2])

        fmesh = bpy.data.meshes.new(name)
        bm_f.to_mesh(fmesh)
        bm_f.free()
        fmesh.materials.append(mats["brass_pole"])
        fmesh.materials.append(mats.get(f"flag_{code}", mats["curtain_taupe"]))
        obj = bpy.data.objects.new(name, fmesh)
        obj.location = (x, y, 0.0)
        _link(obj, col)

    for i, code in enumerate(RIGHT_FLAG_CODES):
        add_draped_flag(f"Flag_Right_{i}_{code}", 4.07 + i * FLAG_STEP, 8.78 - i * 0.02, code)
    for i, code in enumerate(LEFT_FLAG_CODES):
        add_draped_flag(f"Flag_Left_{i}_{code}", -7.57 - i * FLAG_STEP, 8.78 - i * 0.02, code)
