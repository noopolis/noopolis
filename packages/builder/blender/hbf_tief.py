"""Lower Platform Hall (Tiefbahnhof, Gleise 1-8): enclosed underground hall, slatted ceiling with escalator openings, LEDs and ICE 3neo."""
import math
import bpy
from mathutils import Vector
from hbf_mesh import MeshBucket, add_citylight_vitrine, to_blender
from hbf_hall_fixtures import escalator_run as _escalator_run
from hbf_trains import import_train_consist


def _build_slatted_ceiling_with_openings(b: MeshBucket, half_len: float, ceil_z: float, plat_centres: list[float]) -> None:
    """Slatted metal ceiling split cleanly around recessed stairwell openings above every ascending escalator run."""
    open_t_spans = [(-17.0, -5.0), (1.0, 13.0), (25.0, 37.0)]
    s_cuts = sorted([-30.0] + [ps + d for ps in plat_centres for d in (-1.2, 1.2)] + [30.0])
    t_cuts = sorted([-half_len] + [v for pair in open_t_spans for v in pair] + [half_len])

    for i in range(len(s_cuts) - 1):
        sa, sb = s_cuts[i], s_cuts[i + 1]
        sm = 0.5 * (sa + sb)
        is_esc_band = any(abs(sm - ps) < 1.15 for ps in plat_centres)
        for j in range(len(t_cuts) - 1):
            ta, tb = t_cuts[j], t_cuts[j + 1]
            tm = 0.5 * (ta + tb)
            is_open_t = any(ta >= oa - 0.05 and tb <= ob + 0.05 for oa, ob in open_t_spans)
            if is_esc_band and is_open_t:
                # Recessed illuminated ceiling stairwell opening rising +2.4 m above the escalator landing!
                well_top = ceil_z + 2.4
                b.quad("warm_well_wall", [to_blender(sa, ta, ceil_z), to_blender(sb, ta, ceil_z),
                                          to_blender(sb, ta, well_top), to_blender(sa, ta, well_top)])
                b.quad("warm_well_wall", [to_blender(sb, tb, ceil_z), to_blender(sa, tb, ceil_z),
                                          to_blender(sa, tb, well_top), to_blender(sb, tb, well_top)])
                b.quad("warm_well_wall", [to_blender(sa, tb, ceil_z), to_blender(sa, ta, ceil_z),
                                          to_blender(sa, ta, well_top), to_blender(sa, tb, well_top)])
                b.quad("warm_well_wall", [to_blender(sb, ta, ceil_z), to_blender(sb, tb, ceil_z),
                                          to_blender(sb, tb, well_top), to_blender(sb, ta, well_top)])
                b.quad("warm_shop", [to_blender(sa, ta, well_top), to_blender(sb, ta, well_top),
                                     to_blender(sb, tb, well_top), to_blender(sa, tb, well_top)])
                continue
            b.quad("ceiling_slat", [to_blender(sa, ta, ceil_z), to_blender(sb, ta, ceil_z),
                                    to_blender(sb, tb, ceil_z), to_blender(sa, tb, ceil_z)])
            b.box("ceiling_dark", to_blender(sm, tm, ceil_z + 0.40), (sb - sa, tb - ta, 0.68))


