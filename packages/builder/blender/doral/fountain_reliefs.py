"""Fountain reliefs for Doral."""
import bmesh
import bpy
import math
import os
from mathutils import Euler, Matrix, Vector
from fountain_stone import PEOPLE_DIR, SCULPT_DIR, bake_stone_weathering


def decimate_mesh(obj, ratio):
    if ratio >= 0.99:
        return
    mod = obj.modifiers.new("Dec", "DECIMATE")
    mod.ratio = ratio
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)


def load_clean_mesh(glb_path, name):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=glb_path)
    added = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in added if o.type == "MESH"]
    bm_all = bmesh.new()
    for o in meshes:
        bm_sub = bmesh.new()
        bm_sub.from_mesh(o.data)
        bmesh.ops.transform(bm_sub, matrix=o.matrix_world, verts=bm_sub.verts)
        me_tmp = bpy.data.meshes.new("_tmp")
        bm_sub.to_mesh(me_tmp)
        bm_sub.free()
        bm_all.from_mesh(me_tmp)
        bpy.data.meshes.remove(me_tmp)
    for o in added:
        bpy.data.objects.remove(o, do_unlink=True)
    bm_all.normal_update()
    me = bpy.data.meshes.new(name)
    bm_all.to_mesh(me)
    bm_all.free()
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def load_posed_solid_person(glb_path, pose_deg, loc, rot_z_deg, scale=1.0, hip_cut=0.0, solidify_t=0.032):
    """Import finished library person (BODY_MAN / BODY_WOMAN), pose bones, solidify open shells for clean voxel remesh."""
    keep_names = {"Skin", "Exposed", "Hair", "top", "jacket", "trousers", "shoes", "Eyes"}
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=glb_path)
    added = [o for o in bpy.data.objects if o not in before]
    arm = next(o for o in added if o.type == "ARMATURE")
    for pb in arm.pose.bones:
        pb.rotation_mode = "XYZ"
        pb.rotation_euler = Euler((0.0, 0.0, 0.0), "XYZ")
    for bn, degs in pose_deg.items():
        pb = arm.pose.bones.get(bn)
        if pb:
            pb.rotation_mode = "XYZ"
            pb.rotation_euler = Euler([math.radians(a) for a in degs], "XYZ")
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()

    objs = []
    rot = Matrix.Rotation(math.radians(rot_z_deg), 4, "Z")
    sc = Matrix.Scale(scale, 4)
    tr = Matrix.Translation(Vector(loc))
    for o in added:
        if o.type == "MESH" and o.name in keep_names:
            ev = o.evaluated_get(deps)
            me = ev.to_mesh()
            bm = bmesh.new()
            bm.from_mesh(me)
            bmesh.ops.transform(bm, matrix=ev.matrix_world, verts=bm.verts)
            ev.to_mesh_clear()
            if hip_cut > 0.01:
                del_v = [v for v in bm.verts if v.co.z < hip_cut]
                if del_v:
                    bmesh.ops.delete(bm, geom=del_v, context="VERTS")
            for v in bm.verts:
                p = Vector((v.co.x, v.co.y, v.co.z - hip_cut))
                v.co = tr @ rot @ sc @ p
            if len(bm.verts) < 10:
                bm.free()
                continue
            me_o = bpy.data.meshes.new(f"_pp_{o.name}")
            bm.to_mesh(me_o)
            bm.free()
            no = bpy.data.objects.new(f"_pp_{o.name}", me_o)
            bpy.context.scene.collection.objects.link(no)
            sol = no.modifiers.new("Sol", "SOLIDIFY")
            sol.thickness = solidify_t
            sol.offset = -1.0
            bpy.context.view_layer.objects.active = no
            bpy.ops.object.modifier_apply(modifier=sol.name)
            objs.append(no)
    for o in added:
        bpy.data.objects.remove(o, do_unlink=True)
    return objs


