"""Main Hall (EG & 1. OG): dark polished granite concourse, open escalator wells with glass rails, two rows of warm shops, hanging banners, info pillars & board."""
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
            b.tube("steel_dark", p0, p3, 0.055, 5)
    for zl in levels:
        for dz in (-0.12, 0.12):
            for k in range(segs):
                a0, a1 = 2.0 * math.pi * k / segs, 2.0 * math.pi * (k + 1) / segs
                q0 = to_blender(s + (rad + 0.06) * math.cos(a0), t + (rad + 0.06) * math.sin(a0), zl + dz)
                q1 = to_blender(s + (rad + 0.06) * math.cos(a1), t + (rad + 0.06) * math.sin(a1), zl + dz)
                b.tube("steel_dark", q0, q1, 0.064, 5)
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
    b.box("aluminum_fascia", mid - Vector((0, 0, 0.44)), (length, width, 0.76), yaw=yaw, pitch=pitch, bevel=0.03)
    b.box("steel_dark", mid - Vector((0, 0, 0.04)), (length, width - 0.22, 0.08), yaw=yaw, pitch=pitch)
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


def _gallery_balustrade(b: MeshBucket, p0: Vector, p1: Vector, blue_panel: bool = False) -> None:
    d = p1 - p0
    length = math.hypot(d.x, d.y)
    if length < 0.2:
        return
    yaw = math.atan2(d.y, d.x)
    mid = (p0 + p1) * 0.5
    b.box("steel_dark", mid + Vector((0, 0, 0.06)), (length, 0.08, 0.12), yaw=yaw)
    if blue_panel:
        b.box("db_blue", mid + Vector((0, 0, 0.52)), (length, 0.08, 0.88), yaw=yaw, bevel=0.015)
    else:
        b.quad("glass_clear", [
            p0 + Vector((0, 0, 0.12)), p1 + Vector((0, 0, 0.12)),
            p1 + Vector((0, 0, 1.08)), p0 + Vector((0, 0, 1.08)),
        ])
    b.tube("stainless", p0 + Vector((0, 0, 1.10)), p1 + Vector((0, 0, 1.10)), 0.032, 6)


def _shopfront_bay(b: MeshBucket, s: float, t: float, z0: float, face_sign: float, width: float, fascia_mat: str, phone: bool) -> None:
    """Warm-lit invented Berlin station shopfront with crisp DIN fascia, glowing back-wall, counter & shelves."""
    depth = 4.6
    b.box("ceiling_dark", to_blender(s - face_sign * depth * 0.5, t, z0 + 3.24), (depth, width, 0.14))
    for dt_wall in (-width * 0.5 + 0.12, width * 0.5 - 0.12):
        b.box("concrete_column", to_blender(s - face_sign * depth * 0.5, t + dt_wall, z0 + 1.62), (depth, 0.20, 3.16))
    b.box("warm_shop", to_blender(s - face_sign * (depth - 0.18), t, z0 + 1.66), (0.18, width - 0.45, 2.98))
    b.box("wood_bench", to_blender(s - face_sign * 1.45, t, z0 + 0.50), (0.88, width * 0.72, 0.98), bevel=0.02)
    if not phone:
        for sz in (1.15, 1.85, 2.45):
            b.box("warm_shelf", to_blender(s - face_sign * 3.4, t, z0 + sz), (0.58, width * 0.80, 0.09))
    b.box("led_white", to_blender(s - face_sign * 1.1, t, z0 + 3.14), (0.95, width - 0.8, 0.07))
    b.box("steel_dark", to_blender(s, t, z0 + 3.46), (0.34, width, 0.72), bevel=0.02)
    b.quad("glass_clear", [
        to_blender(s, t - width * 0.48, z0 + 0.02), to_blender(s, t + width * 0.48, z0 + 0.02),
        to_blender(s, t + width * 0.48, z0 + 3.10), to_blender(s, t - width * 0.48, z0 + 3.10),
    ])
    for dt in (-width * 0.48, -width * 0.16, width * 0.16, width * 0.48):
        b.box("steel_dark", to_blender(s, t + dt, z0 + 1.56), (0.12, 0.09, 3.12))
    fx = s + face_sign * 0.20
    t0, t1, z_a, z_b = t - width * 0.46, t + width * 0.46, z0 + 3.12, z0 + 3.82
    q = ([to_blender(fx, t1, z_a), to_blender(fx, t0, z_a), to_blender(fx, t0, z_b), to_blender(fx, t1, z_b)] if face_sign > 0 else
         [to_blender(fx, t0, z_a), to_blender(fx, t1, z_a), to_blender(fx, t1, z_b), to_blender(fx, t0, z_b)])
    b.quad(fascia_mat, q, (0.0, 0.0, 1.0, 1.0))


