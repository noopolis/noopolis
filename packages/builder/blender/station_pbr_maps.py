"""Shared procedural PBR texture generators for Cycles-baked station halls."""
import os
import bpy
import numpy as np


def height_to_normal(h: np.ndarray, strength: float = 2.0) -> np.ndarray:
    """Converts a 2D [0..1] heightfield into a tangent-space normal map RGBA float32 array."""
    gx = (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) * 0.5 * strength
    gy = (np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)) * 0.5 * strength
    nx, ny, nz = -gx, -gy, np.ones_like(h)
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    out = np.ones((h.shape[0], h.shape[1], 4), dtype=np.float32)
    out[:, :, 0] = nx * inv * 0.5 + 0.5
    out[:, :, 1] = ny * inv * 0.5 + 0.5
    out[:, :, 2] = nz * inv * 0.5 + 0.5
    return out


def save_image(name: str, rgba: np.ndarray, out_dir: str, colorspace: str = "sRGB") -> bpy.types.Image:
    """Saves an RGBA float32 [0..1] numpy array as PNG and loads it as a packed Blender image."""
    os.makedirs(out_dir, exist_ok=True)
    h, w, _ = rgba.shape
    img = bpy.data.images.new(name, width=w, height=h, alpha=True)
    img.pixels.foreach_set(np.clip(rgba, 0.0, 1.0).astype(np.float32).ravel())
    img.filepath_raw = os.path.join(out_dir, f"{name}.png")
    img.file_format = "PNG"
    img.save()
    loaded = bpy.data.images.load(img.filepath_raw, check_existing=True)
    try:
        loaded.colorspace_settings.name = colorspace
    except Exception:
        pass
    loaded.pack()
    return loaded


def _fbm(size: int, seed: int, octaves: tuple[tuple[int, float], ...]) -> np.ndarray:
    """Tileable multi-octave smooth value noise."""
    rng = np.random.default_rng(seed)
    acc = np.zeros((size, size), dtype=np.float32)
    yy, xx = np.mgrid[0:size, 0:size]
    for grid, weight in octaves:
        g = rng.normal(0.0, 1.0, size=(grid, grid)).astype(np.float32)
        fx, fy = (xx * grid) / float(size), (yy * grid) / float(size)
        x0, y0 = np.floor(fx).astype(np.int32) % grid, np.floor(fy).astype(np.int32) % grid
        x1, y1 = (x0 + 1) % grid, (y0 + 1) % grid
        tx, ty = fx - np.floor(fx), fy - np.floor(fy)
        tx = tx * tx * (3.0 - 2.0 * tx)
        ty = ty * ty * (3.0 - 2.0 * ty)
        v0 = g[y0, x0] * (1.0 - tx) + g[y0, x1] * tx
        v1 = g[y1, x0] * (1.0 - tx) + g[y1, x1] * tx
        acc += (v0 * (1.0 - ty) + v1 * ty) * weight
    return acc


