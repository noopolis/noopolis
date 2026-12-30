"""Generate photo-blended high-res PBR texture maps for Miami Royal, Date and Coconut palms."""
import glob
import os
import bpy
import numpy as np


def _load_image_np(path: str, target_w: int, target_h: int) -> np.ndarray:
    img = bpy.data.images.load(path, check_existing=False)
    w, h = img.size[0], img.size[1]
    arr = np.array(img.pixels[:], dtype=np.float32).reshape((h, w, 4))[:, :, :3]
    bpy.data.images.remove(img)
    ys = np.linspace(0, h - 1, target_h).astype(int)
    xs = np.linspace(0, w - 1, target_w).astype(int)
    return arr[np.ix_(ys, xs)]


def _save_np_image(arr: np.ndarray, path: str, is_non_color: bool = False) -> str:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    h, w, c = arr.shape
    if c == 3:
        rgba = np.concatenate([np.clip(arr, 0.0, 1.0), np.ones((h, w, 1), dtype=np.float32)], axis=2)
    else:
        rgba = np.clip(arr, 0.0, 1.0)
    img = bpy.data.images.new(os.path.basename(path), width=w, height=h, alpha=(c == 4))
    if is_non_color:
        img.colorspace_settings.name = "Non-Color"
    img.pixels.foreach_set(np.ascontiguousarray(rgba, dtype=np.float32).ravel())
    img.filepath_raw = path
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)
    return path


def _height_to_normal(height: np.ndarray, strength: float = 2.0) -> np.ndarray:
    gx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * strength
    gy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * strength
    nx, ny, nz = -gx, -gy, np.ones_like(height)
    inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    return np.stack([nx * inv_len * 0.5 + 0.5, ny * inv_len * 0.5 + 0.5, nz * inv_len * 0.5 + 0.5], axis=2).astype(np.float32)


def _find_tex(assets_dir: str, folder: str, pat: str) -> str | None:
    hits = sorted(glob.glob(os.path.join(assets_dir, "textures", folder, pat)))
    return hits[0] if hits else None


def _fbm_2d(h: int, w: int, seed: int = 0) -> np.ndarray:
    rng = np.random.default_rng(seed)
    acc = np.zeros((h, w), dtype=np.float32)
    amp = 0.5
    for freq in (4, 8, 16, 32):
        grid = rng.random((freq, freq), dtype=np.float32)
        ys = np.linspace(0, freq, h, endpoint=False)
        xs = np.linspace(0, freq, w, endpoint=False)
        y0 = np.floor(ys).astype(int) % freq
        x0 = np.floor(xs).astype(int) % freq
        y1 = (y0 + 1) % freq
        x1 = (x0 + 1) % freq
        wy = (ys - np.floor(ys))[:, None]
        wx = (xs - np.floor(xs))[None, :]
        wy = wy * wy * (3.0 - 2.0 * wy)
        wx = wx * wx * (3.0 - 2.0 * wx)
        top = grid[np.ix_(y0, x0)] * (1 - wx) + grid[np.ix_(y0, x1)] * wx
        bot = grid[np.ix_(y1, x0)] * (1 - wx) + grid[np.ix_(y1, x1)] * wx
        acc += amp * (top * (1 - wy) + bot * wy)
        amp *= 0.5
    return acc


