"""Upper Stadtbahn hall (+10 m, Gleise 11-16): curved 321 m steel-and-glass barrel vault, live-track-aligned platforms and fittings."""
import math
import bpy
from mathutils import Vector
from hbf_mesh import (
    EW_LEN, PLAT_SBAHN_Z, PLAT_Z, STADTBAHN_Z, VAULT_CROWN_Z, VAULT_EAVE_Z,
    MeshBucket, add_citylight_vitrine, add_ticket_machine, curve_dt, curve_frame, curve_t,
    to_blender, vault_half_w, vault_pt,
)

__all__ = [
    "EW_LEN", "PLAT_SBAHN_Z", "PLAT_Z", "STADTBAHN_Z", "VAULT_CROWN_Z", "VAULT_EAVE_Z",
    "MeshBucket", "add_citylight_vitrine", "add_ticket_machine", "curve_dt", "curve_frame",
    "curve_t", "to_blender", "vault_half_w", "vault_pt", "build_upper_stadtbahn",
]


def _pt_at(s: float, off: float, z: float) -> Vector:
    tc, _, across, _ = curve_frame(s)
    return to_blender(s + across[0] * off, tc + across[1] * off, z)


# The deck runs until the city map's own viaducts take over; the view hides the mapped tracks between these ends.
DECK_WEST, DECK_EAST = -231.0, 200.0

# Track centre lines as (s, offset) in metres. They follow the live trains and meet the mapped tracks at both deck ends.
_TRACKS = (
    ((-231.0, -22.6), (-198.0, -25.0), (-168.0, -27.0), (-132.0, -30.4), (0.0, -30.4), (132.0, -25.2), (157.0, -24.3), (200.0, -22.3)),  # Gleis 16
    ((-231.0, -11.6), (-168.0, -12.7), (-132.0, -13.9), (126.0, -13.9), (157.0, -16.1), (181.0, -17.2), (200.0, -16.5)),  # Gleis 15
    ((-231.0, -6.2), (-172.0, -6.9), (-132.0, -8.3), (-90.0, -9.6), (121.0, -9.6), (177.0, -11.8), (200.0, -10.9)),  # Gleis 14
    ((-231.0, 7.0), (-168.0, 8.0), (-132.0, 6.0), (100.0, 6.0), (168.0, 2.0), (200.0, 1.0)),  # Gleis 13
    ((-231.0, 12.0), (-168.0, 12.0), (-132.0, 10.8), (100.0, 10.8), (168.0, 7.0), (200.0, 8.0)),  # Gleis 12
    ((-231.0, 25.1), (-199.0, 26.1), (-128.0, 28.0), (-83.0, 29.5), (-26.0, 30.8), (12.0, 31.4), (42.0, 30.2),
     (84.0, 27.5), (112.0, 25.6), (141.0, 23.5), (180.0, 20.4), (200.0, 19.3)),  # Gleis 11
)


def _track_off(trk_idx: int, s: float) -> float:
    pts = _TRACKS[trk_idx]
    for (sa, oa), (sb, ob) in zip(pts, pts[1:]):
        if s <= sb:
            return oa + (ob - oa) * max(0.0, (s - sa) / (sb - sa))
    return pts[-1][1]


def _deck_edges(s: float) -> tuple[float, float]:
    """Deck edge offsets: 36 m either side, drawn in to the outer tracks at the narrower west approach."""
    near_west = max(0.0, min(1.0, (-190.0 - s) / 41.0))
    return -36.0 + 8.5 * near_west, 36.0 - 5.0 * near_west


def _plat_edges(kind: str, s: float) -> tuple[float, float]:
    """Curved island platform edges strictly >= 1.85 m clear of every live elevated map track."""
    if kind == "sbahn":
        frac = max(0.0, min(1.0, s / 132.0))
        oa = -26.8 + 5.2 * frac
        ob = -16.4 - 1.0 * max(0.0, min(1.0, (s - 60.0) / 72.0))
        return oa, ob
    if kind == "main_mid":
        return -5.4, 2.2
    return 14.6, 21.8


