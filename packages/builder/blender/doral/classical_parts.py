"""Reusable classical architectural mesh generators for Trump National Doral."""
from __future__ import annotations

import math
import bmesh
import bpy
from mathutils import Matrix, Vector

TAU = math.tau


def _link(obj: bpy.types.Object, col: bpy.types.Collection) -> bpy.types.Object:
    col.objects.link(obj)
    return obj


def _smooth_mesh(mesh: bpy.types.Mesh, bevel: float = 0.0, segments: int = 2) -> None:
    if bevel > 0.0:
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.bevel(
            bm, geom=list(bm.edges), offset=bevel, segments=segments,
            affect="EDGES", clamp_overlap=True,
        )
        bm.to_mesh(mesh)
        bm.free()
    mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    mesh.update()


def _lathe_bm(
    bm: bmesh.types.BMesh,
    profile: list[tuple[float, float]],
    sides: int = 24,
    mat_idx: int = 0,
    z_offset: float = 0.0,
    cap_bottom: bool = False,
    cap_top: bool = False,
) -> None:
    """Revolve a (radius, z) profile around Z into an existing BMesh."""
    rings = []
    for r, z in profile:
        ring = [
            bm.verts.new((r * math.cos(i * TAU / sides), r * math.sin(i * TAU / sides), z + z_offset))
            for i in range(sides)
        ]
        rings.append(ring)
    for k in range(len(rings) - 1):
        r0, r1 = rings[k], rings[k + 1]
        for i in range(sides):
            j = (i + 1) % sides
            f = bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
            f.material_index = mat_idx
            f.smooth = True
    if cap_bottom and profile[0][0] > 1e-4:
        f = bm.faces.new(list(reversed(rings[0])))
        f.material_index = mat_idx
    if cap_top and profile[-1][0] > 1e-4:
        f = bm.faces.new(rings[-1])
        f.material_index = mat_idx


def _box_bm(
    bm: bmesh.types.BMesh,
    sx: float,
    sy: float,
    sz: float,
    center: tuple[float, float, float] = (0.0, 0.0, 0.0),
    mat_idx: int = 0,
    bevel: float = 0.0,
) -> None:
    mat = Matrix.Translation(center) @ Matrix.Diagonal((sx, sy, sz, 1.0))
    ret = bmesh.ops.create_cube(bm, size=1.0, matrix=mat)
    verts = ret["verts"]
    edges = list({e for v in verts for e in v.link_edges})
    faces = list({f for v in verts for f in v.link_faces})
    for f in faces:
        f.material_index = mat_idx
    if bevel > 0.0:
        bev = bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=2, affect="EDGES", clamp_overlap=True)
        for f in bev["faces"]:
            f.material_index = mat_idx


