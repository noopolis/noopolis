"""Exterior shell: Buegelbauten exoskeleton office bridges, transparent cable-stayed portals, lattice canopies and tower."""
import math
import os
import bpy
from mathutils import Euler, Vector
from hbf_mesh import PORTAL_SLOPE, portal_t
from hbf_portal import HALL_MID, LEGS, build_north_front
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
    n = max(0.0, min(1.0, 0.5 - t / 72.0))  # The north half stands on its own, narrower column rows
    s = HALL_MID * n + q * (NS_HALF_W - 0.75 * n)
    eave = NS_EAVE_Z + 0.9 * n
    z = eave + (NS_CROWN_Z - eave) * math.sqrt(max(0.0, 1.0 - q * q)) + z_off
    return to_blender(s, t, z)


def _north_end(q: float) -> float:
    return portal_t(-1.0, HALL_MID + q * (NS_HALF_W - 0.75))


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
            if t < max(_north_end(q0), _north_end(q1)):
                continue
            b.tube(mat, _ns_vault_pt(t, q0, 0.08), _ns_vault_pt(t, q1, 0.08), r, 5)
            if is_primary and not phone and i % 2 == 0:
                d0, d1 = 1.05 * (1.0 - q0 * q0), 1.05 * (1.0 - q1 * q1)
                b.tube("steel_dark", _ns_vault_pt(t, q0, -d0), _ns_vault_pt(t, q1, -d1), 0.04, 4)

    p_count = 10 if phone else 20
    for i in range(p_count + 1):
        q = -1.0 + 2.0 * i / p_count
        is_eave = abs(q) > 0.97
        r = 0.24 if is_eave else 0.052
        for t0, t1 in ((_north_end(q), -36.0), (-36.0, 36.0), (36.0, t_to)):
            b.tube("steel_structural" if is_eave else "steel_dark", _ns_vault_pt(t0, q, 0.0), _ns_vault_pt(t1, q, 0.0), r, 5 if is_eave else 4)

    g_steps = 10 if phone else 20
    for i in range(g_steps):
        q0, q1 = -1.0 + 2.0 * i / g_steps, -1.0 + 2.0 * (i + 1) / g_steps
        for a0, a1, t1 in ((_north_end(q0), _north_end(q1), -36.0), (-36.0, -36.0, 36.0), (36.0, 36.0, t_to)):
            b.quad("glass_vault", [_ns_vault_pt(a0, q0, 0.14), _ns_vault_pt(t1, q0, 0.14), _ns_vault_pt(t1, q1, 0.14), _ns_vault_pt(a1, q1, 0.14)])

    build_north_front(b, phone, _ns_vault_pt)

    # Teal sky-mirroring cable-stayed portal at Washingtonplatz (+80 m):
    # Separate outward FrontSide mirror glass + inward FrontSide clear cyan glass.
    for end_sgn in (1.0,):
        t_wall = end_sgn * (NS_LEN * 0.5)
        t_out = t_wall + end_sgn * 0.04
        t_in = t_wall - end_sgn * 0.04
        q_out = ([to_blender(-NS_HALF_W, t_out, 3.0), to_blender(NS_HALF_W, t_out, 3.0),
                  to_blender(NS_HALF_W, t_out, NS_EAVE_Z), to_blender(-NS_HALF_W, t_out, NS_EAVE_Z)] if end_sgn > 0 else
                 [to_blender(NS_HALF_W, t_out, 3.0), to_blender(-NS_HALF_W, t_out, 3.0),
                  to_blender(-NS_HALF_W, t_out, NS_EAVE_Z), to_blender(NS_HALF_W, t_out, NS_EAVE_Z)])
        q_in = list(reversed(q_out))
        for idx_q in range(4):
            q_in[idx_q] = Vector((q_in[idx_q].x, -t_in, q_in[idx_q].z))
        b.quad("glass_portal", q_out)
        b.quad("glass_portal_in", q_in)
        for s_cab in range(-18, 19, 2 if not phone else 6):
            b.tube("steel_dark", to_blender(float(s_cab), t_wall, 3.0), to_blender(float(s_cab), t_wall, NS_EAVE_Z), 0.035, 4)
        for z_tr in (3.0, 5.2, 7.4, 9.6, 11.8, 14.0, 16.2, 18.4, NS_EAVE_Z):
            b.tube("steel_dark", to_blender(-NS_HALF_W, t_wall, z_tr), to_blender(NS_HALF_W, t_wall, z_tr), 0.052, 4)
        b.box("steel_dark", to_blender(0.0, t_wall, 3.08), (NS_HALF_W * 2.0, 0.42, 0.28))

        # Open walk-through glass vestibule portals (side curved glass leaves only; clear walk-through center!)
        for s_door in (-12.5, -7.5, -2.5, 2.5, 7.5, 12.5):
            b.cylinder("steel_dark", to_blender(s_door, t_wall, 2.94), 1.38, 1.38, 0.16, 12)
            for arc_start in (-0.52, math.pi - 0.52):
                for seg_i in range(4):
                    a0 = arc_start + 1.04 * seg_i / 4.0
                    a1 = arc_start + 1.04 * (seg_i + 1) / 4.0
                    r = 1.28
                    p0 = to_blender(s_door + r * math.cos(a0), t_wall + r * math.sin(a0), 0.28)
                    p1 = to_blender(s_door + r * math.cos(a1), t_wall + r * math.sin(a1), 0.28)
                    b.quad("glass_clear", [p0, p1, p1 + Vector((0, 0, 2.62)), p0 + Vector((0, 0, 2.62))])
            for ang in (-0.52, 0.52, math.pi - 0.52, math.pi + 0.52):
                b.tube("steel_dark", to_blender(s_door + 1.30 * math.cos(ang), t_wall + 1.30 * math.sin(ang), 0.28),
                       to_blender(s_door + 1.30 * math.cos(ang), t_wall + 1.30 * math.sin(ang), 2.94), 0.032, 4)

        # Steel post for freestanding live plaza clock (live analog clock faces mount in Three.js!)
        t_clk = t_wall + end_sgn * 9.5
        b.cylinder("steel_dark", to_blender(0.0, t_clk, 2.1), 0.09, 0.09, 4.2, 10)

        # Seamless flush Berlin granite plaza apron meeting interior EG concourse (z=0.28) with zero step or gap!
        t_inner = end_sgn * (NS_LEN * 0.5 - 0.8)
        t_flat_end = end_sgn * (NS_LEN * 0.5 + CANOPY_OUT + 18.0)
        t_ramp_end = end_sgn * (NS_LEN * 0.5 + CANOPY_OUT + 28.0)
        pw = NS_HALF_W * 1.4
        ta, tb = (t_inner, t_flat_end) if end_sgn > 0 else (t_flat_end, t_inner)
        b.quad("plaza_granite", [to_blender(-pw, tb, 0.28), to_blender(pw, tb, 0.28),
                                 to_blender(pw, ta, 0.28), to_blender(-pw, ta, 0.28)])
        ra, rb = (t_flat_end, t_ramp_end) if end_sgn > 0 else (t_ramp_end, t_flat_end)
        za, zb = (0.28, 0.04) if end_sgn > 0 else (0.04, 0.28)
        b.quad("plaza_granite", [to_blender(-pw, rb, zb), to_blender(pw, rb, zb),
                                 to_blender(pw, ra, za), to_blender(-pw, ra, za)])
        for bs in (-16.0, -7.0, 7.0, 16.0):
            b.box("granite_dark", to_blender(bs, t_wall + end_sgn * 13.5, 0.54), (3.8, 0.9, 0.52), bevel=0.03)
        if not phone:
            for bx in range(-18, 19, 4):
                b.cylinder("stainless", to_blender(float(bx), t_wall + end_sgn * 6.5, 0.72), 0.06, 0.06, 0.90, 8)


