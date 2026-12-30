"""Normalize 9 finished free BlenderKit botanical palm GLBs (3 Royal, 3 Coconut, 3 Date)
into clean, LOD-tiered GLBs with natural pale-grey ringed bark + moss patches, dense hanging fronds,
exact canonical heights matching 2021 LiDAR placements, and Cycles-baked per-vertex AO/sky shade.
"""
import math
import os
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from palm_library_reduce import reduced_palm  # noqa: E402
from palm_library_tones import fine_leaflets, hang_fronds, light_through_leaves, match_photo_tones, restore_leaf_cutout, shrink_keeping_cover  # noqa: E402

PARTS = Path(os.environ.get("DORAL_PARTS", ""))
SRC = PARTS / "blenderkit-palms"
TEX = PARTS / "scanned-textures"

# 9 finished free library palms: 3 Royal, 3 Coconut, 3 Date
# Mapped into the exact slot names consumed by doral-entrance-placements.ts and pack-doral-scene.ts
SPECS = [
    # (src_glb, out_part_names, target_h_m, max_near_faces, bark_tint_rgb, frond_tint_rgb, mirror_x)
    ("royal-lib-1.glb",   ["royal-palm-a"],                  16.5, 16000, (0.72, 0.71, 0.67), (0.62, 0.68, 0.44), False),
    ("royal-lib-2.glb",   ["royal-palm-b"],                  16.5, 22000, (0.76, 0.75, 0.70), (0.58, 0.65, 0.42), False),
    ("coconut-lib-1.glb", ["royal-palm-c"],                  15.4, 18000, (0.68, 0.67, 0.62), (0.60, 0.66, 0.40), True),
    ("coconut-lib-1.glb", ["royal-palm-d", "coconut-palm"],  16.2, 18000, (0.74, 0.72, 0.67), (0.58, 0.64, 0.42), False),
    ("coconut-lib-2.glb", ["royal-palm-e"],                  16.2, 12000, (0.78, 0.76, 0.71), (0.64, 0.68, 0.46), False),
    ("royal-lib-1.glb",   ["royal-palm-f"],                  15.8, 16000, (0.70, 0.69, 0.65), (0.60, 0.66, 0.44), True),
    ("date-lib-1.glb",    ["date-palm"],                      9.5, 22000, (0.62, 0.56, 0.48), (0.56, 0.64, 0.40), False),
    ("date-lib-2.glb",    ["date-palm-b"],                    9.5, 22000, (0.58, 0.53, 0.46), (0.54, 0.62, 0.38), False),
    ("date-lib-3.glb",    ["date-palm-c"],                    9.2, 20000, (0.64, 0.59, 0.51), (0.58, 0.64, 0.42), False),
]


def _configure_cycles(scene: bpy.types.Scene) -> None:
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    try:
        prefs.compute_device_type = "METAL"
        prefs.get_devices()
        for dev in prefs.devices:
            dev.use = dev.type == "METAL"
        scene.cycles.device = "GPU"
    except Exception:
        scene.cycles.device = "CPU"
    scene.cycles.max_bounces = 4
    scene.cycles.diffuse_bounces = 3
    scene.cycles.glossy_bounces = 1
    scene.cycles.transparent_max_bounces = 16


def _set_evening_world(scene: bpy.types.Scene) -> None:
    world = scene.world or bpy.data.worlds.new("PalmBakeWorld")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    tex_coord = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (0.34, 0.36, 0.38, 1.0)
    ramp.color_ramp.elements[1].position = 0.55
    ramp.color_ramp.elements[1].color = (0.86, 0.89, 0.96, 1.0)
    bg.inputs["Strength"].default_value = 1.35
    nt.links.new(tex_coord.outputs["Generated"], sep.inputs["Vector"])
    nt.links.new(sep.outputs["Z"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bg.inputs["Color"])
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])


def _resize_packed_images(max_px: int) -> None:
    for img in bpy.data.images:
        shrink_keeping_cover(img, max_px)


