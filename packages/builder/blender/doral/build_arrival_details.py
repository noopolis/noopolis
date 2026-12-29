"""Build hyper-realistic Doral Arrival Road foreground, road, 3D grass blades, hedge, visible hotel wings,
coral-stone hall, and Mediterranean Pro-Shop pavilion matching the photo.

Anchored DIRECTLY to the 12-point solved camera resection (arrival-camera-resection.json, max err 5.46 px at 1500px):
- Exact solved kerb curve, right kerb, hedge, lamp post, Pro-Shop, and mulch rings at exact photo palm feet.
- Visible hotel behind the palms: long low cream north wing w/ brick-red roof + warm entrance lights,
          far-left cream valet pavilion w/ warm sconces, rough coral-stone ballroom hall rising behind Porte-Cochere,
          and lit double-globe Victorian streetlamp at solved (23.04, -5.69).
- Real 3D short grass blade cards (4-6 cm, 3 natural greens) scattered across foreground left lawn up to
          12 m from the solved camera, transitioning seamlessly into photo-like Bermuda turf calibrated to rgb(50,66,29).
- High-relief 1024x1024 stamped concrete slabs with dense short dark slate grooves, rough stone grain,
          darker recessed joints, and soft wet evening specular sheen.

Exports:
  entrance-porch/doral-arrival-details-{near,mid,far}.glb
"""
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


