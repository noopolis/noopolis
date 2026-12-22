"""Cycles GPU multi-bounce Global Illumination lightmap baker for ALL three Berlin Hbf halls (Main Hall, Upper Stadtbahn, Tiefbahnhof)."""
import math
import os
import bpy
from mathutils import Vector

_SKIP_MAT_TOKENS = (
    "glass", "led", "warmshop", "depboard", "clock", "sign", "sector",
    "poster", "banner", "info", "shop_", "portalheader", "portalletters", "signal", "hmarker",
    "trainpart", "__hbflm", "__hbfupperlm", "__hbftieflm", "__hbfenv", "daylightglass", "daylightframe", "warmamberled",
)


def _is_lightmap_target(obj: bpy.types.Object) -> bool:
    if obj.type != "MESH" or not obj.data.polygons:
        return False
    mat = obj.data.materials[0] if obj.data.materials else None
    if mat is None:
        return False
    low = mat.name.lower()
    return not any(tok in low for tok in _SKIP_MAT_TOKENS)


def _add_carrier_quad(col: bpy.types.Collection, name: str, img: bpy.types.Image) -> bpy.types.Object:
    """Embeds a baked lightmap image cleanly inside the GLB via a tiny named carrier material."""
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([(0, 0, -50), (0.01, 0, -50), (0.01, 0.01, -50), (0, 0.01, -50)], [], [(0, 1, 2, 3)])
    uv = mesh.uv_layers.new(name="UVMap")
    for l, co in zip(mesh.loops, [(0, 0), (1, 0), (1, 1), (0, 1)]):
        uv.data[l.index].uv = co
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


LM_RANGE = 4.0
ENV_RANGE = 4.0


def _set_world_sky(strength: float, sun_disc: bool = True) -> None:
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


def _set_emissive_scale(mats: dict[str, bpy.types.Material], factor: float, saved: dict[str, float]) -> None:
    for key, mat in mats.items():
        if not mat.use_nodes:
            continue
        bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if bsdf is None:
            continue
        inp = bsdf.inputs.get("Emission Strength")
        if inp is None:
            continue
        if key not in saved:
            saved[key] = float(inp.default_value)
        inp.default_value = saved[key] * factor


def _area_light(col: bpy.types.Collection, name: str, pos: tuple[float, float, float], sx: float, sy: float, energy: float, rgb: tuple[float, float, float], rot_y: float = 0.0):
    ld = bpy.data.lights.new(name, type="AREA")
    ld.shape = "RECTANGLE"
    ld.size, ld.size_y = sx, sy
    ld.energy = energy
    ld.color = rgb
    lo = bpy.data.objects.new(name, ld)
    lo.location = Vector(pos)
    lo.rotation_euler = (0.0, rot_y, 0.0)
    col.objects.link(lo)


def _add_hall_bake_lamps(col: bpy.types.Collection, scale: float = 1.0) -> None:
    # Exact match to Cycles ground-truth HallFill area lights (zero extra lamps!)
    for t_l in (-22.0, -8.0, 6.0, 20.0, 34.0):
        _area_light(col, f"LmCeil_{t_l}", (0.0, -t_l, 8.35), 22.0, 10.0, 1450.0 * scale, (0.94, 0.96, 1.0))


def _add_upper_bake_lamps(col: bpy.types.Collection, scale: float = 1.0) -> None:
    # Exact match to Cycles ground-truth HallFill area lights (no artificial 6500 W upper lamps!)
    for t_l in (-22.0, -8.0, 6.0, 20.0, 34.0):
        _area_light(col, f"LmUpperCeil_{t_l}", (0.0, -t_l, 8.35), 22.0, 10.0, 1450.0 * scale, (0.94, 0.96, 1.0))


