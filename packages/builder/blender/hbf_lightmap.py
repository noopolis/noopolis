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


def _set_world_sky(strength: float) -> None:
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
        sky.sun_disc = False
        sky.sun_elevation = math.radians(42.0)
        sky.sun_rotation = math.radians(-35.0)
        sky.air_density = 1.1
        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.inputs["Factor"].default_value = 0.72
        mix.inputs["B"].default_value = (0.88, 0.93, 1.0, 1.0)
        nt.links.new(sky.outputs["Color"], mix.inputs["A"])
        nt.links.new(mix.outputs["Result"], bg.inputs["Color"])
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


def _add_hall_bake_lamps(col: bpy.types.Collection) -> None:
    # Controlled cool-neutral Berlin hall overhead lamps (dark atmospheric hall; only sky behind is white!)
    for t_l in (-22.0, -8.0, 6.0, 20.0, 34.0):
        _area_light(col, f"LmCeil_{t_l}", (0.0, -t_l, 8.35), 22.0, 10.0, 1450.0, (0.94, 0.96, 1.0))
    for t_up in (9.0, 17.0):
        _area_light(col, f"LmCeilBounce_{t_up}", (0.0, -t_up, 4.2), 20.0, 8.0, 820.0, (0.94, 0.95, 1.0), math.pi)
    for s_side, rot in ((-12.8, -math.pi * 0.42), (12.8, math.pi * 0.42)):
        for t_l in (-16.0, -2.0, 12.0):
            _area_light(col, f"LmShopEG_{s_side}_{t_l}", (s_side, -t_l, 2.6), 12.0, 3.0, 1200.0, (0.98, 0.96, 0.93), rot)
            _area_light(col, f"LmShopOG_{s_side}_{t_l}", (s_side, -t_l, 6.6), 12.0, 3.0, 1700.0, (0.98, 0.96, 0.93), rot)
    # Controlled light on upper escalators while keeping deep lower track pits dark (matching video View 6!)
    for s_well in (-9.8, 9.8):
        for t_w in (-10.5, -4.5, 0.2):
            _area_light(col, f"LmWellTop_{s_well}_{t_w}", (s_well, -t_w, 3.2), 11.0, 4.8, 2200.0, (0.97, 0.96, 0.94))


def _add_upper_bake_lamps(col: bpy.types.Collection) -> None:
    for s_u in (-60.0, -20.0, 20.0, 60.0):
        _area_light(col, f"LmUpperVault_{s_u}", (s_u, 12.0, 21.0), 34.0, 38.0, 6500.0, (0.98, 0.99, 1.0))
    _area_light(col, "LmUpperSoffit", (0.0, 46.0, 7.2), 42.0, 12.0, 7500.0, (0.97, 0.98, 0.99), math.pi * 0.65)
    _area_light(col, "LmUpperFascia", (0.0, 48.0, 10.5), 44.0, 6.0, 7200.0, (0.97, 0.98, 0.99), math.pi * 0.45)