def make_coral_stone_mat():
    """Irregular organic Voronoi Florida coral-rubble stone wall (NO rectangular bricks!)."""
    import numpy as np
    sz = 512
    yy, xx = np.mgrid[0:sz, 0:sz].astype(np.float32)
    fx, fy = xx / float(sz), yy / float(sz)

    def np_vn(x, y, seed):
        ix = np.floor(x).astype(np.int64); iy = np.floor(y).astype(np.int64)
        ux = x - ix; uy = y - iy
        u = ux * ux * (3.0 - 2.0 * ux); v = uy * uy * (3.0 - 2.0 * uy)
        def h(a, b):
            n = (a * 374761393 + b * 668265263 + seed * 1442695041) & 0xFFFFFFFF
            n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
            return (((n ^ (n >> 16)) & 0xFFFF) / 65535.0).astype(np.float32)
        return h(ix, iy)*(1-u)*(1-v) + h(ix+1, iy)*u*(1-v) + h(ix, iy+1)*(1-u)*v + h(ix+1, iy+1)*u*v

    def np_fb(x, y, seed, octs=3):
        val = np.zeros_like(x, dtype=np.float32); amp, freq = 0.5, 1.0
        for o in range(octs):
            val += amp * np_vn(x * freq, y * freq, seed + o * 19); freq *= 2.03; amp *= 0.5
        return val

    # Heavy organic warp + multi-scale irregular polygonal rubble stones (stretched slightly horizontally like natural limestone.)
    wx = fx * 11.0 + 0.55 * np_fb(fx * 7.0, fy * 7.0, 29, 3)
    wy = fy * 16.0 + 0.55 * np_fb(fx * 7.0 + 3.4, fy * 7.0 + 1.9, 61, 3)
    ix = np.floor(wx).astype(np.int64); iy = np.floor(wy).astype(np.int64)
    d1 = np.full_like(wx, 9.0); d2 = np.full_like(wx, 9.0); bid = np.zeros_like(ix)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            cx = ix + dx; cy = iy + dy
            n1 = (((cx * 374761393 + cy * 668265263 + 101 * 1442695041) & 0xFFFFFFFF))
            n1 = ((n1 ^ (n1 >> 13)) * 1274126177) & 0xFFFFFFFF
            px = cx + 0.12 + 0.76 * (((n1 ^ (n1 >> 16)) & 0xFFFF) / 65535.0)
            n2 = (((cx * 374761393 + cy * 668265263 + 157 * 1442695041) & 0xFFFFFFFF))
            n2 = ((n2 ^ (n2 >> 13)) * 1274126177) & 0xFFFFFFFF
            py = cy + 0.12 + 0.76 * (((n2 ^ (n2 >> 16)) & 0xFFFF) / 65535.0)
            dd = np.hypot(wx - px, wy - py).astype(np.float32)
            m1 = dd < d1
            d2 = np.where(m1, d1, np.minimum(d2, dd))
            bid = np.where(m1, (cx * 73856093) ^ (cy * 19349663), bid)
            d1 = np.where(m1, dd, d1)
    edge = np.clip((d2 - d1) * 5.2, 0.0, 1.0)
    mask = np.clip((edge - 0.14) / 0.18, 0.0, 1.0)
    sv = ((bid & 255).astype(np.float32) / 255.0)
    sw = (((bid >> 8) & 255).astype(np.float32) / 255.0)
    pore = np_fb(fx * 56.0, fy * 56.0, 173, 3)
    h = (mask * (0.45 + 0.40 * sv + 0.15 * pore)).astype(np.float32)

    # Warm pale Florida coral-limestone palette: chalky cream, weathered buff, warm ochre, pale stone grey
    base = 0.42 + 0.34 * sv + 0.08 * pore
    sr = base * (1.06 + 0.06 * sw); sg = base * (0.94 + 0.02 * sw); sb = base * (0.74 - 0.06 * sw)
    mr = 0.34 + 0.06 * pore; mg = 0.29 + 0.05 * pore; mb = 0.22 + 0.04 * pore
    r = np.clip(sr * mask + mr * (1 - mask), 0, 1)
    g = np.clip(sg * mask + mg * (1 - mask), 0, 1)
    b = np.clip(sb * mask + mb * (1 - mask), 0, 1)

    def pack_np(name, cr, cg, cb, non_color=False):
        img = bpy.data.images.new(name=name, width=sz, height=sz, alpha=False, float_buffer=False)
        if non_color: img.colorspace_settings.name = "Non-Color"
        rgba = np.ones((sz, sz, 4), dtype=np.float32)
        rgba[:, :, 0] = cr; rgba[:, :, 1] = cg; rgba[:, :, 2] = cb
        img.pixels.foreach_set(rgba.ravel()); img.pack(); return img

    img_col = pack_np("CoralHall_Stone_Tex", r, g, b)
    hl = np.roll(h, 1, axis=1); hr = np.roll(h, -1, axis=1)
    hd = np.roll(h, 1, axis=0); hu = np.roll(h, -1, axis=0)
    nx = (hl - hr) * 4.4; ny = (hd - hu) * 4.4; nz = np.ones_like(nx)
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz)
    img_nrm = pack_np("CoralHall_Stone_Norm", nx * inv * 0.5 + 0.5, ny * inv * 0.5 + 0.5, nz * inv * 0.5 + 0.5, non_color=True)

    mat = bpy.data.materials.new(name="Arrival_CoralStoneHall")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = 0.92
    t_col = nt.nodes.new("ShaderNodeTexImage"); t_col.image = img_col
    t_nrm = nt.nodes.new("ShaderNodeTexImage"); t_nrm.image = img_nrm
    nmap = nt.nodes.new("ShaderNodeNormalMap"); nmap.inputs["Strength"].default_value = 1.05
    nt.links.new(t_col.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(t_nrm.outputs["Color"], nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_terracotta_tile_mat():
    sz = 256
    heights = [[0.0] * sz for _ in range(sz)]
    albedo_arr = [[(0.0, 0.0, 0.0)] * sz for _ in range(sz)]
    for y in range(sz):
        fy = y / float(sz)
        for x in range(sz):
            fx = x / float(sz)
            # Sun-faded weathered Spanish terracotta clay barrel tiles with crisp relief.
            barrel = 0.5 + 0.5 * math.cos(fx * math.tau * 18.0)
            lap = (fy * 10.0) % 1.0
            tile_id = _hash2(int(fx * 18.0), int(fy * 10.0), 67)
            weather = _fbm(fx * 8.0, fy * 8.0, seed=109, octs=3)
            heights[y][x] = 0.65 * barrel + 0.25 * lap + 0.10 * tile_id
            sh = 0.66 + 0.34 * barrel
            r = (0.50 + 0.10 * tile_id + 0.06 * weather) * sh
            g = (0.28 + 0.06 * tile_id + 0.04 * weather) * sh
            b = (0.19 + 0.04 * tile_id + 0.03 * weather) * sh
            albedo_arr[y][x] = (r, g, b)
    img_col = make_packed_image("ProShop_Roof_Tex", sz, lambda x, y, fx, fy: albedo_arr[y][x])
    img_nrm = make_normal_from_heights("ProShop_Roof_Norm", heights, strength=3.6)
    mat = bpy.data.materials.new(name="ProShop_TerracottaRoof")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = 0.80
    t_col = nt.nodes.new("ShaderNodeTexImage"); t_col.image = img_col
    t_nrm = nt.nodes.new("ShaderNodeTexImage"); t_nrm.image = img_nrm
    nmap = nt.nodes.new("ShaderNodeNormalMap"); nmap.inputs["Strength"].default_value = 0.88
    nt.links.new(t_col.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(t_nrm.outputs["Color"], nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def add_box(bm, cx, cy, cz, sx, sy, sz, mat_idx, uv_layer, rotz=0.0, roty=0.0, pitch_x=0.0, uv_sc=0.25):
    m = (
        Matrix.Translation((cx, cy, cz))
        @ Euler((pitch_x, roty, rotz), "XYZ").to_matrix().to_4x4()
        @ Matrix.Diagonal((sx, sy, sz, 1.0))
    )
    ret = bmesh.ops.create_cube(bm, size=1.0, matrix=m)
    vset = set(ret["verts"])
    for f in bm.faces:
        if all(v in vset for v in f.verts):
            f.material_index = mat_idx
            for lp in f.loops:
                c = lp.vert.co
                lp[uv_layer].uv = ((c.x + c.y) * uv_sc, c.z * uv_sc)


def catmull_rom(pts, segs_per_span=4):
    """Smooth C1 spline through solved resection control points."""
    out = []
    n = len(pts)
    for i in range(n - 1):
        p0 = pts[max(0, i - 1)]
        p1 = pts[i]
        p2 = pts[i + 1]
        p3 = pts[min(n - 1, i + 2)]
        for s in range(segs_per_span):
            t = s / float(segs_per_span)
            t2, t3 = t * t, t * t * t
            x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3)
            y = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)
            out.append((x, y))
    out.append(pts[-1])
    return out


KERB_TOP = 0.405  # 13.7 cm above the road at z=0.268
ROAD_Z = 0.268


def lawn_height(bm):
    """Height of the lawn (material 12) under any point, so grass and mulch lie on its slope up to the kerb."""
    from mathutils.bvhtree import BVHTree
    faces = [f for f in bm.faces if f.material_index == 12]
    verts = [v.co.copy() for f in faces for v in f.verts]
    polys, at = [], 0
    for f in faces:
        polys.append(tuple(range(at, at + len(f.verts))))
        at += len(f.verts)
    tree = BVHTree.FromPolygons(verts, polys)

    def z_at(x, y, fallback=0.302):
        hit = tree.ray_cast(Vector((x, y, 2.0)), Vector((0.0, 0.0, -1.0)))[0]
        return hit.z if hit else fallback
    return z_at


def add_curved_approach_road_and_turf(bm, uv_layer, resection, rng, lod="near"):
    """Items 1, 5 & 6: Exact solved kerb curve, 2-row rough grey stone band, high-relief stamped concrete road,
    bounded left Bermuda lawn island (ZERO spillover onto road!), and 16.5k real 3D grass blades (<12 m)."""
    # Monotonic solved kerb curve from foreground-left around the lawn nose (strictly never folds back over the road.)
    raw_k = [(56.0, -5.2)] + [tuple(p) for p in resection["kerb_curve"]]
    dense = catmull_rom(raw_k, segs_per_span=3)
    # The curve doubles back for a few centimetres where the long first span meets the solved points: drop those.
    kept = [dense[0]]
    for p in dense[1:]:
        if math.dist(kept[-1], p) > 0.2:
            kept.append(p)
    dense = kept
    # The solved curve is the lawn edge at z=0.31. The upright kerb lifts that edge to KERB_TOP, so each point
    # slides along its own camera ray and stays on the same pixel of the photo.
    cam = resection["camera_bl"]
    slide = (cam["z"] - KERB_TOP) / (cam["z"] - 0.31)
    dense = [(cam["x"] + (x - cam["x"]) * slide, cam["y"] + (y - cam["y"]) * slide) for x, y in dense]

    # Interior anchor inside the left lawn island so the lawn fans cleanly INSIDE the kerb curve with no road overlap.
    island_ctr = (28.0, -9.2)
    kerb_in, kerb_n, curve_dist = [], [], [0.0]
    for i, (kx, ky) in enumerate(dense):
        if i > 0:
            curve_dist.append(curve_dist[-1] + math.hypot(kx - dense[i - 1][0], ky - dense[i - 1][1]))
        tx, ty = (dense[i + 1][0] - kx, dense[i + 1][1] - ky) if i < len(dense) - 1 else (kx - dense[i - 1][0], ky - dense[i - 1][1])
        tl = max(1e-4, math.hypot(tx, ty))
        # Curve runs from (56,-5.2) -> (38.4,3.4) -> (26.5,5.0): RIGHT normal (ty/tl, -tx/tl) points ROAD-SIDE (+X/+Y).
        nx, ny = ty / tl, -tx / tl
        kerb_in.append((kx, ky))
        kerb_n.append((nx, ny))

    def quad_world(p0, p1, p2, p3, z0, z1, mat_idx, uv_sc=0.16):
        vs = [
            bm.verts.new((p0[0], p0[1], z0)),
            bm.verts.new((p1[0], p1[1], z0)),
            bm.verts.new((p2[0], p2[1], z1)),
            bm.verts.new((p3[0], p3[1], z1)),
        ]
        f = bm.faces.new(vs)
        f.material_index = mat_idx
        for lp in f.loops:
            lp[uv_layer].uv = (lp.vert.co.x * uv_sc, lp.vert.co.y * uv_sc)

    # 1. Wide continuous high-relief stamped-concrete approach road (uv_sc=0.28 -> 30-60cm irregular stones.)
    quad_world((-14.0, -32.0), (-14.0, 24.0), (60.0, 24.0), (60.0, -32.0), 0.268, 0.268, 10, uv_sc=1 / surfaces.ROAD_TILE)

    # 2. Left foreground Bermuda lawn cleanly bounded strictly INSIDE the kerb curve (fan to interior + far-left strip.)
    v_ctr = bm.verts.new((island_ctr[0], island_ctr[1], 0.300))
    for i in range(len(dense) - 1):
        # Strictly interior lawn triangle (never crosses outside kerb_in onto the stamped-concrete road.)
        v0 = bm.verts.new((kerb_in[i][0], kerb_in[i][1], KERB_TOP - 0.012))
        v1 = bm.verts.new((kerb_in[i + 1][0], kerb_in[i + 1][1], KERB_TOP - 0.012))
        ft = bm.faces.new((v_ctr, v0, v1))
        ft.material_index = 12
        for lp in ft.loops:
            lp[uv_layer].uv = (lp.vert.co.x * 0.18, lp.vert.co.y * 0.18)
    surfaces.kerb_stones(bm, uv_layer, kerb_in, kerb_n, KERB_TOP, ROAD_Z, rng, 21, 6, 11)
    # Close the left-back lawn edge cleanly behind the foreground trees (y <= -5.2 on camera-left side only.)
    quad_world((28.0, -14.0), (56.0, -14.0), (56.0, -5.2), (28.0, -9.2), 0.300, 0.300, 12, uv_sc=0.18)
    quad_world((19.5, -10.2), (28.0, -9.2), (kerb_in[-1][0], kerb_in[-1][1]), (22.0, -2.0), 0.300, 0.300, 12, uv_sc=0.18)

    # Right-side concrete kerb + green Bermuda lawn strip from solved resection["right_kerb"].
    r_pts = [tuple(p) for p in resection["right_kerb"]]
    (ax, ay), (bx, by) = r_pts[-2:]
    more = 0.6 / math.dist((ax, ay), (bx, by))  # past the edge of the photo
    r_pts[-1] = (bx + (bx - ax) * more, by + (by - ay) * more)
    r_dist = [0.0]
    for i in range(1, len(r_pts)):
        r_dist.append(r_dist[-1] + math.hypot(r_pts[i][0] - r_pts[i - 1][0], r_pts[i][1] - r_pts[i - 1][1]))
    # Right kerb goes from (10,11) -> (43,10) (+X direction); left normal (-ty, tx) points +Y (Pro-Shop lawn side).
    # Neighbouring lengths share one normal at their joint, so the lawn has no gap and no overlap there.
    r_n = []
    for i in range(len(r_pts)):
        a, b = r_pts[max(0, i - 1)], r_pts[min(len(r_pts) - 1, i + 1)]
        tl = max(1e-4, math.dist(a, b))
        r_n.append((-(b[1] - a[1]) / tl, (b[0] - a[0]) / tl))
    for i in range(len(r_pts) - 1):
        (k0, k1), (g0, g1) = ([(r_pts[j][0] + r_n[j][0] * w, r_pts[j][1] + r_n[j][1] * w) for j in (i, i + 1)] for w in (0.36, 28.0))
        quad_world(k0, k1, g1, g0, KERB_TOP - 0.012, 0.305, 12, uv_sc=0.18)

    edge = [(p[0] + n[0] * 0.36, p[1] + n[1] * 0.36) for p, n in zip(r_pts, r_n)]
    surfaces.poured_kerb(bm, uv_layer, edge, [(-n[0], -n[1]) for n in r_n], KERB_TOP, ROAD_Z, 21, 6)
    # The one long expansion joint of the drive, read from the photo.
    joint = [(49.04, 3.94), (50.19, 3.69), (51.47, 3.00), (53.4, 1.95), (56.4, 0.35)]
    for (x0, y0), (x1, y1) in zip(joint, joint[1:]):
        nx, ny = -(y1 - y0), x1 - x0
        k = 0.006 / math.hypot(nx, ny)
        quad_world((x0 - nx * k, y0 - ny * k), (x1 - nx * k, y1 - ny * k), (x1 + nx * k, y1 + ny * k), (x0 + nx * k, y0 + ny * k), ROAD_Z + 0.004, ROAD_Z + 0.004, 6)


def add_clipped_flat_top_hedge(bm, uv_layer, resection, rng, lod="near"):
    """ONE continuous clipped, dark, dense flat-topped resort hedge along exact solved resection['hedge_pts']."""
    pts = [tuple(p) for p in resection["hedge_pts"]]
    dense = catmull_rom(pts, segs_per_span=5)
    profile = [(-0.56, 0.30), (-0.54, 0.90), (-0.42, 1.06), (0.42, 1.06), (0.54, 0.90), (0.56, 0.30)]
    rings, dists = [], [0.0]
    for i, (hx, hy) in enumerate(dense):
        if i > 0:
            dists.append(dists[-1] + math.hypot(hx - dense[i - 1][0], hy - dense[i - 1][1]))
        tx, ty = (dense[i + 1][0] - hx, dense[i + 1][1] - hy) if i < len(dense) - 1 else (hx - dense[i - 1][0], hy - dense[i - 1][1])
        tl = max(1e-4, math.hypot(tx, ty))
        nx, ny = -ty / tl, tx / tl
        end_t = min(i, len(dense) - 1 - i)
        scale_end = 0.65 if end_t == 0 else (0.90 if end_t == 1 else 1.0)
        ring = []
        for (pw, pz) in profile:
            jit = rng.uniform(-0.016, 0.016)
            z_adj = 0.30 + (pz - 0.30) * scale_end + rng.uniform(-0.012, 0.012)
            ring.append(bm.verts.new((hx + nx * (pw * scale_end + jit), hy + ny * (pw * scale_end + jit), z_adj)))
        rings.append(ring)

    for i in range(len(rings) - 1):
        for k in range(len(profile) - 1):
            f = bm.faces.new((rings[i][k], rings[i + 1][k], rings[i + 1][k + 1], rings[i][k + 1]))
            f.material_index = 3
            u0, u1 = dists[i] * 0.62, dists[i + 1] * 0.62
            f.loops[0][uv_layer].uv = (u0, k * 0.24); f.loops[1][uv_layer].uv = (u1, k * 0.24)
            f.loops[2][uv_layer].uv = (u1, (k + 1) * 0.24); f.loops[3][uv_layer].uv = (u0, (k + 1) * 0.24)
    for cap_ring in (rings[0], list(reversed(rings[-1]))):
        fc = bm.faces.new(cap_ring)
        fc.material_index = 3
        for lp in fc.loops:
            lp[uv_layer].uv = ((lp.vert.co.x + lp.vert.co.y) * 0.65, lp.vert.co.z * 0.65)

    n_leaves = 4600 if lod == "near" else (1400 if lod == "mid" else 240)
    for _ in range(n_leaves):
        idx = rng.randint(0, len(dense) - 2)
        u = rng.random()
        hx = dense[idx][0] * (1 - u) + dense[idx + 1][0] * u
        hy = dense[idx][1] * (1 - u) + dense[idx + 1][1] * u
        tx, ty = dense[idx + 1][0] - dense[idx][0], dense[idx + 1][1] - dense[idx][1]
        tl = max(1e-4, math.hypot(tx, ty))
        nx, ny = -ty / tl, tx / tl
        if rng.random() < 0.45:
            pw, pz = rng.uniform(-0.48, 0.48), rng.uniform(1.00, 1.09)
        else:
            pw, pz = -rng.uniform(0.48, 0.60), rng.uniform(0.34, 1.02)
        cx, cy, cz = hx + nx * pw, hy + ny * pw, pz
        sz = rng.uniform(0.024, 0.044)
        a = rng.uniform(0, math.tau)
        ca, sa = math.cos(a), math.sin(a)
        f = bm.faces.new((
            bm.verts.new((cx, cy, cz)),
            bm.verts.new((cx + ca * sz, cy + sa * sz, cz + rng.uniform(-0.5, 0.5) * sz)),
            bm.verts.new((cx - sa * sz * 0.7, cy + ca * sz * 0.7, cz + sz * 0.65)),
        ))
        f.material_index = 13


def add_visible_hotel_and_coral_hall(bm, uv_layer, resection, lod="near"):
    """Full visible hotel behind the palms matching the photo:
    - Coral-stone ballroom hall rising cleanly behind Porte-Cochere (x=-24m, y=-27..-6.5, top z=12.1m)
    - Long low cream hotel north wing (x=-10..-8, y=-1..+23.5, eave 5.95m, brick-red hipped terracotta roof 7.2m)
      with arched warm lit entrance, recessed dark windows & raised central clerestory roof lantern!
    - Far-left cream valet pavilion (x=-11, y=-30..-17.5, eave 4.8m, terracotta hip roof, warm sconces & dark entrance!)
    - Crisp red-and-dark foliage border strip along hotel base curb!
    """
    # 1. Coral-stone ballroom hall rising cleanly behind Porte-Cochere (mat 14 = rough coral-stone ashlar.)
    hall_y0 = resection["coral_hall"]["tl"][1]
    hall_y1 = resection["coral_hall"]["tr"][1]
    hall_cy = 0.5 * (hall_y0 + hall_y1)
    hall_len = abs(hall_y1 - hall_y0) + 4.0
    hall_top = 0.5 * (resection["coral_hall"]["tl"][2] + resection["coral_hall"]["tr"][2])
    add_box(bm, -25.5, hall_cy, hall_top * 0.5, 11.0, hall_len, hall_top, 14, uv_layer, uv_sc=0.22)
    # Pale limestone coping along top of coral-stone hall + terracotta hip trim on south-left shoulder
    add_box(bm, -25.2, hall_cy, hall_top + 0.16, 11.4, hall_len + 0.4, 0.34, 7, uv_layer)
    add_box(bm, -18.5, hall_y0 + 3.0, 7.6, 5.2, 6.4, 0.9, 5, uv_layer, roty=-0.22)

    # 2. Long low cream hotel north wing (y=+1.0..+23.2, facing +X toward the approach road, matching photo u=570..950.)
    # Warm cream stucco facade angled slightly forward toward y=+23 (x=-10.2 at y=1 -> x=-8.0 at y=23 -> rotz=+0.10.)
    wing_rot = 0.095
    w_tr = Matrix.Translation((-9.2, 12.0, 0.0)) @ Euler((0, 0, wing_rot), "XYZ").to_matrix().to_4x4()

    def wbox(lx, ly, lz, sx, sy, sz, mat_idx, pitch_x=0.0, roll_y=0.0, uv_sc=0.22):
        m = w_tr @ Matrix.Translation((lx, ly, lz)) @ Euler((pitch_x, roll_y, 0.0), "XYZ").to_matrix().to_4x4() @ Matrix.Diagonal((sx, sy, sz, 1.0))
        ret = bmesh.ops.create_cube(bm, size=1.0, matrix=m)
        vset = set(ret["verts"])
        for f in bm.faces:
            if all(v in vset for v in f.verts):
                f.material_index = mat_idx
                for lp in f.loops:
                    c = lp.vert.co
                    lp[uv_layer].uv = ((c.x + c.y) * uv_sc, c.z * uv_sc)

    # TRUE DEEP OPEN COLUMNED ENTRANCE PORCH & HOTEL WING (dark shaded interior + warm ceiling lamps, NO flat wall.)
    # Recessed dark interior core wall sits 3.4m BACK (x=-7.4..+0.0), leaving a REAL 3.4m deep dark open porch.
    wbox(-6.2, 0.0, 2.95, 7.2, 23.2, 5.90, 4)
    wbox(-2.55, 0.0, 2.55, 0.16, 22.8, 5.10, 6)  # deep dark shaded porch interior back wall.
    wbox(-0.75, 0.0, 4.95, 3.80, 23.4, 0.18, 6)  # deep dark shaded open porch ceiling.
    # Warm recessed mahogany lobby doors & subtle warm interior sconces deep inside the dark porch shadow.
    for wy in (-6.5, -3.5, 2.5, 6.2, 9.6):
        wbox(-2.46, wy, 1.85, 0.12, 1.85, 3.05, 8)
        wbox(-2.40, wy, 1.85, 0.08, 1.15, 2.35, 9)
    # Glowing warm recessed porch ceiling downlights across the ENTIRE open colonnade.
    for ly in (-9.0, -6.0, -3.0, 0.0, 3.0, 6.0, 9.0):
        wbox(-0.45, ly, 4.82, 0.28, 0.28, 0.08, 2)
    # Cream classical porch columns & lintel fascia framing the deep dark open portico bays.
    wbox(1.15, 0.0, 5.25, 0.72, 23.6, 1.15, 4)
    for py_c in (-10.8, -7.2, -3.6, 0.0, 3.6, 7.2, 10.8):
        wbox(1.15, py_c, 0.24, 0.72, 0.72, 0.48, 7)
        wbox(1.15, py_c, 2.42, 0.52, 0.52, 4.20, 7)
        wbox(1.15, py_c, 4.58, 0.68, 0.68, 0.24, 7)
    # Projecting classical cornice + deep shaded eave overhang
    wbox(1.45, 0.0, 5.82, 1.4, 24.4, 0.24, 7)
    wbox(1.38, 0.0, 5.64, 1.3, 24.0, 0.16, 6)
    # Weathered faded terracotta hipped roof sloping gently across the ENTIRE long low hotel north wing.
    wbox(-0.5, 0.0, 6.45, 6.4, 24.8, 0.28, 5, roll_y=0.22, uv_sc=0.26)
    wbox(-6.6, 0.0, 6.45, 6.4, 24.8, 0.28, 5, roll_y=-0.22, uv_sc=0.26)
    # Raised central pale stucco roof parapet / clerestory monitor visible above the terracotta roof (photo u=710..810.)
    wbox(-3.8, -1.5, 7.45, 4.8, 8.2, 1.65, 4)
    wbox(-3.8, -1.5, 8.32, 5.2, 8.6, 0.24, 5)

    # Rich planting between road and porch: two-tier red + yellow-gold hedge band, dark foundation shrubs,
    # round white-bloom island flowerbed, valet A-frame chalkboard signs & slim white stanchion posts.
    wbox(2.85, 1.5, 0.48, 1.05, 18.0, 0.45, 3)    # dark clipped foundation shrub rim.

    # 3. Far-left cream-yellow valet pavilion with weathered terracotta roof, recessed dark arch & warm sconces
    add_box(bm, -12.5, -26.5, 2.55, 10.0, 14.5, 4.90, 4, uv_layer)
    add_box(bm, -7.40, -26.5, 4.92, 1.2, 15.6, 0.22, 7, uv_layer)
    add_box(bm, -8.8, -26.5, 5.55, 5.6, 15.8, 0.28, 5, uv_layer, roty=0.26, uv_sc=0.26)
    add_box(bm, -14.2, -26.5, 5.55, 5.6, 15.8, 0.28, 5, uv_layer, roty=-0.26, uv_sc=0.26)
    add_box(bm, -7.45, -21.2, 2.15, 0.45, 3.6, 3.8, 6, uv_layer)  # deep dark valet drive-through bay
    for sy in (-24.6, -29.2):
        add_box(bm, -7.32, sy, 2.55, 0.24, 0.26, 0.56, 2, uv_layer)  # warm glowing sconces


def add_mediterranean_proshop(bm, uv_layer, resection, lod="near"):
    """Exact solved right-hand Mediterranean Pro-Shop pavilion anchored directly to resection['proshop']."""
    ps = resection["proshop"]
    # Scale the classic 24m x 7m Pro-Shop cleanly so its front wall matches the solved resection width & ridge height.
    s_w = (ps["width"] * 1.16) / 24.0
    s_h = (ps["ridge_h"] * 1.04) / 7.02
    rot = Euler((0, 0, ps["rotz"] - math.pi * 0.5), "XYZ").to_matrix().to_4x4()
    # Center front facade right along solved left_base -> right_base line.
    lb = Vector(ps["left_base"])
    rb = Vector(ps["right_base"])
    front_mid = 0.5 * (lb + rb)
    d_vec = (rb - lb)
    d_len = max(1e-4, d_vec.length)
    fx, fy = d_vec.x / d_len, d_vec.y / d_len
    # Local +X along facade left->right (fx, fy), local +Y INTO building (-fy, fx) -> front facade sits at local y=-5.80.
    rot_ang = math.atan2(fy, fx)
    in_x, in_y = -fy, fx
    ox = front_mid.x + in_x * (5.80 * s_w)
    oy = front_mid.y + in_y * (5.80 * s_w)
    tr = Matrix.Translation((ox, oy, 0.30)) @ Euler((0, 0, rot_ang), "XYZ").to_matrix().to_4x4() @ Matrix.Diagonal((s_w, s_w, s_h, 1.0))

    def lbox(lx, ly, lz, sx, sy, sz, mat_idx, pitch_x=0.0, roll_y=0.0, uv_sc=0.22):
        m = tr @ Matrix.Translation((lx, ly, lz)) @ Euler((pitch_x, roll_y, 0.0), "XYZ").to_matrix().to_4x4() @ Matrix.Diagonal((sx, sy, sz, 1.0))
        ret = bmesh.ops.create_cube(bm, size=1.0, matrix=m)
        vset = set(ret["verts"])
        for f in bm.faces:
            if all(v in vset for v in f.verts):
                f.material_index = mat_idx
                for lp in f.loops:
                    c = lp.vert.co
                    lp[uv_layer].uv = ((c.x + c.y) * uv_sc, c.z * uv_sc)

    lbox(0.0, 1.7, 2.35, 24.0, 11.2, 4.70, 4)
    lbox(-8.9, -4.80, 2.30, 6.2, 2.0, 4.60, 4)
    lbox(8.9, -4.80, 2.30, 6.2, 2.0, 4.60, 4)
    lbox(0.0, -5.92, 3.04, 12.2, 0.72, 0.42, 7)
    lbox(0.0, -5.96, 3.28, 12.6, 0.84, 0.14, 7)

    lbox(0.0, -3.96, 1.55, 11.6, 0.16, 3.05, 6)
    for dx in (-3.2, -1.6, 0.0, 1.6, 3.2):
        lbox(dx, -4.08, 1.44, 1.24, 0.12, 2.50, 8)
        lbox(dx, -4.12, 1.44, 0.88, 0.10, 2.12, 9)
        lbox(dx, -4.16, 1.44, 0.05, 0.06, 2.50, 7)
    lbox(0.0, -4.95, 2.95, 12.0, 2.10, 0.16, 6)

    pier_xs = [-5.5, -3.3, -1.1, 1.1, 3.3, 5.5]
    for px in pier_xs:
        lbox(px, -5.88, 0.20, 0.56, 0.56, 0.40, 7)
        lbox(px, -5.88, 1.38, 0.38, 0.38, 2.00, 7)
        lbox(px, -5.88, 2.48, 0.52, 0.52, 0.22, 7)
    for i in range(5):
        ax0, ax1 = pier_xs[i], pier_xs[i + 1]
        amid = (ax0 + ax1) * 0.5
        span = (ax1 - ax0) * 0.5 - 0.18
        n_v = 11 if lod != "far" else 5
        for k in range(n_v):
            am = ((k + 0.5) / float(n_v)) * math.pi
            vx = amid - math.cos(am) * span
            vz = 2.42 + math.sin(am) * 0.40
            sp_h = max(0.08, 2.94 - vz)
            lbox(vx, -5.86, vz + sp_h * 0.5, (span * 2.0 / n_v) + 0.04, 0.34, sp_h, 7)

    lbox(0.0, -5.32, 3.88, 12.2, 0.48, 1.30, 4)
    lbox(0.0, -5.54, 3.88, 8.8, 0.24, 1.06, 6)
    for gx in (-3.6, -2.4, -1.2, 0.0, 1.2, 2.4, 3.6):
        lbox(gx, -5.60, 3.88, 0.96, 0.10, 0.98, 8)
        lbox(gx + 0.60, -5.66, 3.88, 0.08, 0.14, 1.04, 7)
    for wx in (-8.9, 8.9):
        lbox(wx, -5.78, 2.05, 2.2, 0.24, 2.20, 6)
        lbox(wx, -5.84, 2.05, 1.92, 0.10, 1.98, 8)
        lbox(wx, -5.90, 2.05, 0.06, 0.12, 1.98, 7)
        lbox(wx, -5.92, 0.98, 2.35, 0.24, 0.14, 7)

    gp0 = tr @ Vector((-12.2, -5.80, 4.58)); gp1 = tr @ Vector((12.2, -5.80, 4.58)); gp2 = tr @ Vector((0.0, -5.80, 7.02))
    fg = bm.faces.new((bm.verts.new(gp0), bm.verts.new(gp1), bm.verts.new(gp2)))
    fg.material_index = 4
    for lp in fg.loops:
        lp[uv_layer].uv = ((lp.vert.co.x + lp.vert.co.y) * 0.22, lp.vert.co.z * 0.22)
    lbox(0.0, -5.86, 6.08, 0.95, 0.16, 0.72, 7)
    lbox(0.0, -5.92, 6.08, 0.76, 0.10, 0.56, 6)
    lbox(0.0, -6.15, 4.52, 26.2, 1.65, 0.16, 6)
    n_raft = 24 if lod != "far" else 12
    for r_i in range(n_raft):
        rx = -12.4 + (24.8 * r_i) / float(n_raft - 1)
        lbox(rx, -6.48, 4.42, 0.12, 0.85, 0.16, 6)
    lbox(0.0, -5.25, 5.02, 26.4, 3.8, 0.24, 5, pitch_x=0.28, uv_sc=0.28)
    for side in (-1.0, 1.0):
        lbox(side * 6.4, 0.5, 5.98, 13.6, 13.8, 0.26, 5, roll_y=side * 0.19, uv_sc=0.26)
    n_tiles = 40 if lod == "near" else (20 if lod == "mid" else 10)
    for ti in range(n_tiles):
        tx = -12.8 + (25.6 * ti) / float(n_tiles - 1)
        lbox(tx, -5.45, 5.12, 0.24, 3.65, 0.15, 5, pitch_x=0.28, uv_sc=0.30)


def build_arrival_details(lod="near"):
    clear_scene()
    col = bpy.context.scene.collection
    rng = random.Random(2026)
    resection = json.load(open(RESECTION_JSON))

    # Materials (0..18)
    m_mulch = make_mulch_ring_mat()                                                                   # 0 dark bark mulch rings
    m_iron = make_mat("Arrival_LampPost_Iron", (0.020, 0.021, 0.020), roughness=0.62, metallic=0.0)  # 1 cast-iron lamp post
    m_lantern = make_mat("Arrival_LampPost_WarmGlow", (1.0, 0.86, 0.52), roughness=0.10, emit=10.0, emit_col=(1.0, 0.78, 0.34))  # 2 warm globes
    m_hedge = make_clipped_hedge_mat()                                                                # 3 dark dense clipped flat-top hedge
    m_stucco = make_stucco_mat()                                                                      # 4 warm Florida cream stucco
    m_roof = make_terracotta_tile_mat()                                                               # 5 3D terracotta clay barrel tiles
    m_soffit = make_mat("ProShop_DarkSoffit", (0.14, 0.11, 0.08), roughness=0.92)                     # 6 deep eave/portico shade
    m_trim = make_mat("ProShop_LimestoneTrim", (0.64, 0.59, 0.50), roughness=0.78)                    # 7 columns, arches, mullions
    m_win = make_mat("ProShop_ReflectiveGlass", (0.025, 0.035, 0.042), roughness=0.08, metallic=0.22) # 8 dark reflective glass
    m_lobby = make_mat("ProShop_LobbyWarm", (0.58, 0.40, 0.20), roughness=0.32, emit=0.95, emit_col=(1.0, 0.72, 0.34))  # 9 subtle warm lobby glow
    m_road = surfaces.road_mat()                                # 10 high-relief stamped concrete
    m_border = surfaces.gutter_mat()                                                        # 11 2-row rough grey paving stones
    m_turf = make_scanned_mat("Arrival_BermudaLawn", "lawn_fresh_diffuse.jpg", "grass_ground", 1024, 0.92, 0.9)                                                               # 12 photo-calibrated Bermuda turf
    m_leaf = make_mat("Arrival_HedgeMicroLeaf", (0.024, 0.046, 0.012), roughness=0.84)                # 13 tiny dark hedge silhouette leaves
    m_coral = make_scanned_mat("Arrival_CoralStoneHall", "coral_rubble_diffuse.jpg", "coral_stone_wall", 1024, 0.92, 1.0)                                                                  # 14 rough coral-stone ballroom hall
    # Grass blade colors closely harmonized with turf albedo so dense tufts read as continuous lush grass (no speckles.)
    m_blade1 = make_mat("Arrival_GrassBlade_Mid", (0.044, 0.094, 0.010), roughness=0.88)              # 15 warm olive-green
    m_blade2 = make_mat("Arrival_GrassBlade_Tip", (0.056, 0.114, 0.013), roughness=0.86)              # 16 subtle tip green
    m_blade3 = make_mat("Arrival_GrassBlade_Base", (0.028, 0.064, 0.007), roughness=0.92)             # 17 shaded root green
    m_border_fl = make_mat("Arrival_HotelFloralCurb", (0.34, 0.036, 0.024), roughness=0.88)           # 18 red poinsettia/ixora hedge band
    m_border_yl = make_mat("Arrival_HotelGoldHedge", (0.48, 0.34, 0.045), roughness=0.86)             # 19 warm yellow-gold croton/lantana band
    m_white_fl = make_mat("Arrival_WhitePostBlooms", (0.86, 0.85, 0.80), roughness=0.82)              # 20 white island blooms & valet posts
    m_kerb = surfaces.kerb_mat()                                                                       # 21 split granite kerb

    bark, bark_height = palms.bark_pictures()
    m_trunk = surfaces.picture_mat("Arrival_PalmBark", surfaces.pack("Arrival_Bark_Tex", bark), surfaces.pack("Arrival_Bark_Norm", surfaces.relief(bark_height, 3.0), True), 0.92, 0.9)  # 22
    m_old_stone = make_mat("Arrival_FountainStone", (0.17, 0.155, 0.125), roughness=0.9)               # 23
    m_red_paint = make_mat("Arrival_HydrantRed", (0.50, 0.035, 0.022), roughness=0.5)                 # 24
    m_leaf_deep = make_mat("Arrival_BedLeaf_Deep", (0.030, 0.050, 0.012), roughness=0.86)             # 25
    m_leaf_light = make_mat("Arrival_BedLeaf_Light", (0.105, 0.165, 0.030), roughness=0.86)           # 26

    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()

    # 1. Solved sweeping road, 2-row stone kerb, calibrated Bermuda turf & 16.5k 3D short grass blades (<12m)
    add_curved_approach_road_and_turf(bm, uv_layer, resection, rng, lod=lod)

    # 2. A low mound of red bark mulch around every palm foot of the photo, as wide as in the photo, with a loose edge.
    ring_segs = 40 if lod == "near" else 20
    z_at = lawn_height(bm)
    for grp in ("left_lawn", "left_date"):
        for item in resection["palms"].get(grp, []):
            px, py = item["xy"]
            rad = MULCH_RADII[item["name"]]
            inner = [bm.verts.new((px, py, z_at(px, py) + 0.15))] * ring_segs
            for share, rise in ((0.45, 0.13), (0.78, 0.075), (1.0, 0.004)):
                ring = []
                for i in range(ring_segs):
                    a = (i / ring_segs) * math.tau
                    loose = 0.05 * math.sin(a * 5.0 + px * 1.7) * math.cos(a * 3.0 + py) + rng.uniform(-0.035, 0.035) * share
                    ox, oy = px + rad * (share + loose) * math.cos(a), py + rad * (share + loose) * math.sin(a)
                    ring.append(bm.verts.new((ox, oy, z_at(ox, oy) + rise)))
                for i in range(ring_segs):
                    i2 = (i + 1) % ring_segs
                    f = bm.faces.new((inner[i], ring[i], ring[i2]) if share == 0.45 else (inner[i], ring[i], ring[i2], inner[i2]))
                    f.material_index, f.smooth = 0, True
                    for lp in f.loops:
                        lp[uv_layer].uv = (lp.vert.co.x * 1.6, lp.vert.co.y * 1.6)
                inner = ring

    # 3. Lamp, beds, signs, hydrant, fountain and palm trunks, each at its place in the photo
    cam = palms.PhotoCamera(resection["camera_bl"])
    shape = things.Shapes(bm, uv_layer)
    things.street_lamp(shape, resection["lamp_base"], 7.45, 1, 2)
    things.island_bed(shape, resection, (18, 18, 25), (26, 26, 19), (13,), 3, 21, 12, rng)
    things.white_bed(shape, (22.1, 1.0, ROAD_Z), 1.45, 21, 3, (13, 26, 25), 20, rng)
    for (u, v), turn, h, w in (((122, 236), 1.2, 1.0, 0.62), ((384, 223), 1.75, 0.95, 0.5), ((985, 237.5), 1.3, 0.5, 0.3)):
        at = cam.ground(u, v, 0.29)
        things.folding_sign(shape, at, turn, h, w, 1)
    for u, v in ((66, 217), (95, 215.5), (219.5, 215.5)):
        at = cam.ground(u, v, 0.29)
        shape.lathe(at, ((0.17, 0), (0.17, 0.04), (0.045, 0.06), (0.045, 0.92), (0.06, 0.95), (0.03, 1.0)), 20, 8)
    things.hydrant(shape, cam.ground(931.5, 249.5, 0.36), 0.42, 24, 20)
    things.tiered_fountain(shape, (35.2, 16.4, 0.30), 23, (13, 26, 25), rng)
    lines = palms.trunk_lines(resection, lawn_height(bm))
    palms.add_trunks(bm, uv_layer, lines, 22)
    palms.write_crowns(lines)

    # 4. ONE clipped, dark, dense flat-topped resort hedge along exact solved right lawn strip
    add_clipped_flat_top_hedge(bm, uv_layer, resection, rng, lod=lod)

    # 5. Visible hotel behind palms: coral-stone ballroom hall, long low brick-red roofed north wing & valet pavilion.
    add_visible_hotel_and_coral_hall(bm, uv_layer, resection, lod=lod)

    # 6. Exact solved right-hand Mediterranean Pro-Shop pavilion
    add_mediterranean_proshop(bm, uv_layer, resection, lod=lod)

    bm.normal_update()
    # Ground faces must look up: the light bake reads the side that the normal shows.
    for f in bm.faces:
        if f.material_index in (0, 10, 12) and f.normal.z < 0:
            f.normal_flip()
    hedge = [f for f in bm.faces if f.material_index == 3 and len(f.edges) >= 4]
    bmesh.ops.recalc_face_normals(bm, faces=hedge)
    ground_down = sum(1 for f in bm.faces if f.material_index in (0, 10, 11, 12) and f.normal.z < 0)
    assert ground_down == 0, f"{ground_down} ground faces look down"
    me = bpy.data.meshes.new("Doral_ArrivalDetails")
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new("Doral_ArrivalDetails", me)
    for m in (m_mulch, m_iron, m_lantern, m_hedge, m_stucco, m_roof, m_soffit,
              m_trim, m_win, m_lobby, m_road, m_border, m_turf, m_leaf,
              m_coral, m_blade1, m_blade2, m_blade3, m_border_fl, m_border_yl, m_white_fl, m_kerb,
              m_trunk, m_old_stone, m_red_paint, m_leaf_deep, m_leaf_light):
        obj.data.materials.append(m)
    col.objects.link(obj)
    bpy.ops.object.select_all(action="DESELECT")
    for person in things.people(resection, 0.29):
        person.select_set(True)
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.join()
    me = obj.data

    out_path = os.path.join(OUT_DIR, f"doral-arrival-details-{lod}.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=False,
        export_apply=True,
        export_yup=True,
        export_materials="EXPORT",
    )
    print(f"Exported arrival-details {lod}: {len(me.polygons)} polys, {os.path.getsize(out_path)/1024:.0f} KB -> {out_path}")


if __name__ == "__main__":
    build_arrival_details("near")  # the bake writes the same model to the other sizes
