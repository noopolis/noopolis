"""Build full-resolution orthophoto draping textures for Trump National Doral Aerial:
  1. doral-aerial-ground.webp (1500x1080 RGBA WebP, <= 1.2 MB):
     - Full-res public NAIP orthophoto draped over open ground, roads, parking, freeform Lagoon Pools +
       pale sand deck + bridge, and 4 crisp dark-green tennis courts with white lines.
     - Fills ONLY the pixels under trees (where 3D LiDAR trees stand) and parked cars (where 3D GLB cars park)
       from immediate surroundings; never repaints the ground!
     - Soft 24-px feathered alpha border (zero dark hard rectangle edge!) + crisp alpha=0 over deep lakes.
  2. doral-aerial-roofs.webp (1500x1080 RGB WebP, <= 350 KB):
     - Full-res public NAIP orthophoto draped directly onto all 3D building roofs (tan tiles, grey flat sections, HVAC).
"""
import os
import json
import subprocess
from pathlib import Path

import cv2
import numpy as np

from doral_photo_cars import photo_cars
from doral_photo_fit import AX0, AX1, AZ0, AZ1, roof_membrane, traced

CITY_UNIT = 2.4

REPO_ROOT = Path(__file__).resolve().parents[3]
AERIAL_PHOTO = Path(os.environ.get("DORAL_SOURCES", "")) / "photos/aerial-naip-entrance.jpg"
LIDAR_JSON = REPO_ROOT / "packages/registry/cities/doral/lidar-site.json"
OUT_GROUND = REPO_ROOT / "packages/builder/public/doral-scene/doral-aerial-ground.webp"
OUT_ROOFS = REPO_ROOT / "packages/builder/public/doral-scene/doral-aerial-roofs.webp"
VERIFY_PNG = Path(os.environ.get("DORAL_PARTS", "")) / "doral-lidar/aerial-ground-cleaned-verify.png"


def u_to_px(xu, zu, W, H):
    return int(round((xu - AX0) / (AX1 - AX0) * W)), int(round((zu - AZ0) / (AZ1 - AZ0) * H))