def create_corinthian_column_mesh(
    name: str,
    total_height: float,
    radius: float,
    mat_trim: bpy.types.Material,
    mat_stone: bpy.types.Material,
    *,
    with_pedestal: bool = True,
    flutes: int = 20,
) -> bpy.types.Mesh:
    """Fluted Corinthian column matching the photo: plinth, Attic base, 20 flutes, acanthus capital."""
    if name in bpy.data.meshes:
        return bpy.data.meshes[name]
    bm = bmesh.new()
    z = 0.0

    # Stepped limestone plinth/pedestal
    if with_pedestal:
        pw = radius * 3.15
        _box_bm(bm, pw, pw, 0.16, (0, 0, z + 0.08), mat_idx=1, bevel=0.015)
        z += 0.16
        _box_bm(bm, pw * 0.88, pw * 0.88, 0.62, (0, 0, z + 0.31), mat_idx=1, bevel=0.018)
        z += 0.62
        _box_bm(bm, pw * 0.96, pw * 0.96, 0.14, (0, 0, z + 0.07), mat_idx=0, bevel=0.02)
        z += 0.14

    # Square base plinth + Attic molded base (lower torus, scotia, upper torus)
    bw = radius * 2.55
    _box_bm(bm, bw, bw, 0.12, (0, 0, z + 0.06), mat_idx=0, bevel=0.012)
    z += 0.12
    attic = [
        (radius * 1.24, 0.0), (radius * 1.28, 0.05), (radius * 1.22, 0.10),
        (radius * 1.09, 0.16), (radius * 1.15, 0.22), (radius * 1.13, 0.27),
        (radius * 1.04, 0.32),
    ]
    _lathe_bm(bm, attic, sides=28, mat_idx=0, z_offset=z)
    z += 0.32

    # Crisp 24-flute classical Corinthian shaft (flat fillet + deep concave channel per flute.)
    cap_h = radius * 2.45
    shaft_h = max(0.8, total_height - z - cap_h)
    steps_z = 8
    # 4 angular points per flute: outer fillet L, inner groove edge L, groove bottom, inner groove edge R
    pts_per_flute = 4
    ang_n = flutes * pts_per_flute
    shaft_rings = []
    for kz in range(steps_z + 1):
        t = kz / steps_z
        zz = z + t * shaft_h
        ent = 1.0 - 0.11 * (t ** 1.45) + 0.016 * math.sin(math.pi * t)
        fdepth = 0.088 if (0.05 < t < 0.95) else 0.0
        ring = []
        for fl in range(flutes):
            base_a = fl * TAU / flutes
            da = TAU / flutes
            sub = [
                (0.0, 1.0),
                (0.22, 1.0),
                (0.50, 1.0 - fdepth),
                (0.78, 1.0 - fdepth * 0.45),
            ]
            for frac, rmult in sub:
                a = base_a + frac * da
                r = radius * ent * rmult
                ring.append(bm.verts.new((r * math.cos(a), r * math.sin(a), zz)))
        shaft_rings.append(ring)
    for kz in range(steps_z):
        r0, r1 = shaft_rings[kz], shaft_rings[kz + 1]
        for i in range(ang_n):
            j = (i + 1) % ang_n
            f = bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
            f.material_index = 0
            # Keep flute fillets crisp (flat-shaded on fillets, smooth inside concave channels)
            f.smooth = (i % pts_per_flute) in (1, 2)
    z += shaft_h

    # Astragal collar + flared Corinthian bell capital
    r_top = radius * 0.89
    bell = [
        (r_top * 1.08, 0.0), (r_top * 1.13, 0.06), (r_top * 0.98, 0.13),
        (r_top * 1.06, cap_h * 0.42), (r_top * 1.24, cap_h * 0.72), (r_top * 1.44, cap_h * 0.86),
    ]
    _lathe_bm(bm, bell, sides=24, mat_idx=0, z_offset=z)

    # Two staggered tiers of outward-curling sculpted acanthus leaves (real curved multi-rib leaf strips.)
    for tier, (n_leaf, h_frac, base_r, leaf_h, curl_out) in enumerate([
        (8, 0.08, r_top * 1.02, cap_h * 0.48, r_top * 0.34),
        (8, 0.30, r_top * 1.10, cap_h * 0.50, r_top * 0.42),
    ]):
        for i in range(n_leaf):
            a = (i + 0.5 * tier) * TAU / n_leaf
            ca, sa = math.cos(a), math.sin(a)
            tx, ty = -sa, ca
            # 4 height stations x 3 width stations forming a curved, ribbed, outward-curling acanthus leaf
            l_rows = []
            for kv, (vf, wf, rf_out, ridge_bump) in enumerate([
                (0.0, 0.24, 0.0, 0.03),
                (0.45, 0.27, curl_out * 0.38, 0.05),
                (0.80, 0.22, curl_out * 0.85, 0.06),
                (1.00, 0.09, curl_out * 1.12, 0.02),
            ]):
                zz = z + cap_h * h_frac + vf * leaf_h - (0.06 * leaf_h if kv == 3 else 0.0)
                rr = base_r + rf_out
                row = []
                for ku, u_side in enumerate((-1.0, 0.0, 1.0)):
                    r_here = rr + (ridge_bump * r_top if ku == 1 else -0.04 * r_top)
                    w_here = u_side * wf * r_top
                    row.append(bm.verts.new((ca * r_here + tx * w_here, sa * r_here + ty * w_here, zz)))
                l_rows.append(row)
            for kv in range(3):
                for ku in range(2):
                    f = bm.faces.new((l_rows[kv][ku], l_rows[kv][ku + 1], l_rows[kv + 1][ku + 1], l_rows[kv + 1][ku]))
                    f.material_index = 0
                    f.smooth = True

    # Four sculpted corner volute scrolls curling beneath the molded concave abacus
    for k in range(4):
        a = (k + 0.5) * math.pi / 2.0
        for s_step, (r_m, z_m, rad_m) in enumerate([(1.25, 0.66, 0.14), (1.42, 0.76, 0.17), (1.52, 0.82, 0.15)]):
            vx, vy = math.cos(a) * r_top * r_m, math.sin(a) * r_top * r_m
            vmat = Matrix.Translation((vx, vy, z + cap_h * z_m)) @ Matrix.Diagonal((r_top * rad_m * 2.0, r_top * rad_m * 2.0, cap_h * 0.14, 1.0))
            ret = bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.5, matrix=vmat)
            for v in ret["verts"]:
                for f in v.link_faces:
                    f.material_index = 0
                    f.smooth = True

    ab_w = r_top * 3.05
    _box_bm(bm, ab_w, ab_w, cap_h * 0.15, (0, 0, z + cap_h * 0.93), mat_idx=0, bevel=0.018)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mat_trim)
    mesh.materials.append(mat_stone)
    mesh.update()
    return mesh


