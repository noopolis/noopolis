"""Dense tropical entrance garden props: bromeliads, classical urn planters, two-tier hedges and broadleaf trees."""
import math
import os
import random
import bpy
import bmesh
from mathutils import Euler, Matrix, Vector
from foliage_parts import make_botanical_mat, make_textured_hedge_core_mat, _add_leaf_quad, _add_blossom_star


def add_bromeliad_rosette(
    bm: bmesh.types.BMesh,
    origin: Vector,
    radius: float,
    mat_leaf: int,
    mat_bract: int,
    rng: random.Random,
) -> None:
    """South Florida tropical bromeliad (Guzmania/Aechmea): arching glossy strap leaves + vivid red-orange central star."""
    # Outer and inner whorls of curved strap leaves (14 leaves).
    for k in range(14):
        tier = 0 if k < 8 else 1
        az = k * math.radians(137.5) + rng.uniform(-0.15, 0.15)
        llen = radius * (1.0 if tier == 0 else 0.72) * rng.uniform(0.88, 1.12)
        lw = radius * 0.18
        elev = math.radians(32.0 if tier == 0 else 56.0)
        dxy = Vector((math.cos(az), math.sin(az), 0.0))
        sxy = Vector((-math.sin(az), math.cos(az), 0.0))
        p0 = origin + dxy * 0.02 + Vector((0, 0, 0.02))
        p1 = origin + dxy * (llen * 0.45 * math.cos(elev)) + Vector((0, 0, llen * 0.45 * math.sin(elev) + 0.04))
        p2 = origin + dxy * (llen * 0.85) + Vector((0, 0, llen * 0.25 if tier == 0 else llen * 0.52))
        p3 = origin + dxy * llen + Vector((0, 0, 0.04 if tier == 0 else llen * 0.34))
        v0a, v0b = bm.verts.new(p0 - sxy * lw * 0.35), bm.verts.new(p0 + sxy * lw * 0.35)
        v1a, v1b = bm.verts.new(p1 - sxy * lw * 0.55), bm.verts.new(p1 + sxy * lw * 0.55)
        v2a, v2b = bm.verts.new(p2 - sxy * lw * 0.42), bm.verts.new(p2 + sxy * lw * 0.42)
        v3 = bm.verts.new(p3)
        for vs in ((v0a, v0b, v1b, v1a), (v1a, v1b, v2b, v2a), (v2a, v2b, v3)):
            f = bm.faces.new(vs)
            f.material_index = mat_leaf
            f.smooth = True

    # Vivid central scarlet-orange Guzmania flower bract star.
    bract_top = origin + Vector((0, 0, radius * 0.48))
    for k in range(8):
        az = (k * math.tau) / 8.0 + rng.uniform(-0.15, 0.15)
        dxy = Vector((math.cos(az), math.sin(az), 0.0))
        sxy = Vector((-math.sin(az), math.cos(az), 0.0))
        bl = radius * 0.36
        bw = radius * 0.10
        b0 = bract_top - Vector((0, 0, 0.06))
        b1 = bract_top + dxy * (bl * 0.55) + Vector((0, 0, 0.04))
        b2 = bract_top + dxy * bl + Vector((0, 0, -0.02))
        f = bm.faces.new((bm.verts.new(b0), bm.verts.new(b1 - sxy * bw), bm.verts.new(b2), bm.verts.new(b1 + sxy * bw)))
        f.material_index = mat_bract
        f.smooth = True


