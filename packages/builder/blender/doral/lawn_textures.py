"""Bake seamless 1K PBR Bermuda lawn textures with soft mowing bands, December dry spots and soil variation."""
import glob
import os
import bpy
import numpy as np


def _load_np(path: str, w: int, h: int) -> np.ndarray:
    img = bpy.data.images.load(path, check_existing=False)
    iw, ih = img.size[0], img.size[1]
    arr = np.array(img.pixels[:], dtype=np.float32).reshape((ih, iw, 4))[:, :, :3]
    bpy.data.images.remove(img)
    ys = np.linspace(0, ih - 1, h).astype(int)
    xs = np.linspace(0, iw - 1, w).astype(int)
    return arr[np.ix_(ys, xs)]


def _save_np(arr: np.ndarray, path: str, non_color: bool = False) -> str:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    h, w, _ = arr.shape
    rgba = np.concatenate([np.clip(arr, 0.0, 1.0), np.ones((h, w, 1), dtype=np.float32)], axis=2)
    img = bpy.data.images.new(os.path.basename(path), width=w, height=h, alpha=False)
    if non_color:
        img.colorspace_settings.name = "Non-Color"
    img.pixels.foreach_set(np.ascontiguousarray(rgba, dtype=np.float32).ravel())
    img.filepath_raw = path
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)
    return path


def _fbm(h: int, w: int, seed: int) -> np.ndarray:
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


def _find(assets_dir: str, folder: str, pat: str) -> str:
    hits = sorted(glob.glob(os.path.join(assets_dir, "textures", folder, pat)))
    if not hits:
        raise FileNotFoundError(f"Missing {folder}/{pat}")
    return hits[0]


def build_baked_lawn_maps(assets_dir: str, out_dir: str, force: bool = False) -> dict[str, str]:
    """Bake 1024x1024 seamless Bermuda grass PBR (works identically in Cycles AND WebGL2 glTF!)."""
    w = h = 1024
    diff_p = os.path.join(out_dir, "doral_lawn_baked_diff.png")
    rough_p = os.path.join(out_dir, "doral_lawn_baked_rough.png")
    norm_p = os.path.join(out_dir, "doral_lawn_baked_norm.png")
    if not force and all(os.path.exists(p) for p in (diff_p, rough_p, norm_p)):
        return {"diff": diff_p, "rough": rough_p, "norm": norm_p}

    # Tile photo-scanned ambientCG Grass004 (4x4 fine blades inside 1024px) + Grass001 micro-variation.
    g4 = _load_np(_find(assets_dir, "Grass004", "*Color*"), 256, 256)
    g1 = _load_np(_find(assets_dir, "Grass001", "*Color*"), 256, 256)
    n4 = _load_np(_find(assets_dir, "Grass004", "*NormalGL*"), 256, 256)
    r4 = _load_np(_find(assets_dir, "Grass004", "*Roughness*"), 256, 256)
    base_col = np.tile(0.68 * g4 + 0.32 * g1, (4, 4, 1))
    norm = np.tile(n4, (4, 4, 1))
    rough = np.tile(r4[:, :, 0], (4, 4))

    # Calibrate to realistic South Florida December Bermuda emerald-olive (matches Doral bridge & aerial photos!).
    col = base_col * np.array([0.62, 0.88, 0.34], dtype=np.float32)

    u = np.linspace(0.0, 1.0, w, dtype=np.float32)[None, :]
    v = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]
    n_macro = _fbm(h, w, seed=14)
    n_dry = _fbm(h, w, seed=29)
    n_soil = _fbm(h, w, seed=53)

    # 1. Soft directional mowing marks (6 full bands per 24m tile -> 4m mower width, blurred organically by noise!).
    mow_wave = np.sin((u * 6.0 + 0.12 * n_macro) * 2.0 * np.pi)
    mow_albedo = 1.0 + 0.065 * mow_wave
    col = col * mow_albedo[:, :, None]

    # 2. Natural macro moisture & sunlight mottling (prevents flat green paint look!).
    col = col * (0.82 + 0.34 * n_macro[:, :, None])

    # 3. Realistic December Florida sun-baked dry golden-tan Bermuda patches (subtle 12-18% dry thatch spots!).
    dry_mask = np.clip((n_dry - 0.62) / 0.24, 0.0, 1.0) ** 1.4
    dry_col = np.array([0.46, 0.42, 0.19], dtype=np.float32)
    col = col * (1.0 - 0.58 * dry_mask[:, :, None]) + dry_col * (0.58 * dry_mask[:, :, None])

    # 4. Tiny exposed sandy soil speckles & scattered dry brown leaf flecks.
    soil_mask = np.clip((n_soil - 0.78) / 0.14, 0.0, 1.0) * 0.42
    soil_col = np.array([0.26, 0.20, 0.12], dtype=np.float32)
    col = col * (1.0 - soil_mask[:, :, None]) + soil_col * soil_mask[:, :, None]

    # Directional mowing sheen in roughness (light mowing lane slightly smoother, dark lane rougher!).
    rough_out = np.clip(rough * 0.85 + 0.16 - 0.07 * mow_wave + 0.08 * dry_mask, 0.68, 0.97)
    return {
        "diff": _save_np(col, diff_p),
        "rough": _save_np(np.repeat(rough_out[:, :, None], 3, axis=2), rough_p, non_color=True),
        "norm": _save_np(norm, norm_p, non_color=True),
    }
