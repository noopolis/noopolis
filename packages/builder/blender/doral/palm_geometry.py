"""Procedural 3D Cuban Royal, Date and Coconut palm builders (near/mid/far LODs)."""
import math, random, bpy, bmesh
from mathutils import Matrix, Vector
from palm_materials import make_frond_sheet_mat

def _trunk_spine(height: float, lean_x: float, lean_y: float, curve_amp: float, n_seg: int) -> list[Vector]:
    pts = []
    for i in range(n_seg + 1):
        t = i / n_seg
        x = lean_x * (t ** 1.35) + curve_amp * math.sin(t * math.pi)
        y = lean_y * (t ** 1.35) + curve_amp * 0.45 * math.sin(t * math.pi * 1.4)
        pts.append(Vector((x, y, height * t)))
    return pts


def _build_tube(
    bm: bmesh.types.BMesh,
    spine: list[Vector],
    radii: list[float],
    sides: int,
    mat_idx: int,
    v_scale: float = 1.0,
) -> None:
    uv_layer = bm.loops.layers.uv.verify()
    rings = []
    n = len(spine) - 1
    for i, p in enumerate(spine):
        t = i / max(1, n)
        tan = (spine[min(i + 1, n)] - spine[max(i - 1, 0)]).normalized()
        ref = Vector((1.0, 0.0, 0.0)) if abs(tan.x) < 0.9 else Vector((0.0, 1.0, 0.0))
        sa = tan.cross(ref).normalized()
        sb = tan.cross(sa).normalized()
        r = radii[i]
        ring = [bm.verts.new(p + (sa * math.cos(2 * math.pi * s / sides) + sb * math.sin(2 * math.pi * s / sides)) * r) for s in range(sides)]
        rings.append((ring, t))
    for i in range(n):
        r0, t0 = rings[i]
        r1, t1 = rings[i + 1]
        for s in range(sides):
            sn = (s + 1) % sides
            f = bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
            f.material_index = mat_idx
            f.smooth = True
            u0, u1 = s / sides, (s + 1) / sides
            for lp, uv in zip(f.loops, ((u0, t0 * v_scale), (u1, t0 * v_scale), (u1, t1 * v_scale), (u0, t1 * v_scale))):
                lp[uv_layer].uv = uv


def _add_plumose_frond(
    bm: bmesh.types.BMesh,
    origin: Vector,
    azimuth: float,
    elev_deg: float,
    length: float,
    droop: float,
    width_scale: float,
    wind_vec: Vector,
    mat_rachis: int,
    mat_sheet: int,
    ranks: tuple[tuple[float, float, float], ...],
    n_seg: int,
    rng: random.Random,
) -> None:
    """Real 3D curved rachis + multi-rank arching drooping leaflet curtains (true 3D bottlebrush volume!)."""
    uv_layer = bm.loops.layers.uv.verify()
    dir_xy = Vector((math.cos(azimuth), math.sin(azimuth), 0.0))
    side_xy = Vector((-math.sin(azimuth), math.cos(azimuth), 0.0))
    elev = math.radians(elev_deg)
    twist = rng.uniform(-0.22, 0.22)

    rachis_pts = []
    rachis_rad = []
    for i in range(n_seg + 1):
        t = i / n_seg
        horiz = length * (t * math.cos(elev) + 0.20 * (t ** 2) * (1.0 - abs(math.cos(elev))))
        vert = length * (t * math.sin(elev) - droop * (t ** 2.05))
        p = origin + dir_xy * horiz + Vector((0.0, 0.0, vert)) + wind_vec * (t ** 2.1) * 0.45
        rachis_pts.append(p)
        rachis_rad.append(0.038 * (1.0 - 0.84 * t))
    if n_seg >= 6:
        _build_tube(bm, rachis_pts, rachis_rad, sides=4, mat_idx=mat_rachis)

    # For each side (-1, +1) and each rank (pitch_deg, droop_factor, v_max):
    # build a 2-row curved ribbon extending outward and drooping under gravity.
    for side in (-1.0, 1.0):
        for pitch_deg, r_droop, v_span in ranks:
            pitch = math.radians(pitch_deg + rng.uniform(-6.0, 6.0))
            cols = []
            for i in range(n_seg + 1):
                t = i / n_seg
                p0 = rachis_pts[i]
                tan = (rachis_pts[min(i + 1, n_seg)] - rachis_pts[max(i - 1, 0)]).normalized()
                lat = tan.cross(Vector((0.0, 0.0, 1.0)))
                if lat.length < 1e-4:
                    lat = side_xy
                lat.normalize()
                up = lat.cross(tan).normalized()
                roll = twist * t
                lat_r = lat * math.cos(roll) + up * math.sin(roll)
                up_r = -lat * math.sin(roll) + up * math.cos(roll)

                out_dir = (lat_r * side * math.cos(pitch) + up_r * math.sin(pitch)).normalized()
                # Total curtain reach matches baked 2.0m Y height in texture (1.02m leaflets -> v_span ~ 0.65).
                reach = width_scale * (1.85 * v_span)
                p1 = p0 + out_dir * (reach * 0.52) + Vector((0.0, 0.0, -r_droop * reach * 0.24))
                p2 = p0 + out_dir * reach + Vector((0.0, 0.0, -r_droop * reach * 0.72))
                cols.append((bm.verts.new(p0), bm.verts.new(p1), bm.verts.new(p2), t))

            for i in range(n_seg):
                a0, b0, c0, t0 = cols[i]
                a1, b1, c1, t1 = cols[i + 1]
                for verts, uvs in (
                    ((a0, b0, b1, a1), ((t0, 0.0), (t0, v_span * 0.5), (t1, v_span * 0.5), (t1, 0.0))),
                    ((b0, c0, c1, b1), ((t0, v_span * 0.5), (t0, v_span), (t1, v_span), (t1, v_span * 0.5))),
                ):
                    f = bm.faces.new(verts)
                    f.material_index = mat_sheet
                    f.smooth = True
                    for lp, uv in zip(f.loops, uvs):
                        lp[uv_layer].uv = uv