def add_top_seated_couple(col, stone_dry, lod_name, bowl_top_z=5.42):
    """Two finished library people seated side-by-side, arm around shoulder, 2.4x higher (~1.56m), voxel remesh 2cm."""
    woman_pose = {
        "thigh.L": (-82, 0, 14), "shin.L": (82, 0, 0),
        "thigh.R": (-78, 0, -10), "shin.R": (80, 0, 0),
        "spine02": (6, -8, -10), "neck01": (4, 0, -12), "head": (6, 4, -14),
        "upperarm.L": (-16, 0, -14), "lowerarm.L": (-60, 0, 20),
        "upperarm.R": (-16, 0, -4), "lowerarm.R": (-52, 0, -16),
    }
    # Man sits on RIGHT (y=+0.34), back/shoulders toward East camera (+X, rot_z=-74 deg),
    # left arm reaching cleanly horizontally around the woman's shoulders, right arm tucked cleanly.
    man_pose = {
        "thigh.L": (-80, 0, 14), "shin.L": (80, 0, 0),
        "thigh.R": (-76, 0, -14), "shin.R": (78, 0, 0),
        "spine02": (4, 8, 12), "neck01": (4, 0, 14), "head": (2, 4, 18),
        "clavicle.L": (0, 0, 5),
        "upperarm.L": (-10, 0, 22), "lowerarm.L": (-16, 0, -4),
        "upperarm.R": (-18, 0, 14), "lowerarm.R": (-58, 0, -14),
    }

    objs = []
    objs += load_posed_solid_person(
        os.path.join(PEOPLE_DIR, "woman-typical/person.glb"),
        woman_pose, (0.04, -0.40, 0.26), -110.0, scale=1.64, hip_cut=0.80,
    )
    objs += load_posed_solid_person(
        os.path.join(PEOPLE_DIR, "man-typical/person.glb"),
        man_pose, (-0.02, 0.40, 0.22), -74.0, scale=1.68, hip_cut=0.80,
    )

    # Sculpted classical chignon bun seated snugly directly on top of woman's skull (no floating gap.)
    bm_bun = bmesh.new()
    bmesh.ops.create_icosphere(bm_bun, subdivisions=2, radius=0.12)
    for v in bm_bun.verts:
        v.co = Vector((v.co.x * 0.92 + 0.04, v.co.y * 0.92 - 0.42, v.co.z * 1.12 + 1.56))
    me_b = bpy.data.meshes.new("_bun")
    bm_bun.to_mesh(me_b)
    bm_bun.free()
    o_bun = bpy.data.objects.new("_bun", me_b)
    bpy.context.scene.collection.objects.link(o_bun)
    objs.append(o_bun)

    # Sculpted classical drapery base cushion connecting both seated hips inside the upper bowl
    bm_d = bmesh.new()
    bmesh.ops.create_icosphere(bm_d, subdivisions=3, radius=1.0)
    for v in bm_d.verts:
        x, y, z = v.co.x, v.co.y, v.co.z
        fold = 0.025 * math.sin(math.atan2(y, x) * 10.0 + z * 6.0)
        v.co = Vector((x * 0.44 + fold, y * 0.74 + fold, max(0.0, (z + 0.55) * 0.30)))
    me_d = bpy.data.meshes.new("_drape")
    bm_d.to_mesh(me_d)
    bm_d.free()
    o_d = bpy.data.objects.new("_drape", me_d)
    bpy.context.scene.collection.objects.link(o_d)
    objs.append(o_d)

    # Classical triangular folded robe cascading over woman's left flank (matching photo.)
    bm_r = bmesh.new()
    bmesh.ops.create_cone(bm_r, cap_ends=True, cap_tris=False, segments=24, radius1=0.42, radius2=0.17, depth=0.92)
    for v in bm_r.verts:
        ang = math.atan2(v.co.y, v.co.x)
        fold = 0.032 * math.sin(ang * 8.0 + v.co.z * 3.0)
        v.co = Vector((v.co.x * 0.66 + 0.04 + fold, v.co.y * 0.88 - 0.44 + fold, v.co.z + 0.52))
    me_r = bpy.data.meshes.new("_robe")
    bm_r.to_mesh(me_r)
    bm_r.free()
    o_r = bpy.data.objects.new("_robe", me_r)
    bpy.context.scene.collection.objects.link(o_r)
    objs.append(o_r)

    # Join -> ONE closed stone surface via Voxel Remesh (2 cm) -> light Smooth -> Decimate.
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    cup = bpy.context.active_object
    cup.name = "Fountain_TopSittingCouple"

    rem = cup.modifiers.new("Voxel", "REMESH")
    rem.mode = "VOXEL"
    rem.voxel_size = 0.02
    rem.use_smooth_shade = True
    bpy.ops.object.modifier_apply(modifier=rem.name)

    sm = cup.modifiers.new("Smooth", "SMOOTH")
    sm.factor = 0.45
    sm.iterations = 3
    bpy.ops.object.modifier_apply(modifier=sm.name)

    # Translate cleanly atop upper bowl rim
    zmin = min(v.co.z for v in cup.data.vertices)
    for v in cup.data.vertices:
        v.co.z += (bowl_top_z - zmin)
    cup.data.update()

    ratio = 0.20 if lod_name == "near" else (0.08 if lod_name == "mid" else 0.03)
    decimate_mesh(cup, ratio)
    for p in cup.data.polygons:
        p.use_smooth = True
    cup.data.materials.clear()
    cup.data.materials.append(stone_dry)
    bake_stone_weathering(cup, uv_scale=1.0, brown_under=0.35, groove_dark=0.68)
    # Darken top weathered couple slightly (~0.78x) to match photo's rich backlit stone contrast against pale sky
    me_c = cup.data
    if me_c.color_attributes:
        ca = me_c.color_attributes[0]
        for item in ca.data:
            item.color = (item.color[0] * 0.78, item.color[1] * 0.77, item.color[2] * 0.75, 1.0)
    return cup


