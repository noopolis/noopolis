from __future__ import annotations

import json
import math
import os
import sys
import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

THIS_DIR = os.path.dirname(os.path.abspath(__file__))
if THIS_DIR not in sys.path:
    sys.path.insert(0, THIS_DIR)

from materials import PBR_ROOT
from build_plenary_hall import SEAT_PLATE_INDICES, SEAT_START_ANGLE, _seat_angles
from glb_precision import keep_fine_positions
from plenary_real_size import HALL_SCALE, TABLE_DROP, hall_point, lights_to_real_size
from venue_lightmap import bake_venue_gi_lightmap

SOURCE_DIR = os.environ.get("DORAL_SOURCES", "") + "/blender"
BLEND_IN = os.path.join(SOURCE_DIR, "doral-plenary-hall.blend")
TEX_CACHE = os.path.join(SOURCE_DIR, "baked-tex-plenary")
PARTS_ROOT = os.environ.get("DORAL_PARTS", "")
PART_ID = "venue-plenary-hall"
SEATS_PART_ID = "venue-plenary-seats"
PART_DIR = os.path.join(PARTS_ROOT, PART_ID)

COUNTRIES = [
    "UNITED STATES", "CHINA", "UNITED KINGDOM", "TURKIYE",
    "AFRICAN UNION", "ARGENTINA", "AUSTRALIA", "BRAZIL",
    "CANADA", "EUROPEAN UNION", "FRANCE", "GERMANY",
    "INDIA", "INDONESIA", "ITALY", "JAPAN",
    "MEXICO", "RUSSIA", "SAUDI ARABIA", "SOUTH KOREA",
    "ARMENIA", "AZERBAIJAN", "EGYPT", "FINLAND",
    "IRELAND", "KAZAKHSTAN", "KENYA", "NETHERLANDS",
    "NIGERIA", "NORWAY", "POLAND", "QATAR",
    "SINGAPORE", "SPAIN", "SWITZERLAND", "UAE",
    "UZBEKISTAN", "VIETNAM", "UNITED NATIONS", "WORLD BANK",
]

# Scanned PBR materials calibrated for Cycles GI lightmap multiplication (cream chairs, warm taupe curtain.)
# Note: Plenary_Walnut & Plenary_Walnut_Apron use crisp authored walnut-grain.png directly (preserved below!).
GLTF_SCANNED_SPECS: dict[str, dict] = {
    "Plenary_Walnut_Dark": {"folder": "wood_table_worn", "size": 256, "tint": (0.14, 0.068, 0.038), "mix": 0.72, "rough": 0.42, "nor": 0.28, "coat": 0.0},
    "Plenary_Cream_Leather": {"folder": "leather_white", "size": 512, "tint": (0.845, 0.655, 0.66), "mix": 0.76, "rough": 0.46, "nor": 0.26, "coat": 0.0},
    "Plenary_Ivory_Wall": {"folder": "white_plaster_02", "size": 512, "tint": (0.79, 0.675, 0.70), "mix": 0.88, "rough": 0.86, "nor": 0.10, "coat": 0.0},
    "Plenary_Ceiling_White": {"folder": "white_plaster_02", "size": 512, "tint": (0.86, 0.84, 0.80), "mix": 0.88, "rough": 0.86, "nor": 0.10, "coat": 0.0},
    "Plenary_Taupe_Curtain": {"folder": "white_plaster_02", "picture": "curtain-pleat.png", "nor_folder": "fabric_pattern_07", "size": 512, "rough": 0.86, "nor": 0.65, "coat": 0.0},
    "Plenary_Base_Oak": {"folder": "wood_table_worn", "size": 256, "tint": (0.62, 0.52, 0.44), "mix": 0.78, "rough": 0.70, "nor": 0.12, "coat": 0.0},
    "Plenary_Folder_Leather": {"folder": "leather_white", "size": 256, "tint": (0.06, 0.05, 0.045), "mix": 0.88, "rough": 0.44, "nor": 0.25, "coat": 0.0},
}

# Authored image-texture materials whose TEX_IMAGE -> Base Color link MUST be preserved verbatim
PRESERVE_IMAGE_MAT_PREFIXES = (
    "Plenary_Stage_Backdrop", "Plenary_Column_G20", "Plenary_Nameplates_Atlas",
    "Plenary_Flag_", "Plenary_Walnut", "Plenary_Walnut_Apron",
    "Plenary_Navy_Carpet", "Plenary_Summit_Screen",
)