def _build_buegelbauten_and_tower(b: MeshBucket, phone: bool) -> None:
    leg_half_t = BUEGEL_SPAN * 0.5
    leg_c_t = leg_half_t - BUEGEL_LEG * 0.5
    bridge_h = HBF_TOP_Z - BUEGEL_BRIDGE_Z

    for side in (-1.0, 1.0):
        u = side * BUEGEL_OFFSET
        # The upper storeys bridge from the mapped north leg to the south leg
        b0, b1 = LEGS[side]["south"], leg_half_t - BUEGEL_LEG
        bridge_span, bridge_t, upper_t, upper_l = b1 - b0, 0.5 * (b0 + b1), 0.5 * (b0 + leg_half_t), leg_half_t - b0
        for end in (1.0,):
            vt = end * leg_c_t
            b.box("glass_curtain", to_blender(u, vt, HBF_TOP_Z * 0.5), (BUEGEL_THICK - 0.8, BUEGEL_LEG - 0.8, HBF_TOP_Z))
            # Interior architectural floor slabs + subtle warm office ceiling light strips visible behind clear green glass
            for zf in (6.5, 13.0, 19.5, 28.0, 34.0, 40.0):
                b.box("concrete_smooth", to_blender(u, vt, zf), (BUEGEL_THICK - 1.1, BUEGEL_LEG - 1.1, 0.45))
                if not phone and int(zf) % 2 == 0:
                    b.box("warm_shelf", to_blender(u, vt, zf - 0.55), (BUEGEL_THICK - 2.4, BUEGEL_LEG - 2.4, 0.14))
        b.box("glass_curtain", to_blender(u, bridge_t, BUEGEL_BRIDGE_Z + bridge_h * 0.5), (BUEGEL_THICK - 0.8, bridge_span + 1.2, bridge_h))
        b.box("steel_dark", to_blender(u, bridge_t, BUEGEL_BRIDGE_Z + 0.3), (BUEGEL_THICK + 0.3, bridge_span, 0.6))

        for zf in (6.5, 13.0, 19.5, 28.0, 34.0, 40.0, 45.7):
            if zf < 27.5:
                for end in (1.0,):
                    b.box("steel_structural", to_blender(u, end * leg_c_t, zf), (BUEGEL_THICK + 0.65, BUEGEL_LEG + 0.65, 0.62), bevel=0.04)
            else:
                b.box("steel_structural", to_blender(u, upper_t, zf), (BUEGEL_THICK + 0.72, upper_l + 0.72, 0.68), bevel=0.04)
        if not phone:
            for zf in (3.25, 9.75, 16.25, 22.75, 31.0, 37.0, 42.8):
                if zf < 27.5:
                    for end in (1.0,):
                        b.box("steel_dark", to_blender(u, end * leg_c_t, zf), (BUEGEL_THICK - 0.45, BUEGEL_LEG - 0.45, 0.13))
                else:
                    b.box("steel_dark", to_blender(u, upper_t, zf), (BUEGEL_THICK - 0.45, upper_l - 0.45, 0.13))

        col_count = 12 if phone else 18
        for i in range(col_count + 1):
            t_col = -leg_half_t + BUEGEL_SPAN * i / col_count
            if t_col < b0:
                continue
            z_start = BUEGEL_BRIDGE_Z if abs(t_col) < leg_half_t - BUEGEL_LEG - 0.5 else 0.0
            h_col = HBF_TOP_Z - z_start
            for f_side in (-1.0, 1.0):
                b.box("steel_structural", to_blender(u + f_side * (BUEGEL_THICK * 0.5 + 0.25), t_col, z_start + h_col * 0.5),
                      (0.56, 0.56, h_col), bevel=0.03)

        for end in (1.0,):
            et = end * (leg_half_t + 0.22)
            for ds in (-BUEGEL_THICK * 0.5, -BUEGEL_THICK * 0.17, BUEGEL_THICK * 0.17, BUEGEL_THICK * 0.5):
                b.box("steel_structural", to_blender(u + ds, et, HBF_TOP_Z * 0.5), (0.52, 0.52, HBF_TOP_Z), bevel=0.03)
            if not phone:
                for ds in (-BUEGEL_THICK * 0.335, 0.0, BUEGEL_THICK * 0.335):
                    b.box("steel_dark", to_blender(u + ds, end * (leg_half_t - 0.32), HBF_TOP_Z * 0.5), (0.13, 0.13, HBF_TOP_Z))

        step = bridge_span / 4.0
        for i in range(4):
            t0, t1 = b0 + i * step, b0 + (i + 1) * step
            tm = 0.5 * (t0 + t1)
            for f_side in (-1.0, 1.0):
                fu = u + f_side * (BUEGEL_THICK * 0.5 + 0.32)
                b.tube("steel_structural", to_blender(fu, t0, BUEGEL_BRIDGE_Z + 0.6), to_blender(fu, tm, HBF_TOP_Z - 0.8), 0.34, 6)
                b.tube("steel_structural", to_blender(fu, tm, HBF_TOP_Z - 0.8), to_blender(fu, t1, BUEGEL_BRIDGE_Z + 0.6), 0.34, 6)

    # 46 m slender ribbed station tower on SW Washingtonplatz corner
    tu = -BUEGEL_OFFSET - BUEGEL_THICK * 0.5 - 3.2
    tv = BUEGEL_SPAN * 0.5 + 1.5
    b.box("aluminum_fascia", to_blender(tu, tv, HBF_TOP_Z * 0.5), (7.6, 8.2, HBF_TOP_Z + 1.5), bevel=0.08)
    for zh in range(4, 47, 4 if not phone else 8):
        b.box("steel_structural", to_blender(tu, tv, float(zh)), (7.9, 8.5, 0.18))
    b.box("steel_structural", to_blender(tu, tv, 46.6), (8.1, 8.6, 0.48), bevel=0.04)


