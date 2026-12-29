"""Reusable Main Hall architectural fixtures: panoramic lifts, escalators, balustrades, shopfronts, banners and signage."""
import math
from mathutils import Vector
from hbf_mesh import MeshBucket, to_blender


def panoramic_lift(b: MeshBucket, s: float, t: float, z0: float, z1: float, phone: bool, cab: bool = True) -> None:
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
    if not cab:
        return
    cab_z = z0 + 5.2
    b.cylinder("aluminum_fascia", to_blender(s, t, cab_z), 1.32, 1.32, 0.16, segs)
    b.cylinder("aluminum_fascia", to_blender(s, t, cab_z + 2.35), 1.32, 1.32, 0.18, segs)
    b.cylinder("led_white", to_blender(s, t, cab_z + 2.22), 0.95, 0.95, 0.06, segs)


def escalator_run(b: MeshBucket, p_bot: Vector, p_top: Vector, width: float = 1.45, phone: bool = False) -> None:
    """Commercial station escalator with solid overlapping stepped treads, stainless side skirts, glass balustrades & black handrails."""
    d = p_top - p_bot
    horiz = math.hypot(d.x, d.y)
    length = d.length
    if length < 0.5 or horiz < 0.2:
        return
    yaw = math.atan2(d.y, d.x)
    pitch = -math.atan2(d.z, horiz)
    mid = (p_bot + p_top) * 0.5
    u_dir = Vector((d.x / horiz, d.y / horiz, 0.0))
    nx, ny = -d.y / horiz, d.x / horiz

    # Solid sloped stainless-clad structural truss body under steps
    b.box("escalator_panel", mid - Vector((0, 0, 0.52)), (length + 0.4, width + 0.06, 0.72), yaw=yaw, pitch=pitch, bevel=0.03)
    # Continuous solid overlapping metallic step risers (zero gaps, never a striped ladder!)
    n_steps = max(10, min(28, int(round(horiz / (0.68 if phone else 0.40)))))
    step_run = horiz / n_steps
    step_rise = abs(d.z) / n_steps
    step_w = width - 0.30
    for si in range(n_steps):
        frac = (si + 0.5) / n_steps
        sp = p_bot.lerp(p_top, frac)
        # Tread and the riser under its lower edge; the truss and the skirts cover the rest
        low_side, across = u_dir * (-0.59 * step_run if d.z >= 0.0 else 0.59 * step_run), Vector((nx, ny, 0.0)) * (step_w * 0.5)
        top, foot = sp + Vector((0, 0, step_rise * 0.07)), Vector((0, 0, step_rise * 1.18))
        edge = [top + low_side - across, top + low_side + across]
        b.quad("step_tread", [*edge, top - low_side + across, top - low_side - across])
        b.quad("step_tread", [edge[0] - foot, edge[1] - foot, edge[1], edge[0]])
        if not phone:
            lift, back = Vector((0, 0, 0.012)), low_side * -0.12
            b.quad("stainless", [edge[0] + lift, edge[1] + lift, edge[1] + lift + back, edge[0] + lift + back])
    # Flush grooved stainless steel comb plates at both horizontal landings
    b.box("stainless", p_bot - u_dir * 0.22 + Vector((0, 0, 0.02)), (0.56, width, 0.05), yaw=yaw)
    b.box("stainless", p_top + u_dir * 0.18 + Vector((0, 0, 0.02)), (0.48, width, 0.05), yaw=yaw)

    # Solid brushed-stainless inner/outer side skirts, clear glass balustrades, and continuous black rubber handrails
    for side in (-1.0, 1.0):
        off_s = Vector((nx * side * (width * 0.46), ny * side * (width * 0.46), 0.0))
        b.box("escalator_panel", mid + off_s + Vector((0, 0, 0.14)), (length + 0.24, 0.12, 0.36), yaw=yaw, pitch=pitch)
        b.box("escalator_panel", p_bot - u_dir * 0.22 + off_s + Vector((0, 0, 0.18)), (0.52, 0.12, 0.36), yaw=yaw)
        b.box("escalator_panel", p_top + u_dir * 0.18 + off_s + Vector((0, 0, 0.18)), (0.44, 0.12, 0.36), yaw=yaw)
        b.quad("glass_clear", [
            p_bot + off_s + Vector((0, 0, 0.32)), p_top + off_s + Vector((0, 0, 0.32)),
            p_top + off_s + Vector((0, 0, 0.94)), p_bot + off_s + Vector((0, 0, 0.94)),
        ])
        b.box("rubber_black", mid + off_s + Vector((0, 0, 0.97)), (length + 0.16, 0.10, 0.08), yaw=yaw, pitch=pitch, bevel=0.02)
        b.box("rubber_black", p_bot - u_dir * 0.22 + off_s + Vector((0, 0, 0.96)), (0.50, 0.10, 0.08), yaw=yaw, bevel=0.02)
        b.box("rubber_black", p_top + u_dir * 0.18 + off_s + Vector((0, 0, 0.96)), (0.44, 0.10, 0.08), yaw=yaw, bevel=0.02)


