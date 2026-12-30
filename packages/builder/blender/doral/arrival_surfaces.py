import json
import math
import os
import random
import sys
import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import arrival_photo_objects as things  # noqa: E402
import arrival_photo_palms as palms  # noqa: E402
import arrival_photo_surfaces as surfaces  # noqa: E402

OUT_DIR = os.path.join(os.environ.get("DORAL_PARTS", ""), "entrance-porch")
RESECTION_JSON = os.path.join(os.environ.get("DORAL_PARTS", ""), "entrance-builder-verify/arrival-camera-resection.json")
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def _hash2(ix, iy, seed=0):
    n = (ix * 374761393 + iy * 668265263 + seed * 1442695041) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((n ^ (n >> 16)) & 0xFFFF) / 65535.0


def _vnoise(x, y, seed=0):
    ix, iy = int(math.floor(x)), int(math.floor(y))
    fx, fy = x - ix, y - iy
    u = fx * fx * (3.0 - 2.0 * fx)
    v = fy * fy * (3.0 - 2.0 * fy)
    a = _hash2(ix, iy, seed)
    b = _hash2(ix + 1, iy, seed)
    c = _hash2(ix, iy + 1, seed)
    d = _hash2(ix + 1, iy + 1, seed)
    return a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v


def _fbm(x, y, seed=0, octs=4):
    val, amp, freq = 0.0, 0.5, 1.0
    for o in range(octs):
        val += amp * _vnoise(x * freq, y * freq, seed + o * 19)
        freq *= 2.03
        amp *= 0.5
    return val


def _voronoi_edge(x, y, seed=0):
    ix, iy = int(math.floor(x)), int(math.floor(y))
    d1, d2 = 9.0, 9.0
    best_id = 0
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            cx, cy = ix + dx, iy + dy
            px = cx + 0.16 + 0.68 * _hash2(cx, cy, seed)
            py = cy + 0.16 + 0.68 * _hash2(cx, cy, seed + 53)
            dd = math.hypot(x - px, y - py)
            if dd < d1:
                d2, d1 = d1, dd
                best_id = (cx * 73856093) ^ (cy * 19349663)
            elif dd < d2:
                d2 = dd
    return max(0.0, min(1.0, (d2 - d1) * 4.5)), best_id


def make_packed_image(name, size, pixel_fn, non_color=False):
    img = bpy.data.images.new(name=name, width=size, height=size, alpha=False, float_buffer=False)
    if non_color:
        img.colorspace_settings.name = "Non-Color"
    pixels = [0.0] * (size * size * 4)
    idx = 0
    for y in range(size):
        fy = y / float(size)
        for x in range(size):
            fx = x / float(size)
            r, g, b = pixel_fn(x, y, fx, fy)
            pixels[idx] = max(0.0, min(1.0, r))
            pixels[idx + 1] = max(0.0, min(1.0, g))
            pixels[idx + 2] = max(0.0, min(1.0, b))
            pixels[idx + 3] = 1.0
            idx += 4
    img.pixels.foreach_set(pixels)
    img.pack()
    return img


def make_normal_from_heights(name, heights, strength=3.0):
    sz = len(heights)
    def px(x, y, fx, fy):
        hl = heights[y][(x - 1) % sz]
        hr = heights[y][(x + 1) % sz]
        hd = heights[(y - 1) % sz][x]
        hu = heights[(y + 1) % sz][x]
        nx = (hl - hr) * strength
        ny = (hd - hu) * strength
        nz = 1.0
        inv = 1.0 / math.sqrt(nx * nx + ny * ny + nz * nz)
        return (nx * inv * 0.5 + 0.5, ny * inv * 0.5 + 0.5, nz * inv * 0.5 + 0.5)
    return make_packed_image(name, sz, px, non_color=True)


def make_mat(name, color, roughness=0.85, metallic=0.0, emit=0.0, emit_col=None):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if emit > 0:
        bsdf.inputs["Emission Color"].default_value = (*(emit_col or color), 1.0)
        bsdf.inputs["Emission Strength"].default_value = emit
    return mat


SCANS = os.path.join(os.environ.get("DORAL_PARTS", ""), "scanned-textures")


