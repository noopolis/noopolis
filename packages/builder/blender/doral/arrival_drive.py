"""Arrival drive for Doral."""
import bmesh
import math
import arrival_photo_surfaces as surfaces
from mathutils import Euler, Matrix, Vector


def add_box(bm, cx, cy, cz, sx, sy, sz, mat_idx, uv_layer, rotz=0.0, roty=0.0, pitch_x=0.0, uv_sc=0.25):
    m = (
        Matrix.Translation((cx, cy, cz))
        @ Euler((pitch_x, roty, rotz), "XYZ").to_matrix().to_4x4()
        @ Matrix.Diagonal((sx, sy, sz, 1.0))
    )
    ret = bmesh.ops.create_cube(bm, size=1.0, matrix=m)
    vset = set(ret["verts"])
    for f in bm.faces:
        if all(v in vset for v in f.verts):
            f.material_index = mat_idx
            for lp in f.loops:
                c = lp.vert.co
                lp[uv_layer].uv = ((c.x + c.y) * uv_sc, c.z * uv_sc)


def catmull_rom(pts, segs_per_span=4):
    """Smooth C1 spline through solved resection control points."""
    out = []
    n = len(pts)
    for i in range(n - 1):
        p0 = pts[max(0, i - 1)]
        p1 = pts[i]
        p2 = pts[i + 1]
        p3 = pts[min(n - 1, i + 2)]
        for s in range(segs_per_span):
            t = s / float(segs_per_span)
            t2, t3 = t * t, t * t * t
            x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3)
            y = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)
            out.append((x, y))
    out.append(pts[-1])
    return out


KERB_TOP = 0.405  # 13.7 cm above the road at z=0.268
ROAD_Z = 0.268


def lawn_height(bm):
    """Height of the lawn (material 12) under any point, so grass and mulch lie on its slope up to the kerb."""
    from mathutils.bvhtree import BVHTree
    faces = [f for f in bm.faces if f.material_index == 12]
    verts = [v.co.copy() for f in faces for v in f.verts]
    polys, at = [], 0
    for f in faces:
        polys.append(tuple(range(at, at + len(f.verts))))
        at += len(f.verts)
    tree = BVHTree.FromPolygons(verts, polys)

    def z_at(x, y, fallback=0.302):
        hit = tree.ray_cast(Vector((x, y, 2.0)), Vector((0.0, 0.0, -1.0)))[0]
        return hit.z if hit else fallback
    return z_at