def gallery_balustrade(b: MeshBucket, p0: Vector, p1: Vector, blue_panel: bool = False) -> None:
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
    b.tube("steel_dark", p0 + Vector((0, 0, 1.10)), p1 + Vector((0, 0, 1.10)), 0.032, 6)


def shopfront_bay(b: MeshBucket, s: float, t: float, z0: float, face_sign: float, width: float, fascia_mat: str, phone: bool, along_s: bool = False) -> None:
    """Deep warm-lit shop bay with recessed interior, shelves, goods behind clear glass, and curved backlit fascia."""
    depth = 5.4
    if along_s:
        b.box("ceiling_dark", to_blender(s, t - face_sign * depth * 0.5, z0 + 3.85), (width + 0.4, depth, 0.16))
        for ds_pier in (-width * 0.5 - 0.18, width * 0.5 + 0.18):
            b.box("steel_dark", to_blender(s + ds_pier, t - face_sign * 0.7, z0 + 1.92), (0.36, 1.5, 3.84))
            b.box("concrete_smooth", to_blender(s + ds_pier * 0.96, t - face_sign * (depth * 0.55), z0 + 1.15), (0.16, depth * 0.85, 2.2))
        # Deep warm-lit interior back wall, glowing ceiling wash, warm pendant lamps, counter & stocked goods behind glass!
        b.box("warm_shop", to_blender(s, t - face_sign * (depth - 0.25), z0 + 1.18), (width - 0.30, 0.20, 2.25))
        b.box("warm_amber_led", to_blender(s, t - face_sign * 2.2, z0 + 2.12), (width - 0.60, 0.75, 0.08))
        b.box("wood_bench", to_blender(s, t - face_sign * 1.15, z0 + 0.48), (width * 0.76, 0.78, 0.92), bevel=0.02)
        if not phone:
            # Hanging warm pendant globes inside the front display window
            for px in (-width * 0.26, 0.0, width * 0.26):
                b.tube("steel_dark", to_blender(s + px, t - face_sign * 0.95, z0 + 2.14), to_blender(s + px, t - face_sign * 0.95, z0 + 1.66), 0.014, 4)
                b.cylinder("warm_amber_led", to_blender(s + px, t - face_sign * 0.95, z0 + 1.58), 0.11, 0.09, 0.16, 8)
            # Three stocked display tiers with varied colorful merchandise behind clear glass
            goods_palette = (
                ("plant_green", "ice_white", "red_accent") if "apotheke" in fascia_mat else
                ("wood_bench", "warm_shelf", "taxi_sign") if ("bakery" in fascia_mat or "cafe" in fascia_mat) else
                ("red_accent", "db_blue", "taxi_sign")
            )
            for row_i, (sz_sh, d_sh) in enumerate(((0.76, 2.85), (1.24, 3.05), (1.72, 3.25))):
                b.box("warm_shelf", to_blender(s, t - face_sign * d_sh, z0 + sz_sh), (width * 0.84, 0.46, 0.08))
                for gi, gx in enumerate((-1.6, -0.95, -0.30, 0.35, 1.00, 1.60)):
                    gmat = goods_palette[(gi + row_i) % 3]
                    gh = 0.22 + 0.07 * ((gi + row_i) % 2)
                    b.box(gmat, to_blender(s + gx, t - face_sign * (d_sh - 0.10), z0 + sz_sh + 0.04 + gh * 0.5), (0.38, 0.26, gh))
            # Front counter goods (pastries / bottles / books right behind window!)
            for gi, gx in enumerate((-1.2, -0.4, 0.4, 1.2)):
                b.box(goods_palette[gi % 3], to_blender(s + gx, t - face_sign * 1.05, z0 + 1.05), (0.44, 0.34, 0.20))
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
    b.box("warm_shop", to_blender(s - face_sign * (depth - 0.20), t, z0 + 1.66), (0.20, width - 0.45, 2.98))
    b.box("wood_bench", to_blender(s - face_sign * 1.45, t, z0 + 0.50), (0.92, width * 0.72, 0.98), bevel=0.02)
    if not phone:
        for sz in (1.15, 1.85, 2.45):
            b.box("warm_shelf", to_blender(s - face_sign * 3.6, t, z0 + sz), (0.58, width * 0.80, 0.09))
            for gt in (-3.2, -1.6, 0.0, 1.6, 3.2):
                b.box("red_accent" if int(abs(gt)) % 2 == 0 else "taxi_sign", to_blender(s - face_sign * 3.45, t + gt, z0 + sz + 0.18), (0.34, 0.55, 0.26))
    b.box("warm_amber_led", to_blender(s - face_sign * 1.3, t, z0 + 3.12), (0.95, width - 0.8, 0.08))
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


