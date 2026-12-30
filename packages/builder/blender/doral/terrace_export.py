"""Terrace export for Doral."""
from __future__ import annotations
import bmesh
import bpy
import json
import os
from materials import PBR_ROOT
from venue_lightmap import bake_venue_gi_lightmap
from terrace_fittings import PARTS_ROOT, PART_DIR, PART_ID, SOURCE_DIR


def _configure_cycles(scene: bpy.types.Scene, samples: int = 72) -> None:
    scene.render.engine = "CYCLES"
    scene.cycles.device = "GPU"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.refresh_devices()
    for dev in prefs.devices:
        dev.use = (dev.type == "METAL")
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.014
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    scene.cycles.transparent_max_bounces = 16
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        scene.view_settings.look = "None"
    scene.view_settings.exposure = -0.10


def _bake_scanned_pbr_for_gltf(
    mat_name: str,
    folder: str,
    tint: tuple[float, float, float],
    mix: float,
    rough: float,
    nor_str: float,
    nor_folder: str | None = None,
    pure_mul_tint: bool = False,
) -> None:
    """Re-link a scanned Poly Haven PBR texture directly into Principled BSDF so glTF preserves real stucco/cloth scans."""
    mat = bpy.data.materials.get(mat_name)
    if not mat or not mat.use_nodes:
        return
    cache = os.path.join(SOURCE_DIR, "baked-tex-terrace")
    os.makedirs(cache, exist_ok=True)
    src_diff = os.path.join(PBR_ROOT, folder, "diff.jpg")
    nf = nor_folder or folder
    src_nor = os.path.join(PBR_ROOT, nf, "nor_gl.jpg")
    dst_diff = os.path.join(cache, f"{mat_name}_diff.png")
    img = bpy.data.images.load(src_diff, check_existing=False)
    img.scale(512, 512)
    px = list(img.pixels[:])
    tr, tg, tb = tint
    imix = 1.0 - mix
    if pure_mul_tint:
        # Smooth fine woven scarlet velvet (no repeating wave blotches; subtle pile grain only.)
        for y_i in range(512):
            for x_i in range(512):
                i = (y_i * 512 + x_i) * 4
                lum_src = 0.30 * px[i] + 0.59 * px[i + 1] + 0.11 * px[i + 2]
                pile = max(0.84, min(1.12, 0.96 + 0.24 * (lum_src - 0.5)))
                px[i] = min(1.0, tr * pile)
                px[i + 1] = min(1.0, tg * pile)
                px[i + 2] = min(1.0, tb * pile)
    else:
        for i in range(0, len(px), 4):
            px[i] = min(1.0, px[i] * imix + tr * mix)
            px[i + 1] = min(1.0, px[i + 1] * imix + tg * mix)
            px[i + 2] = min(1.0, px[i + 2] * imix + tb * mix)
    img.pixels.foreach_set(px)
    img.filepath_raw = dst_diff
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = rough
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = 0.0
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    td = nt.nodes.new("ShaderNodeTexImage")
    td.image = bpy.data.images.load(dst_diff, check_existing=True)
    td.image.colorspace_settings.name = "sRGB"
    nt.links.new(td.outputs["Color"], bsdf.inputs["Base Color"])
    if os.path.exists(src_nor) and nor_str > 0.0:
        dst_nor = os.path.join(cache, f"{mat_name}_nor.png")
        if not os.path.exists(dst_nor):
            ni = bpy.data.images.load(src_nor, check_existing=False)
            ni.scale(512, 512)
            ni.filepath_raw = dst_nor
            ni.file_format = "PNG"
            ni.save()
            bpy.data.images.remove(ni)
        tn = nt.nodes.new("ShaderNodeTexImage")
        tn.image = bpy.data.images.load(dst_nor, check_existing=True)
        tn.image.colorspace_settings.name = "Non-Color"
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nm.inputs["Strength"].default_value = nor_str
        nt.links.new(tn.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])


def _apply_world_box_uv(obj: bpy.types.Object, density: float = 0.35) -> None:
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    uv = bm.loops.layers.uv.get("UVMap") or bm.loops.layers.uv.new("UVMap")
    mw = obj.matrix_world
    for f in bm.faces:
        n = (mw.to_3x3() @ f.normal).normalized()
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            wp = mw @ loop.vert.co
            if az >= ax and az >= ay:
                loop[uv].uv = (wp.x * density, wp.y * density)
            elif ax >= ay:
                loop[uv].uv = (wp.y * density, wp.z * density)
            else:
                loop[uv].uv = (wp.x * density, wp.z * density)
    bm.to_mesh(obj.data)
    bm.free()


