"""Exterior shell: Buegelbauten exoskeleton office bridges, transparent cable-stayed portals, lattice canopies and tower."""
import math
import bpy
from mathutils import Vector
from hbf_upper import MeshBucket, to_blender

NS_LEN = 160.0
NS_HALF_W = 20.0
NS_EAVE_Z = 21.0
NS_CROWN_Z = 27.6
CANOPY_OUT = 15.5

BUEGEL_OFFSET = 29.5
BUEGEL_THICK = 19.0
BUEGEL_SPAN = 176.0
BUEGEL_LEG = 48.0
BUEGEL_BRIDGE_Z = 28.0
HBF_TOP_Z = 46.0


def _ns_vault_pt(t: float, q: float, z_off: float = 0.0) -> Vector:
    s = q * NS_HALF_W
    z = NS_EAVE_Z + (NS_CROWN_Z - NS_EAVE_Z) * math.sqrt(max(0.0, 1.0 - q * q)) + z_off
    return to_blender(s, t, z)


def _build_ns_vault_and_portals(b: MeshBucket, phone: bool) -> None:
    t_from, t_to = -NS_LEN * 0.5 - CANOPY_OUT, NS_LEN * 0.5 + CANOPY_OUT
    rib_n = 14 if phone else 28
    steps = 14 if phone else 26

    for k in range(rib_n + 1):
        t = t_from + (t_to - t_from) * k / rib_n
        is_primary = (k % 2 == 0)
        r = 0.17 if is_primary else 0.055
        mat = "steel_structural" if is_primary else "steel_dark"
        for i in range(steps):
            q0, q1 = -1.0 + 2.0 * i / steps, -1.0 + 2.0 * (i + 1) / steps
            b.tube(mat, _ns_vault_pt(t, q0, 0.08), _ns_vault_pt(t, q1, 0.08), r, 5)
            if is_primary and not phone and i % 2 == 0:
                d0, d1 = 1.05 * (1.0 - q0 * q0), 1.05 * (1.0 - q1 * q1)
                b.tube("steel_dark", _ns_vault_pt(t, q0, -d0), _ns_vault_pt(t, q1, -d1), 0.04, 4)

    p_count = 10 if phone else 20
    for i in range(p_count + 1):
        q = -1.0 + 2.0 * i / p_count
        is_eave = abs(q) > 0.97
        r = 0.24 if is_eave else 0.052
        b.tube("steel_structural" if is_eave else "steel_dark", _ns_vault_pt(t_from, q, 0.0), _ns_vault_pt(t_to, q, 0.0), r, 5 if is_eave else 4)

    g_steps = 10 if phone else 20
    for i in range(g_steps):
        q0, q1 = -1.0 + 2.0 * i / g_steps, -1.0 + 2.0 * (i + 1) / g_steps
        b.quad("glass_vault", [_ns_vault_pt(t_from, q0, 0.14), _ns_vault_pt(t_to, q0, 0.14),
                               _ns_vault_pt(t_to, q1, 0.14), _ns_vault_pt(t_from, q1, 0.14)])

    # Dark-teal sky-mirroring cable-stayed spider-glazed portals at Washingtonplatz (+80 m) & Europaplatz (-80 m)
    for end_sgn in (-1.0, 1.0):
        t_wall = end_sgn * (NS_LEN * 0.5)
        b.quad("glass_portal", [
            to_blender(-NS_HALF_W, t_wall, 3.0), to_blender(NS_HALF_W, t_wall, 3.0),
            to_blender(NS_HALF_W, t_wall, NS_EAVE_Z), to_blender(-NS_HALF_W, t_wall, NS_EAVE_Z),
        ])
        for s_cab in range(-18, 19, 2 if not phone else 6):
            b.tube("steel_dark", to_blender(float(s_cab), t_wall, 3.0), to_blender(float(s_cab), t_wall, NS_EAVE_Z), 0.035, 4)
        for z_tr in (3.0, 5.2, 7.4, 9.6, 11.8, 14.0, 16.2, 18.4, NS_EAVE_Z):
            b.tube("steel_dark", to_blender(-NS_HALF_W, t_wall, z_tr), to_blender(NS_HALF_W, t_wall, z_tr), 0.052, 4)
        b.box("steel_dark", to_blender(0.0, t_wall, 3.08), (NS_HALF_W * 2.0, 0.42, 0.28))
        for s_door in (-12.5, -7.5, -2.5, 2.5, 7.5, 12.5):
            b.cylinder("glass_portal", to_blender(s_door, t_wall, 1.5), 1.30, 1.30, 2.86, 12)
            b.cylinder("steel_dark", to_blender(s_door, t_wall, 2.94), 1.38, 1.38, 0.16, 12)
            for ang in (0.0, 1.57, 3.14, 4.71):
                b.tube("steel_dark", to_blender(s_door + 1.31 * math.cos(ang), t_wall + 1.31 * math.sin(ang), 0.05),
                       to_blender(s_door + 1.31 * math.cos(ang), t_wall + 1.31 * math.sin(ang), 2.94), 0.032, 4)

        # Portal glass clock mounted centered below the 3D white letters + freestanding plaza clock
        cy_wall = t_wall + end_sgn * 0.48
        b.box("steel_dark", to_blender(0.0, cy_wall, 5.45), (1.36, 0.26, 1.36), bevel=0.08)
        for sgn in (-1.0, 1.0):
            cy, r = cy_wall + sgn * 0.14, 0.62
            cq = ([to_blender(-r, cy, 5.45 - r), to_blender(r, cy, 5.45 - r),
                   to_blender(r, cy, 5.45 + r), to_blender(-r, cy, 5.45 + r)] if sgn > 0 else
                  [to_blender(r, cy, 5.45 - r), to_blender(-r, cy, 5.45 - r),
                   to_blender(-r, cy, 5.45 + r), to_blender(r, cy, 5.45 + r)])
            b.quad("clock_face", cq, (0.0, 0.0, 1.0, 1.0))

        # Freestanding round white station clock on dark steel post in front of each entrance
        t_clk = t_wall + end_sgn * 9.5
        b.cylinder("steel_dark", to_blender(0.0, t_clk, 2.1), 0.09, 0.09, 4.2, 10)
        b.box("steel_dark", to_blender(0.0, t_clk, 4.65), (1.12, 0.24, 1.12), bevel=0.06)
        for sgn in (-1.0, 1.0):
            cy, r = t_clk + sgn * 0.13, 0.52
            cq = ([to_blender(-r, cy, 4.65 - r), to_blender(r, cy, 4.65 - r),
                   to_blender(r, cy, 4.65 + r), to_blender(-r, cy, 4.65 + r)] if sgn > 0 else
                  [to_blender(r, cy, 4.65 - r), to_blender(-r, cy, 4.65 - r),
                   to_blender(-r, cy, 4.65 + r), to_blender(r, cy, 4.65 + r)])
            b.quad("clock_face", cq, (0.0, 0.0, 1.0, 1.0))

        # Pale Berlin granite plaza apron + dark granite seating blocks + stainless bollards + Berlin taxis at South drop-off!
        t_plaza = end_sgn * (NS_LEN * 0.5 + CANOPY_OUT + 12.0)
        b.box("plaza_granite", to_blender(0.0, t_plaza, 0.06), (NS_HALF_W * 2.8, 36.0, 0.12))
        for bs in (-16.0, -7.0, 7.0, 16.0):
            b.box("granite_dark", to_blender(bs, t_wall + end_sgn * 13.5, 0.32), (3.8, 0.9, 0.52), bevel=0.03)
        if end_sgn > 0 and not phone:
            # Iconic ivory Berlin taxis & dark sedans queued in front of Washingtonplatz entrance (matches outside-02!)
            for tx_s, tx_t, yaw_c, is_taxi in [
                (-11.0, 99.5, 0.08, True), (-4.2, 98.8, -0.04, True),
                (5.2, 100.2, 0.12, False), (13.4, 99.0, -0.06, True),
            ]:
                body_m = "taxi_ivory" if is_taxi else "car_dark"
                b.box(body_m, to_blender(tx_s, tx_t, 0.68), (4.45, 1.82, 0.78), yaw=yaw_c, bevel=0.08)
                b.box(body_m, to_blender(tx_s - 0.15, tx_t, 1.24), (2.35, 1.56, 0.54), yaw=yaw_c, bevel=0.08)
                b.box("rubber_black", to_blender(tx_s - 0.15, tx_t, 1.22), (2.40, 1.59, 0.36), yaw=yaw_c)
                if is_taxi:
                    b.box("taxi_sign", to_blender(tx_s - 0.15, tx_t, 1.58), (0.52, 0.18, 0.16), yaw=yaw_c, bevel=0.02)
                for wx in (-1.35, 1.35):
                    for wy in (-0.84, 0.84):
                        b.cylinder("rubber_black", to_blender(tx_s + wx, tx_t + wy, 0.34), 0.34, 0.34, 0.24, 10)
        if not phone:
            for bx in range(-18, 19, 4):
                b.cylinder("stainless", to_blender(float(bx), t_wall + end_sgn * 6.5, 0.45), 0.06, 0.06, 0.90, 8)


