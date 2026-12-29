"""Bake Cycles AO/GI and export glTF 2.0 WebP PBR venue parts (near, mid, far) for Builder.

Run headless:
  blender --background --python-exit-code 1 --python packages/builder/blender/doral/export_venue_glbs.py
"""
from __future__ import annotations

import json
import math
import os
import shutil
import sys
import bmesh
import bpy
from mathutils import Vector

THIS_DIR = os.path.dirname(os.path.abspath(__file__))
if THIS_DIR not in sys.path:
    sys.path.insert(0, THIS_DIR)

from materials import PBR_ROOT

SOURCE_DIR = os.environ.get("DORAL_SOURCES", "") + "/blender"
BLEND_IN = os.path.join(SOURCE_DIR, "doral-entrance-venue.blend")
TEX_CACHE = os.path.join(SOURCE_DIR, "baked-tex")
PARTS_ROOT = os.environ.get("DORAL_PARTS", "")
BUILDER_VENUES = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../src/worlds/shared/three/venues")

# Material calibration specs for glTF 2.0 export (measured warm Florida cream stucco #f0e2c6 from the photos.)
GLTF_SCANNED_SPECS: dict[str, dict] = {
    "Doral_Cream_Stucco": {"folder": "white_plaster_02", "size": 512, "tint": (0.94, 0.88, 0.77), "mix": 0.86, "rough": 0.76, "nor": 0.42},
    "Doral_Carved_Limestone": {"folder": "white_plaster_02", "size": 512, "tint": (0.97, 0.93, 0.85), "mix": 0.88, "rough": 0.66, "nor": 0.36},
    "Doral_Travertine": {"folder": "marble_01", "size": 512, "tint": (0.92, 0.84, 0.71), "mix": 0.80, "rough": 0.60, "nor": 0.34},
    "Doral_Coffered_Soffit": {"folder": "white_plaster_02", "size": 512, "tint": (0.96, 0.90, 0.79), "mix": 0.84, "rough": 0.80, "nor": 0.22},
    "Doral_Terracotta_Tiles": {"folder": "clay_roof_tiles_02", "size": 1024, "tint": (0.82, 0.36, 0.18), "mix": 0.42, "rough": 0.68, "nor": 1.15},
    "Doral_Terracotta_Ridge": {"folder": "roof_tiles_14", "size": 512, "tint": (0.78, 0.34, 0.16), "mix": 0.45, "rough": 0.68, "nor": 0.85},
    "Doral_Roof_Deck": {"folder": "pavement_02", "size": 512, "tint": (0.92, 0.88, 0.80), "mix": 0.62, "rough": 0.84, "nor": 0.32},
    "Doral_Porch_Stone": {"folder": "rock_tile_floor", "size": 512, "tint": (0.94, 0.88, 0.78), "mix": 0.50, "rough": 0.60, "nor": 0.58},
    "Doral_Window_Frame": {"folder": "white_plaster_02", "size": 256, "tint": (0.98, 0.96, 0.92), "mix": 0.90, "rough": 0.36, "nor": 0.10},
    "Doral_Interior_Warm": {"folder": "beige_wall_001", "size": 256, "tint": (0.06, 0.052, 0.042), "mix": 0.88, "rough": 0.92, "nor": 0.10},
}


def _prepare_tinted_image(src_path: str, dst_path: str, size: int, tint: tuple[float, float, float], mix: float, is_color: bool) -> str:
    """Resize and tint a Poly Haven texture using Blender Image API so glTF exports exact calibrated WebP maps."""
    if os.path.exists(dst_path) and os.path.getsize(dst_path) > 512:
        return dst_path
    img = bpy.data.images.load(src_path, check_existing=False)
    img.scale(size, size)
    if is_color:
        px = list(img.pixels[:])
        tr, tg, tb = tint
        imix = 1.0 - mix
        # Apply linear tint blend directly in pixel buffer
        for i in range(0, len(px), 4):
            px[i] = min(1.0, px[i] * imix + tr * mix)
            px[i + 1] = min(1.0, px[i + 1] * imix + tg * mix)
            px[i + 2] = min(1.0, px[i + 2] * imix + tb * mix)
        img.pixels.foreach_set(px)
    img.filepath_raw = dst_path
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)
    return dst_path