def build_royal_trunk_maps(assets_dir: str, out_dir: str, force: bool = False) -> dict[str, str]:
    """Weathered warm taupe-grey Roystonea regia trunk matching real Doral photos (subtle irregular rings)."""
    w, h = 512, 1024
    diff_path = os.path.join(out_dir, "royal_trunk_v2_diff.png")
    rough_path = os.path.join(out_dir, "royal_trunk_v2_rough.png")
    norm_path = os.path.join(out_dir, "royal_trunk_v2_norm.png")
    if not force and all(os.path.exists(p) for p in (diff_path, rough_path, norm_path)):
        return {"diff": diff_path, "rough": rough_path, "norm": norm_path}

    p_blue = _find_tex(assets_dir, "bark_bluegum", "*Diffuse*")
    p_plat = _find_tex(assets_dir, "bark_platanus", "*Diffuse*")
    if p_blue and p_plat:
        b1 = _load_image_np(p_blue, w, h)
        b2 = _load_image_np(p_plat, w, h)
        # Blend photo-scanned smooth barks into warm weathered Florida concrete-taupe grey.
        bark = 0.55 * b1 + 0.45 * b2
        lum = bark[:, :, 0] * 0.299 + bark[:, :, 1] * 0.587 + bark[:, :, 2] * 0.114
        lum = np.clip((lum - lum.mean()) * 0.80 + 0.36, 0.14, 0.58)
        col = np.stack([lum * 1.06, lum * 0.99, lum * 0.89], axis=2)
    else:
        n0 = _fbm_2d(h, w, seed=11)
        col = np.stack([0.36 + 0.10 * n0, 0.34 + 0.09 * n0, 0.30 + 0.08 * n0], axis=2)

    v = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]
    u = np.linspace(0.0, 1.0, w, dtype=np.float32)[None, :]
    n_macro = _fbm_2d(h, w, seed=7)
    n_fine = _fbm_2d(h, w, seed=23)
    n_streak = np.repeat(_fbm_2d(h // 8, w, seed=37), 8, axis=0)

    # Very subtle, organically spaced & wavy leaf-scar rings (real royal palms have faint weathered rings, not stripes!).
    phase = v * 58.0 + 1.6 * n_macro + 0.28 * np.sin(u * 2.0 * np.pi + n_macro * 3.0)
    ring_f = np.mod(phase, 1.0)
    ring_vis = np.clip(0.35 + 0.65 * n_macro, 0.0, 1.0)
    ring_groove = np.exp(-((ring_f - 0.15) / 0.07) ** 2) * ring_vis
    ring_ridge = np.exp(-((ring_f - 0.30) / 0.12) ** 2) * ring_vis

    # Mottled warm brown rainwater streaks, pale coastal lichen, dark damp base and top collar stain.
    mottle = 0.82 + 0.34 * n_macro
    vert_stain = 0.86 + 0.26 * n_streak
    lichen = np.clip((n_macro - 0.60) * 2.2, 0.0, 1.0) * 0.25
    base_stain = np.clip((0.20 - v) / 0.20, 0.0, 1.0) ** 1.35
    top_stain = np.clip((v - 0.84) / 0.16, 0.0, 1.0) ** 1.25

    col = col * mottle[:, :, None] * vert_stain[:, :, None]
    col = col * (1.0 - 0.085 * ring_groove[:, :, None] + 0.03 * ring_ridge[:, :, None])
    col = col * (1.0 - lichen[:, :, None]) + np.array([0.48, 0.49, 0.43], dtype=np.float32) * lichen[:, :, None]
    col = col * (1.0 - 0.45 * base_stain[:, :, None]) + np.array([0.15, 0.13, 0.10], dtype=np.float32) * (0.45 * base_stain[:, :, None])
    col = col * (1.0 - 0.36 * top_stain[:, :, None]) + np.array([0.22, 0.18, 0.13], dtype=np.float32) * (0.36 * top_stain[:, :, None])

    height_map = 0.5 + 0.09 * ring_ridge - 0.12 * ring_groove + 0.28 * (n_fine - 0.5) + 0.18 * (n_streak - 0.5)
    norm = _height_to_normal(height_map, strength=1.8)
    rough = np.clip(0.84 + 0.10 * ring_groove - 0.08 * n_fine, 0.68, 0.97)
    return {
        "diff": _save_np_image(col, diff_path),
        "rough": _save_np_image(np.repeat(rough[:, :, None], 3, axis=2), rough_path, is_non_color=True),
        "norm": _save_np_image(norm, norm_path, is_non_color=True),
    }


def build_crownshaft_maps(out_dir: str, force: bool = False) -> dict[str, str]:
    """Natural matte-waxy olive-emerald Roystonea regia crownshaft with sheath overlap & dry lower rim."""
    w, h = 256, 512
    diff_path = os.path.join(out_dir, "royal_crownshaft_v2_diff.png")
    rough_path = os.path.join(out_dir, "royal_crownshaft_v2_rough.png")
    norm_path = os.path.join(out_dir, "royal_crownshaft_v2_norm.png")
    if not force and all(os.path.exists(p) for p in (diff_path, rough_path, norm_path)):
        return {"diff": diff_path, "rough": rough_path, "norm": norm_path}

    v = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]
    u = np.linspace(0.0, 1.0, w, dtype=np.float32)[None, :]
    n = _fbm_2d(h, w, seed=41)
    striations = 0.5 + 0.5 * np.sin(u * 2.0 * np.pi * 56.0 + n * 5.0)
    # Realistic muted tropical olive-emerald (NOT neon/plastic).
    r = 0.11 + 0.06 * (1.0 - v) + 0.02 * striations + 0.03 * (n - 0.5)
    g = 0.22 + 0.07 * (1.0 - v * 0.5) + 0.03 * striations + 0.04 * (n - 0.5)
    b = 0.065 + 0.02 * (1.0 - v) + 0.01 * striations
    col = np.stack([r, g, b], axis=2)

    scar = np.clip((0.08 - v) / 0.08, 0.0, 1.0)
    col = col * (1.0 - 0.72 * scar[:, :, None]) + np.array([0.28, 0.22, 0.13], dtype=np.float32) * (0.72 * scar[:, :, None])
    rough = np.clip(0.54 + 0.10 * (1.0 - striations) + 0.26 * scar, 0.42, 0.90)
    height_map = 0.5 + 0.07 * striations - 0.22 * scar + 0.08 * n
    return {
        "diff": _save_np_image(col, diff_path),
        "rough": _save_np_image(np.repeat(rough[:, :, None], 3, axis=2), rough_path, is_non_color=True),
        "norm": _save_np_image(_height_to_normal(height_map, strength=1.5), norm_path, is_non_color=True),
    }


def build_leaflet_maps(out_dir: str, force: bool = False) -> dict[str, str]:
    """Deep natural Florida palm leaflet surface: central midrib, fine venation, waxy finish."""
    w, h = 256, 512
    diff_path = os.path.join(out_dir, "palm_leaflet_v2_diff.png")
    rough_path = os.path.join(out_dir, "palm_leaflet_v2_rough.png")
    norm_path = os.path.join(out_dir, "palm_leaflet_v2_norm.png")
    if not force and all(os.path.exists(p) for p in (diff_path, rough_path, norm_path)):
        return {"diff": diff_path, "rough": rough_path, "norm": norm_path}

    v = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]
    u = np.linspace(0.0, 1.0, w, dtype=np.float32)[None, :]
    n = _fbm_2d(h, w, seed=77)
    dist_mid = np.abs(u - 0.5) * 2.0
    midrib = np.exp(-(dist_mid / 0.09) ** 2)
    veins = 0.5 + 0.5 * np.sin(dist_mid * np.pi * 22.0)

    # Calibrated deep sunlit South Florida palm green (matches the photos!).
    r = 0.065 + 0.040 * v + 0.075 * midrib + 0.025 * (n - 0.5)
    g = 0.165 + 0.055 * v + 0.080 * midrib + 0.018 * veins + 0.032 * (n - 0.5)
    b = 0.032 + 0.014 * v + 0.018 * midrib + 0.010 * (n - 0.5)
    tip_dry = np.clip((v - 0.87) / 0.13, 0.0, 1.0) ** 1.5
    r = r * (1.0 - 0.40 * tip_dry) + 0.30 * (0.40 * tip_dry)
    g = g * (1.0 - 0.40 * tip_dry) + 0.27 * (0.40 * tip_dry)
    b = b * (1.0 - 0.40 * tip_dry) + 0.10 * (0.40 * tip_dry)
    col = np.stack([r, g, b], axis=2)

    rough = np.clip(0.36 + 0.12 * (1.0 - veins) + 0.24 * tip_dry + 0.08 * (n - 0.5), 0.24, 0.82)
    height_map = 0.5 + 0.30 * midrib + 0.08 * veins - 0.12 * dist_mid
    return {
        "diff": _save_np_image(col, diff_path),
        "rough": _save_np_image(np.repeat(rough[:, :, None], 3, axis=2), rough_path, is_non_color=True),
        "norm": _save_np_image(_height_to_normal(height_map, strength=2.0), norm_path, is_non_color=True),
    }