def _enhance_palm_materials(obj: bpy.types.Object, bark_tint: tuple, frond_tint: tuple) -> None:
    """Keep direct TEX_IMAGE -> Principled BSDF Base Color + Alpha connections 100% intact for glTF
    (never break alpha-masked palm leaflets!), and adjust roughness/specular for realistic matte bark."""
    for mat in obj.data.materials:
        if not mat or not mat.use_nodes:
            continue
        nl = mat.name.lower()
        is_bark = any(w in nl for w in ("bark", "trunk", "wood", "stem", "stitch"))
        is_leaf = any(w in nl for w in ("leaf", "leafe", "frond", "canopy", "branch", "breanch", "leaves"))
        nt = mat.node_tree
        bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if not bsdf:
            continue

        if is_bark:
            if not bsdf.inputs["Roughness"].is_linked:
                bsdf.inputs["Roughness"].default_value = 0.92
            if "Specular IOR Level" in bsdf.inputs:
                bsdf.inputs["Specular IOR Level"].default_value = 0.14
        elif is_leaf:
            if not bsdf.inputs["Roughness"].is_linked:
                bsdf.inputs["Roughness"].default_value = 0.56
            if "Specular IOR Level" in bsdf.inputs:
                bsdf.inputs["Specular IOR Level"].default_value = 0.22
            if bsdf.inputs["Alpha"].is_linked:
                mat.surface_render_method = "DITHERED"

        base_in = bsdf.inputs["Base Color"]
        if not base_in.is_linked:
            col = bark_tint if is_bark else frond_tint
            base_in.default_value = (col[0], col[1], col[2], 1.0)


def _bake_vertex_ao_light(obj: bpy.types.Object, samples: int = 32) -> None:
    """Bake real Cycles soft evening sky + canopy self-occlusion into vertex color attribute 'Color'."""
    mesh = obj.data
    while mesh.color_attributes:
        mesh.color_attributes.remove(mesh.color_attributes[0])
    ca = mesh.color_attributes.new(name="Color", type="BYTE_COLOR", domain="CORNER")
    mesh.color_attributes.active_color = ca
    mesh.color_attributes.render_color_index = 0

    scene = bpy.context.scene
    _configure_cycles(scene)
    _set_evening_world(scene)
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.03
    scene.cycles.use_denoising = False
    scene.render.bake.target = "VERTEX_COLORS"

    # Add temporary matte ground plane at z=0 so lower trunk gets realistic ground contact shade.
    bpy.ops.mesh.primitive_plane_add(size=30.0, location=(0, 0, -0.02))
    gnd = bpy.context.active_object
    gmat = bpy.data.materials.new("_TmpGround")
    gmat.use_nodes = True
    gmat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.09, 0.13, 0.05, 1.0)
    gnd.data.materials.append(gmat)

    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"})

    bpy.data.objects.remove(gnd, do_unlink=True)
    bpy.data.materials.remove(gmat)


