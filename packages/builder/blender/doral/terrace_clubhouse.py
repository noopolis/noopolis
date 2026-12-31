"""Terrace clubhouse for Doral."""
from __future__ import annotations
import bmesh
import bpy
import math
from classical_parts import (
    TAU, _box_bm, _lathe_bm, _link,
    add_balustrade_run, create_baluster_mesh, create_corinthian_column_mesh, create_parapet_statue_mesh,
)
from mathutils import Matrix, Vector
from terrace_fittings import G20_40_FLAGS, RCX, RCY, R_BAL, R_DRUM, Z_BAL2, Z_ENTAB, Z_ROT, Z_TOP, _add_wind_flag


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
