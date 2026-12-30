"""Welcome planting for Doral."""
import bmesh
import bpy
import math
import random
from mathutils import Euler, Matrix, Vector
from welcome_paving import assign_box_uvs, make_boxwood_core_mat, make_mat


def add_curved_leaf(bm, center, size_w, size_l, tilt, yaw, mat_idx, curl=0.22, roll=0.0):
    """Add a small cupped botanical leaf or bract with V-folded midrib and gentle drooping tip."""
    rot = Euler((tilt, roll, yaw), "XYZ").to_matrix()
    # 5-vert tapered ovate leaf with lifted side margins (real botanical cup, never a flat diamond.)
    p0 = Vector((0.0, 0.0, 0.0))
    p1 = Vector((-size_w * 0.50, size_l * 0.42, size_w * 0.16))
    p2 = Vector((0.0, size_l * 0.50, -size_l * 0.03))
    p3 = Vector((size_w * 0.50, size_l * 0.42, size_w * 0.16))
    p4 = Vector((0.0, size_l, -size_l * curl))
    v0, v1, v2, v3, v4 = [bm.verts.new(center + rot @ p) for p in (p0, p1, p2, p3, p4)]
    for tri in ((v0, v1, v4, v2), (v0, v2, v4, v3)):
        f = bm.faces.new(tri)
        f.material_index = mat_idx


def _eval_spline(pts, t):
    """Evaluate Catmull-Rom / linear piecewise smooth 2D polyline at t in [0, 1]."""
    n = len(pts) - 1
    u = max(0.0, min(0.9999, t)) * n
    i = int(u)
    f = u - i
    p0 = pts[max(0, i - 1)]
    p1 = pts[i]
    p2 = pts[min(n, i + 1)]
    p3 = pts[min(n, i + 2)]
    f2, f3 = f * f, f * f * f
    x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * f + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * f2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * f3)
    y = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * f + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * f2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * f3)
    return (x, y)


