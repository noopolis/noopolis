import os
from concurrent.futures import ThreadPoolExecutor
import json
import math
import subprocess
import time
import urllib.request
from pathlib import Path

import laspy
import numpy as np
from PIL import Image, ImageDraw
from pyproj import Transformer
from scipy import ndimage

from doral_photo_fit import AX0, AX1, AZ0, AZ1, fit_buildings, traced

DATASET = "USGS_NOAA_2021_MiamiDade_QL1_EPT_10338"
EPT_BASE = "https://noaa-nos-coastal-lidar-pds.s3.amazonaws.com/entwine/geoid18/10338"
MAX_EPT_DEPTH = 10  # depth <= 10 gives ~15-20 pts/m^2 over Doral in ~60 tiny tiles (<40 MB total)

# Exact Doral projection constants from packages/registry/cities/doral/city.json & city-map-import-core.ts
LAT0, LON0 = 25.814, -80.3355
CITY_UNIT = 2.4
KX = 111_320.0 * math.cos(math.radians(LAT0))
KY = 110_574.0

# Site bbox in Builder scene units (1u = 2.4m): covers entire NAIP aerial + Entrance + Welcome Spot + Blue Monster + NW 87th
X_MIN_U, X_MAX_U = -274.0, -44.0
Z_MIN_U, Z_MAX_U = -48.0, 128.0

REPO_ROOT = Path(__file__).resolve().parents[3]
OUT_JSON = REPO_ROOT / "packages/registry/cities/doral/lidar-site.json"
CACHE_DIR = Path(os.environ.get("DORAL_LIDAR_CACHE", ""))
VERIFY_DIR = Path(os.environ.get("DORAL_PARTS", "")) / "doral-lidar"
AERIAL_PHOTO = Path(os.environ.get("DORAL_SOURCES", "")) / "photos/aerial-naip-entrance.jpg"


def load_osm_buildings():
    cmd = [
        "node", "--conditions=noopolis-source", "-e",
        """
        import { readFileSync } from "node:fs";
        import { decodeCityMap } from "./packages/builder/src/worlds/engines/street/layout/city-map-data.ts";
        const map = decodeCityMap("doral", { map: JSON.parse(readFileSync("packages/registry/cities/doral/map.json", "utf8")) }, "none");
        const out = map.buildings.filter(b => b.centre[0] >= -290 && b.centre[0] <= -30 && b.centre[1] >= -65 && b.centre[1] <= 150).map(b => ({
          idx: b.index, name: b.name || "", use: b.use, cx: b.centre[0], cz: b.centre[1],
          box: b.box, ring: b.rings[0]
        }));
        const water = map.water.map(w => w[0] || w.ring).filter(r => Array.isArray(r) && r.length >= 3);
        const ways = map.ways.map(w => ({ kind: w.kind, pts: w.points }));
        process.stdout.write(JSON.stringify({ buildings: out, water, ways }));
        """
    ]
    raw = subprocess.check_output(cmd, cwd=str(REPO_ROOT), timeout=30)
    return json.loads(raw.decode("utf-8"))


def rasterize_buildings_mask(buildings, x0_m, z0_m, step_m, nx, nz):
    img = Image.new("I", (nx, nz), -1)
    draw = ImageDraw.Draw(img)
    for bi, b in enumerate(buildings):
        pts = [((p[0] * CITY_UNIT - x0_m) / step_m, (p[1] * CITY_UNIT - z0_m) / step_m) for p in b["ring"]]
        if len(pts) >= 3:
            draw.polygon(pts, fill=bi)
    return np.asarray(img, dtype=np.int32)


def fetch_bytes(session, url, retries=4):
    for attempt in range(retries):
        try:
            r = session.get(url, timeout=25)
            if r.status_code == 200:
                return r.content
            if r.status_code == 404:
                return None
        except Exception:
            if attempt == retries - 1:
                raise
        time.sleep(0.5 * (attempt + 1))
    return None


