"""Main Hall (EG & 1. OG): light-grey polished granite concourse, warm-grey coffered ceiling, 10-point video-matched columns, banners, info pillars, two rows of bright shops & escalators."""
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
                b.tube("steel_dark", q0, q1, 0.060, 5)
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
    b.box("steel_dark", mid - Vector((0, 0, 0.05)), (length, width - 0.22, 0.08), yaw=yaw, pitch=pitch)
    # Real silver ribbed horizontal escalator steps climbing cleanly between the clear glass sides!
    n_steps = 12 if phone else 26
    for si in range(n_steps):
        frac = (si + 0.5) / n_steps
        sp = p_bot.lerp(p_top, frac)
        b.box("stainless", sp + Vector((0, 0, 0.02)), (0.34, width - 0.26, 0.06), yaw=yaw)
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


def _gallery_balustrade(b: MeshBucket, p0: Vector, p1: Vector, blue_panel: bool = False, wood_rail: bool = False) -> None:
    d = p1 - p0
    length = math.hypot(d.x, d.y)
    if length < 0.2:
        return
    yaw = math.atan2(d.y, d.x)
    mid = (p0 + p1) * 0.5
    b.box("steel_structural", mid + Vector((0, 0, 0.06)), (length, 0.08, 0.12), yaw=yaw)
    if blue_panel:
        b.box("db_blue", mid + Vector((0, 0, 0.52)), (length, 0.08, 0.88), yaw=yaw, bevel=0.015)
    else:
        b.quad("glass_clear", [
            p0 + Vector((0, 0, 0.12)), p1 + Vector((0, 0, 0.12)),
            p1 + Vector((0, 0, 1.08)), p0 + Vector((0, 0, 1.08)),
        ])
    if wood_rail:
        b.box("wood_handrail", mid + Vector((0, 0, 1.11)), (length, 0.12, 0.09), yaw=yaw, bevel=0.025)
    else:
        b.tube("stainless", p0 + Vector((0, 0, 1.10)), p1 + Vector((0, 0, 1.10)), 0.032, 6)