def build_two_tier_hedge(name: str, mats: list[bpy.types.Material], density: float = 1.0) -> bpy.types.Object:
    """Two-height resort entrance hedge: 0.58m clipped boxwood front + 1.75m lush Ficus privacy wall + conical topiary."""
    rng = random.Random(88)
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()

    # Back tall Ficus/Clusia privacy hedge (4.4m x 0.90m x 1.72m) at y = +0.55m.
    res_hi = bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((0.0, 0.58, 0.86)) @ Matrix.Diagonal((4.4, 0.86, 1.70, 1.0)))
    bmesh.ops.bevel(bm, geom=list({e for v in res_hi["verts"] for e in v.link_edges}), offset=0.12, segments=2, affect="EDGES")
    # Front low boxwood border hedge (4.4m x 0.58m x 0.56m) at y = -0.32m.
    res_lo = bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((0.0, -0.32, 0.28)) @ Matrix.Diagonal((4.4, 0.56, 0.54, 1.0)))
    bmesh.ops.bevel(bm, geom=list({e for v in res_lo["verts"] for e in v.link_edges}), offset=0.07, segments=2, affect="EDGES")

    for f in bm.faces:
        f.material_index = 0
        for lp in f.loops:
            lp[uv_layer].uv = (lp.vert.co.x * 0.7, lp.vert.co.y * 0.7 + lp.vert.co.z * 1.1)

    # Dense foliage dressing on tall Ficus hedge.
    for _ in range(int(1900 * density)):
        x = rng.uniform(-2.22, 2.22)
        r_pick = rng.random()
        if r_pick < 0.30:
            y, z, nrm = 0.58 + rng.uniform(-0.44, 0.44), 1.71 + rng.uniform(-0.04, 0.07), Vector((0, 0, 1))
        elif r_pick < 0.75:
            y, z, nrm = 0.14 + rng.uniform(-0.05, 0.03), rng.uniform(0.45, 1.68), Vector((0, -1, 0.2))
        else:
            y, z, nrm = 1.02 + rng.uniform(-0.03, 0.05), rng.uniform(0.18, 1.68), Vector((0, 1, 0.2))
        _add_leaf_quad(bm, Vector((x, y, z)), nrm, rng.uniform(0.09, 0.14), rng.uniform(0.055, 0.085), 1 if rng.random() < 0.62 else 2, rng)

    # Dense foliage dressing on low boxwood front tier.
    for _ in range(int(1100 * density)):
        x = rng.uniform(-2.22, 2.22)
        if rng.random() < 0.45:
            y, z, nrm = -0.32 + rng.uniform(-0.28, 0.28), 0.55 + rng.uniform(-0.02, 0.04), Vector((0, 0, 1))
        else:
            y, z, nrm = -0.60 + rng.uniform(-0.04, 0.02), rng.uniform(0.08, 0.54), Vector((0, -1, 0.25))
        _add_leaf_quad(bm, Vector((x, y, z)), nrm, rng.uniform(0.06, 0.095), rng.uniform(0.04, 0.06), 1 if rng.random() < 0.58 else 2, rng)

    # Flanking sculpted conical topiary at x = +2.65m, y = -0.15m.
    cx, cy = 2.65, -0.15
    rc = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=14, radius1=0.44, radius2=0.08, depth=1.55, matrix=Matrix.Translation((cx, cy, 0.82)))
    for v in rc["verts"]:
        for f in v.link_faces:
            f.material_index = 0
            for lp in f.loops:
                lp[uv_layer].uv = (lp.vert.co.x, lp.vert.co.z)
    for _ in range(int(600 * density)):
        t = rng.uniform(0.0, 1.0)
        z = 0.12 + 1.50 * t
        r = 0.45 * (1.0 - 0.80 * t) + 0.04 * math.sin(t * math.pi)
        a = rng.uniform(0.0, math.tau)
        _add_leaf_quad(bm, Vector((cx + r * math.cos(a), cy + r * math.sin(a), z)), Vector((math.cos(a), math.sin(a), 0.35)), rng.uniform(0.055, 0.09), rng.uniform(0.036, 0.058), 1 if rng.random() < 0.6 else 2, rng)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    for m in mats:
        obj.data.materials.append(m)
    return obj


def build_urn_planter(name: str, stone_mat: bpy.types.Material, foliage_mats: list[bpy.types.Material]) -> bpy.types.Object:
    """Classical fluted Florida limestone urn planter filled with bromeliads & ferns."""
    rng = random.Random(61)
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()

    # Stepped square limestone pedestal base (0..0.42m).
    for zc, w, h in ((0.14, 0.68, 0.28), (0.35, 0.56, 0.14)):
        res = bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((0.0, 0.0, zc)) @ Matrix.Diagonal((w, w, h, 1.0)))
        for v in res["verts"]:
            for f in v.link_faces:
                f.material_index = 0
                for lp in f.loops:
                    lp[uv_layer].uv = ((lp.vert.co.x + lp.vert.co.y) * 0.8, lp.vert.co.z * 0.8)

    # Turned classical campana urn body (0.42m..1.18m) with gadrooned belly & flared rim.
    prof = [
        (0.26, 0.42), (0.16, 0.52), (0.14, 0.62), (0.28, 0.72),
        (0.40, 0.86), (0.42, 0.98), (0.36, 1.06), (0.46, 1.15), (0.43, 1.18), (0.35, 1.12),
    ]
    sides = 20
    rings = [[bm.verts.new((r * math.cos(math.tau * s / sides), r * math.sin(math.tau * s / sides), z)) for s in range(sides)] for r, z in prof]
    for k in range(len(rings) - 1):
        for s in range(sides):
            sn = (s + 1) % sides
            f = bm.faces.new((rings[k][s], rings[k][sn], rings[k + 1][sn], rings[k + 1][s]))
            f.material_index = 0
            f.smooth = True
            for lp in f.loops:
                lp[uv_layer].uv = (s / float(sides), k / float(len(rings)))

    # Overflowing lush tropical arrangement inside the urn (z=1.10m): bromeliad center + cascading green leaves + flowers.
    add_bromeliad_rosette(bm, Vector((0.0, 0.0, 1.10)), radius=0.52, mat_leaf=2, mat_bract=3, rng=rng)
    for k in range(28):
        a = rng.uniform(0.0, math.tau)
        r = rng.uniform(0.24, 0.44)
        _add_leaf_quad(bm, Vector((r * math.cos(a), r * math.sin(a), 1.12 + rng.uniform(-0.08, 0.08))), Vector((math.cos(a), math.sin(a), -0.15)), rng.uniform(0.16, 0.26), rng.uniform(0.07, 0.11), 1, rng)
    for k in range(24):
        a = rng.uniform(0.0, math.tau)
        r = rng.uniform(0.18, 0.40)
        _add_blossom_star(bm, Vector((r * math.cos(a), r * math.sin(a), 1.16 + rng.uniform(0.0, 0.10))), rng.uniform(0.04, 0.06), 4 if k % 3 else 5, rng)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(stone_mat)
    for m in foliage_mats[1:]:
        obj.data.materials.append(m)
    return obj