def hanging_banner(b: MeshBucket, s: float, t: float, z_bot: float, z_top: float, width: float, mat_key: str, yaw: float = 0.0, rod_top: float = 8.95) -> None:
    """Tall vertical double-sided hanging atrium banner suspended from ceiling."""
    hw = width * 0.5
    c_y, s_y = math.cos(yaw), math.sin(yaw)
    t_dir, n_dir = Vector((c_y, s_y, 0.0)), Vector((-s_y, c_y, 0.0))
    ctr = to_blender(s, t, 0.0)
    b.box("steel_structural", ctr + Vector((0, 0, z_top + 0.06)), (width + 0.12, 0.10, 0.10), yaw=yaw)
    b.box("steel_structural", ctr + Vector((0, 0, z_bot - 0.05)), (width + 0.12, 0.10, 0.08), yaw=yaw)
    for ds in (-hw + 0.15, hw - 0.15):
        p = ctr + t_dir * ds
        b.tube("steel_dark", p + Vector((0, 0, z_top + 0.10)), p + Vector((0, 0, rod_top)), 0.025, 4)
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


def big_departure_board(b: MeshBucket, s: float, t: float, z: float, ceiling_z: float = 99.0) -> None:
    """Overhead steel suspension rods for the live master hall departure board and live analog clock."""
    w, h = 7.6, 3.3
    if z + h * 0.5 < ceiling_z:
        for ds in (-3.2, 3.2):
            b.tube("steel_structural", to_blender(s + ds, t, z + h * 0.5), to_blender(s + ds, t, min(z + h * 0.5 + 3.2, ceiling_z)), 0.055, 6)
    cs, cz = s + w * 0.5 + 1.45, z + 0.55
    b.tube("steel_structural", to_blender(cs, t, cz + 0.52), to_blender(cs, t, min(cz + 3.0, ceiling_z)), 0.045, 6)


def hanging_dir_sign(b: MeshBucket, s: float, t: float, z: float, mat_key: str = "sign_dir", width: float = 4.6, height: float = 0.96, hang: bool = True) -> None:
    b.box("db_blue", to_blender(s, t, z), (width, 0.22, height), bevel=0.02)
    if hang:
        top_z = 8.92 if z < 6.0 else z + height * 0.5 + 2.4
        for ds in (-width * 0.35, width * 0.35):
            b.tube("steel_structural", to_blender(s + ds, t, z + height * 0.5), to_blender(s + ds, t, top_z), 0.032, 4)
    hw, hh = width * 0.48, height * 0.46
    for sgn in (1.0, -1.0):
        ty = t + sgn * 0.12
        q = ([to_blender(s - hw, ty, z - hh), to_blender(s + hw, ty, z - hh),
              to_blender(s + hw, ty, z + hh), to_blender(s - hw, ty, z + hh)] if sgn > 0 else
             [to_blender(s + hw, ty, z - hh), to_blender(s - hw, ty, z - hh),
              to_blender(s - hw, ty, z + hh), to_blender(s + hw, ty, z + hh)])
        b.quad(mat_key, q, (0.0, 0.0, 1.0, 1.0))