def build_royal_palm(
    name: str,
    trunk_h: float,
    seed: int,
    mats: dict[str, bpy.types.Material],
    lean=(0.26, -0.14),
    curve_amp=0.15,
    frond_count: int = 32,
    lod: str = "near",
    wind: tuple[float, float] = (0.45, 0.22),
    dead_count: int = 2,
    crown_spread: float = 1.0,
) -> bpy.types.Object:
    rng = random.Random(seed)
    bm = bmesh.new()
    is_near = lod == "near"
    n_t = 22 if is_near else 10
    sides = 16 if is_near else 8

    # Smooth weathered pale taupe-grey trunk with organic bend, basal root flare and fusiform belly.
    spine = _trunk_spine(trunk_h, lean[0], lean[1], curve_amp, n_t)
    thick = rng.uniform(0.92, 1.09)
    radii = [0.255 * thick * (1.0 - 0.24 * (i / n_t)) + 0.085 * math.exp(-(i / n_t) * 13.0) + 0.030 * math.sin(math.pi * (i / n_t) ** 0.85) for i in range(n_t + 1)]
    _build_tube(bm, spine, radii, sides=sides, mat_idx=0)

    # Full smooth olive-emerald crownshaft (1.75m tall) with subtle lower bulge.
    cs_h = 1.72 * rng.uniform(0.92, 1.10)
    top_p = spine[-1]
    top_tan = (spine[-1] - spine[-2]).normalized()
    cs_n = 8 if is_near else 3
    cs_pts = [top_p + top_tan * (cs_h * (i / cs_n)) for i in range(cs_n + 1)]
    cs_r = [0.215 * thick + 0.042 * math.sin(math.pi * (i / cs_n) ** 0.65) - 0.045 * (i / cs_n) for i in range(cs_n + 1)]
    _build_tube(bm, cs_pts, cs_r, sides=14 if is_near else 8, mat_idx=1)

    crown_base = cs_pts[-1]
    wind_vec = Vector((wind[0], wind[1], 0.0))

    # Central emerging spear leaf.
    spear = [crown_base + Vector((0.04 * i + wind[0] * 0.04 * i, 0.02 * i, 0.48 * i)) for i in range(5)]
    _build_tube(bm, spear, [0.036, 0.030, 0.022, 0.014, 0.005], sides=5, mat_idx=1)

    # 4-rank plumose geometry with per-palm wind bend, crown asymmetry and hanging dead fronds.
    ranks_near = ((46.0, 0.62, 0.62), (-16.0, 0.92, 0.66))
    ranks_mid = ((15.0, 0.74, 0.64),)
    ranks = ranks_near if is_near else ranks_mid
    n_fseg = 7 if is_near else 4
    fc = frond_count if is_near else max(18, frond_count - 10)

    golden = math.radians(137.508)
    az_offset = rng.uniform(0.0, math.tau)
    drop_slot = rng.randint(4, max(5, fc - 4))
    for k in range(fc):
        # Natural asymmetrical gap where an old frond recently dropped off.
        if k == drop_slot:
            continue
        tier = k / max(1, fc - 1)
        az = az_offset + k * golden + rng.uniform(-0.22, 0.22)
        elev = (74.0 - 84.0 * (tier ** 0.82)) * crown_spread + rng.uniform(-7.0, 7.0)
        flen = (3.4 + 1.60 * math.sin(math.pi * (0.18 + 0.72 * tier))) * crown_spread * rng.uniform(0.88, 1.12)
        droop = 0.28 + 0.50 * tier + rng.uniform(-0.06, 0.07)
        origin = crown_base - top_tan * (0.16 * tier) + Vector((math.cos(az) * 0.09, math.sin(az) * 0.09, 0.0))
        mat_s = 2 if tier < 0.28 else (3 if tier < 0.80 else 4)
        _add_plumose_frond(
            bm, origin, az, elev, flen, droop, width_scale=0.82, wind_vec=wind_vec,
            mat_rachis=1, mat_sheet=mat_s, ranks=ranks, n_seg=n_fseg, rng=rng,
        )

    # Add 1-2 realistic hanging dried golden-brown dead lower fronds drooping against crownshaft.
    for d_i in range(dead_count if is_near else min(1, dead_count)):
        d_az = az_offset + d_i * 2.4 + rng.uniform(-0.5, 0.5)
        d_orig = crown_base - top_tan * 0.30 + Vector((math.cos(d_az) * 0.14, math.sin(d_az) * 0.14, 0.0))
        _add_plumose_frond(
            bm, d_orig, d_az, elev_deg=-42.0 + rng.uniform(-12.0, 8.0), length=rng.uniform(2.5, 3.2),
            droop=0.88, width_scale=0.66, wind_vec=wind_vec * 0.6,
            mat_rachis=5, mat_sheet=5, ranks=((-24.0, 0.95, 0.56),), n_seg=5, rng=rng,
        )

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    for key in ("trunk", "crownshaft", "royal_young", "royal_mid", "royal_old", "royal_dead"):
        obj.data.materials.append(mats[key])
    return obj


