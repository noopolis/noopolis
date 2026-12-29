"""Cycles Metal GPU dual-GI lightmap baker with 1024+ samples, OIDN Albedo+Normal denoising, and path-traced reference render."""
import math
import os
import bpy
import numpy as np
from mathutils import Vector

from station_bar_light import pack_bars

_SKIP_LM_TOKENS = (
    "glass", "led", "bulb", "lamp_glow", "tube_glow", "signwhite",
    "__lm", "daylightglass", "yellowgable", "headlight",
)


def _is_lm_target(obj: bpy.types.Object) -> bool:
    if obj.type != "MESH" or not obj.data.polygons:
        return False
    mat = obj.data.materials[0] if obj.data.materials else None
    if mat is None:
        return False
    low = mat.name.lower()
    return not any(tok in low for tok in _SKIP_LM_TOKENS)


def _add_carrier_quad(col: bpy.types.Collection, name: str, img: bpy.types.Image) -> bpy.types.Object:
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([(0, 0, -50), (0.01, 0, -50), (0.01, 0.01, -50), (0, 0.01, -50)], [], [(0, 1, 2, 3)])
    uv = mesh.uv_layers.new(name="UVMap")
    for lp, co in zip(mesh.loops, [(0, 0), (1, 0), (1, 1), (0, 1)]):
        uv.data[lp.index].uv = co
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    col.objects.link(obj)
    return obj


def _set_neutral_warm_sky(strength: float, tint: tuple[float, float, float] = (1.0, 0.985, 0.965)) -> None:
    scene = bpy.context.scene
    world = scene.world or bpy.data.worlds.new("StationBakeWorld")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    bg = nt.nodes.new("ShaderNodeBackground")
    out = nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])
    if strength <= 0.001:
        bg.inputs["Color"].default_value = (0.0, 0.0, 0.0, 1.0)
        bg.inputs["Strength"].default_value = 0.0
    else:
        bg.inputs["Color"].default_value = (*tint, 1.0)
        bg.inputs["Strength"].default_value = strength


def _configure_cycles_gpu(scene: bpy.types.Scene) -> None:
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.refresh_devices()
    used_gpu = False
    for d in prefs.devices:
        d.use = (d.type == "METAL")
        if d.use:
            used_gpu = True
    scene.cycles.device = "GPU" if used_gpu else "CPU"
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    scene.cycles.denoising_input_passes = "RGB_ALBEDO_NORMAL"
    scene.cycles.sample_clamp_indirect = 8.0
    scene.cycles.max_bounces = 4
    scene.cycles.diffuse_bounces = 3
    scene.cycles.glossy_bounces = 1
    scene.cycles.transparent_max_bounces = 4


def _oidn_denoise_lightmap(
    raw_img: bpy.types.Image,
    albedo_img: bpy.types.Image,
    normal_img: bpy.types.Image,
    out_png: str,
    res: int,
) -> bpy.types.Image:
    """Runs Blender 5.3 OpenImageDenoise (HDR + Albedo + Normal guide passes) on a baked float lightmap."""
    tmp_scene = bpy.data.scenes.new("TmpDenoiseScene")
    try:
        tmp_scene.render.engine = "CYCLES"
        tmp_scene.cycles.samples = 1
        tmp_scene.render.resolution_x = res
        tmp_scene.render.resolution_y = res
        tmp_scene.render.resolution_percentage = 100
        tmp_scene.render.use_compositing = True
        tmp_scene.view_settings.view_transform = "Standard"
        tmp_scene.view_settings.look = "None"
        tmp_scene.view_settings.exposure = 0.0
        tmp_scene.render.image_settings.file_format = "PNG"
        tmp_scene.render.image_settings.color_mode = "RGB"
        tmp_scene.render.image_settings.color_depth = "8"
        tmp_scene.render.filepath = out_png

        ng = bpy.data.node_groups.new("BakeOidnTree", "CompositorNodeTree")
        tmp_scene.compositing_node_group = ng
        ng.interface.new_socket(name="Image", in_out="OUTPUT", socket_type="NodeSocketColor")

        n_raw = ng.nodes.new("CompositorNodeImage")
        n_raw.image = raw_img
        n_alb = ng.nodes.new("CompositorNodeImage")
        n_alb.image = albedo_img
        n_nrm = ng.nodes.new("CompositorNodeImage")
        n_nrm.image = normal_img

        # Remap baked [0..1] object-space normals to [-1..1] expected by OpenImageDenoise
        n_map = ng.nodes.new("ShaderNodeVectorMath")
        n_map.operation = "MULTIPLY_ADD"
        n_map.inputs[1].default_value = (2.0, 2.0, 2.0)
        n_map.inputs[2].default_value = (-1.0, -1.0, -1.0)

        n_den = ng.nodes.new("CompositorNodeDenoise")
        n_den.inputs["HDR"].default_value = True
        n_out = ng.nodes.new("NodeGroupOutput")

        ng.links.new(n_raw.outputs["Image"], n_den.inputs["Image"])
        ng.links.new(n_alb.outputs["Image"], n_den.inputs["Albedo"])
        ng.links.new(n_nrm.outputs["Image"], n_map.inputs[0])
        ng.links.new(n_map.outputs["Vector"], n_den.inputs["Normal"])
        ng.links.new(n_den.outputs["Image"], n_out.inputs["Image"])

        bpy.ops.render.render(write_still=True, scene=tmp_scene.name)
        bpy.data.node_groups.remove(ng)
    finally:
        bpy.data.scenes.remove(tmp_scene)

    loaded = bpy.data.images.load(out_png, check_existing=False)
    try:
        loaded.colorspace_settings.name = "sRGB"
    except Exception:
        pass
    loaded.pack()
    return loaded


