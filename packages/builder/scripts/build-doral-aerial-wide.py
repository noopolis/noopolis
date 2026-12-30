"""Run after build-doral-aerial-ground.py. Uses the same public air picture (USGS NAIP) of the whole resort and the
2.3 km around it, coarser with distance, and writes to public/doral-scene:
  doral-aerial-mid.webp, doral-aerial-far.webp   ground squares of 1.44 km and 4.56 km
  doral-aerial-ground.webp                       again, with the lakes marked
  doral-aerial-roofs.webp                        again, with clean roof edges
  doral-aerial-leaves.webp                       a leafy branch made of scanned leaves, for the crowns
In the three ground pictures alpha 255 is land and 128 is water. The scene draws the water.
--fetch downloads the squares again. --trees only writes the trees of the town around the picture (townTrees in lidar-site.json)."""
import os
import json
import sys
import urllib.parse
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as nd

from doral_photo_fit import AX0, AX1, AZ0, AZ1, roof_membrane

REPO = Path(__file__).resolve().parents[3]
ASSETS = Path(os.environ.get("DORAL_ASSETS", ""))
OUT = REPO / "packages/builder/public/doral-scene"
CITY = REPO / "packages/registry/cities/doral"
UNIT, CX, CZ = 2.4, -158, 46
SQUARES = {"mid": (300, "resort-mid-1440m.jpg"), "far": (950, "resort-far-4560m.png")}
SIZE = 2048


def fetch():
    """The squares in tiles, named by their half width in scene units."""
    lat, lon = 25.814, -80.3355
    for half, name in SQUARES.values():
        n, px = 3, 1200 if half > 500 else 960
        whole, s = Image.new("RGB", (n * px, n * px)), 2 * half / n
        for j in range(n):
            for i in range(n):
                x, z = CX - half + i * s, CZ - half + j * s
                box = (lon + x * UNIT / 100211, lat - (z + s) * UNIT / 110790, lon + (x + s) * UNIT / 100211, lat - z * UNIT / 110790)
                query = urllib.parse.urlencode(dict(bbox=",".join(f"{v:.7f}" for v in box), bboxSR=4326, imageSR=4326,
                                                    size=f"{px},{px}", format="jpg", compressionQuality=95, f="image"))
                url = "https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer/exportImage?" + query
                with urllib.request.urlopen(url, timeout=120) as reply:
                    whole.paste(Image.open(reply), (i * px, j * px))
        whole.save(ASSETS / "aerial-wide" / name)


def lake_rings():
    flat, i, rings = json.loads((REPO / "packages/registry/cities/doral-detailed/map.json").read_text())["water"]["rings"], 0, []
    while i < len(flat):
        group = []
        for _ in range(flat[i]):
            i += 1
            n = flat[i]
            pts = np.array(flat[i + 1:i + 1 + 2 * n], float).reshape(-1, 2)
            group.append(np.cumsum(pts, 0) / 10)
            i += 2 * n
        i += 1
        rings.append(group)
    return rings


def water_mask(rgb, rect, rings):
    """The mapped lakes, moved to the shore of the picture: dark and even pixels beside them join, bright ones leave."""
    h, w = rgb.shape[:2]
    mapped = Image.new("L", (w, h))
    draw = ImageDraw.Draw(mapped)
    for group in rings:
        for k, ring in enumerate(group):
            px = (ring - [rect[0], rect[1]]) / [rect[2] - rect[0], rect[3] - rect[1]] * [w, h]
            draw.polygon([tuple(p) for p in px], fill=0 if k else 1)
    mapped = np.asarray(mapped) > 0
    lum, metre = nd.gaussian_filter(rgb.mean(2), 1), (rect[2] - rect[0]) * UNIT / w
    rough = np.sqrt(np.maximum(0, nd.uniform_filter(lum ** 2, 7) - nd.uniform_filter(lum, 7) ** 2))
    even = nd.binary_opening((lum < 104) & (rough < (4.5 if metre < 1 else 7)), iterations=2)
    labels, n = nd.label(even)
    size, on_map = np.bincount(labels.ravel(), minlength=n + 1), np.bincount(labels[mapped], minlength=n + 1)
    index = np.arange(n + 1)
    dark = (nd.median(lum, labels, index) < 82) & (nd.mean(rough, labels, index) < 3)
    keep = (on_map > 0.25 * size) | ((size > 2600 / metre ** 2) & dark)
    keep[0] = False
    grown = nd.binary_dilation(keep[labels], iterations=4) & (lum < 112) & (rough < 16)
    lost = mapped & (lum < 112) & (rough < 9)
    return nd.binary_opening(nd.binary_closing(grown | lost, iterations=2), iterations=2)