def site_points():
    import requests
    t0 = time.time()
    VERIFY_DIR.mkdir(parents=True, exist_ok=True)
    CACHE_DIR.mkdir(parents=True, exist_ok=True)

    # Exact transformer: NAD83(2011) / UTM zone 17N (EPSG:6346, metres) <-> WGS84 (EPSG:4326)
    to_wgs = Transformer.from_crs("EPSG:6346", "EPSG:4326", always_xy=True)
    to_utm = Transformer.from_crs("EPSG:4326", "EPSG:6346", always_xy=True)

    x0_m, x1_m = X_MIN_U * CITY_UNIT, X_MAX_U * CITY_UNIT
    z0_m, z1_m = Z_MIN_U * CITY_UNIT, Z_MAX_U * CITY_UNIT
    lon_min = LON0 + (x0_m - 15.0) / KX
    lon_max = LON0 + (x1_m + 15.0) / KX
    lat_min = LAT0 + (-z1_m - 15.0) / KY
    lat_max = LAT0 + (-z0_m + 15.0) / KY
    cx_u, cy_u = to_utm.transform([lon_min, lon_max, lon_min, lon_max], [lat_min, lat_min, lat_max, lat_max])
    qminx, qmaxx = min(cx_u), max(cx_u)
    qminy, qmaxy = min(cy_u), max(cy_u)

    sess = requests.Session()
    adapter = requests.adapters.HTTPAdapter(pool_connections=16, pool_maxsize=16)
    sess.mount("https://", adapter)

    ept_path = CACHE_DIR / "ept.json"
    if not ept_path.exists():
        ept_path.write_bytes(fetch_bytes(sess, f"{EPT_BASE}/ept.json"))
    ept = json.loads(ept_path.read_text(encoding="utf-8"))
    b = ept["bounds"]

    nodes = []
    def walk_hier(hkey, depth, x, y, z, bx0, by0, bz0, bx1, by1, bz1):
        hp = CACHE_DIR / f"hier-{hkey}.json"
        if not hp.exists():
            raw = fetch_bytes(sess, f"{EPT_BASE}/ept-hierarchy/{hkey}.json")
            if raw is None:
                return
            hp.write_bytes(raw)
        h = json.loads(hp.read_text(encoding="utf-8"))
        def visit(d, cx, cy, cz, x0, y0, z0, x1, y1, z1):
            if d > MAX_EPT_DEPTH or x1 < qminx or x0 > qmaxx or y1 < qminy or y0 > qmaxy or z1 < -50 or z0 > 200:
                return
            k = f"{d}-{cx}-{cy}-{cz}"
            cnt = h.get(k)
            if cnt is None:
                return
            if cnt == -1:
                walk_hier(k, d, cx, cy, cz, x0, y0, z0, x1, y1, z1)
                return
            nodes.append((k, cnt))
            if d == MAX_EPT_DEPTH:
                return
            mx, my, mz = (x0 + x1) * 0.5, (y0 + y1) * 0.5, (z0 + z1) * 0.5
            for dx in (0, 1):
                nx0, nx1 = (x0, mx) if dx == 0 else (mx, x1)
                if nx1 < qminx or nx0 > qmaxx: continue
                for dy in (0, 1):
                    ny0, ny1 = (y0, my) if dy == 0 else (my, y1)
                    if ny1 < qminy or ny0 > qmaxy: continue
                    for dz in (0, 1):
                        nz0, nz1 = (z0, mz) if dz == 0 else (mz, z1)
                        if nz1 < -50 or nz0 > 200: continue
                        visit(d + 1, cx * 2 + dx, cy * 2 + dy, cz * 2 + dz, nx0, ny0, nz0, nx1, ny1, nz1)
        visit(depth, x, y, z, bx0, by0, bz0, bx1, by1, bz1)

    walk_hier("0-0-0-0", 0, 0, 0, 0, *b)
    print(f"[lidar] Matched {len(nodes)} EPT nodes (depth <= {MAX_EPT_DEPTH}, {sum(c for _,c in nodes):,} pts across tiles) in {time.time()-t0:.1f}s")

    def download_tile(k):
        lp = CACHE_DIR / f"{k}.laz"
        if lp.exists() and lp.stat().st_size > 200:
            return lp
        data = fetch_bytes(sess, f"{EPT_BASE}/ept-data/{k}.laz")
        if data:
            lp.write_bytes(data)
            return lp
        return None

    with ThreadPoolExecutor(max_workers=12) as pool:
        tile_paths = [p for p in pool.map(download_tile, [k for k, _ in nodes]) if p is not None]

    xs_list, zs_list, ys_list, cls_list = [], [], [], []
    total_raw_mb = 0.0
    for fpath in tile_paths:
        total_raw_mb += fpath.stat().st_size / 1e6
        las = laspy.read(str(fpath))
        rx = np.asarray(las.x, dtype=np.float64)
        ry = np.asarray(las.y, dtype=np.float64)
        m = (rx >= qminx) & (rx <= qmaxx) & (ry >= qminy) & (ry <= qmaxy)
        if not np.any(m):
            continue
        lon, lat = to_wgs.transform(rx[m], ry[m])
        xm = (lon - LON0) * KX
        zm = -(lat - LAT0) * KY
        m2 = (xm >= x0_m) & (xm <= x1_m) & (zm >= z0_m) & (zm <= z1_m)
        if not np.any(m2):
            continue
        xs_list.append(xm[m2].astype(np.float32))
        zs_list.append(zm[m2].astype(np.float32))
        ys_list.append(np.asarray(las.z[m], dtype=np.float64)[m2].astype(np.float32))
        cls_list.append(np.asarray(las.classification[m], dtype=np.uint8)[m2])

    px = np.concatenate(xs_list)
    pz = np.concatenate(zs_list)
    py = np.concatenate(ys_list)
    pc = np.concatenate(cls_list)
    del xs_list, zs_list, ys_list, cls_list
    site_area_m2 = (x1_m - x0_m) * (z1_m - z0_m)
    print(f"[lidar] Clipped {len(px)/1e6:.2f}M points from {total_raw_mb:.1f} MB raw ({len(px)/site_area_m2:.1f} pts/m^2) in {time.time()-t0:.1f}s")
    vals, cnts = np.unique(pc, return_counts=True)
    print("[lidar] ASPRS classes:", dict(zip(vals.tolist(), cnts.tolist())))

    return x0_m, x1_m, z0_m, z1_m, px, pz, py, pc