def add_curved_approach_road_and_turf(bm, uv_layer, resection, rng, lod="near"):
    """Items 1, 5 & 6: Exact solved kerb curve, 2-row rough grey stone band, high-relief stamped concrete road,
    bounded left Bermuda lawn island (ZERO spillover onto road!), and 16.5k real 3D grass blades (<12 m)."""
    # Monotonic solved kerb curve from foreground-left around the lawn nose (strictly never folds back over the road.)
    raw_k = [(56.0, -5.2)] + [tuple(p) for p in resection["kerb_curve"]]
    dense = catmull_rom(raw_k, segs_per_span=3)
    # The curve doubles back for a few centimetres where the long first span meets the solved points: drop those.
    kept = [dense[0]]
    for p in dense[1:]:
        if math.dist(kept[-1], p) > 0.2:
            kept.append(p)
    dense = kept
    # The solved curve is the lawn edge at z=0.31. The upright kerb lifts that edge to KERB_TOP, so each point
    # slides along its own camera ray and stays on the same pixel of the photo.
    cam = resection["camera_bl"]
    slide = (cam["z"] - KERB_TOP) / (cam["z"] - 0.31)
    dense = [(cam["x"] + (x - cam["x"]) * slide, cam["y"] + (y - cam["y"]) * slide) for x, y in dense]

    # Interior anchor inside the left lawn island so the lawn fans cleanly INSIDE the kerb curve with no road overlap.
    island_ctr = (28.0, -9.2)
    kerb_in, kerb_n, curve_dist = [], [], [0.0]
    for i, (kx, ky) in enumerate(dense):
        if i > 0:
            curve_dist.append(curve_dist[-1] + math.hypot(kx - dense[i - 1][0], ky - dense[i - 1][1]))
        tx, ty = (dense[i + 1][0] - kx, dense[i + 1][1] - ky) if i < len(dense) - 1 else (kx - dense[i - 1][0], ky - dense[i - 1][1])
        tl = max(1e-4, math.hypot(tx, ty))
        # Curve runs from (56,-5.2) -> (38.4,3.4) -> (26.5,5.0): RIGHT normal (ty/tl, -tx/tl) points ROAD-SIDE (+X/+Y).
        nx, ny = ty / tl, -tx / tl
        kerb_in.append((kx, ky))
        kerb_n.append((nx, ny))

    def quad_world(p0, p1, p2, p3, z0, z1, mat_idx, uv_sc=0.16):
        vs = [
            bm.verts.new((p0[0], p0[1], z0)),
            bm.verts.new((p1[0], p1[1], z0)),
            bm.verts.new((p2[0], p2[1], z1)),
            bm.verts.new((p3[0], p3[1], z1)),
        ]
        f = bm.faces.new(vs)
        f.material_index = mat_idx
        for lp in f.loops:
            lp[uv_layer].uv = (lp.vert.co.x * uv_sc, lp.vert.co.y * uv_sc)

    # 1. Wide continuous high-relief stamped-concrete approach road (uv_sc=0.28 -> 30-60cm irregular stones.)
    quad_world((-14.0, -32.0), (-14.0, 24.0), (60.0, 24.0), (60.0, -32.0), 0.268, 0.268, 10, uv_sc=1 / surfaces.ROAD_TILE)

    # 2. Left foreground Bermuda lawn cleanly bounded strictly INSIDE the kerb curve (fan to interior + far-left strip.)
    v_ctr = bm.verts.new((island_ctr[0], island_ctr[1], 0.300))
    for i in range(len(dense) - 1):
        # Strictly interior lawn triangle (never crosses outside kerb_in onto the stamped-concrete road.)
        v0 = bm.verts.new((kerb_in[i][0], kerb_in[i][1], KERB_TOP - 0.012))
        v1 = bm.verts.new((kerb_in[i + 1][0], kerb_in[i + 1][1], KERB_TOP - 0.012))
        ft = bm.faces.new((v_ctr, v0, v1))
        ft.material_index = 12
        for lp in ft.loops:
            lp[uv_layer].uv = (lp.vert.co.x * 0.18, lp.vert.co.y * 0.18)
    surfaces.kerb_stones(bm, uv_layer, kerb_in, kerb_n, KERB_TOP, ROAD_Z, rng, 21, 6, 11)
    # Close the left-back lawn edge cleanly behind the foreground trees (y <= -5.2 on camera-left side only.)
    quad_world((28.0, -14.0), (56.0, -14.0), (56.0, -5.2), (28.0, -9.2), 0.300, 0.300, 12, uv_sc=0.18)
    quad_world((19.5, -10.2), (28.0, -9.2), (kerb_in[-1][0], kerb_in[-1][1]), (22.0, -2.0), 0.300, 0.300, 12, uv_sc=0.18)

    # Right-side concrete kerb + green Bermuda lawn strip from solved resection["right_kerb"].
    r_pts = [tuple(p) for p in resection["right_kerb"]]
    (ax, ay), (bx, by) = r_pts[-2:]
    more = 0.6 / math.dist((ax, ay), (bx, by))  # past the edge of the photo
    r_pts[-1] = (bx + (bx - ax) * more, by + (by - ay) * more)
    r_dist = [0.0]
    for i in range(1, len(r_pts)):
        r_dist.append(r_dist[-1] + math.hypot(r_pts[i][0] - r_pts[i - 1][0], r_pts[i][1] - r_pts[i - 1][1]))
    # Right kerb goes from (10,11) -> (43,10) (+X direction); left normal (-ty, tx) points +Y (Pro-Shop lawn side).
    # Neighbouring lengths share one normal at their joint, so the lawn has no gap and no overlap there.
    r_n = []
    for i in range(len(r_pts)):
        a, b = r_pts[max(0, i - 1)], r_pts[min(len(r_pts) - 1, i + 1)]
        tl = max(1e-4, math.dist(a, b))
        r_n.append((-(b[1] - a[1]) / tl, (b[0] - a[0]) / tl))
    for i in range(len(r_pts) - 1):
        (k0, k1), (g0, g1) = ([(r_pts[j][0] + r_n[j][0] * w, r_pts[j][1] + r_n[j][1] * w) for j in (i, i + 1)] for w in (0.36, 28.0))
        quad_world(k0, k1, g1, g0, KERB_TOP - 0.012, 0.305, 12, uv_sc=0.18)

    edge = [(p[0] + n[0] * 0.36, p[1] + n[1] * 0.36) for p, n in zip(r_pts, r_n)]
    surfaces.poured_kerb(bm, uv_layer, edge, [(-n[0], -n[1]) for n in r_n], KERB_TOP, ROAD_Z, 21, 6)
    # The one long expansion joint of the drive, read from the photo.
    joint = [(49.04, 3.94), (50.19, 3.69), (51.47, 3.00), (53.4, 1.95), (56.4, 0.35)]
    for (x0, y0), (x1, y1) in zip(joint, joint[1:]):
        nx, ny = -(y1 - y0), x1 - x0
        k = 0.006 / math.hypot(nx, ny)
        quad_world((x0 - nx * k, y0 - ny * k), (x1 - nx * k, y1 - ny * k), (x1 + nx * k, y1 + ny * k), (x0 + nx * k, y0 + ny * k), ROAD_Z + 0.004, ROAD_Z + 0.004, 6)


