"""Shared Blender Cycles, PBR material, GLB export and comparison helpers for Doral nature."""
import glob
import json
import math
import os
import bpy
import numpy as np


def reset_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def setup_cycles(samples: int = 64, width: int = 960, height: int = 720) -> bpy.types.Scene:
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    use_gpu = False
    for dev in prefs.devices:
        dev.use = dev.type == "METAL"
        if dev.use:
            use_gpu = True
    scene.cycles.device = "GPU" if use_gpu else "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.02
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 8
    scene.cycles.diffuse_bounces = 4
    scene.cycles.glossy_bounces = 4
    scene.cycles.transmission_bounces = 6
    scene.cycles.transparent_max_bounces = 48
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except TypeError:
        pass
    scene.view_settings.exposure = 0.0
    return scene


def setup_miami_sky(
    hdri_path: str,
    sun_elev_deg: float = 34.0,
    sun_azim_deg: float = 144.0,
    sun_energy: float = 5.5,
    hdri_strength: float = 1.1,
    hdri_rot_deg: float = 0.0,
) -> bpy.types.Object:
    scene = bpy.context.scene
    world = bpy.data.worlds.new("MiamiDecWorld")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Strength"].default_value = hdri_strength
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

    if hdri_path and os.path.exists(hdri_path):
        tc = nt.nodes.new("ShaderNodeTexCoord")
        mp = nt.nodes.new("ShaderNodeMapping")
        mp.inputs["Rotation"].default_value = (0.0, 0.0, math.radians(hdri_rot_deg))
        env = nt.nodes.new("ShaderNodeTexEnvironment")
        env.image = bpy.data.images.load(hdri_path, check_existing=True)
        nt.links.new(tc.outputs["Generated"], mp.inputs["Vector"])
        nt.links.new(mp.outputs["Vector"], env.inputs["Vector"])
        nt.links.new(env.outputs["Color"], bg.inputs["Color"])
    else:
        sky = nt.nodes.new("ShaderNodeTexSky")
        sky.sky_type = "NISHITA"
        sky.sun_elevation = math.radians(sun_elev_deg)
        sky.sun_rotation = math.radians(sun_azim_deg)
        sky.altitude = 3.0
        sky.air_density = 1.15
        sky.dust_density = 1.35
        nt.links.new(sky.outputs["Color"], bg.inputs["Color"])

    # Remove any previous MiamiDecSun so day -> dusk lighting switches cleanly.
    for old in list(bpy.data.objects):
        if old.type == "LIGHT" and old.name.startswith("MiamiDecSun"):
            bpy.data.objects.remove(old, do_unlink=True)
    sun_data = bpy.data.lights.new("MiamiDecSun", type="SUN")
    sun_data.energy = sun_energy
    sun_data.angle = math.radians(0.55)
    sun_data.color = (1.0, 0.96, 0.90)
    sun_obj = bpy.data.objects.new("MiamiDecSun", sun_data)
    scene.collection.objects.link(sun_obj)
    # Exact direction to sun in Blender (+X East, +Y North, +Z Up): sun rays shine along -dir_to_sun.
    from mathutils import Vector
    elev = math.radians(sun_elev_deg)
    azim = math.radians(sun_azim_deg)
    dir_to_sun = Vector((math.cos(elev) * math.sin(azim), math.cos(elev) * math.cos(azim), math.sin(elev)))
    sun_obj.rotation_euler = (-dir_to_sun).to_track_quat("-Z", "Y").to_euler()
    return sun_obj


def find_map(folder: str, patterns: tuple[str, ...]) -> str | None:
    if not os.path.isdir(folder):
        return None
    for pat in patterns:
        hits = sorted(glob.glob(os.path.join(folder, pat)))
        if hits:
            return hits[0]
    return None