def _build_curved_barrel_vault(b: MeshBucket, phone: bool) -> None:
    """321 m curved tubular-steel & greenish-clear float-glass grid-shell barrel vault clear of all live tracks."""
    half_len = EW_LEN * 0.5
    arch_count = 16 if phone else 28
    arch_steps = 14 if phone else 28
    tube_segs = 5 if phone else 6

    for k in range(arch_count + 1):
        s = -half_len + EW_LEN * k / arch_count
        is_primary = (k % 2 == 0)
        is_portal = abs(abs(s) - 20.5) < 6.0 or abs(abs(s) - 39.5) < 6.0
        r_chord = 0.38 if is_portal else (0.24 if is_primary else 0.075)
        mat_arch = "steel_structural" if (is_portal or is_primary) else "steel_dark"
        prev_hi = prev_lo = None
        for i in range(arch_steps + 1):
            q = -1.0 + 2.0 * i / arch_steps
            p_hi = vault_pt(s, q, 0.14)
            drop = 1.45 * (1.0 - q * q)
            p_lo = vault_pt(s, q, -drop)
            if prev_hi is not None:
                b.tube(mat_arch, prev_hi, p_hi, r_chord, tube_segs)
                if is_primary and not phone and abs(q) < 0.96:
                    b.tube("steel_structural", prev_lo, p_lo, 0.085, 5)
            if is_primary and not phone and i % 2 == 0 and 0 < i < arch_steps:
                b.tube("steel_structural", p_lo, p_hi, 0.068, 5)
                b.box("steel_structural", p_hi, (0.52, 0.52, 0.20), bevel=0.02)
            prev_hi, prev_lo = p_hi, p_lo

    for s_portal in (-20.5, 20.5):
        for i in range(arch_steps):
            q0, q1 = -1.0 + 2.0 * i / arch_steps, -1.0 + 2.0 * (i + 1) / arch_steps
            b.tube("steel_structural", vault_pt(s_portal, q0, -0.30), vault_pt(s_portal, q1, -0.30), 0.52, 8)

    purlin_qs = [round(-1.0 + 2.0 * i / (10 if phone else 20), 4) for i in range((10 if phone else 20) + 1)]
    seg_count = 16 if phone else 28
    for q in purlin_qs:
        is_eave = abs(q) > 0.97
        r_p = 0.26 if is_eave else 0.052
        mat_p = "steel_structural" if is_eave else "steel_dark"
        for j in range(seg_count):
            s0 = -half_len + EW_LEN * j / seg_count
            s1 = -half_len + EW_LEN * (j + 1) / seg_count
            b.tube(mat_p, vault_pt(s0, q, 0.06), vault_pt(s1, q, 0.06), r_p, 5 if is_eave else 4)

    # Outer vault columns stand strictly outside all live tracks (|off| >= 35.2 m).
    for side in (-1.0, 1.0):
        for k in range(0, arch_count + 1, 2):
            s = -half_len + EW_LEN * k / arch_count
            p_top = vault_pt(s, side, 0.06)
            p_bot = Vector((p_top.x, p_top.y, STADTBAHN_Z - 0.1))
            b.tube("steel_structural", p_bot, p_top, 0.22, 6)

    g_segs, g_steps = (14 if phone else 24), (12 if phone else 20)
    for j in range(g_segs):
        s0, s1 = -half_len + EW_LEN * j / g_segs, -half_len + EW_LEN * (j + 1) / g_segs
        for i in range(g_steps):
            q0, q1 = -1.0 + 2.0 * i / g_steps, -1.0 + 2.0 * (i + 1) / g_steps
            b.quad("glass_vault", [vault_pt(s0, q0, 0.18), vault_pt(s1, q0, 0.18), vault_pt(s1, q1, 0.18), vault_pt(s0, q1, 0.18)])

    for q in (-0.45, 0.0, 0.45):
        for j in range(0, seg_count, 2):
            s0 = -half_len + EW_LEN * (j + 0.15) / seg_count
            s1 = -half_len + EW_LEN * (j + 0.85) / seg_count
            b.tube("led_white", vault_pt(s0, q, -0.45), vault_pt(s1, q, -0.45), 0.06, 4)