def _export_terrace_glbs(col: bpy.types.Collection) -> dict:
    os.makedirs(PART_DIR, exist_ok=True)
    all_meshes = [o for o in col.objects if o.type == "MESH" and len(o.data.polygons) > 0]
    keep_sep = [o for o in all_meshes if any(k in o.name.lower() for k in ("hedge", "boxwood", "ficus", "lamp", "umbrella", "canopy", "pole", "letter", "g_star", "g_wave", "text", "cube"))]
    stairs_obj = next((o for o in all_meshes if o.name == "Family_Terrace_Stairs_And_Walls"), None)
    flag_objs = [o for o in all_meshes if o.name.startswith("Terrace_Flag40_")]
    arch_objs = [o for o in all_meshes if o not in keep_sep and o != stairs_obj and o not in flag_objs]

    # Attach real Poly Haven scanned warm limestone-ivory stucco & smooth blazing warm scarlet velvet carpet.
    _bake_scanned_pbr_for_gltf("Terrace_Cream_Stucco", "beige_wall_001", (0.86, 0.73, 0.64), 0.80, 0.78, 0.22)
    _bake_scanned_pbr_for_gltf("Terrace_Cream_Trim", "white_plaster_02", (0.90, 0.78, 0.68), 0.84, 0.70, 0.14)
    _bake_scanned_pbr_for_gltf("Terrace_Scarlet_Carpet", "white_plaster_02", (0.86, 0.0008, 0.0002), 1.0, 0.99, 0.36, nor_folder="fabric_pattern_07", pure_mul_tint=True)
    _bake_scanned_pbr_for_gltf("Terrace_Scarlet_Carpet_Riser", "white_plaster_02", (0.44, 0.0006, 0.0001), 1.0, 0.99, 0.32, nor_folder="fabric_pattern_07", pure_mul_tint=True)

    for mname, (rgba, rough, metal) in {
        "Terrace_Gallery_Wall_Warm": ((0.20, 0.17, 0.14, 1.0), 0.88, 0.0),
        "Terrace_Gallery_Door_Glow": ((0.018, 0.016, 0.015, 1.0), 0.24, 0.08),
        "Terrace_Sky_Glass": ((0.48, 0.62, 0.78, 1.0), 0.08, 0.32),
        "Terrace_Poinsettia_Red": ((0.56, 0.001, 0.001, 1.0), 0.48, 0.0),
        "Terrace_Poinsettia_Leaf": ((0.015, 0.055, 0.012, 1.0), 0.78, 0.0),
        "Terrace_Green_Screen": ((0.04, 0.09, 0.05, 1.0), 0.82, 0.0),
    }.items():
        mat = bpy.data.materials.get(mname)
        if mat and mat.use_nodes:
            bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
            if bsdf:
                for inp_n in ("Base Color", "Roughness", "Normal"):
                    inp = bsdf.inputs.get(inp_n)
                    if inp and inp.is_linked:
                        for lk in list(inp.links):
                            mat.node_tree.links.remove(lk)
                bsdf.inputs["Base Color"].default_value = rgba
                bsdf.inputs["Roughness"].default_value = rough
                bsdf.inputs["Metallic"].default_value = metal
                if mname == "Terrace_Gallery_Door_Glow" and "Emission Strength" in bsdf.inputs:
                    bsdf.inputs["Emission Color"].default_value = (1.0, 0.82, 0.58, 1.0)
                    bsdf.inputs["Emission Strength"].default_value = 0.035

    def _join_list(objs: list[bpy.types.Object], name: str, uv_d: float = 0.35) -> bpy.types.Object:
        bpy.ops.object.select_all(action="DESELECT")
        for o in objs:
            o.data = o.data.copy()
            if uv_d > 0:
                _apply_world_box_uv(o, uv_d)
            o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        bpy.ops.object.join()
        m_o = bpy.context.view_layer.objects.active
        m_o.name = name
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        return m_o

    # CRITICAL FIX: Keep South_Clubhouse_And_Rotunda (Left Wing + Rotunda + Gallery) in its OWN dedicated 1024x1024 GI quadrant
    # separate from the 1,000 tiny balusters/columns/statues -> no brown UV bleed onto Left Wing, crisp warm cream matching Cycles.
    shell_obj = next((o for o in arch_objs if o.name == "South_Clubhouse_And_Rotunda"), None)
    detail_objs = [o for o in arch_objs if o != shell_obj]
    if shell_obj:
        _apply_world_box_uv(shell_obj, 0.35)
    merged_arch = _join_list(detail_objs, "Doral_Family_Terrace_Arch", 0.35)
    # Apply Solidify on all 40 flags before joining so every flag is 2-sided with clean outward normals.
    for fo in flag_objs:
        bpy.ops.object.select_all(action="DESELECT")
        fo.select_set(True)
        bpy.context.view_layer.objects.active = fo
        for mod in list(fo.modifiers):
            bpy.ops.object.modifier_apply(modifier=mod.name)
    merged_flags = _join_list(flag_objs, "Doral_Family_Terrace_Flags40", 0.0)
    if stairs_obj:
        _apply_world_box_uv(stairs_obj, 0.45)

    # Decimate ONLY balustrade/column detail before GI bake (NEVER decimate shell_obj or red steps.)
    mod_pre = merged_arch.modifiers.new("DecimateNear", type="DECIMATE")
    mod_pre.ratio = 0.65
    bpy.context.view_layer.objects.active = merged_arch
    bpy.ops.object.modifier_apply(modifier=mod_pre.name)

    # Bake 2048px 4-quadrant Cycles Metal GPU GI lightmap:
    #   Q0 = South_Clubhouse_And_Rotunda (Left Wing + Rotunda + Lit Gallery -> full 1024px resolution, warm cream.)
    #   Q1 = Family_Terrace_Stairs_And_Walls (single unbroken foreground carpet + 6 crisp steps -> no lighter rectangle.)
    #   Q2 = Doral_Family_Terrace_Arch (giant columns, balustrades, statues, wrought iron rails)
    #   Q3 = Doral_Family_Terrace_Flags40 (40 tall upright solidified folded national flags on poles)
    scene = bpy.context.scene
    t_carpet = bpy.data.materials.get("Terrace_Scarlet_Carpet")
    saved_links = []
    t_bsdf = next((n for n in t_carpet.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None) if t_carpet and t_carpet.use_nodes else None
    if t_bsdf:
        for lk in list(t_bsdf.inputs["Base Color"].links):
            saved_links.append((lk.from_socket, lk.to_socket))
            t_carpet.node_tree.links.remove(lk)
        t_bsdf.inputs["Base Color"].default_value = (0.20, 0.17, 0.15, 1.0)
    bake_targets = ([shell_obj] if shell_obj else []) + ([stairs_obj] if stairs_obj else []) + [merged_arch, merged_flags]
    lm_carrier = bake_venue_gi_lightmap(
        bake_targets,
        os.path.join(SOURCE_DIR, "terrace_lm_gi.png"),
        scene.collection,
        res=2048,
        samples=1024,
        margin=8,
        img_name="TerraceLmGi",
    )
    if t_bsdf:
        for fs, ts in saved_links:
            t_carpet.node_tree.links.new(fs, ts)

    info = {
        "part": PART_ID,
        "origin_gltf": [0.0, 0.0, 0.0],
        "spec": os.path.join(PARTS_ROOT, "terrace-spec.json"),
        "lods": {},
        "sources": "the photo (16-pt PnP 4.68px RMS) + scanned PBR stucco/cloth + 2048px 4-quadrant Cycles GI lightmap",
    }
    extra_baked = ([shell_obj] if shell_obj else []) + [merged_flags] + ([stairs_obj] if stairs_obj else [])
    for lod_name, ratio in (("near", 1.0), ("mid", 0.45), ("far", 0.18)):
        bpy.ops.object.select_all(action="DESELECT")
        dup = merged_arch.copy()
        dup.data = merged_arch.data.copy()
        bpy.context.scene.collection.objects.link(dup)
        if ratio < 0.99:
            mod = dup.modifiers.new("Decimate", type="DECIMATE")
            mod.ratio = ratio
            mod.delimit = {"UV"}
            bpy.context.view_layer.objects.active = dup
            bpy.ops.object.modifier_apply(modifier=mod.name)
        dup.data.validate(verbose=False)
        exp_objs = [dup, lm_carrier] + extra_baked + (keep_sep if lod_name != "far" else [])
        tris = 0
        for eo in exp_objs:
            bm = bmesh.new()
            bm.from_mesh(eo.data)
            bmesh.ops.triangulate(bm, faces=bm.faces)
            tris += len(bm.faces)
            bm.free()

        bpy.ops.object.select_all(action="DESELECT")
        for eo in exp_objs:
            eo.select_set(True)
        bpy.context.view_layer.objects.active = dup
        glb_path = os.path.join(PART_DIR, f"{PART_ID}-{lod_name}.glb")
        bpy.ops.export_scene.gltf(
            filepath=glb_path,
            use_selection=True,
            export_format="GLB",
            export_apply=True,
            export_yup=True,
            export_materials="EXPORT",
            export_image_format="WEBP",
            export_image_quality=76,
            export_texcoords=True,
            export_normals=True,
            export_vertex_color="ACTIVE",
            export_meshopt_compression_enable=True,
        )
        size_kb = round(os.path.getsize(glb_path) / 1024.0, 1)
        info["lods"][lod_name] = {"tris": tris, "size_kb": size_kb, "file": os.path.basename(glb_path)}
        print(f"EXPORTED {PART_ID}-{lod_name}.glb | tris={tris} | {size_kb} KB")
        mt = dup.data
        bpy.data.objects.remove(dup, do_unlink=True)
        bpy.data.meshes.remove(mt, do_unlink=True)

    with open(os.path.join(PART_DIR, "sheet.json"), "w") as f:
        json.dump(info, f, indent=2)
    return info