def _add_tief_bake_lamps(col: bpy.types.Collection, scale: float = 1.0) -> None:
    """Exact match to Cycles ground-truth TiefLED area lights (ZERO sky!)."""
    for ps in (-21.0, -7.0, 7.0, 21.0):
        for tl in (-44.0, -20.0, 4.0, 28.0, 52.0):
            _area_light(col, f"LmTiefDown_{ps}_{tl}", (ps, -tl, 5.85), 8.0, 20.0, 4900.0 * scale, (1.0, 0.96, 0.91))


def _setup_cycles_gpu(samples: int) -> None:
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
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 8
    scene.cycles.diffuse_bounces = 6
    scene.cycles.glossy_bounces = 2
    scene.cycles.transparent_max_bounces = 8
    scene.render.bake.use_pass_direct = True
    scene.render.bake.use_pass_indirect = True
    scene.render.bake.use_pass_color = False
    scene.render.bake.margin = 4
    scene.render.bake.margin_type = "EXTEND"


def _unwrap_lightmap_uv1(targets: list[bpy.types.Object]) -> None:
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
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66.0), island_margin=0.002, area_weight=1.0, correct_aspect=True)
    bpy.ops.object.mode_set(mode="OBJECT")


def _bake_pass(
    targets: list[bpy.types.Object],
    mats: dict[str, bpy.types.Material],
    out_dir: str,
    img_name: str,
    res: int,
    sky_strength: float,
    lamp_col: bpy.types.Collection,
    lamp_on: bool,
    saved_emissive: dict[str, float],
) -> bpy.types.Image:
    img = bpy.data.images.new(img_name, width=res, height=res, alpha=False, float_buffer=False)
    try:
        img.colorspace_settings.name = "sRGB"
    except Exception:
        pass
    _set_world_sky(sky_strength, sun_disc=True)
    lamp_col.hide_render = not lamp_on
    _set_emissive_scale(mats, (1.0 / LM_RANGE) if lamp_on else 0.0, saved_emissive)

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
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"}, use_clear=True, margin=4)

    for nt, node in temp_nodes:
        nt.nodes.remove(node)

    path = os.path.join(out_dir, f"{img_name}_{res}.png")
    img.filepath_raw = path
    img.file_format = "PNG"
    img.save()
    loaded = bpy.data.images.load(path, check_existing=False)
    loaded.name = img_name
    loaded.pack()
    bpy.data.images.remove(img)
    print(f"Baked Cycles GI lightmap: {path}")
    return loaded


