"""Geometry builders for Amsterdam Centraal Noordkap train hall (dark asphalt, white blocks, ribbed tiles, grey ballast, concrete sleepers, brown rails, yellow-blue-white train without NS logo, dark steel arches with frosted glass and low dark boards)."""
import math
import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector

HALF_LEN = 54.0
BAY_COUNT = 14
BAY_STEP = (HALF_LEN * 2.0) / BAY_COUNT
# Noordkap arch spans t in [-14.0, +16.0] (30 m clear span centered at t_arch = +1.0 m)
ARCH_CENTER_T = 1.0
ARCH_HALF_SPAN = 15.0
ARCH_EAVE_Z = 5.4
ARCH_CROWN_Z = 16.4
TRACK_BED_Z = -0.92


def to_b(s: float, t: float, h: float) -> Vector:
    """Maps station (s along track, t across track, h above platY) to Blender XYZ."""
    return Vector((s, -t, h))


def new_bm_obj(col: bpy.types.Collection, name: str, bm: bmesh.types.BMesh, mat: bpy.types.Material, uv_scale: float = 1.0) -> bpy.types.Object:
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    uv_layer = bm.loops.layers.uv.verify()
    for face in bm.faces:
        n = face.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in face.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                u, v = co.x * uv_scale, co.y * uv_scale
            elif ay >= ax:
                u, v = co.x * uv_scale, co.z * uv_scale
            else:
                u, v = co.y * uv_scale, co.z * uv_scale
            loop[uv_layer].uv = (u, v)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    col.objects.link(obj)
    return obj


def add_box(bm: bmesh.types.BMesh, s0: float, s1: float, t0: float, t1: float, z0: float, z1: float) -> None:
    p0, p1 = to_b(s0, t0, z0), to_b(s1, t1, z1)
    cx, cy, cz = (p0.x + p1.x) * 0.5, (p0.y + p1.y) * 0.5, (p0.z + p1.z) * 0.5
    sx, sy, sz = max(1e-4, abs(p1.x - p0.x)), max(1e-4, abs(p1.y - p0.y)), max(1e-4, abs(p1.z - p0.z))
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((cx, cy, cz)) @ Matrix.Diagonal((sx, sy, sz, 1.0)))


def add_strut(bm: bmesh.types.BMesh, a: Vector, b: Vector, w: float, h: float) -> None:
    delta = b - a
    length = delta.length
    if length < 1e-4:
        return
    mid = (a + b) * 0.5
    z_axis = delta.normalized()
    ref = Vector((0, 0, 1)) if abs(z_axis.z) < 0.92 else Vector((1, 0, 0))
    x_axis = ref.cross(z_axis).normalized()
    y_axis = z_axis.cross(x_axis).normalized()
    rot = Matrix((
        (x_axis.x * w, y_axis.x * h, z_axis.x * length, mid.x),
        (x_axis.y * w, y_axis.y * h, z_axis.y * length, mid.y),
        (x_axis.z * w, y_axis.z * h, z_axis.z * length, mid.z),
        (0.0, 0.0, 0.0, 1.0),
    ))
    bmesh.ops.create_cube(bm, size=1.0, matrix=rot)


def add_slab_quad(bm: bmesh.types.BMesh, p0: Vector, p1: Vector, p2: Vector, p3: Vector, thick: float = 0.04) -> None:
    """Adds a closed 3D plate from 4 corners so neither side is ever back-face culled in Three.js."""
    n = (p1 - p0).cross(p3 - p0)
    if n.length < 1e-6:
        return
    off = n.normalized() * thick
    try:
        v = [bm.verts.new(p) for p in (p0, p1, p2, p3, p0 + off, p1 + off, p2 + off, p3 + off)]
        bm.faces.new((v[0], v[1], v[2], v[3]))
        bm.faces.new((v[7], v[6], v[5], v[4]))
        for a, b, c, d in ((0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)):
            bm.faces.new((v[a], v[b], v[c], v[d]))
    except ValueError:
        pass