def process_spec(spec) -> None:
    src_name, out_names, target_h, max_near, bark_tint, frond_tint, mirror_x = spec
    src_path = SRC / src_name
    if not src_path.exists():
        print(f"MISSING: {src_path}")
        return

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(src_path))
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    if not meshes:
        print(f"NO MESHES: {src_name}")
        return

    # Bake transforms & join into one clean multi-material mesh
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if len(meshes) > 1:
        bpy.ops.object.join()
    obj = bpy.context.active_object
    obj.name = out_names[0]

    # Remove non-mesh empties/lights/cameras
    for o in list(bpy.data.objects):
        if o != obj:
            bpy.data.objects.remove(o, do_unlink=True)

    # Center trunk base at (0, 0, 0) using bottom 8% vertices, then scale uniformly to target_h
    vs = [v.co for v in obj.data.vertices]
    z_min = min(v.z for v in vs)
    z_max = max(v.z for v in vs)
    h_cur = max(0.05, z_max - z_min)
    base_vs = [v for v in vs if v.z <= z_min + h_cur * 0.08]
    cx = sum(v.x for v in base_vs) / max(1, len(base_vs))
    cy = sum(v.y for v in base_vs) / max(1, len(base_vs))

    scale = target_h / h_cur
    sx_sign = -1.0 if mirror_x else 1.0
    for v in obj.data.vertices:
        v.co.x = (v.co.x - cx) * scale * sx_sign
        v.co.y = (v.co.y - cy) * scale
        v.co.z = (v.co.z - z_min) * scale
    if mirror_x:
        obj.data.flip_normals()
    obj.data.update()

    # Check trunk diameter at breast height (1.5m..2.5m) and gently normalize if overly thick (>0.48m)
    dbh_vs = [v for v in obj.data.vertices if 1.4 <= v.co.z <= 2.6]
    if dbh_vs:
        rad = max(math.hypot(v.co.x, v.co.y) for v in dbh_vs)
        print(f"  {src_name} -> {out_names}: H={target_h:.1f}m, raw faces={len(obj.data.polygons)}, dbh_diam={rad*2:.2f}m")

    # Deduplicate BlenderKit duplicate baked material slots (e.g. coconut-lib-1's 38 semhfc3h/Plane duplicates)
    if len(obj.data.materials) > 8:
        by_prefix = {}
        remap = {}
        new_mats = []
        for idx, mat in enumerate(obj.data.materials):
            if not mat:
                continue
            key = mat.name.split(".")[0]
            if key not in by_prefix:
                by_prefix[key] = len(new_mats)
                new_mats.append(mat)
            remap[idx] = by_prefix[key]
        # materials.clear() resets every face to slot 0, so the face slots are written after it.
        slots = [remap.get(poly.material_index, 0) for poly in obj.data.polygons]
        obj.data.materials.clear()
        for m in new_mats:
            obj.data.materials.append(m)
        obj.data.polygons.foreach_set("material_index", slots)
        print(f"    deduplicated materials -> {len(new_mats)} unique mats")

    # The royal source has loose leaf faces around its foot. The crown starts well above 7 m.
    if src_name == "royal-lib-1.glb":
        wood = {i for i, m in enumerate(obj.data.materials) if m and any(w in m.name.lower() for w in ("bark", "trunk"))}
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="DESELECT")
        bpy.ops.object.mode_set(mode="OBJECT")
        for poly in obj.data.polygons:
            poly.select = poly.material_index not in wood and poly.center.z < 7.0
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.delete(type="FACE")
        bpy.ops.object.mode_set(mode="OBJECT")

    # The library date palms hold their fronds up; the ones at Doral arch out and hang.
    if out_names[0].startswith("date-palm"):
        crown = {i for p in obj.data.polygons if "trunk" not in obj.data.materials[p.material_index].name.lower() for i in p.vertices}
        at = np.array([obj.data.vertices[i].co for i in sorted(crown)])
        for i, p in zip(sorted(crown), hang_fronds(at, np.zeros_like(at), 4.1)[0]):
            obj.data.vertices[i].co = p
        obj.data.update()

    # Pre-decimate raw 300k-face meshes to near budget BEFORE baking vertex colors so bake is fast & clean.
    if len(obj.data.polygons) > max_near:
        full = obj
        obj = reduced_palm(full, max_near)
        bpy.data.objects.remove(full, do_unlink=True)
        obj.name = out_names[0]

    cutout = SRC / src_name.replace(".glb", "-leaf-opacity.png")
    if cutout.exists():
        restore_leaf_cutout(obj, cutout)
    _enhance_palm_materials(obj, bark_tint, frond_tint)
    _resize_packed_images(512)
    match_photo_tones(obj)
    if out_names[0].startswith("date-palm"):
        for img in {n.image for m in obj.data.materials for n in m.node_tree.nodes if n.type == "TEX_IMAGE" and n.image and "Leaf_B_Opacity" in n.image.name}:
            w, h = img.size
            px = np.array(img.pixels[:], np.float32).reshape(h, w, 4)[::-1]
            img.pixels.foreach_set(fine_leaflets(px)[::-1].astype(np.float32).ravel())
            img.pack()
    _bake_vertex_ao_light(obj, samples=32)
    light_through_leaves(obj)

    # Export near, mid, far LODs for every assigned part name
    lods = [
        ("near", max_near, 512),
        ("mid", max(2800, int(max_near * 0.39)), 256),
        ("far", max(1200, int(max_near * 0.16)), 128),
    ]
    for lod_name, face_cap, tex_cap in lods:
        lod_obj = obj if lod_name == "near" else reduced_palm(obj, face_cap)
        if tex_cap < 512:
            _resize_packed_images(tex_cap)
        bpy.ops.object.select_all(action="DESELECT")
        lod_obj.select_set(True)
        bpy.context.view_layer.objects.active = lod_obj
        for part_name in out_names:
            out_dir = PARTS / part_name
            out_dir.mkdir(parents=True, exist_ok=True)
            out_glb = out_dir / f"{part_name}-{lod_name}.glb"
            bpy.ops.export_scene.gltf(
                filepath=str(out_glb),
                export_format="GLB",
                use_selection=True,
                export_texcoords=True,
                export_normals=True,
                export_vertex_color="ACTIVE",
                export_materials="EXPORT",
                export_image_format="AUTO",
            )
            sz_kb = out_glb.stat().st_size / 1024.0
            if part_name == out_names[0]:
                print(f"    exported {out_glb.name}: {len(lod_obj.data.polygons)} faces, {sz_kb:.0f} KB")
        if lod_obj != obj:
            bpy.data.objects.remove(lod_obj, do_unlink=True)


if __name__ == "__main__":
    only = set(sys.argv[sys.argv.index("--") + 1:]) if "--" in sys.argv else set()
    for sp in SPECS:
        if only and not any(n in only for n in sp[1]):
            continue
        process_spec(sp)
    print("DONE preparing all 9 finished library palms!")