def build_box_hedges(col, density=1.0):
    """Build knee-high boxwood hedges in curved sweeping rows with soft rounded tops and single edge leaves."""
    core_mat = make_boxwood_core_mat()
    leaf_dark = make_mat("Boxwood_Leaf_Dark", (0.014, 0.025, 0.009), roughness=0.86)
    leaf_mid = make_mat("Boxwood_Leaf_Mid", (0.045, 0.068, 0.024), roughness=0.80)
    leaf_tip = make_mat("Boxwood_Leaf_Sun", (0.140, 0.185, 0.068), roughness=0.72)

    # Smooth curved parterre rows matching the photo: knee-high (0.50-0.72m) leaving pale travertine & red steps visible.
    curves = [
        # Row 1: continuous gently curving knee-high front border directly behind flowerbed
        ([(-8.2, 2.52), (-4.5, 2.38), (-1.2, 2.42), (1.8, 2.40), (5.0, 2.36), (8.2, 2.50)], 0.62, 0.50, 28),
        # Row 2 left: curved parterre behind & left of G20 sign
        ([(-7.8, 4.55), (-5.8, 4.30), (-3.8, 4.38), (-2.7, 4.65)], 0.72, 0.64, 14),
        # Row 2 right: iconic curved S-parterre right behind host, leaving pale travertine path & red steps cleanly visible.
        ([(1.15, 5.05), (2.25, 4.55), (3.65, 4.48), (5.10, 4.82), (6.75, 5.10), (8.20, 5.20)], 0.72, 0.64, 22),
        # Row 2 inner curved terrace return beside fountain
        ([(0.85, 6.05), (1.85, 5.75), (3.15, 5.85), (4.55, 6.18)], 0.66, 0.70, 14),
        # Row 3 rear curved hedges flanking the red steps
        ([(-7.8, 6.60), (-5.8, 6.42), (-3.9, 6.60)], 0.70, 0.72, 12),
        ([(4.2, 6.65), (6.0, 6.45), (8.0, 6.68)], 0.70, 0.74, 12),
    ]

    # Soft rounded pillow cross-section profile (broad gentle convex dome top, no sharp brick corners.)
    profile = [
        (-0.48, 0.00), (-0.50, 0.36), (-0.47, 0.64), (-0.36, 0.86), (-0.18, 0.97),
        (0.00, 1.00), (0.18, 0.97), (0.36, 0.86), (0.47, 0.64), (0.50, 0.36), (0.48, 0.00),
    ]

    bm = bmesh.new()
    rng = random.Random(108)
    for (pts, width, height, segs) in curves:
        samples = [_eval_spline(pts, i / float(segs)) for i in range(segs + 1)]
        rings = []
        tangents = []
        normals_2d = []
        arc_len = 0.0
        for i in range(segs + 1):
            p = samples[i]
            p_prev = samples[max(0, i - 1)]
            p_next = samples[min(segs, i + 1)]
            tx, ty = p_next[0] - p_prev[0], p_next[1] - p_prev[1]
            tlen = max(1e-5, math.hypot(tx, ty))
            tx, ty = tx / tlen, ty / tlen
            nx, ny = -ty, tx
            tangents.append((tx, ty))
            normals_2d.append((nx, ny))
            if i > 0:
                arc_len += math.hypot(p[0] - samples[i - 1][0], p[1] - samples[i - 1][1])
            # Gentle rounded ends at start/end caps
            end_scale = 0.82 if (i == 0 or i == segs) else 1.0
            ring = []
            for (pu, pv) in profile:
                # Subtle 1.8cm natural hand-sheared foliage undulation
                wob = 0.018 * math.sin(i * 1.7 + pu * 4.5) * pv
                px = p[0] + nx * (pu * width * end_scale + wob)
                py = p[1] + ny * (pu * width * end_scale + wob)
                pz = pv * height * (0.94 + 0.06 * end_scale) + wob * 0.6
                ring.append(bm.verts.new((px, py, max(0.0, pz))))
            rings.append(ring)

        # Loft smooth curved hedge shell + close rounded end caps
        for i in range(segs):
            r0, r1 = rings[i], rings[i + 1]
            for j in range(len(profile) - 1):
                f = bm.faces.new((r0[j], r1[j], r1[j + 1], r0[j + 1]))
                f.material_index = 0
                f.smooth = True
        for end_ring, rev in ((rings[0], True), (rings[-1], False)):
            verts = list(reversed(end_ring)) if rev else list(end_ring)
            f = bm.faces.new(verts)
            f.material_index = 0

        # Dense single tiny 1.8-2.8cm oval boxwood leaves carpeting the rounded top, front face, and silhouette edges.
        n_leaves = int(arc_len * (width + height * 1.4) * 580 * density)
        for _ in range(n_leaves):
            t = rng.random()
            idx = min(segs - 1, int(t * segs))
            frac = t * segs - idx
            cx = samples[idx][0] * (1 - frac) + samples[idx + 1][0] * frac
            cy = samples[idx][1] * (1 - frac) + samples[idx + 1][1] * frac
            nx, ny = normals_2d[idx]
            # Bias 60% of leaves onto the rounded shoulder & top silhouette edges so organic single edge leaves break the roofline.
            pick = rng.random()
            if pick < 0.48:
                # Rounded top crown & upper silhouette edge (sprouting 1.5-4.2cm organically past the rounded top.)
                u = rng.uniform(-0.48, 0.48)
                v = 0.80 + 0.20 * math.cos(u * math.pi)
                out_bias = 0.036
                z_sprout = rng.uniform(0.005, 0.044)
            elif pick < 0.80:
                # Front face & front-top rounded shoulder facing camera (-Y)
                u = -0.49 if ny < 0 else 0.49
                v = rng.uniform(0.10, 0.95)
                out_bias = 0.034
                z_sprout = rng.uniform(-0.008, 0.026)
            else:
                # Opposite shoulder & side edge catching rim light
                u = 0.49 if ny < 0 else -0.49
                v = rng.uniform(0.35, 0.96)
                out_bias = 0.032
                z_sprout = rng.uniform(-0.005, 0.032)
            lx = cx + nx * (u * width + (out_bias if u > 0 else -out_bias) * rng.random())
            ly = cy + ny * (u * width + (out_bias if u > 0 else -out_bias) * rng.random())
            lz = v * height + z_sprout
            r = rng.random() + v * 0.45
            m_idx = 3 if r > 1.02 else (2 if r > 0.56 else 1)
            lw = rng.uniform(0.015, 0.024)
            ll = rng.uniform(0.022, 0.034)
            # Single 4-vert oval leaf for compact high-density edge canopy
            rot = Euler((rng.uniform(-0.45, 1.35), rng.uniform(-0.3, 0.3), rng.uniform(0, math.tau)), "XYZ").to_matrix()
            pts_l = [
                Vector((0.0, 0.0, 0.0)),
                Vector((-lw * 0.5, ll * 0.45, ll * 0.08)),
                Vector((0.0, ll, -ll * 0.08)),
                Vector((lw * 0.5, ll * 0.45, ll * 0.08)),
            ]
            f = bm.faces.new([bm.verts.new(Vector((lx, ly, lz)) + rot @ p) for p in pts_l])
            f.material_index = m_idx

    bm.normal_update()
    assign_box_uvs(bm, scale=2.4)
    me = bpy.data.meshes.new("Welcome_BoxHedges")
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new("Welcome_BoxHedges", me)
    for m in (core_mat, leaf_dark, leaf_mid, leaf_tip):
        obj.data.materials.append(m)
    col.objects.link(obj)


