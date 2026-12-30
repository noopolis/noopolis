"""Compose the garden plant atlas and ground tiles for the oval house from scanned leaf and flower textures.

Run with any Python that has numpy and OpenCV:
  python packages/builder/blender/doral/gen_garden_textures.py <plant scan folder> <output folder>

garden-plants.png (4 x 4 cells of 256 px, alpha):
  row 0: blossom pink, blossom rose, blossom red, blossom white
  row 1: four green bedding leaves
  row 2 and 3: eight clipped hedge sprays
hedge-tile.png and flower-tile.png repeat without a seam and close the gaps behind the cards. mulch-tile.png is
red bark chips, pool-water.png the net of sunlight on the pool floor. carpet-pile.png is the short pile of the event
carpet, glass-view.png the garden and sky that the front glass mirrors (lower half ground floor, upper half gallery).
"""
from __future__ import annotations

import math
import os
import sys

import cv2
import numpy as np

CELL = 256
# Crop boxes on the 2048 px scans (x0, y0, x1, y1)
BLOSSOM_BOX = (584, 498, 1080, 1000)
LEAF_BOXES = ((640, 1625, 1255, 1990), (1235, 1625, 1800, 1990), (415, 235, 760, 415), (1120, 1345, 1530, 1560))
SPRAY_BOXES = ((40, 415, 360, 800), (365, 465, 665, 815), (740, 460, 1025, 780), (560, 275, 915, 495), (105, 150, 390, 435))
BLOSSOM_TINTS = {"pink": (0.80, 0.030, 0.33), "rose": (0.90, 0.085, 0.43), "red": (0.84, 0.045, 0.055), "white": (0.95, 0.95, 0.94)}


def cut(img: np.ndarray, box: tuple[int, int, int, int]) -> np.ndarray:
    """Cut one scanned part from its black ground as RGBA in 0..1; only the largest body stays."""
    x0, y0, x1, y1 = box
    rgb = img[y0:y1, x0:x1].astype(np.float32) / 255.0
    mask = (rgb.max(axis=2) > 0.12).astype(np.uint8)
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
    _, labels, stats, _ = cv2.connectedComponentsWithStats(mask)
    body = (labels == 1 + int(np.argmax(stats[1:, 4]))).astype(np.uint8)
    body = cv2.erode(body, np.ones((3, 3), np.uint8))
    return np.dstack([rgb, cv2.GaussianBlur(body.astype(np.float32), (3, 3), 0)])


