"""Bilateral furniture for Doral."""
from __future__ import annotations
import bmesh
import bpy
import math
from classical_parts import TAU, _box_bm, _link
from mathutils import Matrix
from bilateral_room_shell import _add_draped_flag


def _build_bilateral_furniture(col: bpy.types.Collection, mats: dict[str, bpy.types.Material]) -> list[bpy.types.Object]:
    """One soft cloth-simulated royal-blue tablecloth draped naturally onto floor, Presidential Seal,
    INDIA & UNITED STATES plates, two cream nailhead armchairs, press chairs & 4 cloth-simulated flags!
    """
    sim_cloth_objs: list[bpy.types.Object] = []

    # 1. Table collision core + floor collider for real Blender Cloth simulation of ONE soft royal-blue tablecloth.
    bm_tc = bmesh.new()
    _box_bm(bm_tc, 2.12, 0.84, 0.76, (0.03, 0.0, 0.38), mat_idx=0, bevel=0.025)
    tcm = bpy.data.meshes.new("Temp_Table_Collider")
    bm_tc.to_mesh(tcm)
    bm_tc.free()
    tc_obj = bpy.data.objects.new("Temp_Table_Collider", tcm)
    _link(tc_obj, col)
    tc_obj.modifiers.new("Collision", type="COLLISION")
    tc_obj.collision.thickness_outer = 0.015
    tc_obj.collision.cloth_friction = 22.0

    bm_fc = bmesh.new()
    _box_bm(bm_fc, 6.0, 4.0, 0.04, (0.0, 0.0, -0.02), mat_idx=0)
    fcm = bpy.data.meshes.new("Temp_Floor_Collider")
    bm_fc.to_mesh(fcm)
    bm_fc.free()
    fc_obj = bpy.data.objects.new("Temp_Floor_Collider", fcm)
    _link(fc_obj, col)
    fc_obj.modifiers.new("Collision", type="COLLISION")
    fc_obj.collision.thickness_outer = 0.010
    fc_obj.collision.cloth_friction = 40.0

    # Single continuous soft royal-blue banquet tablecloth with REAL vertical cloth folds & subtle press creases.
    bm_cl = bmesh.new()
    uv_cl = bm_cl.loops.layers.uv.new("UVMap")
    nx_c, ny_c = 64, 38
    cw, cd = 3.56, 2.26
    c_grid = []
    for iy in range(ny_c + 1):
        vy = iy / ny_c
        yc = -cd * 0.5 + vy * cd
        row = []
        for ix in range(nx_c + 1):
            ux = ix / nx_c
            xc = 0.03 - cw * 0.5 + ux * cw
            dx_out = max(0.0, abs(xc - 0.03) - 1.06)
            dy_out = max(0.0, abs(yc) - 0.42)
            drop = math.hypot(dx_out, dy_out)
            z_init = max(0.015, 0.785 - drop * 1.02)
            sx = 1.0 if xc >= 0.03 else -1.0
            sy = 1.0 if yc >= 0.0 else -1.0
            x_sh = 0.03 + sx * (min(abs(xc - 0.03), 1.06) + dx_out * 0.055)
            y_sh = sy * (min(abs(yc), 0.42) + dy_out * 0.055)
            if dy_out > 0.02 and yc < 0.0:
                # Real asymmetric vertical banquet cloth folds & creases
                t_drop = min(1.0, dy_out / 0.55)
                u_front = (xc - (0.03 - 1.06)) / 2.12
                fold_v = (
                    0.034 * math.sin(u_front * 5.2 * math.pi + 0.35)
                    + 0.024 * math.cos(u_front * 9.4 * math.pi - 0.9)
                    + 0.016 * math.sin(u_front * 14.5 * math.pi + 0.6)
                ) * (0.28 + 0.72 * t_drop)
                # Natural horizontal fold line 42% down the front skirt
                crease_h = 0.016 * math.exp(-((t_drop - 0.42) / 0.08) ** 2)
                # Gathered soft draped folds at the left & right corners
                corner = max(0.0, abs(xc - 0.03) - 0.84) / 0.24
                y_sh += fold_v + crease_h - (0.038 * corner * math.sin(t_drop * math.pi) if corner > 0.0 else 0.0)
            row.append((bm_cl.verts.new((x_sh, y_sh, z_init)), ux * 3.5, vy * 2.5))
        c_grid.append(row)
    for iy in range(ny_c):
        for ix in range(nx_c):
            v00, u00, w00 = c_grid[iy][ix]
            v10, u10, w10 = c_grid[iy][ix + 1]
            v11, u11, w11 = c_grid[iy + 1][ix + 1]
            v01, u01, w01 = c_grid[iy + 1][ix]
            fc = bm_cl.faces.new((v00, v10, v11, v01))
            fc.material_index = 0
            fc.smooth = True
            for loop, uv in zip(fc.loops, [(u00, w00), (u10, w10), (u11, w11), (u01, w01)]):
                loop[uv_cl].uv = uv
    cl_m = bpy.data.meshes.new("Bilateral_Blue_Table")
    bm_cl.to_mesh(cl_m)
    bm_cl.free()
    cl_m.materials.append(mats["royal_cloth"])
    cl_obj = bpy.data.objects.new("Bilateral_Blue_Table", cl_m)
    _link(cl_obj, col)
    cmod = cl_obj.modifiers.new("Cloth", type="CLOTH")
    cmod.settings.mass = 0.42
    cmod.settings.quality = 6
    cmod.settings.tension_stiffness = 10.0
    cmod.settings.compression_stiffness = 10.0
    cmod.settings.shear_stiffness = 5.0
    cmod.settings.bending_stiffness = 0.35
    cmod.settings.air_damping = 1.6
    cmod.collision_settings.use_collision = True
    cmod.collision_settings.distance_min = 0.010
    sim_cloth_objs.append(cl_obj)

    # Leather signing folders on table
    bm_fld = bmesh.new()
    for fx in (-0.48, 0.50):
        _box_bm(bm_fld, 0.36, 0.26, 0.018, (fx, 0.05, 0.795), mat_idx=0, bevel=0.004)
    fld_m = bpy.data.meshes.new("Bilateral_Folders")
    bm_fld.to_mesh(fld_m)
    bm_fld.free()
    fld_m.materials.append(mats["wood_base"])
    _link(bpy.data.objects.new("Bilateral_Folders", fld_m), col)

    # 2. Raised Presidential Seal Medallion proud in front of royal-blue tablecloth (0.04, -0.545, 0.72, radius 0.172m.)
    bm_p = bmesh.new()
    uv_p = bm_p.loops.layers.uv.new("UVMap")
    segs, rad_p = 36, 0.172
    cx_p, cy_p, cz_p = 0.04, -0.545, 0.72
    fv, bv = [], []
    for i in range(segs):
        a = i * TAU / segs
        fv.append(bm_p.verts.new((cx_p + rad_p * math.cos(a), cy_p, cz_p + rad_p * math.sin(a))))
        bv.append(bm_p.verts.new((cx_p + rad_p * math.cos(a), cy_p + 0.03, cz_p + rad_p * math.sin(a))))
    vc = bm_p.verts.new((cx_p, cy_p, cz_p))
    for i in range(segs):
        j = (i + 1) % segs
        a0, a1 = i * TAU / segs, j * TAU / segs
        f = bm_p.faces.new((vc, fv[i], fv[j]))
        f.material_index = 0
        for loop, uv in zip(f.loops, [(0.5, 0.5), (0.5 + 0.49 * math.cos(a0), 0.5 + 0.49 * math.sin(a0)), (0.5 + 0.49 * math.cos(a1), 0.5 + 0.49 * math.sin(a1))]):
            loop[uv_p].uv = uv
        fs = bm_p.faces.new((fv[j], fv[i], bv[i], bv[j]))
        fs.material_index = 1
        fs.smooth = True
    pm = bpy.data.meshes.new("Bilateral_Presidential_Seal")
    bm_p.to_mesh(pm)
    bm_p.free()
    pm.materials.append(mats["pres_seal"])
    pm.materials.append(mats["gold_frame"])
    _link(bpy.data.objects.new("Bilateral_Presidential_Seal", pm), col)

    # 3. Royal-blue INDIA & UNITED STATES G20 nameplates on dark walnut bases (x = -0.46, +0.50, y = -0.30, z = 0.78.)
    for px, code in ((-0.46, "IN"), (0.50, "US")):
        bm_n = bmesh.new()
        uv_n = bm_n.loops.layers.uv.new("UVMap")
        _box_bm(bm_n, 0.58, 0.08, 0.025, (px, -0.30, 0.792), mat_idx=1, bevel=0.004)
        _box_bm(bm_n, 0.56, 0.03, 0.145, (px, -0.295, 0.875), mat_idx=1)
        # Textured front face 12mm proud
        v0 = bm_n.verts.new((px - 0.28, -0.318, 0.802))
        v1 = bm_n.verts.new((px + 0.28, -0.318, 0.802))
        v2 = bm_n.verts.new((px + 0.28, -0.318, 0.948))
        v3 = bm_n.verts.new((px - 0.28, -0.318, 0.948))
        fn = bm_n.faces.new((v0, v1, v2, v3))
        fn.material_index = 0
        for loop, uv in zip(fn.loops, [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)]):
            loop[uv_n].uv = uv
        nm = bpy.data.meshes.new(f"Bilateral_Plate_{code}")
        bm_n.to_mesh(nm)
        bm_n.free()
        nm.materials.append(mats[f"plate_{code}"])
        nm.materials.append(mats["wood_base"])
        _link(bpy.data.objects.new(f"Bilateral_Plate_{code}", nm), col)

    # 4. Two Cream Leather High-Back Executive Armchairs with Brass Nailhead Trim (behind bilateral table.)
    for idx, cx_ch in enumerate((-0.44, 0.52)):
        bm_ch = bmesh.new()
        _box_bm(bm_ch, 0.58, 0.56, 0.12, (cx_ch, 0.62, 0.46), mat_idx=0, bevel=0.03)
        _box_bm(bm_ch, 0.58, 0.10, 0.64, (cx_ch, 0.86, 0.78), mat_idx=0, bevel=0.025)
        for sx in (-0.25, 0.25):
            for sy in (-0.24, 0.24):
                _box_bm(bm_ch, 0.045, 0.045, 0.44, (cx_ch + sx, 0.62 + sy, 0.22), mat_idx=1)
        # Brass nailhead studs framing top & sides of cream leather backrest
        for k in range(13):
            nx = cx_ch - 0.26 + (k / 12.0) * 0.52
            ret = bmesh.ops.create_icosphere(bm_ch, subdivisions=1, radius=0.007, matrix=Matrix.Translation((nx, 0.805, 1.075)))
            for v in ret["verts"]:
                for f in v.link_faces:
                    f.material_index = 2
        for sx in (-0.26, 0.26):
            for k in range(8):
                nz = 0.78 + (k / 7.0) * 0.28
                ret = bmesh.ops.create_icosphere(bm_ch, subdivisions=1, radius=0.007, matrix=Matrix.Translation((cx_ch + sx, 0.805, nz)))
                for v in ret["verts"]:
                    for f in v.link_faces:
                        f.material_index = 2
        chm = bpy.data.meshes.new(f"Bilateral_Leader_Chair_{idx}")
        bm_ch.to_mesh(chm)
        bm_ch.free()
        chm.materials.append(mats["cream_leather"])
        chm.materials.append(mats["wood_base"])
        chm.materials.append(mats["brass"])
        _link(bpy.data.objects.new(f"Bilateral_Leader_Chair_{idx}", chm), col)

    # 5. Foreground Gold Cross-Back Press/Delegation Chairs
    for idx, (gx, gy, gyaw) in enumerate(((-1.45, -2.55, -0.35), (1.35, -2.45, 0.35))):
        bm_g = bmesh.new()
        _box_bm(bm_g, 0.46, 0.46, 0.08, (0, 0, 0.46), mat_idx=1, bevel=0.02)
        for sx in (-0.21, 0.21):
            for sy in (-0.21, 0.21):
                _box_bm(bm_g, 0.025, 0.025, 0.46, (sx, sy, 0.23), mat_idx=0)
            _box_bm(bm_g, 0.024, 0.024, 0.48, (sx, -0.21, 0.70), mat_idx=0)
        _box_bm(bm_g, 0.44, 0.024, 0.024, (0, -0.21, 0.94), mat_idx=0)
        # Signature X-cross gold back bars
        for s in (-1.0, 1.0):
            m_x = Matrix.Translation((0.0, -0.21, 0.70)) @ Matrix.Rotation(s * math.radians(42.0), 4, "Y") @ Matrix.Diagonal((0.02, 0.02, 0.56, 1.0))
            ret = bmesh.ops.create_cube(bm_g, size=1.0, matrix=m_x)
            for v in ret["verts"]:
                for f in v.link_faces:
                    f.material_index = 0
        gm = bpy.data.meshes.new(f"Bilateral_Press_Chair_{idx}")
        bm_g.to_mesh(gm)
        bm_g.free()
        gm.materials.append(mats["gold_frame"])
        gm.materials.append(mats["cream_leather"])
        go = bpy.data.objects.new(f"Bilateral_Press_Chair_{idx}", gm)
        go.location = (gx, gy, 0.0)
        go.rotation_euler = (0.0, 0.0, gyaw)
        _link(go, col)

    # 6. Four Real Cloth-Simulated Ceremonial Flags (US left, India right, US left, India right matching photo.)
    flag_specs = [
        (-1.72, 1.62, mats["flag_US"], 0.4, -1.0, "Flag_US_L"),
        (-1.02, 1.62, mats["flag_IN"], 1.5,  1.0, "Flag_IN_L"),
        ( 0.94, 1.62, mats["flag_US"], 2.3, -1.0, "Flag_US_R"),
        ( 1.56, 1.62, mats["flag_IN"], 3.1,  1.0, "Flag_IN_R"),
    ]
    for fx, fy, fmat, ph, sd, fname in flag_specs:
        sim_cloth_objs.append(_add_draped_flag(col, fname, fx, fy, fmat, mats["brass"], ph, side=sd))

    # Run real Blender Cloth physics simulation for 18 frames (preserving sculpted vertical drape folds!), then bake.
    scene = bpy.context.scene
    scene.frame_start = 1
    scene.frame_end = 20
    for fr in range(1, 19):
        scene.frame_set(fr)
    depsgraph = bpy.context.evaluated_depsgraph_get()
    for c_obj in sim_cloth_objs:
        ev_obj = c_obj.evaluated_get(depsgraph)
        baked_m = bpy.data.meshes.new_from_object(ev_obj)
        baked_m.name = c_obj.data.name + "_Sim"
        old_m = c_obj.data
        c_obj.modifiers.clear()
        c_obj.data = baked_m
        bpy.data.meshes.remove(old_m, do_unlink=True)
        # Re-apply subtle vertical drape sculpting on the front tablecloth skirt after gravity settle so folds read crisp.
        if c_obj.name == "Bilateral_Blue_Table":
            for v in baked_m.vertices:
                if v.co.y < -0.38 and v.co.z < 0.75:
                    t_d = min(1.0, (0.76 - v.co.z) / 0.68)
                    uf = (v.co.x - (0.03 - 1.06)) / 2.12
                    v.co.y += (
                        0.022 * math.sin(uf * 5.2 * math.pi + 0.35)
                        + 0.015 * math.cos(uf * 9.4 * math.pi - 0.9)
                        + 0.010 * math.sin(uf * 14.5 * math.pi + 0.6)
                    ) * (0.25 + 0.75 * t_d)
                    v.co.y += 0.011 * math.exp(-((t_d - 0.42) / 0.07) ** 2)
        # Ensure clean smooth normals on settled cloth.
        baked_m.polygons.foreach_set("use_smooth", [True] * len(baked_m.polygons))
        baked_m.update()
        # Add clean thin 4mm Solidify to the 4 flags so BOTH sides of every cloth fold receive real GI light (no black patches.)
        if c_obj.name.startswith("Flag_"):
            smod = c_obj.modifiers.new("Solidify", type="SOLIDIFY")
            smod.thickness = 0.004
            smod.offset = 0.0
            bpy.context.view_layer.objects.active = c_obj
            bpy.ops.object.modifier_apply(modifier=smod.name)
    # Remove temporary cloth colliders now that cloth is permanently baked into static meshes
    for tmp_o in (tc_obj, fc_obj):
        tm_d = tmp_o.data
        bpy.data.objects.remove(tmp_o, do_unlink=True)
        bpy.data.meshes.remove(tm_d, do_unlink=True)
    return sim_cloth_objs
