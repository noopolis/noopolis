"""Main Hall (Erdgeschoss & 1. OG): open multi-level atrium, panoramic lifts, grounded escalators, warm shops & departure board."""
import math
import bpy
from mathutils import Vector
from hbf_upper import MeshBucket, add_citylight_vitrine, add_ticket_machine, to_blender


def _panoramic_lift(b: MeshBucket, s: float, t: float, z0: float, z1: float, phone: bool) -> None:
    segs = 8 if phone else 12
    rad = 1.62
    levels = [z0 + 0.15, z0 + 4.4, z0 + 9.2, z1 - 0.15]
    for k in range(segs):
        a0, a1 = 2.0 * math.pi * k / segs, 2.0 * math.pi * (k + 1) / segs
        p0 = to_blender(s + rad * math.cos(a0), t + rad * math.sin(a0), z0)
        p1 = to_blender(s + rad * math.cos(a1), t + rad * math.sin(a1), z0)
        p2 = to_blender(s + rad * math.cos(a1), t + rad * math.sin(a1), z1)
        p3 = to_blender(s + rad * math.cos(a0), t + rad * math.sin(a0), z1)
        b.quad("glass_clear", [p0, p1, p2, p3])
        if k % 2 == 0:
            b.tube("steel_dark", p0, p3, 0.052, 5)
    for zl in levels:
        for dz in (-0.12, 0.12):
            for k in range(segs):
                a0, a1 = 2.0 * math.pi * k / segs, 2.0 * math.pi * (k + 1) / segs
                q0 = to_blender(s + (rad + 0.06) * math.cos(a0), t + (rad + 0.06) * math.sin(a0), zl + dz)
                q1 = to_blender(s + (rad + 0.06) * math.cos(a1), t + (rad + 0.06) * math.sin(a1), zl + dz)
                b.tube("steel_dark", q0, q1, 0.062, 5)
    cab_z = z0 + 5.2
    b.cylinder("aluminum_fascia", to_blender(s, t, cab_z), 1.32, 1.32, 0.16, segs)
    b.cylinder("aluminum_fascia", to_blender(s, t, cab_z + 2.35), 1.32, 1.32, 0.18, segs)
    b.cylinder("led_white", to_blender(s, t, cab_z + 2.22), 0.95, 0.95, 0.06, segs)


def _escalator_run(b: MeshBucket, p_bot: Vector, p_top: Vector, width: float = 1.45, phone: bool = False) -> None:
    d = p_top - p_bot
    horiz = math.hypot(d.x, d.y)
    length = d.length
    if length < 0.5 or horiz < 0.2:
        return
    yaw = math.atan2(d.y, d.x)
    pitch = -math.atan2(d.z, horiz)
    mid = (p_bot + p_top) * 0.5
    b.box("aluminum_fascia", mid - Vector((0, 0, 0.42)), (length, width, 0.72), yaw=yaw, pitch=pitch, bevel=0.03)
    b.box("steel_dark", mid - Vector((0, 0, 0.04)), (length, width - 0.22, 0.08), yaw=yaw, pitch=pitch)
    # Brushed stainless landing comb plates at both ends so every escalator lands cleanly!
    b.box("stainless", p_bot + Vector((0, 0, 0.03)), (0.9, width, 0.06), yaw=yaw)
    b.box("stainless", p_top + Vector((0, 0, 0.03)), (0.9, width, 0.06), yaw=yaw)
    nx, ny = -d.y / horiz, d.x / horiz
    for side in (-1.0, 1.0):
        off = Vector((nx * side * (width * 0.46), ny * side * (width * 0.46), 0.0))
        b.quad("glass_clear", [
            p_bot + off + Vector((0, 0, 0.06)), p_top + off + Vector((0, 0, 0.06)),
            p_top + off + Vector((0, 0, 0.92)), p_bot + off + Vector((0, 0, 0.92)),
        ])
        b.box("rubber_black", mid + off + Vector((0, 0, 0.95)), (length + 0.1, 0.09, 0.07), yaw=yaw, pitch=pitch, bevel=0.02)
        if not phone:
            b.box("stainless", mid + off + Vector((0, 0, 0.04)), (length, 0.10, 0.10), yaw=yaw, pitch=pitch)