def _add_platform_stairwell(b: MeshBucket, s_pos: float, mid_o: float, pz: float, yaw_b: float, phone: bool) -> None:
    """Real recessed stairwell opening cut through the platform slab with descending escalator steps and open entry gate."""
    well_d = 2.6
    # Recessed stairwell enclosure walls below platform level
    for side_v in (-1.42, 1.42):
        p0, p1 = _pt_at(s_pos - 4.0, mid_o + side_v, pz - well_d), _pt_at(s_pos + 4.0, mid_o + side_v, pz - well_d)
        q0, q1 = _pt_at(s_pos - 4.0, mid_o + side_v, pz), _pt_at(s_pos + 4.0, mid_o + side_v, pz)
        b.quad("warm_well_wall", [p0, p1, q1, q0] if side_v > 0 else [p1, p0, q0, q1])
    for end_s, flip in ((-4.0, False), (4.0, True)):
        p0, p1 = _pt_at(s_pos + end_s, mid_o - 1.42, pz - well_d), _pt_at(s_pos + end_s, mid_o + 1.42, pz - well_d)
        q0, q1 = _pt_at(s_pos + end_s, mid_o - 1.42, pz), _pt_at(s_pos + end_s, mid_o + 1.42, pz)
        b.quad("warm_well_wall", [p1, p0, q0, q1] if flip else [p0, p1, q1, q0])
    # Lower landing floor (+Z upward normal) + descending solid escalator steps inside the open cut well
    b.quad("granite_dark", [
        _pt_at(s_pos - 4.0, mid_o + 1.42, pz - well_d), _pt_at(s_pos + 4.0, mid_o + 1.42, pz - well_d),
        _pt_at(s_pos + 4.0, mid_o - 1.42, pz - well_d), _pt_at(s_pos - 4.0, mid_o - 1.42, pz - well_d),
    ])
    n_steps = 8 if phone else 14
    step_run = 6.4 / n_steps
    step_rise = (well_d - 0.28) / n_steps
    for si in range(n_steps):
        frac = (si + 0.5) / n_steps
        sx = s_pos + 3.4 - frac * 6.4
        sz = pz - 0.14 - frac * (well_d - 0.28)
        b.box("step_tread", _pt_at(sx, mid_o, sz - step_rise * 0.45), (step_run * 1.15, 2.2, step_rise * 1.15), yaw=yaw_b)
    for hr_v in (-1.12, 1.12):
        p_bot, p_top = _pt_at(s_pos - 3.0, mid_o + hr_v, pz - well_d + 0.92), _pt_at(s_pos + 3.4, mid_o + hr_v, pz + 0.88)
        b.tube("rubber_black", p_bot, p_top, 0.045, 5)
    # Three-sided glass balustrade around stairwell leaving the +s entry end cleanly open for boarding passengers
    for side_v in (-1.52, 1.52):
        p_a, p_b = _pt_at(s_pos - 4.1, mid_o + side_v, pz + 0.06), _pt_at(s_pos + 4.1, mid_o + side_v, pz + 0.06)
        b.quad("glass_clear", [p_a, p_b, p_b + Vector((0, 0, 1.02)), p_a + Vector((0, 0, 1.02))])
        b.tube("stainless", p_a + Vector((0, 0, 1.04)), p_b + Vector((0, 0, 1.04)), 0.032, 6)
        for dp in (-4.1, -1.4, 1.4, 4.1):
            pp = _pt_at(s_pos + dp, mid_o + side_v, pz + 0.06)
            b.tube("steel_dark", pp, pp + Vector((0, 0, 1.04)), 0.024, 4)
    p_l, p_r = _pt_at(s_pos - 4.1, mid_o - 1.52, pz + 0.06), _pt_at(s_pos - 4.1, mid_o + 1.52, pz + 0.06)
    b.quad("glass_clear", [p_l, p_r, p_r + Vector((0, 0, 1.02)), p_l + Vector((0, 0, 1.02))])
    b.tube("stainless", p_l + Vector((0, 0, 1.04)), p_r + Vector((0, 0, 1.04)), 0.032, 6)