def arch_pt(s: float, frac: float, inset: float = 0.0) -> Vector:
    """Point along the curved Noordkap steel arch from left eave (frac=0) to right eave (frac=1)."""
    theta = math.pi * (1.0 - frac)  # pi (left) -> 0 (right)
    rx = ARCH_HALF_SPAN - inset
    rz = (ARCH_CROWN_Z - ARCH_EAVE_Z) - inset
    t = ARCH_CENTER_T + math.cos(theta) * rx
    z = ARCH_EAVE_Z + math.sin(theta) * rz
    return to_b(s, t, z)


def build_platforms(col: bpy.types.Collection, mats: dict[str, bpy.types.Material]) -> None:
    """Left main platform (dark worn asphalt, light edge stone, 1 row white square blocks, 1 ribbed guide band) + far right platform."""
    bm_asph, bm_cope, bm_blk, bm_rib, bm_apron = (bmesh.new() for _ in range(5))
    segs = 32
    ds = (HALF_LEN * 2.0) / segs

    # Left main passenger platform: t from -14.0 (outer edge) to 0.0 (track 15b edge)
    for i in range(segs):
        sa, sb = -HALF_LEN + i * ds, -HALF_LEN + (i + 1) * ds
        # Light concrete coping edge stone (0.34 m wide)
        add_box(bm_cope, sa, sb, -0.34, 0.04, -0.08, 0.012)
        # Dark worn asphalt strip between coping and ribbed guide band (white blocks sit flush on top)
        add_box(bm_asph, sa, sb, -1.48, -0.34, -0.08, 0.008)
        # One single band of ribbed white tactile guide tiles (0.34 m wide, ~1.5 m from edge)
        add_box(bm_rib, sa, sb, -1.82, -1.48, -0.04, 0.012)
        # Main dark worn asphalt concourse behind guide band
        for k in range(3):
            ta = -14.0 + (-1.82 + 14.0) * (k / 3.0)
            tb = -14.0 + (-1.82 + 14.0) * ((k + 1) / 3.0)
            add_box(bm_asph, sa, sb, ta, tb, -0.08, 0.008)
        # Far right platform behind tracks (t = +7.9..+16.0)
        add_box(bm_cope, sa, sb, 7.86, 8.24, -0.08, 0.012)
        add_box(bm_asph, sa, sb, 8.24, 16.0, -0.08, 0.008)

    # One single row of discrete white square NS safety blocks (0.28 x 0.28 m, spaced every 0.68 m)
    s = -HALF_LEN + 0.6
    while s < HALF_LEN - 0.6:
        add_box(bm_blk, s - 0.14, s + 0.14, -0.78, -0.50, 0.006, 0.013)
        s += 0.68

    # Concrete platform retaining walls facing track trough
    add_box(bm_apron, -HALF_LEN, HALF_LEN, -0.14, 0.0, TRACK_BED_Z - 0.10, -0.06)
    add_box(bm_apron, -HALF_LEN, HALF_LEN, 7.88, 8.04, TRACK_BED_Z - 0.10, -0.06)

    new_bm_obj(col, "AMS_Asphalt", bm_asph, mats["asphalt"], uv_scale=0.34)
    new_bm_obj(col, "AMS_Coping", bm_cope, mats["coping"], uv_scale=0.55)
    new_bm_obj(col, "AMS_WhiteBlocks", bm_blk, mats["white_block"], uv_scale=1.2)
    new_bm_obj(col, "AMS_RibbedGuide", bm_rib, mats["ribbed_guide"], uv_scale=1.6)
    new_bm_obj(col, "AMS_Apron", bm_apron, mats["apron"], uv_scale=0.45)