def render_pathtraced_reference(
    cam_pos: tuple[float, float, float],
    cam_target: tuple[float, float, float],
    fov_deg: float,
    out_png: str,
    lamp_specs: list[dict],
    sky_strength: float = 1.55,
    sky_tint: tuple[float, float, float] = (1.0, 0.99, 0.975),
    samples: int = 256,
    width: int = 1280,
    height: int = 960,
) -> None:
    """Renders a path-traced Cycles reference image (with OIDN Albedo+Normal denoising) from the exact station camera."""
    scene = bpy.context.scene
    _configure_cycles_gpu(scene)
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "None"
    scene.view_settings.exposure = 0.0
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = out_png
    _set_neutral_warm_sky(sky_strength, sky_tint)

    cam_data = bpy.data.cameras.new("RefCam")
    cam_data.lens_unit = "FOV"
    cam_data.sensor_fit = "VERTICAL"
    cam_data.angle = math.radians(fov_deg)
    cam_obj = bpy.data.objects.new("RefCam", cam_data)
    scene.collection.objects.link(cam_obj)
    cam_obj.location = Vector(cam_pos)
    direction = Vector(cam_target) - Vector(cam_pos)
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam_obj

    tmp_lamps = _lamp_collection("TmpRefLamps", lamp_specs)

    os.makedirs(os.path.dirname(out_png), exist_ok=True)
    bpy.ops.render.render(write_still=True)

    scene.camera = None
    bpy.data.objects.remove(cam_obj, do_unlink=True)
    bpy.data.cameras.remove(cam_data)
    for lo in list(tmp_lamps.objects):
        bpy.data.objects.remove(lo, do_unlink=True)
    bpy.data.collections.remove(tmp_lamps)


def _lamp_collection(name: str, specs: list[dict]) -> bpy.types.Collection:
    """Stands the lamps of `specs` in the scene, in a collection of their own."""
    lamp_col = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(lamp_col)
    for idx, spec in enumerate(specs):
        ltype = spec.get("type", "AREA")
        ld = bpy.data.lights.new(f"{name}_{idx}", type=ltype)
        ld.energy, ld.color = float(spec["energy"]), tuple(spec["color"])
        if ltype == "AREA":
            ld.shape = "RECTANGLE"
            ld.size, ld.size_y = float(spec.get("sx", 1.0)), float(spec.get("sy", 1.0))
        elif ltype == "POINT":
            ld.shadow_soft_size = float(spec.get("radius", 0.25))
        lo = bpy.data.objects.new(f"{name}_{idx}", ld)
        lo.location = Vector(spec["pos"])
        lo.rotation_euler = tuple(spec.get("rot", (0.0, 0.0, 0.0)))
        lamp_col.objects.link(lo)
    return lamp_col


