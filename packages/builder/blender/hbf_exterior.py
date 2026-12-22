"""Exterior shell: Buegelbauten exoskeleton office bridges, transparent cable-stayed portals, lattice canopies and tower."""
import math
import os
import bpy
from mathutils import Euler, Vector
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

    # Teal sky-mirroring cable-stayed portals at Washingtonplatz (+80 m) & Europaplatz (-80 m):
    # Separate outward FrontSide mirror glass (View 3) + inward FrontSide bright cyan clear glass (View 5)!
    for end_sgn in (-1.0, 1.0):
        t_wall = end_sgn * (NS_LEN * 0.5)
        t_out = t_wall + end_sgn * 0.04
        t_in = t_wall - end_sgn * 0.04
        # Outward-facing quad (normal points +end_sgn*t = -end_sgn*Y in Blender)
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

        # Pale Berlin granite plaza apron + dark granite seating blocks + stainless bollards
        t_plaza = end_sgn * (NS_LEN * 0.5 + CANOPY_OUT + 12.0)
        b.box("plaza_granite", to_blender(0.0, t_plaza, 0.06), (NS_HALF_W * 2.8, 36.0, 0.12))
        for bs in (-16.0, -7.0, 7.0, 16.0):
            b.box("granite_dark", to_blender(bs, t_wall + end_sgn * 13.5, 0.32), (3.8, 0.9, 0.52), bevel=0.03)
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
    """Single-layer thin white 'Berlin Hauptbahnhof' letters (half-height, left of center, FrontSide exterior)
    plus a separate mirrored dark backlit copy facing inward ONLY for View 5 (zero double ghosting!)."""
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
            curve.size = 1.42
            curve.space_character = 1.03
            curve.align_x = "CENTER"
            curve.align_y = "CENTER"
            curve.extrude = 0.0
            curve.bevel_depth = 0.0
            curve.resolution_u = 3 if phone else 5
            if font_data is not None:
                curve.font = font_data
            obj = bpy.data.objects.new(f"Exterior_portal_letters_{'in_' if inner else ''}{tag}", curve)
            col.objects.link(obj)
            # Left of center on the South glass portal matching outside-02_00m10s5.jpg!
            s_pos = -2.2 if end_sgn > 0 else 2.2
            t_pos = end_sgn * (NS_LEN * 0.5 + (0.18 if inner else 0.42))
            obj.location = to_blender(s_pos, t_pos, 9.2)
            # Outward copy faces South (-Y in Blender); inward mirrored copy faces North (+Y in Blender, mirrored X!)
            if inner:
                obj.rotation_euler = (math.pi * 0.5, 0.0, math.pi if end_sgn > 0 else 0.0)
                obj.scale = (-1.0, 1.0, 1.0)
            else:
                obj.rotation_euler = (math.pi * 0.5, 0.0, 0.0 if end_sgn > 0 else math.pi)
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