def _build_curved_platforms_and_tracks(b: MeshBucket, phone: bool) -> None:
    segs = 24 if phone else 42
    deck_l = DECK_EAST - DECK_WEST

    # Continuous solid elevated viaduct deck across all 6 tracks (no open slot below active tracks).
    for j in range(segs):
        s0, s1 = DECK_WEST + deck_l * j / segs, DECK_WEST + deck_l * (j + 1) / segs
        s_mid = 0.5 * (s0 + s1)
        bed_mat = "slab_track" if abs(s_mid) < 88.0 else "ballast"
        (a0, b0), (a1, b1) = _deck_edges(s0), _deck_edges(s1)
        b.quad(bed_mat, [_pt_at(s0, b0, STADTBAHN_Z - 0.08), _pt_at(s1, b1, STADTBAHN_Z - 0.08),
                         _pt_at(s1, a1, STADTBAHN_Z - 0.08), _pt_at(s0, a0, STADTBAHN_Z - 0.08)])
        b.quad("ceiling_slat", [_pt_at(s0, a0, STADTBAHN_Z - 0.78), _pt_at(s1, a1, STADTBAHN_Z - 0.78),
                                _pt_at(s1, b1, STADTBAHN_Z - 0.78), _pt_at(s0, b0, STADTBAHN_Z - 0.78)])
        for e0, e1, flip in [(a0, a1, True), (b0, b1, False)]:
            qpts = [_pt_at(s0, e0, STADTBAHN_Z - 0.78), _pt_at(s1, e1, STADTBAHN_Z - 0.78),
                    _pt_at(s1, e1, STADTBAHN_Z + 0.15), _pt_at(s0, e0, STADTBAHN_Z + 0.15)]
            b.quad("concrete_smooth", qpts[::-1] if flip else qpts)
    for s_end in (DECK_WEST, DECK_EAST):
        near_o, far_o = _deck_edges(s_end)[::1 if s_end < 0 else -1]
        b.quad("concrete_smooth", [_pt_at(s_end, near_o, STADTBAHN_Z - 0.78), _pt_at(s_end, far_o, STADTBAHN_Z - 0.78),
                                   _pt_at(s_end, far_o, STADTBAHN_Z - 0.08), _pt_at(s_end, near_o, STADTBAHN_Z - 0.08)])

    # Six real 1,435 mm elevated Stadtbahn tracks (concrete slab plinth, sleepers, steel rails & 750 V third rails)
    # strictly aligned with the live elevated train curves and below z = STADTBAHN_Z + 0.16 (0.20 m clearance floor).
    rail_segs = 21 if phone else 42
    sl_step = 3.2 if phone else 1.5
    for trk_idx in range(6):
        is_sbahn = trk_idx < 2
        for j in range(rail_segs):
            s0, s1 = DECK_WEST + deck_l * j / rail_segs, DECK_WEST + deck_l * (j + 1) / rail_segs
            o0, o1 = _track_off(trk_idx, s0), _track_off(trk_idx, s1)
            # Raised Feste Fahrbahn concrete track plinth (+Z upward normal)
            b.quad("concrete_smooth", [
                _pt_at(s0, o0 + 1.28, STADTBAHN_Z - 0.03), _pt_at(s1, o1 + 1.28, STADTBAHN_Z - 0.03),
                _pt_at(s1, o1 - 1.28, STADTBAHN_Z - 0.03), _pt_at(s0, o0 - 1.28, STADTBAHN_Z - 0.03),
            ])
            # 1,435 mm steel rails (z = +0.055, r = 0.052 -> max z = 10.107 < 10.20 clearance)
            for dr in (-0.7175, 0.7175):
                b.tube("steel_rail", _pt_at(s0, o0 + dr, STADTBAHN_Z + 0.055), _pt_at(s1, o1 + dr, STADTBAHN_Z + 0.055), 0.052, 4)
            # Yellow 750 V S-Bahn third rail on outer edge (z = +0.11, r = 0.042 -> max z = 10.152 < 10.20 clearance)
            if is_sbahn:
                tr_off = -1.16 if trk_idx == 0 else 1.16
                b.tube("third_rail", _pt_at(s0, o0 + tr_off, STADTBAHN_Z + 0.11), _pt_at(s1, o1 + tr_off, STADTBAHN_Z + 0.11), 0.042, 4)
        # Concrete sleepers along the track (dedicated material outside platform UV1 lightmap for ~5 cm platform texels)
        s_cur = DECK_WEST + 1.0
        while s_cur < DECK_EAST - 1.0:
            oc = _track_off(trk_idx, s_cur)
            _, _, _, yaw_b = curve_frame(s_cur)
            b.box("sleeper_concrete", _pt_at(s_cur, oc, STADTBAHN_Z + 0.005), (0.24, 2.24, 0.05), yaw=yaw_b)
            s_cur += sl_step

    # Three curved island platforms strictly between live elevated tracks (edge >= 1.85 m from track centre).
    plat_defs = [
        ("sbahn", PLAT_SBAHN_Z, (-19.3, 9.9)),
        ("main_mid", PLAT_Z, (-15.0, 14.2)),
        ("main_south", PLAT_Z, (-10.6, 18.6)),
    ]
    stair_xs = (-56.0, -34.0, 34.0, 62.0)
    plat_len = 264.0
    p_segs = 33
    posters = ["poster_1", "poster_2", "poster_3"]

    for p_idx, (kind, pz, lift_xs) in enumerate(plat_defs):
        for j in range(p_segs):
            s0, s1 = -plat_len * 0.5 + plat_len * j / p_segs, -plat_len * 0.5 + plat_len * (j + 1) / p_segs
            s_mid = 0.5 * (s0 + s1)
            oa0, ob0 = _plat_edges(kind, s0)
            oa1, ob1 = _plat_edges(kind, s1)
            mid0, mid1 = 0.5 * (oa0 + ob0), 0.5 * (oa1 + ob1)
            has_cut = any(abs(s_mid - sx) < 4.2 for sx in stair_xs) or any(abs(s_mid - lx) < 2.2 for lx in lift_xs)
            inner_half = 1.50

            strips = [
                (oa0, oa0 + 0.42, oa1, oa1 + 0.42, "concrete_smooth"),
                (oa0 + 0.42, oa0 + 0.80, oa1 + 0.42, oa1 + 0.80, "granite_light"),
                (oa0 + 0.80, oa0 + 1.15, oa1 + 0.80, oa1 + 1.15, "tactile_white"),
                (oa0 + 1.15, oa0 + 1.32, oa1 + 1.15, oa1 + 1.32, "safety_dark"),
                (oa0 + 1.32, mid0 - inner_half, oa1 + 1.32, mid1 - inner_half, "granite_light"),
                (mid0 + inner_half, ob0 - 1.32, mid1 + inner_half, ob1 - 1.32, "granite_light"),
                (ob0 - 1.32, ob0 - 1.15, ob1 - 1.32, ob1 - 1.15, "safety_dark"),
                (ob0 - 1.15, ob0 - 0.80, ob1 - 1.15, ob1 - 0.80, "tactile_white"),
                (ob0 - 0.80, ob0 - 0.42, ob1 - 0.80, ob1 - 0.42, "granite_light"),
                (ob0 - 0.42, ob0, ob1 - 0.42, ob1, "concrete_smooth"),
            ]
            if not has_cut:
                strips.append((mid0 - inner_half, mid0 + inner_half, mid1 - inner_half, mid1 + inner_half, "granite_dark"))
            for a0, b0, a1, b1, mat_k in strips:
                if b0 <= a0 + 0.02 or b1 <= a1 + 0.02:
                    continue
                b.quad(mat_k, [_pt_at(s0, b0, pz), _pt_at(s1, b1, pz), _pt_at(s1, a1, pz), _pt_at(s0, a0, pz)])
            for e0, e1, flip in [(oa0, oa1, True), (ob0, ob1, False)]:
                qpts = [_pt_at(s0, e0, STADTBAHN_Z - 0.08), _pt_at(s1, e1, STADTBAHN_Z - 0.08),
                        _pt_at(s1, e1, pz), _pt_at(s0, e0, pz)]
                b.quad("concrete_smooth", qpts[::-1] if flip else qpts)

        # Closed platform ends
        for s_end in (-plat_len * 0.5, plat_len * 0.5):
            oa, ob = _plat_edges(kind, s_end)
            near_o, far_o = (ob, oa) if s_end > 0 else (oa, ob)
            b.quad("concrete_smooth", [_pt_at(s_end, near_o, STADTBAHN_Z - 0.08), _pt_at(s_end, far_o, STADTBAHN_Z - 0.08),
                                       _pt_at(s_end, far_o, pz), _pt_at(s_end, near_o, pz)])

        # Overhead platform signs (strictly z >= 15.2 m to clear 4.6 m track envelope; live clocks mount separately)
        sign_mat = "sign_sbahn" if kind == "sbahn" else "sign_main"
        for idx_s, s_pos in enumerate((-78.0, -34.0, 0.0, 34.0, 78.0)):
            oa, ob = _plat_edges(kind, s_pos)
            mid_o = 0.5 * (oa + ob)
            _, _, _, yaw_b = curve_frame(s_pos)
            sc = _pt_at(s_pos, mid_o, pz + 4.45)
            for dr in (-1.25, 1.25):
                p_rod = _pt_at(s_pos, mid_o + dr, pz + 4.86)
                b.tube("steel_dark", p_rod, Vector((p_rod.x, p_rod.y, pz + 8.4)), 0.032, 4)
            b.box("db_blue", sc, (0.24, 3.2, 0.80), yaw=yaw_b, bevel=0.02)
            c_y, s_y = math.cos(yaw_b), math.sin(yaw_b)
            n_dir, t_dir = Vector((c_y, s_y, 0.0)), Vector((-s_y, c_y, 0.0))
            for sgn in (-1.0, 1.0):
                face_c = sc + n_dir * (sgn * 0.13)
                hw_s, hh_s = 1.55, 0.37
                q = ([face_c - t_dir * hw_s - Vector((0, 0, hh_s)), face_c + t_dir * hw_s - Vector((0, 0, hh_s)),
                      face_c + t_dir * hw_s + Vector((0, 0, hh_s)), face_c - t_dir * hw_s + Vector((0, 0, hh_s))] if sgn > 0 else
                     [face_c + t_dir * hw_s - Vector((0, 0, hh_s)), face_c - t_dir * hw_s - Vector((0, 0, hh_s)),
                      face_c - t_dir * hw_s + Vector((0, 0, hh_s)), face_c + t_dir * hw_s + Vector((0, 0, hh_s))])
                b.quad(sign_mat, q, (0.0, 0.0, 1.0, 1.0))

            sec_c = _pt_at(s_pos - 1.2, mid_o - 2.1, pz + 4.35)
            b.tube("steel_dark", sec_c + Vector((0, 0, 0.25)), sec_c + Vector((0, 0, 3.8)), 0.025, 4)
            b.box("db_blue", sec_c, (0.50, 0.50, 0.50), yaw=yaw_b, bevel=0.02)
            sec_mat = "sector_c" if idx_s % 2 == 0 else "sector_e"
            for sgn in (-1.0, 1.0):
                fc, r = sec_c + n_dir * (sgn * 0.26), 0.23
                q = ([fc - t_dir * r - Vector((0, 0, r)), fc + t_dir * r - Vector((0, 0, r)),
                      fc + t_dir * r + Vector((0, 0, r)), fc - t_dir * r + Vector((0, 0, r))] if sgn > 0 else
                     [fc + t_dir * r - Vector((0, 0, r)), fc - t_dir * r - Vector((0, 0, r)),
                      fc - t_dir * r + Vector((0, 0, r)), fc + t_dir * r + Vector((0, 0, r))])
                b.quad(sec_mat, q, (0.0, 0.0, 1.0, 1.0))

        # Recessed stairwells with open landings + platform benches, bins, vitrines & ticket machines centered safely inside
        for k_e, s_pos in enumerate(stair_xs):
            oa, ob = _plat_edges(kind, s_pos)
            mid_o = 0.5 * (oa + ob)
            _, _, _, yaw_b = curve_frame(s_pos)
            _add_platform_stairwell(b, s_pos, mid_o, pz, yaw_b, phone)

            oa_b, ob_b = _plat_edges(kind, s_pos + 8.0)
            mid_b = 0.5 * (oa_b + ob_b)
            bench_c = _pt_at(s_pos + 8.0, mid_b, pz)
            b.box("steel_dark", bench_c + Vector((0, 0, 0.22)), (2.4, 0.54, 0.08), yaw=yaw_b, bevel=0.02)
            b.box("wood_bench", bench_c + Vector((0, 0, 0.45)), (2.4, 0.52, 0.06), yaw=yaw_b, bevel=0.02)
            b.box("steel_structural", bench_c + Vector((0, 0, 0.72)), (2.4, 0.06, 0.36), yaw=yaw_b, bevel=0.015)
            b.cylinder("stainless", _pt_at(s_pos + 10.2, mid_b, pz + 0.52), 0.22, 0.22, 1.04, 12)
            add_citylight_vitrine(b, _pt_at(s_pos + 12.6, mid_b, pz), yaw_b, posters[(k_e + p_idx) % 3])
            if not phone:
                add_ticket_machine(b, _pt_at(s_pos + 15.8, mid_b, pz), yaw_b)


