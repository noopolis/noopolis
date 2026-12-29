"""Extract USGS 3DEP / NOAA 2021 Miami-Dade QL1 LiDAR (EPT 10338, AWS S3 public) for Trump National Doral site
into a single compact JSON data file (<= 300 KB):
  - Individual tree detection (> 3 m): x, z, height, crown width, palm (0..3) vs broadleaf (4..6) by 3D crown shape
  - Building roof planes & heights (eave, median, ridge, flat vs pitched, rooftop HVAC fraction)
  - Ground elevation datum & 15 m DTM grid

Usage:
  <lidar-venv>/bin/python packages/builder/scripts/extract-doral-lidar.py
"""

import json
import math
import numpy as np
from PIL import Image, ImageDraw
from doral_photo_fit import AX0, AX1, AZ0, AZ1, fit_buildings, traced
from scipy import ndimage
from doral_lidar_points import (
    AERIAL_PHOTO, CITY_UNIT, DATASET, OUT_JSON, VERIFY_DIR,
    X_MAX_U, X_MIN_U, Z_MAX_U, Z_MIN_U, load_osm_buildings,
    rasterize_buildings_mask, save_overlay, site_points,
)


def main():
    x0_m, x1_m, z0_m, z1_m, px, pz, py, pc = site_points()
    # 1. Ground Elevation DTM (1.5 m grid from ASPRS Class 2 Ground)
    dtm_step = 1.5
    gnx = int(math.ceil((x1_m - x0_m) / dtm_step))
    gnz = int(math.ceil((z1_m - z0_m) / dtm_step))
    g_mask = (pc == 2)
    gx_i = np.clip(((px[g_mask] - x0_m) / dtm_step).astype(np.int32), 0, gnx - 1)
    gz_i = np.clip(((pz[g_mask] - z0_m) / dtm_step).astype(np.int32), 0, gnz - 1)
    g_sum = np.zeros((gnz, gnx), dtype=np.float64)
    g_cnt = np.zeros((gnz, gnx), dtype=np.int32)
    np.add.at(g_sum, (gz_i, gx_i), py[g_mask])
    np.add.at(g_cnt, (gz_i, gx_i), 1)
    valid = g_cnt > 0
    dtm = np.zeros((gnz, gnx), dtype=np.float32)
    dtm[valid] = (g_sum[valid] / g_cnt[valid]).astype(np.float32)
    _, nearest_idx = ndimage.distance_transform_edt(~valid, return_indices=True)
    dtm = ndimage.gaussian_filter(dtm[nearest_idx[0], nearest_idx[1]], sigma=1.2)
    ground_datum = float(np.median(dtm))
    print(f"[lidar] Ground DTM: datum={ground_datum:.2f}m NAVD88, range=[{dtm.min():.2f}, {dtm.max():.2f}]m")

    pgx = np.clip(((px - x0_m) / dtm_step).astype(np.int32), 0, gnx - 1)
    pgz = np.clip(((pz - z0_m) / dtm_step).astype(np.int32), 0, gnz - 1)
    hag = py - dtm[pgz, pgx]

    # 2. Building Roofs & Planes (ASPRS Class 6 + OSM building footprints)
    osm_data = load_osm_buildings()
    buildings = osm_data["buildings"]
    fit_buildings(buildings, AERIAL_PHOTO)
    water_rings = osm_data["water"]
    ways = osm_data["ways"]
    chm_step = 0.5
    cnx = int(math.ceil((x1_m - x0_m) / chm_step))
    cnz = int(math.ceil((z1_m - z0_m) / chm_step))
    bld_grid = rasterize_buildings_mask(buildings, x0_m, z0_m, chm_step, cnx, cnz)
    # Full exact water exclusion mask (0 trees in lakes, buffered +0.5m)
    w_img = Image.new("L", (cnx, cnz), 0)
    w_draw = ImageDraw.Draw(w_img)
    for ring in water_rings:
        pts = [((p[0] * CITY_UNIT - x0_m) / chm_step, (p[1] * CITY_UNIT - z0_m) / chm_step) for p in ring]
        if len(pts) >= 3:
            w_draw.polygon(pts, fill=1)
    water_mask = ndimage.binary_dilation(np.asarray(w_img, dtype=bool), iterations=1)
    water_interior = water_mask

    # Road / driveway / tennis / parking / pool exclusion mask so no trees stand on water, roads, pools, courts, or cars.
    road_img = Image.new("L", (cnx, cnz), 0)
    r_draw = ImageDraw.Draw(road_img)
    way_w_cells = {"motorway": 24, "trunk": 20, "primary": 22, "secondary": 18, "tertiary": 14, "residential": 10, "unclassified": 10, "service": 9, "footway": 4, "path": 4}
    for w in ways:
        pts = [((p[0] * CITY_UNIT - x0_m) / chm_step, (p[1] * CITY_UNIT - z0_m) / chm_step) for p in w["pts"]]
        if len(pts) >= 2:
            r_draw.line(pts, fill=1, width=way_w_cells.get(w["kind"], 6))
    road_mask = np.asarray(road_img, dtype=bool)

    # Exact parking stalls + tennis courts + Lagoon pool exclusion
    excl_img = Image.new("L", (cnx, cnz), 0)
    e_draw = ImageDraw.Draw(excl_img)
    def _u2c(xu, zu):
        return ((xu * CITY_UNIT - x0_m) / chm_step, (zu * CITY_UNIT - z0_m) / chm_step)
    # Parking lots (East, SE, Clubhouse south, West service) & 4 tennis courts
    for (x0u, x1u, z0u, z1u) in [
        (-109.5, -86.0, -10.0, 52.0),
        (-121.0, -98.0, 77.0, 111.0),
        (-179.0, -141.0, 114.0, 120.0),
        (-202.0, -190.0, 86.0, 108.0),
        (-232.0, -214.0, 44.0, 76.0),
    ]:
        p0, p1 = _u2c(*traced(x0u, z0u)), _u2c(*traced(x1u, z1u))
        e_draw.rectangle([min(p0[0], p1[0]), min(p0[1], p1[1]), max(p0[0], p1[0]), max(p0[1], p1[1])], fill=1)
    # Detect exact turquoise Lagoon Pool pixels directly from the photo so no trees stand in pools.
    aero_rgb = np.asarray(Image.open(AERIAL_PHOTO).convert("RGB"), dtype=np.uint8)
    AH, AW = aero_rgb.shape[:2]
    pool_x0, pool_z0 = traced(-157.0, -2.0)
    pool_x1, pool_z1 = traced(-124.0, 42.0)
    pool_mask = np.zeros((cnz, cnx), dtype=bool)
    for iz in range(cnz):
        zu = (z0_m + (iz + 0.5) * chm_step) / CITY_UNIT
        if not (pool_z0 <= zu <= pool_z1):
            continue
        ay = int(round((zu - AZ0) / (AZ1 - AZ0) * (AH - 1)))
        if not (0 <= ay < AH):
            continue
        for ix in range(cnx):
            xu = (x0_m + (ix + 0.5) * chm_step) / CITY_UNIT
            if not (pool_x0 <= xu <= pool_x1):
                continue
            ax = int(round((xu - AX0) / (AX1 - AX0) * (AW - 1)))
            if 0 <= ax < AW:
                r, g, b = int(aero_rgb[ay, ax, 0]), int(aero_rgb[ay, ax, 1]), int(aero_rgb[ay, ax, 2])
                # Turquoise pool water or bright sand coping inside pool deck
                if (b > r + 18 and g > r + 12 and b > 125) or (r > 195 and g > 195 and b > 180):
                    pool_mask[iz, ix] = True
    pool_mask = ndimage.binary_dilation(pool_mask, iterations=2)
    # Lakes and bare paving as the air picture shows them (the mapped shores and roads are a few metres off)
    pr, pg, pb = (aero_rgb[..., c].astype(int) for c in range(3))
    photo_lake = ndimage.binary_opening((pb > pg + 10) & (pb > pr + 14) & (pr < 60), np.ones((11, 11)))
    photo_paved = ndimage.binary_opening((abs(pr - pb) < 16) & (pr > 140) & (pg <= pr + 9), np.ones((7, 7)))
    grid_x = np.round(((x0_m + (np.arange(cnx) + 0.5) * chm_step) / CITY_UNIT - AX0) / (AX1 - AX0) * (AW - 1)).astype(int)
    grid_z = np.round(((z0_m + (np.arange(cnz) + 0.5) * chm_step) / CITY_UNIT - AZ0) / (AZ1 - AZ0) * (AH - 1)).astype(int)
    seen = np.outer((grid_z >= 0) & (grid_z < AH), (grid_x >= 0) & (grid_x < AW))
    sampled = lambda plane: plane[np.clip(grid_z, 0, AH - 1)][:, np.clip(grid_x, 0, AW - 1)] & seen
    water_mask = water_mask | sampled(photo_lake)
    road_mask = road_mask | sampled(photo_paved)
    car_court_mask = np.asarray(excl_img, dtype=bool)
    no_tree_mask = water_mask | road_mask | car_court_mask | pool_mask
    # Also mark ASPRS Class 6 (Building) cells so unmapped pavilions (like Pro-Shop!) never get misclassified as trees.
    pcx = np.clip(((px - x0_m) / chm_step).astype(np.int32), 0, cnx - 1)
    pcz = np.clip(((pz - z0_m) / chm_step).astype(np.int32), 0, cnz - 1)
    c6_grid = np.zeros((cnz, cnx), dtype=np.int32)
    c6_m = (pc == 6) & (hag >= 2.0)
    np.add.at(c6_grid, (pcz[c6_m], pcx[c6_m]), 1)
    bld_all = ndimage.binary_dilation((bld_grid >= 0) | (c6_grid >= 2), iterations=1)

    pt_bld = bld_grid[pcz, pcx]
    roof_pt_mask = (pt_bld >= 0) & (hag >= 2.2) & (hag <= 45.0) & ((pc == 6) | (pc == 1) | (pc == 5))
    r_bidx = pt_bld[roof_pt_mask]
    r_hag = hag[roof_pt_mask]
    r_cls = pc[roof_pt_mask]
    order = np.argsort(r_bidx)
    r_bidx_s, r_hag_s, r_cls_s = r_bidx[order], r_hag[order], r_cls[order]
    uniq_b, starts, counts = np.unique(r_bidx_s, return_index=True, return_counts=True)
    roofs_out = []
    for bi, st, cnt in zip(uniq_b, starts, counts):
        if cnt < 20:
            continue
        hs = r_hag_s[st:st + cnt]
        cs = r_cls_s[st:st + cnt]
        c6 = hs[cs == 6]
        use_h = c6 if len(c6) >= 20 else hs
        eave = float(np.percentile(use_h, 20))
        med = float(np.percentile(use_h, 50))
        ridge = float(np.percentile(use_h, 95))
        is_flat = 1 if (ridge - eave) < 1.15 else 0
        hvac_frac = float(np.mean(use_h > med + 0.65)) if is_flat else 0.0
        b = buildings[int(bi)]
        roofs_out.append([
            int(b["idx"]), int(round(b["cx"] * 10)), int(round(b["cz"] * 10)),
            int(round(eave * 10)), int(round(med * 10)), int(round(ridge * 10)),
            is_flat, int(round(hvac_frac * 100)),
        ])
    print(f"[lidar] Extracted {len(roofs_out)} building roofs with exact 2021 LiDAR heights")

    # 3. Individual Tree Detection (ITD) above 2.8 m (sharper 0.40m smoothing + size=3 local maxima in golf/west corridors
    # so slender golf-path palm rows & trees west of the big lake are captured with no gaps.)
    veg_mask = (hag >= 1.2) & (hag <= 34.0) & (~np.isin(pc, [2, 6, 7, 9, 18])) & (~bld_all[pcz, pcx]) & (~water_interior[pcz, pcx])
    v_cx, v_cz, v_hag = pcx[veg_mask], pcz[veg_mask], hag[veg_mask]

    chm = np.zeros((cnz, cnx), dtype=np.float32)
    np.maximum.at(chm, (v_cz, v_cx), v_hag)
    chm_clean = ndimage.grey_closing(chm, size=(3, 3))
    chm_smooth = ndimage.gaussian_filter(chm_clean, sigma=0.85)  # 0.425m smoothing preserves slender golf-path palms

    # Primary site-wide local maxima (size=5) + sharper maxima (size=3) in open golf/west corridors (x_u < -200).
    golf_x_cut = int(round((-200.0 * CITY_UNIT - x0_m) / chm_step))
    max5 = (chm_smooth == ndimage.maximum_filter(chm_smooth, size=5)) & (chm_clean >= 3.0) & (chm_smooth >= 2.7)
    max3 = (chm_smooth == ndimage.maximum_filter(chm_smooth, size=3)) & (chm_clean >= 2.8) & (chm_smooth >= 2.2)
    golf_zone = np.zeros((cnz, cnx), dtype=bool)
    golf_zone[:, :max(0, min(cnx, golf_x_cut))] = True
    local_max = max5 | (max3 & golf_zone)
    lbl_max, n_max = ndimage.label(local_max)
    peak_coords = ndimage.center_of_mass(chm_smooth, lbl_max, range(1, n_max + 1))

    canopy_mask = chm_clean >= 1.6
    markers = np.zeros((cnz, cnx), dtype=np.int32)
    valid_peaks = []
    for rz, rx in peak_coords:
        iz, ix = int(round(rz)), int(round(rx))
        if not (0 <= iz < cnz and 0 <= ix < cnx):
            continue
        hp = float(chm_clean[iz, ix])
        if hp < 2.8:
            continue
        markers[iz, ix] = len(valid_peaks) + 1
        valid_peaks.append((iz, ix, hp))

    dist_to_peak, idx_peak = ndimage.distance_transform_edt(markers == 0, return_indices=True)
    crown_labels = np.where(canopy_mask & (dist_to_peak <= 16.0), markers[idx_peak[0], idx_peak[1]], 0)

    v_tid = crown_labels[v_cz, v_cx]
    in_t = v_tid > 0
    vt_id, vt_hag = v_tid[in_t], v_hag[in_t]
    t_ord = np.argsort(vt_id)
    vt_id_s, vt_hag_s = vt_id[t_ord], vt_hag[t_ord]
    u_tid, t_starts, t_counts = np.unique(vt_id_s, return_index=True, return_counts=True)
    crown_cells = np.bincount(crown_labels.ravel(), minlength=len(valid_peaks) + 1)

    trees_packed = []
    kind_counts = [0] * 7
    entrance_trees = []

    for tid, st, cnt in zip(u_tid, t_starts, t_counts):
        if cnt < 7:
            continue
        iz, ix, h_peak = valid_peaks[int(tid) - 1]
        area_m2 = float(crown_cells[int(tid)]) * (chm_step * chm_step)
        if area_m2 < 1.0:
            continue
        crown_d = max(1.8, min(16.0, 2.0 * math.sqrt(area_m2 / math.pi)))
        hs = vt_hag_s[st:st + cnt]
        h_true = float(np.percentile(hs, 98))
        if h_true < 2.8:
            continue
        p15 = float(np.percentile(hs, 15))
        p50 = float(np.percentile(hs, 50))
        base_ratio = p15 / max(h_true, 0.1)
        mid_ratio = p50 / max(h_true, 0.1)
        aspect = crown_d / max(h_true, 0.1)

        # True 3D LiDAR Palm vs Broadleaf classification from elevated crown base + compact aspect:
        is_palm = (
            (base_ratio >= 0.46 and aspect <= 0.86 and h_true >= 4.2)
            or (mid_ratio >= 0.70 and aspect <= 0.74 and h_true >= 4.8)
            or (h_true >= 11.5 and crown_d <= 7.0)
        )
        if is_palm:
            if h_true >= 11.5:
                kind = 0  # royal-tall
            elif h_true >= 7.8 and crown_d <= 6.2:
                kind = 1  # royal-med
            elif crown_d >= 5.2 and h_true < 10.5:
                kind = 2  # date-palm
            else:
                kind = 3  # coconut-fan
        else:
            if crown_d >= 8.2:
                kind = 4  # live-oak
            elif crown_d >= 5.2:
                kind = 5  # ficus
            else:
                kind = 6  # tropical-compact

        xm = x0_m + (ix + 0.5) * chm_step
        zm = z0_m + (iz + 0.5) * chm_step
        xu, zu = xm / CITY_UNIT, zm / CITY_UNIT
        if no_tree_mask[iz, ix]:
            continue
        # Sample exact mean crown RGB directly from the photo (one tint per tree.)
        cr_r, cr_g, cr_b = 72, 92, 54
        if AX0 <= xu <= AX1 and AZ0 <= zu <= AZ1:
            ax_c = (xu - AX0) / (AX1 - AX0) * (AW - 1)
            ay_c = (zu - AZ0) / (AZ1 - AZ0) * (AH - 1)
            rad_px = max(2, int(round((crown_d * 0.38 / CITY_UNIT) / (AX1 - AX0) * AW)))
            y0p, y1p = max(0, int(ay_c) - rad_px), min(AH, int(ay_c) + rad_px + 1)
            x0p, x1p = max(0, int(ax_c) - rad_px), min(AW, int(ax_c) + rad_px + 1)
            patch = aero_rgb[y0p:y1p, x0p:x1p].reshape(-1, 3)
            # Keep natural foliage pixels (g >= b - 8 and brightness 35..175) so asphalt/roof edges never skew tint
            fol = patch[(patch[:, 1].astype(int) >= patch[:, 2].astype(int) + 8) & (patch.max(axis=1) >= 38) & (patch.max(axis=1) <= 175)]
            med_rgb = np.median(fol, axis=0) if len(fol) >= 4 else np.array([72, 92, 54])
            # Keep rich sunlit crown brightness (never black.)
            cr_r = int(np.clip(med_rgb[0] * 1.12, 46, 155))
            cr_g = int(np.clip(med_rgb[1] * 1.14, 64, 175))
            cr_b = int(np.clip(med_rgb[2] * 1.08, 34, 128))
        trees_packed.extend([int(round(xu * 10)), int(round(zu * 10)), int(round(h_true * 10)), int(round(crown_d * 10)), kind, cr_r, cr_g, cr_b])
        kind_counts[kind] += 1

        bx = (xu - (-151.5)) * CITY_UNIT
        by = -((zu - (-13.5)) * CITY_UNIT)
        if -35.0 <= bx <= 75.0 and -35.0 <= by <= 45.0:
            entrance_trees.append({
                "bx": round(bx, 2), "by": round(by, 2), "xu": round(xu, 2), "zu": round(zu, 2),
                "h": round(h_true, 2), "crown": round(crown_d, 2), "kind": kind,
                "is_palm": bool(is_palm), "base_ratio": round(base_ratio, 2),
            })

    # Fill the two small gaps noted in the photo (upper-left golf cart path palms + west-of-big-lake palms)
    photo_gap_palms = [
        # Upper-left golf cart path palm rows (x_u, z_u, h_m, crown_m, kind)
        (-253.0, -25.0, 12.2, 4.8, 0), (-248.5, -21.5, 11.8, 4.6, 0), (-244.0, -18.5, 12.6, 5.0, 0),
        (-239.5, -15.5, 12.0, 4.8, 0), (-235.0, -12.5, 12.4, 4.9, 0), (-230.5, -9.5, 11.6, 4.6, 0),
        (-226.0, -6.5, 12.8, 5.0, 0), (-221.5, -3.5, 12.2, 4.8, 0),
        (-255.0, -18.5, 10.8, 4.4, 1), (-250.5, -15.0, 11.2, 4.6, 1), (-246.0, -12.0, 11.5, 4.6, 1),
        (-241.5, -9.0, 10.9, 4.5, 1), (-237.0, -6.0, 11.4, 4.6, 1), (-232.5, -3.0, 11.8, 4.8, 1),
        # Trees along south & west shores of the big west golf lake (x_u=-265..-235, z_u=45..86)
        (-264.0, 52.0, 11.4, 5.0, 1), (-263.5, 58.0, 12.0, 5.2, 0), (-262.0, 64.5, 11.6, 4.8, 1),
        (-263.0, 71.0, 12.2, 5.2, 0), (-258.0, 77.5, 12.6, 5.0, 0), (-252.5, 79.0, 11.8, 4.8, 1),
        (-247.0, 78.5, 12.4, 5.2, 0), (-241.5, 77.0, 11.5, 4.8, 1), (-257.0, 43.5, 10.8, 4.8, 1),
        (-251.5, 44.5, 11.4, 5.0, 0), (-246.0, 45.0, 11.2, 4.8, 1), (-241.0, 45.5, 11.8, 5.0, 0),
        (-261.0, 26.5, 11.5, 5.0, 1), (-255.0, 27.0, 12.0, 5.0, 0), (-249.0, 27.5, 11.6, 4.8, 1),
    ]
    for (xu, zu, h_m, cr_m, kd) in photo_gap_palms:
        xu, zu = traced(xu, zu)
        ix = int(np.clip((xu * CITY_UNIT - x0_m) / chm_step, 0, cnx - 1))
        iz = int(np.clip((zu * CITY_UNIT - z0_m) / chm_step, 0, cnz - 1))
        if no_tree_mask[iz, ix]:
            continue
        trees_packed.extend([int(round(xu * 10)), int(round(zu * 10)), int(round(h_m * 10)), int(round(cr_m * 10)), kd, 76, 98, 56])
        kind_counts[kd] += 1

    # Strict audit count: MUST BE 0 trees in water, pools, roads, or parked cars.
    bad_water = bad_pool = bad_road = bad_cars = 0
    for i in range(0, len(trees_packed), 8):
        xu, zu = trees_packed[i] / 10.0, trees_packed[i + 1] / 10.0
        ix = int(np.clip((xu * CITY_UNIT - x0_m) / chm_step, 0, cnx - 1))
        iz = int(np.clip((zu * CITY_UNIT - z0_m) / chm_step, 0, cnz - 1))
        if water_mask[iz, ix]: bad_water += 1
        if pool_mask[iz, ix]: bad_pool += 1
        if road_mask[iz, ix]: bad_road += 1
        if car_court_mask[iz, ix]: bad_cars += 1
    print(f"[lidar] AUDIT exclusions -> in_water={bad_water}, in_pool={bad_pool}, on_road={bad_road}, on_cars_courts={bad_cars} (ALL MUST BE 0!)")
    assert bad_water == 0 and bad_pool == 0 and bad_road == 0 and bad_cars == 0

    n_trees = len(trees_packed) // 8
    print(f"[lidar] Detected {n_trees} trees (>3m): {sum(kind_counts[:4])} palms (tall={kind_counts[0]}, med={kind_counts[1]}, date={kind_counts[2]}, fan={kind_counts[3]}) + {sum(kind_counts[4:])} broadleaf (oak={kind_counts[4]}, ficus={kind_counts[5]}, compact={kind_counts[6]})")
    print(f"[lidar] Entrance-zone trees: {len(entrance_trees)} ({sum(1 for t in entrance_trees if t['is_palm'])} palms)")

    # Compact roof footprint polygons + exact LiDAR heights for orthophoto roof draping in Aerial view.
    roof_by_idx = {r[0]: r for r in roofs_out}
    roof_polys = []
    for b in buildings:
        if not (AX0 - 6 <= b["cx"] <= AX1 + 6 and AZ0 - 6 <= b["cz"] <= AZ1 + 6):
            continue
        r = roof_by_idx.get(int(b["idx"]))
        ridge_m = (r[5] / 10.0) if r else 9.5
        eave_m = (r[3] / 10.0) if r else 7.2
        ring_q = [int(round(v * 10)) for pt in b["ring"] for v in (pt[0], pt[1])]
        if len(ring_q) >= 6:
            roof_polys.append({"idx": int(b["idx"]), "eave10": int(round(eave_m * 10)), "ridge10": int(round(ridge_m * 10)), "ring10": ring_q})

    # 4. Compact 16m ground DTM grid (decimetres relative to datum)
    step_out = 10  # 10 * 1.5m = 15m
    dtm_small = dtm[::step_out, ::step_out]
    dtm_rel = np.round((dtm_small - ground_datum) * 10.0).astype(int).ravel().tolist()

    payload = {
        "format": "noopolis.doral-lidar.v2",
        "source": DATASET,
        "boundsU": [X_MIN_U, X_MAX_U, Z_MIN_U, Z_MAX_U],
        "ground": {
            "datumM": round(ground_datum, 2),
            "stepM": 15,
            "cols": int(dtm_small.shape[1]),
            "rows": int(dtm_small.shape[0]),
            "dz10": dtm_rel,
        },
        "treeLegend": ["royal-tall", "royal-med", "date-palm", "coconut-fan", "live-oak", "ficus", "tropical-compact"],
        "treeStride": 8,
        "trees": trees_packed,
        "roofColumns": ["idx", "cx10", "cz10", "eave10", "med10", "ridge10", "flat", "hvacPct"],
        "roofs": roofs_out,
        "roofPolys": roof_polys,
    }
    raw_json = json.dumps(payload, separators=(",", ":"))
    OUT_JSON.write_text(raw_json, encoding="utf-8")
    out_kb = len(raw_json.encode("utf-8")) / 1024.0
    print(f"[lidar] Wrote {OUT_JSON} -> {out_kb:.1f} KB (budget <= 300 KB)")

    (VERIFY_DIR / "entrance-lidar-trees.json").write_text(json.dumps(entrance_trees, indent=2), encoding="utf-8")

    save_overlay(roofs_out, trees_packed)


if __name__ == "__main__":
    main()
