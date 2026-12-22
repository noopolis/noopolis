"""Cycles Metal GPU setup, OIDN (Albedo+Normal) lightmap denoiser, and site/hall reflection panorama baker."""
import math
import os
import bpy
from mathutils import Vector

LM_RANGE = 4.0
ENV_RANGE = 4.0


def add_carrier_quad(col: bpy.types.Collection, name: str, img: bpy.types.Image) -> bpy.types.Object:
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


def set_world_sky(strength: float, sun_disc: bool = True) -> None:
    scene = bpy.context.scene
    world = scene.world or bpy.data.worlds.new("BakeWorld")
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
        sky = nt.nodes.new("ShaderNodeTexSky")
        sky.sky_type = "MULTIPLE_SCATTERING"
        sky.sun_disc = sun_disc
        sky.sun_elevation = math.radians(40.0)
        sky.sun_rotation = math.radians(-38.0)
        sky.air_density = 1.15
        nt.links.new(sky.outputs["Color"], bg.inputs["Color"])
        bg.inputs["Strength"].default_value = strength


def area_light(col: bpy.types.Collection, name: str, pos: tuple[float, float, float], sx: float, sy: float, energy: float, rgb: tuple[float, float, float], rot_x: float = 0.0, rot_y: float = 0.0) -> None:
    ld = bpy.data.lights.new(name, type="AREA")
    ld.shape = "RECTANGLE"
    ld.size, ld.size_y = sx, sy
    ld.energy = energy
    ld.color = rgb
    lo = bpy.data.objects.new(name, ld)
    lo.location = Vector(pos)
    lo.rotation_euler = (rot_x, rot_y, 0.0)
    col.objects.link(lo)


def setup_cycles_gpu(samples: int) -> None:
    scene = bpy.context.scene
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
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.02
    scene.cycles.adaptive_min_samples = min(64, samples)
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    scene.cycles.denoising_input_passes = "RGB_ALBEDO_NORMAL"
    scene.cycles.sample_clamp_indirect = 8.0
    scene.cycles.max_bounces = 6
    scene.cycles.diffuse_bounces = 4
    scene.cycles.glossy_bounces = 1
    scene.cycles.transparent_max_bounces = 6
    scene.render.bake.margin = 10
    scene.render.bake.margin_type = "EXTEND"


def unwrap_lightmap_uv1(targets: list[bpy.types.Object], island_margin: float = 0.004) -> list[bpy.types.Object]:
    """Joins lightmap targets into one multi-material mesh (1 GPU kernel per pass!) and packs UVMap_Light."""
    bpy.ops.object.select_all(action="DESELECT")
    for o in targets:
        mesh = o.data
        if not mesh.uv_layers:
            mesh.uv_layers.new(name="UVMap")
        lm_uv = mesh.uv_layers.get("UVMap_Light") or mesh.uv_layers.new(name="UVMap_Light")
        mesh.uv_layers.active = lm_uv
        mesh.uv_layers.active_index = 1
        o.select_set(True)
    bpy.context.view_layer.objects.active = targets[0]
    if len(targets) > 1:
        bpy.ops.object.join()
    joined = bpy.context.view_layer.objects.active
    joined.data.uv_layers.active_index = 1
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66.0), island_margin=island_margin, area_weight=1.0, correct_aspect=True)
    bpy.ops.object.mode_set(mode="OBJECT")
    return [joined]


def oidn_denoise_lightmap(
    raw_img: bpy.types.Image,
    albedo_img: bpy.types.Image,
    normal_img: bpy.types.Image,
    out_png: str,
    res: int,
    img_name: str,
) -> bpy.types.Image:
    """Runs OpenImageDenoise (HDR + Albedo + Normal guide passes) on a baked float lightmap."""
    tmp_scene = bpy.data.scenes.new("TmpHbfOidn")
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

        ng = bpy.data.node_groups.new("HbfBakeOidnTree", "CompositorNodeTree")
        tmp_scene.compositing_node_group = ng
        ng.interface.new_socket(name="Image", in_out="OUTPUT", socket_type="NodeSocketColor")

        n_raw = ng.nodes.new("CompositorNodeImage")
        n_raw.image = raw_img
        n_alb = ng.nodes.new("CompositorNodeImage")
        n_alb.image = albedo_img
        n_nrm = ng.nodes.new("CompositorNodeImage")
        n_nrm.image = normal_img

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
    loaded.name = img_name
    try:
        loaded.colorspace_settings.name = "sRGB"
    except Exception:
        pass
    loaded.pack()
    print(f"Baked OIDN Cycles GI lightmap: {out_png}", flush=True)
    return loaded


def bake_raw_float(
    targets: list[bpy.types.Object],
    img_name: str,
    res: int,
    bake_type: str,
    pass_filter: set[str],
    samples: int,
) -> bpy.types.Image:
    scene = bpy.context.scene
    img = bpy.data.images.new(img_name, width=res, height=res, alpha=False, float_buffer=True)
    try:
        img.colorspace_settings.name = "Non-Color" if bake_type == "NORMAL" else "Linear Rec.709"
    except Exception:
        pass
    scene.cycles.samples = samples
    scene.cycles.use_denoising = False

    temp_nodes: list[tuple[bpy.types.NodeTree, bpy.types.Node]] = []
    seen_mats: set[bpy.types.Material] = set()
    for o in targets:
        for mat in o.data.materials:
            if mat and mat.use_nodes and mat not in seen_mats:
                seen_mats.add(mat)
                nt = mat.node_tree
                node = nt.nodes.new("ShaderNodeTexImage")
                node.image = img
                nt.nodes.active = node
                temp_nodes.append((nt, node))

    bpy.ops.object.select_all(action="DESELECT")
    for o in targets:
        o.data.uv_layers.active_index = 1
        o.select_set(True)
    bpy.context.view_layer.objects.active = targets[0]
    if bake_type == "NORMAL":
        scene.render.bake.normal_space = "OBJECT"
        bpy.ops.object.bake(type="NORMAL", use_clear=True, margin=10)
    else:
        bpy.ops.object.bake(type="DIFFUSE", pass_filter=pass_filter, use_clear=True, margin=10)

    for nt, node in temp_nodes:
        nt.nodes.remove(node)
    return img


