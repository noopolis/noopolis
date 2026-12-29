"""Invented posters and the old street picture that hang in the hall of Bir-Hakeim: flat colour, figures and set type."""
import os
import bpy
import blf
import imbuf
import numpy as np
from station_pbr_maps import save_image

W, H = 768, 491
CLAY, NIGHT, CREAM, GOLD = (0.80, 0.33, 0.17), (0.055, 0.06, 0.065), (0.95, 0.93, 0.89), (0.83, 0.66, 0.36)


def _type(img: np.ndarray, out_dir: str, lines: list[tuple[str, float, float, float, tuple[float, float, float]]]) -> None:
    """Sets lines of (text, left, baseline, size, colour), with left and baseline as shares of the picture and size in pixels."""
    path = os.path.join(out_dir, "poster_type.png")
    page = imbuf.new((W, H))
    blf.color(0, 1.0, 1.0, 1.0, 1.0)
    masks = []
    for text, left, base, size, colour in lines:
        page = imbuf.new((W, H))
        blf.size(0, size)
        blf.position(0, left * W, base * H, 0)
        with blf.bind_imbuf(0, page):
            blf.draw_buffer(0, text)
        imbuf.write(page, filepath=path)
        loaded = bpy.data.images.load(path, check_existing=False)
        loaded.colorspace_settings.name = "Non-Color"
        masks.append((np.array(loaded.pixels[:], dtype=np.float32).reshape(H, W, 4)[:, :, 3], colour))
        bpy.data.images.remove(loaded)
    for mask, colour in masks:
        for c in range(3):
            img[:, :, c] = img[:, :, c] * (1.0 - mask) + colour[c] * mask


def _paint(img: np.ndarray, mask: np.ndarray, colour: tuple[float, float, float], shade: np.ndarray | float = 1.0) -> None:
    for c in range(3):
        img[:, :, c] = np.where(mask, np.clip(colour[c] * shade, 0.0, 1.0), img[:, :, c])


def _figure(img: np.ndarray, x: np.ndarray, y: np.ndarray, cx: float, size: float, skin: tuple[float, float, float], shirt: tuple[float, float, float], hair: tuple[float, float, float]) -> None:
    """Someone from the waist up, in flat shapes with a soft light from the left. `x`, `y` in picture heights."""
    u, v = (x - cx) / size, y / size
    light = 0.92 - 0.22 * np.clip(u * 1.6, -1.0, 1.0)
    _paint(img, (np.abs(u) < 0.36 - 0.05 * v) & (v < 0.42), shirt, light)
    _paint(img, ((u / 0.40) ** 2 + ((v - 0.40) / 0.13) ** 2 < 1.0), shirt, light)
    _paint(img, (np.abs(u) < 0.070) & (v > 0.44) & (v < 0.62), skin, light * 0.86)
    _paint(img, ((u + 0.01) / 0.165) ** 2 + ((v - 0.80) / 0.205) ** 2 < 1.0, hair, light)
    _paint(img, (u / 0.128) ** 2 + ((v - 0.745) / 0.165) ** 2 < 1.0, skin, light)
    _paint(img, ((u / 0.150) ** 2 + ((v - 0.86) / 0.105) ** 2 < 1.0) & (v > 0.835 + 0.10 * np.abs(u)), hair, light)
    for eye in (-0.050, 0.050):
        _paint(img, ((u - eye) / 0.016) ** 2 + ((v - 0.755) / 0.010) ** 2 < 1.0, (0.08, 0.06, 0.05))
    _paint(img, (np.abs(v - 0.655 - 0.9 * u * u) < 0.007) & (np.abs(u) < 0.05), (0.45, 0.18, 0.15))


def _court(img: np.ndarray, x: np.ndarray, y: np.ndarray, split: float) -> None:
    grain = np.random.default_rng(7).normal(1.0, 0.03, size=x.shape)
    _paint(img, x < split, CLAY, (0.86 + 0.22 * y) * grain)
    _paint(img, (x < split) & (np.abs(y - 0.30 + 0.32 * x) < 0.010), CREAM, 0.95)
    _paint(img, x >= split, NIGHT)