def build_date_palm(
    name: str, trunk_h: float, seed: int, mats: dict[str, bpy.types.Material], lod: str = "near"
) -> bpy.types.Object:
    """Lush Canary Island Date Palm (Phoenix canariensis): stout shaggy trunk + 52 dense arching fronds."""
    rng = random.Random(seed)
    bm = bmesh.new()
    is_near = lod == "near"
    n_t = 16 if is_near else 8
    spine = _trunk_spine(trunk_h, rng.uniform(-0.12, 0.12), rng.uniform(-0.12, 0.12), 0.06, n_t)
    radii = [0.43 * (1.0 - 0.08 * (i / n_t)) + 0.07 * math.exp(-(i / n_t) * 7.0) for i in range(n_t + 1)]
    radii[-1] = 0.50
    radii[-2] = 0.47
    _build_tube(bm, spine, radii, sides=16 if is_near else 8, mat_idx=0, v_scale=1.15)

    crown_base = spine[-1] + Vector((0.0, 0.0, 0.22))
    golden = math.radians(137.508)
    fc = 52 if is_near else 26
    ranks = ((32.0, 0.35, 0.60), (-12.0, 0.50, 0.58)) if is_near else ((12.0, 0.42, 0.60),)
    for k in range(fc):
        tier = k / max(1, fc - 1)
        az = k * golden + rng.uniform(-0.10, 0.10)
        elev = 78.0 - 108.0 * (tier ** 0.90) + rng.uniform(-4.0, 4.0)
        flen = (2.6 + 1.45 * math.sin(math.pi * (0.14 + 0.76 * tier))) * rng.uniform(0.93, 1.07)
        droop = 0.18 + 0.38 * tier
        origin = crown_base + Vector((math.cos(az) * 0.24, math.sin(az) * 0.24, -0.45 * tier))
        mat_s = 2 if tier < 0.22 else (3 if tier < 0.80 else 4)
        _add_plumose_frond(
            bm, origin, az, elev, flen, droop, width_scale=0.72, wind_vec=Vector((0.15, 0.08, 0.0)),
            mat_rachis=1, mat_sheet=mat_s, ranks=ranks, n_seg=6 if is_near else 3, rng=rng,
        )

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    for key in ("date_trunk", "crownshaft", "date_young", "date_mid", "date_old"):
        obj.data.materials.append(mats[key])
    return obj