def _convert_materials_for_gltf() -> None:
    """Rebuild all Doral materials as clean glTF 2.0 Principled BSDF graphs with baked tinted textures."""
    os.makedirs(TEX_CACHE, exist_ok=True)
    for mname, spec in GLTF_SCANNED_SPECS.items():
        mat = bpy.data.materials.get(mname)
        if mat is None:
            continue
        folder = os.path.join(PBR_ROOT, spec["folder"])
        sz = spec["size"]
        diff_src = os.path.join(folder, "diff.jpg")
        nor_src = os.path.join(folder, "nor_gl.jpg")
        rough_src = os.path.join(folder, "rough.jpg")

        diff_out = _prepare_tinted_image(diff_src, os.path.join(TEX_CACHE, f"{mname}_diff.png"), sz, spec["tint"], spec["mix"], True)
        nor_out = _prepare_tinted_image(nor_src, os.path.join(TEX_CACHE, f"{mname}_nor.png"), sz, (1, 1, 1), 0.0, False) if os.path.exists(nor_src) else None
        rough_out = _prepare_tinted_image(rough_src, os.path.join(TEX_CACHE, f"{mname}_rough.png"), sz, (1, 1, 1), 0.0, False) if os.path.exists(rough_src) else None

        nt = mat.node_tree
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.inputs["Roughness"].default_value = spec["rough"]
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

        n_diff = nt.nodes.new("ShaderNodeTexImage")
        n_diff.image = bpy.data.images.load(diff_out, check_existing=True)
        n_diff.image.colorspace_settings.name = "sRGB"
        nt.links.new(n_diff.outputs["Color"], bsdf.inputs["Base Color"])

        if rough_out:
            n_r = nt.nodes.new("ShaderNodeTexImage")
            n_r.image = bpy.data.images.load(rough_out, check_existing=True)
            n_r.image.colorspace_settings.name = "Non-Color"
            nt.links.new(n_r.outputs["Color"], bsdf.inputs["Roughness"])

        if nor_out:
            n_n = nt.nodes.new("ShaderNodeTexImage")
            n_n.image = bpy.data.images.load(nor_out, check_existing=True)
            n_n.image.colorspace_settings.name = "Non-Color"
            nmap = nt.nodes.new("ShaderNodeNormalMap")
            nmap.inputs["Strength"].default_value = spec["nor"]
            nt.links.new(n_n.outputs["Color"], nmap.inputs["Color"])
            nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    # Convert Doral_Glass to clean glTF Principled BSDF (dark bronze-tinted mirror-reflective architectural glass.)
    glass = bpy.data.materials.get("Doral_Glass")
    if glass is not None:
        nt = glass.node_tree
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.inputs["Base Color"].default_value = (0.04, 0.055, 0.075, 1.0)
        bsdf.inputs["Metallic"].default_value = 0.28
        bsdf.inputs["Roughness"].default_value = 0.04
        bsdf.inputs["IOR"].default_value = 1.52
        bsdf.inputs["Alpha"].default_value = 0.72
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
        glass.blend_method = "BLEND" if hasattr(glass, "blend_method") else "HASHED"

    # Simplify cloth materials (carpet, curtains, flags, foliage) to clean glTF Principled BSDF with no unsupported procedural chains
    for mat in bpy.data.materials:
        if mat.name in GLTF_SCANNED_SPECS or mat.name == "Doral_Glass":
            continue
        if not mat.use_nodes:
            continue
        bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if bsdf is None:
            continue
        # Disconnect any complex procedural links on cloth/foliage that glTF exporter drops
        for inp_name in ("Base Color", "Roughness", "Normal"):
            inp = bsdf.inputs.get(inp_name)
            if inp and inp.is_linked:
                for lk in list(inp.links):
                    mat.node_tree.links.remove(lk)