def create_baluster_mesh(name: str, height: float, mat_trim: bpy.types.Material) -> bpy.types.Mesh:
    """Turned round-profile vasiform stone baluster matching the photo."""
    if name in bpy.data.meshes:
        return bpy.data.meshes[name]
    bm = bmesh.new()
    h = height
    profile = [
        (0.068, 0.0), (0.068, h * 0.12), (0.046, h * 0.18),
        (0.064, h * 0.30), (0.074, h * 0.44), (0.058, h * 0.62),
        (0.036, h * 0.76), (0.048, h * 0.84), (0.062, h * 0.92), (0.066, h),
    ]
    _lathe_bm(bm, profile, sides=12, mat_idx=0, cap_bottom=True, cap_top=True)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mat_trim)
    mesh.update()
    return mesh


def add_balustrade_run(
    col: bpy.types.Collection,
    p0: Vector,
    p1: Vector,
    z0: float,
    height: float,
    baluster_mesh: bpy.types.Mesh,
    mat_trim: bpy.types.Material,
    newel_every: float = 4.2,
    prefix: str = "Balustrade",
) -> None:
    """Build bottom plinth rail, contoured handrail, newel piers, and instanced turned balusters."""
    vec = p1 - p0
    length = vec.length
    if length < 0.45:
        return
    ang = math.atan2(vec.y, vec.x)
    mid = (p0 + p1) * 0.5
    u = vec / length

    # Rails & newel piers combined in one clean beveled mesh per run
    bm = bmesh.new()
    rail_b_h = 0.14
    rail_t_h = 0.13
    _box_bm(bm, length, 0.24, rail_b_h, (0, 0, rail_b_h * 0.5), bevel=0.015)
    _box_bm(bm, length + 0.04, 0.28, rail_t_h, (0, 0, height - rail_t_h * 0.5), bevel=0.02)
    n_spans = max(1, round(length / newel_every))
    span_len = length / n_spans
    for i in range(n_spans + 1):
        lx = -length * 0.5 + i * span_len
        _box_bm(bm, 0.34, 0.34, height + 0.04, (lx, 0, (height + 0.04) * 0.5), bevel=0.016)
        _box_bm(bm, 0.40, 0.40, 0.08, (lx, 0, height + 0.08), bevel=0.015)

    # Turned vasiform balusters merged directly into this run's mesh (fast BVH + tiny draw count)
    inner_h = height - rail_b_h - rail_t_h
    bal_profile = [
        (0.068, 0.0), (0.068, inner_h * 0.12), (0.046, inner_h * 0.18),
        (0.064, inner_h * 0.30), (0.074, inner_h * 0.44), (0.058, inner_h * 0.62),
        (0.036, inner_h * 0.76), (0.048, inner_h * 0.84), (0.062, inner_h * 0.92), (0.066, inner_h),
    ]
    for s in range(n_spans):
        a = s * span_len + 0.28
        b = (s + 1) * span_len - 0.28
        if b <= a:
            continue
        count = max(1, int((b - a) / 0.26))
        step = (b - a) / (count + 1)
        for k in range(1, count + 1):
            lx = -length * 0.5 + a + k * step
            rings = []
            for r, zz in bal_profile:
                rings.append([
                    bm.verts.new((lx + r * math.cos(i * TAU / 10), r * math.sin(i * TAU / 10), rail_b_h + zz))
                    for i in range(10)
                ])
            for kz in range(len(rings) - 1):
                r0, r1 = rings[kz], rings[kz + 1]
                for i in range(10):
                    j = (i + 1) % 10
                    f = bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
                    f.material_index = 0
                    f.smooth = True

    mesh = bpy.data.meshes.new(f"{prefix}_Rails")
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mat_trim)
    obj = bpy.data.objects.new(f"{prefix}_Rails", mesh)
    obj.location = (mid.x, mid.y, z0)
    obj.rotation_euler = (0, 0, ang)
    _link(obj, col)


