"""Botanical materials, leaves, 5-petal SunPatiens blossoms and fountain flowerbed builders."""
import math, os, random, bpy, bmesh
from mathutils import Euler, Vector
from doral_common import make_pbr_material

def make_botanical_mat(name: str, color: tuple[float, float, float], rough: float = 0.62, subsurf: float = 0.14, spec: float = 0.22) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (color[0], color[1], color[2], 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = spec
    if "Subsurface Weight" in bsdf.inputs:
        bsdf.inputs["Subsurface Weight"].default_value = subsurf
        bsdf.inputs["Subsurface Scale"].default_value = 0.015
    return mat


def make_textured_hedge_core_mat(assets_dir: str, name: str) -> bpy.types.Material:
    """Deep dark bumpy boxwood interior shader so the core reads as dense shaded foliage, never smooth plastic."""
    mat = make_pbr_material(
        name,
        os.path.join(assets_dir, "textures", "Grass004"),
        uv_scale=(8.0, 8.0),
        tint=(0.14, 0.28, 0.06),
        rough_bias=0.18,
        normal_strength=1.6,
        macro_variation=0.22,
        macro_scale=1.8,
    )
    for node in mat.node_tree.nodes:
        if node.type == "TEX_IMAGE" and node.image and node.image.size[0] > 512:
            node.image.scale(512, 512)
            node.image.pack()
        if node.type == "BSDF_PRINCIPLED" and "Specular IOR Level" in node.inputs:
            node.inputs["Specular IOR Level"].default_value = 0.12
    return mat


def _add_leaf_quad(bm: bmesh.types.BMesh, center: Vector, normal: Vector, length: float, width: float, mat_idx: int, rng: random.Random) -> None:
    """Single glossy oval botanical leaf blade (2 tris, slight natural cup & pitch)."""
    n = normal.normalized()
    ref = Vector((0.0, 0.0, 1.0)) if abs(n.z) < 0.9 else Vector((1.0, 0.0, 0.0))
    t1 = n.cross(ref).normalized()
    t2 = n.cross(t1).normalized()
    a = rng.uniform(0.0, math.tau)
    fwd = (t1 * math.cos(a) + t2 * math.sin(a)).normalized()
    side = n.cross(fwd).normalized()
    tilt = rng.uniform(0.15, 0.55)
    tip = (fwd * math.cos(tilt) + n * math.sin(tilt)).normalized()
    v0 = bm.verts.new(center - tip * (length * 0.45))
    v1 = bm.verts.new(center + side * (width * 0.5))
    v2 = bm.verts.new(center + tip * (length * 0.55) + n * (length * 0.08))
    v3 = bm.verts.new(center - side * (width * 0.5))
    f = bm.faces.new((v0, v1, v2, v3))
    f.material_index = mat_idx
    f.smooth = True


def _add_blossom_star(bm: bmesh.types.BMesh, center: Vector, radius: float, mat_idx: int, rng: random.Random) -> None:
    """Real 3D 5-petal SunPatiens / impatiens blossom (5 cupped petals facing skyward)."""
    yaw = rng.uniform(0.0, math.tau)
    tilt_x = rng.uniform(-0.35, 0.35)
    tilt_y = rng.uniform(-0.35, 0.35)
    rot = Euler((tilt_x, tilt_y, yaw), "XYZ").to_matrix()
    vc = bm.verts.new(center)
    for k in range(5):
        a0 = (k * math.tau) / 5.0
        a1 = a0 + 0.52
        a2 = a0 - 0.52
        p_tip = center + rot @ Vector((math.cos(a0) * radius, math.sin(a0) * radius, radius * 0.22))
        p_l = center + rot @ Vector((math.cos(a1) * radius * 0.55, math.sin(a1) * radius * 0.55, radius * 0.14))
        p_r = center + rot @ Vector((math.cos(a2) * radius * 0.55, math.sin(a2) * radius * 0.55, radius * 0.14))
        f = bm.faces.new((vc, bm.verts.new(p_r), bm.verts.new(p_tip), bm.verts.new(p_l)))
        f.material_index = mat_idx
        f.smooth = True


def build_mulch_ring(name: str, inner_r: float, outer_r: float, mound_h: float, mat: bpy.types.Material, segs: int = 56) -> bpy.types.Object:
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()
    prof_r = [inner_r, inner_r + 0.22, 0.5 * (inner_r + outer_r), outer_r - 0.20, outer_r]
    prof_z = [0.01, mound_h * 0.72, mound_h, mound_h * 0.68, 0.01]
    rings = []
    for i in range(segs):
        a = (math.tau * i) / segs
        ca, sa = math.cos(a), math.sin(a)
        rings.append([bm.verts.new((r * ca, r * sa, z + 0.01 * math.sin(i * 3.1 + k))) for k, (r, z) in enumerate(zip(prof_r, prof_z))])
    for i in range(segs):
        r0, r1 = rings[i], rings[(i + 1) % segs]
        for k in range(len(prof_r) - 1):
            f = bm.faces.new((r0[k], r1[k], r1[k + 1], r0[k + 1]))
            f.smooth = True
            for lp in f.loops:
                lp[uv_layer].uv = (lp.vert.co.x * 1.1, lp.vert.co.y * 1.1)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj


def build_fountain_flowerbed_foliage(name: str, mats: list[bpy.types.Material], leaf_density: float = 1.0) -> bpy.types.Object:
    """Lush annular clipped boxwood outer border + dense crimson/magenta/white SunPatiens inner bed."""
    rng = random.Random(305)
    bm = bmesh.new()

    # 1. Outer clipped boxwood ring core (r=5.45..6.02, h=0.46) with organic bumpy profile & real UVs.
    uv_layer = bm.loops.layers.uv.verify()
    segs = 72
    prof = [(5.48, 0.08), (5.45, 0.42), (5.58, 0.48), (5.88, 0.48), (6.00, 0.42), (6.02, 0.08)]
    rings = []
    for i in range(segs):
        a = (math.tau * i) / segs
        ca, sa = math.cos(a), math.sin(a)
        rings.append([bm.verts.new(((r + rng.uniform(-0.025, 0.025)) * ca, (r + rng.uniform(-0.025, 0.025)) * sa, z + rng.uniform(-0.025, 0.025))) for r, z in prof])
    for i in range(segs):
        r0, r1 = rings[i], rings[(i + 1) % segs]
        for k in range(len(prof) - 1):
            f = bm.faces.new((r0[k], r1[k], r1[k + 1], r0[k + 1]))
            f.material_index = 0
            f.smooth = False
            for lp in f.loops:
                lp[uv_layer].uv = (lp.vert.co.x * 0.65, lp.vert.co.y * 0.65 + lp.vert.co.z * 1.4)

    # Dress boxwood ring with dense overlapping individual dark & sunlit olive-emerald leaves.
    n_box_leaves = int(6800 * leaf_density)
    for _ in range(n_box_leaves):
        a = rng.uniform(0.0, math.tau)
        ca, sa = math.cos(a), math.sin(a)
        side_pick = rng.random()
        if side_pick < 0.42:  # top face
            r = rng.uniform(5.44, 6.03)
            z = 0.47 + rng.uniform(-0.02, 0.045)
            nrm = Vector((0.0, 0.0, 1.0)) + Vector((ca, sa, 0.0)) * rng.uniform(-0.35, 0.35)
        elif side_pick < 0.76:  # outer wall
            r = 6.01 + rng.uniform(-0.015, 0.045)
            z = rng.uniform(0.10, 0.46)
            nrm = Vector((ca, sa, 0.22))
        else:  # inner wall
            r = 5.46 + rng.uniform(-0.045, 0.015)
            z = rng.uniform(0.12, 0.46)
            nrm = Vector((-ca, -sa, 0.22))
        mat_idx = 1 if rng.random() < 0.62 else 2
        _add_leaf_quad(bm, Vector((r * ca, r * sa, z)), nrm, rng.uniform(0.055, 0.095), rng.uniform(0.038, 0.062), mat_idx, rng)

    # 2. Inner mounded dark-green flower foliage cushion (r=4.55..5.40, h=0.30) + rich velvet crimson/magenta/white blossoms.
    n_fl_leaves = int(3400 * leaf_density)
    for _ in range(n_fl_leaves):
        a = rng.uniform(0.0, math.tau)
        r = rng.uniform(4.55, 5.40)
        mound = 0.14 + 0.20 * math.sin(math.pi * (r - 4.55) / 0.85)
        z = mound + rng.uniform(-0.03, 0.06)
        _add_leaf_quad(bm, Vector((r * math.cos(a), r * math.sin(a), z)), Vector((rng.uniform(-0.3, 0.3), rng.uniform(-0.3, 0.3), 1.0)), rng.uniform(0.075, 0.12), rng.uniform(0.048, 0.080), 1, rng)

    n_blossoms = int(2200 * leaf_density)
    for _ in range(n_blossoms):
        a = rng.uniform(0.0, math.tau)
        r = rng.uniform(4.58, 5.36)
        mound = 0.17 + 0.21 * math.sin(math.pi * (r - 4.55) / 0.85)
        z = mound + rng.uniform(0.01, 0.08)
        # Signature Doral garden palette: rich deep ruby-crimson, velvet magenta, and crisp white accents.
        roll = rng.random()
        if r > 5.22 and roll < 0.38:
            b_mat = 5  # white border accents
        elif roll < 0.68:
            b_mat = 3  # rich ruby-crimson
        else:
            b_mat = 4  # deep velvet magenta
        _add_blossom_star(bm, Vector((r * math.cos(a), r * math.sin(a), z)), rng.uniform(0.032, 0.054), b_mat, rng)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    for m in mats:
        obj.data.materials.append(m)
    return obj