def build_standing_relief_panel_mesh(stone_dry, lod_name):
    """Four readable classical standing library people pressed flat into a stone frieze panel (instanced!)."""
    poses = [
        {"spine02": (0, 4, 8), "head": (0, 0, 18), "upperarm.L": (-14, 0, -28), "lowerarm.L": (-40, 0, 12), "upperarm.R": (-18, 0, 20), "lowerarm.R": (-52, 0, -14)},
        {"spine02": (0, -4, -10), "head": (0, 0, -20), "upperarm.L": (-20, 0, -16), "lowerarm.L": (-60, 0, 16), "upperarm.R": (-10, 0, 32), "lowerarm.R": (-28, 0, -12)},
        {"spine02": (0, 5, 6), "head": (2, 0, 14), "upperarm.L": (-16, 0, -22), "lowerarm.L": (-48, 0, 18), "upperarm.R": (-22, 0, 14), "lowerarm.R": (-58, 0, -18)},
        {"spine02": (0, -5, -8), "head": (0, 0, -15), "upperarm.L": (-12, 0, -30), "lowerarm.L": (-36, 0, 10), "upperarm.R": (-18, 0, 22), "lowerarm.R": (-44, 0, -10)},
    ]
    files = [
        os.path.join(PEOPLE_DIR, "woman-typical/person.glb"),
        os.path.join(PEOPLE_DIR, "man-typical/person.glb"),
        os.path.join(PEOPLE_DIR, "woman-typical/person.glb"),
        os.path.join(PEOPLE_DIR, "man-typical/person.glb"),
    ]
    ys = [-0.42, -0.14, 0.14, 0.42]
    rots = [78.0, 102.0, 84.0, 98.0]  # Facing mostly +X outward with gentle 3/4 turn.

    objs = []
    for i in range(4):
        p_objs = load_posed_solid_person(
            files[i], poses[i], (0.0, ys[i], 0.18), rots[i], scale=0.35, hip_cut=0.0, solidify_t=0.015,
        )
        # Bold readable stone bas-relief projection (0.12m proud of wall face.)
        for po in p_objs:
            for v in po.data.vertices:
                v.co.x = v.co.x * 0.34 + 0.065
            po.data.update()
        objs.extend(p_objs)

    # Thin recessed stone backing strip connecting the 4 figures into one clean bas-relief tablet
    bm_bg = bmesh.new()
    bmesh.ops.create_cube(bm_bg, size=1.0)
    for v in bm_bg.verts:
        v.co = Vector((v.co.x * 0.04 + 0.015, v.co.y * 1.24, v.co.z * 0.62 + 0.50))
    me_bg = bpy.data.meshes.new("_rel_bg")
    bm_bg.to_mesh(me_bg)
    bm_bg.free()
    o_bg = bpy.data.objects.new("_rel_bg", me_bg)
    bpy.context.scene.collection.objects.link(o_bg)
    objs.append(o_bg)

    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    panel = bpy.context.active_object
    panel.name = "Relief_StandingFiguresPanel"

    rem = panel.modifiers.new("Voxel", "REMESH")
    rem.mode = "VOXEL"
    rem.voxel_size = 0.016
    rem.use_smooth_shade = True
    bpy.ops.object.modifier_apply(modifier=rem.name)

    sm = panel.modifiers.new("Smooth", "SMOOTH")
    sm.factor = 0.35
    sm.iterations = 2
    bpy.ops.object.modifier_apply(modifier=sm.name)

    ratio = 0.16 if lod_name == "near" else (0.06 if lod_name == "mid" else 0.025)
    decimate_mesh(panel, ratio)
    for p in panel.data.polygons:
        p.use_smooth = True
    panel.data.materials.clear()
    panel.data.materials.append(stone_dry)
    bake_stone_weathering(panel, uv_scale=1.1, brown_under=0.0, groove_dark=0.68)
    me = panel.data
    bpy.data.objects.remove(panel, do_unlink=True)
    return me