def build_tropical_broadleaf_tree(name: str, bark_mat: bpy.types.Material, leaf_mats: list[bpy.types.Material], seed: int = 51) -> bpy.types.Object:
    """Lush dark-green Florida Ficus/Live Oak canopy tree (matches left backdrop of the photo!)."""
    rng = random.Random(seed)
    bm = bmesh.new()
    # Multi-stemmed gnarled tropical Ficus trunk + 5 spreading main boughs.
    def add_limb(p0: Vector, p1: Vector, r0: float, r1: float, sides: int = 8):
        d = (p1 - p0).normalized()
        ref = Vector((1, 0, 0)) if abs(d.x) < 0.9 else Vector((0, 1, 0))
        sa = d.cross(ref).normalized()
        sb = d.cross(sa).normalized()
        v0 = [bm.verts.new(p0 + (sa * math.cos(math.tau * s / sides) + sb * math.sin(math.tau * s / sides)) * r0) for s in range(sides)]
        v1 = [bm.verts.new(p1 + (sa * math.cos(math.tau * s / sides) + sb * math.sin(math.tau * s / sides)) * r1) for s in range(sides)]
        for s in range(sides):
            sn = (s + 1) % sides
            f = bm.faces.new((v0[s], v0[sn], v1[sn], v1[s]))
            f.material_index = 0
            f.smooth = True

    trunk_top = Vector((0.12, -0.08, 3.0))
    add_limb(Vector((0, 0, 0)), Vector((0.06, -0.04, 1.5)), 0.32, 0.25, 10)
    add_limb(Vector((0.06, -0.04, 1.5)), trunk_top, 0.25, 0.19, 10)

    crown_centers = [Vector((0.0, 0.0, 5.9))]
    for k in range(7):
        a = (k * math.tau) / 7.0 + rng.uniform(-0.22, 0.22)
        reach = rng.uniform(2.1, 3.2)
        mid_b = trunk_top + Vector((reach * 0.55 * math.cos(a), reach * 0.55 * math.sin(a), rng.uniform(1.1, 1.8)))
        tip = trunk_top + Vector((reach * math.cos(a), reach * math.sin(a), rng.uniform(1.7, 3.1)))
        add_limb(trunk_top, mid_b, 0.15, 0.095, 7)
        add_limb(mid_b, tip, 0.095, 0.045, 6)
        crown_centers.append(tip)
        # Forked secondary twigs so canopy silhouette reads like a real Florida Live Oak / Ficus
        for sub_s in (-1.0, 1.0):
            sa = a + sub_s * rng.uniform(0.35, 0.65)
            sub_tip = mid_b + Vector((rng.uniform(1.1, 1.8) * math.cos(sa), rng.uniform(1.1, 1.8) * math.sin(sa), rng.uniform(0.8, 1.6)))
            add_limb(mid_b, sub_tip, 0.075, 0.032, 5)
            crown_centers.append(sub_tip)

    # Dense multi-layered cupped botanical Ficus leaves (inner dark-shaded sprigs + mid-canopy + sunlit crown tips;
    # no smooth cartoon spheres and no giant paper rectangles).
    for ctr in crown_centers:
        rad = rng.uniform(1.30, 1.95)
        for _ in range(360):
            u = rng.uniform(-0.85, 1.0)
            th = rng.uniform(0.0, math.tau)
            s = math.sqrt(max(0.0, 1.0 - u * u))
            shell = rng.random()
            r = rad * (0.28 + 0.74 * math.sqrt(shell))
            pos = ctr + Vector((r * s * math.cos(th), r * s * math.sin(th), r * u * 0.68))
            nrm = (pos - ctr).normalized() + Vector((0, 0, 0.35))
            # Interior and underside leaves stay deep dark shaded laurel green; upper outer tips catch warm sun
            m_idx = 2 if (shell > 0.65 and u > 0.28 and rng.random() < 0.45) else 1
            _add_leaf_quad(bm, pos, nrm, rng.uniform(0.11, 0.18), rng.uniform(0.065, 0.11), m_idx, rng)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(bark_mat)
    for m in leaf_mats:
        obj.data.materials.append(m)
    return obj