def _gallery_balustrade(b: MeshBucket, p0: Vector, p1: Vector) -> None:
    d = p1 - p0
    length = math.hypot(d.x, d.y)
    if length < 0.2:
        return
    yaw = math.atan2(d.y, d.x)
    mid = (p0 + p1) * 0.5
    b.box("steel_dark", mid + Vector((0, 0, 0.06)), (length, 0.08, 0.12), yaw=yaw)
    b.quad("glass_clear", [
        p0 + Vector((0, 0, 0.12)), p1 + Vector((0, 0, 0.12)),
        p1 + Vector((0, 0, 1.06)), p0 + Vector((0, 0, 1.06)),
    ])
    b.tube("stainless", p0 + Vector((0, 0, 1.08)), p1 + Vector((0, 0, 1.08)), 0.030, 6)


def _shopfront_bay(b: MeshBucket, s: float, t: float, z0: float, face_sign: float, width: float, fascia_mat: str, phone: bool) -> None:
    """Warm-lit invented station shopfront with recessed shelves, counter, warm glow and clean colored fascia."""
    depth = 4.4
    b.box("concrete_smooth", to_blender(s - face_sign * depth * 0.5, t, z0 + 3.22), (depth, width, 0.12))
    for dt_wall in (-width * 0.5 + 0.12, width * 0.5 - 0.12):
        b.box("concrete_smooth", to_blender(s - face_sign * depth * 0.5, t + dt_wall, z0 + 1.6), (depth, 0.18, 3.15))
    b.box("warm_shop", to_blender(s - face_sign * (depth - 0.18), t, z0 + 1.65), (0.18, width - 0.5, 2.95))
    # Interior warm display shelves & sales counter visible through the clear glass front
    b.box("wood_bench", to_blender(s - face_sign * 1.5, t, z0 + 0.50), (0.85, width * 0.68, 0.98), bevel=0.02)
    if not phone:
        for sz in (1.15, 1.85, 2.45):
            b.box("warm_shelf", to_blender(s - face_sign * 3.5, t, z0 + sz), (0.55, width * 0.78, 0.08))
    b.box("led_white", to_blender(s - face_sign * 1.3, t, z0 + 3.12), (0.85, width - 1.0, 0.06))
    b.box("steel_dark", to_blender(s, t, z0 + 3.38), (0.32, width, 0.54), bevel=0.02)
    b.quad("glass_clear", [
        to_blender(s, t - width * 0.48, z0 + 0.02), to_blender(s, t + width * 0.48, z0 + 0.02),
        to_blender(s, t + width * 0.48, z0 + 3.10), to_blender(s, t - width * 0.48, z0 + 3.10),
    ])
    for dt in (-width * 0.48, -width * 0.16, width * 0.16, width * 0.48):
        b.box("steel_dark", to_blender(s, t + dt, z0 + 1.56), (0.11, 0.08, 3.12))
    fx = s + face_sign * 0.18
    t0, t1, z_a, z_b = t - width * 0.44, t + width * 0.44, z0 + 3.12, z0 + 3.68
    q = ([to_blender(fx, t1, z_a), to_blender(fx, t0, z_a), to_blender(fx, t0, z_b), to_blender(fx, t1, z_b)] if face_sign > 0 else
         [to_blender(fx, t0, z_a), to_blender(fx, t1, z_a), to_blender(fx, t1, z_b), to_blender(fx, t0, z_b)])
    b.quad(fascia_mat, q, (0.0, 0.0, 1.0, 1.0))


def _big_departure_board(b: MeshBucket, s: float, t: float, z: float) -> None:
    w, h = 7.8, 3.5
    b.box("steel_dark", to_blender(s, t, z), (w + 0.36, 0.36, h + 0.36), bevel=0.04)
    for ds in (-3.2, 3.2):
        b.tube("steel_dark", to_blender(s + ds, t, z + h * 0.5), to_blender(s + ds, t, z + h * 0.5 + 3.6), 0.055, 6)
    for sgn in (1.0, -1.0):
        ty = t + sgn * 0.20
        sa, sb, za, zb = s - w * 0.5, s + w * 0.5, z - h * 0.5, z + h * 0.5
        q = ([to_blender(sa, ty, za), to_blender(sb, ty, za), to_blender(sb, ty, zb), to_blender(sa, ty, zb)] if sgn > 0 else
             [to_blender(sb, ty, za), to_blender(sa, ty, za), to_blender(sa, ty, zb), to_blender(sb, ty, zb)])
        b.quad("departure_board", q, (0.0, 0.0, 1.0, 1.0))

    cs, ct, cz = s + w * 0.5 + 1.45, t, z + 0.6
    b.tube("steel_dark", to_blender(cs, ct, cz + 0.58), to_blender(cs, ct, cz + 3.2), 0.045, 6)
    b.box("steel_dark", to_blender(cs, ct, cz), (1.16, 0.24, 1.16), bevel=0.06)
    for sgn in (1.0, -1.0):
        ty, r = ct + sgn * 0.13, 0.54
        q = ([to_blender(cs - r, ty, cz - r), to_blender(cs + r, ty, cz - r),
              to_blender(cs + r, ty, cz + r), to_blender(cs - r, ty, cz + r)] if sgn > 0 else
             [to_blender(cs + r, ty, cz - r), to_blender(cs - r, ty, cz - r),
              to_blender(cs - r, ty, cz + r), to_blender(cs + r, ty, cz + r)])
        b.quad("clock_face", q, (0.0, 0.0, 1.0, 1.0))


