"""Welcome export for Doral."""
from __future__ import annotations
import bmesh
import bpy
import json
import os
from glb_precision import keep_fine_positions
from materials import PBR_ROOT
from venue_lightmap import bake_venue_gi_lightmap
from welcome_fittings import GARDEN_TEX, PARTS_ROOT, PART_DIR, PART_ID, SOURCE_DIR, SUN_TO, TEX_CACHE
from welcome_lighting import GLTF_SCANNED_SPECS, _apply_world_box_uv, _prepare_tinted_scan


def _export_welcome_glbs(col: bpy.types.Collection) -> dict:
    """Convert scanned PBR materials to glTF WebP textures, bake Cycles GI lightmap, and export near/mid/far GLBs."""
    os.makedirs(PART_DIR, exist_ok=True)
    os.makedirs(TEX_CACHE, exist_ok=True)
    keep_fine_positions()

    for mname, spec in GLTF_SCANNED_SPECS.items():
        mat = bpy.data.materials.get(mname)
        if not mat or not mat.use_nodes:
            continue
        folder = os.path.join(PBR_ROOT, spec["folder"])
        nor_folder = os.path.join(PBR_ROOT, spec.get("nor_folder", spec["folder"]))
        diff_src = os.path.join(GARDEN_TEX, spec["picture"]) if "picture" in spec else os.path.join(folder, "diff.jpg")
        nor_src = os.path.join(nor_folder, "nor_gl.jpg")
        diff_out = _prepare_tinted_scan(diff_src, os.path.join(TEX_CACHE, f"{mname}_diff.png"), spec["size"], spec["tint"], spec["mix"], True)
        nor_out = _prepare_tinted_scan(nor_src, os.path.join(TEX_CACHE, f"{mname}_nor.png"), spec["size"], (1, 1, 1), 0.0, False) if os.path.exists(nor_src) else None

        nt = mat.node_tree
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.inputs["Roughness"].default_value = spec["rough"]
        bsdf.inputs["Metallic"].default_value = 0.0
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

        nd = nt.nodes.new("ShaderNodeTexImage")
        nd.image = bpy.data.images.load(diff_out, check_existing=True)
        nd.image.colorspace_settings.name = "sRGB"
        nt.links.new(nd.outputs["Color"], bsdf.inputs["Base Color"])

        if nor_out:
            nn = nt.nodes.new("ShaderNodeTexImage")
            nn.image = bpy.data.images.load(nor_out, check_existing=True)
            nn.image.colorspace_settings.name = "Non-Color"
            nmap = nt.nodes.new("ShaderNodeNormalMap")
            nmap.inputs["Strength"].default_value = spec["nor"]
            nt.links.new(nn.outputs["Color"], nmap.inputs["Color"])
            nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    # Clean simple solid materials (interior shadows, fan metal, green border, sky-blue rotunda windows)
    simple_overrides = {
        "Welcome_Green_Edge": ((0.035, 0.085, 0.025, 1.0), 0.92, 0.0),
        "Welcome_Interior_Cream": ((0.62, 0.53, 0.41, 1.0), 0.88, 0.0),
        "Welcome_Interior_Curtain": ((0.66, 0.59, 0.48, 1.0), 0.86, 0.0),
        "Welcome_Fan_Bronze": ((0.06, 0.048, 0.038, 1.0), 0.34, 0.82),
        "Welcome_Fan_Walnut": ((0.04, 0.026, 0.016, 1.0), 0.42, 0.04),
        "Welcome_Rotunda_SkyGlass": ((0.065, 0.24, 0.56, 1.0), 0.10, 0.16),
        "Welcome_Pool_Coping": ((0.50, 0.45, 0.37, 1.0), 0.68, 0.0),
    }

    # Garden textures composed from scanned leaves and blossoms (gen_garden_textures.py) + limestone slabs
    import numpy as np

    def _attach_proc_tex(mat_name: str, rgba_arr: np.ndarray, rough: float, metal: float = 0.0) -> None:
        m = bpy.data.materials.get(mat_name)
        if not m:
            return
        h_t, w_t = rgba_arr.shape[:2]
        out_p = os.path.join(TEX_CACHE, f"{mat_name}_proc.png")
        im_b = bpy.data.images.new(f"{mat_name}_Img", width=w_t, height=h_t, alpha=True)
        im_b.pixels.foreach_set(rgba_arr.astype(np.float32).ravel())
        im_b.filepath_raw = out_p
        im_b.file_format = "PNG"
        im_b.save()
        im_b.colorspace_settings.name = "sRGB"
        nt = m.node_tree
        nt.nodes.clear()
        out_n = nt.nodes.new("ShaderNodeOutputMaterial")
        bs = nt.nodes.new("ShaderNodeBsdfPrincipled")
        bs.inputs["Roughness"].default_value = rough
        bs.inputs["Metallic"].default_value = metal
        nt.links.new(bs.outputs["BSDF"], out_n.inputs["Surface"])
        ti = nt.nodes.new("ShaderNodeTexImage")
        ti.image = im_b
        nt.links.new(ti.outputs["Color"], bs.inputs["Base Color"])

    rng = np.random.default_rng(42)
    S = 512
    for m_n, tex_n, rgh, cut_out in (
        ("Welcome_Card_Plants", "garden-plants.png", 0.80, True),
        ("Welcome_Garden_HedgeTile", "hedge-tile.png", 0.88, False),
        ("Welcome_Garden_BedTile", "flower-tile.png", 0.88, False),
        ("Welcome_Garden_Mulch", "mulch-tile.png", 0.95, False),
        ("Welcome_Garden_MulchFar", "mulch-tile.png", 0.95, False),
        ("Welcome_Pool_Water", "pool-water.png", 0.07, False),
    ):
        nt = bpy.data.materials[m_n].node_tree
        nt.nodes.clear()
        out_n = nt.nodes.new("ShaderNodeOutputMaterial")
        bs = nt.nodes.new("ShaderNodeBsdfPrincipled")
        bs.inputs["Roughness"].default_value = rgh
        if rgh > 0.5:
            bs.inputs["Specular IOR Level"].default_value = 0.0
        nt.links.new(bs.outputs["BSDF"], out_n.inputs["Surface"])
        ti = nt.nodes.new("ShaderNodeTexImage")
        ti.image = bpy.data.images.load(os.path.join(GARDEN_TEX, tex_n), check_existing=True)
        nt.links.new(ti.outputs["Color"], bs.inputs["Base Color"])
        if cut_out:
            snap = nt.nodes.new("ShaderNodeMath")
            snap.operation = "ROUND"
            nt.links.new(ti.outputs["Alpha"], snap.inputs[0])
            nt.links.new(snap.outputs["Value"], bs.inputs["Alpha"])

    # 3. Warm pale limestone ashlar paving slabs with crisp stone joints & subtle per-slab variation.
    st = np.zeros((S, S, 4), dtype=np.float32)
    st[:, :, 3] = 1.0
    rows_s, cols_s = 4, 3
    sh, sw = S // rows_s, S // cols_s
    for r_i in range(rows_s):
        x_off = (sw // 2) if (r_i % 2 == 1) else 0
        for c_i in range(-1, cols_s + 1):
            x0 = max(0, c_i * sw + x_off)
            x1 = min(S, (c_i + 1) * sw + x_off)
            y0, y1 = r_i * sh, min(S, (r_i + 1) * sh)
            if x1 <= x0:
                continue
            tone = 0.82 + 0.10 * ((r_i * 7 + c_i * 13) % 5) / 4.0
            st[y0:y1, x0:x1, 0] = tone * 0.96
            st[y0:y1, x0:x1, 1] = tone * 0.91
            st[y0:y1, x0:x1, 2] = tone * 0.82
            # Subtle warm limestone pore speckle inside each slab
            noise = rng.normal(0.0, 0.018, (y1 - y0, x1 - x0, 1)).astype(np.float32)
            st[y0:y1, x0:x1, :3] = np.clip(st[y0:y1, x0:x1, :3] + noise, 0.0, 1.0)
            # Crisp warm-tan mortar joint lines along slab borders.
            st[y0:min(S, y0 + 5), x0:x1, :3] = (0.62, 0.58, 0.51)
            if x0 > 0:
                st[y0:y1, x0:min(S, x0 + 5), :3] = (0.62, 0.58, 0.51)
    _attach_proc_tex("Welcome_Garden_Stone", st, rough=0.72)
    _attach_proc_tex("Welcome_Garden_FarStone", st, rough=0.72)

    for mname, (rgba, rough, metal) in simple_overrides.items():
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

    # Architectural French door glass: the mirrored garden over the lit rooms behind
    dglass = bpy.data.materials.get("Welcome_Door_Glass")
    if dglass:
        nt = dglass.node_tree
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.inputs["Base Color"].default_value = (0.008, 0.010, 0.009, 1.0)
        bsdf.inputs["Metallic"].default_value = 0.0
        bsdf.inputs["Roughness"].default_value = 0.04
        bsdf.inputs["Alpha"].default_value = 0.58
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
        nt_tex = nt.nodes.new("ShaderNodeTexImage")
        nt_tex.image = bpy.data.images.load(os.path.join(GARDEN_TEX, "glass-view.png"), check_existing=True)
        nt.links.new(nt_tex.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = 1.0
        if hasattr(dglass, "blend_method"):
            dglass.blend_method = "BLEND"

    # Partition Welcome Front into 3 dedicated high-texel lightmap quadrants (~1cm/texel on front columns & door frames.)
    #   Q0: Welcome_Colonnade_Front (hero columns, door frames, porch & steps -> full 1024x1024 resolution, no blotches.)
    #   Q1: Welcome_Oval_Upper (2nd-floor oval house walls, windows & cornices)
    #   Q3: Welcome_Garden_Ground (paving, coping and bark with the shadows of hedges, cones and columns)
    #   Q2: Detail (balustrades, wrought iron rails, fluted columns, oval pilasters, statues & ceiling fans)
    objs = [o for o in col.objects if o.type == "MESH" and len(o.data.polygons) > 0]
    keep_sep = [o for o in objs if any(k in o.name.lower() for k in ("hedge", "boxwood", "lamp", "lantern", "quatrefoil_garden"))]
    for ko in keep_sep:
        if ko.name == "Welcome_Quatrefoil_Garden":
            _apply_world_box_uv(ko, density=0.35)
            # Finer ripples on the pool than slabs on the paving
            uv_w = ko.data.uv_layers.active.data
            for poly in ko.data.polygons:
                if poly.material_index == 1:
                    for li in poly.loop_indices:
                        co = ko.data.vertices[ko.data.loops[li].vertex_index].co
                        uv_w[li].uv = (co.x / 1.7, co.y / 1.7)
    hero_front = next(o for o in objs if o.name == "Welcome_Colonnade_Front")
    oval_upper = next(o for o in objs if o.name == "Welcome_Oval_Upper")
    garden_ground = next(o for o in objs if o.name == "Welcome_Garden_Ground")
    _apply_world_box_uv(garden_ground, density=0.35)
    detail_objs = [o for o in objs if o not in (hero_front, oval_upper, garden_ground) and o not in keep_sep]
    for o in (hero_front, oval_upper):
        o.data = o.data.copy()
        _apply_world_box_uv(o, density=0.50)
    bpy.ops.object.select_all(action="DESELECT")
    for o in detail_objs:
        o.data = o.data.copy()
        _apply_world_box_uv(o, density=0.50)
        o.select_set(True)
    bpy.context.view_layer.objects.active = detail_objs[0]
    bpy.ops.object.join()
    merged_detail = bpy.context.view_layer.objects.active
    merged_detail.name = "Doral_Welcome_Detail"
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Bake 2048px 1024-spp OIDN (albedo+normal) 8px-padded Cycles GI lightmap (one low sun from the right, as in the garden photo)
    scene = bpy.context.scene
    if scene.world and scene.world.use_nodes:
        bg = scene.world.node_tree.nodes.get("Background")
        if bg:
            bg.inputs["Strength"].default_value = 0.72
    for o in scene.objects:
        if o.type == "LIGHT" and o.data.type == "SUN":
            o.data.energy = 3.75
            o.data.color = (1.0, 0.98, 0.93)
            o.rotation_euler = (-SUN_TO).to_track_quat("-Z", "Y").to_euler()
    carpet_mat = bpy.data.materials.get("Welcome_Scarlet_Carpet")
    carpet_link = None
    carpet_bsdf = next((n for n in carpet_mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None) if carpet_mat and carpet_mat.use_nodes else None
    if carpet_bsdf and carpet_bsdf.inputs["Base Color"].is_linked:
        carpet_link = carpet_bsdf.inputs["Base Color"].links[0].from_socket
        carpet_mat.node_tree.links.remove(carpet_bsdf.inputs["Base Color"].links[0])
        carpet_bsdf.inputs["Base Color"].default_value = (0.24, 0.20, 0.17, 1.0)
    bake_objs = [hero_front, oval_upper, merged_detail, garden_ground]
    # Lit rooms behind the glass on both floors
    for lx_r in (-18.0, -9.0, 0.0, 9.0, 18.0):
        for lz_r in (3.52, 6.62):
            lamp = bpy.data.lights.new("Room_Light", type="AREA")
            lamp.shape, lamp.size, lamp.size_y, lamp.energy, lamp.color = "RECTANGLE", 6.0, 1.6, 230.0, (1.0, 0.88, 0.70)
            lamp_o = bpy.data.objects.new("Room_Light", lamp)
            lamp_o.location = (lx_r, 16.4 if abs(lx_r) < 10 else 17.4, lz_r)
            scene.collection.objects.link(lamp_o)
    lm_carrier = bake_venue_gi_lightmap(
        bake_objs,
        os.path.join(SOURCE_DIR, "welcome_lm_gi.png"),
        scene.collection,
        res=2048,
        samples=1024,
        margin=8,
        img_name="WelcomeLmGi",
    )
    if carpet_bsdf and carpet_link is not None:
        carpet_mat.node_tree.links.new(carpet_link, carpet_bsdf.inputs["Base Color"])

    env_carrier = None

    info = {
        "part": PART_ID,
        "origin_gltf": [0.0, 0.0, 0.0],
        "spec": os.path.join(PARTS_ROOT, "oval-house-spec.json"),
        "lods": {},
        "sources": "3-level oval clubhouse and side wings + 2048px 1024-spp OIDN Cycles GI",
    }
    for lod_name, ratio in (("near", 1.0), ("mid", 0.42), ("far", 0.18)):
        bpy.ops.object.select_all(action="DESELECT")
        dup_det = merged_detail.copy()
        dup_det.data = merged_detail.data.copy()
        bpy.context.scene.collection.objects.link(dup_det)
        if ratio < 0.99:
            mod = dup_det.modifiers.new("Decimate", type="DECIMATE")
            mod.ratio = ratio
            mod.delimit = {"UV"}
            bpy.context.view_layer.objects.active = dup_det
            bpy.ops.object.modifier_apply(modifier=mod.name)
        dup_det.data.validate(verbose=False)
        exp_objs = [hero_front, oval_upper, dup_det, garden_ground, lm_carrier] + (keep_sep if lod_name != "far" else [])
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
        bpy.context.view_layer.objects.active = hero_front
        glb_path = os.path.join(PART_DIR, f"{PART_ID}-{lod_name}.glb")
        bpy.ops.export_scene.gltf(
            filepath=glb_path,
            use_selection=True,
            export_format="GLB",
            export_apply=True,
            export_yup=True,
            export_materials="EXPORT",
            export_image_format="WEBP",
            export_image_quality=78,
            export_texcoords=True,
            export_normals=True,
            export_vertex_color="ACTIVE",
            export_meshopt_compression_enable=True,
        )
        size_kb = round(os.path.getsize(glb_path) / 1024.0, 1)
        info["lods"][lod_name] = {"tris": tris, "size_kb": size_kb, "file": os.path.basename(glb_path)}
        print(f"EXPORTED {PART_ID}-{lod_name}.glb | tris={tris} | {size_kb} KB")
        mt = dup_det.data
        bpy.data.objects.remove(dup_det, do_unlink=True)
        bpy.data.meshes.remove(mt, do_unlink=True)

    with open(os.path.join(PART_DIR, "sheet.json"), "w") as f:
        json.dump(info, f, indent=2)
    return info