def build_lion_mask_mesh(stone_dry, lod_name, scale_h=0.60, scale_w=0.48, scale_d=0.22, z_center=0.50):
    """Build ONE shared British Museum classical carved lion mask mesh (instanced across wall, corner posts & column)."""
    mask_obj = load_clean_mesh(os.path.join(SCULPT_DIR, "lionmask_bm.glb"), "Relief_BMLionMask")
    mverts = mask_obj.data.vertices
    xs = [v.co.x for v in mverts]
    ys = [v.co.y for v in mverts]
    zs = [v.co.z for v in mverts]
    cx, cy, cz = (min(xs) + max(xs)) * 0.5, (min(ys) + max(ys)) * 0.5, (min(zs) + max(zs)) * 0.5
    rad_max = max(max(xs) - min(xs), max(zs) - min(zs), 1e-4) * 0.5
    bm_m = bmesh.new()
    bm_m.from_mesh(mask_obj.data)
    del_m = [v for v in bm_m.verts if math.hypot(v.co.x - cx, v.co.z - cz) > rad_max * 0.64]
    if del_m:
        bmesh.ops.delete(bm_m, geom=del_m, context="VERTS")
    bm_m.normal_update()
    bm_m.to_mesh(mask_obj.data)
    bm_m.free()

    mverts = mask_obj.data.vertices
    xs = [v.co.x for v in mverts]
    ys = [v.co.y for v in mverts]
    zs = [v.co.z for v in mverts]
    cx, cy, cz = (min(xs) + max(xs)) * 0.5, (min(ys) + max(ys)) * 0.5, (min(zs) + max(zs)) * 0.5
    sx = max(max(xs) - min(xs), 1e-4)
    sy = max(max(ys) - min(ys), 1e-4)
    sz = max(max(zs) - min(zs), 1e-4)
    for v in mverts:
        u_w = (v.co.x - cx) / sx
        u_d = (cy - v.co.y) / sy
        u_h = (v.co.z - cz) / sz
        v.co = Vector((u_d * scale_d + scale_d * 0.34, u_w * scale_w, u_h * scale_h + z_center))
    mask_obj.data.update()
    m_ratio = 0.11 if lod_name == "near" else (0.045 if lod_name == "mid" else 0.02)
    decimate_mesh(mask_obj, m_ratio)
    for p in mask_obj.data.polygons:
        p.use_smooth = True
    mask_obj.data.materials.clear()
    mask_obj.data.materials.append(stone_dry)
    bake_stone_weathering(mask_obj, uv_scale=1.1, brown_under=0.0, groove_dark=0.66)
    me = mask_obj.data
    bpy.data.objects.remove(mask_obj, do_unlink=True)
    return me