def build_tiefbahnhof(col: bpy.types.Collection, mats: dict[str, bpy.types.Material], phone: bool = False) -> list[bpy.types.Object]:
    """Subterranean N-S hall with slatted ceiling, escalator wells, LED bands, concrete tunnel portals and ICE 3neo."""
    b = MeshBucket(col, mats)
    track_z, plat_z, ceil_z = 0.04, 0.80, 6.2
    half_len = 72.0

    plat_centres = [-21.0, -7.0, 7.0, 21.0]
    track_centres = [-26.8, -15.2, -12.8, -1.2, 1.2, 12.8, 15.2, 26.8]
    divider_s = [-14.0, 0.0, 14.0]

    # 1. Ballastless slab track bed + slatted metal ceiling with real escalator stairwell openings
    b.quad("slab_track", [
        to_blender(-30.0, half_len, track_z), to_blender(30.0, half_len, track_z),
        to_blender(30.0, -half_len, track_z), to_blender(-30.0, -half_len, track_z),
    ])
    _build_slatted_ceiling_with_openings(b, half_len, ceil_z, plat_centres)
    for ct in (-52.0, -34.0, -18.0, 18.0, 38.0, 56.0):
        b.box("ceiling_dark", to_blender(0.0, ct, ceil_z - 0.18), (60.0, 0.85, 0.40))

    # Concrete side walls and architectural ribbed concrete tunnel end portals (never pitch-black walls!)
    for side_s in (-30.0, 30.0):
        b.box("concrete_column", to_blender(side_s, 0.0, ceil_z * 0.5), (0.6, half_len * 2.0, ceil_z))
    for end_t in (-half_len, half_len):
        b.box("concrete_column", to_blender(0.0, end_t, ceil_z * 0.5), (60.8, 1.0, ceil_z + 0.4))
        in_dir = -1.0 if end_t > 0 else 1.0
        for ts in track_centres:
            # Architectural dark-concrete tunnel portal frame & signal lights at each bore
            b.box("steel_dark", to_blender(ts, end_t + in_dir * 0.7, 2.4), (3.8, 0.4, 4.4))
            b.box("signal_red", to_blender(ts + 1.4, end_t + in_dir * 1.4, 3.6), (0.18, 0.18, 0.36))
            b.box("led_white", to_blender(ts - 1.1, end_t + in_dir * 4.0, 4.6), (0.24, 0.8, 0.12))

    # Concrete track-pair separation walls with "H 210 m" stop marker plaques
    for ds in divider_s:
        b.box("concrete_smooth", to_blender(ds, 0.0, track_z + 0.55), (0.36, half_len * 1.95, 1.10), bevel=0.02)
        b.box("granite_cream", to_blender(ds, 0.0, track_z + 1.12), (0.44, half_len * 1.95, 0.08), bevel=0.015)
        for ht in (-14.5, 14.0):
            b.box("steel_dark", to_blender(ds, ht, track_z + 0.72), (0.46, 0.36, 0.68), bevel=0.01)
            q_e = [to_blender(ds + 0.24, ht + 0.17, track_z + 0.39), to_blender(ds + 0.24, ht - 0.17, track_z + 0.39),
                   to_blender(ds + 0.24, ht - 0.17, track_z + 1.05), to_blender(ds + 0.24, ht + 0.17, track_z + 1.05)]
            q_w = [to_blender(ds - 0.24, ht - 0.17, track_z + 0.39), to_blender(ds - 0.24, ht + 0.17, track_z + 0.39),
                   to_blender(ds - 0.24, ht + 0.17, track_z + 1.05), to_blender(ds - 0.24, ht - 0.17, track_z + 1.05)]
            b.quad("h_marker", q_e, (0.0, 0.0, 1.0, 1.0))
            b.quad("h_marker", q_w, (0.0, 0.0, 1.0, 1.0))

    for ts in track_centres:
        b.box("concrete_smooth", to_blender(ts, 0.0, track_z + 0.04), (2.25, half_len * 1.94, 0.08))
        b.box("granite_dark", to_blender(ts, 0.0, track_z + 0.085), (0.52, half_len * 1.94, 0.02))
        sl_step = 1.4 if phone else 0.72
        t_sl = -34.0
        while t_sl <= 40.0:
            if abs(ts) <= 3.0 or not phone:
                b.box("granite_cream", to_blender(ts, t_sl, track_z + 0.12), (2.08, 0.24, 0.09))
                for r_off in (-0.7175, 0.7175):
                    b.box("steel_dark", to_blender(ts + r_off, t_sl, track_z + 0.175), (0.24, 0.16, 0.03))
            t_sl += sl_step
        for r_off in (-0.7175, 0.7175):
            b.box("steel_rail", to_blender(ts + r_off, 0.0, track_z + 0.24), (0.075, half_len * 1.96, 0.13))
        b.box("steel_dark", to_blender(ts, 0.0, ceil_z - 0.55), (0.12, half_len * 1.92, 0.14))

    # 2. Four island platforms with plain warm beige stone and tactile white safety strips
    plat_half = 4.4
    posters = ["poster_1", "poster_2", "poster_3"]
    for p_idx, ps in enumerate(plat_centres):
        strips = [
            (-plat_half, -plat_half + 0.28, "safety_dark"),
            (-plat_half + 0.28, -plat_half + 0.85, "granite_cream"),
            (-plat_half + 0.85, -plat_half + 1.24, "tactile_white"),
            (-plat_half + 1.24, plat_half - 1.24, "granite_cream"),
            (plat_half - 1.24, plat_half - 0.85, "tactile_white"),
            (plat_half - 0.85, plat_half - 0.28, "granite_cream"),
            (plat_half - 0.28, plat_half, "safety_dark"),
        ]
        for sa, sb, mk in strips:
            b.quad(mk, [
                to_blender(ps + sa, half_len, plat_z), to_blender(ps + sb, half_len, plat_z),
                to_blender(ps + sb, -half_len, plat_z), to_blender(ps + sa, -half_len, plat_z),
            ])
        for edge_s, flip in [(ps - plat_half, False), (ps + plat_half, True)]:
            q = [to_blender(edge_s, -half_len, track_z), to_blender(edge_s, half_len, track_z),
                 to_blender(edge_s, half_len, plat_z), to_blender(edge_s, -half_len, plat_z)]
            b.quad("concrete_smooth", q[::-1] if flip else q)

        # 3. Cylindrical columns with flared capitals + blue A/C/E sector cubes (live clocks mount in Three.js!)
        col_ts = [-52.0, -34.0, -16.0, 2.0, 20.0, 38.0, 56.0] if not phone else [-48.0, -16.0, 16.0, 48.0]
        c_segs = 10 if phone else 20
        for idx, ct in enumerate(col_ts):
            b.cylinder("concrete_column", to_blender(ps, ct, plat_z + 2.35), 0.54, 0.54, 4.70, c_segs)
            b.cylinder("steel_dark", to_blender(ps, ct, ceil_z - 0.35), 0.56, 1.44, 0.74, c_segs)
            b.tube("steel_dark", to_blender(ps - 2.6, ct, plat_z + 3.25), to_blender(ps + 2.6, ct, plat_z + 3.25), 0.055, 6)
            sec_mat = "sector_a" if idx % 3 == 0 else ("sector_e" if idx % 3 == 1 else "sector_c")
            for ds in (-2.5, 2.5):
                b.box("db_blue", to_blender(ps + ds, ct, plat_z + 3.05), (0.50, 0.50, 0.50), bevel=0.02)
                for sgn in (-1.0, 1.0):
                    ty = ct + sgn * 0.26
                    q = ([to_blender(ps + ds - 0.23, ty, plat_z + 2.82), to_blender(ps + ds + 0.23, ty, plat_z + 2.82),
                          to_blender(ps + ds + 0.23, ty, plat_z + 3.28), to_blender(ps + ds - 0.23, ty, plat_z + 3.28)] if sgn > 0 else
                         [to_blender(ps + ds + 0.23, ty, plat_z + 2.82), to_blender(ps + ds - 0.23, ty, plat_z + 2.82),
                          to_blender(ps + ds - 0.23, ty, plat_z + 3.28), to_blender(ps + ds + 0.23, ty, plat_z + 3.28)])
                    b.quad(sec_mat, q, (0.0, 0.0, 1.0, 1.0))

        # Overhead 3/4 ICE RE signs, benches, hooded stainless bins, luggage & Citylight vitrines
        for k_s, st in enumerate((-22.0, 10.0, 42.0)):
            b.box("db_blue", to_blender(ps, st, plat_z + 3.35), (3.1, 0.24, 0.78), bevel=0.02)
            for sgn in (-1.0, 1.0):
                ty = st + sgn * 0.13
                q = ([to_blender(ps - 1.5, ty, plat_z + 2.98), to_blender(ps + 1.5, ty, plat_z + 2.98),
                      to_blender(ps + 1.5, ty, plat_z + 3.72), to_blender(ps - 1.5, ty, plat_z + 3.72)] if sgn > 0 else
                     [to_blender(ps + 1.5, ty, plat_z + 2.98), to_blender(ps - 1.5, ty, plat_z + 2.98),
                      to_blender(ps - 1.5, ty, plat_z + 3.72), to_blender(ps + 1.5, ty, plat_z + 3.72)])
                b.quad("sign_tief", q, (0.0, 0.0, 1.0, 1.0))
            if not phone:
                b.box("wood_bench", to_blender(ps, st + 4.5, plat_z + 0.45), (0.58, 2.6, 0.06), bevel=0.02)
                b.box("steel_dark", to_blender(ps, st + 4.5, plat_z + 0.22), (0.52, 2.4, 0.08))
                b.cylinder("stainless", to_blender(ps, st + 6.4, plat_z + 0.52), 0.23, 0.23, 1.04, 10)
                add_citylight_vitrine(b, to_blender(ps, st - 4.2, plat_z), math.pi * 0.5, posters[(p_idx + k_s) % 3])
                b.box("luggage_dark", to_blender(ps + 0.65, st + 5.2, plat_z + 0.34), (0.28, 0.46, 0.64), bevel=0.03)

        # Slanted escalators ascending directly into the open illuminated ceiling stairwell openings
        _escalator_run(b, to_blender(ps, -6.0, plat_z), to_blender(ps, -16.0, ceil_z + 0.15), 1.65, phone)
        _escalator_run(b, to_blender(ps, 12.0, plat_z), to_blender(ps, 2.0, ceil_z + 0.15), 1.65, phone)
        _escalator_run(b, to_blender(ps, 26.0, plat_z), to_blender(ps, 36.0, ceil_z + 0.15), 1.65, phone)

        # Continuous parallel white LED strip bands recessed into the slatted ceiling
        for edge_off in (-plat_half + 0.85, plat_half - 0.85):
            b.box("led_white", to_blender(ps + edge_off, 0.0, ceil_z - 0.05), (0.36, half_len * 1.92, 0.08))

    objs = b.finalize("Tief", uv_tile_m=2.4)

    # 4. 3-car ICE 3neo consist on track beside platform
    ice_glb = "db-ice-3neo-far.glb" if phone else "db-ice-3neo-near.glb"
    objs.extend(import_train_consist(ice_glb, col, [
        ("cab", to_blender(1.55, 14.0, track_z + 0.28), math.pi * 0.5),
        ("middle", to_blender(1.55, 39.6, track_z + 0.28), math.pi * 0.5),
        ("cab", to_blender(1.55, 65.2, track_z + 0.28), -math.pi * 0.5),
    ]))
    return objs