def _hanging_dir_sign(b: MeshBucket, s: float, t: float, z: float) -> None:
    """Suspended dark-navy concourse directional wayfinding sign."""
    b.box("db_blue", to_blender(s, t, z), (3.6, 0.22, 0.80), bevel=0.02)
    for ds in (-1.3, 1.3):
        b.tube("steel_dark", to_blender(s + ds, t, z + 0.4), to_blender(s + ds, t, z + 2.4), 0.03, 4)
    for sgn in (1.0, -1.0):
        ty = t + sgn * 0.12
        q = ([to_blender(s - 1.75, ty, z - 0.37), to_blender(s + 1.75, ty, z - 0.37),
              to_blender(s + 1.75, ty, z + 0.37), to_blender(s - 1.75, ty, z + 0.37)] if sgn > 0 else
             [to_blender(s + 1.75, ty, z - 0.37), to_blender(s - 1.75, ty, z - 0.37),
              to_blender(s - 1.75, ty, z + 0.37), to_blender(s + 1.75, ty, z + 0.37)])
        b.quad("sign_dir", q, (0.0, 0.0, 1.0, 1.0))


def build_main_hall(col: bpy.types.Collection, mats: dict[str, bpy.types.Material], phone: bool = False) -> list[bpy.types.Object]:
    b = MeshBucket(col, mats)
    eg_z, og_z = 0.28, 4.65
    well_s, well_t = 10.8, 28.0
    hall_s, hall_t = 20.0, 79.0

    # 1. Erdgeschoss concourse floor (stone tile granite + dark granite bands)
    for t0, t1 in ((-hall_t, -well_t), (well_t, hall_t)):
        b.quad("granite_light", [to_blender(-hall_s, t0, eg_z), to_blender(hall_s, t0, eg_z),
                                 to_blender(hall_s, t1, eg_z), to_blender(-hall_s, t1, eg_z)])
        for ds in (-13.0, -6.5, 6.5, 13.0):
            b.quad("granite_dark", [to_blender(ds - 0.65, t0, eg_z + 0.01), to_blender(ds + 0.65, t0, eg_z + 0.01),
                                    to_blender(ds + 0.65, t1, eg_z + 0.01), to_blender(ds - 0.65, t1, eg_z + 0.01)])
    for s0, s1 in ((-hall_s, -well_s), (well_s, hall_s)):
        b.quad("granite_light", [to_blender(s0, -well_t, eg_z), to_blender(s1, -well_t, eg_z),
                                 to_blender(s1, well_t, eg_z), to_blender(s0, well_t, eg_z)])
    # Sunken dark atrium light-well recess floor with tracks visible below
    b.quad("slab_track", [to_blender(-well_s, -well_t, 0.06), to_blender(well_s, -well_t, 0.06),
                          to_blender(well_s, well_t, 0.06), to_blender(-well_s, well_t, 0.06)])
    for ds in (-7.2, -3.6, 3.6, 7.2):
        for r_off in (-0.72, 0.72):
            b.tube("steel_rail", to_blender(ds + r_off, -well_t, 0.12), to_blender(ds + r_off, well_t, 0.12), 0.045, 4)
    for br_t in (-12.5, 12.5):
        b.box("granite_light", to_blender(0.0, br_t, eg_z - 0.12), (well_s * 2.0, 4.2, 0.28), bevel=0.02)
        for side in (-2.05, 2.05):
            _gallery_balustrade(b, to_blender(-well_s, br_t + side, eg_z), to_blender(well_s, br_t + side, eg_z))

    # 2. 1. OG Shopping Gallery decks with grooved brushed-silver aluminum fascia, LED soffits & glass balustrades
    fascia_h = 1.25
    for s0, s1 in ((-hall_s, -well_s), (well_s, hall_s)):
        cx, w = 0.5 * (s0 + s1), s1 - s0
        b.box("granite_light", to_blender(cx, 0.0, og_z - 0.18), (w, hall_t * 1.92, 0.36))
        b.box("led_white", to_blender(cx, 0.0, og_z - 0.42), (0.45, hall_t * 1.85, 0.08))
        b.box("led_white", to_blender(cx, 0.0, 8.78), (0.45, hall_t * 1.85, 0.08))
        edge_s = well_s if s0 > 0 else -well_s
        b.box("aluminum_fascia", to_blender(edge_s, 0.0, og_z - fascia_h * 0.5), (0.28, hall_t * 1.92, fascia_h), bevel=0.02)
        _gallery_balustrade(b, to_blender(edge_s, -hall_t * 0.95, og_z), to_blender(edge_s, hall_t * 0.95, og_z))

    for t_c in (-40.0, 40.0):
        b.box("granite_light", to_blender(0.0, t_c, og_z - 0.18), (well_s * 2.0, 16.0, 0.36))
        for edge_t in (t_c - 8.0, t_c + 8.0):
            b.box("aluminum_fascia", to_blender(0.0, edge_t, og_z - fascia_h * 0.5), (well_s * 2.0, 0.28, fascia_h), bevel=0.02)
            _gallery_balustrade(b, to_blender(-well_s, edge_t, og_z), to_blender(well_s, edge_t, og_z))

    # Upper +10 m gallery landing bridge at t = -25 & +25 so upper escalators land solidly inside the deck (ZERO floating ends!)
    for t_br in (-25.0, 25.0):
        b.box("concrete_smooth", to_blender(0.0, t_br, 9.75), (well_s * 2.0, 6.2, 1.25))
        b.box("aluminum_fascia", to_blender(0.0, t_br + (3.15 if t_br < 0 else -3.15), 9.75), (well_s * 2.0, 0.24, 1.28), bevel=0.02)

    for edge_s in (-well_s, well_s):
        _gallery_balustrade(b, to_blender(edge_s, -well_t, eg_z), to_blender(edge_s, well_t, eg_z))
    for edge_t in (-well_t, well_t):
        _gallery_balustrade(b, to_blender(-well_s, edge_t, eg_z), to_blender(well_s, edge_t, eg_z))

    # 3. Six cylindrical panoramic glass lifts (Panorama-Aufzuege)
    for ls in (-well_s - 0.6, well_s + 0.6):
        for lt in (-22.0, 0.0, 22.0):
            _panoramic_lift(b, ls, lt, eg_z, 13.8, phone)

    # 4. Crisscrossing grounded glass-sided escalator banks (EG <-> 1. OG <-> +10 m Stadtbahn landing)
    _escalator_run(b, to_blender(-5.5, 29.0, eg_z), to_blender(-5.5, 33.0, og_z), 1.45, phone)
    _escalator_run(b, to_blender(-3.6, 29.0, eg_z), to_blender(-3.6, 33.0, og_z), 1.45, phone)
    _escalator_run(b, to_blender(5.5, -29.0, eg_z), to_blender(5.5, -33.0, og_z), 1.45, phone)
    _escalator_run(b, to_blender(3.6, -29.0, eg_z), to_blender(3.6, -33.0, og_z), 1.45, phone)
    _escalator_run(b, to_blender(-6.2, 33.0, og_z), to_blender(-6.2, 24.5, 9.85), 1.45, phone)
    _escalator_run(b, to_blender(6.2, -33.0, og_z), to_blender(6.2, -24.5, 9.85), 1.45, phone)

    # 5. Smooth light-grey tubular steel V-struts supporting the +10 m Stadtbahn bridges
    for ps in (-11.2, 11.2):
        for pt in (-30.0, -8.0, 14.0):
            b.cylinder("concrete_column", to_blender(ps, pt, eg_z + 2.2), 0.56, 0.56, 4.4, 16)
            b.tube("steel_strut", to_blender(ps, pt, og_z), to_blender(ps - 2.4, pt - 3.0, 9.0), 0.34, 12)
            b.tube("steel_strut", to_blender(ps, pt, og_z), to_blender(ps + 2.4, pt + 3.0, 9.0), 0.34, 12)

    # 6. Rich warm-lit invented shopfronts along BOTH Erdgeschoss & 1. OG east & west galleries (no brand logos)
    shop_mats = ["shop_bakery", "shop_cafe", "shop_books", "shop_travel", "shop_flowers", "shop_bistro"]
    for side_idx, (wall_s, face_sgn) in enumerate([(-19.5, 1.0), (19.5, -1.0)]):
        for z_fl in (eg_z, og_z):
            for k, t_pos in enumerate((-62.0, -48.0, -34.0, -14.0, 14.0, 34.0, 48.0, 62.0)):
                mat_k = shop_mats[(k + side_idx * 2 + (1 if z_fl > 2.0 else 0)) % len(shop_mats)]
                _shopfront_bay(b, wall_s, t_pos, z_fl, face_sgn, 11.2, mat_k, phone)

    # 7. Big Hall Master Departure Boards + Large Round White Hall Clocks
    _big_departure_board(b, 0.0, -29.5, 6.8)
    _big_departure_board(b, 0.0, 29.5, 6.8)

    # 8. Rich hall street furniture: hanging blue directional signs, backlit Citylight posters, ticket kiosks, benches, bins, cafe tables!
    posters = ["poster_1", "poster_2", "poster_3"]
    for idx_h, t_h in enumerate((-50.0, -18.0, 18.0, 50.0)):
        _hanging_dir_sign(b, -14.8, t_h, og_z + 3.45)
        _hanging_dir_sign(b, 14.8, t_h, og_z + 3.45)
        _hanging_dir_sign(b, 0.0, t_h, eg_z + 3.35)
        add_citylight_vitrine(b, to_blender(-14.2, t_h, og_z), 0.0, posters[idx_h % 3])
        add_citylight_vitrine(b, to_blender(14.2, t_h, og_z), 0.0, posters[(idx_h + 1) % 3])
        add_citylight_vitrine(b, to_blender(-14.2, t_h, eg_z), 0.0, posters[(idx_h + 2) % 3])
        b.cylinder("stainless", to_blender(-12.6, t_h + 3.0, og_z + 0.52), 0.24, 0.24, 1.04, 10)
        b.cylinder("stainless", to_blender(12.6, t_h - 3.0, og_z + 0.52), 0.24, 0.24, 1.04, 10)
        if not phone:
            # Concourse & gallery benches + cafe tables + ticket machines
            b.box("wood_bench", to_blender(-12.8, t_h - 4.0, og_z + 0.45), (0.56, 2.6, 0.06), bevel=0.02)
            b.box("steel_dark", to_blender(-12.8, t_h - 4.0, og_z + 0.22), (0.50, 2.4, 0.08))
            b.cylinder("wood_bench", to_blender(15.6, t_h + 4.5, og_z + 0.75), 0.46, 0.46, 0.05, 10)
            b.cylinder("steel_dark", to_blender(15.6, t_h + 4.5, og_z + 0.37), 0.05, 0.18, 0.74, 8)
            add_ticket_machine(b, to_blender(14.6, t_h + 6.0, eg_z), math.pi * 0.5)

    # 9. Freestanding round white station clocks near entrances
    for t_clk in (-68.0, 68.0):
        b.cylinder("steel_dark", to_blender(2.6, t_clk, eg_z + 1.8), 0.08, 0.08, 3.6, 10)
        b.box("steel_dark", to_blender(2.6, t_clk, eg_z + 4.1), (1.02, 0.22, 1.02), bevel=0.05)
        for sgn in (-1.0, 1.0):
            ty, r = t_clk + sgn * 0.12, 0.47
            q = ([to_blender(2.6 - r, ty, eg_z + 4.1 - r), to_blender(2.6 + r, ty, eg_z + 4.1 - r),
                  to_blender(2.6 + r, ty, eg_z + 4.1 + r), to_blender(2.6 - r, ty, eg_z + 4.1 + r)] if sgn > 0 else
                 [to_blender(2.6 + r, ty, eg_z + 4.1 - r), to_blender(2.6 - r, ty, eg_z + 4.1 - r),
                  to_blender(2.6 - r, ty, eg_z + 4.1 + r), to_blender(2.6 + r, ty, eg_z + 4.1 + r)])
            b.quad("clock_face", q, (0.0, 0.0, 1.0, 1.0))

    return b.finalize("MainHall", uv_tile_m=2.4)