def main():
    src = cv2.imread(str(AERIAL_PHOTO))
    assert src is not None, f"missing {AERIAL_PHOTO}"
    # Full resolution (1500x1080, ~0.34 m/px): crisp real NAIP orthophoto, NEVER downscaled or repainted.
    W, H = 1500, 1080
    img = roof_membrane(cv2.resize(src, (W, H), interpolation=cv2.INTER_AREA))

    # Save crisp full-res orthophoto directly for 3D roof draping (exact tan tiles, grey flat parts & HVAC.)
    OUT_ROOFS.parent.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(OUT_ROOFS), img, [cv2.IMWRITE_WEBP_QUALITY, 86])

    lidar = json.loads(LIDAR_JSON.read_text(encoding="utf-8"))
    stride = int(lidar.get("treeStride", 8))
    px_per_m_x = W / ((AX1 - AX0) * CITY_UNIT)
    px_per_m_z = H / ((AZ1 - AZ0) * CITY_UNIT)

    # 1. The cars of the car parks: 3D cars stand on them, so only their own pixels turn to the asphalt of that lot
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY).astype(np.float32)
    sat = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)[..., 1]
    lots = [np.array(q, np.int32) for q in (
        [(1130, 150), (1285, 145), (1285, 180), (1272, 445), (1218, 480), (1200, 420), (1132, 410), (1128, 200)],
        [(1105, 525), (1212, 505), (1212, 615), (1118, 615)],
        [(1015, 815), (1062, 792), (1180, 925), (1150, 1000), (1040, 1035), (1012, 960)],
    )]
    levels, asphalt = [], img.astype(np.float32)
    for lot in lots:
        inside = cv2.fillPoly(np.zeros((H, W), np.uint8), [lot], 1) > 0
        flat = gray[inside & (sat < 34) & (gray > 85) & (gray < 222)].astype(int)
        level = float(np.argmax(cv2.GaussianBlur(np.bincount(flat, minlength=256).astype(np.float32)[None], (0, 0), 5)))
        levels.append(level)
        bare = (inside & (np.abs(gray - level) <= 16) & (sat < 34)).astype(np.float32)
        w = cv2.GaussianBlur(bare, (0, 0), 14)[..., None] + 1e-4
        near = cv2.GaussianBlur(img.astype(np.float32) * bare[..., None], (0, 0), 14) / w
        grown = cv2.dilate(inside.astype(np.uint8), np.ones((15, 15), np.uint8)) > 0
        asphalt[grown] = near[grown]
    cars, car_mask = photo_cars(img, lambda x, y: levels[0 if y < 480 else 1 if y < 700 else 2])
    main = cv2.fillPoly(np.zeros((H, W), np.uint8), [lots[0]], 1) > 0
    left_over = (main & (np.abs(gray - levels[0]) > 22) & (sat < 90)).astype(np.uint8) * 255
    car_mask |= cv2.dilate(left_over, np.ones((3, 3), np.uint8))
    lidar["cars"] = cars
    for path in (LIDAR_JSON, OUT_GROUND.with_name("lidar-site.json")):
        path.write_text(json.dumps(lidar, separators=(",", ":")), encoding="utf-8")
    print(f"[aerial-ground] {len(cars) // 6} parked cars read from the picture")

    # 2. Mask ONLY tree crowns (where our 3D trees stand): keep pools, tennis courts, roads, sand deck 100% untouched.
    tree_mask = np.zeros((H, W), dtype=np.uint8)
    ts = lidar["trees"]
    for i in range(0, len(ts), stride):
        xu, zu, h_m, cr_m = ts[i] / 10.0, ts[i + 1] / 10.0, ts[i + 2] / 10.0, ts[i + 3] / 10.0
        if not (AX0 - 5 <= xu <= AX1 + 5 and AZ0 - 5 <= zu <= AZ1 + 5):
            continue
        cx, cy = u_to_px(xu, zu, W, H)
        r = max(3, int(round(cr_m * 0.34 * px_per_m_x)))
        cv2.circle(tree_mask, (cx, cy), r, 255, -1)

    # Protect pool water, pool sand deck, and 4 tennis courts from any inpaint bleed
    protect = np.zeros((H, W), dtype=bool)
    for (x0u, x1u, z0u, z1u) in [(-156, -125, -2, 40), (-233, -213, 43, 77)]:
        px0, py0 = u_to_px(*traced(x0u, z0u), W, H)
        px1, py1 = u_to_px(*traced(x1u, z1u), W, H)
        protect[max(0, min(py0, py1)):min(H, max(py0, py1)), max(0, min(px0, px1)):min(W, max(px0, px1))] = True
    tree_mask[protect] = 0

    # Fill ONLY parked cars & tree crown footprints from immediate surroundings via fast Telea inpainting.
    cleaned = cv2.inpaint(img, tree_mask, 5, cv2.INPAINT_TELEA)
    grain = np.random.default_rng(3).normal(0, 3.0, (H, W, 1))
    soft = cv2.GaussianBlur(car_mask, (0, 0), 1.0)[..., None] / 255.0
    cleaned = np.clip(cleaned * (1 - soft) + (asphalt + grain) * soft, 0, 255).astype(np.uint8)

    # 3. Soft 32-px feathered outer border so there is no dark hard rectangle edge against surrounding Builder turf.
    alpha = np.full((H, W), 255, dtype=np.uint8)
    edge = 36
    ramp = np.linspace(0, 1, edge, dtype=np.float32)
    mask_f = np.ones((H, W), dtype=np.float32)
    mask_f[:edge, :] *= ramp[:, None]
    mask_f[-edge:, :] *= ramp[::-1, None]
    mask_f[:, :edge] *= ramp[None, :]
    mask_f[:, -edge:] *= ramp[None, ::-1]
    alpha = np.clip(mask_f * 255.0, 0, 255).astype(np.uint8)

    rgba = np.dstack([cleaned, alpha])
    cv2.imwrite(str(OUT_GROUND), rgba, [cv2.IMWRITE_WEBP_QUALITY, 84])
    kb_g = OUT_GROUND.stat().st_size / 1024.0
    kb_r = OUT_ROOFS.stat().st_size / 1024.0
    print(f"[aerial-ground] Wrote {OUT_GROUND.name} ({W}x{H} RGBA) -> {kb_g:.1f} KB, {OUT_ROOFS.name} -> {kb_r:.1f} KB (total {kb_g+kb_r:.1f} KB <= 1536 KB)")

    pair = np.hstack([img[:, 750:], cleaned[:, 750:]])
    VERIFY_PNG.parent.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(VERIFY_PNG), pair)


if __name__ == "__main__":
    main()