def upright(part: np.ndarray) -> np.ndarray:
    """Turn a leaf so its long axis stands up with the tip at the top."""
    ys, xs = np.nonzero(part[:, :, 3] > 0.5)
    pts = np.stack([xs, ys], axis=1).astype(np.float32)
    mean = pts.mean(axis=0)
    _, vec = np.linalg.eigh(np.cov((pts - mean).T))
    ax = vec[:, 1]
    along = (pts - mean) @ ax
    turn = math.degrees(math.atan2(ax[1], ax[0])) + 90.0
    size = int(np.ptp(along)) + 24
    m = cv2.getRotationMatrix2D((float(mean[0]), float(mean[1])), turn, 1.0)
    m[:, 2] += size * 0.5 - mean
    out = cv2.warpAffine(part, m, (size, size), flags=cv2.INTER_AREA)
    rows = np.nonzero(out[:, :, 3] > 0.5)[0]
    head = (out[: size // 4, :, 3] > 0.5).sum()
    foot = (out[-size // 4:, :, 3] > 0.5).sum()
    out = out[max(0, rows.min() - 4): rows.max() + 4]
    return out if head >= foot else out[::-1]


def tint(part: np.ndarray, rgb: tuple[float, float, float], keep: float = 0.0) -> np.ndarray:
    """Recolour by luminance so the scanned veins and folds stay."""
    lum = part[:, :, :3] @ np.array([0.114, 0.587, 0.299], np.float32)
    inside = part[:, :, 3] > 0.5
    lum = lum / max(1e-3, float(np.median(lum[inside])))
    bgr = np.array(rgb[::-1], np.float32)
    out = part.copy()
    out[:, :, :3] = np.clip(lum[:, :, None] ** 1.25 * bgr * (1.0 - keep) + part[:, :, :3] * keep, 0.0, 1.0)
    return out


def paste(dst: np.ndarray, part: np.ndarray, cx: float, cy: float, size: float, turn: float, gain: float,
          squash: float = 1.0, wrap: bool = False, foot: bool = False) -> None:
    """Lay one part over the target; `foot` pivots at the bottom of the part."""
    h, w = part.shape[:2]
    s = size / max(h, w)
    m = cv2.getRotationMatrix2D((w * 0.5, h if foot else h * 0.5), turn, s)
    m[:, :2] = m[:, :2] @ np.diag([squash, 1.0]).astype(np.float64)
    m[:, 2] = np.array([cx, cy]) - m[:, :2] @ np.array([w * 0.5, h if foot else h * 0.5])
    H, W = dst.shape[:2]
    r = int(size * 1.5) + 2
    x0, y0 = int(cx) - r, int(cy) - r
    m[:, 2] -= (x0, y0)
    lay = cv2.warpAffine(part, m, (2 * r, 2 * r), flags=cv2.INTER_AREA)
    a = np.clip(lay[:, :, 3:4], 0.0, 1.0)
    col = np.clip(lay[:, :, :3] * gain, 0.0, 1.0)
    ys, xs = np.arange(y0, y0 + 2 * r), np.arange(x0, x0 + 2 * r)
    if wrap:
        ys, xs = ys % H, xs % W
    iy, ix = (ys >= 0) & (ys < H), (xs >= 0) & (xs < W)
    a, col, at = a[iy][:, ix], col[iy][:, ix], np.ix_(ys[iy], xs[ix])
    under = dst[at]
    under[:, :, :3] = under[:, :, :3] * (1.0 - a) + col * a
    under[:, :, 3:4] = np.maximum(under[:, :, 3:4], a)
    dst[at] = under


def bleed(cell: np.ndarray) -> np.ndarray:
    """Fill clear pixels with the nearest leaf colour so small mip levels show no dark rim."""
    solid = (cell[:, :, 3] > 0.4).astype(np.uint8)
    _, lab = cv2.distanceTransformWithLabels(1 - solid, cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    ys, xs = np.nonzero(solid)
    order = np.zeros(int(lab.max()) + 1, np.int64)
    order[lab[ys, xs]] = np.arange(len(ys))
    near = order[lab]
    out = cell.copy()
    out[:, :, :3] = cell[ys[near], xs[near], :3]
    return out


def main() -> None:
    scans, out_dir = sys.argv[1], sys.argv[2]
    os.makedirs(out_dir, exist_ok=True)
    rng = np.random.default_rng(42)
    peri = cv2.imread(os.path.join(scans, "periwinkle_plant/textures/periwinkle_plant_diff_2k.jpg"))
    sear = cv2.imread(os.path.join(scans, "searsia_lucida/textures/searsia_lucida_diff_2k.jpg"))

    raw = cut(peri, BLOSSOM_BOX)
    blossoms = [tint(raw, BLOSSOM_TINTS[k]) for k in ("pink", "rose", "red", "white")]
    yy, xx = np.mgrid[0:raw.shape[0], 0:raw.shape[1]]
    eye = np.exp(-(((xx - 228) ** 2 + (yy - 228) ** 2) / (2 * 26.0 ** 2)))[:, :, None].astype(np.float32)
    for b in blossoms:
        b[:, :, :3] = b[:, :, :3] * (1.0 - 0.45 * eye)
    leaves = [tint(upright(cut(peri, b)), (0.150, 0.270, 0.075), 0.35) for b in LEAF_BOXES]
    sprigs = [tint(upright(cut(sear, b)), (0.385, 0.475, 0.250), 0.25) for b in SPRAY_BOXES]

    atlas = np.zeros((CELL * 4, CELL * 4, 4), np.float32)
    for i, b in enumerate(blossoms):
        c = np.zeros((CELL, CELL, 4), np.float32)
        paste(c, b, 128, 128, 244, 0, 1.0)
        atlas[0:CELL, i * CELL:(i + 1) * CELL] = bleed(c)
    for i, lf in enumerate(leaves):
        c = np.zeros((CELL, CELL, 4), np.float32)
        paste(c, lf, 128, 128, 246, 0, 1.0)
        atlas[CELL:2 * CELL, i * CELL:(i + 1) * CELL] = bleed(c)
    for i in range(8):
        c = np.zeros((CELL, CELL, 4), np.float32)
        for k in range(30):
            d = k / 29.0
            ang = (rng.random() - 0.5) * (150.0 - 70.0 * d)
            paste(c, sprigs[int(rng.integers(len(sprigs)))], 128 + (rng.random() - 0.5) * 110, 246 - 128 * d + rng.random() * 10,
                  92 + rng.random() * 26, ang, 0.34 + 0.72 * d + rng.random() * 0.16, squash=0.62, foot=True)
        r, col = 2 + i // 4, i % 4
        atlas[r * CELL:(r + 1) * CELL, col * CELL:(col + 1) * CELL] = bleed(c)
    cv2.imwrite(os.path.join(out_dir, "garden-plants.png"), (atlas * 255).astype(np.uint8))

    S = 1024
    hedge = np.zeros((S, S, 4), np.float32)
    hedge[:] = (0.020, 0.045, 0.026, 1.0)
    for k in range(3000):
        d = k / 2999.0
        paste(hedge, sprigs[int(rng.integers(len(sprigs)))], rng.random() * S, rng.random() * S, 58 + rng.random() * 22,
              rng.random() * 360, 0.16 + 0.62 * d * rng.random() ** 0.6, squash=0.62, wrap=True)
    cv2.imwrite(os.path.join(out_dir, "hedge-tile.png"), (hedge[:, :, :3] * 255).astype(np.uint8))

    bed = np.zeros((S, S, 4), np.float32)
    bed[:] = (0.014, 0.022, 0.020, 1.0)
    for k in range(1500):
        d = k / 1499.0
        paste(bed, leaves[int(rng.integers(len(leaves)))], rng.random() * S, rng.random() * S, 74 + rng.random() * 34,
              rng.random() * 360, 0.12 + 0.68 * d * rng.random() ** 0.7, squash=0.66, wrap=True)
    cv2.imwrite(os.path.join(out_dir, "flower-tile.png"), (bed[:, :, :3] * 255).astype(np.uint8))

    M = 512
    mulch = np.zeros((M, M, 4), np.float32)
    mulch[:] = (0.040, 0.048, 0.080, 1.0)
    chip = np.ones((60, 13, 4), np.float32)
    chip[:, :, :3] = np.array([0.120, 0.150, 0.300], np.float32) * (0.82 + 0.36 * rng.random((60, 13, 1), np.float32))
    for _ in range(2600):
        paste(mulch, chip, rng.random() * M, rng.random() * M, 14 + rng.random() * 30, rng.random() * 360, 0.35 + rng.random() * 0.95, wrap=True)
    cv2.imwrite(os.path.join(out_dir, "mulch-tile.png"), (mulch[:, :, :3] * 255).astype(np.uint8))

    # Pool water: light net of refracted sun over a pale blue floor, from warped cell edges that repeat
    W = 512
    gy, gx = np.mgrid[0:W, 0:W].astype(np.float32) / W
    net = np.zeros((W, W), np.float32)
    for cells, amp in ((9, 0.62), (19, 0.62)):
        pts = rng.random((cells * cells, 2))
        wx = gx + 0.018 * np.sin(math.tau * (2 * gy + gx)) + 0.010 * np.sin(math.tau * 5 * gy)
        wy = gy + 0.018 * np.cos(math.tau * (2 * gx - gy)) + 0.010 * np.cos(math.tau * 4 * gx)
        d1, d2 = np.full((W, W), 9.0, np.float32), np.full((W, W), 9.0, np.float32)
        for px, py in pts:
            dx = np.abs((wx - px) % 1.0)
            dy = np.abs((wy - py) % 1.0)
            d = np.hypot(np.minimum(dx, 1 - dx), np.minimum(dy, 1 - dy)).astype(np.float32)
            d2 = np.where(d < d1, d1, np.minimum(d2, d))
            d1 = np.minimum(d1, d)
        net += amp * np.exp(-((d2 - d1) * cells) / 0.09)
    net = np.clip(cv2.GaussianBlur(net, (3, 3), 0), 0.0, 1.0)[:, :, None]
    water = np.array([0.370, 0.345, 0.110], np.float32) * (1.0 - net) + np.array([0.960, 0.960, 0.760], np.float32) * net
    cv2.imwrite(os.path.join(out_dir, "pool-water.png"), (np.clip(water, 0, 1) * 255).astype(np.uint8))

    def soft(size: tuple[int, int], cells: tuple[int, int]) -> np.ndarray:
        """Smooth random field from -1 to 1 that repeats without a seam."""
        grid = np.pad(rng.random((cells[1], cells[0]), np.float32), 2, mode="wrap")
        step = (size[1] // cells[1], size[0] // cells[0])
        big = cv2.resize(grid, (grid.shape[1] * step[1], grid.shape[0] * step[0]), interpolation=cv2.INTER_CUBIC)
        return big[2 * step[0]:2 * step[0] + size[1], 2 * step[1]:2 * step[1] + size[0]] * 2 - 1

    # Short carpet pile: single tufts, small clumps and patches where feet and a brush laid the pile over
    P = 1024
    tufts = 0.15 * soft((P, P), (512, 512)) + 0.10 * soft((P, P), (256, 512)) + 0.07 * soft((P, P), (64, 128))
    laid = 0.055 * soft((P, P), (8, 16)) + 0.045 * soft((P, P), (4, 4))
    pile = np.array([0.070, 0.055, 0.647], np.float32) * (1.0 + tufts + laid)[:, :, None]
    cv2.imwrite(os.path.join(out_dir, "carpet-pile.png"), (np.clip(pile, 0, 1) * 255).astype(np.uint8))

    # What the glass mirrors: lawn, a dark line of palms and sky below, open sky under the dark gallery ceiling above
    gw, gh = 2048, 256
    view = np.zeros((gh * 2, gw, 3), np.float32)
    height = np.linspace(1.0, 0.0, gh, dtype=np.float32)[:, None]
    cloud = 0.5 + 0.5 * soft((gw, gh), (32, 8)) * 0.6 + 0.2 * soft((gw, gh), (128, 32))
    sky = np.array([0.46, 0.37, 0.29], np.float32) + cloud[:, :, None] * np.array([0.16, 0.17, 0.18], np.float32)
    crown = 0.60 + 0.13 * soft((gw, gh), (32, 4))[0] + 0.07 * soft((gw, gh), (256, 4))[0]
    leaf = 0.5 + 0.5 * soft((gw, gh), (512, 64))
    trees = np.array([0.050, 0.085, 0.060], np.float32) + (leaf * (0.4 + 0.6 * soft((gw, gh), (64, 16))) ** 2)[:, :, None] * np.array([0.05, 0.13, 0.09], np.float32)
    lawn = np.array([0.090, 0.190, 0.140], np.float32) * (0.85 + 0.25 * soft((gw, gh), (16, 32)))[:, :, None]
    low = np.where((height > crown[None, :] + 0.10 * (leaf - 0.5))[:, :, None], sky * 0.62, trees)
    band = np.clip(1 - np.abs(height - 0.34) / 0.07, 0, 1)[:, :, None]
    low = low * (1 - band) + lawn * band
    low *= np.clip(0.35 + height * 1.6, 0.35, 1.0)[:, :, None]
    roofline = 0.10 + 0.05 * soft((gw, gh), (64, 4))[0] + 0.05 * soft((gw, gh), (256, 4))[0]
    high = np.where((height > roofline[None, :])[:, :, None], sky, trees)
    high *= np.clip((0.78 - height) / 0.40, 0.10, 1.0)[:, :, None]
    view[:gh], view[gh:] = high, low
    cv2.imwrite(os.path.join(out_dir, "glass-view.png"), (np.clip(view, 0, 1) * 255).astype(np.uint8))


if __name__ == "__main__":
    main()