def build_tracks(col: bpy.types.Collection, mats: dict[str, bpy.types.Material]) -> None:
    """Two heavy-rail tracks with dense 3D grey granite ballast stones, concrete sleepers, clips and brown steel rails."""
    bm_bal = bmesh.new()
    nx, ny = 140, 28
    rng = np.random.default_rng(29)
    grid = []
    for ix in range(nx + 1):
        s = -HALF_LEN + (HALF_LEN * 2.0) * (ix / nx)
        row = []
        for iy in range(ny + 1):
            t = 0.0 + 7.90 * (iy / ny)
            d_tr = min(abs(t - 1.75), abs(t - 5.85))
            crown = max(0.0, 1.0 - d_tr / 1.55) * 0.11
            bump = float(rng.uniform(-0.020, 0.024))
            row.append(bm_bal.verts.new(to_b(s, t, TRACK_BED_Z + crown + bump)))
        grid.append(row)
    for ix in range(nx):
        for iy in range(ny):
            bm_bal.faces.new((grid[ix][iy], grid[ix + 1][iy], grid[ix + 1][iy + 1], grid[ix][iy + 1]))
    new_bm_obj(col, "AMS_Ballast", bm_bal, mats["ballast"], uv_scale=0.92)

    bm_slp, bm_rside, bm_rtop, bm_clip = (bmesh.new() for _ in range(4))
    for track_t in (1.75, 5.85):
        s = -HALF_LEN + 0.30
        while s < HALF_LEN - 0.30:
            # Weathered grey concrete sleeper (slightly tapered NS monoblock concrete tie)
            add_box(bm_slp, s - 0.12, s + 0.12, track_t - 1.24, track_t + 1.24, TRACK_BED_Z + 0.03, TRACK_BED_Z + 0.155)
            for off in (-0.72, 0.72):
                add_box(bm_clip, s - 0.065, s + 0.065, track_t + off - 0.095, track_t + off + 0.095, TRACK_BED_Z + 0.152, TRACK_BED_Z + 0.182)
            s += 0.60
        for off in (-0.72, 0.72):
            rt = track_t + off
            # Brown rusted steel rail web & foot + bright polished running head
            add_box(bm_rside, -HALF_LEN, HALF_LEN, rt - 0.058, rt + 0.058, TRACK_BED_Z + 0.155, TRACK_BED_Z + 0.180)
            add_box(bm_rside, -HALF_LEN, HALF_LEN, rt - 0.028, rt + 0.028, TRACK_BED_Z + 0.180, TRACK_BED_Z + 0.285)
            add_box(bm_rtop, -HALF_LEN, HALF_LEN, rt - 0.038, rt + 0.038, TRACK_BED_Z + 0.285, TRACK_BED_Z + 0.320)

    new_bm_obj(col, "AMS_ConcreteSleepers", bm_slp, mats["concrete_sleeper"], uv_scale=0.9)
    new_bm_obj(col, "AMS_RailBrown", bm_rside, mats["rail_brown"], uv_scale=0.5)
    new_bm_obj(col, "AMS_RailTops", bm_rtop, mats["rail_top"], uv_scale=0.5)
    new_bm_obj(col, "AMS_RailClips", bm_clip, mats["steel_dark"], uv_scale=1.0)