def build_date_trunk_maps(assets_dir: str, out_dir: str, force: bool = False) -> dict[str, str]:
    """Photo-scanned shaggy Phoenix canariensis / coconut trunk with organic diamond leaf boots."""
    w, h = 512, 1024
    diff_path = os.path.join(out_dir, "date_trunk_v2_diff.png")
    rough_path = os.path.join(out_dir, "date_trunk_v2_rough.png")
    norm_path = os.path.join(out_dir, "date_trunk_v2_norm.png")
    if not force and all(os.path.exists(p) for p in (diff_path, rough_path, norm_path)):
        return {"diff": diff_path, "rough": rough_path, "norm": norm_path}

    p1 = _find_tex(assets_dir, "palm_bark", "*Diffuse*")
    p2 = _find_tex(assets_dir, "palm_tree_bark", "*Diffuse*")
    n_warp = _fbm_2d(h, w, seed=91)
    if p1 and p2:
        col = 0.65 * _load_image_np(p1, w, h) + 0.35 * _load_image_np(p2, w, h)
        col = np.clip(col * np.array([0.88, 0.82, 0.74], dtype=np.float32), 0.0, 1.0)
    elif p1:
        col = _load_image_np(p1, w, h) * 0.85
    else:
        col = np.stack([0.30 + 0.10 * n_warp, 0.25 + 0.08 * n_warp, 0.19 + 0.06 * n_warp], axis=2)

    # Subtle weathered fibrous diamond leaf-boot texture (natural brown-grey, never checkerboard).
    v = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]
    u = np.linspace(0.0, 1.0, w, dtype=np.float32)[None, :]
    uw = u * 10.0 + 0.65 * (n_warp - 0.5)
    vw = v * 28.0 + 1.15 * (n_warp - 0.5)
    d1 = np.abs(np.mod(uw + vw, 1.0) - 0.5) * 2.0
    d2 = np.abs(np.mod(uw - vw, 1.0) - 0.5) * 2.0
    boot = np.clip((np.minimum(d1, d2) - 0.14) / 0.42, 0.0, 1.0)
    col = col * (0.80 + 0.24 * boot[:, :, None]) * np.array([0.82, 0.80, 0.78], dtype=np.float32)
    rough = np.clip(0.92 - 0.08 * boot, 0.78, 0.98)
    norm = _height_to_normal(boot * 0.40 + n_warp * 0.60, strength=2.6)
    return {
        "diff": _save_np_image(col, diff_path),
        "rough": _save_np_image(np.repeat(rough[:, :, None], 3, axis=2), rough_path, is_non_color=True),
        "norm": _save_np_image(norm, norm_path, is_non_color=True),
    }