def bake_all_hall_lightmaps(
    cols: dict[str, bpy.types.Collection],
    mats: dict[str, bpy.types.Material],
    out_dir: str,
    phone: bool = False,
) -> None:
    """Bakes real Cycles 6-bounce GI lightmaps matching Cycles ground truth 1:1 (scaled by 1/LM_RANGE so irradiance <= 4.0 never clips)."""
    os.makedirs(out_dir, exist_ok=True)
    scene = bpy.context.scene
    saved_emissive: dict[str, float] = {}
    inv_range = 1.0 / LM_RANGE
    sky_baked = 0.52 * inv_range

    def _clear_col(c: bpy.types.Collection) -> None:
        for lo in list(c.objects):
            bpy.data.objects.remove(lo, do_unlink=True)
        bpy.data.collections.remove(c)

    # 1. Hbf_MainHall (1024 desktop / 512 phone: Sky+Sun bounce + Lamp/Shop bounce, exact Cycles GT match!)
    hall_targets = [o for o in cols["Hbf_MainHall"].objects if _is_lightmap_target(o)]
    if hall_targets:
        _unwrap_lightmap_uv1(hall_targets)
        res_h = 512 if phone else 1024
        _setup_cycles_gpu(28 if phone else 44)
        cols["Hbf_Tiefbahnhof"].hide_render = True
        lc = bpy.data.collections.new("BakeLampsHall")
        scene.collection.children.link(lc)
        _add_hall_bake_lamps(lc, inv_range)
        img_sky = _bake_pass(hall_targets, mats, out_dir, "HbfHallLmSky", res_h, sky_baked, lc, False, saved_emissive)
        img_lamp = _bake_pass(hall_targets, mats, out_dir, "HbfHallLmLamp", res_h, 0.0, lc, True, saved_emissive)
        _clear_col(lc)
        for o in hall_targets:
            o.data.uv_layers.active_index = 0
        _add_carrier_quad(cols["Hbf_MainHall"], "__HbfLmSky", img_sky)
        _add_carrier_quad(cols["Hbf_MainHall"], "__HbfLmLamp", img_lamp)

    # 2. Hbf_UpperStadtbahn (512 desktop / 256 phone: Sky+Sun bounce + HallFill bounce, exact Cycles GT match!)
    upper_targets = [o for o in cols["Hbf_UpperStadtbahn"].objects if _is_lightmap_target(o)]
    if upper_targets:
        _unwrap_lightmap_uv1(upper_targets)
        res_u = 256 if phone else 512
        _setup_cycles_gpu(24 if phone else 36)
        cols["Hbf_Tiefbahnhof"].hide_render = True
        lc = bpy.data.collections.new("BakeLampsUpper")
        scene.collection.children.link(lc)
        _add_upper_bake_lamps(lc, inv_range)
        img_usky = _bake_pass(upper_targets, mats, out_dir, "HbfUpperLmSky", res_u, sky_baked, lc, False, saved_emissive)
        img_ulamp = _bake_pass(upper_targets, mats, out_dir, "HbfUpperLmLamp", res_u, 0.0, lc, True, saved_emissive)
        _clear_col(lc)
        for o in upper_targets:
            o.data.uv_layers.active_index = 0
        _add_carrier_quad(cols["Hbf_UpperStadtbahn"], "__HbfUpperLmSky", img_usky)
        _add_carrier_quad(cols["Hbf_UpperStadtbahn"], "__HbfUpperLmLamp", img_ulamp)

    # 3. Hbf_Tiefbahnhof (1024 desktop / 512 phone: ZERO sky, exact Cycles GT TiefLED bounce!)
    tief_targets = [o for o in cols["Hbf_Tiefbahnhof"].objects if _is_lightmap_target(o)]
    if tief_targets:
        _unwrap_lightmap_uv1(tief_targets)
        res_t = 512 if phone else 1024
        _setup_cycles_gpu(24 if phone else 40)
        cols["Hbf_Exterior"].hide_render = True
        cols["Hbf_UpperStadtbahn"].hide_render = True
        cols["Hbf_MainHall"].hide_render = True
        cols["Hbf_Tiefbahnhof"].hide_render = False
        lc = bpy.data.collections.new("BakeLampsTief")
        scene.collection.children.link(lc)
        _add_tief_bake_lamps(lc, inv_range)
        img_tief = _bake_pass(tief_targets, mats, out_dir, "HbfTiefLm", res_t, 0.0, lc, True, saved_emissive)
        _clear_col(lc)
        for o in tief_targets:
            o.data.uv_layers.active_index = 0
        _add_carrier_quad(cols["Hbf_Tiefbahnhof"], "__HbfTiefLm", img_tief)

    _set_emissive_scale(mats, 1.0, saved_emissive)
    for c in cols.values():
        c.hide_render = False