def make_scanned_mat(name, diffuse, relief_dir, size, rough, strength):
    """A photo-scanned surface: the tone-matched diffuse picture with the relief map of its scan."""
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = rough
    t_col, t_nrm = nt.nodes.new("ShaderNodeTexImage"), nt.nodes.new("ShaderNodeTexImage")
    t_col.image = bpy.data.images.load(os.path.join(SCANS, "calibrated", diffuse))
    t_nrm.image = bpy.data.images.load(os.path.join(SCANS, relief_dir, "nor_gl.jpg"))
    t_nrm.image.colorspace_settings.name = "Non-Color"
    for img in (t_col.image, t_nrm.image):
        img.scale(size, size)
        img.pack()
    nmap = nt.nodes.new("ShaderNodeNormalMap")
    nmap.inputs["Strength"].default_value = strength
    nt.links.new(t_col.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(t_nrm.outputs["Color"], nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_short_dark_turf_mat():
    """Photo-like South Florida Bermuda turf calibrated slightly lighter & warmer to hit photo rgb(50,66,29)."""
    sz = 512
    heights = [[0.0] * sz for _ in range(sz)]
    albedo_arr = [[(0.0, 0.0, 0.0)] * sz for _ in range(sz)]
    for y in range(sz):
        fy = y / float(sz)
        for x in range(sz):
            fx = x / float(sz)
            mottle = _fbm(fx * 6.0, fy * 6.0, seed=29, octs=4)
            clump = _fbm(fx * 28.0, fy * 28.0, seed=59, octs=3)
            blade = _hash2(x, y, 89)
            thatch = 1.0 if _vnoise(fx * 42.0, fy * 42.0, seed=131) > 0.78 else 0.0
            heights[y][x] = 0.55 * blade + 0.30 * clump + 0.15 * mottle
            # Rich warm olive-green Bermuda turf matching photo rgb(49, 66, 28) under soft overcast evening light.
            r = 0.068 + 0.036 * mottle + 0.024 * clump + 0.028 * blade + 0.024 * thatch
            g = 0.138 + 0.058 * mottle + 0.038 * clump + 0.040 * blade + 0.016 * thatch
            b = 0.013 + 0.008 * mottle + 0.005 * clump + 0.006 * blade + 0.004 * thatch
            albedo_arr[y][x] = (r, g, b)

    img_col = make_packed_image("Arrival_BermudaTurf_Tex", sz, lambda x, y, fx, fy: albedo_arr[y][x])
    img_nrm = make_normal_from_heights("Arrival_BermudaTurf_Norm", heights, strength=2.6)
    mat = bpy.data.materials.new(name="Arrival_BermudaLawn")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = 0.90
    t_col = nt.nodes.new("ShaderNodeTexImage"); t_col.image = img_col
    t_nrm = nt.nodes.new("ShaderNodeTexImage"); t_nrm.image = img_nrm
    nmap = nt.nodes.new("ShaderNodeNormalMap"); nmap.inputs["Strength"].default_value = 0.78
    nt.links.new(t_col.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(t_nrm.outputs["Color"], nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


# Half width of the mulch in the photo, metres, by the palm it lies around.
MULCH_RADII = {"l1_farleft": 1.39, "l2_midleft": 1.06, "l3_curb": 0.62, "l4_lamp": 0.92, "l5_mid": 0.60, "l6_fg": 1.16, "l7_right": 1.17, "l8_tip": 0.68, "d1_midleft": 0.60}


def make_mulch_ring_mat():
    sz = 256
    heights = [[0.0] * sz for _ in range(sz)]
    albedo_arr = [[(0.0, 0.0, 0.0)] * sz for _ in range(sz)]
    for y in range(sz):
        for x in range(sz):
            h = 0.40 * _hash2(x // 14, y // 5, 31) + 0.35 * _hash2(x // 4, y // 11, 57) + 0.25 * _hash2(x, y, 73)
            heights[y][x] = h
            albedo_arr[y][x] = (0.07 + 0.225 * h, 0.021 + 0.072 * h, 0.011 + 0.040 * h)
    img_col = make_packed_image("Arrival_MulchRing_Tex", sz, lambda x, y, fx, fy: albedo_arr[y][x])
    img_nrm = make_normal_from_heights("Arrival_MulchRing_Norm", heights, strength=3.4)
    mat = bpy.data.materials.new(name="Arrival_PalmMulchRing")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = 0.96
    t_col = nt.nodes.new("ShaderNodeTexImage"); t_col.image = img_col
    t_nrm = nt.nodes.new("ShaderNodeTexImage"); t_nrm.image = img_nrm
    nmap = nt.nodes.new("ShaderNodeNormalMap"); nmap.inputs["Strength"].default_value = 0.85
    nt.links.new(t_col.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(t_nrm.outputs["Color"], nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_clipped_hedge_mat():
    sz = 512
    heights = [[0.0] * sz for _ in range(sz)]
    albedo_arr = [[(0.0, 0.0, 0.0)] * sz for _ in range(sz)]
    for y in range(sz):
        fy = y / float(sz)
        for x in range(sz):
            fx = x / float(sz)
            leaf_id = _hash2(x // 3, y // 2, 19)
            leaf_sh = _fbm(fx * 44.0, fy * 44.0, seed=47, octs=3)
            cav = _fbm(fx * 18.0, fy * 18.0, seed=83, octs=3)
            dark_gap = 0.34 if (leaf_sh < 0.34 or cav < 0.32) else 1.0
            heights[y][x] = (0.35 + 0.65 * leaf_id) * dark_gap
            r = (0.044 + 0.052 * leaf_id + 0.026 * leaf_sh) * dark_gap
            g = (0.084 + 0.078 * leaf_id + 0.042 * leaf_sh) * dark_gap
            b = (0.016 + 0.020 * leaf_id + 0.010 * leaf_sh) * dark_gap
            albedo_arr[y][x] = (r, g, b)
    img_col = make_packed_image("Arrival_ClippedHedge_Tex", sz, lambda x, y, fx, fy: albedo_arr[y][x])
    img_nrm = make_normal_from_heights("Arrival_ClippedHedge_Norm", heights, strength=3.8)
    mat = bpy.data.materials.new(name="Arrival_RoadHedge_Dark")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = 0.86
    t_col = nt.nodes.new("ShaderNodeTexImage"); t_col.image = img_col
    t_nrm = nt.nodes.new("ShaderNodeTexImage"); t_nrm.image = img_nrm
    nmap = nt.nodes.new("ShaderNodeNormalMap"); nmap.inputs["Strength"].default_value = 0.92
    nt.links.new(t_col.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(t_nrm.outputs["Color"], nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_stucco_mat():
    sz = 256
    heights = [[0.0] * sz for _ in range(sz)]
    albedo_arr = [[(0.0, 0.0, 0.0)] * sz for _ in range(sz)]
    for y in range(sz):
        fy = y / float(sz)
        for x in range(sz):
            fx = x / float(sz)
            g = _fbm(fx * 18.0, fy * 18.0, seed=53, octs=3)
            m = _fbm(fx * 4.5, fy * 4.5, seed=91, octs=3)
            heights[y][x] = 0.65 * g + 0.35 * m
            # Warm buttery Mediterranean cream-yellow stucco matching the photo (NOT cool pale grey.)
            v = 0.72 + 0.07 * m + 0.04 * g
            albedo_arr[y][x] = (v * 1.12, v * 0.93, v * 0.58)
    img_col = make_packed_image("ProShop_Stucco_Tex", sz, lambda x, y, fx, fy: albedo_arr[y][x])
    img_nrm = make_normal_from_heights("ProShop_Stucco_Norm", heights, strength=1.4)
    mat = bpy.data.materials.new(name="ProShop_CreamStucco")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = 0.88
    t_col = nt.nodes.new("ShaderNodeTexImage"); t_col.image = img_col
    t_nrm = nt.nodes.new("ShaderNodeTexImage"); t_nrm.image = img_nrm
    nmap = nt.nodes.new("ShaderNodeNormalMap"); nmap.inputs["Strength"].default_value = 0.42
    nt.links.new(t_col.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(t_nrm.outputs["Color"], nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    return mat
