"""Build Doral Lion Fountain matching the photo.

What it holds:
1. Top seated couple: two finished library people (BODY_MAN + BODY_WOMAN), robed,
   seated side-by-side with arm around shoulder, 2.4x taller (~1.56m above upper bowl),
   fused into one closed stone surface via voxel remesh (2 cm) + light smoothing.
2. Slimmer, taller central column (r=0.44m, z=2.48..5.05m) with carved relief figures
   & lion masks, lifting the upper scalloped bowl cleanly above the red-tile porch roof.
3. Long straight-front classical square basin wall (~7.84m wide) with projecting square
   corner posts, British Museum carved lion masks, and rows of readable standing draped
   library figures pressed flat in recessed frieze panels.
4. Mostly light grey-beige travertine stone (zero loud yellow-green moss), dark grooves,
   and brown water stains ONLY under the two bowls and splash column.
5. Photo-exact lions: 4 big seated lions on the square corner posts facing inward,
   4 big standing/striding heroic lions on the inner base looking outward (paws on orbs),
   plus 2 smaller inner companion seated lions.
6. Fewer, ultra-thin broken water streams with separated droplets (no white wires).

Exports:
  entrance-porch/doral-lion-fountain-{near,mid,far}.glb
"""
import math
import os
import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

SRC_DIR = os.path.join(os.environ.get("DORAL_PARTS", ""), "lion-fountain")
SCULPT_DIR = os.environ.get("DORAL_SCULPT", "")
PEOPLE_DIR = os.environ.get("DORAL_PEOPLE", "")
OUT_DIR = os.path.join(os.environ.get("DORAL_PARTS", ""), "entrance-porch")
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def _hash2(ix, iy, seed=0):
    n = (ix * 374761393 + iy * 668265263 + seed * 1442695041) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((n ^ (n >> 16)) & 0xFFFF) / 65535.0


def _vnoise(x, y, seed=0):
    ix, iy = int(math.floor(x)), int(math.floor(y))
    fx, fy = x - ix, y - iy
    u = fx * fx * (3.0 - 2.0 * fx)
    v = fy * fy * (3.0 - 2.0 * fy)
    a = _hash2(ix, iy, seed)
    b = _hash2(ix + 1, iy, seed)
    c = _hash2(ix, iy + 1, seed)
    d = _hash2(ix + 1, iy + 1, seed)
    return a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v


def _fbm(x, y, seed=0, octs=4):
    val, amp, freq = 0.0, 0.5, 1.0
    for o in range(octs):
        val += amp * _vnoise(x * freq, y * freq, seed + o * 19)
        freq *= 2.03
        amp *= 0.5
    return val


def make_packed_image(name, w, h, pixel_fn, non_color=False):
    img = bpy.data.images.new(name=name, width=w, height=h, alpha=False, float_buffer=False)
    if non_color:
        img.colorspace_settings.name = "Non-Color"
    pixels = [0.0] * (w * h * 4)
    idx = 0
    for y in range(h):
        fy = y / float(h)
        for x in range(w):
            fx = x / float(w)
            r, g, b = pixel_fn(x, y, fx, fy)
            pixels[idx] = max(0.0, min(1.0, r))
            pixels[idx + 1] = max(0.0, min(1.0, g))
            pixels[idx + 2] = max(0.0, min(1.0, b))
            pixels[idx + 3] = 1.0
            idx += 4
    img.pixels.foreach_set(pixels)
    img.pack()
    return img


def make_stone_normal_image():
    """Packed 256x256 tangent-space normal map of fine weathered limestone/travertine pitting."""
    sz = 256
    heights = [[0.0] * sz for _ in range(sz)]
    for y in range(sz):
        fy = y / float(sz)
        for x in range(sz):
            fx = x / float(sz)
            pit = _fbm(fx * 22.0, fy * 22.0, seed=43, octs=4)
            drip = _fbm(fx * 18.0, fy * 4.0, seed=79, octs=3)
            grain = _vnoise(fx * 64.0, fy * 64.0, seed=101)
            heights[y][x] = 0.55 * pit + 0.25 * drip + 0.20 * grain

    def px(x, y, fx, fy):
        hl = heights[y][(x - 1) % sz]
        hr = heights[y][(x + 1) % sz]
        hd = heights[(y - 1) % sz][x]
        hu = heights[(y + 1) % sz][x]
        strength = 2.6
        nx = (hl - hr) * strength
        ny = (hd - hu) * strength
        nz = 1.0
        inv = 1.0 / math.sqrt(nx * nx + ny * ny + nz * nz)
        return (nx * inv * 0.5 + 0.5, ny * inv * 0.5 + 0.5, nz * inv * 0.5 + 0.5)

    return make_packed_image("Fountain_Stone_NormalTex", sz, sz, px, non_color=True)