def add_poinsettia_plant(bm, center, radius, bract_mat, center_mat, leaf_mat, rng):
    """Build a lush 15-25cm poinsettia bush (soft full broad-ovate bracts + dark foliage leaves underneath, NO flat spiky stars)."""
    base_yaw = rng.uniform(0, math.tau)
    # 7 lush dark-green poinsettia leaves forming a full leafy base directly beneath the bracts
    for i in range(7):
        yaw = base_yaw + 0.35 + (i / 7.0) * math.tau + rng.uniform(-0.22, 0.22)
        z_off = -0.020 - rng.uniform(0.0, 0.055)
        add_curved_leaf(bm, center + Vector((0, 0, z_off)), radius * 0.58, radius * 0.92, rng.uniform(0.22, 0.65), yaw, leaf_mat, curl=0.28)

    # 7 full soft oval-pointed outer bracts (broad soft leaf shape w=0.56*len, natural domed cup, NEVER spiky triangles)
    cam_tilt = Euler((rng.uniform(0.16, 0.42), rng.uniform(-0.20, 0.20), 0.0), "XYZ").to_matrix()
    for i in range(7):
        yaw = base_yaw + (i / 7.0) * math.tau + rng.uniform(-0.18, 0.18)
        sz = radius * rng.uniform(0.84, 1.08)
        w = sz * 0.56
        rot = cam_tilt @ Euler((rng.uniform(0.06, 0.30), rng.uniform(-0.14, 0.14), yaw), "XYZ").to_matrix()
        pts = [
            Vector((0.0, 0.0, 0.0)),
            Vector((-w * 0.52, sz * 0.44, w * 0.16)),
            Vector((0.0, sz * 0.52, -sz * 0.03)),
            Vector((w * 0.52, sz * 0.44, w * 0.16)),
            Vector((0.0, sz, -sz * 0.22)),
        ]
        v = [bm.verts.new(center + rot @ p) for p in pts]
        for tri in ((v[0], v[1], v[4], v[2]), (v[0], v[2], v[4], v[3])):
            f = bm.faces.new(tri)
            f.material_index = bract_mat

    # 5 softer cupped inner bracts around center
    for i in range(5):
        yaw = base_yaw + 0.52 + (i / 5.0) * math.tau + rng.uniform(-0.15, 0.15)
        sz = radius * rng.uniform(0.50, 0.66)
        w = sz * 0.54
        rot = cam_tilt @ Euler((rng.uniform(-0.26, -0.06), 0.0, yaw), "XYZ").to_matrix()
        pts = [
            Vector((0.0, 0.0, 0.009)),
            Vector((-w * 0.50, sz * 0.46, 0.015)),
            Vector((0.0, sz, -sz * 0.06)),
            Vector((w * 0.50, sz * 0.46, 0.015)),
        ]
        f = bm.faces.new([bm.verts.new(center + rot @ p) for p in pts])
        f.material_index = bract_mat

    # Tiny golden-green cyathia bud cluster
    for k in range(3):
        a = k * 2.09 + base_yaw
        bc = center + cam_tilt @ Vector((0.006 * math.cos(a), 0.006 * math.sin(a), 0.015))
        m = Matrix.Translation(bc) @ Matrix.Scale(0.006, 4)
        ret = bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1.0, matrix=m)
        vset = set(ret["verts"])
        for f in bm.faces:
            if all(vv in vset for vv in f.verts):
                f.material_index = center_mat