def _hanging_banner(b: MeshBucket, s: float, t: float, z_bot: float, z_top: float, width: float, mat_key: str) -> None:
    """Tall vertical double-sided hanging atrium banner suspended from dark ceiling."""
    hw = width * 0.5
    b.box("steel_dark", to_blender(s, t, z_top + 0.06), (width + 0.12, 0.10, 0.10))
    b.box("steel_dark", to_blender(s, t, z_bot - 0.05), (width + 0.12, 0.10, 0.08))
    for ds in (-hw + 0.15, hw - 0.15):
        b.tube("steel_dark", to_blender(s + ds, t, z_top + 0.10), to_blender(s + ds, t, 9.2), 0.025, 4)
    for sgn in (1.0, -1.0):
        ty = t + sgn * 0.03
        q = ([to_blender(s - hw, ty, z_bot), to_blender(s + hw, ty, z_bot),
              to_blender(s + hw, ty, z_top), to_blender(s - hw, ty, z_top)] if sgn > 0 else
             [to_blender(s + hw, ty, z_bot), to_blender(s - hw, ty, z_bot),
              to_blender(s - hw, ty, z_top), to_blender(s + hw, ty, z_top)])
        b.quad(mat_key, q, (0.0, 0.0, 1.0, 1.0))


def _info_pillar(b: MeshBucket, s: float, t: float, z0: float, mat_key: str) -> None:
    """Orange-and-blue Berlin station Information & Track pillar (matching screens-and-clocks-01)."""
    w, h = 1.15, 2.35
    b.box("steel_dark", to_blender(s, t, z0 + h * 0.5), (w, 0.26, h), bevel=0.03)
    for sgn in (1.0, -1.0):
        ty = t + sgn * 0.14
        q = ([to_blender(s - w * 0.46, ty, z0 + 0.12), to_blender(s + w * 0.46, ty, z0 + 0.12),
              to_blender(s + w * 0.46, ty, z0 + h - 0.08), to_blender(s - w * 0.46, ty, z0 + h - 0.08)] if sgn > 0 else
             [to_blender(s + w * 0.46, ty, z0 + 0.12), to_blender(s - w * 0.46, ty, z0 + 0.12),
              to_blender(s - w * 0.46, ty, z0 + h - 0.08), to_blender(s + w * 0.46, ty, z0 + h - 0.08)])
        b.quad(mat_key, q, (0.0, 0.0, 1.0, 1.0))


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


def _hanging_dir_sign(b: MeshBucket, s: float, t: float, z: float, mat_key: str = "sign_dir", width: float = 4.2) -> None:
    b.box("db_blue", to_blender(s, t, z), (width, 0.22, 0.90), bevel=0.02)
    for ds in (-width * 0.35, width * 0.35):
        b.tube("steel_dark", to_blender(s + ds, t, z + 0.45), to_blender(s + ds, t, z + 2.6), 0.032, 4)
    hw = width * 0.48
    for sgn in (1.0, -1.0):
        ty = t + sgn * 0.12
        q = ([to_blender(s - hw, ty, z - 0.42), to_blender(s + hw, ty, z - 0.42),
              to_blender(s + hw, ty, z + 0.42), to_blender(s - hw, ty, z + 0.42)] if sgn > 0 else
             [to_blender(s + hw, ty, z - 0.42), to_blender(s - hw, ty, z - 0.42),
              to_blender(s - hw, ty, z + 0.42), to_blender(s + hw, ty, z + 0.42)])
        b.quad(mat_key, q, (0.0, 0.0, 1.0, 1.0))