def _shopfront_bay(b: MeshBucket, s: float, t: float, z0: float, face_sign: float, width: float, fascia_mat: str, phone: bool, along_s: bool = False) -> None:
    """Tall light curved architectural shopfront lightbox panel with large glowing invented letters."""
    depth = 4.4
    if along_s:
        # Distinct individual shop bay with dark architectural side piers, lit display window with goods below & distinct sign above!
        b.box("ceiling_dark", to_blender(s, t - face_sign * depth * 0.5, z0 + 3.85), (width + 0.4, depth, 0.16))
        for ds_pier in (-width * 0.5 - 0.18, width * 0.5 + 0.18):
            b.box("steel_dark", to_blender(s + ds_pier, t - face_sign * 0.6, z0 + 1.92), (0.36, 1.4, 3.84))
        # Lit shop interior back wall + display shelves + goods boxes + counter cleanly visible through the lower glass window!
        b.box("warm_shop", to_blender(s, t - face_sign * (depth - 0.25), z0 + 1.15), (width - 0.35, 0.18, 2.15))
        b.box("wood_bench", to_blender(s, t - face_sign * 1.15, z0 + 0.46), (width * 0.76, 0.72, 0.88), bevel=0.02)
        if not phone:
            for sz_sh in (0.95, 1.48):
                b.box("warm_shelf", to_blender(s, t - face_sign * 2.55, z0 + sz_sh), (width * 0.82, 0.42, 0.08))
                for gx in (-1.4, -0.45, 0.5, 1.45):
                    b.box("luggage_dark" if int(abs(gx * 10)) % 2 == 0 else "red_accent",
                          to_blender(s + gx, t - face_sign * 2.45, z0 + sz_sh + 0.18), (0.48, 0.28, 0.26))
        b.box("led_white", to_blender(s, t - face_sign * 0.85, z0 + 2.10), (width - 0.55, 0.45, 0.07))
        b.quad("glass_clear", [
            to_blender(s - width * 0.48, t + face_sign * 0.06, z0 + 0.04),
            to_blender(s + width * 0.48, t + face_sign * 0.06, z0 + 0.04),
            to_blender(s + width * 0.48, t + face_sign * 0.06, z0 + 2.18),
            to_blender(s - width * 0.48, t + face_sign * 0.06, z0 + 2.18),
        ])
        for ds_mul in (-width * 0.48, 0.0, width * 0.48):
            b.box("steel_structural", to_blender(s + ds_mul, t + face_sign * 0.08, z0 + 1.10), (0.09, 0.10, 2.16))
        # Individual shop fascia sign above window (z0+2.24..z0+3.78, separated by dark gaps between adjacent shops!)
        za, zb = z0 + 2.24, z0 + 3.78
        s0, s1 = s - width * 0.48, s + width * 0.48
        segs = 3
        for k in range(segs):
            u0, u1 = k / segs, (k + 1) / segs
            sa_k = s0 + (s1 - s0) * u0
            sb_k = s0 + (s1 - s0) * u1
            bow0 = 0.28 * math.sin(math.pi * u0)
            bow1 = 0.28 * math.sin(math.pi * u1)
            q = [
                to_blender(sa_k, t + face_sign * (0.18 + bow0), za),
                to_blender(sb_k, t + face_sign * (0.18 + bow1), za),
                to_blender(sb_k, t + face_sign * (0.18 + bow1), zb),
                to_blender(sa_k, t + face_sign * (0.18 + bow0), zb),
            ]
            b.quad(fascia_mat, q, (u0, 0.0, u1, 1.0))
        return

    b.box("ceiling_dark", to_blender(s - face_sign * depth * 0.5, t, z0 + 3.24), (depth, width, 0.14))
    for dt_wall in (-width * 0.5 + 0.12, width * 0.5 - 0.12):
        b.box("concrete_smooth", to_blender(s - face_sign * depth * 0.5, t + dt_wall, z0 + 1.62), (depth, 0.20, 3.16))
    b.box("warm_shop", to_blender(s - face_sign * (depth - 0.18), t, z0 + 1.66), (0.18, width - 0.45, 2.98))
    b.box("wood_bench", to_blender(s - face_sign * 1.45, t, z0 + 0.50), (0.88, width * 0.72, 0.98), bevel=0.02)
    if not phone:
        for sz in (1.15, 1.85, 2.45):
            b.box("warm_shelf", to_blender(s - face_sign * 3.4, t, z0 + sz), (0.58, width * 0.80, 0.09))
    b.box("led_white", to_blender(s - face_sign * 1.1, t, z0 + 3.14), (0.95, width - 0.8, 0.07))
    b.box("aluminum_fascia", to_blender(s, t, z0 + 3.55), (0.34, width, 0.88), bevel=0.02)
    b.quad("glass_clear", [
        to_blender(s, t - width * 0.48, z0 + 0.02), to_blender(s, t + width * 0.48, z0 + 0.02),
        to_blender(s, t + width * 0.48, z0 + 3.10), to_blender(s, t - width * 0.48, z0 + 3.10),
    ])
    for dt in (-width * 0.48, -width * 0.16, width * 0.16, width * 0.48):
        b.box("steel_structural", to_blender(s, t + dt, z0 + 1.56), (0.12, 0.09, 3.12))
    fx = s + face_sign * 0.20
    t0, t1, z_a, z_b = t - width * 0.46, t + width * 0.46, z0 + 3.14, z0 + 3.92
    q = ([to_blender(fx, t1, z_a), to_blender(fx, t0, z_a), to_blender(fx, t0, z_b), to_blender(fx, t1, z_b)] if face_sign > 0 else
         [to_blender(fx, t0, z_a), to_blender(fx, t1, z_a), to_blender(fx, t1, z_b), to_blender(fx, t0, z_b)])
    b.quad(fascia_mat, q, (0.0, 0.0, 1.0, 1.0))