def make_pbr_material(
    name: str,
    tex_folder: str,
    uv_scale: tuple[float, float] = (1.0, 1.0),
    tint: tuple[float, float, float] = (1.0, 1.0, 1.0),
    rough_bias: float = 0.0,
    rough_scale: float = 1.0,
    normal_strength: float = 1.0,
    macro_variation: float = 0.12,
    macro_scale: float = 0.25,
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (uv_scale[0], uv_scale[1], 1.0)
    nt.links.new(tc.outputs["UV"], mp.inputs["Vector"])

    diff_path = find_map(tex_folder, ("*Diffuse*", "*Color*", "*diff*", "*albedo*"))
    rough_path = find_map(tex_folder, ("*Rough*", "*rough*"))
    norm_path = find_map(tex_folder, ("*nor_gl*", "*NormalGL*", "*normal*"))
    ao_path = find_map(tex_folder, ("*AO*", "*AmbientOcclusion*"))

    col_sock = None
    if diff_path:
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = bpy.data.images.load(diff_path, check_existing=True)
        nt.links.new(mp.outputs["Vector"], tex.inputs["Vector"])
        col_sock = tex.outputs["Color"]

    if ao_path and col_sock is not None:
        ao_tex = nt.nodes.new("ShaderNodeTexImage")
        ao_tex.image = bpy.data.images.load(ao_path, check_existing=True)
        ao_tex.image.colorspace_settings.name = "Non-Color"
        nt.links.new(mp.outputs["Vector"], ao_tex.inputs["Vector"])
        mix_ao = nt.nodes.new("ShaderNodeMix")
        mix_ao.data_type = "RGBA"
        mix_ao.blend_type = "MULTIPLY"
        mix_ao.inputs["Factor"].default_value = 0.45
        nt.links.new(col_sock, mix_ao.inputs["A"])
        nt.links.new(ao_tex.outputs["Color"], mix_ao.inputs["B"])
        col_sock = mix_ao.outputs["Result"]

    if col_sock is not None:
        tint_node = nt.nodes.new("ShaderNodeMix")
        tint_node.data_type = "RGBA"
        tint_node.blend_type = "MULTIPLY"
        tint_node.inputs["Factor"].default_value = 1.0
        nt.links.new(col_sock, tint_node.inputs["A"])
        tint_node.inputs["B"].default_value = (tint[0], tint[1], tint[2], 1.0)
        col_sock = tint_node.outputs["Result"]

        if macro_variation > 0.0:
            noise = nt.nodes.new("ShaderNodeTexNoise")
            noise.inputs["Scale"].default_value = macro_scale
            noise.inputs["Detail"].default_value = 4.0
            nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])
            mr = nt.nodes.new("ShaderNodeMapRange")
            mr.inputs["To Min"].default_value = 1.0 - macro_variation
            mr.inputs["To Max"].default_value = 1.0 + macro_variation
            nt.links.new(noise.outputs["Fac"], mr.inputs["Value"])
            var_mix = nt.nodes.new("ShaderNodeMix")
            var_mix.data_type = "RGBA"
            var_mix.blend_type = "MULTIPLY"
            var_mix.inputs["Factor"].default_value = 1.0
            nt.links.new(col_sock, var_mix.inputs["A"])
            nt.links.new(mr.outputs["Result"], var_mix.inputs["B"])
            col_sock = var_mix.outputs["Result"]
        nt.links.new(col_sock, bsdf.inputs["Base Color"])

    if rough_path:
        rtex = nt.nodes.new("ShaderNodeTexImage")
        rtex.image = bpy.data.images.load(rough_path, check_existing=True)
        rtex.image.colorspace_settings.name = "Non-Color"
        nt.links.new(mp.outputs["Vector"], rtex.inputs["Vector"])
        m1 = nt.nodes.new("ShaderNodeMath")
        m1.operation = "MULTIPLY_ADD"
        m1.use_clamp = True
        m1.inputs[1].default_value = rough_scale
        m1.inputs[2].default_value = rough_bias
        nt.links.new(rtex.outputs["Color"], m1.inputs[0])
        nt.links.new(m1.outputs["Value"], bsdf.inputs["Roughness"])

    if norm_path:
        ntex = nt.nodes.new("ShaderNodeTexImage")
        ntex.image = bpy.data.images.load(norm_path, check_existing=True)
        ntex.image.colorspace_settings.name = "Non-Color"
        nt.links.new(mp.outputs["Vector"], ntex.inputs["Vector"])
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nmap.inputs["Strength"].default_value = normal_strength
        nt.links.new(ntex.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


def add_camera(name: str, loc: tuple[float, float, float], target: tuple[float, float, float], lens_mm: float = 38.0) -> bpy.types.Object:
    from mathutils import Vector
    cam_data = bpy.data.cameras.new(name)
    cam_data.lens = lens_mm
    cam_data.clip_start = 0.05
    cam_data.clip_end = 1500.0
    cam = bpy.data.objects.new(name, cam_data)
    bpy.context.scene.collection.objects.link(cam)
    cam.location = Vector(loc)
    direction = Vector(target) - Vector(loc)
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = cam
    return cam


def mesh_tri_count(objs: list[bpy.types.Object]) -> int:
    deps = bpy.context.evaluated_depsgraph_get()
    total = 0
    for obj in objs:
        if obj.type != "MESH":
            continue
        ev = obj.evaluated_get(deps)
        mesh = ev.to_mesh()
        mesh.calc_loop_triangles()
        total += len(mesh.loop_triangles)
        ev.to_mesh_clear()
    return total


def export_glb(objs: list[bpy.types.Object], out_path: str, image_format: str = "WEBP", quality: int = 82) -> int:
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objs:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
        export_image_format=image_format,
        export_image_quality=quality,
    )
    return os.path.getsize(out_path)