def save(name, rgb, mask, quality):
    if name == "doral-aerial-ground.webp":
        rgb = roof_membrane(rgb)
    elif name == "doral-aerial-mid.webp":
        rgb = roof_membrane(rgb, (944, 849), .54)
    soft = nd.gaussian_filter(mask.astype(float), 0.8)
    rgba = np.dstack([rgb, 255 - soft * 127]).round().clip(0, 255).astype(np.uint8)
    Image.fromarray(rgba).save(OUT / name, quality=quality, alpha_quality=90, method=6)
    print(f"[wide] {name} {rgba.shape[1]}x{rgba.shape[0]} {(OUT / name).stat().st_size / 1024:.0f} KB, water {mask.mean():.1%}")


def clean_roofs():
    """The roof edges of the picture carry ground, shadow and leaves: near its outline a roof takes its own nearest tiles."""
    a = np.asarray(Image.open(Path(os.environ.get("DORAL_SOURCES", "")) / "photos/aerial-naip-entrance.jpg").convert("RGB").resize((1500, 1080), Image.LANCZOS), float)
    out, h, w = a.copy(), 1080, 1500
    for poly in json.loads((CITY / "lidar-site.json").read_text())["roofPolys"]:
        ring = np.array(poly["ring10"], float).reshape(-1, 2) / 10
        px = (ring - [AX0, AZ0]) / [AX1 - AX0, AZ1 - AZ0] * [w, h]
        mask = Image.new("L", (w, h))
        ImageDraw.Draw(mask).polygon([tuple(p) for p in px], fill=1)
        inside = np.asarray(mask) > 0
        if inside.sum() < 60:
            continue
        near = nd.binary_dilation(inside, iterations=5)
        core = nd.binary_erosion(inside, iterations=4)
        core = core if core.sum() > 40 else inside
        lum = a.mean(2)
        mid, tone = np.median(lum[core]), np.median(a[core], 0)
        spread = np.abs(a / np.maximum(lum[..., None], 1) - tone / max(tone.mean(), 1)).max(2)
        good = core & (lum > 0.74 * mid) & (spread < 0.16)
        # Tall parts of a level roof (plant, shade lines) inside the roof stay: only what touches the edge goes.
        bad = inside & ~good
        labels, _ = nd.label(bad)
        edge = np.unique(labels[inside & ~nd.binary_erosion(inside, iterations=5)])
        bad = (np.isin(labels, edge[edge > 0]) | ~inside) & near
        good = inside & ~nd.binary_dilation(bad, iterations=1)
        if good.sum() < 30:
            out[near] = tone
            continue
        at = nd.distance_transform_edt(~good, return_distances=False, return_indices=True)
        fill = a[at[0], at[1]]
        weight = nd.gaussian_filter(good.astype(float), 3)[..., None] + 1e-3
        smooth = nd.gaussian_filter(a * good[..., None], (3, 3, 0)) / weight
        fill = 0.55 * fill + 0.45 * np.where(weight > 0.02, smooth, fill)
        out[bad] = fill[bad]
    Image.fromarray(roof_membrane(out).clip(0, 255).astype(np.uint8)).save(OUT / "doral-aerial-roofs.webp", quality=86, method=6)


