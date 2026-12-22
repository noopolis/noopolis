"""Cycles GPU multi-bounce Global Illumination lightmap baker (Sky bounce + Lamp bounce) for Hbf_MainHall."""
import math
import os
import bpy
from mathutils import Vector

_SKIP_MAT_TOKENS = (
    "glass", "led", "warmshop", "depboard", "clock", "sign", "sector",
    "poster", "banner", "info", "shop_", "portalheader", "signal", "hmarker",
    "trainpart", "__hbflm", "daylightglass", "daylightframe", "warmamberled",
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
        # Neutral-warm bright Berlin daylight sky (prevents cyan/blue washout on warm-grey interior granite & concrete)
        sky = nt.nodes.new("ShaderNodeTexSky")
        sky.sky_type = "MULTIPLE_SCATTERING"
        sky.sun_disc = False  # Live shadowed sun comes on top in Three.js!
        sky.sun_elevation = math.radians(42.0)
        sky.sun_rotation = math.radians(-35.0)
        sky.air_density = 1.1
        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.inputs["Factor"].default_value = 0.74
        mix.inputs["B"].default_value = (0.96, 0.94, 0.95, 1.0)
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


def _add_hall_bake_lamps(col: bpy.types.Collection) -> None:
    """Physical rectangular hall lamps & shopfront bounce emitters for the Lamps GI pass."""
    def area(name: str, pos: tuple[float, float, float], sx: float, sy: float, energy: float, rgb: tuple[float, float, float], rot_y: float = 0.0):
        ld = bpy.data.lights.new(name, type="AREA")
        ld.shape = "RECTANGLE"
        ld.size, ld.size_y = sx, sy
        ld.energy = energy
        ld.color = rgb
        lo = bpy.data.objects.new(name, ld)
        lo.location = Vector(pos)
        lo.rotation_euler = (0.0, rot_y, 0.0)
        col.objects.link(lo)

    # Overhead coffered ceiling linear lamps (warm-neutral 4200 K Berlin station lighting)
    for t_l in (-22.0, -8.0, 6.0, 20.0, 34.0):
        area(f"LmCeil_{t_l}", (0.0, -t_l, 8.35), 24.0, 11.0, 4200.0, (1.0, 0.97, 0.94))
    # Modest natural floor bounce onto the dark coffered front ceiling (keeps ceil_o p50 near video ~45..70, NOT white!)
    for t_up in (9.0, 17.0):
        area(f"LmCeilBounce_{t_up}", (0.0, -t_up, 4.2), 22.0, 8.0, 1400.0, (0.96, 0.94, 0.96), math.pi)
    # Bright warm shopfront gallery glow spilling into the hall from both EG and 1. OG shop rows!
    for s_side, rot in ((-12.8, -math.pi * 0.42), (12.8, math.pi * 0.42)):
        for t_l in (-16.0, -2.0, 12.0):
            area(f"LmShopEG_{s_side}_{t_l}", (s_side, -t_l, 2.6), 12.0, 3.0, 2200.0, (1.0, 0.94, 0.86), rot)
            area(f"LmShopOG_{s_side}_{t_l}", (s_side, -t_l, 6.6), 12.0, 3.0, 3000.0, (1.0, 0.94, 0.86), rot)
    # Warm amber recessed escalator-well lamps down in the lower level & under 1. OG soffit (matches wellL & wellR p50~52!)
    for s_well in (-9.8, 9.8):
        for t_w in (-10.5, -4.5, 0.2):
            area(f"LmWellTop_{s_well}_{t_w}", (s_well, -t_w, 3.2), 10.0, 4.5, 4200.0, (1.0, 0.76, 0.52))
            area(f"LmWellAmber_{s_well}_{t_w}", (s_well, -t_w, -1.2), 8.0, 4.5, 3800.0, (1.0, 0.72, 0.46))
            area(f"LmWellUp_{s_well}_{t_w}", (s_well, -t_w, -4.4), 7.0, 4.0, 2600.0, (1.0, 0.74, 0.50), math.pi)


def bake_main_hall_lightmaps(
    cols: dict[str, bpy.types.Collection],
    mats: dict[str, bpy.types.Material],
    out_dir: str,
    res: int = 1024,
) -> tuple[bpy.types.Image, bpy.types.Image]:
    """Bakes two Cycles 4-bounce GI irradiance maps (Sky bounce & Lamp bounce) onto UVMap_Light (TEXCOORD_1) for Hbf_MainHall."""
    os.makedirs(out_dir, exist_ok=True)
    targets = [o for o in cols["Hbf_MainHall"].objects if _is_lightmap_target(o)]
    if not targets:
        raise RuntimeError("No lightmap targets in Hbf_MainHall")

    # 1. Create non-overlapping shared lightmap atlas on UV layer index 1 ("UVMap_Light" -> glTF TEXCOORD_1)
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

    # 2. Configure Cycles GPU multi-bounce diffuse irradiance baking (DIRECT + INDIRECT, no albedo!)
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
    scene.cycles.samples = 48 if res >= 1024 else 28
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

    # Hide Tiefbahnhof during Main Hall bake; make glass portals transparent to bounced daylight
    cols["Hbf_Tiefbahnhof"].hide_render = True
    saved_alpha: dict[str, float] = {}
    for gk in ("glass_portal", "glass_vault", "glass_clear", "daylight_glass"):
        gm = mats.get(gk)
        if gm and gm.use_nodes:
            bsdf = next((n for n in gm.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
            if bsdf:
                saved_alpha[gk] = float(bsdf.inputs["Alpha"].default_value)
                bsdf.inputs["Alpha"].default_value = 0.08  # Let physical sky rays enter through glass!

    saved_emissive: dict[str, float] = {}
    lamp_col = bpy.data.collections.new("BakeLampsTmp")
    scene.collection.children.link(lamp_col)
    _add_hall_bake_lamps(lamp_col)

    def _run_bake(img_name: str, sky_strength: float, lamp_on: bool) -> bpy.types.Image:
        img = bpy.data.images.new(img_name, width=res, height=res, alpha=False, float_buffer=False)
        try:
            img.colorspace_settings.name = "sRGB"
        except Exception:
            pass
        _set_world_sky(sky_strength)
        lamp_col.hide_render = not lamp_on
        _set_emissive_scale(mats, 1.0 if lamp_on else 0.0, saved_emissive)

        # Attach temporary active bake target Image Texture node to every target material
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
        bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"}, use_clear=True, margin=6)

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

    # Pass A: Sky bounce GI (physical neutral-warm Berlin sky + open glass vaults/portals, 6 diffuse bounces, lamps OFF)
    img_sky = _run_bake("HbfHallLmSky", sky_strength=1.18, lamp_on=False)
    # Pass B: Station lamps + warm shopfronts GI (4 diffuse bounces, world sky OFF)
    img_lamp = _run_bake("HbfHallLmLamp", sky_strength=0.0, lamp_on=True)

    # Restore glass alphas, emissive strengths, active UV0, and remove temporary bake lamps
    for gk, a in saved_alpha.items():
        bsdf = next((n for n in mats[gk].node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if bsdf:
            bsdf.inputs["Alpha"].default_value = a
    _set_emissive_scale(mats, 1.0, saved_emissive)
    for o in targets:
        o.data.uv_layers.active_index = 0
    for lo in list(lamp_col.objects):
        bpy.data.objects.remove(lo, do_unlink=True)
    bpy.data.collections.remove(lamp_col)
    cols["Hbf_Tiefbahnhof"].hide_render = False

    # Embed both lightmaps into Hbf_MainHall via tiny carrier materials so glTF exports them cleanly!
    _add_carrier_quad(cols["Hbf_MainHall"], "__HbfLmSky", img_sky)
    _add_carrier_quad(cols["Hbf_MainHall"], "__HbfLmLamp", img_lamp)
    return img_sky, img_lamp
