"""Main Hall (EG & 1. OG): polished granite concourse, coffered ceiling, columns, banners, info pillars, shops & escalators."""
import math
import bpy
from hbf_hall_fixtures import (
    big_departure_board as _big_departure_board,
    escalator_run as _escalator_run,
    gallery_balustrade as _gallery_balustrade,
    hanging_banner as _hanging_banner,
    hanging_dir_sign as _hanging_dir_sign,
    info_pillar as _info_pillar,
    panoramic_lift as _panoramic_lift,
    shopfront_bay as _shopfront_bay,
)
from hbf_mesh import MeshBucket, add_citylight_vitrine, add_ticket_machine, curve_frame, portal_t, to_blender
from hbf_north import GALLERY_S, NORTH_LIFT_S, build_north_hall
from hbf_south_basement import WELLS, build_south_basement
from hbf_stairs import lobby_bays, lobby_sign


def _lift_pt(s_curve: float, off: float) -> tuple[float, float]:
    tc, _, across, _ = curve_frame(s_curve)
    return s_curve + across[0] * off, tc + across[1] * off


def _add_side_deck_with_lift_holes(b: MeshBucket, s0: float, s1: float, og_z: float, well_s: float, holes_t: list[float]) -> None:
    """1. OG side gallery deck split cleanly around panoramic lift openings and cross-gallery junctions."""
    edge_s = well_s if s0 > 0 else -well_s
    cross_spans = [(-22.0, -10.0), (23.8, 39.8)]
    t_cuts = sorted(
        [GALLERY_S]
        + [t + d for t in holes_t for d in (-1.85, 1.85)]
        + [v for span in cross_spans for v in span]
        + [portal_t(1.0, s0 if s0 < 0 else s1) - 1.6]
    )
    cx, w = 0.5 * (s0 + s1), s1 - s0
    for i in range(0, len(t_cuts) - 1):
        ta, tb = t_cuts[i], t_cuts[i + 1]
        if tb - ta < 0.15:
            continue
        tm = 0.5 * (ta + tb)
        in_hole = any(abs(tm - ht) < 1.82 for ht in holes_t)
        in_cross = any(ca <= tm <= cb for ca, cb in cross_spans)
        if in_hole:
            sa, sb = (16.5, s1) if s0 > 0 else (s0, -16.5)
            b.box("granite_hall", to_blender(0.5 * (sa + sb), tm, og_z - 0.18), (sb - sa, tb - ta, 0.36))
            b.box("ceiling_dark", to_blender(0.5 * (sa + sb), tm, og_z - 0.42), (sb - sa - 0.2, tb - ta, 0.12))
        else:
            b.box("granite_hall", to_blender(cx, tm, og_z - 0.18), (w, tb - ta, 0.36))
            b.box("ceiling_dark", to_blender(cx, tm, og_z - 0.42), (w - 0.3, tb - ta, 0.12))
            b.box("led_white", to_blender(cx, tm, og_z - 0.50), (0.42, max(0.2, tb - ta - 0.2), 0.06))
            if not in_cross:
                b.box("aluminum_fascia", to_blender(edge_s, tm, og_z - 0.62), (0.30, tb - ta, 1.24), bevel=0.02)
                _gallery_balustrade(b, to_blender(edge_s, ta, og_z), to_blender(edge_s, tb, og_z))