def leaf_branch():
    """Scanned leaves on a fan of twigs. The colour is kept near its own mean, so the crown's tint sets the hue."""
    folder = ASSETS / "leaves/LeafSet024"
    colour = Image.open(folder / "LeafSet024_1K-JPG_Color.jpg").convert("RGB")
    cover = Image.open(folder / "LeafSet024_1K-JPG_Opacity.jpg").convert("L")
    leaves = []
    for j in range(3):
        for i in range(3):
            box = (int(i * 1024 / 3), int(j * 1024 / 3), int((i + 1) * 1024 / 3), int((j + 1) * 1024 / 3))
            leaf = colour.crop(box)
            leaf.putalpha(cover.crop(box))
            leaves.append(leaf)
    rng, n = np.random.default_rng(5), 1024
    card, spots = Image.new("RGBA", (n, n)), []
    draw = ImageDraw.Draw(card)
    for twig in range(44):
        turn = twig * 2.39996
        x, y, reach = n / 2, n / 2, rng.uniform(0.16, 0.47) * n
        steps = max(4, int(reach / 34))
        for step in range(steps):
            nx, ny = x + np.cos(turn) * reach / steps, y + np.sin(turn) * reach / steps
            draw.line([(x, y), (nx, ny)], fill=(74, 62, 44, 255), width=max(2, 6 - step))
            x, y, turn = nx, ny, turn + rng.normal(0, 0.16)
            for side in (-1, 1):
                if rng.random() < 0.86:
                    spots.append((x, y, turn + side * rng.uniform(0.4, 1.2), step))
    order = rng.permutation(len(spots))
    for rank, k in enumerate(order):
        x, y, turn, step = spots[k]
        size = int(rng.uniform(52, 80))
        leaf = leaves[rng.integers(9)].resize((size, size), Image.LANCZOS)
        shade = 0.42 + 0.76 * rank / len(order) + rng.normal(0, 0.07)
        px = np.asarray(leaf).astype(float)
        px[..., :3] = (px[..., :3] * shade).clip(0, 255)
        leaf = Image.fromarray(px.astype(np.uint8)).rotate(-np.degrees(turn) - 90, expand=True, resample=Image.BICUBIC)
        at = (int(x + np.cos(turn) * size * 0.42 - leaf.width / 2), int(y + np.sin(turn) * size * 0.42 - leaf.height / 2))
        card.alpha_composite(leaf, (max(0, min(n - leaf.width, at[0])), max(0, min(n - leaf.height, at[1]))))
    px = np.asarray(card).astype(float)
    solid = px[..., 3] > 128
    at = nd.distance_transform_edt(~solid, return_distances=False, return_indices=True)
    px[..., :3] = px[..., :3][at[0], at[1]]  # leaf colour under the cut-out, so small sizes get no dark rim
    lum = px[..., :3].mean(2, keepdims=True)
    px[..., :3] = (0.45 * px[..., :3] / px[..., :3][solid].mean(0) + 0.55 * lum / lum[solid].mean()) * 118
    Image.fromarray(px.clip(0, 255).astype(np.uint8)).resize((512, 512), Image.LANCZOS).filter(
        ImageFilter.UnsharpMask(1, 40, 2)).save(OUT / "doral-aerial-leaves.webp", quality=84, alpha_quality=90, method=6)
    print("[wide] leaves", (OUT / "doral-aerial-leaves.webp").stat().st_size // 1024, "KB, cover", round(solid.mean(), 2))


def town_trees():
    """The mapped trees outside the measured resort, in the layout of its trees: place, height, crown, kind and the leaf colour of the picture."""
    data = json.loads((REPO / "packages/registry/cities/doral-detailed/map.json").read_text())
    at = np.cumsum(np.array(data["trees"][1:], float).reshape(-1, 2), 0) / 10
    names, kinds = data["treeSpecies"]["names"], data["treeSpecies"]["kind"]
    half, name = SQUARES["far"]
    rgb = np.asarray(Image.open(ASSETS / "aerial-wide" / name).convert("RGB").resize((SIZE, SIZE), Image.LANCZOS).filter(ImageFilter.BoxBlur(2)), float)
    rng, out = np.random.default_rng(1360), []
    for (x, z), kind in zip(at, kinds):
        if -274 < x < -44 and -48 < z < 128 or max(abs(x - CX), abs(z - CZ)) > half - 4:
            continue
        i, j = (int((v + half) / (2 * half) * SIZE) for v in (x - CX, z - CZ))
        r, g, b = rgb[j, i]
        if not (g > r and g > 1.15 * b and g < 150):
            r, g, b = 78, 94, 58
        palm = names[int(kind)] == "palm"
        tall, wide = (rng.uniform(8, 12.5), rng.uniform(2.3, 3.1)) if palm else (rng.uniform(6.5, 11), rng.uniform(3, 5))
        out += [round(x * 10), round(z * 10), round(tall * 10), round(wide * 10), int(rng.integers(0, 2) if palm else rng.integers(4, 6)), round(r), round(g), round(b)]
    for site in (CITY / "lidar-site.json", OUT / "lidar-site.json"):
        text = json.loads(site.read_text())
        text["townTrees"] = out
        site.write_text(json.dumps(text, separators=(",", ":")))
    print("[wide] town trees", len(out) // 8)


def main():
    if "--trees" in sys.argv:
        return town_trees()
    if "--fetch" in sys.argv:
        fetch()
    rings = lake_rings()
    inner = np.asarray(Image.open(OUT / "doral-aerial-ground.webp").convert("RGB"), float)
    rect = (AX0, AZ0, AX1, AZ1)
    save("doral-aerial-ground.webp", inner, water_mask(inner, rect, rings), 84)
    for key, (half, name) in SQUARES.items():
        rgb = np.asarray(Image.open(ASSETS / "aerial-wide" / name).convert("RGB").resize((SIZE, SIZE), Image.LANCZOS), float)
        rect = (CX - half, CZ - half, CX + half, CZ + half)
        save(f"doral-aerial-{key}.webp", rgb, water_mask(rgb, rect, rings), 72 if key == "mid" else 62)
    clean_roofs()
    leaf_branch()
    town_trees()


main()