def create_hanging_lantern_mesh(
    name: str,
    mat_bronze: bpy.types.Material,
    mat_glass: bpy.types.Material,
    mat_glow: bpy.types.Material,
) -> bpy.types.Mesh:
    """Ornate cast-bronze hanging carriage lantern matching the photo."""
    if name in bpy.data.meshes:
        return bpy.data.meshes[name]
    bm = bmesh.new()
    # Top ceiling canopy + hanging stem (origin at ceiling mount z=0, hangs down to z=-1.35)
    _lathe_bm(bm, [(0.18, 0.0), (0.14, -0.05), (0.04, -0.09), (0.02, -0.45)], sides=12, mat_idx=0)
    # Ornate tiered crown dome
    _lathe_bm(bm, [(0.05, -0.45), (0.16, -0.54), (0.30, -0.66), (0.34, -0.72)], sides=6, mat_idx=0)
    # 6 bronze corner ribs around hexagonal glass lantern body
    for i in range(6):
        a = i * TAU / 6.0
        r = 0.27
        _box_bm(bm, 0.032, 0.032, 0.52, (r * math.cos(a), r * math.sin(a), -0.96), mat_idx=0)
    # Hexagonal warm bevel glass panels + 3-candle warm brass candelabra cluster inside lantern
    _lathe_bm(bm, [(0.24, -0.72), (0.20, -1.20)], sides=6, mat_idx=1)
    for k in range(3):
        a = k * TAU / 3.0
        cx_c, cy_c = 0.055 * math.cos(a), 0.055 * math.sin(a)
        _lathe_bm(bm, [(0.016, -1.10), (0.015, -0.92)], sides=8, mat_idx=0)
        for v in bm.verts[-16:]:
            v.co.x += cx_c
            v.co.y += cy_c
        _lathe_bm(bm, [(0.008, -0.92), (0.022, -0.87), (0.012, -0.82), (0.002, -0.79)], sides=8, mat_idx=2, cap_top=True, cap_bottom=True)
        for v in bm.verts[-32:]:
            v.co.x += cx_c
            v.co.y += cy_c
    # Bottom sculpted bronze finial
    _lathe_bm(bm, [(0.22, -1.20), (0.12, -1.28), (0.04, -1.36), (0.005, -1.42)], sides=8, mat_idx=0)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for _m in [mat_bronze, mat_glass, mat_glow]:
        mesh.materials.append(_m)
    mesh.update()
    return mesh


