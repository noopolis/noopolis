"""Fit each mapped house outline to its roof in the air picture: the map outlines are traced from other imagery and
stand up to 10 m beside the roofs. Score: strong picture edges along the outline and roof colours inside it."""
import itertools

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd

# Ground rectangle of the photo in scene units (x west to east, z north to south). Solved from 14
# house roofs. The picture has square degrees, so a pixel is 0.314 m wide and 0.344 m high.
AX0, AX1, AZ0, AZ1 = -263.3, -54.2, -36.6, 128.5
W, H = 1500, 1080


def traced(xu, zu):
    """A point traced on the picture under its first, wrong rectangle, on the solved one."""
    return AX0 + (xu + 265.5) / 210.3 * (AX1 - AX0), AZ0 + (zu + 34.7) / 155.4 * (AZ1 - AZ0)


def _at(plane, xy):
    x = np.clip(xy[:, 0].round().astype(int), 0, W - 1)
    return plane[np.clip(xy[:, 1].round().astype(int), 0, H - 1), x]


def _outline(p):
    parts = []
    for u, v in zip(p, np.roll(p, -1, 0)):
        t = np.linspace(0, 1, max(2, int(np.hypot(*(v - u)) / 2)))[:, None]
        parts.append(u + (v - u) * t)
    return np.concatenate(parts)


def fit_buildings(buildings, photo_path):
    """Move and scale the outline of every house in the picture onto its roof, in place."""
    a = np.asarray(Image.open(photo_path).convert("RGB").resize((W, H), Image.LANCZOS), float)
    edges = np.minimum(60, sum(np.hypot(nd.gaussian_filter(a[..., c], 1.2, order=(0, 1)),
                                        nd.gaussian_filter(a[..., c], 1.2, order=(1, 0))) for c in range(3)))
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    roof = np.maximum((r - b > 18) & (r > g) & (r > 140), 0.8 * ((abs(r - b) < 16) & (r > 120)))
    size, origin = np.array([W / (AX1 - AX0), H / (AZ1 - AZ0)]), np.array([AX0, AZ0])
    moved = 0
    for house in buildings:
        ring = np.array(house["ring"], float)
        px = (ring - origin) * size
        if px[:, 0].max() < 0 or px[:, 0].min() > W or px[:, 1].max() < 0 or px[:, 1].min() > H:
            continue
        mid = (px.min(0) + px.max(0)) / 2
        mask = Image.new("L", (W, H))
        ImageDraw.Draw(mask).polygon([tuple(p) for p in px], fill=1)
        yy, xx = np.nonzero(np.asarray(mask))
        if len(xx) < 40:
            continue
        step = max(1, len(xx) // 500)
        inside, line = np.c_[xx, yy][::step].astype(float), _outline(px)

        def score(dx, dy, s):
            e = mid + (line - mid) * s + [dx, dy]
            seen = (e[:, 0] > 2) & (e[:, 0] < W - 3) & (e[:, 1] > 2) & (e[:, 1] < H - 3)
            if seen.mean() < 0.35:
                return -9.0
            i = mid + (inside - mid) * s * 0.94 + [dx, dy]
            return _at(edges, e)[seen].mean() / 60 + _at(roof, i).mean() + 0.3 * s - 0.012 * np.hypot(dx, dy)

        start = score(0, 0, 1.0)
        best = max((score(dx, dy, s), dx, dy, s) for s in (0.88, 0.94, 1.0, 1.06)
                   for dx in range(-18, 19, 3) for dy in range(-18, 19, 3))
        _, bx, by, bs = best
        best = max([best] + [(score(bx + i, by + j, bs + k), bx + i, by + j, bs + k)
                             for i, j, k in itertools.product((-2, -1, 0, 1, 2), (-2, -1, 0, 1, 2), (-0.03, 0, 0.03))])
        if best[0] < start + 0.05:
            continue
        fitted = (mid + (px - mid) * best[3] + [best[1], best[2]]) / size + origin
        shift = fitted.mean(0) - ring.mean(0)
        house["ring"] = fitted.tolist()
        house["cx"], house["cz"] = house["cx"] + shift[0], house["cz"] + shift[1]
        moved += 1
    print(f"[fit] {moved} house outlines moved onto their roofs in the air picture")


def roof_membrane(atlas, centre=(588, 168), scale=1):
    """Continue the white membrane across the lettering on the circular roof.
    Take texture from the parallel strip towards the centre, clear of the parapet and plant."""
    out = atlas.copy()
    cx, cy = centre
    r = round(39 * scale)
    v, u = np.mgrid[cy-r:cy+r, cx-r:cx+r]
    x, y = 588 + (u - cx) / scale, 168 + (v - cy) / scale
    across = (x - 588) * .888 + (y - 168) * .46
    along = (y - 168) * .888 - (x - 588) * .46
    blend = np.clip(np.minimum(12.5 - np.abs(across), 35.5 - np.abs(along)) / 2.5, 0, 1)[..., None]
    # Repeat only the clear central span so the curved rim stays round.
    row, col = 159 + ((y - 159) % 18), 560 + ((x - 560) % 12)
    row = np.rint(cy + (row - 168) * scale).astype(int)
    col = np.rint(cx + (col - 588) * scale).astype(int)
    out[v, u] = atlas[v, u] * (1 - blend) + atlas[row, col] * blend
    return out
