"""Arrival masonry for Doral."""
import bpy
import math
from arrival_surfaces import _fbm, _hash2, make_normal_from_heights, make_packed_image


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