def save_overlay(roofs_out, trees_packed):
    # 5. Render verification overlay PNG directly over the photo.
    if AERIAL_PHOTO.exists():
        img = Image.open(AERIAL_PHOTO).convert("RGB")
        W_a, H_a = img.size
        ax0, ax1, az0, az1 = AX0, AX1, AZ0, AZ1
        draw = ImageDraw.Draw(img, "RGBA")
        for i in range(0, len(trees_packed), 8):
            xu, zu = trees_packed[i] / 10.0, trees_packed[i + 1] / 10.0
            cr, kd = trees_packed[i + 3] / 10.0, trees_packed[i + 4]
            if not (ax0 <= xu <= ax1 and az0 <= zu <= az1):
                continue
            px_i = (xu - ax0) / (ax1 - ax0) * W_a
            py_i = (zu - az0) / (az1 - az0) * H_a
            r_px = max(2.0, (cr * 0.5 / CITY_UNIT) / (ax1 - ax0) * W_a)
            col = (0, 235, 255, 200) if kd < 4 else (130, 255, 40, 175)
            draw.ellipse([px_i - r_px, py_i - r_px, px_i + r_px, py_i + r_px], outline=col, width=2)
        for r in roofs_out:
            cx_u, cz_u = r[1] / 10.0, r[2] / 10.0
            if ax0 <= cx_u <= ax1 and az0 <= cz_u <= az1:
                px_i = (cx_u - ax0) / (ax1 - ax0) * W_a
                py_i = (cz_u - az0) / (az1 - az0) * H_a
                draw.rectangle([px_i - 4, py_i - 4, px_i + 4, py_i + 4], fill=(255, 180, 0, 235))
        overlay_path = VERIFY_DIR / "lidar-overlay-aerial.png"
        img.save(overlay_path)
        print(f"[lidar] Saved verification overlay -> {overlay_path}")