def build_upper_stadtbahn(col: bpy.types.Collection, mats: dict[str, bpy.types.Material], phone: bool = False) -> list[bpy.types.Object]:
    bucket = MeshBucket(col, mats)
    _build_curved_barrel_vault(bucket, phone)
    _build_curved_platforms_and_tracks(bucket, phone)

    # Underside of north viaduct + 1. OG north gallery balcony & signs (strictly z <= 9.4 m, clear of tracks above)
    b = bucket
    b.box("concrete_smooth", to_blender(10.0, -39.5, 8.65), (42.0, 2.4, 1.25))
    sx, sy, sz = 11.2, -43.5, 7.15
    b.box("db_blue", to_blender(sx, sy, sz), (3.8, 0.22, 0.88), bevel=0.02)
    for dr in (-1.3, 1.3):
        b.tube("steel_dark", to_blender(sx + dr, sy, sz + 0.44), to_blender(sx + dr, sy, 8.6), 0.03, 4)
    for sgn in (-1.0, 1.0):
        ty = sy + sgn * 0.12
        q = ([to_blender(sx + 1.85, ty, sz - 0.41), to_blender(sx - 1.85, ty, sz - 0.41),
              to_blender(sx - 1.85, ty, sz + 0.41), to_blender(sx + 1.85, ty, sz + 0.41)] if sgn < 0 else
             [to_blender(sx - 1.85, ty, sz - 0.41), to_blender(sx + 1.85, ty, sz - 0.41),
              to_blender(sx + 1.85, ty, sz + 0.41), to_blender(sx - 1.85, ty, sz + 0.41)])
        b.quad("sign_upper_dir", q, (0.0, 0.0, 1.0, 1.0))
    b.box("granite_light", to_blender(10.0, -49.5, 4.50), (36.0, 12.0, 0.30))
    b.box("aluminum_fascia", to_blender(10.0, -43.5, 4.30), (36.0, 0.32, 0.72))
    b.quad("glass_clear", [to_blender(-6.0, -46.2, 4.70), to_blender(24.0, -46.2, 4.70),
                           to_blender(24.0, -46.2, 5.78), to_blender(-6.0, -46.2, 5.78)])
    b.tube("stainless", to_blender(-6.0, -46.2, 5.80), to_blender(24.0, -46.2, 5.80), 0.032, 6)
    b.box("warm_shop", to_blender(15.5, -40.5, 6.2), (10.5, 0.24, 3.0))
    b.quad("shop_bakery", [to_blender(15.5, -42.2, 6.1), to_blender(10.5, -42.2, 6.1),
                           to_blender(10.5, -42.2, 7.0), to_blender(15.5, -42.2, 7.0)], (0.0, 0.0, 1.0, 1.0))
    b.quad("shop_flowers", [to_blender(24.5, -42.2, 6.4), to_blender(19.0, -42.2, 6.4),
                            to_blender(19.0, -42.2, 7.3), to_blender(24.5, -42.2, 7.3)], (0.0, 0.0, 1.0, 1.0))
    b.box("plant_green", to_blender(21.5, -43.2, 5.35), (3.4, 1.1, 1.2), bevel=0.14)

    return bucket.finalize("Upper", uv_tile_m=2.4)