def _hanging_banner(b: MeshBucket, s: float, t: float, z_bot: float, z_top: float, width: float, mat_key: str, yaw: float = 0.0) -> None:
    """Tall vertical double-sided hanging atrium banner suspended from ceiling."""
    hw = width * 0.5
    c_y, s_y = math.cos(yaw), math.sin(yaw)
    t_dir = Vector((c_y, s_y, 0.0))
    n_dir = Vector((-s_y, c_y, 0.0))
    ctr = to_blender(s, t, 0.0)
    b.box("steel_structural", ctr + Vector((0, 0, z_top + 0.06)), (width + 0.12, 0.10, 0.10), yaw=yaw)
    b.box("steel_structural", ctr + Vector((0, 0, z_bot - 0.05)), (width + 0.12, 0.10, 0.08), yaw=yaw)
    for ds in (-hw + 0.15, hw - 0.15):
        p = ctr + t_dir * ds
        b.tube("steel_dark", p + Vector((0, 0, z_top + 0.10)), p + Vector((0, 0, 8.95)), 0.025, 4)
    for sgn in (1.0, -1.0):
        fc = ctr + n_dir * (sgn * 0.03)
        q = ([fc + t_dir * hw + Vector((0, 0, z_bot)), fc - t_dir * hw + Vector((0, 0, z_bot)),
              fc - t_dir * hw + Vector((0, 0, z_top)), fc + t_dir * hw + Vector((0, 0, z_top))] if sgn > 0 else
             [fc - t_dir * hw + Vector((0, 0, z_bot)), fc + t_dir * hw + Vector((0, 0, z_bot)),
              fc + t_dir * hw + Vector((0, 0, z_top)), fc - t_dir * hw + Vector((0, 0, z_top))])
        b.quad(mat_key, q, (0.0, 0.0, 1.0, 1.0))


def _info_pillar(b: MeshBucket, s: float, t: float, z0: float, mat_key: str) -> None:
    """Orange-and-blue Berlin station Information & Track pillar."""
    w, h = 1.25, 2.38
    b.box("steel_structural", to_blender(s, t, z0 + h * 0.5), (w, 0.26, h), bevel=0.03)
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
        b.tube("steel_structural", to_blender(s + ds, t, z + h * 0.5), to_blender(s + ds, t, z + h * 0.5 + 3.6), 0.055, 6)
    for sgn in (1.0, -1.0):
        ty = t + sgn * 0.20
        sa, sb, za, zb = s - w * 0.5, s + w * 0.5, z - h * 0.5, z + h * 0.5
        q = ([to_blender(sa, ty, za), to_blender(sb, ty, za), to_blender(sb, ty, zb), to_blender(sa, ty, zb)] if sgn > 0 else
             [to_blender(sb, ty, za), to_blender(sa, ty, za), to_blender(sa, ty, zb), to_blender(sb, ty, zb)])
        b.quad("departure_board", q, (0.0, 0.0, 1.0, 1.0))
    cs, ct, cz = s + w * 0.5 + 1.45, t, z + 0.6
    b.tube("steel_structural", to_blender(cs, ct, cz + 0.58), to_blender(cs, ct, cz + 3.2), 0.045, 6)
    b.box("steel_dark", to_blender(cs, ct, cz), (1.16, 0.24, 1.16), bevel=0.06)
    for sgn in (1.0, -1.0):
        ty, r = ct + sgn * 0.13, 0.54
        q = ([to_blender(cs - r, ty, cz - r), to_blender(cs + r, ty, cz - r),
              to_blender(cs + r, ty, cz + r), to_blender(cs - r, ty, cz + r)] if sgn > 0 else
             [to_blender(cs + r, ty, cz - r), to_blender(cs - r, ty, cz - r),
              to_blender(cs - r, ty, cz + r), to_blender(cs + r, ty, cz + r)])
        b.quad("clock_face", q, (0.0, 0.0, 1.0, 1.0))