def _apply_world_box_uv(obj: bpy.types.Object, tex_density: float = 0.32) -> None:
    """Generate world-scale triplanar/box UVs for faces lacking authored slope UVs (preserves terracotta roof UVs)."""
    mesh = obj.data
    if not isinstance(mesh, bpy.types.Mesh) or len(mesh.polygons) == 0:
        return
    # Preserve authored UVMap on terracotta roofs
    if "Terracotta" in obj.name or "Roof" in obj.name:
        if mesh.uv_layers:
            return
    bm = bmesh.new()
    bm.from_mesh(mesh)
    uv_layer = bm.loops.layers.uv.verify()
    mw = obj.matrix_world
    for f in bm.faces:
        n = (mw.to_3x3() @ f.normal).normalized()
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            wp = mw @ loop.vert.co
            if az >= ax and az >= ay:
                loop[uv_layer].uv = (wp.x * tex_density, wp.y * tex_density)
            elif ax >= ay:
                loop[uv_layer].uv = (wp.y * tex_density, wp.z * tex_density)
            else:
                loop[uv_layer].uv = (wp.x * tex_density, wp.z * tex_density)
    bm.to_mesh(mesh)
    bm.free()


def _join_collection_to_single_mesh(col_name: str, out_name: str) -> bpy.types.Object:
    """Realize transforms and merge all mesh objects in a collection into one clean mesh."""
    col = bpy.data.collections[col_name]
    objs = [o for o in col.objects if o.type == "MESH" and len(o.data.polygons) > 0]
    # Make single-user copies before applying UVs and joining
    singles = []
    for o in objs:
        o.data = o.data.copy()
        _apply_world_box_uv(o, tex_density=0.34)
        singles.append(o)

    bpy.ops.object.select_all(action="DESELECT")
    for o in singles:
        o.select_set(True)
    bpy.context.view_layer.objects.active = singles[0]
    bpy.ops.object.join()
    merged = bpy.context.view_layer.objects.active
    merged.name = out_name
    merged.data.name = out_name + "_Mesh"
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return merged


def _bake_cycles_ao_to_vertex_colors(objs: list[bpy.types.Object]) -> None:
    """Bake real Cycles ray-traced Ambient Occlusion into vertex colors (COLOR_0) on Metal GPU."""
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "GPU"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.refresh_devices()
    for dev in prefs.devices:
        dev.use = (dev.type == "METAL")
    scene.cycles.samples = 24
    scene.render.bake.target = "VERTEX_COLORS"
    scene.render.bake.margin = 2

    # Ensure world has subtle white dome for clean AO baking
    if scene.world is None:
        scene.world = bpy.data.worlds.new("AO_World")
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (1.0, 1.0, 1.0, 1.0)
        bg.inputs["Strength"].default_value = 1.0

    for obj in objs:
        mesh = obj.data
        ca = mesh.color_attributes.get("Col") or mesh.color_attributes.new(name="Col", type="BYTE_COLOR", domain="CORNER")
        mesh.color_attributes.active_color = ca
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        try:
            bpy.ops.object.bake(type="AO")
            # Lift dark corners warmly (0.64..1.0) with warm Florida cream bounce so sunlit clubhouse NEVER reads as grey concrete.
            for item in ca.data:
                v = 0.64 + 0.36 * item.color[0]
                item.color = (min(1.0, v * 1.04), min(1.0, v * 1.00), min(1.0, v * 0.91), 1.0)
            print(f"BAKED Cycles AO -> {obj.name} ({len(mesh.polygons)} polys)")
        except Exception as e:
            print(f"WARN AO bake skipped on {obj.name}: {e}")