def add_clipped_flat_top_hedge(bm, uv_layer, resection, rng, lod="near"):
    """ONE continuous clipped, dark, dense flat-topped resort hedge along exact solved resection['hedge_pts']."""
    pts = [tuple(p) for p in resection["hedge_pts"]]
    dense = catmull_rom(pts, segs_per_span=5)
    profile = [(-0.56, 0.30), (-0.54, 0.90), (-0.42, 1.06), (0.42, 1.06), (0.54, 0.90), (0.56, 0.30)]
    rings, dists = [], [0.0]
    for i, (hx, hy) in enumerate(dense):
        if i > 0:
            dists.append(dists[-1] + math.hypot(hx - dense[i - 1][0], hy - dense[i - 1][1]))
        tx, ty = (dense[i + 1][0] - hx, dense[i + 1][1] - hy) if i < len(dense) - 1 else (hx - dense[i - 1][0], hy - dense[i - 1][1])
        tl = max(1e-4, math.hypot(tx, ty))
        nx, ny = -ty / tl, tx / tl
        end_t = min(i, len(dense) - 1 - i)
        scale_end = 0.65 if end_t == 0 else (0.90 if end_t == 1 else 1.0)
        ring = []
        for (pw, pz) in profile:
            jit = rng.uniform(-0.016, 0.016)
            z_adj = 0.30 + (pz - 0.30) * scale_end + rng.uniform(-0.012, 0.012)
            ring.append(bm.verts.new((hx + nx * (pw * scale_end + jit), hy + ny * (pw * scale_end + jit), z_adj)))
        rings.append(ring)

    for i in range(len(rings) - 1):
        for k in range(len(profile) - 1):
            f = bm.faces.new((rings[i][k], rings[i + 1][k], rings[i + 1][k + 1], rings[i][k + 1]))
            f.material_index = 3
            u0, u1 = dists[i] * 0.62, dists[i + 1] * 0.62
            f.loops[0][uv_layer].uv = (u0, k * 0.24); f.loops[1][uv_layer].uv = (u1, k * 0.24)
            f.loops[2][uv_layer].uv = (u1, (k + 1) * 0.24); f.loops[3][uv_layer].uv = (u0, (k + 1) * 0.24)
    for cap_ring in (rings[0], list(reversed(rings[-1]))):
        fc = bm.faces.new(cap_ring)
        fc.material_index = 3
        for lp in fc.loops:
            lp[uv_layer].uv = ((lp.vert.co.x + lp.vert.co.y) * 0.65, lp.vert.co.z * 0.65)

    n_leaves = 4600 if lod == "near" else (1400 if lod == "mid" else 240)
    for _ in range(n_leaves):
        idx = rng.randint(0, len(dense) - 2)
        u = rng.random()
        hx = dense[idx][0] * (1 - u) + dense[idx + 1][0] * u
        hy = dense[idx][1] * (1 - u) + dense[idx + 1][1] * u
        tx, ty = dense[idx + 1][0] - dense[idx][0], dense[idx + 1][1] - dense[idx][1]
        tl = max(1e-4, math.hypot(tx, ty))
        nx, ny = -ty / tl, tx / tl
        if rng.random() < 0.45:
            pw, pz = rng.uniform(-0.48, 0.48), rng.uniform(1.00, 1.09)
        else:
            pw, pz = -rng.uniform(0.48, 0.60), rng.uniform(0.34, 1.02)
        cx, cy, cz = hx + nx * pw, hy + ny * pw, pz
        sz = rng.uniform(0.024, 0.044)
        a = rng.uniform(0, math.tau)
        ca, sa = math.cos(a), math.sin(a)
        f = bm.faces.new((
            bm.verts.new((cx, cy, cz)),
            bm.verts.new((cx + ca * sz, cy + sa * sz, cz + rng.uniform(-0.5, 0.5) * sz)),
            bm.verts.new((cx - sa * sz * 0.7, cy + ca * sz * 0.7, cz + sz * 0.65)),
        ))
        f.material_index = 13
