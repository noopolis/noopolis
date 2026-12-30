"""Build ONE finished clean Royal Palm architecture (with 6 natural bark/bend variants royal-palm-{a..f})
and ONE finished clean Canary Island Date Palm (date-palm), ZERO kinks & ZERO dark diamond cards!

- Smooth straight/gently curved ash-grey & brown-grey ringed trunks (no top kinks, ring contrast < 6/255, lichen spots)
- Smooth olive-green crownshaft joining seamlessly into a dense lush arching 3D feathered crown
- Real individual slender pinnate leaflets along curved rachis spines (no flat diamond cards.)
- 3-4 natural hanging dry tawny-tan dead fronds drooping beneath the crownshaft
- Clean near / mid / far LODs (all keeping real feathered fronds, no broken decimated blobs)

Usage:
  blender --background --factory-startup --python packages/builder/blender/doral/slim_royal_palms.py
"""
import math
import os
import random
import bmesh
import bpy
import numpy as np
from mathutils import Vector

PARTS = os.environ.get("DORAL_PARTS", "")

# 6 distinct natural trunk variants: (base_rgb, mottle_amp, lichen_amt, dark_amt, lean_x, lean_y, rad_m, height_m, seed)
TRUNK_VARIANTS = {
    "a": ((0.24, 0.23, 0.19), 0.085, 0.44, 0.22,  0.18, -0.09, 0.132, 15.6, 11),
    "b": ((0.29, 0.27, 0.22), 0.075, 0.28, 0.16, -0.15,  0.12, 0.138, 15.8, 23),
    "c": ((0.14, 0.135, 0.12), 0.055, 0.20, 0.36,  0.22,  0.14, 0.124, 15.2, 37),
    "d": ((0.31, 0.30, 0.26), 0.080, 0.54, 0.14, -0.19, -0.10, 0.134, 15.5, 53),
    "e": ((0.19, 0.185, 0.15), 0.070, 0.36, 0.28,  0.14, -0.16, 0.128, 15.4, 71),
    "f": ((0.17, 0.16, 0.14), 0.065, 0.48, 0.32, -0.22,  0.16, 0.130, 15.7, 97),
}


def np_vnoise(x, y, seed):
    ix = np.floor(x).astype(np.int64)
    iy = np.floor(y).astype(np.int64)
    ux = x - ix; uy = y - iy
    u = ux * ux * (3.0 - 2.0 * ux)
    v = uy * uy * (3.0 - 2.0 * uy)
    def h(a, b):
        n = (a * 374761393 + b * 668265263 + seed * 1442695041) & 0xFFFFFFFF
        n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
        return (((n ^ (n >> 16)) & 0xFFFF) / 65535.0).astype(np.float32)
    return (h(ix, iy) * (1 - u) * (1 - v) + h(ix + 1, iy) * u * (1 - v)
            + h(ix, iy + 1) * (1 - u) * v + h(ix + 1, iy + 1) * u * v)


def np_fbm(x, y, seed, octs=4):
    val = np.zeros_like(x, dtype=np.float32)
    amp, freq = 0.5, 1.0
    for o in range(octs):
        val += amp * np_vnoise(x * freq, y * freq, seed + o * 23)
        freq *= 2.04; amp *= 0.5
    return val


def pack_np_image(name, r, g, b, non_color=False):
    sz = r.shape[0]
    img = bpy.data.images.new(name=name, width=sz, height=sz, alpha=False, float_buffer=False)
    if non_color:
        img.colorspace_settings.name = "Non-Color"
    rgba = np.ones((sz, sz, 4), dtype=np.float32)
    rgba[:, :, 0] = np.clip(r, 0.0, 1.0)
    rgba[:, :, 1] = np.clip(g, 0.0, 1.0)
    rgba[:, :, 2] = np.clip(b, 0.0, 1.0)
    img.pixels.foreach_set(rgba.ravel())
    img.pack()
    return img


def make_mat(name, col, roughness=0.78):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*col, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    return mat