def _add_tief_bake_lamps(col: bpy.types.Collection) -> None:
    """Continuous slightly warm-neutral overhead LED strips + upward bounce for deep Tiefbahnhof (ZERO sky!)."""
    for ps in (-21.0, -7.0, 7.0, 21.0):
        for tl in (-46.0, -24.0, -4.0, 16.0, 36.0):
            _area_light(col, f"LmTiefDown_{ps}_{tl}", (ps, -tl, 5.85), 8.5, 19.0, 5600.0, (1.0, 0.96, 0.91))
            _area_light(col, f"LmTiefUp_{ps}_{tl}", (ps, -tl, 2.2), 7.0, 16.0, 3100.0, (0.99, 0.96, 0.92), math.pi)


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
    _set_world_sky(sky_strength)
    lamp_col.hide_render = not lamp_on
    _set_emissive_scale(mats, 1.0 if lamp_on else 0.0, saved_emissive)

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
    """Bakes real Cycles 6-bounce GI lightmaps for Main Hall (sky+lamp), Upper Stadtbahn (sky+lamp), and Tiefbahnhof (lamp only)."""
    os.makedirs(out_dir, exist_ok=True)
    scene = bpy.context.scene
    saved_alpha: dict[str, float] = {}
    for gk in ("glass_portal", "glass_vault", "glass_clear", "daylight_glass"):
        gm = mats.get(gk)
        if gm and gm.use_nodes:
            bsdf = next((n for n in gm.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
            if bsdf:
                saved_alpha[gk] = float(bsdf.inputs["Alpha"].default_value)
                bsdf.inputs["Alpha"].default_value = 0.08

    saved_emissive: dict[str, float] = {}

    def _clear_col(c: bpy.types.Collection) -> None:
        for lo in list(c.objects):
            bpy.data.objects.remove(lo, do_unlink=True)
        bpy.data.collections.remove(c)

    # 1. Hbf_MainHall (1024 desktop / 512 phone: Sky bounce + Lamp/Shop bounce)
    hall_targets = [o for o in cols["Hbf_MainHall"].objects if _is_lightmap_target(o)]
    if hall_targets:
        _unwrap_lightmap_uv1(hall_targets)
        res_h = 512 if phone else 1024
        _setup_cycles_gpu(28 if phone else 44)
        cols["Hbf_Tiefbahnhof"].hide_render = True
        lc = bpy.data.collections.new("BakeLampsHall")
        scene.collection.children.link(lc)
        _add_hall_bake_lamps(lc)
        img_sky = _bake_pass(hall_targets, mats, out_dir, "HbfHallLmSky", res_h, 0.88, lc, False, saved_emissive)
        img_lamp = _bake_pass(hall_targets, mats, out_dir, "HbfHallLmLamp", res_h, 0.0, lc, True, saved_emissive)
        _clear_col(lc)
        for o in hall_targets:
            o.data.uv_layers.active_index = 0
        _add_carrier_quad(cols["Hbf_MainHall"], "__HbfLmSky", img_sky)
        _add_carrier_quad(cols["Hbf_MainHall"], "__HbfLmLamp", img_lamp)

    # 2. Hbf_UpperStadtbahn (512 desktop / 256 phone: Sky bounce + Vault Lamp bounce)
    upper_targets = [o for o in cols["Hbf_UpperStadtbahn"].objects if _is_lightmap_target(o)]
    if upper_targets:
        _unwrap_lightmap_uv1(upper_targets)
        res_u = 256 if phone else 512
        _setup_cycles_gpu(24 if phone else 36)
        cols["Hbf_Tiefbahnhof"].hide_render = True
        lc = bpy.data.collections.new("BakeLampsUpper")
        scene.collection.children.link(lc)
        _add_upper_bake_lamps(lc)
        img_usky = _bake_pass(upper_targets, mats, out_dir, "HbfUpperLmSky", res_u, 1.30, lc, False, saved_emissive)
        img_ulamp = _bake_pass(upper_targets, mats, out_dir, "HbfUpperLmLamp", res_u, 0.0, lc, True, saved_emissive)
        _clear_col(lc)
        for o in upper_targets:
            o.data.uv_layers.active_index = 0
        _add_carrier_quad(cols["Hbf_UpperStadtbahn"], "__HbfUpperLmSky", img_usky)
        _add_carrier_quad(cols["Hbf_UpperStadtbahn"], "__HbfUpperLmLamp", img_ulamp)

    # 3. Hbf_Tiefbahnhof (1024 desktop / 512 phone: ZERO sky, pure underground LED bands + warm platform bounce!)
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
        _add_tief_bake_lamps(lc)
        img_tief = _bake_pass(tief_targets, mats, out_dir, "HbfTiefLm", res_t, 0.0, lc, True, saved_emissive)
        _clear_col(lc)
        for o in tief_targets:
            o.data.uv_layers.active_index = 0
        _add_carrier_quad(cols["Hbf_Tiefbahnhof"], "__HbfTiefLm", img_tief)

    # Restore everything cleanly
    for gk, a in saved_alpha.items():
        bsdf = next((n for n in mats[gk].node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if bsdf:
            bsdf.inputs["Alpha"].default_value = a
    _set_emissive_scale(mats, 1.0, saved_emissive)
    for c in cols.values():
        c.hide_render = False


def bake_site_envmaps(
    cols: dict[str, bpy.types.Collection],
    mats: dict[str, bpy.types.Material],
    out_dir: str,
    phone: bool = False,
) -> None:
    """Renders real 360-deg equirectangular Cycles reflection probes AT Berlin Hauptbahnhof (site exterior + main hall)."""
    os.makedirs(out_dir, exist_ok=True)
    scene = bpy.context.scene
    _setup_cycles_gpu(16 if phone else 24)
    scene.render.resolution_x = 128 if phone else 256
    scene.render.resolution_y = 64 if phone else 128
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.exposure = -0.25

    cam_d = bpy.data.cameras.new("EnvCam")
    cam_d.type = "PANO"
    cam_d.panorama_type = "EQUIRECTANGULAR"
    cam_d.clip_start = 0.2
    cam_d.clip_end = 1000.0
    cam_o = bpy.data.objects.new("EnvCam", cam_d)
    scene.collection.objects.link(cam_o)
    scene.camera = cam_o

    # Add temporary surrounding Berlin Mitte office/Altbau blocks + trees so exterior glass mirrors the real city!
    ctx_col = bpy.data.collections.new("EnvCityCtx")
    scene.collection.children.link(ctx_col)
    from hbf_upper import MeshBucket
    cb = MeshBucket(ctx_col, mats)
    cb.box("plaza_granite", Vector((0.0, 0.0, -0.2)), (800.0, 800.0, 0.3))
    for bx, by, bh, bw, bd in [
        (-85, -185, 32, 48, 34), (-15, -190, 36, 46, 32), (55, -180, 30, 44, 34), (120, -170, 28, 42, 34),
        (-155, -80, 26, 44, 34), (160, -70, 28, 48, 34), (-90, 175, 34, 48, 32), (80, 175, 32, 46, 32),
    ]:
        cb.box("concrete_smooth", Vector((bx, by, bh * 0.5)), (bw, bd, bh))
    for tx, ty in [(-32, -125), (-14, -128), (12, -130), (30, -124), (-48, -140), (46, -138)]:
        cb.cylinder("wood_bench", Vector((tx, ty, 2.2)), 0.22, 0.16, 4.4, 6)
        cb.cylinder("plant_green", Vector((tx, ty, 6.2)), 3.2, 1.4, 5.2, 8)
    cb.finalize("EnvCtx", uv_tile_m=4.0)

    cols["Hbf_Tiefbahnhof"].hide_render = True
    _set_world_sky(0.95)
    # 1. Site exterior panorama standing at Washingtonplatz (bright Berlin sky + sunlit opposite buildings for teal glass reflections!)
    cam_o.location = Vector((0.0, -104.0, 11.0))
    cam_o.rotation_euler = (math.pi * 0.5, 0.0, 0.0)
    site_path = os.path.join(out_dir, f"HbfEnvSite_{scene.render.resolution_x}.png")
    scene.render.filepath = site_path
    bpy.ops.render.render(write_still=True)
    site_img = bpy.data.images.load(site_path, check_existing=False)
    site_img.name = "HbfEnvSite"
    site_img.pack()
    _add_carrier_quad(cols["Hbf_Exterior"], "__HbfEnvSite", site_img)

    # 2. Main Hall interior panorama for parallax-corrected polished floor reflection (bright skylight + glowing shops + dark coffers/columns!)
    scene.view_settings.exposure = 0.05
    lc = bpy.data.collections.new("EnvHallLamps")
    scene.collection.children.link(lc)
    _add_hall_bake_lamps(lc)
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