def save_side_by_side(photo_path: str, render_path: str, out_path: str, crop_width: int = 640) -> None:
    """Create unlabeled side-by-side comparison (photo left, render right), each crop_width px wide."""
    def load_rgb(path: str) -> np.ndarray:
        img = bpy.data.images.load(path, check_existing=False)
        w, h = img.size[0], img.size[1]
        arr = np.array(img.pixels[:], dtype=np.float32).reshape((h, w, 4))[:, :, :3]
        bpy.data.images.remove(img)
        return arr

    def resize_nn_bilinear(arr: np.ndarray, new_w: int, new_h: int) -> np.ndarray:
        h, w, c = arr.shape
        ys = np.linspace(0, h - 1, new_h)
        xs = np.linspace(0, w - 1, new_w)
        y0 = np.floor(ys).astype(int)
        x0 = np.floor(xs).astype(int)
        y1 = np.minimum(y0 + 1, h - 1)
        x1 = np.minimum(x0 + 1, w - 1)
        wy = (ys - y0)[:, None, None]
        wx = (xs - x0)[None, :, None]
        top = arr[y0][:, x0] * (1 - wx) + arr[y0][:, x1] * wx
        bot = arr[y1][:, x0] * (1 - wx) + arr[y1][:, x1] * wx
        return top * (1 - wy) + bot * wy

    p = load_rgb(photo_path)
    r = load_rgb(render_path)
    target_h = int(round(crop_width * min(p.shape[0] / p.shape[1], r.shape[0] / r.shape[1])))
    # Center-crop each to match aspect ratio crop_width : target_h
    def fit(arr: np.ndarray) -> np.ndarray:
        h, w, _ = arr.shape
        want = crop_width / target_h
        cur = w / h
        if cur > want:
            nw = int(round(h * want))
            x0 = (w - nw) // 2
            arr = arr[:, x0:x0 + nw]
        else:
            nh = int(round(w / want))
            y0 = (h - nh) // 2
            arr = arr[y0:y0 + nh, :]
        return resize_nn_bilinear(arr, crop_width, target_h)

    left = fit(p)
    right = fit(r)
    gap = np.full((target_h, 4, 3), 0.08, dtype=np.float32)
    comp = np.concatenate([left, gap, right], axis=1)
    rgba = np.concatenate([comp, np.ones((target_h, comp.shape[1], 1), dtype=np.float32)], axis=2)

    out_img = bpy.data.images.new("CompareOut", width=comp.shape[1], height=target_h, alpha=False)
    out_img.pixels.foreach_set(np.ascontiguousarray(rgba, dtype=np.float32).ravel())
    out_img.filepath_raw = out_path
    out_img.file_format = "PNG"
    out_img.save()
    bpy.data.images.remove(out_img)


def write_sheet(out_dir: str, name: str, data: dict) -> None:
    os.makedirs(out_dir, exist_ok=True)
    with open(os.path.join(out_dir, "sheet.json"), "w", encoding="utf-8") as fh:
        json.dump(data, fh, indent=2)
    lines = [f"# {name}", ""]
    for k, v in data.items():
        lines.append(f"- **{k}**: {v}")
    with open(os.path.join(out_dir, "sheet.md"), "w", encoding="utf-8") as fh:
        fh.write("\n".join(lines) + "\n")