def build_shed_and_hoarding(col: bpy.types.Collection, mats: dict[str, bpy.types.Material]) -> list[dict]:
    """Monumental brown-steel lattice arches, frosted grey-blue glass panels, warm-dark low left boards, and far hoarding."""
    bm_steel, bm_web, bm_board, bm_glass, bm_hoard, bm_stripe, bm_wire, bm_lamp, bm_exit = (bmesh.new() for _ in range(9))
    lamp_specs: list[dict] = []
    arc_steps = 22
    # Lower 3 steps on the left flank get warm dark boarding; entire upper vault + right flank down to hoarding is frosted glass!
    left_board_cut = 3

    for i in range(BAY_COUNT + 1):
        s = -HALF_LEN + i * BAY_STEP
        for side_t in (ARCH_CENTER_T - ARCH_HALF_SPAN, ARCH_CENTER_T + ARCH_HALF_SPAN):
            add_box(bm_steel, s - 0.30, s + 0.30, side_t - 0.30, side_t + 0.30, 0.0, ARCH_EAVE_Z + 0.4)
        for k in range(arc_steps):
            f0, f1 = k / arc_steps, (k + 1) / arc_steps
            a_out, b_out = arch_pt(s, f0, 0.0), arch_pt(s, f1, 0.0)
            a_in, b_in = arch_pt(s, f0, 0.96), arch_pt(s, f1, 0.96)
            add_strut(bm_steel, a_out, b_out, 0.18, 0.22)
            add_strut(bm_steel, a_in, b_in, 0.16, 0.20)
            add_strut(bm_web, a_out, a_in, 0.075, 0.075)
            add_strut(bm_web, a_in, b_out, 0.055, 0.055)
            add_strut(bm_web, a_out, b_in, 0.055, 0.055)
        add_strut(bm_wire, to_b(s, -1.2, 5.45), to_b(s, 8.8, 5.45), 0.024, 0.024)

    for i in range(BAY_COUNT):
        sa, sb = -HALF_LEN + i * BAY_STEP, -HALF_LEN + (i + 1) * BAY_STEP
        sc = (sa + sb) * 0.5
        for k in range(arc_steps):
            f0, f1 = k / arc_steps, (k + 1) / arc_steps
            p00, p10 = arch_pt(sa, f0, 0.04), arch_pt(sb, f0, 0.04)
            p11, p01 = arch_pt(sb, f1, 0.04), arch_pt(sa, f1, 0.04)
            is_low_board = (k < left_board_cut)
            if is_low_board:
                add_slab_quad(bm_board, p00, p10, p11, p01, 0.07)
            else:
                add_slab_quad(bm_glass, p00, p10, p11, p01, 0.04)
                # Dense historic glazing bars (8 ribs per bay) matching Centraal's fine glass panes
                for m in range(1, 8):
                    sm = sa + (BAY_STEP * m) / 8.0
                    add_strut(bm_web, arch_pt(sm, f0, 0.09), arch_pt(sm, f1, 0.09), 0.032, 0.048)
            add_strut(bm_steel, arch_pt(sa, f0, 0.24), arch_pt(sb, f0, 0.24), 0.085, 0.12)

        # Right-side glazed curtain wall closing the eave gap (z = 2.4..ARCH_EAVE_Z at t = ARCH_CENTER_T + ARCH_HALF_SPAN)
        rt_wall = ARCH_CENTER_T + ARCH_HALF_SPAN - 0.10
        add_slab_quad(bm_glass, to_b(sa, rt_wall, 2.2), to_b(sb, rt_wall, 2.2), to_b(sb, rt_wall, ARCH_EAVE_Z + 0.1), to_b(sa, rt_wall, ARCH_EAVE_Z + 0.1), 0.05)
        for m in range(1, 8):
            sm = sa + (BAY_STEP * m) / 8.0
            add_strut(bm_web, to_b(sm, rt_wall - 0.06, 2.2), to_b(sm, rt_wall - 0.06, ARCH_EAVE_Z + 0.1), 0.035, 0.045)
        add_strut(bm_steel, to_b(sa, rt_wall - 0.08, 3.8), to_b(sb, rt_wall - 0.08, 3.8), 0.09, 0.11)

        for tr_t in (1.75, 5.85):
            add_strut(bm_wire, to_b(sa, tr_t, 5.18), to_b(sb, tr_t, 5.18), 0.020, 0.020)
            add_strut(bm_wire, to_b(sa, tr_t, 5.75), to_b(sb, tr_t, 5.75), 0.015, 0.015)

        # Platform canopy strip lights hung cleanly on dark steel rods from the arch above (zero floating!)
        lamp_t = -4.2
        arch_roof_z = ARCH_EAVE_Z + math.sqrt(max(0.05, 1.0 - ((lamp_t - ARCH_CENTER_T) / ARCH_HALF_SPAN) ** 2)) * (ARCH_CROWN_Z - ARCH_EAVE_Z) - 0.15
        add_box(bm_web, sc - 1.05, sc + 1.05, lamp_t - 0.18, lamp_t + 0.18, 5.22, 5.34)
        add_box(bm_lamp, sc - 0.98, sc + 0.98, lamp_t - 0.12, lamp_t + 0.12, 5.16, 5.22)
        for dx_rod in (-0.80, 0.80):
            add_strut(bm_web, to_b(sc + dx_rod, lamp_t, 5.34), to_b(sc + dx_rod, lamp_t, arch_roof_z), 0.032, 0.032)
        lamp_specs.append({"type": "AREA", "pos": tuple(to_b(sc, lamp_t, 5.05)), "sx": 2.2, "sy": 0.35, "energy": 44.0, "color": (1.0, 0.97, 0.92), "rot": (0.0, 0.0, 0.0)})

        # Dark charcoal-grey modular acoustic hoarding panels along the far right platform (brand-free!)
        add_box(bm_hoard, sa + 0.04, sb - 0.04, 8.40, 8.58, 0.0, 2.55)
        add_box(bm_stripe, sa + 0.04, sb - 0.04, 8.38, 8.41, 1.02, 1.14)
        for j in range(4):
            sj = sa + (BAY_STEP * j) / 4.0
            add_box(bm_web, sj - 0.035, sj + 0.035, 8.36, 8.60, 0.0, 2.58)

    # Signature yellow directional exit panel on the right gantry (brand-free)
    add_box(bm_exit, 0.4, 0.52, 7.65, 9.05, 2.75, 3.62)
    add_strut(bm_web, to_b(0.46, 8.35, 3.62), to_b(0.46, 8.35, 5.2), 0.04, 0.04)

    # Far vaulted glass gable screen closing the hall end (s = +HALF_LEN) with heavy dark arched & vertical mullions
    for k in range(arc_steps):
        f0, f1 = k / arc_steps, (k + 1) / arc_steps
        a0, a1 = arch_pt(HALF_LEN, f0, 0.12), arch_pt(HALF_LEN, f1, 0.12)
        b0, b1 = to_b(HALF_LEN, -a0.y, ARCH_EAVE_Z), to_b(HALF_LEN, -a1.y, ARCH_EAVE_Z)
        add_slab_quad(bm_glass, b0, b1, a1, a0, 0.05)
        add_strut(bm_steel, b0 + Vector((-0.08, 0, 0)), a0 + Vector((-0.08, 0, 0)), 0.10, 0.14)
        add_strut(bm_steel, a0 + Vector((-0.08, 0, 0)), a1 + Vector((-0.08, 0, 0)), 0.12, 0.16)
    add_strut(bm_steel, to_b(HALF_LEN - 0.08, ARCH_CENTER_T - ARCH_HALF_SPAN, ARCH_EAVE_Z), to_b(HALF_LEN - 0.08, ARCH_CENTER_T + ARCH_HALF_SPAN, ARCH_EAVE_Z), 0.24, 0.28)
    for hz in (ARCH_EAVE_Z + 2.8, ARCH_EAVE_Z + 5.6, ARCH_EAVE_Z + 8.4):
        dz = (hz - ARCH_EAVE_Z) / (ARCH_CROWN_Z - ARCH_EAVE_Z)
        if dz < 0.96:
            hw_z = ARCH_HALF_SPAN * math.sqrt(1.0 - dz * dz)
            add_strut(bm_web, to_b(HALF_LEN - 0.08, ARCH_CENTER_T - hw_z, hz), to_b(HALF_LEN - 0.08, ARCH_CENTER_T + hw_z, hz), 0.09, 0.12)

    new_bm_obj(col, "AMS_SteelArches", bm_steel, mats["steel_arch"], uv_scale=0.5)
    new_bm_obj(col, "AMS_SteelWeb", bm_web, mats["steel_dark"], uv_scale=0.6)
    new_bm_obj(col, "AMS_LowBoards", bm_board, mats["low_boards"], uv_scale=0.35)
    glass_obj = new_bm_obj(col, "AMS_FrostedGlass", bm_glass, mats["frosted_glass"], uv_scale=0.22)
    glass_obj.visible_shadow = False
    new_bm_obj(col, "AMS_Hoarding", bm_hoard, mats["hoarding"], uv_scale=0.4)
    new_bm_obj(col, "AMS_HoardingStripe", bm_stripe, mats["hoarding_stripe"], uv_scale=1.0)
    new_bm_obj(col, "AMS_Catenary", bm_wire, mats["steel_dark"], uv_scale=1.0)
    new_bm_obj(col, "AMS_PlatformLamps", bm_lamp, mats["lamp_glow"], uv_scale=1.0)
    new_bm_obj(col, "AMS_RightExitPanel", bm_exit, mats["train_yellow"], uv_scale=1.0)
    return lamp_specs


