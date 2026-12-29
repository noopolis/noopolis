"""Cycles Metal GPU multi-bounce Global Illumination lightmap baker for Doral G20 venues.

Follows the exact Hauptbahnhof (feat/berlin-hauptbahnhof/hbf_lightmap.py) pipeline:
  1. Packs target meshes into a shared non-overlapping UVMap_Light (UV layer 1 -> glTF TEXCOORD_1).
  2. Bakes Cycles multi-bounce diffuse irradiance (DIRECT + INDIRECT, no albedo) into an sRGB PNG.
  3. Embeds the lightmap inside the exported GLB via a tiny hidden carrier quad (__VenueLmGi) so
     VenueGlbLayer extracts it with zero extra fetches and multiplies albedo * GI in Detailed look at 60 FPS.
"""
from __future__ import annotations

import math
import os
import bpy


def add_lightmap_carrier_quad(col: bpy.types.Collection, img: bpy.types.Image, name: str = "__VenueLmGi") -> bpy.types.Object:
    """Embeds a baked lightmap image cleanly inside the GLB via a tiny hidden named carrier material."""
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


def _clean_grain(path: str, res: int) -> None:
    """Cycles denoises pictures of a camera but never a bake, so the finished light picture goes through the same filter."""
    img = bpy.data.images.load(path, check_existing=False)
    scene = bpy.data.scenes.new("LightGrain")
    tree = bpy.data.node_groups.new("LightGrain", "CompositorNodeTree")
    tree.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
    source, clean, out = (tree.nodes.new(n) for n in ("CompositorNodeImage", "CompositorNodeDenoise", "NodeGroupOutput"))
    source.image = img
    tree.links.new(source.outputs["Image"], clean.inputs["Image"])
    tree.links.new(clean.outputs["Image"], out.inputs[0])
    scene.compositing_node_group = tree
    cam = bpy.data.objects.new("LightGrain", bpy.data.cameras.new("LightGrain"))
    scene.collection.objects.link(cam)
    scene.camera = cam
    scene.view_settings.view_transform = "Standard"
    scene.render.resolution_x = scene.render.resolution_y = res
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.render.image_settings.color_depth = "16"
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True, scene=scene.name)
    bpy.data.scenes.remove(scene)
    bpy.data.objects.remove(cam, do_unlink=True)
    bpy.data.node_groups.remove(tree)
    bpy.data.images.remove(img)


def bake_venue_gi_lightmap(
    objs: list[bpy.types.Object],
    out_path: str,
    carrier_col: bpy.types.Collection,
    *,
    res: int = 2048,
    samples: int = 2048,
    margin: int = 8,
    img_name: str = "VenueLmGi",
    noise: float = 0.008,
) -> bpy.types.Object:
    """Bakes Cycles multi-bounce GI irradiance (DIRECT + INDIRECT, no color) onto UVMap_Light (TEXCOORD_1)."""
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    targets = [o for o in objs if o.type == "MESH" and len(o.data.polygons) > 0]
    if not targets:
        raise RuntimeError("No mesh targets for lightmap bake")

    # 1. Ensure strictly ONE albedo UV0 exists on every target, create UVMap_Light at index 1 (TEXCOORD_1),
    #    smart-project each target cleanly, and pack multi-target UVs into square grid tiles (0% overlap, 1:1 aspect!).
    n_t = len(targets)
    cols = max(1, math.ceil(math.sqrt(n_t)))
    rows = max(1, math.ceil(n_t / cols))
    pad = 0.008 if n_t > 1 else 0.0
    tile_w = (1.0 - pad * (cols + 1)) / cols
    tile_h = (1.0 - pad * (rows + 1)) / rows
    for idx, o in enumerate(targets):
        mesh = o.data
        if not mesh.uv_layers:
            mesh.uv_layers.new(name="UVMap")
        while len(mesh.uv_layers) > 1:
            mesh.uv_layers.remove(mesh.uv_layers[-1])
        lm_uv = mesh.uv_layers.new(name="UVMap_Light")
        mesh.uv_layers.active = lm_uv
        mesh.uv_layers.active_index = 1
        bpy.ops.object.select_all(action="DESELECT")
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.uv.smart_project(angle_limit=math.radians(66.0), island_margin=0.004, area_weight=1.0, correct_aspect=True)
        bpy.ops.object.mode_set(mode="OBJECT")
        if n_t > 1:
            cx, cy = idx % cols, idx // cols
            u0 = pad + cx * (tile_w + pad)
            v0 = pad + cy * (tile_h + pad)
            uv_data = mesh.uv_layers[1].data
            for item in uv_data:
                item.uv.x = u0 + item.uv.x * tile_w
                item.uv.y = v0 + item.uv.y * tile_h

    # 2. Configure Cycles Metal GPU multi-bounce diffuse irradiance baking (DIRECT + INDIRECT, no albedo.)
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
    scene.cycles.adaptive_threshold = noise
    scene.cycles.sample_clamp_indirect = 4.0
    scene.cycles.use_denoising = True
    try:
        scene.cycles.denoiser = "OPENIMAGEDENOISE"
        scene.cycles.denoising_input_passes = "RGB_ALBEDO_NORMAL"
        scene.cycles.denoising_prefilter = "ACCURATE"
        scene.cycles.denoising_quality = "HIGH"
        scene.cycles.denoising_use_gpu = True
    except Exception:
        pass
    scene.cycles.max_bounces = 8
    scene.cycles.diffuse_bounces = 6
    scene.cycles.glossy_bounces = 2
    scene.cycles.transparent_max_bounces = 8
    scene.render.bake.target = "IMAGE_TEXTURES"
    scene.render.bake.use_pass_direct = True
    scene.render.bake.use_pass_indirect = True
    scene.render.bake.use_pass_color = False
    scene.render.bake.margin = margin
    scene.render.bake.margin_type = "EXTEND"

    # 3. Create float HDR target image for clean OIDN denoising before saving to sRGB PNG
    img = bpy.data.images.new(img_name, width=res, height=res, alpha=False, float_buffer=True)
    try:
        img.colorspace_settings.name = "sRGB"
    except Exception:
        pass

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
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"}, use_clear=True, margin=margin)

    for nt, node in temp_nodes:
        nt.nodes.remove(node)

    # Restore UV0 active so albedo textures keep UV0 and UVMap_Light exports cleanly as TEXCOORD_1.
    for o in targets:
        o.data.uv_layers.active_index = 0

    img.filepath_raw = out_path
    img.file_format = "PNG"
    img.save()
    _clean_grain(out_path, res)
    loaded = bpy.data.images.load(out_path, check_existing=False)
    loaded.name = img_name
    loaded.pack()
    bpy.data.images.remove(img)
    print(f"BAKED Cycles GI lightmap ({res}px, {samples} spp) -> {out_path}")

    return add_lightmap_carrier_quad(carrier_col, loaded, "__VenueLmGi")