def _build_buegelbauten_and_tower(b: MeshBucket, phone: bool) -> None:
    leg_half_t = BUEGEL_SPAN * 0.5
    leg_c_t = leg_half_t - BUEGEL_LEG * 0.5
    bridge_span = BUEGEL_SPAN - BUEGEL_LEG * 2.0
    bridge_h = HBF_TOP_Z - BUEGEL_BRIDGE_Z

    for side in (-1.0, 1.0):
        u = side * BUEGEL_OFFSET
        for end in (-1.0, 1.0):
            vt = end * leg_c_t
            b.box("glass_curtain", to_blender(u, vt, HBF_TOP_Z * 0.5), (BUEGEL_THICK - 0.8, BUEGEL_LEG - 0.8, HBF_TOP_Z))
            # Interior architectural floor slabs + subtle warm office ceiling light strips visible behind clear green glass
            for zf in (6.5, 13.0, 19.5, 28.0, 34.0, 40.0):
                b.box("concrete_smooth", to_blender(u, vt, zf), (BUEGEL_THICK - 1.1, BUEGEL_LEG - 1.1, 0.45))
                if not phone and int(zf) % 2 == 0:
                    b.box("warm_shelf", to_blender(u, vt, zf - 0.55), (BUEGEL_THICK - 2.4, BUEGEL_LEG - 2.4, 0.14))
        b.box("glass_curtain", to_blender(u, 0.0, BUEGEL_BRIDGE_Z + bridge_h * 0.5), (BUEGEL_THICK - 0.8, bridge_span + 1.2, bridge_h))
        b.box("steel_dark", to_blender(u, 0.0, BUEGEL_BRIDGE_Z + 0.3), (BUEGEL_THICK + 0.3, bridge_span, 0.6))

        for zf in (6.5, 13.0, 19.5, 28.0, 34.0, 40.0, 45.7):
            if zf < 27.5:
                for end in (-1.0, 1.0):
                    b.box("steel_structural", to_blender(u, end * leg_c_t, zf), (BUEGEL_THICK + 0.65, BUEGEL_LEG + 0.65, 0.62), bevel=0.04)
            else:
                b.box("steel_structural", to_blender(u, 0.0, zf), (BUEGEL_THICK + 0.72, BUEGEL_SPAN + 0.72, 0.68), bevel=0.04)
        if not phone:
            for zf in (3.25, 9.75, 16.25, 22.75, 31.0, 37.0, 42.8):
                if zf < 27.5:
                    for end in (-1.0, 1.0):
                        b.box("steel_dark", to_blender(u, end * leg_c_t, zf), (BUEGEL_THICK - 0.45, BUEGEL_LEG - 0.45, 0.13))
                else:
                    b.box("steel_dark", to_blender(u, 0.0, zf), (BUEGEL_THICK - 0.45, BUEGEL_SPAN - 0.45, 0.13))

        col_count = 12 if phone else 18
        for i in range(col_count + 1):
            t_col = -leg_half_t + BUEGEL_SPAN * i / col_count
            z_start = BUEGEL_BRIDGE_Z if abs(t_col) < leg_half_t - BUEGEL_LEG - 0.5 else 0.0
            h_col = HBF_TOP_Z - z_start
            for f_side in (-1.0, 1.0):
                b.box("steel_structural", to_blender(u + f_side * (BUEGEL_THICK * 0.5 + 0.25), t_col, z_start + h_col * 0.5),
                      (0.56, 0.56, h_col), bevel=0.03)

        for end in (-1.0, 1.0):
            et = end * (leg_half_t + 0.22)
            for ds in (-BUEGEL_THICK * 0.5, -BUEGEL_THICK * 0.17, BUEGEL_THICK * 0.17, BUEGEL_THICK * 0.5):
                b.box("steel_structural", to_blender(u + ds, et, HBF_TOP_Z * 0.5), (0.52, 0.52, HBF_TOP_Z), bevel=0.03)
            if not phone:
                for ds in (-BUEGEL_THICK * 0.335, 0.0, BUEGEL_THICK * 0.335):
                    b.box("steel_dark", to_blender(u + ds, end * (leg_half_t - 0.32), HBF_TOP_Z * 0.5), (0.13, 0.13, HBF_TOP_Z))

        step = bridge_span / 4.0
        for i in range(4):
            t0, t1 = -bridge_span * 0.5 + i * step, -bridge_span * 0.5 + (i + 1) * step
            tm = 0.5 * (t0 + t1)
            for f_side in (-1.0, 1.0):
                fu = u + f_side * (BUEGEL_THICK * 0.5 + 0.32)
                b.tube("steel_structural", to_blender(fu, t0, BUEGEL_BRIDGE_Z + 0.6), to_blender(fu, tm, HBF_TOP_Z - 0.8), 0.34, 6)
                b.tube("steel_structural", to_blender(fu, tm, HBF_TOP_Z - 0.8), to_blender(fu, t1, BUEGEL_BRIDGE_Z + 0.6), 0.34, 6)

    # 46 m slender ribbed station tower on SW Washingtonplatz corner (cool silver aluminum, prominently visible left in View 3!)
    tu = -BUEGEL_OFFSET - BUEGEL_THICK * 0.5 - 3.2
    tv = BUEGEL_SPAN * 0.5 + 1.5
    b.box("aluminum_fascia", to_blender(tu, tv, HBF_TOP_Z * 0.5), (7.6, 8.2, HBF_TOP_Z + 1.5), bevel=0.08)
    for zh in range(4, 47, 4 if not phone else 8):
        b.box("steel_structural", to_blender(tu, tv, float(zh)), (7.9, 8.5, 0.18))
    b.box("steel_structural", to_blender(tu, tv, 46.6), (8.1, 8.6, 0.48), bevel=0.04)