def _build_3d_portal_letters(col: bpy.types.Collection, mats: dict[str, bpy.types.Material], phone: bool) -> list[bpy.types.Object]:
    """Single-layer white 'Berlin Hauptbahnhof' portal lettering (outward FrontSide copy + dark mirrored inward copy)."""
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
        for inner in (False, True):
            curve = bpy.data.curves.new(f"PortalText_{tag}_{'In' if inner else 'Out'}", type="FONT")
            curve.body = "Berlin  Hauptbahnhof"
            curve.size = 2.15
            curve.space_character = 1.02
            curve.align_x = "CENTER"
            curve.align_y = "CENTER"
            curve.extrude = 0.0
            curve.bevel_depth = 0.0
            curve.resolution_u = 3 if phone else 5
            if font_data is not None:
                curve.font = font_data
            obj = bpy.data.objects.new(f"Exterior_portal_letters_{'in_' if inner else ''}{tag}", curve)
            col.objects.link(obj)
            # Crisp white letters slightly left of center on the South glass portal
            s_pos = -2.4 if end_sgn > 0 else 2.4
            t_pos = end_sgn * (NS_LEN * 0.5 + (0.18 if inner else 0.44))
            obj.location = to_blender(s_pos, t_pos, 9.8)
            lean = 0.0
            if end_sgn < 0:  # On the skewed north glass, as wide as the real lettering
                obj.location = to_blender(1.1, portal_t(-1.0, 1.1) - (0.18 if inner else 0.44), 8.42)
                lean = -math.atan(PORTAL_SLOPE)
                bpy.context.view_layer.update()
                curve.size *= 14.1 / obj.dimensions.x
            # Outward copy faces South (-Y in Blender); inward mirrored copy faces North (+Y in Blender, mirrored X!)
            if inner:
                obj.rotation_euler = (math.pi * 0.5, 0.0, math.pi if end_sgn > 0 else lean)
                obj.scale = (-1.0, 1.0, 1.0)
            else:
                obj.rotation_euler = (math.pi * 0.5, 0.0, 0.0 if end_sgn > 0 else math.pi + lean)
            bpy.ops.object.select_all(action="DESELECT")
            obj.select_set(True)
            bpy.context.view_layer.objects.active = obj
            bpy.ops.object.convert(target="MESH")
            obj = bpy.context.view_layer.objects.active
            if inner:
                bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
                bpy.ops.object.mode_set(mode="EDIT")
                bpy.ops.mesh.select_all(action="SELECT")
                bpy.ops.mesh.flip_normals()
                bpy.ops.object.mode_set(mode="OBJECT")
            obj.data.materials.clear()
            obj.data.materials.append(mats["portal_letters_in" if inner else "portal_letters"])
            created.append(obj)
    return created


def build_exterior(col: bpy.types.Collection, mats: dict[str, bpy.types.Material], phone: bool = False, cars_dir: str | None = None) -> list[bpy.types.Object]:
    _ = cars_dir
    b = MeshBucket(col, mats)
    _build_ns_vault_and_portals(b, phone)
    _build_buegelbauten_and_tower(b, phone)
    objs = b.finalize("Exterior", uv_tile_m=2.4)
    objs.extend(_build_3d_portal_letters(col, mats, phone))
    return objs