def add_small_pansy(bm, center, radius, petal_mat, eye_mat, rng):
    """Build a true 4-6cm (radius 2-3cm) 5-petal cupped garden pansy blossom perched on upright leafy shoots."""
    cam_tilt = Euler((rng.uniform(0.36, 0.85), rng.uniform(-0.35, 0.35), rng.uniform(-0.35, 0.35)), "XYZ").to_matrix()
    petal_angles = (-2.45, -0.70, -1.55, 0.15, 1.55)
    for idx, ang in enumerate(petal_angles):
        sz = radius * (1.12 if idx == 4 else rng.uniform(0.86, 1.04))
        w = sz * (1.12 if idx == 4 else 0.96)
        cup = -0.20 if idx < 2 else 0.08
        rot = cam_tilt @ Euler((cup, 0.0, ang), "XYZ").to_matrix()
        pts = [
            Vector((0.0, 0.0, 0.0)),
            Vector((-w * 0.54, sz * 0.52, sz * 0.15)),
            Vector((0.0, sz, sz * 0.04)),
            Vector((w * 0.54, sz * 0.52, sz * 0.15)),
        ]
        f = bm.faces.new([bm.verts.new(center + rot @ p) for p in pts])
        f.material_index = petal_mat
    if eye_mat is not None:
        ew = radius * 0.24
        pts = [Vector((-ew, -ew, 0.005)), Vector((ew, -ew, 0.005)), Vector((ew, ew, 0.005)), Vector((-ew, ew, 0.005))]
        f = bm.faces.new([bm.verts.new(center + cam_tilt @ p) for p in pts])
        f.material_index = eye_mat


def add_small_leaf_quad(bm, center, size_w, size_l, tilt, yaw, mat_idx, curl=0.22):
    """Lightweight 4-vert cupped small garden leaf (lets us pack 14,000+ real individual leaves at 60 FPS!)."""
    rot = Euler((tilt, 0.0, yaw), "XYZ").to_matrix()
    pts = [
        Vector((0.0, 0.0, 0.0)),
        Vector((-size_w * 0.52, size_l * 0.45, size_w * 0.22)),
        Vector((0.0, size_l, -size_l * curl)),
        Vector((size_w * 0.52, size_l * 0.45, size_w * 0.22)),
    ]
    f = bm.faces.new([bm.verts.new(center + rot @ p) for p in pts])
    f.material_index = mat_idx