def build_main_hall(col: bpy.types.Collection, mats: dict[str, bpy.types.Material], phone: bool = False) -> list[bpy.types.Object]:
    b = MeshBucket(col, mats)
    eg_z, og_z = 0.28, 4.65
    hall_s = 20.0

    # 1. Polished granite EG concourse floor cut cleanly around the two wide escalator wells (+Z upward normals!)
    def floor_slab(sa: float, sb: float, ta: float, tb: float) -> None:
        b.quad("granite_hall", [to_blender(sa, tb, eg_z), to_blender(sb, tb, eg_z),
                                to_blender(sb, ta, eg_z), to_blender(sa, ta, eg_z)],
               (sa / 4.8, -tb / 4.8, sb / 4.8, -ta / 4.8))

    floor_slab(-hall_s, hall_s, 2.2, 62.0)
    b.quad("granite_hall", [to_blender(-hall_s, portal_t(1.0, -hall_s) - 0.02, eg_z), to_blender(hall_s, portal_t(1.0, hall_s), eg_z),
                            to_blender(hall_s, 62.0, eg_z), to_blender(-hall_s, 62.0, eg_z)])
    floor_slab(-hall_s, -16.5, -14.0, 2.2)
    floor_slab(-3.4, 3.4, -14.0, 2.2)
    floor_slab(16.5, hall_s, -14.0, 2.2)

    # Two open wells with moving stairs down to the shopping level
    build_south_basement(b, phone)
    for w_idx, (s0, s1) in enumerate(WELLS):
        t0, t1 = -14.0, 2.2
        # Glass balustrades with a steel handrail, leaving an open 4.2 m entry gate at the escalator top landing (t=2.2)
        _gallery_balustrade(b, to_blender(s0, t0, eg_z), to_blender(s1, t0, eg_z))
        _gallery_balustrade(b, to_blender(s0, t0, eg_z), to_blender(s0, t1, eg_z))
        _gallery_balustrade(b, to_blender(s1, t0, eg_z), to_blender(s1, t1, eg_z))
        if w_idx == 0:
            # Escalators at s = -13.15, -11.15 -> leave s in [-14.2 .. -10.0] open!
            _gallery_balustrade(b, to_blender(s0, t1, eg_z), to_blender(-14.2, t1, eg_z))
            _gallery_balustrade(b, to_blender(-10.0, t1, eg_z), to_blender(s1 - 3.4, t1, eg_z))
            _gallery_balustrade(b, to_blender(s1 - 3.4, t1, eg_z), to_blender(s1, t1, eg_z), blue_panel=True)
        else:
            # Escalators at s = +11.35, +13.35 -> leave s in [10.2 .. 14.4] open!
            _gallery_balustrade(b, to_blender(s0, t1, eg_z), to_blender(10.2, t1, eg_z))
            _gallery_balustrade(b, to_blender(14.4, t1, eg_z), to_blender(s1, t1, eg_z))

    # Central ascending escalator bank connecting EG (t=1.5) to 1. OG north gallery (t=-9.8) through open railing gate
    for s_e in (-0.8, 1.0):
        _escalator_run(b, to_blender(s_e, 1.5, eg_z), to_blender(s_e, -9.8, og_z), 1.45, phone)

    # 2. Six panoramic glass lifts positioned strictly on Upper Platforms A, B, C (clear of all live tracks!)
    lifts_west = [_lift_pt(NORTH_LIFT_S[0], -21.5), _lift_pt(-15.0, -1.6), _lift_pt(-10.6, 18.3)]
    lifts_east = [_lift_pt(NORTH_LIFT_S[1], -21.5), _lift_pt(14.2, -1.6), _lift_pt(18.6, 18.3)]
    for ls, lt in lifts_west + lifts_east:
        _panoramic_lift(b, ls, lt, eg_z, 14.4, phone)

    # 3. 1. OG Shopping Gallery decks with real openings cut around lifts and central escalator landing
    well_s, fascia_h = 13.8, 1.24
    _add_side_deck_with_lift_holes(b, -hall_s, -well_s, og_z, well_s, [lt for _, lt in lifts_west[1:]])
    _add_side_deck_with_lift_holes(b, well_s, hall_s, og_z, well_s, [lt for _, lt in lifts_east[1:]])

    build_north_hall(b, [lifts_west[0], lifts_east[0]], phone)

    # Back north 1. OG gallery deck (t = -10..-22) with open 4.2 m escalator entry gate in its railing!
    b.box("granite_hall", to_blender(0.0, -16.0, og_z - 0.18), (well_s * 2.0, 12.0, 0.36))
    b.box("warm_well_wall", to_blender(0.0, -16.0, og_z - 0.42), (well_s * 2.0, 11.8, 0.14))
    b.box("aluminum_fascia", to_blender(0.0, -10.0, og_z - fascia_h * 0.5), (well_s * 2.0, 0.30, fascia_h), bevel=0.02)
    _gallery_balustrade(b, to_blender(-well_s, -10.0, og_z), to_blender(-2.0, -10.0, og_z))
    _gallery_balustrade(b, to_blender(2.2, -10.0, og_z), to_blender(well_s, -10.0, og_z))

    # South foreground 1. OG gallery deck (t = 23.8..39.8, z = 4.65)
    b.box("granite_hall", to_blender(0.0, 31.8, og_z - 0.18), (well_s * 2.0, 16.0, 0.36))
    b.box("aluminum_fascia", to_blender(0.0, 23.8, og_z - fascia_h * 0.5), (well_s * 2.0, 0.30, fascia_h), bevel=0.02)
    _gallery_balustrade(b, to_blender(-well_s, 23.8, og_z), to_blender(well_s, 23.8, og_z))

    # Dark coffered ceiling over central-south concourse (no bake helper walls shipped!)
    b.box("ceiling_field", to_blender(0.0, 14.9, 9.08), (hall_s * 2.0, 19.0, 0.18))
    for t_beam in (5.6, 11.2, 16.8, 22.4):
        b.box("ceiling_field", to_blender(0.0, t_beam, 8.86), (hall_s * 2.0, 0.46, 0.24))
    for s_c in (-13.0, -7.5, -2.0, 3.5, 9.0, 14.5):
        b.box("ceiling_field", to_blender(s_c, 14.9, 8.87), (0.36, 18.8, 0.22))
        for t_c in (8.4, 14.0, 19.6):
            b.box("ceiling_coffer", to_blender(s_c + 2.75, t_c, 8.95), (4.6, 4.6, 0.08))

    # Solid continuous outer enclosure walls behind all EG & 1. OG shop bays (closes all exterior wall gaps!)
    # Beside the shop bays (|t| < 40) the wall steps out behind their back walls, so the lit rooms stay in sight. Next to
    # them, up to |t| = 54, the glass of the two office towers closes the hall.
    shop_t, tower_t, back_s, bay_w = 40.25, 54.0, 25.3, 11.5
    for sgn in (-1.0, 1.0):
        wall_s, bay_s = sgn * 20.2, sgn * 0.5 * (19.7 + back_s)
        t_end = portal_t(1.0, wall_s) - 0.4  # The side walls end at the skewed south glass
        b.box("concrete_smooth", to_blender(wall_s, 0.5 * (tower_t + t_end), 4.60), (0.36, t_end - tower_t, 9.20))
        for end in (-1.0, 1.0):
            b.box("concrete_smooth", to_blender(bay_s, end * (shop_t - 0.02), 4.60), (back_s - 19.7, 0.16, 9.20))
        lobbies = lobby_bays(sgn, bay_w)
        b.box("concrete_smooth", to_blender(sgn * back_s, 0.0, 0.5 * og_z), (0.30, shop_t * 2.0, og_z))
        stops = [-shop_t, *[v for t_open in sorted(lobbies.values()) for v in t_open], shop_t]
        for ta, tb in zip(stops[::2], stops[1::2]):  # Open behind the stairs up to the platforms
            b.box("concrete_smooth", to_blender(sgn * back_s, 0.5 * (ta + tb), 0.5 * (og_z + 9.20)), (0.30, tb - ta, 9.20 - og_z))
        for k in range(-3, 4):
            if k in lobbies:
                lobby_sign(b, sgn, bay_w * k)
            else:
                b.box("concrete_smooth", to_blender(bay_s, bay_w * k, 9.11), (back_s - 19.7, bay_w, 0.18))
        for z_lo, z_hi in ((3.62, og_z - 0.02), (og_z + 3.34, 9.02)):
            b.box("concrete_smooth", to_blender(sgn * 19.9, 0.0, 0.5 * (z_lo + z_hi)), (0.36, shop_t * 2.0, z_hi - z_lo))
        for k_pier in range(8):
            b.box("concrete_smooth", to_blender(sgn * 19.9, (k_pier - 3.5) * bay_w, 4.60), (0.50, 0.66, 8.84))
        for z_fl in (eg_z, og_z):
            b.box("granite_hall", to_blender(sgn * 19.9 + (1.5 if sgn > 0.0 else -0.3), 0.5 * (shop_t + tower_t), z_fl - 0.07), (3.0 if sgn > 0.0 else 0.6, tower_t - shop_t, 0.12))  # Floor strip up to the tower glass
            b.box("granite_hall", to_blender(bay_s, 0.0, z_fl - 0.07), (back_s - 19.7, shop_t * 2.0, 0.12))
    b.box("concrete_smooth", to_blender(0.0, -16.0, og_z + 2.15), (hall_s * 2.04, 0.36, 4.50))  # Back wall of the gallery shops

    # 4. Cylindrical concourse columns (perimeter columns clear of both escalator wells!)
    for ps, pt in ((-1.8, 5.5), (7.6, 6.8), (-11.2, 5.5), (-1.8, -9.2), (17.4, -9.2), (-17.4, -9.2)):
        b.cylinder("concrete_column", to_blender(ps, pt, eg_z + 4.30), 0.52, 0.52, 8.60, 18)
        b.cylinder("steel_structural", to_blender(ps, pt, 8.82), 0.58, 0.96, 0.34, 18)
    b.cylinder("poster_1", to_blender(7.6, 6.8, eg_z + 1.15), 0.57, 0.57, 1.55, 18, pictures=3)

    # 5. Distinct shopfronts along the 1. OG north gallery and both side walls
    shop_mats = ["shop_apotheke", "shop_drogerie", "shop_cafe", "shop_bakery", "shop_flowers", "shop_presse"]
    for sb, mk in ((-10.2, "shop_apotheke"), (-3.4, "shop_cafe"), (3.4, "shop_bakery"), (10.2, "shop_drogerie"), (16.6, "shop_presse")):
        _shopfront_bay(b, sb, -10.4, og_z - 0.05, 1.0, 5.2, mk, phone, along_s=True)
    for side_idx, (wall_s, face_sgn) in enumerate([(-19.5, 1.0), (19.5, -1.0)]):
        for z_fl in (eg_z, og_z):
            for k, t_pos in enumerate(bay_w * n for n in range(-3, 4)):
                if z_fl == og_z and k - 3 in lobby_bays(-face_sgn, bay_w):
                    continue  # The way up to the platforms
                mat_k = shop_mats[(k + side_idx * 2 + (1 if z_fl > 2.0 else 0)) % len(shop_mats)]
                _shopfront_bay(b, wall_s, t_pos, z_fl, face_sgn, 11.4, mat_k, phone)

    # 6. Vertical hanging atrium banners suspended from ceiling rods
    _hanging_banner(b, -4.15, 5.3, 2.55, 8.40, 2.95, "banner_1", 0.0)
    _hanging_banner(b, 0.25, 2.2, 2.65, 8.20, 2.15, "banner_2", 0.0)
    _hanging_banner(b, 1.75, 4.4, 2.55, 8.40, 2.15, "banner_3", math.radians(74.0))

    # 7. Structural hanger frames for the two live hall master departure boards (live screens & clocks mount in Three.js!)
    _big_departure_board(b, 0.0, 23.2, 7.45, ceiling_z=8.95)
    for s in (-9.0, 9.0):  # Rods of the two small boards
        for ds in (-0.85, 0.85):
            b.tube("steel_structural", to_blender(s + ds, 14.0, 3.6), to_blender(s + ds, 14.0, 8.98), 0.025, 5)

    # 8. Orange-and-blue Information Pillars & ceiling-hung directional signs (mounted on hanger rods, clear headroom!)
    _info_pillar(b, 1.35, 5.5, eg_z, "info_78")
    _info_pillar(b, -5.6, 5.5, eg_z, "info_14")
    _hanging_dir_sign(b, -5.7, 10.6, 3.45, "sign_dir", 6.2, 0.96, hang=True)

    # Travel suitcases & stainless bins on the concourse floor
    for ls, lt in ((2.4, 7.2), (3.8, 8.4), (-0.4, 7.6), (5.2, 6.4), (-3.8, 8.2), (6.5, 8.0)):
        b.box("luggage_dark", to_blender(ls, lt, eg_z + 0.34), (0.28, 0.48, 0.64), yaw=0.3 * ls, bevel=0.03)
        b.tube("stainless", to_blender(ls, lt, eg_z + 0.66), to_blender(ls, lt, eg_z + 1.02), 0.015, 4)

    posters = ["poster_1", "poster_2", "poster_3"]
    for idx_h, t_h in enumerate((-36.0, -16.0, 18.0, 40.0)):
        add_citylight_vitrine(b, to_blender(-15.2, t_h, og_z), 0.0, posters[idx_h % 3])
        add_citylight_vitrine(b, to_blender(15.2, t_h, og_z), 0.0, posters[(idx_h + 1) % 3])
        if not phone and t_h > -30.0:  # The open well lies beside the first one
            add_ticket_machine(b, to_blender(15.6, t_h + 4.0, eg_z), math.pi * 0.5)
    b.cylinder("stainless", to_blender(9.4, 7.8, eg_z + 0.52), 0.28, 0.28, 1.04, 12)

    # Steel posts for the live concourse clocks (live clock faces mount in Three.js!)
    b.cylinder("steel_structural", to_blender(2.6, 68.0, eg_z + 1.8), 0.08, 0.08, 3.6, 10)

    return b.finalize("MainHall", uv_tile_m=2.4)