def _export_lods(obj: bpy.types.Object, part_id: str, ratios: tuple[float, float, float] = (1.0, 0.35, 0.12)) -> dict:
    """Export near, mid, far WebP-packed GLBs plus sheet.json to g20-parts/<part_id>/."""
    part_dir = os.path.join(PARTS_ROOT, part_id)
    os.makedirs(part_dir, exist_ok=True)
    info = {"part": part_id, "lods": {}, "sources": "OSM footprints + Poly Haven CC0 2K PBR scans + Cycles Metal AO bake"}

    for lod_name, ratio in zip(("near", "mid", "far"), ratios):
        # Work on a duplicate so original high-res mesh stays clean
        bpy.ops.object.select_all(action="DESELECT")
        dup = obj.copy()
        dup.data = obj.data.copy()
        bpy.context.scene.collection.objects.link(dup)
        dup.select_set(True)
        bpy.context.view_layer.objects.active = dup

        if ratio < 0.99:
            mod = dup.modifiers.new("Decimate", type="DECIMATE")
            mod.ratio = ratio
            bpy.ops.object.modifier_apply(modifier=mod.name)
        dup.data.validate(verbose=False)

        # Count triangles cleanly
        bm = bmesh.new()
        bm.from_mesh(dup.data)
        bmesh.ops.triangulate(bm, faces=bm.faces)
        tris = len(bm.faces)
        bm.free()

        glb_path = os.path.join(part_dir, f"{part_id}-{lod_name}.glb")
        bpy.ops.export_scene.gltf(
            filepath=glb_path,
            use_selection=True,
            export_format="GLB",
            export_apply=True,
            export_yup=True,
            export_materials="EXPORT",
            export_image_format="WEBP",
            export_image_quality=72,
            export_texcoords=True,
            export_normals=True,
            export_vertex_color="ACTIVE",
            export_meshopt_compression_enable=True,
        )
        size_kb = round(os.path.getsize(glb_path) / 1024.0, 1)
        info["lods"][lod_name] = {"tris": tris, "size_kb": size_kb, "file": os.path.basename(glb_path)}
        print(f"EXPORTED {part_id}-{lod_name}.glb | tris={tris} | {size_kb} KB")

        # Cleanup duplicate
        mesh_tmp = dup.data
        bpy.data.objects.remove(dup, do_unlink=True)
        bpy.data.meshes.remove(mesh_tmp, do_unlink=True)

    with open(os.path.join(part_dir, "sheet.json"), "w") as f:
        json.dump(info, f, indent=2)
    return info


def main() -> None:
    bpy.ops.wm.open_mainfile(filepath=BLEND_IN)
    _convert_materials_for_gltf()

    porte = _join_collection_to_single_mesh("Venue_PorteCochere", "Doral_PorteCochere")
    club = _join_collection_to_single_mesh("Venue_Clubhouse", "Doral_Clubhouse")
    lodges = _join_collection_to_single_mesh("Venue_Lodges", "Doral_LodgesNorth")

    _bake_cycles_ao_to_vertex_colors([porte, club, lodges])

    # Export with Meshopt compression + tight WebGL triangle budgets (total entrance venue < 4.5 MB!):
    s_porte = _export_lods(porte, "venue-porte-cochere", ratios=(0.75, 0.30, 0.10))
    s_club = _export_lods(club, "venue-clubhouse", ratios=(0.15, 0.06, 0.025))
    s_lodges = _export_lods(lodges, "venue-lodges-north", ratios=(0.12, 0.05, 0.02))

    # Copy runtime-ready GLBs into Builder's shared/three/venues/ for direct Three.js mounting.
    os.makedirs(BUILDER_VENUES, exist_ok=True)
    for pid in ("venue-porte-cochere", "venue-clubhouse", "venue-lodges-north"):
        for lod in ("near", "mid"):
            src = os.path.join(PARTS_ROOT, pid, f"{pid}-{lod}.glb")
            if os.path.exists(src):
                shutil.copy2(src, os.path.join(BUILDER_VENUES, f"{pid}-{lod}.glb"))

    print("ALL_EXPORTS_DONE", json.dumps({"porte": s_porte["lods"], "club": s_club["lods"], "lodges": s_lodges["lods"]}))


if __name__ == "__main__":
    main()