def make_pbr_material(
    name: str,
    diff_img: bpy.types.Image | None = None,
    rough_img: bpy.types.Image | None = None,
    norm_img: bpy.types.Image | None = None,
    base_color: tuple[float, float, float] = (0.5, 0.5, 0.5),
    metallic: float = 0.0,
    roughness: float = 0.65,
    normal_strength: float = 1.0,
    emission_color: tuple[float, float, float] | None = None,
    emission_strength: float = 0.0,
    alpha: float = 1.0,
) -> bpy.types.Material:
    """Creates a clean Principled BSDF material compatible with glTF 2.0 export."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Alpha"].default_value = alpha
    if alpha < 0.999:
        mat.blend_method = "BLEND"
    if emission_color and emission_strength > 0.0:
        bsdf.inputs["Emission Color"].default_value = (*emission_color, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    if diff_img:
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = diff_img
        nt.links.new(t.outputs["Color"], bsdf.inputs["Base Color"])
    if rough_img:
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = rough_img
        nt.links.new(t.outputs["Color"], bsdf.inputs["Roughness"])
    if norm_img:
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = norm_img
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nm.inputs["Strength"].default_value = normal_strength
        nt.links.new(t.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_asphalt_maps(out_dir: str, name: str = "Asphalt", size: int = 512, tone: tuple[float, float, float] = (1.0, 1.0, 1.0)):
    """Worn dark station asphalt with crisp fine aggregate grit, smooth foot-traffic sheen and thin joints (no blotches)."""
    yy, xx = np.mgrid[0:size, 0:size]
    fine = _fbm(size, 11, ((16, 0.40), (32, 0.35), (64, 0.25)))
    rng = np.random.default_rng(37)
    grit = rng.normal(0.0, 0.055, size=(size, size)).astype(np.float32)
    pebbles = (rng.random((size, size)) > 0.93).astype(np.float32) * 0.11

    wear_lane = np.exp(-((xx / float(size) - 0.50) / 0.32) ** 2) * 0.11
    joint = (yy % (size // 2)) < 2

    base = np.clip(0.52 + fine * 0.045 + wear_lane * 1.10 + grit * 0.50 + pebbles * 1.15, 0.26, 0.76)
    diff = np.ones((size, size, 4), dtype=np.float32)
    diff[:, :, 0] = base * 1.00
    diff[:, :, 1] = base * 0.995
    diff[:, :, 2] = base * 0.98
    diff[joint, :3] *= 0.62
    diff[:, :, :3] *= np.asarray(tone, dtype=np.float32)

    r_val = np.clip(0.56 - wear_lane * 1.4 + fine * 0.08 + grit * 0.45, 0.28, 0.84)
    r_val[joint] = 0.86
    rough = np.ones((size, size, 4), dtype=np.float32)
    rough[:, :, 0] = rough[:, :, 1] = rough[:, :, 2] = r_val

    h_field = np.clip(0.5 + grit * 1.4 + pebbles * 1.1 + fine * 0.2, 0.0, 1.0)
    h_field[joint] = 0.14
    return (
        save_image(name + "_D", diff, out_dir, "sRGB"),
        save_image(name + "_R", rough, out_dir, "Non-Color"),
        save_image(name + "_N", height_to_normal(h_field, 2.4), out_dir, "Non-Color"),
    )


def make_ballast_maps(out_dir: str, name: str = "Ballast", size: int = 1024, tone: tuple[float, float, float] = (1.0, 1.0, 1.0)):
    """High-resolution neutral cool-grey crushed granite ballast stones with crisp sharp facets and deep crevices."""
    rng = np.random.default_rng(71)
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    # 24x24 jittered grid = 576 crisp angular granite stones with O(1) 3x3 neighbor Voronoi evaluation
    g = 24
    cell = float(size) / g
    jx = rng.uniform(0.14, 0.86, size=(g, g)).astype(np.float32)
    jy = rng.uniform(0.14, 0.86, size=(g, g)).astype(np.float32)
    stone_col = rng.uniform(0.18, 0.80, size=(g, g)).astype(np.float32)
    stone_tint = rng.uniform(-0.018, 0.018, size=(g, g)).astype(np.float32)

    gx_i = np.floor(xx / cell).astype(np.int32)
    gy_i = np.floor(yy / cell).astype(np.int32)
    d1 = np.full((size, size), 1e9, dtype=np.float32)
    d2 = np.full((size, size), 1e9, dtype=np.float32)
    best_col = np.zeros((size, size), dtype=np.float32)
    best_tint = np.zeros((size, size), dtype=np.float32)

    for oy in (-1, 0, 1):
        ny = (gy_i + oy) % g
        for ox in (-1, 0, 1):
            nx = (gx_i + ox) % g
            cx = (gx_i + ox + jx[ny, nx]) * cell
            cy = (gy_i + oy + jy[ny, nx]) * cell
            dist = np.hypot(xx - cx, yy - cy)
            closer = dist < d1
            d2 = np.where(closer, d1, np.minimum(d2, dist))
            d1 = np.where(closer, dist, d1)
            best_col = np.where(closer, stone_col[ny, nx], best_col)
            best_tint = np.where(closer, stone_tint[ny, nx], best_tint)

    edge = np.clip((d2 - d1) / (cell * 0.22), 0.0, 1.0)
    crevice = edge ** 0.78
    grit = rng.normal(0.0, 0.045, size=(size, size)).astype(np.float32)
    micro = _fbm(size, 79, ((16, 0.55), (48, 0.45))) * 0.06
    val = np.clip(best_col * crevice + grit + micro, 0.04, 0.90)

    diff = np.ones((size, size, 4), dtype=np.float32)
    # Neutral cool-grey granite stones (zero brown mud tint)
    diff[:, :, 0] = np.clip(val * 0.99 + best_tint, 0.04, 0.90)
    diff[:, :, 1] = np.clip(val * 1.00, 0.04, 0.90)
    diff[:, :, 2] = np.clip(val * 1.01 - best_tint, 0.04, 0.91)
    diff[:, :, :3] *= np.asarray(tone, dtype=np.float32)

    rough = np.ones((size, size, 4), dtype=np.float32)
    r_val = np.clip(0.88 - val * 0.28, 0.54, 0.96)
    rough[:, :, 0] = rough[:, :, 1] = rough[:, :, 2] = r_val

    h_field = np.clip(crevice * 0.88 + grit * 0.7, 0.0, 1.0)
    return (
        save_image(name + "_D", diff, out_dir, "sRGB"),
        save_image(name + "_R", rough, out_dir, "Non-Color"),
        save_image(name + "_N", height_to_normal(h_field, 4.2), out_dir, "Non-Color"),
    )


def make_metro_tile_maps(out_dir: str, name: str = "MetroTile", size: int = 512):
    """Bright white glazed Parisian metro tiles (7.5x15cm brick bond) with thin light-grey joints."""
    yy, xx = np.mgrid[0:size, 0:size]
    rows, cols = 16, 8
    rh, cw = size // rows, size // cols
    row = yy // rh
    x_shift = (xx + (row % 2) * (cw // 2)) % size
    lx, ly = x_shift % cw, yy % rh
    grout = (lx == 0) | (ly == 0)
    bevel = ((lx == 1) | (lx == cw - 1) | (ly == 1) | (ly == rh - 1)) & (~grout)

    rng = np.random.default_rng(47)
    tile_v = rng.uniform(0.96, 1.01, size=(rows, cols)).astype(np.float32)
    tv = tile_v[row % rows, (x_shift // cw) % cols]
    subtle = _fbm(size, 43, ((16, 0.5), (32, 0.5))) * 0.015

    val = np.clip(0.76 * tv + subtle, 0.68, 0.82)
    diff = np.ones((size, size, 4), dtype=np.float32)
    diff[:, :, 0] = val * 1.00
    diff[:, :, 1] = val * 0.996
    diff[:, :, 2] = val * 0.985
    diff[bevel, :3] *= 0.93
    # Thin light-grey mortar joints (never thick black!)
    diff[grout, 0] = 0.58
    diff[grout, 1] = 0.58
    diff[grout, 2] = 0.56

    r_val = np.full((size, size), 0.16, dtype=np.float32)
    r_val[bevel] = 0.22
    r_val[grout] = 0.78
    rough = np.ones((size, size, 4), dtype=np.float32)
    rough[:, :, 0] = rough[:, :, 1] = rough[:, :, 2] = r_val

    h_field = np.full((size, size), 0.94, dtype=np.float32)
    h_field[bevel] = 0.68
    h_field[grout] = 0.34
    return (
        save_image(name + "_D", diff, out_dir, "sRGB"),
        save_image(name + "_R", rough, out_dir, "Non-Color"),
        save_image(name + "_N", height_to_normal(h_field, 1.6), out_dir, "Non-Color"),
    )


def make_wood_plank_maps(out_dir: str, name: str = "WoodEaves", size: int = 512):
    """Painted warm cream timber roof eaves planks with fine light tongue-and-groove joints (no dark brown/clouds)."""
    yy, xx = np.mgrid[0:size, 0:size]
    planks = 16
    pw = size // planks
    pidx = yy // pw
    ly = yy % pw
    seam = ly == 0
    bevel = (ly == 1) | (ly == pw - 1)
    rng = np.random.default_rng(61)
    plank_v = rng.uniform(0.96, 1.02, size=(planks,)).astype(np.float32)[pidx % planks]
    fine = _fbm(size, 67, ((16, 0.45), (48, 0.55))) * 0.02

    val = np.clip(0.88 * plank_v + fine, 0.80, 0.92)
    diff = np.ones((size, size, 4), dtype=np.float32)
    diff[:, :, 0] = val * 1.00
    diff[:, :, 1] = val * 0.985
    diff[:, :, 2] = val * 0.935
    diff[bevel, :3] *= 0.93
    diff[seam, :3] *= 0.76

    rough = np.ones((size, size, 4), dtype=np.float32)
    r_val = np.clip(0.52 + fine * 0.5, 0.42, 0.68)
    r_val[seam] = 0.80
    rough[:, :, 0] = rough[:, :, 1] = rough[:, :, 2] = r_val

    h_field = np.full((size, size), 0.90, dtype=np.float32)
    h_field[bevel] = 0.72
    h_field[seam] = 0.35
    return (
        save_image(name + "_D", diff, out_dir, "sRGB"),
        save_image(name + "_R", rough, out_dir, "Non-Color"),
        save_image(name + "_N", height_to_normal(h_field, 1.5), out_dir, "Non-Color"),
    )


def make_dusty_skylight_maps(out_dir: str, name: str = "DustySkylight", size: int = 512):
    """Milky pale dusty overcast skylight glass with subtle corrugated flutes and soft dust near panel edges."""
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    flutes = np.sin(xx * (2.0 * np.pi * 24.0 / size)) * 0.015
    dust = _fbm(size, 91, ((8, 0.45), (24, 0.35), (64, 0.20))) * 0.035
    edge_dust = np.exp(-((np.minimum(yy, size - yy)) / (size * 0.08)) ** 2) * 0.08
    val = np.clip(0.90 + flutes + dust - edge_dust, 0.74, 0.96)
    diff = np.ones((size, size, 4), dtype=np.float32)
    # Pale milky warm-neutral dusty glass (never clear sky blue)
    diff[:, :, 0] = val * 0.995
    diff[:, :, 1] = val * 1.00
    diff[:, :, 2] = val * 0.99
    return save_image(name + "_D", diff, out_dir, "sRGB")


def make_tactile_stud_maps(out_dir: str, name: str = "TactileStuds", size: int = 256):
    """Warm cream Parisian podotactile dot-stud band with dome studs and tile seams."""
    yy, xx = np.mgrid[0:size, 0:size]
    cell = size // 8
    cx, cy = (xx % cell) - cell * 0.5, (yy % cell) - cell * 0.5
    dist = np.sqrt(cx * cx + cy * cy) / (cell * 0.34)
    stud = np.clip(1.0 - dist * dist, 0.0, 1.0)
    seam = (yy < 2) | (xx < 2)
    wear = _fbm(size, 83, ((16, 0.5), (32, 0.5))) * 0.03

    val = np.clip(0.74 + 0.12 * stud + wear, 0.56, 0.88)
    diff = np.ones((size, size, 4), dtype=np.float32)
    diff[:, :, 0] = val * 1.00
    diff[:, :, 1] = val * 0.97
    diff[:, :, 2] = val * 0.87
    diff[seam, :3] *= 0.62

    h_field = np.clip(0.30 + 0.66 * stud, 0.0, 1.0)
    h_field[seam] = 0.12
    return (
        save_image(name + "_D", diff, out_dir, "sRGB"),
        save_image(name + "_N", height_to_normal(h_field, 3.0), out_dir, "Non-Color"),
    )


def make_limestone_maps(out_dir: str, name: str = "Limestone", size: int = 256, grain: float = 0.04):
    """Pale warm platform edge limestone coping with thin joints and fine mineral grain."""
    yy, xx = np.mgrid[0:size, 0:size]
    noise = _fbm(size, 97, ((16, 0.5), (48, 0.5))) * grain
    joint = (yy % (size // 2)) < 2
    val = np.clip(0.82 + noise, 0.68, 0.90)
    diff = np.ones((size, size, 4), dtype=np.float32)
    diff[:, :, 0] = val * 1.00
    diff[:, :, 1] = val * 0.99
    diff[:, :, 2] = val * 0.95
    diff[joint, :3] *= 0.65

    h_field = np.clip(0.82 + noise * 1.2, 0.2, 1.0)
    h_field[joint] = 0.20
    return (
        save_image(name + "_D", diff, out_dir, "sRGB"),
        save_image(name + "_N", height_to_normal(h_field, 1.8), out_dir, "Non-Color"),
    )


def make_steel_maps(out_dir: str, name: str, base_rgb: tuple[float, float, float], size: int = 256, rough_base: float = 0.45, wear: float = 0.045, seams: bool = True):
    """Clean weathered painted iron/steel, with rivet heads and panel seams unless `seams` is off."""
    yy, xx = np.mgrid[0:size, 0:size]
    tone = _fbm(size, 107, ((16, 0.55), (32, 0.45))) * wear
    seam = (((yy % (size // 2)) < 2) | ((xx % (size // 2)) < 2)) & seams
    diff = np.ones((size, size, 4), dtype=np.float32)
    for c in range(3):
        diff[:, :, c] = np.clip(base_rgb[c] * (1.0 + tone), 0.08, 0.88)
    diff[seam, :3] *= 0.72

    h_field = np.clip(0.72 + tone * 0.7, 0.2, 0.95)
    h_field[seam] = 0.26
    for bx in range(16, size, 32) if seams else ():
        for by in (10, size // 2 + 10):
            m = np.hypot(xx - bx, yy - by) <= 2.6
            diff[m, :3] *= 0.84
            h_field[m] = 0.98

    rough = np.ones((size, size, 4), dtype=np.float32)
    rough[:, :, 0] = rough[:, :, 1] = rough[:, :, 2] = np.clip(rough_base + tone * 0.5, 0.28, 0.78)
    return (
        save_image(name + "_D", diff, out_dir, "sRGB"),
        save_image(name + "_R", rough, out_dir, "Non-Color"),
        save_image(name + "_N", height_to_normal(h_field, 2.0), out_dir, "Non-Color"),
    )


def make_timber_sleeper_maps(out_dir: str, name: str = "TimberSleeper", size: int = 256):
    """Weathered silver-grey bleached wooden railway sleepers with fine fibres and cracks (not dark brown)."""
    yy, xx = np.mgrid[0:size, 0:size]
    grain = _fbm(size, 131, ((8, 0.4), (32, 0.35), (64, 0.25)))
    fibres = np.sin(yy * 0.50 + grain * 3.5) * 0.045
    val = np.clip(0.42 + grain * 0.07 + fibres, 0.22, 0.58)
    diff = np.ones((size, size, 4), dtype=np.float32)
    diff[:, :, 0] = val * 1.01
    diff[:, :, 1] = val * 1.00
    diff[:, :, 2] = val * 0.97
    h_field = np.clip(0.52 + fibres * 2.8 + grain * 0.4, 0.0, 1.0)
    return (
        save_image(name + "_D", diff, out_dir, "sRGB"),
        save_image(name + "_N", height_to_normal(h_field, 2.8), out_dir, "Non-Color"),
    )