def bake_site_envmaps(
    cols: dict[str, bpy.types.Collection],
    mats: dict[str, bpy.types.Material],
    out_dir: str,
    phone: bool = False,
) -> None:
    """Renders 512x256 linear-encoded (exposure -2.0 = 4x headroom) Cycles reflection probes AT Berlin Hbf."""
    os.makedirs(out_dir, exist_ok=True)
    scene = bpy.context.scene
    _setup_cycles_gpu(16 if phone else 28)
    scene.render.resolution_x = 256 if phone else 512
    scene.render.resolution_y = 128 if phone else 256
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "Standard"
    try:
        scene.view_settings.look = "None"
    except Exception:
        pass
    scene.view_settings.exposure = -2.0  # Exact 1/ENV_RANGE (1/4) so linear radiance up to 4.0 never clips!

    cam_d = bpy.data.cameras.new("EnvCam")
    cam_d.type = "PANO"
    cam_d.panorama_type = "EQUIRECTANGULAR"
    cam_d.clip_start = 0.2
    cam_d.clip_end = 1000.0
    cam_o = bpy.data.objects.new("EnvCam", cam_d)
    scene.collection.objects.link(cam_o)
    scene.camera = cam_o

    # Surrounding Berlin Mitte opposite facades (dark window bands + warm masonry) & Washingtonplatz trees!
    ctx_col = bpy.data.collections.new("EnvCityCtx")
    scene.collection.children.link(ctx_col)
    from hbf_upper import MeshBucket
    cb = MeshBucket(ctx_col, mats)
    cb.box("plaza_granite", Vector((0.0, 0.0, -0.2)), (800.0, 800.0, 0.3))
    city_blocks = [
        (-78, -148, 34, 48, 30), (-18, -155, 38, 44, 30), (42, -150, 32, 46, 30), (104, -142, 30, 44, 30),
        (-135, -95, 28, 44, 32), (138, -88, 30, 46, 32), (-85, 175, 34, 48, 32), (80, 175, 32, 46, 32),
    ]
    for bx, by, bh, bw, bd in city_blocks:
        cb.box("concrete_smooth", Vector((bx, by, bh * 0.5)), (bw, bd, bh))
        for wz in range(4, int(bh) - 1, 4):
            cb.box("steel_dark", Vector((bx, by, float(wz))), (bw + 0.4, bd + 0.4, 2.2))
    for tx, ty in [(-32, -120), (-14, -124), (12, -126), (30, -120), (-48, -132), (46, -130)]:
        cb.cylinder("wood_bench", Vector((tx, ty, 2.2)), 0.22, 0.16, 4.4, 6)
        cb.cylinder("plant_green", Vector((tx, ty, 6.2)), 3.2, 1.4, 5.2, 8)
    cb.finalize("EnvCtx", uv_tile_m=4.0)

    cols["Hbf_Tiefbahnhof"].hide_render = True
    _set_world_sky(0.52, sun_disc=True)
    # 1. Site exterior panorama directly outside South portal (real sunlit sky + dark opposite Berlin Mitte houses!)
    cam_o.location = Vector((0.0, -86.0, 11.5))
    cam_o.rotation_euler = (math.pi * 0.5, 0.0, 0.0)
    site_path = os.path.join(out_dir, f"HbfEnvSite_{scene.render.resolution_x}.png")
    scene.render.filepath = site_path
    bpy.ops.render.render(write_still=True)
    site_img = bpy.data.images.load(site_path, check_existing=False)
    site_img.name = "HbfEnvSite"
    site_img.pack()
    _add_carrier_quad(cols["Hbf_Exterior"], "__HbfEnvSite", site_img)

    # 2. Main Hall interior panorama with exact Cycles GT sky + HallFill lamps (columns, shops, bright skylights!)
    lc = bpy.data.collections.new("EnvHallLamps")
    scene.collection.children.link(lc)
    _add_hall_bake_lamps(lc, 1.0)
    cam_o.location = Vector((0.0, -9.0, 2.6))
    cam_o.rotation_euler = (math.pi * 0.5, 0.0, 0.0)
    hall_path = os.path.join(out_dir, f"HbfEnvHall_{scene.render.resolution_x}.png")
    scene.render.filepath = hall_path
    bpy.ops.render.render(write_still=True)
    hall_img = bpy.data.images.load(hall_path, check_existing=False)
    hall_img.name = "HbfEnvHall"
    hall_img.pack()
    _add_carrier_quad(cols["Hbf_MainHall"], "__HbfEnvHall", hall_img)

    for tmp in (ctx_col, lc):
        for o in list(tmp.objects):
            bpy.data.objects.remove(o, do_unlink=True)
        bpy.data.collections.remove(tmp)
    bpy.data.objects.remove(cam_o, do_unlink=True)
    cols["Hbf_Tiefbahnhof"].hide_render = False
    print("Baked real site & hall Cycles reflection panoramas:", site_path, hall_path)