def create_parapet_statue_mesh(name: str, mat_trim: bpy.types.Material) -> bpy.types.Mesh:
    """Classical draped white marble human figure for the Crystal Ballroom roof parapet (the photo, NOT a spike!)."""
    if name in bpy.data.meshes:
        return bpy.data.meshes[name]
    bm = bmesh.new()
    # Molded square plinth + classical pedestal
    _box_bm(bm, 0.68, 0.68, 0.32, (0, 0, 0.16), mat_idx=0, bevel=0.025)
    # Draped lower classical robe (wider flowing skirt with soft contrapposto folds, never tapered like an obelisk.)
    robe = [
        (0.30, 0.32), (0.31, 0.68), (0.28, 1.02), (0.24, 1.24),
        (0.29, 1.48), (0.26, 1.64), (0.14, 1.72),
    ]
    _lathe_bm(bm, robe, sides=16, mat_idx=0, cap_top=True)
    # Sculpted shoulders, chest & contrapposto draped mantle (gives true classical human silhouette from afar.)
    for pos, scl in [
        ((0.0, 0.0, 1.54), (0.24, 0.34, 0.20)),      # Broad classical shoulders + draped cloak
        ((0.0, 0.0, 1.88), (0.14, 0.14, 0.17)),      # Rounded classical head (never pointed.)
        ((0.08, -0.24, 1.38), (0.10, 0.12, 0.34)),   # Left arm holding drapery fold
        ((0.12, 0.24, 1.52), (0.10, 0.12, 0.32)),    # Right bent contrapposto arm
        ((0.02, -0.08, 0.85), (0.15, 0.16, 0.44)),   # Draped left knee forward
    ]:
        mat = Matrix.Translation(pos) @ Matrix.Diagonal((*scl, 1.0))
        ret = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0, matrix=mat)
        for v in ret["verts"]:
            for f in v.link_faces:
                f.material_index = 0
                f.smooth = True
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mat_trim)
    mesh.update()
    return mesh


def create_urn_planter_mesh(
    name: str,
    mat_trim: bpy.types.Material,
    mat_foliage: bpy.types.Material,
    mat_flower: bpy.types.Material,
) -> bpy.types.Mesh:
    """Classical fluted limestone garden urn planter with delicate feathered parlor-palm fronds."""
    if name in bpy.data.meshes:
        return bpy.data.meshes[name]
    bm = bmesh.new()
    _box_bm(bm, 0.56, 0.56, 0.16, (0, 0, 0.08), mat_idx=0, bevel=0.015)
    urn = [
        (0.24, 0.16), (0.13, 0.30), (0.16, 0.42), (0.31, 0.62),
        (0.38, 0.84), (0.34, 0.94), (0.43, 1.02), (0.35, 1.04), (0.29, 0.84),
    ]
    _lathe_bm(bm, urn, sides=20, mat_idx=0)
    # 12 arching slender stems carrying dozens of narrow feathered leaflets (real indoor/patio Kentia palm look.)
    for s_idx in range(12):
        a = s_idx * TAU / 12.0 + math.sin(s_idx * 3.1) * 0.18
        ca, sa = math.cos(a), math.sin(a)
        tx, ty = -sa, ca
        stem_len = 0.85 + (s_idx % 3) * 0.22
        pitch = 0.65 + (s_idx % 4) * 0.18
        for k in range(6):
            t = 0.22 + (k / 5.0) * 0.78
            r_stem = 0.05 + t * stem_len * math.cos(pitch * (1.0 - 0.5 * t))
            z_stem = 0.96 + t * stem_len * math.sin(pitch) - 0.22 * (t ** 2) * stem_len
            p_base = Vector((ca * r_stem, sa * r_stem, z_stem))
            # Pair of slender pointed palm leaflets fanning out left & right from the rachis
            l_len = 0.24 * math.sin(math.pi * (0.2 + 0.78 * t))
            for side in (-1.0, 1.0):
                ldir = Vector((ca * 0.45 + tx * side * 0.88, sa * 0.45 + ty * side * 0.88, 0.15 - 0.35 * t)).normalized()
                lside = Vector((-ldir.y, ldir.x, 0.0)).normalized() * 0.022
                p_mid = p_base + ldir * (l_len * 0.55) + Vector((0, 0, 0.015))
                p_tip = p_base + ldir * l_len - Vector((0, 0, 0.03))
                v0 = bm.verts.new(p_base)
                v1 = bm.verts.new(p_mid - lside)
                v2 = bm.verts.new(p_tip)
                v3 = bm.verts.new(p_mid + lside)
                f = bm.faces.new((v0, v1, v2, v3))
                f.material_index = 1
                f.smooth = True
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for _m in [mat_trim, mat_foliage, mat_flower]:
        mesh.materials.append(_m)
    mesh.update()
    return mesh