def _build_3d_portal_letters(col: bpy.types.Collection, mats: dict[str, bpy.types.Material], phone: bool) -> list[bpy.types.Object]:
    """Real 3D white extruded 'Berlin Hauptbahnhof' letters standing 0.55 m IN FRONT OF the glass portal (visible both outside & mirrored inside!)."""
    font_candidates = [
        "/System/Library/Fonts/Supplemental/DIN Alternate Bold.ttf",
        "/System/Library/Fonts/Helvetica.ttc",
    ]
    font_data = None
    for fp in font_candidates:
        try:
            font_data = bpy.data.fonts.load(fp, check_existing=True)
            break
        except Exception:
            continue

    created: list[bpy.types.Object] = []
    for end_sgn, tag in ((1.0, "South"), (-1.0, "North")):
        curve = bpy.data.curves.new(f"PortalText_{tag}", type="FONT")
        curve.body = "Berlin  Hauptbahnhof"
        curve.size = 2.75
        curve.space_character = 1.05
        curve.align_x = "CENTER"
        curve.align_y = "CENTER"
        curve.extrude = 0.30
        curve.bevel_depth = 0.025 if not phone else 0.0
        curve.resolution_u = 3 if phone else 6
        if font_data is not None:
            curve.font = font_data
        obj = bpy.data.objects.new(f"Exterior_portal_letters_{tag}", curve)
        col.objects.link(obj)
        t_pos = end_sgn * (NS_LEN * 0.5 + 0.56)
        obj.location = to_blender(0.0, t_pos, 9.2)
        # Rotate upright: South portal faces -Y in Blender (rot_x=+90 deg); North faces +Y (rot_x=+90, rot_z=180)
        obj.rotation_euler = (math.pi * 0.5, 0.0, 0.0 if end_sgn > 0 else math.pi)
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.convert(target="MESH")
        obj = bpy.context.view_layer.objects.active
        obj.data.materials.clear()
        obj.data.materials.append(mats["portal_letters"])
        created.append(obj)
    return created


def build_exterior(col: bpy.types.Collection, mats: dict[str, bpy.types.Material], phone: bool = False) -> list[bpy.types.Object]:
    b = MeshBucket(col, mats)
    _build_ns_vault_and_portals(b, phone)
    _build_buegelbauten_and_tower(b, phone)
    objs = b.finalize("Exterior", uv_tile_m=2.4)
    objs.extend(_build_3d_portal_letters(col, mats, phone))
    return objs