def build_flower_bed(col, density=1.0):
    """Wall-to-wall lush garden bed behind a narrow 12cm bark edge: 100% real small dark leaves (0 blobby spheres), 15-25cm cream/red poinsettias, 4-6cm pansies."""
    mats = [
        make_mat("Flower_Leaf_Dark", (0.005, 0.019, 0.002), roughness=0.72),              # 0 deep shadowed small leaves
        make_mat("Flower_Leaf_Lush", (0.020, 0.058, 0.005), roughness=0.64),              # 1 rich mid-green foliage
        make_mat("Flower_Poinsettia_Cream", (0.95, 0.90, 0.40), roughness=0.58),          # 2 buttery cream poinsettia (prominent in photo.)
        make_mat("Flower_Poinsettia_Red", (0.48, 0.002, 0.004), roughness=0.58),          # 3 deep velvety crimson poinsettia
        make_mat("Flower_Pansy_Yellow", (0.96, 0.70, 0.004), roughness=0.56),             # 4 vivid golden-yellow 4-6cm pansy
        make_mat("Flower_Pansy_Purple", (0.14, 0.008, 0.54), roughness=0.58),             # 5 deep royal purple 4-6cm pansy
        make_mat("Flower_Berry_Center", (0.86, 0.74, 0.04), roughness=0.60),              # 6 yellow-green cyathia / eye
        make_mat("Flower_Pansy_White", (0.95, 0.94, 0.88), roughness=0.58),               # 7 crisp white 4-6cm pansy
        make_mat("Flower_Poinsettia_Ruby", (0.60, 0.008, 0.018), roughness=0.58),         # 8 ruby poinsettia
        make_mat("Flower_Leaf_Tip", (0.046, 0.112, 0.011), roughness=0.60),               # 9 sunlit olive foliage highlights
    ]

    bm = bmesh.new()
    rng = random.Random(2026)

    # 1. Dense wall-to-wall bushy plant rosettes made of 100% real small dark-green leaves (no smooth spheres/domes.)
    # 480 natural upright leafy tufts x 18 small curved leaves = 8,640 rosette leaves + 5,400 fill leaves = 14,000+ real leaves.
    n_tufts = int(460 * density)
    for _ in range(n_tufts):
        tx = rng.uniform(-7.5, 7.5)
        ty = rng.uniform(1.33, 2.12)
        back_t = max(0.0, (ty - 1.33) / 0.79)
        base_z = 0.025 + back_t * 0.06
        tuft_h = rng.uniform(0.09, 0.22) + back_t * 0.12
        for k in range(18):
            ang = (k / 18.0) * math.tau + rng.uniform(-0.25, 0.25)
            rad = rng.uniform(0.01, 0.11)
            lx = tx + math.cos(ang) * rad
            ly = ty + math.sin(ang) * rad * 0.85
            lz = base_z + rng.uniform(0.0, tuft_h)
            rr = rng.random() + (lz / 0.34) * 0.35
            m_idx = 9 if rr > 1.02 else (1 if rr > 0.45 else 0)
            add_small_leaf_quad(
                bm, Vector((lx, ly, lz)),
                rng.uniform(0.024, 0.044),
                rng.uniform(0.040, 0.072),
                rng.uniform(-0.25, 1.05),
                ang + rng.uniform(-0.4, 0.4),
                m_idx, curl=0.25,
            )

    # 2. Extra low shadowed dark foliage carpet right behind the 12cm bark edge so no bare soil gaps show at 2m
    n_fill = int(5200 * density)
    for _ in range(n_fill):
        lx = rng.uniform(-7.5, 7.5)
        ly = rng.uniform(1.32, 2.12)
        back_t = max(0.0, (ly - 1.32) / 0.80)
        lz = 0.02 + back_t * 0.14 + rng.uniform(0.0, 0.12)
        m_idx = 1 if rng.random() > 0.56 else 0
        add_small_leaf_quad(
            bm, Vector((lx, ly, lz)),
            rng.uniform(0.022, 0.040),
            rng.uniform(0.036, 0.064),
            rng.uniform(-0.15, 0.90),
            rng.uniform(0, math.tau),
            m_idx, curl=0.22,
        )

    # 3. Cream-white poinsettias of 15 to 25 cm total diameter (radius 0.075..0.118 m) - prominent in the photo.
    n_cream = int(240 * density)
    for _ in range(n_cream):
        cx = rng.uniform(-7.3, 7.3)
        cy = rng.uniform(1.48, 2.08)
        cz = 0.17 + (cy - 1.48) * 0.25 + rng.uniform(0.0, 0.12)
        add_poinsettia_plant(bm, Vector((cx, cy, cz)), rng.uniform(0.075, 0.118), 2, 6, 0, rng)

    # 4. Deep crimson-red poinsettias of 15 to 25 cm total diameter (radius 0.075..0.115 m)
    n_red = int(180 * density)
    for _ in range(n_red):
        cx = rng.uniform(-7.3, 7.3)
        cy = rng.uniform(1.44, 2.06)
        cz = 0.15 + (cy - 1.44) * 0.24 + rng.uniform(0.0, 0.12)
        bmat = 3 if rng.random() > 0.30 else 8
        add_poinsettia_plant(bm, Vector((cx, cy, cz)), rng.uniform(0.075, 0.115), bmat, 6, 0, rng)

    # 5. Hundreds of 4-6cm (radius 0.020..0.030 m) yellow, white, and purple pansies nestled in dense leafy rosettes.
    clump_specs = [
        (int(185 * density), 4, 6, (1.36, 1.94), 0.10, 0.24),  # ~920 bright golden-yellow 4-6cm pansies & yellow tufts.
        (int(115 * density), 7, 6, (1.35, 1.88), 0.09, 0.21),  # ~570 crisp white 4-6cm pansies
        (int(175 * density), 5, 6, (1.33, 1.70), 0.06, 0.17),  # ~870 royal purple 4-6cm pansies right along the front bark edge.
    ]
    for (n_clumps, p_mat, e_mat, (y0, y1), z_lo, z_hi) in clump_specs:
        for _ in range(n_clumps):
            bx = rng.uniform(-7.4, 7.4)
            by = rng.uniform(y0, y1)
            bz = z_lo + ((by - y0) / max(0.01, y1 - y0)) * (z_hi - z_lo)
            for _ in range(6):
                add_small_leaf_quad(bm, Vector((bx + rng.uniform(-0.05, 0.05), by + rng.uniform(-0.05, 0.05), bz - 0.02)),
                                    0.028, 0.048, rng.uniform(0.15, 0.90), rng.uniform(0, math.tau), 1 if rng.random() > 0.5 else 0, curl=0.22)
            n_blooms = rng.randint(4, 6)
            for _ in range(n_blooms):
                ox = rng.uniform(-0.075, 0.075)
                oy = rng.uniform(-0.060, 0.060)
                oz = rng.uniform(-0.01, 0.065)
                add_small_pansy(bm, Vector((bx + ox, by + oy, bz + oz)), rng.uniform(0.020, 0.030), p_mat, e_mat, rng)

    bm.normal_update()
    me = bpy.data.meshes.new("Welcome_FlowerBed")
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new("Welcome_FlowerBed", me)
    for m in mats:
        obj.data.materials.append(m)
    col.objects.link(obj)