def make_posters(out_dir: str) -> list[bpy.types.Image]:
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    x, y = xx / H, yy / H
    wide = W / H
    sheets = []

    img = np.ones((H, W, 4), dtype=np.float32)
    _court(img, x, y, 0.58 * wide)
    _figure(img, x, y, 0.46, 0.98, (0.44, 0.28, 0.20), (0.93, 0.93, 0.92), (0.09, 0.07, 0.06))
    _type(img, out_dir, [("LE JEU", 0.62, 0.74, 62, CREAM), ("EN PLEIN AIR", 0.62, 0.62, 41, CREAM), ("Tous les jours", 0.62, 0.46, 30, GOLD), ("au jardin", 0.62, 0.38, 30, GOLD), ("JUIN", 0.62, 0.10, 54, CREAM)])
    sheets.append(img)

    img = np.ones((H, W, 4), dtype=np.float32)
    _court(img, x, y, 0.54 * wide)
    _figure(img, x, y, 0.40, 1.02, (0.76, 0.53, 0.40), (0.96, 0.95, 0.93), (0.16, 0.09, 0.06))
    _type(img, out_dir, [("LE GRAND", 0.585, 0.76, 56, CREAM), ("MATCH", 0.585, 0.62, 76, CREAM), ("Un soir d'été", 0.585, 0.48, 32, GOLD), ("20 h 30", 0.585, 0.12, 52, CREAM)])
    sheets.append(img)

    img = np.ones((H, W, 4), dtype=np.float32)
    _paint(img, x > -1, (0.13, 0.26, 0.42), 0.75 + 0.5 * y)
    _paint(img, np.hypot(x - 1.12, y - 0.62) < 0.25, (0.95, 0.78, 0.42), 0.9 + 0.15 * y)
    for k, (h, tone) in enumerate(((0.34, 0.20), (0.25, 0.13), (0.15, 0.07))):
        ridge = h + 0.045 * np.sin(x * (7.0 + 3 * k) + k) + 0.02 * np.sin(x * 23.0 + k * 2)
        _paint(img, y < ridge, (tone, tone * 1.15, tone * 1.5))
    _type(img, out_dir, [("SOUS LE CIEL", 0.05, 0.78, 58, CREAM), ("GRANDE EXPOSITION", 0.05, 0.68, 34, CREAM), ("jusqu'au 28 septembre", 0.05, 0.07, 28, CREAM)])
    sheets.append(img)

    img = np.ones((H, W, 4), dtype=np.float32)
    _paint(img, x > -1, (0.90, 0.86, 0.78))
    for k, colour in enumerate(((0.75, 0.24, 0.17), (0.16, 0.36, 0.38), (0.90, 0.62, 0.22), (0.14, 0.15, 0.20))):
        _paint(img, np.hypot(x - 0.36 - 0.13 * k, y - 0.46 + 0.05 * (k % 2)) < 0.30 - 0.055 * k, colour, 0.92 + 0.12 * y)
    _type(img, out_dir, [("MUSIQUE", 0.60, 0.72, 62, NIGHT), ("SUR LES QUAIS", 0.60, 0.61, 39, NIGHT), ("Entrée libre", 0.60, 0.46, 32, (0.70, 0.22, 0.16)), ("21 JUIN", 0.60, 0.10, 56, NIGHT)])
    sheets.append(img)

    # The old picture under each name sign: a street of houses in brown tones beside a plan of the quarter.
    img = np.ones((H, W, 4), dtype=np.float32)
    rng = np.random.default_rng(31)
    _paint(img, x > -1, (0.72, 0.64, 0.52), 0.9 + 0.2 * y)
    left = 0.0
    while left < 0.55 * wide:
        wide_house, tall = rng.uniform(0.09, 0.15), rng.uniform(0.52, 0.78)
        tone = rng.uniform(0.34, 0.56)
        body = (x > left) & (x < left + wide_house) & (y < tall) & (y > 0.14)
        _paint(img, body, (tone, tone * 0.88, tone * 0.70))
        _paint(img, body & (((x - left) * 36.0) % 1.0 < 0.42) & ((y * 15.0) % 1.0 < 0.55), (tone * 0.55, tone * 0.47, tone * 0.36))
        left += wide_house
    plan = x > 0.57 * wide
    _paint(img, plan, (0.88, 0.89, 0.84))
    for a, b, c, thick in ((0.8, 1.0, -1.32, 0.030), (1.0, -0.35, -0.95, 0.016), (0.1, 1.0, -0.52, 0.012), (1.0, 0.8, -1.72, 0.012), (0.9, -1.0, -0.62, 0.012), (0.2, 1.0, -0.86, 0.012)):
        _paint(img, plan & (np.abs(a * x + b * y + c) < thick), (0.62, 0.76, 0.86) if thick > 0.02 else (0.97, 0.97, 0.95))
    _paint(img, (np.abs(x - 0.57 * wide) < 0.012), (0.10, 0.12, 0.18))
    sheets.append(img)
    return [save_image(f"ParisPoster_{k}", np.clip(sheet, 0.02, 0.97), out_dir, "sRGB") for k, sheet in enumerate(sheets)]