def build_coconut_palm(
    name: str, trunk_h: float, seed: int, mats: dict[str, bpy.types.Material], lod: str = "near"
) -> bpy.types.Object:
    """Graceful curved Coconut Palm (Cocos nucifera) with lush drooping fronds and coconuts."""
    rng = random.Random(seed)
    bm = bmesh.new()
    is_near = lod == "near"
    n_t = 20 if is_near else 10
    spine = _trunk_spine(trunk_h, 1.45, -0.42, 0.58, n_t)
    radii = [0.22 * (1.0 - 0.34 * (i / n_t)) + 0.08 * math.exp(-(i / n_t) * 10.0) for i in range(n_t + 1)]
    _build_tube(bm, spine, radii, sides=14 if is_near else 8, mat_idx=0, v_scale=1.3)

    crown_base = spine[-1]
    if is_near:
        for c_idx in range(6):
            ang = c_idx * (2.0 * math.pi / 6.0)
            pos = crown_base + Vector((math.cos(ang) * 0.22, math.sin(ang) * 0.22, -0.24 - 0.05 * (c_idx % 2)))
            bmesh.ops.create_icosphere(bm, subdivisions=2, radius=0.115, matrix=Matrix.Translation(pos))
        for f in bm.faces:
            if f.material_index == 0 and f.calc_center_median().z > trunk_h - 0.45 and len(f.verts) == 3:
                f.material_index = 1

    golden = math.radians(137.508)
    fc = 26 if is_near else 16
    ranks = ((24.0, 0.72, 0.70), (-15.0, 0.92, 0.72)) if is_near else ((8.0, 0.80, 0.70),)
    for k in range(fc):
        tier = k / max(1, fc - 1)
        az = k * golden + rng.uniform(-0.15, 0.15)
        elev = 65.0 - 98.0 * (tier ** 0.86) + rng.uniform(-5.0, 5.0)
        flen = (2.8 + 1.55 * math.sin(math.pi * (0.18 + 0.72 * tier))) * rng.uniform(0.92, 1.08)
        droop = 0.30 + 0.52 * tier
        origin = crown_base + Vector((math.cos(az) * 0.11, math.sin(az) * 0.11, -0.22 * tier))
        mat_s = 2 if tier < 0.28 else (3 if tier < 0.76 else 4)
        _add_plumose_frond(
            bm, origin, az, elev, flen, droop, width_scale=0.78, wind_vec=Vector((0.45, 0.20, 0.0)),
            mat_rachis=1, mat_sheet=mat_s, ranks=ranks, n_seg=6 if is_near else 3, rng=rng,
        )

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    for key in ("date_trunk", "crownshaft", "royal_young", "royal_mid", "royal_old"):
        obj.data.materials.append(mats[key])
    return obj


def build_far_cross(name: str, height: float, radius: float, sprite_png: str) -> bpy.types.Object:
    mat = make_frond_sheet_mat(name + "_mat", sprite_png, translucency=0.0, roughness=0.65)
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()
    for a in (0.0, math.pi / 3.0, 2.0 * math.pi / 3.0):
        dx, dy = math.cos(a) * radius, math.sin(a) * radius
        v0, v1, v2, v3 = bm.verts.new((-dx, -dy, 0.0)), bm.verts.new((dx, dy, 0.0)), bm.verts.new((dx, dy, height)), bm.verts.new((-dx, -dy, height))
        f = bm.faces.new((v0, v1, v2, v3))
        for lp, uv in zip(f.loops, ((0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0))):
            lp[uv_layer].uv = uv
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj


def render_far_sprite(scene: bpy.types.Scene, target_obj: bpy.types.Object, all_objs: list[bpy.types.Object], total_h: float, out_png: str) -> str:
    for o in all_objs:
        o.hide_render = (o != target_obj)
    scene.render.film_transparent = True
    scene.render.resolution_x = 512
    scene.render.resolution_y = 512
    scene.cycles.samples = 24
    cam_d = bpy.data.cameras.new("FarBake")
    cam_d.type = "ORTHO"
    cam_d.ortho_scale = total_h * 1.05
    cam_o = bpy.data.objects.new("FarBake", cam_d)
    scene.collection.objects.link(cam_o)
    cam_o.location = (0.0, -24.0, total_h * 0.5)
    cam_o.rotation_euler = (math.pi / 2.0, 0.0, 0.0)
    scene.camera = cam_o
    scene.render.filepath = out_png
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam_o, do_unlink=True)
    for o in all_objs:
        o.hide_render = False
    return out_png