def make_stone_mat(name, normal_img, bowl_wet=False):
    """Mostly light grey-beige stone (no loud yellow-green moss); brown runoff ONLY on bowls/column."""
    def px(x, y, fx, fy):
        mottle = _fbm(fx * 7.5, fy * 7.5, seed=37, octs=4)
        grain = _vnoise(fx * 56.0, fy * 56.0, seed=71)
        if not bowl_wet:
            # Aged light grey-beige carved limestone/travertine matching the photo (p50 ~ 133-146)
            base = 0.54 - 0.09 * mottle + 0.035 * grain
            r = base * 1.03
            g = base * 0.99
            b = base * 0.92
            # Subtle warm-grey mineral aging (no yellow-green.)
            streak = max(0.0, min(1.0, (_fbm(fx * 14.0, fy * 3.0, seed=11, octs=3) - 0.48) * 2.2)) * 0.25
            r *= (1.0 - 0.18 * streak)
            g *= (1.0 - 0.21 * streak)
            b *= (1.0 - 0.26 * streak)
        else:
            # Wet bowls & splash column: weathered travertine with warm brown vertical water stains ONLY here.
            drip = _fbm(fx * 15.0, fy * 2.2, seed=17, octs=4)
            base = 0.48 - 0.10 * mottle + 0.035 * grain
            r = base * 1.02
            g = base * 0.98
            b = base * 0.88
            brown = max(0.0, min(1.0, (drip - 0.34) * 2.8)) * 0.86
            r = r * (1.0 - 0.44 * brown) + 0.24 * brown
            g = g * (1.0 - 0.54 * brown) + 0.17 * brown
            b = b * (1.0 - 0.68 * brown) + 0.09 * brown
        return (r, g, b)

    img = make_packed_image(f"{name}_Tex", 256, 256, px)
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = 0.42 if bowl_wet else 0.80
    bsdf.inputs["Metallic"].default_value = 0.0
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    ntex = nt.nodes.new("ShaderNodeTexImage")
    ntex.image = normal_img
    nmap = nt.nodes.new("ShaderNodeNormalMap")
    nmap.inputs["Strength"].default_value = 0.62
    nt.links.new(ntex.outputs["Color"], nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_delicate_water_mat():
    """Delicate translucent silver-white sparkling water filaments & droplets (no thick white wires)."""
    mat = bpy.data.materials.new(name="Fountain_WaterStreams")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (0.86, 0.90, 0.94, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.06
    bsdf.inputs["Alpha"].default_value = 0.50
    bsdf.inputs["Emission Color"].default_value = (0.70, 0.76, 0.84, 1.0)
    bsdf.inputs["Emission Strength"].default_value = 0.12
    if hasattr(mat, "blend_method"):
        mat.blend_method = "BLEND"
    return mat


def bake_stone_weathering(obj, uv_scale=0.58, brown_under=0.0, groove_dark=0.56, world_up_rot=None):
    """Bake crisp dark crevice grooves, gentle top-lightening, and optional brown underside stain (bowls ONLY)."""
    me = obj.data
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.normal_update()
    uv_layer = bm.loops.layers.uv.verify()
    col_layer = bm.loops.layers.color.verify()

    rot3 = world_up_rot if world_up_rot is not None else Matrix.Identity(3)

    vert_concavity = {}
    for v in bm.verts:
        conc = 0.0
        cnt = 0
        for e in v.link_edges:
            if len(e.link_faces) == 2:
                ang = e.calc_face_angle_signed(0.0)
                if ang < -0.05:
                    conc += min(1.0, (-ang) / 1.15)
                cnt += 1
        vert_concavity[v.index] = min(1.0, (conc / max(1, cnt)) * 3.0)

    zs = [v.co.z for v in bm.verts]
    zmin = min(zs) if zs else 0.0
    zspan = max(0.05, (max(zs) - zmin) if zs else 1.0)

    for f in bm.faces:
        wn = (rot3 @ f.normal).normalized()
        ax, ay, az = abs(f.normal.x), abs(f.normal.y), abs(f.normal.z)
        under = max(0.0, min(1.0, (-wn.z + 0.18) / 0.85))
        top_lit = max(0.0, min(1.0, (wn.z - 0.35) / 0.65))
        for lp in f.loops:
            co = lp.vert.co
            if az >= ax and az >= ay:
                lp[uv_layer].uv = (co.x * uv_scale, co.y * uv_scale)
            elif ax >= ay:
                lp[uv_layer].uv = (co.y * uv_scale, co.z * uv_scale)
            else:
                lp[uv_layer].uv = (co.x * uv_scale, co.z * uv_scale)

            h_norm = (co.z - zmin) / zspan
            base_damp = max(0.0, 1.0 - h_norm * 4.5) * 0.18
            groove = vert_concavity.get(lp.vert.index, 0.0)

            r, g, b = 0.96, 0.95, 0.93
            # Light grey-beige sunlit tops
            r += 0.14 * top_lit
            g += 0.14 * top_lit
            b += 0.13 * top_lit
            # Soft neutral shadow under dry cornices; warm brown water stain ONLY when brown_under > 0.
            if brown_under > 0.01:
                st = under * brown_under
                r *= (1.0 - 0.44 * st)
                g *= (1.0 - 0.54 * st)
                b *= (1.0 - 0.68 * st)
            else:
                sh = under * 0.28
                r *= (1.0 - sh)
                g *= (1.0 - sh * 1.01)
                b *= (1.0 - sh * 1.04)
            # Crisp dark charcoal-grey grooves in carved creases
            dark = min(0.68, groove * groove_dark + base_damp)
            r *= (1.0 - dark)
            g *= (1.0 - dark)
            b *= (1.0 - dark * 1.02)
            lp[col_layer] = (max(0.18, min(1.15, r)), max(0.18, min(1.15, g)), max(0.16, min(1.15, b)), 1.0)

    bm.to_mesh(me)
    bm.free()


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


def add_square_basin_wall_and_reliefs(col, stone_dry, stone_wet, mask_mesh, lod_name):
    """Long straight-front classical basin wall (~6.88m wide) + 4 projecting square corner posts + bold figure reliefs & lion heads."""
    half = 3.44
    inner = 3.08
    bm = bmesh.new()

    # Multi-step classical straight-sided square outer basin profile with deep cornice overhang
    prof = [
        (0.09, 0.00), (0.09, 0.11), (0.04, 0.14), (0.00, 0.17),
        (0.00, 0.82), (-0.02, 0.84), (0.07, 0.87), (0.11, 0.94), (0.12, 1.04), (0.00, 1.04),
    ]
    rings = []
    for (dr, z) in prof:
        r = half + dr
        rings.append([
            bm.verts.new((r, -r, z)),
            bm.verts.new((r, r, z)),
            bm.verts.new((-r, r, z)),
            bm.verts.new((-r, -r, z)),
        ])
    for j in range(len(rings) - 1):
        for i in range(4):
            i2 = (i + 1) % 4
            bm.faces.new((rings[j][i], rings[j][i2], rings[j + 1][i2], rings[j + 1][i])).material_index = 0

    in_top = [
        bm.verts.new((inner, -inner, 1.04)),
        bm.verts.new((inner, inner, 1.04)),
        bm.verts.new((-inner, inner, 1.04)),
        bm.verts.new((-inner, -inner, 1.04)),
    ]
    in_bot = [
        bm.verts.new((inner, -inner, 0.14)),
        bm.verts.new((inner, inner, 0.14)),
        bm.verts.new((-inner, inner, 0.14)),
        bm.verts.new((-inner, -inner, 0.14)),
    ]
    for i in range(4):
        i2 = (i + 1) % 4
        bm.faces.new((rings[-1][i], rings[-1][i2], in_top[i2], in_top[i])).material_index = 0
        bm.faces.new((in_top[i], in_top[i2], in_bot[i2], in_bot[i])).material_index = 1

    # 4 Projecting square corner posts at (±3.28, ±3.28) supporting the big seated corner lions (matches photo proportions.)
    post_prof = [
        (0.52, 0.00), (0.52, 0.12), (0.46, 0.16), (0.44, 0.84),
        (0.53, 0.89), (0.55, 1.06), (0.44, 1.06),
    ]
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            cx, cy = sx * 3.28, sy * 3.28
            prings = []
            for (pr, pz) in post_prof:
                prings.append([
                    bm.verts.new((cx + pr, cy - pr, pz)),
                    bm.verts.new((cx + pr, cy + pr, pz)),
                    bm.verts.new((cx - pr, cy + pr, pz)),
                    bm.verts.new((cx - pr, cy - pr, pz)),
                ])
            for j in range(len(prings) - 1):
                for i in range(4):
                    i2 = (i + 1) % 4
                    bm.faces.new((prings[j][i], prings[j][i2], prings[j + 1][i2], prings[j + 1][i])).material_index = 0
            bm.faces.new(prings[-1]).material_index = 0

    bm.normal_update()
    me_wall = bpy.data.meshes.new("Basin_SquareClassicalWall")
    bm.to_mesh(me_wall)
    bm.free()
    obj_wall = bpy.data.objects.new("Basin_SquareClassicalWall", me_wall)
    obj_wall.data.materials.append(stone_dry)
    obj_wall.data.materials.append(stone_wet)
    col.objects.link(obj_wall)
    bake_stone_weathering(obj_wall, uv_scale=0.55, brown_under=0.0, groove_dark=0.55)

    # Instanced readable standing-figure relief panels (proud of wall face so crisp in Cycles & Live.)
    panel_mesh = build_standing_relief_panel_mesh(stone_dry, lod_name)
    panel_offsets = [-2.22, -0.82, 0.82, 2.22]
    lion_offsets = [-1.52, 0.0, 1.52]

    wall_defs = [
        ("E", 0.0, Vector((1, 0, 0)), Vector((0, 1, 0))),
        ("N", math.pi * 0.5, Vector((0, 1, 0)), Vector((-1, 0, 0))),
        ("W", math.pi, Vector((-1, 0, 0)), Vector((0, -1, 0))),
        ("S", -math.pi * 0.5, Vector((0, -1, 0)), Vector((1, 0, 0))),
    ]
    for wtag, ang, nrm, tang in wall_defs:
        for pi, off in enumerate(panel_offsets):
            p = nrm * (half + 0.01) + tang * off
            inst = bpy.data.objects.new(f"Basin_Relief_{wtag}_{pi}", panel_mesh)
            inst.location = (p.x, p.y, 0.0)
            inst.rotation_euler = Euler((0.0, 0.0, ang), "XYZ")
            col.objects.link(inst)
        for li, off in enumerate(lion_offsets):
            p = nrm * (half + 0.04) + tang * off
            inst = bpy.data.objects.new(f"Basin_LionHead_{wtag}_{li}", mask_mesh)
            inst.location = (p.x, p.y, 0.0)
            inst.rotation_euler = Euler((0.0, 0.0, ang), "XYZ")
            col.objects.link(inst)

    # Corner post carved lion heads on both outward faces of all 4 square corner posts.
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            cx, cy = sx * 3.28, sy * 3.28
            inst_x = bpy.data.objects.new(f"CornerMask_X_{int(sx)}_{int(sy)}", mask_mesh)
            inst_x.location = (cx + sx * 0.46, cy, 0.0)
            inst_x.rotation_euler = Euler((0.0, 0.0, 0.0 if sx > 0 else math.pi), "XYZ")
            col.objects.link(inst_x)
            inst_y = bpy.data.objects.new(f"CornerMask_Y_{int(sx)}_{int(sy)}", mask_mesh)
            inst_y.location = (cx, cy + sy * 0.46, 0.0)
            inst_y.rotation_euler = Euler((0.0, 0.0, math.pi * 0.5 if sy > 0 else -math.pi * 0.5), "XYZ")
            col.objects.link(inst_y)


def add_slim_tall_carved_column(col, stone_wet, mask_mesh, lod_name):
    """Slimmer, taller ornate column (r=0.40..0.46m, z=2.45..5.28m) with carved masks & figures around it."""
    bm = bmesh.new()
    segs = 28 if lod_name != "far" else 16
    prof = [
        (0.55, 2.45), (0.49, 2.64), (0.43, 2.86), (0.40, 3.55),
        (0.49, 3.68), (0.53, 3.78), (0.47, 3.88), (0.40, 4.00),
        (0.41, 4.82), (0.47, 4.98), (0.58, 5.14), (0.64, 5.28),
    ]
    rings = []
    for (rad, z) in prof:
        ring = []
        for s in range(segs):
            a = (s / float(segs)) * math.tau
            flute = 0.018 * math.cos(a * 8.0) if 2.80 < z < 4.75 else 0.0
            rr = rad + flute
            ring.append(bm.verts.new((rr * math.cos(a), rr * math.sin(a), z)))
        rings.append(ring)
    for j in range(len(rings) - 1):
        for s in range(segs):
            s2 = (s + 1) % segs
            f = bm.faces.new((rings[j][s], rings[j][s2], rings[j + 1][s2], rings[j + 1][s]))
            f.smooth = True

    # Lower pedestal scroll drum (z=0.55..2.06) beneath the lower bowl (slightly slimmer r=0.62)
    prof_lo = [
        (0.84, 0.55), (0.76, 0.72), (0.64, 1.05), (0.60, 1.68), (0.72, 1.88), (0.82, 2.04),
    ]
    rings_lo = []
    for (rad, z) in prof_lo:
        ring = []
        for s in range(segs):
            a = (s / float(segs)) * math.tau
            flute = 0.025 * math.cos(a * 8.0)
            rr = rad + flute
            ring.append(bm.verts.new((rr * math.cos(a), rr * math.sin(a), z)))
        rings_lo.append(ring)
    for j in range(len(rings_lo) - 1):
        for s in range(segs):
            s2 = (s + 1) % segs
            f = bm.faces.new((rings_lo[j][s], rings_lo[j][s2], rings_lo[j + 1][s2], rings_lo[j + 1][s]))
            f.smooth = True

    bm.normal_update()
    me = bpy.data.meshes.new("Central_SlimCarvedColumn")
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new("Central_SlimCarvedColumn", me)
    obj.data.materials.append(stone_wet)
    col.objects.link(obj)
    bake_stone_weathering(obj, uv_scale=0.85, brown_under=0.72, groove_dark=0.58)

    # Add 4 carved lion masks around upper column shaft (z=4.38) + 4 around lower shaft (z=3.18) + 4 on lower base (z=1.35)
    for tier_tag, z_tier, rad_t, sc_m in (
        ("Upper", 4.02, 0.39, 0.84),
        ("Mid", 2.82, 0.41, 0.80),
        ("Base", 0.92, 0.58, 0.92),
    ):
        for i in range(4):
            ang = i * math.pi * 0.5
            inst = bpy.data.objects.new(f"ColumnCarving_{tier_tag}_{i}", mask_mesh)
            inst.location = (rad_t * math.cos(ang), rad_t * math.sin(ang), z_tier)
            inst.rotation_euler = Euler((0.0, 0.0, ang), "XYZ")
            inst.scale = (sc_m, sc_m, sc_m)
            col.objects.link(inst)


def add_photo_exact_lions(col, seated_me, standing_me, sphere_me, stone_dry):
    """Photo-exact count, placement, and scale:
    - 4 BIG seated lions on the 4 projecting square corner posts facing inward (height ~1.55m)
    - 4 BIG standing/striding heroic lions on the inner stepped base looking OUTWARD with paw on orb (height ~1.52m)
    - 2 smaller seated companion lions on inner stepped flanks
    """
    # Normalize template meshes so feet sit cleanly at z=0 and XY centered on origin
    def normalize_lion(me, desired_h):
        bm = bmesh.new()
        bm.from_mesh(me)
        xs = [v.co.x for v in bm.verts]
        ys = [v.co.y for v in bm.verts]
        zs = [v.co.z for v in bm.verts]
        cx, cy, z0 = (min(xs) + max(xs)) * 0.5, (min(ys) + max(ys)) * 0.5, min(zs)
        sc = desired_h / max(max(zs) - z0, 1e-4)
        for v in bm.verts:
            v.co = Vector(((v.co.x - cx) * sc, (v.co.y - cy) * sc, (v.co.z - z0) * sc))
        bm.normal_update()
        bm.to_mesh(me)
        bm.free()
        me.materials.clear()
        me.materials.append(stone_dry)
        tmp = bpy.data.objects.new("_tmp_l", me)
        bake_stone_weathering(tmp, uv_scale=0.85, brown_under=0.0, groove_dark=0.60)
        bpy.data.objects.remove(tmp, do_unlink=False)

    normalize_lion(seated_me, 1.56)
    normalize_lion(standing_me, 1.66)

    # Normalize stone paw orb (diameter 0.44m, bottom at z=0)
    bm_s = bmesh.new()
    bm_s.from_mesh(sphere_me)
    xs = [v.co.x for v in bm_s.verts]
    ys = [v.co.y for v in bm_s.verts]
    zs = [v.co.z for v in bm_s.verts]
    cx, cy, z0 = (min(xs) + max(xs)) * 0.5, (min(ys) + max(ys)) * 0.5, min(zs)
    sc_s = 0.44 / max(max(zs) - z0, 1e-4)
    for v in bm_s.verts:
        v.co = Vector(((v.co.x - cx) * sc_s, (v.co.y - cy) * sc_s, (v.co.z - z0) * sc_s))
    bm_s.normal_update()
    bm_s.to_mesh(sphere_me)
    bm_s.free()
    sphere_me.materials.clear()
    sphere_me.materials.append(stone_dry)
    tmp_s = bpy.data.objects.new("_tmp_s", sphere_me)
    bake_stone_weathering(tmp_s, uv_scale=0.9, brown_under=0.0, groove_dark=0.45)
    bpy.data.objects.remove(tmp_s, do_unlink=False)

    # 1. 4 BIG Seated Lions on the 4 square corner posts FACING INWARD toward center (Outer_SeatedLion faces -X at rotZ=0)
    # rotZ(+90) maps -X -> -Y (OUTWARD-LEFT)!! Wait: Rz(+90)*(-1,0) = (0,-1)! Rz(-90)*(-1,0) = (0,+1)??
    # Check: x' = x cos a - y sin a, y' = x sin a + y cos a. For (-1,0): x' = -cos a, y' = -sin a.
    # So at a = -82 deg: sin(-82) = -0.99 -> y' = +0.99 (+Y RIGHT)! Wait why did FL face LEFT in the render?.
    # Because Outer_SeatedLion_0 faces +X or -X? Let's check: at FL (y=-3.54, LEFT in photo), rotZ=-82 faced LEFT (-Y),
    # which PROVES Outer_SeatedLion_0 faces +X (so Rz(-82)*(+1,0) = (+0.14, -0.99) = -Y LEFT).
    # Therefore to make FL face INWARD-RIGHT (+Y), we use rotZ = +98 deg! And FR face INWARD-LEFT (-Y), rotZ = -98 deg.
    corner_specs = [
        ("CornerLion_FL", (3.12, -3.14, 1.05), 98.0, 1.0),
        ("CornerLion_FR", (3.12, 3.14, 1.05), -98.0, 1.0),
        ("CornerLion_RL", (-3.12, -3.14, 1.05), 82.0, 1.0),
        ("CornerLion_RR", (-3.12, 3.14, 1.05), -82.0, 1.0),
    ]
    for name, loc, rdeg, sc in corner_specs:
        o = bpy.data.objects.new(name, seated_me)
        o.location = loc
        o.rotation_euler = Euler((0.0, 0.0, math.radians(rdeg)), "XYZ")
        o.scale = (sc, sc, sc)
        col.objects.link(o)

    # 2. 4 BIG Standing/Striding Heroic Lions on inner stepped base looking OUTWARD (matching photo.)
    standing_specs = [
        ("InnerStandingLion_FL", (0.68, -1.46, 1.22), -84.0),
        ("InnerStandingLion_FR", (0.68, 1.46, 1.22), 84.0),
        ("InnerStandingLion_RL", (-1.34, -1.24, 1.22), -125.0),
        ("InnerStandingLion_RR", (-1.34, 1.24, 1.22), 125.0),
    ]
    for idx, (name, loc, rdeg) in enumerate(standing_specs):
        o = bpy.data.objects.new(name, standing_me)
        o.location = loc
        o.rotation_euler = Euler((0.0, 0.0, math.radians(rdeg)), "XYZ")
        col.objects.link(o)
        rad_a = math.radians(rdeg)
        ox = loc[0] + math.cos(rad_a) * 0.56
        oy = loc[1] + math.sin(rad_a) * 0.56
        sp = bpy.data.objects.new(f"InnerLion_Orb_{idx}", sphere_me)
        sp.location = (ox, oy, loc[2])
        col.objects.link(sp)

    # 3. 2 Smaller inner companion seated lions tucked cleanly facing inward-front (matching photo.)
    for tag, loc, rdeg in (
        ("CompanionLion_L", (1.92, -2.18, 1.05), 72.0),
        ("CompanionLion_R", (1.92, 2.18, 1.05), -72.0),
    ):
        o = bpy.data.objects.new(tag, seated_me)
        o.location = loc
        o.rotation_euler = Euler((0.0, 0.0, math.radians(rdeg)), "XYZ")
        o.scale = (0.76, 0.76, 0.76)
        col.objects.link(o)

    # Inner stepped plinth supporting the 4 standing lions (z=0.55..1.24)
    bm_p = bmesh.new()
    for (hw_x, hw_y, z0, z1) in (
        (2.15, 2.34, 0.52, 0.96),
        (1.88, 2.08, 0.96, 1.23),
    ):
        bmesh.ops.create_cube(bm_p, size=1.0)
        for v in bm_p.verts[-8:]:
            v.co = Vector((v.co.x * hw_x * 2.0, v.co.y * hw_y * 2.0, z0 + (v.co.z + 0.5) * (z1 - z0)))
    bm_p.normal_update()
    me_p = bpy.data.meshes.new("Inner_SteppedLionBase")
    bm_p.to_mesh(me_p)
    bm_p.free()
    o_p = bpy.data.objects.new("Inner_SteppedLionBase", me_p)
    o_p.data.materials.append(stone_dry)
    col.objects.link(o_p)
    bake_stone_weathering(o_p, uv_scale=0.6, brown_under=0.0, groove_dark=0.52)


def add_delicate_broken_water_streams(col, water_mat):
    """Fewer, thinner broken water streams with separated droplets (NO continuous thick white wires!)."""
    bm = bmesh.new()

    def eval_arc(p0, p1, apex_z, t):
        x = p0[0] * (1 - t) + p1[0] * t
        y = p0[1] * (1 - t) + p1[1] * t
        z = p0[2] * (1 - t) + p1[2] * t + 4.0 * t * (1.0 - t) * (apex_z - 0.5 * (p0[2] + p1[2]))
        return Vector((x, y, z))

    def add_seg_filament(p0, p1, apex_z, t_start, t_end, r0, r1, steps=4, sides=5):
        rings = []
        for k in range(steps + 1):
            t = t_start + (t_end - t_start) * (k / float(steps))
            c = eval_arc(p0, p1, apex_z, t)
            c2 = eval_arc(p0, p1, apex_z, min(1.0, t + 0.015))
            tang = c2 - c
            if tang.length < 1e-5:
                tang = Vector((0, 0, -1))
            q = tang.normalized().to_track_quat("Z", "Y").to_matrix()
            rad = r0 * (1 - t) + r1 * t
            rings.append([bm.verts.new(c + q @ Vector((rad * math.cos((s / sides) * math.tau), rad * math.sin((s / sides) * math.tau), 0.0))) for s in range(sides)])
        for j in range(len(rings) - 1):
            for s in range(sides):
                s2 = (s + 1) % sides
                f = bm.faces.new((rings[j][s], rings[j][s2], rings[j + 1][s2], rings[j + 1][s]))
                f.smooth = True

    def add_droplet(center, rad):
        res = bmesh.ops.create_icosphere(bm, subdivisions=1, radius=rad)
        for v in res["verts"]:
            v.co.z *= 1.65
            v.co += center

    def add_broken_stream(p0, p1, apex_z, r_thin=0.0055, seed=0):
        # First continuous narrow jet (0..0.38), then breaking into thin filaments & falling droplets.
        add_seg_filament(p0, p1, apex_z, 0.0, 0.36, r_thin, r_thin * 1.15, steps=5)
        add_seg_filament(p0, p1, apex_z, 0.42, 0.62, r_thin * 0.95, r_thin * 1.25, steps=3)
        add_seg_filament(p0, p1, apex_z, 0.69, 0.84, r_thin * 0.85, r_thin * 1.15, steps=2)
        for k in range(7):
            td = 0.38 + k * 0.095 + (_hash2(k, seed, 3) - 0.5) * 0.03
            if td <= 0.99:
                c = eval_arc(p0, p1, apex_z, td)
                jitter = Vector(((_hash2(k, seed, 7) - 0.5) * 0.035, (_hash2(k, seed, 11) - 0.5) * 0.035, 0.0))
                add_droplet(c + jitter, r_thin * (1.2 + 0.7 * _hash2(k, seed, 19)))

    # 1. 2 slender arching mouth jets from the 2 front standing lions outward (originating cleanly at lion mouths.)
    add_broken_stream((0.76, -2.02, 2.56), (1.95, -2.84, 0.85), 2.74, r_thin=0.0055, seed=1)
    add_broken_stream((0.76, 2.02, 2.56), (1.95, 2.84, 0.85), 2.74, r_thin=0.0055, seed=2)
    # 2. 2 slender inward mouth arcs from the 2 front corner seated lions (facing inward now.)
    add_broken_stream((3.04, -2.62, 2.26), (2.25, -1.85, 0.85), 2.36, r_thin=0.005, seed=3)
    add_broken_stream((3.04, 2.62, 2.26), (2.25, 1.85, 0.85), 2.36, r_thin=0.005, seed=4)
    # 3. 2 rear corner lion mouth arcs
    add_broken_stream((-3.04, -2.62, 2.26), (-2.25, -1.85, 0.85), 2.36, r_thin=0.005, seed=5)
    add_broken_stream((-3.04, 2.62, 2.26), (-2.25, 1.85, 0.85), 2.36, r_thin=0.005, seed=6)

    # 4. ONLY 8 ultra-thin delicate dripping streams from Upper Bowl rim (z=5.48 -> 2.52)
    for i in range(8):
        a = (i / 8.0) * math.tau + 0.22
        ca, sa = math.cos(a), math.sin(a)
        add_broken_stream((1.38 * ca, 1.38 * sa, 5.46), (1.54 * ca, 1.54 * sa, 2.52), 5.48, r_thin=0.0045, seed=20 + i)

    # 5. ONLY 8 ultra-thin delicate dripping streams from Lower Bowl rim (z=2.48 -> 0.72)
    for i in range(8):
        a = (i / 8.0) * math.tau + 0.35
        ca, sa = math.cos(a), math.sin(a)
        add_broken_stream((1.68 * ca, 1.68 * sa, 2.48), (2.10 * ca, 2.10 * sa, 0.72), 2.50, r_thin=0.0055, seed=40 + i)

    bm.normal_update()
    me = bpy.data.meshes.new("Fountain_BrokenWaterStreams")
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new("Fountain_BrokenWaterStreams", me)
    obj.data.materials.append(water_mat)
    col.objects.link(obj)
    return obj


def build_fountain_lod(lod_name, src_lod):
    clear_scene()
    col = bpy.context.scene.collection

    norm_img = make_stone_normal_image()
    stone_dry = make_stone_mat("Fountain_LightTravertine", norm_img, bowl_wet=False)
    stone_bowl_wet = make_stone_mat("Fountain_BowlWetBrown", norm_img, bowl_wet=True)
    water_mat = make_delicate_water_mat()

    # Import g20-models source ONLY to extract the 3 high-detail museum-scanned assets (seated lion, standing lion, orb) + 2 scalloped bowls.
    src_path = os.path.join(SRC_DIR, f"lion-fountain-{src_lod}.glb")
    bpy.ops.import_scene.gltf(filepath=src_path)

    seated_me = bpy.data.objects["Outer_SeatedLion_0"].data.copy()
    standing_me = bpy.data.objects["Inner_HeroicLion_0"].data.copy()
    sphere_me = bpy.data.objects["InnerLion_Sphere_0"].data.copy()

    # Keep ONLY Lower_ScallopedBowl, LowerBowl_Water, Upper_ScallopedBowl, UpperBowl_Water, Basin_WaterSurface
    keep_exact = {"Lower_ScallopedBowl", "LowerBowl_Water", "Upper_ScallopedBowl", "UpperBowl_Water", "Basin_WaterSurface"}
    for o in list(bpy.data.objects):
        if o.name not in keep_exact:
            bpy.data.objects.remove(o, do_unlink=True)

    # Adjust Basin_WaterSurface to fit cleanly inside our square inner wall ([-3.06, +3.06], z=0.72)
    bw = bpy.data.objects.get("Basin_WaterSurface")
    if bw:
        bm_w = bmesh.new()
        bmesh.ops.create_grid(bm_w, x_segments=8, y_segments=8, size=3.06)
        for v in bm_w.verts:
            v.co.z = 0.72 + 0.006 * math.sin(v.co.x * 4.0) * math.cos(v.co.y * 4.0)
        bm_w.normal_update()
        bm_w.to_mesh(bw.data)
        bm_w.free()
        bw.location = (0.0, 0.0, 0.0)
        bw.scale = (1.0, 1.0, 1.0)

    # Lift Upper_ScallopedBowl & UpperBowl_Water cleanly (+1.14m) atop our taller slimmer column -> z=5.20..5.80m.
    for name in ("Upper_ScallopedBowl", "UpperBowl_Water"):
        uo = bpy.data.objects.get(name)
        if uo:
            uo.location.z += 1.14

    # Apply wet brown water-stained stone ONLY to Lower_ScallopedBowl and Upper_ScallopedBowl.
    for bname in ("Lower_ScallopedBowl", "Upper_ScallopedBowl"):
        bo = bpy.data.objects.get(bname)
        if bo:
            bo.data.materials.clear()
            bo.data.materials.append(stone_bowl_wet)
            bake_stone_weathering(bo, uv_scale=0.72, brown_under=0.92, groove_dark=0.58)
            for p in bo.data.polygons:
                p.use_smooth = True

    # Build shared British Museum lion mask once
    mask_mesh = build_lion_mask_mesh(stone_dry, lod_name)

    # Put the parts together.
    add_square_basin_wall_and_reliefs(col, stone_dry, stone_bowl_wet, mask_mesh, lod_name)
    add_slim_tall_carved_column(col, stone_bowl_wet, mask_mesh, lod_name)
    add_photo_exact_lions(col, seated_me, standing_me, sphere_me, stone_dry)
    add_top_seated_couple(col, stone_dry, lod_name, bowl_top_z=5.66)
    add_delicate_broken_water_streams(col, water_mat)

    out_path = os.path.join(OUT_DIR, f"doral-lion-fountain-{lod_name}.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_materials="EXPORT",
        export_yup=True,
        export_apply=False,
    )
    mb = os.path.getsize(out_path) / (1024 * 1024)
    tris = sum(len(o.data.polygons) for o in bpy.data.objects if o.type == "MESH")
    print(f"[build_lion_fountain] {lod_name}: {mb:.2f} MB ({tris} polys) -> {out_path}")


def main():
    for lod_name, src_lod in (("near", "near"), ("mid", "middle"), ("far", "far")):
        build_fountain_lod(lod_name, src_lod)


if __name__ == "__main__":
    main()