def _prepare_tinted_image(src_path: str, dst_path: str, size: int, tint: tuple[float, float, float], mix: float, is_color: bool) -> str:
    if is_color:
        dst_path = dst_path.replace(".png", "_" + "_".join(f"{c:g}" for c in (*tint, mix)) + ".png")
    if os.path.exists(dst_path) and os.path.getsize(dst_path) > 512:
        return dst_path
    img = bpy.data.images.load(src_path, check_existing=False)
    img.scale(size, size)
    if is_color:
        px = list(img.pixels[:])
        tr, tg, tb = tint
        imix = 1.0 - mix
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


def _pleat_picture(path: str) -> str:
    """One curtain pleat from side to side: bright where it bulges into the room, dark in the valley, with woven threads."""
    size = 512
    side = (np.arange(size) + 0.5) / size
    bulge = 0.5 - 0.5 * np.sin(side * 2 * math.pi)
    rng = np.random.default_rng(6)
    threads = 1.0 + 0.035 * rng.standard_normal((1, size)) + 0.030 * rng.standard_normal((size, 1)) + 0.025 * rng.standard_normal((size, size))
    cloth = (0.70 + 0.52 * bulge ** 1.2)[None, :] * threads
    px = np.ones((size, size, 4), np.float32)
    px[:, :, :3] = np.clip(cloth[:, :, None] * np.array([0.462, 0.372, 0.335]), 0, 1)
    img = bpy.data.images.new("Curtain_Pleat", size, size)
    img.pixels.foreach_set(px.ravel())
    img.filepath_raw, img.file_format = path, "PNG"
    img.save()
    bpy.data.images.remove(img)
    return path


def _hang_flat(obj: bpy.types.Object) -> list[tuple[int, float]]:
    """Pull the pleats flat for the light bake, a pleat is only a few texels wide, and give back their true depths."""
    mesh = obj.data
    cloth = {i for i, m in enumerate(mesh.materials) if m.name == "Plenary_Taupe_Curtain"}
    depths = [(v, mesh.vertices[v].co.y) for v in sorted({v for p in mesh.polygons if p.material_index in cloth for v in p.vertices})]
    for v, _ in depths:
        mesh.vertices[v].co.y = 9.35 * HALL_SCALE
    return depths


def _convert_materials_for_gltf() -> None:
    os.makedirs(TEX_CACHE, exist_ok=True)
    for mname, spec in GLTF_SCANNED_SPECS.items():
        mat = bpy.data.materials.get(mname)
        if mat is None:
            continue
        folder = os.path.join(PBR_ROOT, spec["folder"])
        nor_folder = os.path.join(PBR_ROOT, spec.get("nor_folder", spec["folder"]))
        sz = spec["size"]
        diff_src = os.path.join(folder, "diff.jpg")
        nor_src = os.path.join(nor_folder, "nor_gl.jpg")
        rough_src = os.path.join(nor_folder, "rough.jpg")

        diff_out = _pleat_picture(os.path.join(TEX_CACHE, spec["picture"])) if "picture" in spec else _prepare_tinted_image(diff_src, os.path.join(TEX_CACHE, f"{mname}_diff.png"), sz, spec["tint"], spec["mix"], True)
        nor_out = _prepare_tinted_image(nor_src, os.path.join(TEX_CACHE, f"{mname}_nor.png"), sz, (1, 1, 1), 0.0, False) if os.path.exists(nor_src) else None
        rough_out = _prepare_tinted_image(rough_src, os.path.join(TEX_CACHE, f"{mname}_rough.png"), sz, (1, 1, 1), 0.0, False) if os.path.exists(rough_src) else None

        nt = mat.node_tree
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.inputs["Roughness"].default_value = spec["rough"]
        if "Coat Weight" in bsdf.inputs and spec["coat"] > 0.0:
            bsdf.inputs["Coat Weight"].default_value = spec["coat"]
            bsdf.inputs["Coat Roughness"].default_value = 0.22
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

    # Clean glTF glossy cobalt glass & clear glass (no heavy WebGL transmission pass needed.)
    cobalt = bpy.data.materials.get("Plenary_Cobalt_Bottle")
    if cobalt:
        nt = cobalt.node_tree
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.inputs["Base Color"].default_value = (0.03, 0.14, 0.72, 1.0)
        bsdf.inputs["Metallic"].default_value = 0.18
        bsdf.inputs["Roughness"].default_value = 0.06
        bsdf.inputs["Alpha"].default_value = 0.86
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
        if hasattr(cobalt, "blend_method"):
            cobalt.blend_method = "BLEND"

    cglass = bpy.data.materials.get("Plenary_Clear_Glass")
    if cglass:
        nt = cglass.node_tree
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.inputs["Base Color"].default_value = (0.86, 0.92, 0.96, 1.0)
        bsdf.inputs["Roughness"].default_value = 0.05
        bsdf.inputs["Alpha"].default_value = 0.35
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
        if hasattr(cglass, "blend_method"):
            cglass.blend_method = "BLEND"

    # Keep cloth/metal/emissive materials clean for glTF; NEVER unlink authored image textures.
    for mat in bpy.data.materials:
        if mat.name in GLTF_SCANNED_SPECS or mat.name in ("Plenary_Cobalt_Bottle", "Plenary_Clear_Glass"):
            continue
        if mat.name.startswith(PRESERVE_IMAGE_MAT_PREFIXES):
            continue
        if not mat.use_nodes:
            continue
        bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if bsdf is None:
            continue
        for inp_name in ("Base Color", "Roughness", "Normal"):
            inp = bsdf.inputs.get(inp_name)
            if inp and inp.is_linked:
                for lk in list(inp.links):
                    mat.node_tree.links.remove(lk)