def _hanging_dir_sign(b: MeshBucket, s: float, t: float, z: float, mat_key: str = "sign_dir", width: float = 4.6, height: float = 0.96, hang: bool = True) -> None:
    b.box("db_blue", to_blender(s, t, z), (width, 0.22, height), bevel=0.02)
    if hang:
        for ds in (-width * 0.35, width * 0.35):
            b.tube("steel_structural", to_blender(s + ds, t, z + height * 0.5), to_blender(s + ds, t, z + height * 0.5 + 2.4), 0.032, 4)
    hw, hh = width * 0.48, height * 0.46
    for sgn in (1.0, -1.0):
        ty = t + sgn * 0.12
        q = ([to_blender(s - hw, ty, z - hh), to_blender(s + hw, ty, z - hh),
              to_blender(s + hw, ty, z + hh), to_blender(s - hw, ty, z + hh)] if sgn > 0 else
             [to_blender(s + hw, ty, z - hh), to_blender(s - hw, ty, z - hh),
              to_blender(s - hw, ty, z + hh), to_blender(s + hw, ty, z + hh)])
        b.quad(mat_key, q, (0.0, 0.0, 1.0, 1.0))


def build_main_hall(col: bpy.types.Collection, mats: dict[str, bpy.types.Material], phone: bool = False) -> list[bpy.types.Object]:
    b = MeshBucket(col, mats)
    eg_z, og_z = 0.28, 4.65
    hall_s, hall_t = 20.0, 79.0

    # 1. Large-plate polished stone EG concourse floor cut cleanly AROUND the two wide deep escalator wells!
    # Wells open wide at s in [-16.5..-3.4] and [3.4..16.5], t in [-14.0..2.2] (real 5.5m drop under 1. OG gallery!)
    def floor_slab(sa: float, sb: float, ta: float, tb: float) -> None:
        b.quad("granite_hall", [to_blender(sa, ta, eg_z), to_blender(sb, ta, eg_z),
                                to_blender(sb, tb, eg_z), to_blender(sa, tb, eg_z)],
               (sa / 4.8, -ta / 4.8, sb / 4.8, -tb / 4.8))

    floor_slab(-hall_s, hall_s, -hall_t, -14.0)  # North concourse behind wells
    floor_slab(-hall_s, hall_s, 2.2, hall_t)     # Broad open central-south concourse (Pair 2 foreground!)
    floor_slab(-hall_s, -16.5, -14.0, 2.2)       # Far-west side strip
    floor_slab(-3.4, 3.4, -14.0, 2.2)            # Central bridge between the two wells
    floor_slab(16.5, hall_s, -14.0, 2.2)         # Far-east side strip

    # TWO WIDE OPEN ESCALATOR WELLS plunging 5.5 m down to dark tracks (silver escalators + glass sides + wooden handrail, NO stone block stair!)
    low_z = -5.35
    for w_idx, (s0, s1) in enumerate(((-16.5, -3.4), (3.4, 16.5))):
        t0, t1 = -14.0, 2.2
        sm = 0.5 * (s0 + s1)
        # Dark recessed pit walls below floor level (low_z..eg_z) so the drop to the lower tracks reads deep & dark like the video!
        b.quad("tunnel_dark", [to_blender(s0, t0, low_z), to_blender(s1, t0, low_z),
                               to_blender(s1, t0, eg_z), to_blender(s0, t0, eg_z)])
        b.quad("tunnel_dark", [to_blender(s1, t1, low_z), to_blender(s0, t1, low_z),
                               to_blender(s0, t1, eg_z), to_blender(s1, t1, eg_z)])
        b.quad("tunnel_dark", [to_blender(s0, t1, low_z), to_blender(s0, t0, low_z),
                               to_blender(s0, t0, eg_z), to_blender(s0, t1, eg_z)])
        b.quad("tunnel_dark", [to_blender(s1, t0, low_z), to_blender(s1, t1, low_z),
                               to_blender(s1, t1, eg_z), to_blender(s1, t0, eg_z)])
        # Dark lower track trough + steel rails + sleek white ICE roof with red stripe visible deep down the open well!
        b.quad("tunnel_dark", [to_blender(s0, t0, low_z), to_blender(s1, t0, low_z),
                               to_blender(s1, t1, low_z), to_blender(s0, t1, low_z)])
        trk_s = sm + 1.8 if w_idx == 0 else sm - 1.8
        for dr in (-0.72, 0.72):
            b.tube("steel_rail", to_blender(trk_s + dr, t0, low_z + 0.06), to_blender(trk_s + dr, t1, low_z + 0.06), 0.045, 4)
        b.box("ice_white", to_blender(trk_s, -6.4, low_z + 1.75), (2.85, 11.2, 2.4), bevel=0.14)
        b.box("red_accent", to_blender(trk_s, -6.4, low_z + 1.35), (2.90, 11.22, 0.24))
        b.box("rubber_black", to_blender(trk_s, -6.4, low_z + 2.15), (2.88, 10.6, 0.62))

        # Clear glass balustrades with warm oak wooden handrail on the inner concourse rim (View 6 hero detail!)
        _gallery_balustrade(b, to_blender(s0, t0, eg_z), to_blender(s1, t0, eg_z), blue_panel=False, wood_rail=True)
        _gallery_balustrade(b, to_blender(s0, t0, eg_z), to_blender(s0, t1, eg_z), blue_panel=False, wood_rail=True)
        _gallery_balustrade(b, to_blender(s1, t0, eg_z), to_blender(s1, t1, eg_z), blue_panel=False, wood_rail=True)
        if w_idx == 1:
            _gallery_balustrade(b, to_blender(s0, t1, eg_z), to_blender(s1, t1, eg_z), blue_panel=False, wood_rail=True)
        else:
            _gallery_balustrade(b, to_blender(s0, t1, eg_z), to_blender(s1 - 3.4, t1, eg_z), blue_panel=False, wood_rail=True)
            _gallery_balustrade(b, to_blender(s1 - 3.4, t1, eg_z), to_blender(s1, t1, eg_z), blue_panel=True)

        # Clean pair of brushed-silver escalators descending on the outer half, leaving the inner track drop open & dark!
        esc_offs = (-3.2, -1.2) if w_idx == 0 else (1.4, 3.4)
        for ds_e in esc_offs:
            _escalator_run(b, to_blender(sm + ds_e, t0 + 1.4, low_z + 0.85), to_blender(sm + ds_e, t1 - 0.5, eg_z + 0.05), 1.45, phone)
    # View 6 (stairs-and-lifts-03) hero bulkhead: crisp Apotheke + sign mounted facing the upper right escalator landing!
    b.box("aluminum_fascia", to_blender(8.4, 2.35, eg_z - 0.85), (7.6, 0.32, 1.65), bevel=0.02)
    b.quad("shop_apotheke", [to_blender(11.8, 2.15, eg_z - 1.42), to_blender(5.0, 2.15, eg_z - 1.42),
                             to_blender(5.0, 2.15, eg_z - 0.18), to_blender(11.8, 2.15, eg_z - 0.18)], (0.0, 0.0, 1.0, 1.0))

    # Central ascending escalator bank between EG (t=0.5) and 1. OG (t=-9.5) visible right between banners in Pair 2!
    for s_e in (-0.8, 1.0):
        _escalator_run(b, to_blender(s_e, 1.5, eg_z), to_blender(s_e, -9.8, og_z), 1.45, phone)
    # Foreground right glass balustrade along the viewer's gallery edge (matching bottom-right of Pair 2!)
    _gallery_balustrade(b, to_blender(-1.5, 11.4, eg_z), to_blender(12.5, 11.4, eg_z), blue_panel=False)

    # 2. 1. OG Shopping Gallery decks (sides at |s| > 13.8 & north cross-gallery at t in [-10.0..-22.0] facing our camera!)
    well_s, fascia_h = 13.8, 1.24
    for s0, s1 in ((-hall_s, -well_s), (well_s, hall_s)):
        cx, w = 0.5 * (s0 + s1), s1 - s0
        b.box("granite_hall", to_blender(cx, 0.0, og_z - 0.18), (w, hall_t * 1.92, 0.36))
        b.box("ceiling_dark", to_blender(cx, 0.0, og_z - 0.42), (w - 0.3, hall_t * 1.90, 0.12))
        b.box("led_white", to_blender(cx, 0.0, og_z - 0.50), (0.42, hall_t * 1.85, 0.06))
        edge_s = well_s if s0 > 0 else -well_s
        b.box("aluminum_fascia", to_blender(edge_s, 0.0, og_z - fascia_h * 0.5), (0.30, hall_t * 1.92, fascia_h), bevel=0.02)
        _gallery_balustrade(b, to_blender(edge_s, -hall_t * 0.95, og_z), to_blender(edge_s, hall_t * 0.95, og_z))

    # Back north gallery deck at t = -10..-24 (with dark warm-brown recessed soffit underneath opening onto lower escalator wells!)
    b.box("granite_hall", to_blender(0.0, -16.0, og_z - 0.18), (well_s * 2.0, 12.0, 0.36))
    b.box("warm_well_wall", to_blender(0.0, -16.0, og_z - 0.42), (well_s * 2.0, 11.8, 0.14))
    b.box("aluminum_fascia", to_blender(0.0, -10.0, og_z - fascia_h * 0.5), (well_s * 2.0, 0.30, fascia_h), bevel=0.02)
    _gallery_balustrade(b, to_blender(-well_s, -10.0, og_z), to_blender(well_s, -10.0, og_z))

    # South foreground gallery deck behind the viewer's railing (t = 23.8..39.8, z = 4.65; camera leans over at t=22.82!)
    b.box("granite_hall", to_blender(0.0, 31.8, og_z - 0.18), (well_s * 2.0, 16.0, 0.36))
    b.box("aluminum_fascia", to_blender(0.0, 23.8, og_z - fascia_h * 0.5), (well_s * 2.0, 0.30, fascia_h), bevel=0.02)
    _gallery_balustrade(b, to_blender(-well_s, 23.8, og_z), to_blender(well_s, 23.8, og_z))

    # Dark warm-grey front coffered ceiling with recessed black acoustic square panels (matches Video ceil p50=45..70!)
    b.box("ceiling_dark", to_blender(0.0, 14.9, 9.08), (hall_s * 2.0, 19.0, 0.18))
    for t_beam in (5.6, 11.2, 16.8, 22.4):
        b.box("ceiling_dark", to_blender(0.0, t_beam, 8.86), (hall_s * 2.0, 0.46, 0.24))
    for s_c in (-13.0, -7.5, -2.0, 3.5, 9.0, 14.5):
        b.box("ceiling_dark", to_blender(s_c, 14.9, 8.87), (0.36, 18.8, 0.22))
        for t_c in (8.4, 14.0, 19.6):
            b.box("ceiling_coffer", to_blender(s_c + 2.75, t_c, 8.95), (4.6, 4.6, 0.08))

    # Bright sunlit multi-storey upper atrium background directly behind 1. OG (t = -11..-22, z = 8.4..21) - eliminates dark band!
    og2_z = 8.95
    b.box("daylight_frame", to_blender(0.0, -10.6, og2_z - 0.18), (hall_s * 1.9, 0.24, 0.36), bevel=0.02)
    b.box("granite_light", to_blender(0.0, -14.2, og2_z - 0.12), (hall_s * 1.9, 7.2, 0.24))
    _gallery_balustrade(b, to_blender(-well_s, -10.6, og2_z), to_blender(well_s, -10.6, og2_z))
    # Luminous daylight glass atrium wall right behind 2. OG (t = -16.2, in FRONT of mid viaduct so ZERO dark bridge band!)
    b.quad("daylight_glass", [to_blender(-26.0, -16.2, 8.6), to_blender(26.0, -16.2, 8.6),
                              to_blender(26.0, -16.2, 22.0), to_blender(-26.0, -16.2, 22.0)])
    b.quad("daylight_glass", [to_blender(-26.0, -16.2, 22.0), to_blender(26.0, -16.2, 22.0),
                              to_blender(26.0, -2.0, 15.8), to_blender(-26.0, -2.0, 15.8)])
    for s_m in range(-18, 22, 4):
        b.box("daylight_frame", to_blender(float(s_m), -15.9, 15.3), (0.14, 0.14, 13.4))
    for z_m in (12.2, 16.0, 19.6):
        b.box("daylight_frame", to_blender(0.0, -15.9, z_m), (44.0, 0.14, 0.14))
    # Upper 2. OG bright background columns, glass lift shaft, warm shop accents & green atrium planters
    for s_bg in (-9.0, -2.5, 4.5, 11.5):
        b.cylinder("daylight_frame", to_blender(s_bg, -13.2, 13.4), 0.30, 0.30, 9.0, 12)
    for s_pl in (-6.5, 1.5, 8.5, 13.0):
        b.box("daylight_frame", to_blender(s_pl, -11.4, og2_z + 0.28), (1.3, 0.56, 0.54))
        b.box("plant_green", to_blender(s_pl, -11.4, og2_z + 0.84), (1.2, 0.56, 0.64), bevel=0.14)
    _panoramic_lift(b, 0.4, -14.2, og2_z, 19.0, phone)

    # 3. Six cylindrical panoramic glass lifts
    for ls in (-well_s - 0.6, well_s + 0.6):
        for lt in (-22.0, 0.0, 22.0):
            _panoramic_lift(b, ls, lt, eg_z, 13.8, phone)

    # 4. EXACT 10-POINT VIDEO-MATCHED CYLINDRICAL COLUMNS (medium warm-grey, NOT black!)
    # P1/P2: Center-left column (-1.8, 5.5); P3/P4: Far-right column (7.6, 6.8), plus matching grid columns!
    for ps, pt in ((-1.8, 5.5), (7.6, 6.8), (-11.2, 5.5), (-1.8, -10.5), (7.6, -10.5), (-11.2, -10.5)):
        b.cylinder("concrete_column", to_blender(ps, pt, eg_z + 4.30), 0.52, 0.52, 8.60, 18)
        b.cylinder("steel_structural", to_blender(ps, pt, 8.82), 0.58, 0.96, 0.34, 18)
    # Backlit cylindrical poster collar at base of far-right column (7.6, 6.8) matching Pair 2!
    b.cylinder("poster_1", to_blender(7.6, 6.8, eg_z + 1.15), 0.57, 0.57, 1.55, 16)

    # 5. FIVE DIFFERENT invented shopfronts along the 1. OG back wall (own colour, lit window with goods below, dark gaps between!)
    shop_mats = ["shop_apotheke", "shop_drogerie", "shop_cafe", "shop_bakery", "shop_flowers", "shop_presse"]
    for sb, mk in ((-10.2, "shop_apotheke"), (-3.4, "shop_cafe"), (3.4, "shop_bakery"), (10.2, "shop_drogerie"), (16.6, "shop_presse")):
        _shopfront_bay(b, sb, -10.4, og_z - 0.05, 1.0, 5.2, mk, phone, along_s=True)
    for side_idx, (wall_s, face_sgn) in enumerate([(-19.5, 1.0), (19.5, -1.0)]):
        for z_fl in (eg_z, og_z):
            for k, t_pos in enumerate((-48.0, -36.0, -24.0, -12.0, 0.0, 12.0, 24.0, 36.0, 48.0)):
                mat_k = shop_mats[(k + side_idx * 2 + (1 if z_fl > 2.0 else 0)) % len(shop_mats)]
                _shopfront_bay(b, wall_s, t_pos, z_fl, face_sgn, 11.4, mat_k, phone)

    # 6. THREE LONG VERTICAL HANGING BANNERS at exact PnP points P5/P6!
    _hanging_banner(b, -4.15, 5.3, 2.55, 8.40, 2.95, "banner_1", 0.0)
    _hanging_banner(b, 0.25, 2.2, 2.65, 8.20, 2.15, "banner_2", 0.0)
    _hanging_banner(b, 1.75, 4.4, 2.55, 8.40, 2.15, "banner_3", math.radians(74.0))

    # 7. Big Hall Master Departure Boards + Round White Hall Clocks
    _big_departure_board(b, 0.0, -29.5, 6.8)
    _big_departure_board(b, 0.0, 29.5, 6.8)

    # 8. Orange-and-blue Info Pillars (P7 at s=1.2, t=5.5!), Foreground 1-4 / 5-8 Sign (P8!), Rolling Luggage & Bins!
    _info_pillar(b, 1.35, 5.5, eg_z, "info_78")
    _info_pillar(b, -5.6, 5.5, eg_z, "info_14")
    _info_pillar(b, 8.2, -16.0, eg_z, "info_78")

    # P8: Prominent foreground blue 1-4 [S] [U] <- Gleise -> 5-8 sign mounted at gallery railing (top-right at s=-2.4, t=10.6, z=2.55!)
    _hanging_dir_sign(b, -5.7, 10.6, 2.05, "sign_dir", 6.6, 1.02, hang=False)
    _hanging_dir_sign(b, 11.5, -43.0, 6.8, "sign_upper_dir", 4.4)
    _hanging_dir_sign(b, -11.5, -43.0, 6.8, "sign_upper_dir", 4.4)

    # Rolling travel suitcases & stainless bins on the concourse floor beside waiting commuters!
    for ls, lt in ((2.4, 7.2), (3.8, 8.4), (-0.4, 7.6), (5.2, 6.4), (-3.8, 8.2), (6.5, 8.0), (0.8, 3.2), (4.4, 4.2)):
        b.box("luggage_dark", to_blender(ls, lt, eg_z + 0.34), (0.28, 0.48, 0.64), yaw=0.3 * ls, bevel=0.03)
        b.tube("stainless", to_blender(ls, lt, eg_z + 0.66), to_blender(ls, lt, eg_z + 1.02), 0.015, 4)

    posters = ["poster_1", "poster_2", "poster_3"]
    for idx_h, t_h in enumerate((-36.0, -16.0, 18.0, 40.0)):
        add_citylight_vitrine(b, to_blender(-15.2, t_h, og_z), 0.0, posters[idx_h % 3])
        add_citylight_vitrine(b, to_blender(15.2, t_h, og_z), 0.0, posters[(idx_h + 1) % 3])
        b.cylinder("stainless", to_blender(9.4, 7.8, eg_z + 0.52), 0.28, 0.28, 1.04, 12)
        if not phone:
            add_ticket_machine(b, to_blender(15.6, t_h + 4.0, eg_z), math.pi * 0.5)

    for t_clk in (-68.0, 68.0):
        b.cylinder("steel_structural", to_blender(2.6, t_clk, eg_z + 1.8), 0.08, 0.08, 3.6, 10)
        b.box("steel_dark", to_blender(2.6, t_clk, eg_z + 4.1), (1.02, 0.22, 1.02), bevel=0.05)
        for sgn in (-1.0, 1.0):
            ty, r = t_clk + sgn * 0.12, 0.47
            q = ([to_blender(2.6 - r, ty, eg_z + 4.1 - r), to_blender(2.6 + r, ty, eg_z + 4.1 - r),
                  to_blender(2.6 + r, ty, eg_z + 4.1 + r), to_blender(2.6 - r, ty, eg_z + 4.1 + r)] if sgn > 0 else
                 [to_blender(2.6 + r, ty, eg_z + 4.1 - r), to_blender(2.6 - r, ty, eg_z + 4.1 - r),
                  to_blender(2.6 - r, ty, eg_z + 4.1 + r), to_blender(2.6 + r, ty, eg_z + 4.1 + r)])
            b.quad("clock_face", q, (0.0, 0.0, 1.0, 1.0))

    return b.finalize("MainHall", uv_tile_m=2.4)