def build_main_hall(col: bpy.types.Collection, mats: dict[str, bpy.types.Material], phone: bool = False) -> list[bpy.types.Object]:
    b = MeshBucket(col, mats)
    eg_z, og_z = 0.28, 4.65
    hall_s, hall_t = 20.0, 79.0

    # 1. DARK POLISHED GRANITE EG concourse with genuine open escalator wells (NO flat road with white lines!)
    # Central wide polished granite plaza across t in [-22, +22], flanked by open escalator shafts on W (-12..-4) & E (+4..+12)
    b.quad("granite_hall", [to_blender(-hall_s, -hall_t, eg_z), to_blender(hall_s, -hall_t, eg_z),
                            to_blender(hall_s, -24.0, eg_z), to_blender(-hall_s, -24.0, eg_z)])
    b.quad("granite_hall", [to_blender(-hall_s, 24.0, eg_z), to_blender(hall_s, 24.0, eg_z),
                            to_blender(hall_s, hall_t, eg_z), to_blender(-hall_s, hall_t, eg_z)])
    # Wide central concourse walkway + side shop promenades framing TWO real open escalator wells!
    for s0, s1 in ((-hall_s, -12.2), (-4.2, 4.2), (12.2, hall_s)):
        b.quad("granite_hall", [to_blender(s0, -24.0, eg_z), to_blender(s1, -24.0, eg_z),
                                to_blender(s1, 24.0, eg_z), to_blender(s0, 24.0, eg_z)])
    # Cross-bridges between the open escalator wells at t = -4..+6 (where crowd walks & info pillars stand!)
    for s0, s1 in ((-12.2, -4.2), (4.2, 12.2)):
        b.quad("granite_hall", [to_blender(s0, -4.0, eg_z), to_blender(s1, -4.0, eg_z),
                                to_blender(s1, 6.0, eg_z), to_blender(s0, 6.0, eg_z)])
        # Deep dark subterranean shafts under the open escalator wells (opaque dark shadow floor above GROUND_Y hides city ground!)
        for t0, t1 in ((-24.0, -4.0), (6.0, 24.0)):
            b.quad("tunnel_dark", [to_blender(s0, t0, 0.12), to_blender(s1, t0, 0.12),
                                   to_blender(s1, t1, 0.12), to_blender(s0, t1, 0.12)])
            b.box("aluminum_fascia", to_blender(0.5 * (s0 + s1), t0 + 0.2, 0.20), (s1 - s0, 0.4, 0.18))
            b.box("aluminum_fascia", to_blender(0.5 * (s0 + s1), t1 - 0.2, 0.20), (s1 - s0, 0.4, 0.18))
            # Glass rails + navy blue track panels ringing every open escalator well!
            _gallery_balustrade(b, to_blender(s0, t0, eg_z), to_blender(s0, t1, eg_z), blue_panel=False)
            _gallery_balustrade(b, to_blender(s1, t0, eg_z), to_blender(s1, t1, eg_z), blue_panel=False)
            _gallery_balustrade(b, to_blender(s0, t0, eg_z), to_blender(s1, t0, eg_z), blue_panel=True)
            _gallery_balustrade(b, to_blender(s0, t1, eg_z), to_blender(s1, t1, eg_z), blue_panel=True)
            # Paired brushed-steel escalators descending steeply down through the open well!
            tm = 0.5 * (t0 + t1)
            for ds_e in (-1.6, 1.6):
                _escalator_run(b, to_blender(0.5 * (s0 + s1) + ds_e, tm - 5.2, -4.6),
                               to_blender(0.5 * (s0 + s1) + ds_e, tm + 4.8, eg_z), 1.38, phone)

    # 2. 1. OG Shopping Gallery decks with dark pewter grooved fascia, dark coffered soffit & glass balustrades
    well_s, fascia_h = 11.4, 1.22
    for s0, s1 in ((-hall_s, -well_s), (well_s, hall_s)):
        cx, w = 0.5 * (s0 + s1), s1 - s0
        b.box("granite_hall", to_blender(cx, 0.0, og_z - 0.18), (w, hall_t * 1.92, 0.36))
        b.box("ceiling_dark", to_blender(cx, 0.0, og_z - 0.42), (w - 0.3, hall_t * 1.90, 0.12))
        b.box("led_white", to_blender(cx, 0.0, og_z - 0.50), (0.35, hall_t * 1.85, 0.06))
        b.box("ceiling_dark", to_blender(cx, 0.0, 8.95), (w, hall_t * 1.92, 0.24))
        b.box("led_white", to_blender(cx, 0.0, 8.78), (0.38, hall_t * 1.85, 0.06))
        edge_s = well_s if s0 > 0 else -well_s
        b.box("aluminum_fascia", to_blender(edge_s, 0.0, og_z - fascia_h * 0.5), (0.28, hall_t * 1.92, fascia_h), bevel=0.02)
        _gallery_balustrade(b, to_blender(edge_s, -hall_t * 0.95, og_z), to_blender(edge_s, hall_t * 0.95, og_z))

    # Cross galleries at t = +-36 m & upper coffered dark ceiling beam grid (frames View 2 like the video!)
    for t_c in (-38.0, 38.0):
        b.box("granite_hall", to_blender(0.0, t_c, og_z - 0.18), (well_s * 2.0, 14.0, 0.36))
        for edge_t in (t_c - 7.0, t_c + 7.0):
            b.box("aluminum_fascia", to_blender(0.0, edge_t, og_z - fascia_h * 0.5), (well_s * 2.0, 0.28, fascia_h), bevel=0.02)
            _gallery_balustrade(b, to_blender(-well_s, edge_t, og_z), to_blender(well_s, edge_t, og_z))

    # Dark coffered ceiling girders across the upper atrium (matching dark coffered ceiling top of screens-and-clocks-01!)
    for t_beam in (-32.0, -18.0, -4.0, 10.0, 24.0):
        b.box("ceiling_dark", to_blender(0.0, t_beam, 9.25), (well_s * 2.2, 2.6, 0.65))
        b.box("led_white", to_blender(0.0, t_beam, 8.90), (well_s * 1.6, 0.24, 0.06))

    # 3. Six cylindrical panoramic glass lifts
    for ls in (-well_s - 0.6, well_s + 0.6):
        for lt in (-22.0, 0.0, 22.0):
            _panoramic_lift(b, ls, lt, eg_z, 13.8, phone)

    # 4. Grounded glass-sided escalators rising between EG <-> 1. OG <-> +10 m Stadtbahn deck
    for s_e in (-2.2, 2.2):
        _escalator_run(b, to_blender(s_e, 10.0, eg_z), to_blender(s_e, 26.0, og_z), 1.45, phone)
        _escalator_run(b, to_blender(s_e, -10.0, eg_z), to_blender(s_e, -26.0, og_z), 1.45, phone)
    for t_br in (-26.0, 26.0):
        b.box("concrete_column", to_blender(0.0, t_br, 9.75), (well_s * 2.0, 6.2, 1.25))
    _escalator_run(b, to_blender(-6.2, 33.0, og_z), to_blender(-6.2, 24.5, 9.85), 1.45, phone)
    _escalator_run(b, to_blender(6.2, -33.0, og_z), to_blender(6.2, -24.5, 9.85), 1.45, phone)

    # 5. Dark graphite cylindrical columns & tubular V-struts
    for ps in (-11.2, 11.2):
        for pt in (-30.0, -12.0, 6.0, 24.0):
            b.cylinder("concrete_column", to_blender(ps, pt, eg_z + 4.4), 0.56, 0.56, 8.8, 16)
            b.cylinder("steel_dark", to_blender(ps, pt, 8.85), 0.60, 0.92, 0.40, 16)
    for ps in (-5.0, 5.0):
        for pt in (-14.0, 10.0):
            b.cylinder("concrete_column", to_blender(ps, pt, eg_z + 4.4), 0.48, 0.48, 8.8, 16)
            b.cylinder("steel_dark", to_blender(ps, pt, 8.85), 0.52, 0.84, 0.36, 16)

    # 6. TWO CONTINUOUS ROWS of brightly warm-lit invented shopfronts on BOTH EG & 1. OG!
    shop_mats = ["shop_apotheke", "shop_bakery", "shop_flowers", "shop_presse", "shop_drogerie", "shop_cafe"]
    for side_idx, (wall_s, face_sgn) in enumerate([(-19.5, 1.0), (19.5, -1.0)]):
        for z_fl in (eg_z, og_z):
            for k, t_pos in enumerate((-62.0, -50.0, -38.0, -26.0, -14.0, -2.0, 10.0, 22.0, 34.0, 48.0, 62.0)):
                mat_k = shop_mats[(k + side_idx * 3 + (2 if z_fl > 2.0 else 0)) % len(shop_mats)]
                _shopfront_bay(b, wall_s, t_pos, z_fl, face_sgn, 11.4, mat_k, phone)

    # 7. THREE LONG VERTICAL HANGING ATRIUM BANNERS (iconic focal point of View 2!)
    _hanging_banner(b, -3.4, 2.0, 2.4, 8.7, 2.9, "banner_1")
    _hanging_banner(b, 1.4, -5.0, 2.6, 8.7, 2.7, "banner_2")
    _hanging_banner(b, 5.2, -13.0, 2.4, 8.7, 2.8, "banner_3")

    # 8. Big Hall Master Departure Boards + Round White Hall Clocks
    _big_departure_board(b, 0.0, -29.5, 6.8)
    _big_departure_board(b, 0.0, 29.5, 6.8)

    # 9. Orange-and-blue Information pillars, hanging blue directional signs, vitrines, ticket machines, benches & bins!
    _info_pillar(b, 2.2, 4.5, eg_z, "info_78")
    _info_pillar(b, -3.6, -2.5, eg_z, "info_14")
    _info_pillar(b, 8.2, -16.0, eg_z, "info_78")
    _info_pillar(b, -8.2, 16.0, eg_z, "info_14")

    _hanging_dir_sign(b, -7.2, 14.0, eg_z + 3.45, "sign_dir", 4.6)
    _hanging_dir_sign(b, 7.2, -14.0, eg_z + 3.45, "sign_dir", 4.6)
    _hanging_dir_sign(b, -12.4, 10.0, og_z + 3.15, "sign_dir", 4.2)
    _hanging_dir_sign(b, 12.4, -10.0, og_z + 3.15, "sign_dir", 4.2)
    # Iconic blue 11-16 sign hanging below the north edge of the S-Bahn viaduct bridge (hero foreground of View 1!)
    _hanging_dir_sign(b, 11.5, -43.0, 6.8, "sign_upper_dir", 4.4)
    _hanging_dir_sign(b, -11.5, -43.0, 6.8, "sign_upper_dir", 4.4)

    posters = ["poster_1", "poster_2", "poster_3"]
    for idx_h, t_h in enumerate((-48.0, -16.0, 4.0, 18.0, 48.0)):
        add_citylight_vitrine(b, to_blender(-14.2, t_h, og_z), 0.0, posters[idx_h % 3])
        add_citylight_vitrine(b, to_blender(14.2, t_h, og_z), 0.0, posters[(idx_h + 1) % 3])
        add_citylight_vitrine(b, to_blender(-14.2, t_h, eg_z), 0.0, posters[(idx_h + 2) % 3])
        b.cylinder("stainless", to_blender(-12.6, t_h + 3.0, og_z + 0.52), 0.24, 0.24, 1.04, 10)
        b.cylinder("stainless", to_blender(12.6, t_h - 3.0, eg_z + 0.52), 0.24, 0.24, 1.04, 10)
        if not phone:
            b.box("wood_bench", to_blender(-12.8, t_h - 4.0, og_z + 0.45), (0.56, 2.6, 0.06), bevel=0.02)
            b.box("steel_dark", to_blender(-12.8, t_h - 4.0, og_z + 0.22), (0.50, 2.4, 0.08))
            add_ticket_machine(b, to_blender(14.6, t_h + 6.0, eg_z), math.pi * 0.5)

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
