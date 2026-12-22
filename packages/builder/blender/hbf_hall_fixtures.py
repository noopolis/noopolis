"""Reusable Main Hall architectural fixtures: panoramic lifts, escalators, balustrades, shopfronts, banners and signage."""
import math
from mathutils import Vector
from hbf_mesh import MeshBucket, to_blender


def panoramic_lift(b: MeshBucket, s: float, t: float, z0: float, z1: float, phone: bool) -> None:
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


def escalator_run(b: MeshBucket, p_bot: Vector, p_top: Vector, width: float = 1.45, phone: bool = False) -> None:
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


def gallery_balustrade(b: MeshBucket, p0: Vector, p1: Vector, blue_panel: bool = False, wood_rail: bool = False) -> None:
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


def shopfront_bay(b: MeshBucket, s: float, t: float, z0: float, face_sign: float, width: float, fascia_mat: str, phone: bool, along_s: bool = False) -> None:
    """Distinct shop bay with dark piers, lit display window with goods below, and curved backlit fascia above."""
    depth = 4.4
    if along_s:
        b.box("ceiling_dark", to_blender(s, t - face_sign * depth * 0.5, z0 + 3.85), (width + 0.4, depth, 0.16))
        for ds_pier in (-width * 0.5 - 0.18, width * 0.5 + 0.18):
            b.box("steel_dark", to_blender(s + ds_pier, t - face_sign * 0.6, z0 + 1.92), (0.36, 1.4, 3.84))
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
        za, zb = z0 + 2.24, z0 + 3.78
        s0, s1 = s - width * 0.48, s + width * 0.48
        segs = 3
        for k in range(segs):
            u0, u1 = k / segs, (k + 1) / segs
            sa_k, sb_k = s0 + (s1 - s0) * u0, s0 + (s1 - s0) * u1
            bow0, bow1 = 0.28 * math.sin(math.pi * u0), 0.28 * math.sin(math.pi * u1)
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


def hanging_banner(b: MeshBucket, s: float, t: float, z_bot: float, z_top: float, width: float, mat_key: str, yaw: float = 0.0) -> None:
    """Tall vertical double-sided hanging atrium banner suspended from ceiling."""
    hw = width * 0.5
    c_y, s_y = math.cos(yaw), math.sin(yaw)
    t_dir, n_dir = Vector((c_y, s_y, 0.0)), Vector((-s_y, c_y, 0.0))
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


def info_pillar(b: MeshBucket, s: float, t: float, z0: float, mat_key: str) -> None:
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


def big_departure_board(b: MeshBucket, s: float, t: float, z: float) -> None:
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


def hanging_dir_sign(b: MeshBucket, s: float, t: float, z: float, mat_key: str = "sign_dir", width: float = 4.6, height: float = 0.96, hang: bool = True) -> None:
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