def _import_plaza_taxis(col: bpy.types.Collection, mats: dict[str, bpy.types.Material], cars_dir: str | None, phone: bool) -> list[bpy.types.Object]:
    """Imports real finished library sedan GLBs at Washingtonplatz drop-off in Berlin taxi ivory (zero box cars!)."""
    if phone or not cars_dir:
        return []
    white_glb = os.path.join(cars_dir, "sedan-white", "sedan-white-far.glb")
    if not os.path.isfile(white_glb):
        return []
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=white_glb)
    imported = [o for o in bpy.data.objects if o not in before]
    empties = [o.name for o in imported if o.type != "MESH"]
    meshes = [o for o in imported if o.type == "MESH" and "ContactShadow" not in o.name]
    for o in [o for o in imported if o.type == "MESH" and "ContactShadow" in o.name]:
        bpy.data.objects.remove(o, do_unlink=True)
    if not meshes:
        return []
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    tmpl = bpy.context.view_layer.objects.active
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for ename in empties:
        eo = bpy.data.objects.get(ename)
        if eo is not None:
            bpy.data.objects.remove(eo, do_unlink=True)
    bb = [Vector(c) for c in tmpl.bound_box]
    min_z = min(v.z for v in bb)
    len_x = max(v.x for v in bb) - min(v.x for v in bb)
    len_y = max(v.y for v in bb) - min(v.y for v in bb)
    raw_len = max(len_x, len_y, 0.1)
    scale = 4.65 / raw_len
    base_yaw = 0.0 if len_x >= len_y else math.pi * 0.5

    # Paint bright body materials to Berlin Taxi Ivory (#e4cf9c) while keeping dark tires/glass/chrome intact!
    ivory_mats: list[bpy.types.Material] = []
    for mat in tmpl.data.materials:
        m_copy = mat.copy() if mat else mats["taxi_ivory"]
        if m_copy.use_nodes:
            bsdf = next((n for n in m_copy.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
            if bsdf:
                bc = bsdf.inputs["Base Color"].default_value
                if (bc[0] + bc[1] + bc[2]) > 1.05 and not bsdf.inputs["Base Color"].is_linked:
                    bsdf.inputs["Base Color"].default_value = (0.76, 0.67, 0.44, 1.0)
                    bsdf.inputs["Roughness"].default_value = 0.22
        ivory_mats.append(m_copy)

    created: list[bpy.types.Object] = []
    # Three ivory Berlin taxis + one dark sedan queued along Washingtonplatz drop-off (matches outside-02!)
    placements = [
        (-10.8, 99.6, 0.06, True),
        (-3.8, 99.0, -0.04, True),
        (5.4, 100.0, 0.10, False),
        (13.2, 99.2, -0.05, True),
    ]
    tb = MeshBucket(col, mats)
    for idx, (tx_s, tx_t, yaw_off, is_taxi) in enumerate(placements):
        dup = tmpl.copy()
        dup.data = tmpl.data.copy()
        dup.name = f"Exterior_plaza_car_{idx}"
        dup.parent = None
        dup.scale = (scale, scale, scale)
        dup.location = to_blender(tx_s, tx_t, 0.12 - min_z * scale)
        dup.rotation_euler = Euler((0.0, 0.0, base_yaw + yaw_off), "XYZ")
        if is_taxi:
            dup.data.materials.clear()
            for im in ivory_mats:
                dup.data.materials.append(im)
            tb.box("taxi_sign", to_blender(tx_s, tx_t, 1.62), (0.50, 0.18, 0.15), yaw=yaw_off, bevel=0.02)
        else:
            dup.data.materials.clear()
            for mat in tmpl.data.materials:
                dm = mat.copy() if mat else mats["car_dark"]
                if dm.use_nodes:
                    bsdf = next((n for n in dm.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
                    if bsdf and (bsdf.inputs["Base Color"].default_value[0] + bsdf.inputs["Base Color"].default_value[1] + bsdf.inputs["Base Color"].default_value[2]) > 1.05:
                        bsdf.inputs["Base Color"].default_value = (0.06, 0.07, 0.09, 1.0)
                dup.data.materials.append(dm)
        col.objects.link(dup)
        created.append(dup)
    bpy.data.objects.remove(tmpl, do_unlink=True)
    created.extend(tb.finalize("ExteriorTaxiSigns", uv_tile_m=1.0))
    return created


def build_exterior(col: bpy.types.Collection, mats: dict[str, bpy.types.Material], phone: bool = False, cars_dir: str | None = None) -> list[bpy.types.Object]:
    b = MeshBucket(col, mats)
    _build_ns_vault_and_portals(b, phone)
    _build_buegelbauten_and_tower(b, phone)
    objs = b.finalize("Exterior", uv_tile_m=2.4)
    objs.extend(_build_3d_portal_letters(col, mats, phone))
    objs.extend(_import_plaza_taxis(col, mats, cars_dir, phone))
    return objs