def create_wrought_iron_railing_mesh(
    name: str,
    length: float,
    height: float,
    mat_iron: bpy.types.Material,
    mat_brass: bpy.types.Material,
) -> bpy.types.Mesh:
    """Open wrought-iron scrollwork porch railing with brass finials matching the photo."""
    if name in bpy.data.meshes:
        return bpy.data.meshes[name]
    bm = bmesh.new()
    # Top contoured handrail + bottom channel bar + end newel posts with brass ball finials
    _box_bm(bm, 0.065, length, 0.045, (0, 0, height - 0.02), mat_idx=0, bevel=0.008)
    _box_bm(bm, 0.045, length, 0.035, (0, 0, 0.12), mat_idx=0)
    for sy in (-length * 0.5, length * 0.5):
        _box_bm(bm, 0.09, 0.09, height + 0.04, (0, sy, height * 0.5), mat_idx=0, bevel=0.01)
        _lathe_bm(bm, [(0.02, height + 0.04), (0.055, height + 0.10), (0.01, height + 0.16)], sides=10, mat_idx=1)
        for v in bm.verts[-30:]:
            v.co.y += sy
    # Vertical iron pickets + decorative center ring medallions every 0.16 m
    n_bars = max(4, int(length / 0.16))
    for i in range(1, n_bars):
        ly = -length * 0.5 + i * (length / n_bars)
        _box_bm(bm, 0.022, 0.022, height - 0.14, (0, ly, 0.12 + (height - 0.14) * 0.5), mat_idx=0)
        if i % 3 == 0:
            # Decorative scrolled ring ornament near top frieze
            _box_bm(bm, 0.02, 0.13, 0.13, (0, ly, height - 0.16), mat_idx=1)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mat_iron)
    mesh.materials.append(mat_brass)
    mesh.update()
    return mesh


def add_pleated_flag(
    col: bpy.types.Collection,
    pos: Vector,
    yaw: float,
    stripe_mats: list[bpy.types.Material],
    mat_brass: bpy.types.Material,
    name: str,
    pole_h: float = 3.8,
) -> None:
    """Create a realistic rippling cloth flag hanging in soft folds from a brass pole with gold finial."""
    bm = bmesh.new()
    # Brass pole + gold finial sphere
    _lathe_bm(bm, [(0.032, 0.0), (0.024, pole_h), (0.055, pole_h + 0.08), (0.01, pole_h + 0.18)], sides=10, mat_idx=0)
    # 3-band folded cloth flag (10x6 grid with gentle sinusoidal breeze & drape folds)
    nx, nz = 10, 6
    fw, fh = 1.25, 0.84
    z_top = pole_h - 0.12
    grid = []
    for iz in range(nz + 1):
        v = iz / nz
        row = []
        for ix in range(nx + 1):
            u = ix / nx
            x = 0.04 + u * fw
            # Natural hanging droop + cloth fold waves
            z = z_top - v * fh - 0.18 * (u ** 1.4) * (0.4 + 0.6 * v)
            y = 0.09 * math.sin(u * 4.5 + v * 1.4) * u + 0.035 * math.cos(u * 9.0 - v * 2.2) * u
            row.append(bm.verts.new((x, y, z)))
        grid.append(row)
    for iz in range(nz):
        band = min(len(stripe_mats) - 1, int((iz / nz) * len(stripe_mats)))
        for ix in range(nx):
            f = bm.faces.new((grid[iz][ix], grid[iz][ix + 1], grid[iz + 1][ix + 1], grid[iz + 1][ix]))
            f.material_index = 1 + band
            f.smooth = True

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mat_brass)
    for m in stripe_mats:
        mesh.materials.append(m)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = pos
    obj.rotation_euler = (0, 0, yaw)
    _link(obj, col)