def bake_station_dual_lightmaps(
    col: bpy.types.Collection,
    glass_mats: list[bpy.types.Material],
    lamp_specs: list[dict],
    out_dir: str,
    prefix: str,
    res: int = 2048,
    sky_strength: float = 1.65,
    sky_tint: tuple[float, float, float] = (1.0, 0.99, 0.975),
    samples: int = 1024,
    night_sky_strength: float = 0.16,
    night_sky_tint: tuple[float, float, float] = (0.76, 0.82, 0.96),
    lift: tuple[float, float] = (0.0, 0.0),
    day_lamps: tuple[list[dict], float] | None = None,
) -> tuple[bpy.types.Image, bpy.types.Image]:
    """Bakes 1024+ sample Cycles Metal GPU dual GI lightmaps onto UVMap_Light and denoises via OIDN (Albedo+Normal).

    `lift` (sky, lamps) brings shadows up the way a camera does: light x is stored as 1 - exp(-lift * x). 0 keeps it.
    `day_lamps` are the lamps that burn by day and their share beside the sky. With them the sky picture holds the whole
    light of the day, at half its strength, and `lamp_specs` light the hall after dark only.
    """
    os.makedirs(out_dir, exist_ok=True)
    targets = [o for o in col.objects if _is_lm_target(o)]
    if not targets:
        raise RuntimeError(f"No lightmap targets in {col.name}")

    bpy.ops.object.select_all(action="DESELECT")
    for o in targets:
        mesh = o.data
        if not mesh.uv_layers:
            mesh.uv_layers.new(name="UVMap")
        lm_uv = mesh.uv_layers.get("UVMap_Light") or mesh.uv_layers.new(name="UVMap_Light")
        mesh.uv_layers.active = lm_uv
        o.select_set("bars" not in o)
    bars = [o for o in targets if "bars" in o]
    others = [o for o in targets if "bars" not in o]
    bpy.context.view_layer.objects.active = others[0]
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66.0), island_margin=0.001, area_weight=1.0, correct_aspect=True)
    bpy.ops.object.mode_set(mode="OBJECT")
    pack_bars(bars, others, res)

    scene = bpy.context.scene
    _configure_cycles_gpu(scene)
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.022
    scene.render.bake.margin = 10
    scene.render.bake.margin_type = "EXTEND"

    # Hide skylight glass objects during GI bake so overcast skylight pours cleanly through the roof
    hidden_glass = []
    for o in col.objects:
        if o.type == "MESH" and o.data.materials and any(m in glass_mats for m in o.data.materials):
            hidden_glass.append((o, o.hide_render))
            o.hide_render = True

    lamp_col, day_col = _lamp_collection("TmpBakeLamps", lamp_specs), _lamp_collection("TmpBakeDayLamps", day_lamps[0] if day_lamps else [])

    # Duplicate and join all lightmap targets into one temporary mesh so Cycles uploads BVH and dilates margins
    # once per pass instead of once per object (exact same geometry, materials, and UVMap_Light atlas, ~10x faster).
    dup_objs = []
    orig_hide = []
    for o in targets:
        orig_hide.append((o, o.hide_render))
        dup = o.copy()
        dup.data = o.data.copy()
        col.objects.link(dup)
        dup_objs.append(dup)
        o.hide_render = True
    bpy.ops.object.select_all(action="DESELECT")
    for dup in dup_objs:
        dup.select_set(True)
    bpy.context.view_layer.objects.active = dup_objs[0]
    if len(dup_objs) > 1:
        bpy.ops.object.join()
    bake_obj = bpy.context.view_layer.objects.active
    lm_idx = bake_obj.data.uv_layers.find("UVMap_Light")
    if lm_idx >= 0:
        bake_obj.data.uv_layers.active_index = lm_idx
        bake_obj.data.uv_layers[lm_idx].active_render = True

    def _bake_raw(
        img_name: str, bake_type: str, pass_filter: set[str], n_samples: int,
        sky_val: float, lamps: bpy.types.Collection | None, tint: tuple[float, float, float] = sky_tint,
    ) -> bpy.types.Image:
        img = bpy.data.images.new(img_name, width=res, height=res, alpha=False, float_buffer=True)
        try:
            img.colorspace_settings.name = "Non-Color" if bake_type == "NORMAL" else "Linear Rec.709"
        except Exception:
            pass
        scene.cycles.samples = n_samples
        scene.cycles.use_denoising = False
        _set_neutral_warm_sky(sky_val, tint)
        for lights in (lamp_col, day_col):
            lights.hide_render = lights is not lamps

        tmp_nodes = []
        seen = set()
        for mat in bake_obj.data.materials:
            if mat and mat.use_nodes and mat not in seen:
                seen.add(mat)
                nt = mat.node_tree
                node = nt.nodes.new("ShaderNodeTexImage")
                node.image = img
                nt.nodes.active = node
                tmp_nodes.append((nt, node))

        bpy.ops.object.select_all(action="DESELECT")
        bake_obj.select_set(True)
        bpy.context.view_layer.objects.active = bake_obj
        if bake_type == "NORMAL":
            scene.render.bake.normal_space = "OBJECT"
            bpy.ops.object.bake(type="NORMAL", use_clear=True, margin=10)
        else:
            bpy.ops.object.bake(type="DIFFUSE", pass_filter=pass_filter, use_clear=True, margin=10)

        for nt, node in tmp_nodes:
            nt.nodes.remove(node)
        print(f"Baked {img_name} ({n_samples} samples, joined {len(targets)} meshes)", flush=True)
        return img

    albedo_img = _bake_raw(f"{prefix}_LmAlbedo", "DIFFUSE", {"COLOR"}, 4, 0.0, None)
    normal_img = _bake_raw(f"{prefix}_LmNormal", "NORMAL", set(), 4, 0.0, None)
    sky_raw = _bake_raw(f"{prefix}_LmSkyRaw", "DIFFUSE", {"DIRECT", "INDIRECT"}, samples, sky_strength, None, sky_tint)
    lamp_raw = _bake_raw(f"{prefix}_LmLampRaw", "DIFFUSE", {"DIRECT", "INDIRECT"}, samples, night_sky_strength, lamp_col, night_sky_tint)

    def _light(raw: bpy.types.Image, k: float) -> np.ndarray:
        light = np.empty(len(raw.pixels), dtype=np.float32)
        raw.pixels.foreach_get(light)
        return 1.0 - np.exp(-k * np.maximum(light, 0.0)) if k > 0.0 else light

    raws = [albedo_img, normal_img, sky_raw, lamp_raw]
    sky_light = _light(sky_raw, lift[0])
    if day_lamps:
        day_raw = _bake_raw(f"{prefix}_LmDayRaw", "DIFFUSE", {"DIRECT", "INDIRECT"}, samples, night_sky_strength, day_col, night_sky_tint)
        sky_light = 0.5 * (sky_light + day_lamps[1] * _light(day_raw, lift[1]))
        raws.append(day_raw)
    for raw, light in ((sky_raw, sky_light), (lamp_raw, _light(lamp_raw, lift[1]))):
        raw.pixels.foreach_set(light)
        raw.update()

    bake_mesh = bake_obj.data
    bpy.data.objects.remove(bake_obj, do_unlink=True)
    bpy.data.meshes.remove(bake_mesh, do_unlink=True)
    for o, prev_hide in orig_hide:
        o.hide_render = prev_hide

    img_sky = _oidn_denoise_lightmap(sky_raw, albedo_img, normal_img, os.path.join(out_dir, f"{prefix}_LmSky.png"), res)
    img_lamp = _oidn_denoise_lightmap(lamp_raw, albedo_img, normal_img, os.path.join(out_dir, f"{prefix}_LmLamp.png"), res)

    for raw in raws:
        bpy.data.images.remove(raw)
    for o, prev_hide in hidden_glass:
        o.hide_render = prev_hide
    for o in targets:
        o.data.uv_layers.active_index = 0
    for lights in (lamp_col, day_col):
        for lo in list(lights.objects):
            bpy.data.objects.remove(lo, do_unlink=True)
        bpy.data.collections.remove(lights)

    _add_carrier_quad(col, "__LmSky", img_sky)
    _add_carrier_quad(col, "__LmLampNight" if day_lamps else "__LmLamp", img_lamp)
    return img_sky, img_lamp
