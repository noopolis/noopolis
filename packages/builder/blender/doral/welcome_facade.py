"""Welcome facade for Doral."""
from __future__ import annotations
import bmesh
import bpy
import math
import os
from build_family_terrace import _build_curved_wrought_rail, _import_glb_into
from classical_parts import (
    _box_bm, _lathe_bm, _link, add_balustrade_run,
    create_baluster_mesh, create_corinthian_column_mesh, create_parapet_statue_mesh,
)
from mathutils import Matrix, Vector
from welcome_fittings import PARTS_ROOT, _add_ceiling_fan, _add_double_door_bay
from welcome_garden_geometry import _build_welcome_garden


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

    _build_welcome_garden(col, mats)
