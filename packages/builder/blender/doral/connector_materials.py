from __future__ import annotations

import json
import math
import os
import sys
import bmesh
import bpy
from mathutils import Matrix, Vector

THIS_DIR = os.path.dirname(os.path.abspath(__file__))
if THIS_DIR not in sys.path:
    sys.path.insert(0, THIS_DIR)

from materials import PBR_ROOT, make_emissive, make_metal
from classical_parts import TAU, _box_bm, _lathe_bm, _link, create_corinthian_column_mesh
from venue_lightmap import bake_venue_gi_lightmap

SOURCE_DIR = os.environ.get("DORAL_SOURCES", "") + "/blender"
BTEX_DIR = os.path.join(SOURCE_DIR, "bilateral-tex")
TEX_CACHE = os.path.join(SOURCE_DIR, "baked-tex-connector")
PARTS_ROOT = os.environ.get("DORAL_PARTS", "")
PART_ID = "venue-summit-connector"
PART_DIR = os.path.join(PARTS_ROOT, PART_ID)


def _make_scan_mat(
    name: str,
    folder: str,
    tint: tuple[float, float, float],
    mix: float,
    rough: float,
    nor_str: float = 0.22,
    nor_folder: str | None = None,
) -> bpy.types.Material:
    os.makedirs(TEX_CACHE, exist_ok=True)
    src_diff = os.path.join(PBR_ROOT, folder, "diff.jpg")
    nf = nor_folder or folder
    src_nor = os.path.join(PBR_ROOT, nf, "nor_gl.jpg")
    dst_diff = os.path.join(TEX_CACHE, f"{name}_diff.png")
    img = bpy.data.images.load(src_diff, check_existing=False)
    img.scale(512, 512)
    px = list(img.pixels[:])
    tr, tg, tb = tint
    imix = 1.0 - mix
    for i in range(0, len(px), 4):
        px[i] = min(1.0, px[i] * imix + tr * mix)
        px[i + 1] = min(1.0, px[i + 1] * imix + tg * mix)
        px[i + 2] = min(1.0, px[i + 2] * imix + tb * mix)
    img.pixels.foreach_set(px)
    img.filepath_raw = dst_diff
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)

    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bs = nt.nodes["Principled BSDF"]
    bs.inputs["Roughness"].default_value = rough
    if "Sheen Weight" in bs.inputs:
        bs.inputs["Sheen Weight"].default_value = 0.0
    td = nt.nodes.new("ShaderNodeTexImage")
    td.image = bpy.data.images.load(dst_diff, check_existing=True)
    td.image.colorspace_settings.name = "sRGB"
    nt.links.new(td.outputs["Color"], bs.inputs["Base Color"])
    if os.path.exists(src_nor) and nor_str > 0.0:
        dst_nor = os.path.join(TEX_CACHE, f"{name}_nor.png")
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
        nt.links.new(nm.outputs["Normal"], bs.inputs["Normal"])
    return m


def _make_img_mat(name: str, path: str, rough: float = 0.88) -> bpy.types.Material:
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bs = nt.nodes["Principled BSDF"]
    bs.inputs["Roughness"].default_value = rough
    if "Sheen Weight" in bs.inputs:
        bs.inputs["Sheen Weight"].default_value = 0.0
    if "Specular IOR Level" in bs.inputs:
        bs.inputs["Specular IOR Level"].default_value = 0.06
    td = nt.nodes.new("ShaderNodeTexImage")
    td.image = bpy.data.images.load(path, check_existing=True)
    td.image.colorspace_settings.name = "sRGB"
    nt.links.new(td.outputs["Color"], bs.inputs["Base Color"])
    return m


def _apply_box_uv(mesh: bpy.types.Mesh, density: float = 0.45, skip_mat_indices: set[int] | None = None) -> None:
    bm = bmesh.new()
    bm.from_mesh(mesh)
    uv = bm.loops.layers.uv.get("UVMap") or bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        if skip_mat_indices and f.material_index in skip_mat_indices:
            continue
        n = f.normal.normalized()
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            p = loop.vert.co
            if az >= ax and az >= ay:
                loop[uv].uv = (p.x * density, p.y * density)
            elif ax >= ay:
                loop[uv].uv = (p.y * density, p.z * density)
            else:
                loop[uv].uv = (p.x * density, p.z * density)
    bm.to_mesh(mesh)
    bm.free()