def _add_prism(bm: bmesh.types.BMesh, pts_a: list[Vector], pts_b: list[Vector]) -> None:
    """Lofts a closed 3D prism between two equal-length 2D cross-section rings."""
    va = [bm.verts.new(p) for p in pts_a]
    vb = [bm.verts.new(p) for p in pts_b]
    n = len(va)
    bm.faces.new(va[::-1])
    bm.faces.new(vb)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((va[i], va[j], vb[j], vb[i]))


def build_front_dutch_train(col: bpy.types.Collection, mats: dict[str, bpy.types.Material]) -> None:
    """Aerodynamic yellow, blue and white modern Dutch Sprinter train standing close in front on Track 15b (strictly NO NS logo)."""
    bm_yel, bm_blu, bm_wht, bm_dk, bm_gls, bm_hl, bm_led = (bmesh.new() for _ in range(7))
    s0, s1 = -4.5, 48.0
    tc, hw = 1.75, 1.38
    zf = TRACK_BED_Z + 0.44
    zt = zf + 3.48

    def ring(s: float, w_bot: float, w_mid: float, w_top: float, zb: float, zm: float, ztop: float) -> list[Vector]:
        return [
            to_b(s, tc - w_bot, zb), to_b(s, tc + w_bot, zb),
            to_b(s, tc + w_mid, zm), to_b(s, tc + w_top, ztop),
            to_b(s, tc - w_top, ztop), to_b(s, tc - w_mid, zm),
        ]

    # Tapered dark charcoal lower nose apron + Scharfenberg automatic coupler
    _add_prism(bm_dk, ring(s0 - 0.12, 0.88, 1.06, 1.02, zf + 0.02, zf + 0.36, zf + 0.72), ring(s0 + 1.05, 1.24, 1.36, 1.34, zf + 0.02, zf + 0.42, zf + 0.76))
    add_box(bm_dk, s0 - 0.62, s0 + 0.10, tc - 0.24, tc + 0.24, zf + 0.16, zf + 0.56)
    add_box(bm_dk, s0 - 0.34, s0 + 0.05, tc - 0.36, tc + 0.36, zf + 0.24, zf + 0.48)

    # Sculpted white lower cheek nose band (clean, rounded taper)
    _add_prism(bm_wht, ring(s0 - 0.04, 1.02, 1.12, 1.06, zf + 0.68, zf + 0.96, zf + 1.24), ring(s0 + 1.35, 1.34, 1.38, 1.36, zf + 0.72, zf + 1.06, zf + 1.34))

    # Signature golden-yellow sweeping front nose & sleek angled cab cheek pillars (strictly ZERO NS logo!)
    _add_prism(bm_yel, ring(s0 + 0.04, 1.04, 1.12, 1.02, zf + 1.16, zf + 1.44, zf + 1.62), ring(s0 + 1.60, 1.36, 1.38, 1.32, zf + 1.24, zf + 1.56, zf + 1.76))
    for side in (-1, 1):
        add_strut(bm_yel, to_b(s0 + 0.24, tc + side * 1.04, zf + 1.58), to_b(s0 + 1.46, tc + side * 1.26, zt - 0.14), 0.22, 0.24)
        # Recessed dark headlight pods + clean bright LED lenses flush on front cheeks (no overlapping strut)
        add_box(bm_dk, s0 + 0.02, s0 + 0.24, tc + side * 0.79 - 0.17, tc + side * 0.79 + 0.17, zf + 0.84, zf + 1.16)
        add_box(bm_hl, s0 - 0.04, s0 + 0.04, tc + side * 0.79 - 0.11, tc + side * 0.79 + 0.11, zf + 0.91, zf + 1.09)

    # Sloped wrap-around glossy dark cab windscreen + top brow + clearly visible amber LED destination bar
    w_bot_s, w_top_s = s0 + 0.26, s0 + 1.38
    w_bot_z, w_top_z = zf + 1.60, zt - 0.22
    add_slab_quad(
        bm_gls,
        to_b(w_bot_s, tc - 0.96, w_bot_z),
        to_b(w_bot_s, tc + 0.96, w_bot_z),
        to_b(w_top_s, tc + 1.10, w_top_z),
        to_b(w_top_s, tc - 1.10, w_top_z),
        0.05,
    )
    # Dark forehead brow sloping back from top of windscreen into roof
    add_slab_quad(
        bm_dk,
        to_b(w_top_s - 0.02, tc - 1.16, w_top_z - 0.02),
        to_b(w_top_s - 0.02, tc + 1.16, w_top_z - 0.02),
        to_b(s0 + 2.30, tc + 1.28, zt + 0.04),
        to_b(s0 + 2.30, tc - 1.28, zt + 0.04),
        0.08,
    )
    # Bright glowing amber LED destination banner flush at the top of the sloped windscreen (never occluded!)
    led_z0, led_z1 = w_top_z - 0.26, w_top_z - 0.10
    led_s0 = w_bot_s + (w_top_s - w_bot_s) * ((led_z0 - w_bot_z) / (w_top_z - w_bot_z)) - 0.04
    led_s1 = w_bot_s + (w_top_s - w_bot_s) * ((led_z1 - w_bot_z) / (w_top_z - w_bot_z)) - 0.04
    add_slab_quad(
        bm_led,
        to_b(led_s0, tc - 0.72, led_z0),
        to_b(led_s0, tc + 0.72, led_z0),
        to_b(led_s1, tc + 0.72, led_z1),
        to_b(led_s1, tc - 0.72, led_z1),
        0.03,
    )
    # Cab enclosure strictly BEHIND the sloped windscreen so it never pokes through the glass
    _add_prism(bm_dk, ring(s0 + 1.52, 1.26, 1.32, 1.22, zf + 1.56, zf + 2.40, zt - 0.16), ring(s0 + 2.35, 1.34, 1.36, 1.26, zf + 1.56, zf + 2.55, zt - 0.08))

    # Main commuter body: royal blue sides, crisp white lower & upper frieze, yellow double doors
    add_box(bm_wht, s0 + 1.35, s1, tc - hw + 0.02, tc + hw - 0.02, zf + 0.14, zf + 0.92)
    add_box(bm_blu, s0 + 1.75, s1, tc - hw, tc + hw, zf + 0.92, zf + 2.48)
    add_box(bm_wht, s0 + 1.75, s1, tc - hw + 0.02, tc + hw - 0.02, zf + 2.48, zt - 0.18)
    add_box(bm_dk, s0 + 2.20, s1, tc - hw + 0.10, tc + hw - 0.10, zt - 0.18, zt + 0.12)
    add_box(bm_dk, s0 + 1.10, s1, tc - hw + 0.20, tc + hw - 0.20, TRACK_BED_Z + 0.30, zf + 0.16)
    add_box(bm_gls, s0 + 2.35, s1 - 0.5, tc - hw - 0.015, tc + hw + 0.015, zf + 1.52, zt - 0.50)
    for sd in (7.0, 19.0, 31.0, 43.0):
        add_box(bm_yel, sd - 0.72, sd + 0.72, tc - hw - 0.020, tc + hw + 0.020, zf + 0.26, zt - 0.44)
        add_box(bm_gls, sd - 0.48, sd + 0.48, tc - hw - 0.025, tc + hw + 0.025, zf + 1.50, zt - 0.56)
    for sh in (9.0, 22.0, 35.0):
        add_box(bm_dk, sh - 1.8, sh + 1.8, tc - 0.92, tc + 0.92, zt + 0.10, zt + 0.42)

    new_bm_obj(col, "AMS_TrainYellow", bm_yel, mats["train_yellow"], uv_scale=0.5)
    new_bm_obj(col, "AMS_TrainBlue", bm_blu, mats["train_blue"], uv_scale=0.5)
    new_bm_obj(col, "AMS_TrainWhite", bm_wht, mats["train_white"], uv_scale=0.5)
    new_bm_obj(col, "AMS_TrainDark", bm_dk, mats["train_dark"], uv_scale=0.5)
    new_bm_obj(col, "AMS_TrainGlass", bm_gls, mats["train_glass"], uv_scale=0.5)
    new_bm_obj(col, "AMS_TrainHeadlights", bm_hl, mats["train_headlight"], uv_scale=1.0)
    new_bm_obj(col, "AMS_TrainLed", bm_led, mats["train_led"], uv_scale=1.0)