def bake_site_envmaps(
    cols: dict[str, bpy.types.Collection],
    mats: dict[str, bpy.types.Material],
    out_dir: str,
    add_hall_lamps,
    phone: bool = False,
) -> None:
    """Renders 512x256 linear-encoded (exposure -2.0 = 4x headroom) Cycles reflection probes at Berlin Hbf."""
    os.makedirs(out_dir, exist_ok=True)
    scene = bpy.context.scene
    setup_cycles_gpu(24 if phone else 48)
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 256 if phone else 512
    scene.render.resolution_y = 128 if phone else 256
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "Standard"
    try:
        scene.view_settings.look = "None"
    except Exception:
        pass
    scene.view_settings.exposure = -2.0

    cam_d = bpy.data.cameras.new("EnvCam")
    cam_d.type = "PANO"
    cam_d.panorama_type = "EQUIRECTANGULAR"
    cam_d.clip_start = 0.2
    cam_d.clip_end = 1000.0
    cam_o = bpy.data.objects.new("EnvCam", cam_d)
    scene.collection.objects.link(cam_o)
    scene.camera = cam_o

    ctx_col = bpy.data.collections.new("EnvCityCtx")
    scene.collection.children.link(ctx_col)
    from hbf_mesh import MeshBucket
    cb = MeshBucket(ctx_col, mats)
    cb.box("plaza_granite", Vector((0.0, 0.0, -0.2)), (800.0, 800.0, 0.3))
    city_blocks = [
        # South of the square: a tall house to the south west, low ones and open sky to the south; north: the street front
        (-97, -152, 33, 78, 34), (-14, -205, 16, 60, 28), (60, -200, 15, 56, 28), (120, -170, 20, 42, 28),
        (-150, -100, 24, 44, 32), (150, -84, 24, 46, 32), (-85, 175, 30, 48, 32), (-10, 190, 20, 60, 28), (80, 175, 34, 46, 32),
    ]
    for bx, by, bh, bw, bd in city_blocks:
        cb.box("concrete_smooth", Vector((bx, by, bh * 0.5)), (bw, bd, bh))
        for wz in range(4, int(bh) - 1, 4):
            cb.box("steel_dark", Vector((bx, by, float(wz))), (bw + 0.4, bd + 0.4, 2.2))
    for tx, ty in [(-32, -120), (-14, -124), (12, -126), (30, -120), (-48, -132), (46, -130)]:
        cb.cylinder("wood_bench", Vector((tx, ty, 2.2)), 0.22, 0.16, 4.4, 6)
        cb.cylinder("plant_green", Vector((tx, ty, 6.2)), 3.2, 1.4, 5.2, 8)
    cb.finalize("EnvCtx", uv_tile_m=4.0)

    # What the outer glass mirrors: sky and city only, the station itself is not in its own picture
    for c in cols.values():
        c.hide_render = True
    set_world_sky(0.56, sun_disc=False)
    cam_o.location = Vector((0.0, -80.0, 6.0))
    cam_o.rotation_euler = (math.pi * 0.5, 0.0, 0.0)
    site_path = os.path.join(out_dir, f"HbfEnvSite_{scene.render.resolution_x}.png")
    scene.render.filepath = site_path
    bpy.ops.render.render(write_still=True)
    site_img = bpy.data.images.load(site_path, check_existing=False)
    site_img.name = "HbfEnvSite"
    site_img.pack()
    add_carrier_quad(cols["Hbf_Exterior"], "__HbfEnvSite", site_img)

    for name, c in cols.items():
        c.hide_render = name == "Hbf_Tiefbahnhof"
    lc = bpy.data.collections.new("EnvHallLamps")
    scene.collection.children.link(lc)
    add_hall_lamps(lc, 1.0)
    cam_o.location = Vector((0.0, -9.0, 2.6))
    cam_o.rotation_euler = (math.pi * 0.5, 0.0, 0.0)
    hall_path = os.path.join(out_dir, f"HbfEnvHall_{scene.render.resolution_x}.png")
    scene.render.filepath = hall_path
    bpy.ops.render.render(write_still=True)
    hall_img = bpy.data.images.load(hall_path, check_existing=False)
    hall_img.name = "HbfEnvHall"
    hall_img.pack()
    add_carrier_quad(cols["Hbf_MainHall"], "__HbfEnvHall", hall_img)

    for tmp in (ctx_col, lc):
        for o in list(tmp.objects):
            bpy.data.objects.remove(o, do_unlink=True)
        bpy.data.collections.remove(tmp)
    bpy.data.objects.remove(cam_o, do_unlink=True)
    cols["Hbf_Tiefbahnhof"].hide_render = False
    print("Baked site & hall Cycles reflection panoramas:", site_path, hall_path)