def make_bark_mat(name, base_rgb, mottle_amp, lichen_amt, dark_amt, seed, is_date=False):
    sz = 256
    yy, xx = np.mgrid[0:sz, 0:sz].astype(np.float32)
    fx, fy = xx / float(sz), yy / float(sz)
    ang = fx * math.tau
    uc, vc = np.cos(ang) * 1.8 + 2.5, np.sin(ang) * 1.8 + 2.5

    if is_date:
        # Classic diamond leaf-scar bark for Canary Island Date Palm
        d1 = np.abs(((fx * 10.0 + fy * 16.0) % 1.0) - 0.5)
        d2 = np.abs(((fx * 10.0 - fy * 16.0) % 1.0) - 0.5)
        scar = np.clip(1.0 - np.minimum(d1, d2) * 3.8, 0.0, 1.0)
        mottle = np_fbm(uc * 2.2, fy * 10.0 + vc * 1.4, seed, 4)
        h = (0.55 * (1.0 - scar) + 0.35 * mottle + 0.10 * np_vnoise(xx * 0.5, yy * 0.5, seed + 17)).astype(np.float32)
        dim = (0.72 + 0.28 * (1.0 - scar)) * (0.85 + 0.30 * mottle)
        r = base_rgb[0] * dim; g = base_rgb[1] * dim; b = base_rgb[2] * dim
        max_ring_delta = 0.0
    else:
        ring_phase = fy * 24.0 + 0.30 * np.sin(ang * 2.0 + seed) + 0.20 * np_vnoise(uc, fy * 8.0, seed + 5)
        ring_f = ring_phase - np.floor(ring_phase)
        scar = 1.0 - np.clip(np.abs(ring_f - 0.16) / 0.14, 0.0, 1.0)
        mottle = np_fbm(uc * 1.4, fy * 7.0 + vc * 1.0, seed + 17, 4)
        fissure = np_fbm(uc * 6.5, fy * 4.5 + vc * 6.5, seed + 53, 3)
        streak = np_fbm(uc * 3.0, fy * 1.8 + vc * 3.0, seed + 131, 3)
        lichen_n = np_fbm(uc * 2.8 + 1.1, fy * 11.0 + vc * 2.8, seed + 197, 4)
        lichen = np.clip((lichen_n - 0.62) / 0.16, 0.0, 1.0) * lichen_amt
        grain = np_vnoise(xx * 0.8, yy * 0.8, seed + 89)
        h = (0.14 * (1.0 - scar) + 0.48 * fissure + 0.24 * mottle + 0.14 * grain).astype(np.float32)
        ring_dim = 1.0 - 0.030 * scar
        damp_dim = 1.0 - dark_amt * np.maximum(0.0, 0.58 - streak) * 0.65
        br = (base_rgb[0] + mottle_amp * (mottle - 0.5) + 0.035 * (fissure - 0.5)) * ring_dim * damp_dim
        bg = (base_rgb[1] + mottle_amp * (mottle - 0.5) + 0.035 * (fissure - 0.5)) * ring_dim * damp_dim
        bb = (base_rgb[2] + mottle_amp * (mottle - 0.5) + 0.030 * (fissure - 0.5)) * ring_dim * damp_dim
        r = br * (1.0 - lichen) + 0.44 * lichen
        g = bg * (1.0 - lichen) + 0.46 * lichen
        b = bb * (1.0 - lichen) + 0.40 * lichen
        lums = (0.299 * r + 0.587 * g + 0.114 * b).mean(axis=1)
        max_ring_delta = float(np.max(np.abs(lums[6:-6] - np.convolve(lums, np.ones(13) / 13.0, mode="valid")))) * 255.0

    img_col = pack_np_image(f"{name}_Tex", r, g, b)
    hl = np.roll(h, 1, axis=1); hr = np.roll(h, -1, axis=1)
    hd = np.roll(h, 1, axis=0); hu = np.roll(h, -1, axis=0)
    nx = (hl - hr) * 2.6; ny = (hd - hu) * 2.2; nz = np.ones_like(nx)
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz)
    img_nrm = pack_np_image(f"{name}_Norm", nx * inv * 0.5 + 0.5, ny * inv * 0.5 + 0.5, nz * inv * 0.5 + 0.5, non_color=True)

    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = 0.92
    t_col = nt.nodes.new("ShaderNodeTexImage"); t_col.image = img_col
    t_nrm = nt.nodes.new("ShaderNodeTexImage"); t_nrm.image = img_nrm
    nmap = nt.nodes.new("ShaderNodeNormalMap"); nmap.inputs["Strength"].default_value = 0.65
    nt.links.new(t_col.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(t_nrm.outputs["Color"], nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    return mat, max_ring_delta


def add_curved_frond(bm, uv_layer, origin, azim, elev0, droop, length, n_pairs, leaf_len, leaf_w, rachis_mat, leaf_mat, rng, dry=False):
    """Build ONE lush realistic 3D pinnate palm frond: smooth arching rachis + paired V-angled slender leaflets."""
    ca, sa = math.cos(azim), math.sin(azim)
    dir_h = Vector((ca, sa, 0.0))
    side_v = Vector((-sa, ca, 0.0))
    n_spine = max(6, n_pairs // 2)
    spine_pts = []
    for i in range(n_spine + 1):
        t = i / float(n_spine)
        r_dist = length * t
        z_off = length * (math.sin(elev0) * t - droop * (t ** 1.85))
        # Subtle natural side twist
        sway = math.sin(t * math.pi) * rng.uniform(-0.04, 0.04) * length
        p = origin + dir_h * r_dist + side_v * sway + Vector((0.0, 0.0, z_off))
        spine_pts.append(p)

    # Tapered 3D rachis rib (triangular cross-section so light catches cleanly without heavy polys)
    for i in range(n_spine):
        p0, p1 = spine_pts[i], spine_pts[i + 1]
        t = i / float(n_spine)
        rw = 0.026 * (1.0 - 0.72 * t)
        v0 = bm.verts.new(p0 - side_v * rw)
        v1 = bm.verts.new(p0 + side_v * rw)
        v2 = bm.verts.new(p1 + side_v * (rw * 0.8))
        v3 = bm.verts.new(p1 - side_v * (rw * 0.8))
        f = bm.faces.new((v0, v1, v2, v3))
        f.material_index = rachis_mat

    # Paired individual slender tapered leaflets fanning outward & gently drooping in 2 ranks.
    for k in range(1, n_pairs):
        t = 0.10 + 0.88 * (k / float(n_pairs))
        sf = t * n_spine
        si = min(n_spine - 1, int(sf))
        frac = sf - si
        base = spine_pts[si].lerp(spine_pts[si + 1], frac)
        tang = (spine_pts[si + 1] - spine_pts[si]).normalized()
        up_v = side_v.cross(tang).normalized()
        # Envelope: shortest near stem & tip, fullest in middle.
        env = math.sin(math.pi * ((t - 0.06) / 0.94)) ** 0.65
        ll = leaf_len * max(0.28, env) * rng.uniform(0.90, 1.10)
        lw = leaf_w * (0.75 + 0.35 * env)
        for sgn in (-1.0, 1.0):
            # Royal palms have leaflets radiating in multiple planes (plumose look!); dry fronds hang limp downward.
            if dry:
                out_dir = (side_v * (sgn * 0.45) + tang * 0.30 + Vector((0.0, 0.0, -0.85))).normalized()
            else:
                plane_tilt = rng.uniform(-0.32, 0.52)
                out_dir = (side_v * (sgn * 0.82) + tang * 0.34 + up_v * plane_tilt).normalized()
            mid = base + out_dir * (ll * 0.52) + Vector((0.0, 0.0, -ll * (0.14 if not dry else 0.24)))
            tip = base + out_dir * ll + Vector((0.0, 0.0, -ll * (0.42 if not dry else 0.58)))
            b0 = bm.verts.new(base - tang * (lw * 0.5))
            b1 = bm.verts.new(base + tang * (lw * 0.5))
            m1 = bm.verts.new(mid + tang * (lw * 0.36))
            m0 = bm.verts.new(mid - tang * (lw * 0.36))
            vt = bm.verts.new(tip)
            f1 = bm.faces.new((b0, b1, m1, m0))
            f2 = bm.faces.new((m0, m1, vt))
            f1.material_index = leaf_mat
            f2.material_index = leaf_mat


def build_royal_palm(letter, lod):
    base_rgb, mottle_amp, lichen_amt, dark_amt, lean_x, lean_y, rad_m, total_h, seed = TRUNK_VARIANTS[letter]
    rng = random.Random(seed + (0 if lod == "near" else (100 if lod == "mid" else 200)))
    bpy.ops.wm.read_factory_settings(use_empty=True)

    m_bark, ring_delta = make_bark_mat(f"RoyalBark_{letter}", base_rgb, mottle_amp, lichen_amt, dark_amt, seed, is_date=False)
    m_cshaft = make_mat(f"RoyalCrownshaft_{letter}", (0.14, 0.22, 0.06), roughness=0.58)
    m_rachis = make_mat(f"RoyalRachis_{letter}", (0.16, 0.22, 0.06), roughness=0.72)
    m_leaf_a = make_mat(f"RoyalFrondDark_{letter}", (0.024, 0.052, 0.011), roughness=0.72)
    m_leaf_b = make_mat(f"RoyalFrondMid_{letter}", (0.038, 0.076, 0.016), roughness=0.70)
    m_leaf_c = make_mat(f"RoyalFrondWarm_{letter}", (0.052, 0.092, 0.022), roughness=0.72)
    m_dry = make_mat(f"RoyalDryFrond_{letter}", (0.24, 0.16, 0.075), roughness=0.90)

    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()

    # 1. Smooth, straight, gently curved ash-grey ringed trunk (no kinks!) + smooth olive-green crownshaft
    trunk_h = total_h - 3.6
    cshaft_h = 1.85
    sides = 14 if lod == "near" else (10 if lod == "mid" else 8)
    rings_t = 22 if lod == "near" else (14 if lod == "mid" else 8)

    def spine_xy(z):
        t = max(0.0, min(1.0, z / (trunk_h + cshaft_h)))
        c = (t * t) * 0.72 + math.sin(t * math.pi) * 0.28
        return lean_x * c, lean_y * c

    ring_verts = []
    ring_zs = []
    for i in range(rings_t + 1):
        t = i / float(rings_t)
        z = t * trunk_h
        cx, cy = spine_xy(z)
        # Subtle natural root flare at base + smooth royal palm taper (no abrupt steps.)
        flare = 1.0 + 0.32 * math.exp(-z * 1.4)
        sway_bulge = 1.0 + 0.08 * math.sin(t * math.pi)
        r = rad_m * flare * sway_bulge * (1.0 - 0.14 * t)
        rv = []
        for s in range(sides):
            a = (s / float(sides)) * math.tau
            rv.append(bm.verts.new((cx + r * math.cos(a), cy + r * math.sin(a), z)))
        ring_verts.append(rv)
        ring_zs.append(z)

    for i in range(rings_t):
        for s in range(sides):
            s2 = (s + 1) % sides
            f = bm.faces.new((ring_verts[i][s], ring_verts[i][s2], ring_verts[i + 1][s2], ring_verts[i + 1][s]))
            f.material_index = 0
            u0, u1 = s / float(sides), (s + 1) / float(sides)
            v0, v1 = ring_zs[i] * 0.22, ring_zs[i + 1] * 0.22
            f.loops[0][uv_layer].uv = (u0, v0); f.loops[1][uv_layer].uv = (u1, v0)
            f.loops[2][uv_layer].uv = (u1, v1); f.loops[3][uv_layer].uv = (u0, v1)

    # Smooth olive-green crownshaft seamlessly continuing from top ring of trunk.
    cs_rings = [ring_verts[-1]]
    for j in range(1, 5):
        tj = j / 4.0
        z = trunk_h + tj * cshaft_h
        cx, cy = spine_xy(z)
        r = rad_m * (0.94 - 0.18 * tj + 0.08 * math.sin(tj * math.pi))
        rv = []
        for s in range(sides):
            a = (s / float(sides)) * math.tau
            rv.append(bm.verts.new((cx + r * math.cos(a), cy + r * math.sin(a), z)))
        cs_rings.append(rv)
    for j in range(4):
        for s in range(sides):
            s2 = (s + 1) % sides
            f = bm.faces.new((cs_rings[j][s], cs_rings[j][s2], cs_rings[j + 1][s2], cs_rings[j + 1][s]))
            f.material_index = 1

    # 2. Dense lush opaque 3D arching feathered royal palm crown + 4 hanging dry tawny fronds.
    crown_x, crown_y = spine_xy(trunk_h + cshaft_h)
    crown_top = Vector((crown_x, crown_y, trunk_h + cshaft_h - 0.10))
    n_fronds = 32 if lod == "near" else (24 if lod == "mid" else 14)
    n_pairs = 26 if lod == "near" else (18 if lod == "mid" else 11)
    for k in range(n_fronds):
        azim = k * 2.39996 + rng.uniform(-0.10, 0.10)
        tier = k / float(n_fronds)
        elev0 = 1.04 - 1.24 * tier + rng.uniform(-0.08, 0.08)
        droop = 0.24 + 0.66 * tier + rng.uniform(-0.05, 0.05)
        flen = rng.uniform(3.8, 4.9) * (0.80 + 0.26 * math.sin(tier * math.pi))
        lmat = 3 if tier > 0.56 else (4 if tier > 0.22 else 5)
        add_curved_frond(bm, uv_layer, crown_top + Vector((0, 0, (0.35 - tier * 0.55))),
                         azim, elev0, droop, flen, n_pairs, 0.94, 0.078, 2, lmat, rng, dry=False)

    # 4 natural hanging dry tawny-tan dead fronds drooping gently right beneath the green crown.
    n_dry = 4 if lod != "far" else 2
    dry_base = Vector((crown_x, crown_y, trunk_h + cshaft_h - 0.55))
    for dk in range(n_dry):
        azim = rng.uniform(0.0, math.tau)
        add_curved_frond(bm, uv_layer, dry_base, azim, -0.45, 0.92, rng.uniform(2.6, 3.4),
                         max(10, n_pairs // 2), 0.78, 0.068, 6, 6, rng, dry=True)

    bm.normal_update()
    me = bpy.data.meshes.new(f"RoyalPalm_{letter}_{lod}")
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(f"RoyalPalm_{letter}_{lod}", me)
    for m in (m_bark, m_cshaft, m_rachis, m_leaf_a, m_leaf_b, m_leaf_c, m_dry):
        obj.data.materials.append(m)
    bpy.context.scene.collection.objects.link(obj)

    out_dir = os.path.join(PARTS, f"royal-palm-{letter}")
    os.makedirs(out_dir, exist_ok=True)
    out_path = os.path.join(out_dir, f"royal-palm-{letter}-{lod}.glb")
    bpy.ops.export_scene.gltf(filepath=out_path, export_format="GLB", use_selection=False, export_apply=True, export_yup=True, export_materials="EXPORT")
    print(f"[palm] royal-palm-{letter}-{lod}: {len(me.polygons)} polys, {os.path.getsize(out_path)/1024:.0f} KB, ring_delta={ring_delta:.2f}/255")


def build_date_palm(lod):
    """Finished Canary Island Date Palm (Phoenix canariensis): stout diamond trunk, dense lush arching pinnate crown & hanging dry fronds."""
    rng = random.Random(404 + (0 if lod == "near" else 77))
    bpy.ops.wm.read_factory_settings(use_empty=True)

    m_bark, _ = make_bark_mat("DateBark", (0.20, 0.15, 0.10), 0.07, 0.0, 0.15, 311, is_date=True)
    m_rachis = make_mat("DateRachis", (0.14, 0.18, 0.05), roughness=0.74)
    m_leaf_a = make_mat("DateFrondDark", (0.022, 0.048, 0.010), roughness=0.72)
    m_leaf_b = make_mat("DateFrondMid", (0.034, 0.068, 0.014), roughness=0.70)
    m_leaf_c = make_mat("DateFrondWarm", (0.048, 0.084, 0.018), roughness=0.72)
    m_dry = make_mat("DateDryFrond", (0.24, 0.16, 0.075), roughness=0.90)

    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()

    trunk_h = 6.2
    sides = 14 if lod == "near" else 10
    rings_t = 14 if lod == "near" else 9
    ring_verts, ring_zs = [], []
    for i in range(rings_t + 1):
        t = i / float(rings_t)
        z = t * trunk_h
        # Stout pineapple-bulb crown base at top + flared root base
        r = 0.34 * (1.0 + 0.25 * math.exp(-z * 1.2) + 0.42 * (t ** 5))
        rv = [bm.verts.new((r * math.cos(s / sides * math.tau), r * math.sin(s / sides * math.tau), z)) for s in range(sides)]
        ring_verts.append(rv); ring_zs.append(z)
    for i in range(rings_t):
        for s in range(sides):
            s2 = (s + 1) % sides
            f = bm.faces.new((ring_verts[i][s], ring_verts[i][s2], ring_verts[i + 1][s2], ring_verts[i + 1][s]))
            f.material_index = 0
            u0, u1 = s / float(sides), (s + 1) / float(sides)
            v0, v1 = ring_zs[i] * 0.26, ring_zs[i + 1] * 0.26
            f.loops[0][uv_layer].uv = (u0, v0); f.loops[1][uv_layer].uv = (u1, v0)
            f.loops[2][uv_layer].uv = (u1, v1); f.loops[3][uv_layer].uv = (u0, v1)

    crown_ctr = Vector((0.0, 0.0, trunk_h + 0.15))
    n_fronds = 44 if lod == "near" else (30 if lod == "mid" else 16)
    n_pairs = 24 if lod == "near" else (16 if lod == "mid" else 10)
    for k in range(n_fronds):
        azim = k * 2.39996 + rng.uniform(-0.08, 0.08)
        tier = k / float(n_fronds)
        elev0 = 1.22 - 1.42 * tier + rng.uniform(-0.06, 0.06)
        droop = 0.20 + 0.68 * tier
        flen = rng.uniform(3.9, 5.1) * (0.78 + 0.26 * math.sin(tier * math.pi))
        lmat = 2 if tier > 0.56 else (3 if tier > 0.22 else 4)
        add_curved_frond(bm, uv_layer, crown_ctr + Vector((0, 0, (0.35 - tier * 0.6))),
                         azim, elev0, droop, flen, n_pairs, 0.78, 0.068, 1, lmat, rng, dry=False)
    for _ in range(5 if lod != "far" else 2):
        add_curved_frond(bm, uv_layer, crown_ctr + Vector((0, 0, -0.45)),
                         rng.uniform(0, math.tau), -0.48, 0.88, rng.uniform(2.8, 3.6), max(8, n_pairs // 2), 0.64, 0.058, 5, 5, rng, dry=True)

    bm.normal_update()
    me = bpy.data.meshes.new(f"DatePalm_{lod}")
    bm.to_mesh(me); bm.free()
    obj = bpy.data.objects.new(f"DatePalm_{lod}", me)
    for m in (m_bark, m_rachis, m_leaf_a, m_leaf_b, m_leaf_c, m_dry):
        obj.data.materials.append(m)
    bpy.context.scene.collection.objects.link(obj)
    out_dir = os.path.join(PARTS, "date-palm")
    os.makedirs(out_dir, exist_ok=True)
    out_path = os.path.join(out_dir, f"date-palm-{lod}.glb")
    bpy.ops.export_scene.gltf(filepath=out_path, export_format="GLB", use_selection=False, export_apply=True, export_yup=True, export_materials="EXPORT")
    print(f"[palm] date-palm-{lod}: {len(me.polygons)} polys, {os.path.getsize(out_path)/1024:.0f} KB")


if __name__ == "__main__":
    for letter in ("a", "b", "c", "d", "e", "f"):
        for lod in ("near", "mid", "far"):
            build_royal_palm(letter, lod)
    for lod in ("near", "mid", "far"):
        build_date_palm(lod)