def _apply_world_box_uv_if_needed(obj: bpy.types.Object, tex_density: float = 0.55) -> None:
    """Apply world-scale box UVs ONLY to faces that lack authored signage/flag/nameplate UVs."""
    mesh = obj.data
    if not isinstance(mesh, bpy.types.Mesh) or len(mesh.polygons) == 0:
        return
    # Skip objects whose UVs are authored (stage wall, columns, flags, walnut tables, curtains, ballroom shell/fixtures)
    if any(k in obj.name for k in ("Stage_Wall", "G20_Column", "Flag_", "Oval_Table", "Peninsula_Tables", "Curtain_", "Ballroom_Shell", "Ballroom_Fixtures", "Stage_Sign_")):
        return
    # On SeatProps, preserve mat_idx == 0 (Plenary_Nameplates_Atlas) UVs verbatim.
    is_seat_props = obj.name.startswith("SeatProps_")
    bm = bmesh.new()
    bm.from_mesh(mesh)
    uv_layer = bm.loops.layers.uv.get("UVMap") or bm.loops.layers.uv.new("UVMap")
    mw = obj.matrix_world
    for f in bm.faces:
        if is_seat_props and f.material_index == 0:
            continue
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


def _drop_unseen_sides(room: bpy.types.Object) -> None:
    """Outer and buried sides of the room boxes take half of the light picture and nobody can see them."""
    bm = bmesh.new()
    bm.from_mesh(room.data)
    bm.normal_update()
    tree = BVHTree.FromBMesh(bm)

    def seen(f: bmesh.types.BMFace) -> bool:
        a = f.verts[0].co
        for b, c in zip(f.verts[1:], f.verts[2:]):
            for i in range(12):
                for j in range(12 - i):
                    p = a + (b.co - a) * ((i + 0.31) / 12) + (c.co - a) * ((j + 0.37) / 12)
                    normal = tree.ray_cast(p + f.normal * 0.001, f.normal)[1]
                    if normal is not None and normal.dot(f.normal) < 0:
                        return True
        return False

    unseen = [f for f in bm.faces if not seen(f)]
    print("UNSEEN_SIDES", len(unseen), "of", len(bm.faces), round(sum(f.calc_area() for f in unseen)), "of", round(sum(f.calc_area() for f in bm.faces)), "m2")
    bmesh.ops.delete(bm, geom=unseen, context="FACES")
    bm.to_mesh(room.data)
    bm.free()


def _join_objects(objs: list[bpy.types.Object], out_name: str) -> bpy.types.Object:
    singles = []
    for o in objs:
        o.data = o.data.copy()
        _apply_world_box_uv_if_needed(o)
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
