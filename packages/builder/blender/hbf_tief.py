"""Lower Platform Hall (Tiefbahnhof, Gleise 1-8): fully enclosed underground hall, slatted ceiling, linear LEDs, real ICE train."""
import math
import bpy
from mathutils import Vector
from hbf_upper import MeshBucket, add_citylight_vitrine, to_blender
from hbf_hall import _escalator_run
from hbf_trains import import_train_consist


def build_tiefbahnhof(col: bpy.types.Collection, mats: dict[str, bpy.types.Material], phone: bool = False) -> list[bpy.types.Object]:
    """Deep subterranean N-S hall (completely closed ceiling, dark tunnel portals, linear LEDs, real ICE 3neo)."""
    b = MeshBucket(col, mats)
    track_z, plat_z, ceil_z = 0.04, 0.80, 6.2
    half_len = 72.0

    plat_centres = [-21.0, -7.0, 7.0, 21.0]
    track_centres = [-26.8, -15.2, -12.8, -1.2, 1.2, 12.8, 15.2, 26.8]
    divider_s = [-14.0, 0.0, 14.0]

    # 1. Ballastless concrete slab track bed + FULL ENCLOSED subterranean box (ZERO sky anywhere!)
    b.quad("slab_track", [
        to_blender(-30.0, -half_len, track_z), to_blender(30.0, -half_len, track_z),
        to_blender(30.0, half_len, track_z), to_blender(-30.0, half_len, track_z),
    ])
    # Solid closed concrete roof slab over the ENTIRE subterranean hall + acoustic slatted silver ceiling below it
    b.box("concrete_smooth", to_blender(0.0, 0.0, ceil_z + 0.45), (61.2, half_len * 2.04, 0.72))
    b.quad("ceiling_slat", [
        to_blender(-30.0, half_len, ceil_z), to_blender(30.0, half_len, ceil_z),
        to_blender(30.0, -half_len, ceil_z), to_blender(-30.0, -half_len, ceil_z),
    ])
    # Heavy reinforced concrete transverse ceiling cross-girders (Unterzuege) at every column line
    for ct in (-52.0, -34.0, -16.0, 2.0, 20.0, 38.0, 56.0):
        b.box("concrete_column", to_blender(0.0, ct, ceil_z - 0.18), (60.0, 0.85, 0.40))

    # Enclosed side retaining walls + pitch-dark subterranean tunnel ends with glowing red tunnel signals
    for side_s in (-30.0, 30.0):
        b.box("concrete_column", to_blender(side_s, 0.0, ceil_z * 0.5), (0.6, half_len * 2.0, ceil_z))
    for end_t in (-half_len, half_len):
        b.box("tunnel_dark", to_blender(0.0, end_t, ceil_z * 0.5), (60.8, 1.0, ceil_z + 0.4))
        for ts in track_centres:
            b.box("signal_red", to_blender(ts + 1.4, end_t + (-1.2 if end_t > 0 else 1.2), 3.6), (0.18, 0.18, 0.36))

    # Concrete track-pair separation walls (1.1 m high with coping)
    for ds in divider_s:
        b.box("concrete_smooth", to_blender(ds, 0.0, track_z + 0.55), (0.36, half_len * 1.95, 1.10), bevel=0.02)
        b.box("granite_light", to_blender(ds, 0.0, track_z + 1.12), (0.44, half_len * 1.95, 0.08), bevel=0.015)

    for ts in track_centres:
        for r_off in (-0.7175, 0.7175):
            b.tube("steel_rail", to_blender(ts + r_off, -half_len, track_z + 0.06), to_blender(ts + r_off, half_len, track_z + 0.06), 0.042, 4)
        b.box("ceiling_slat", to_blender(ts, 0.0, ceil_z - 0.55), (0.12, half_len * 1.92, 0.14))

    # 2. Four island platforms (dark charcoal granite center + warm cream granite side runners + ribbed white tactile line)
    plat_half = 4.4
    posters = ["poster_1", "poster_2", "poster_3"]
    for p_idx, ps in enumerate(plat_centres):
        strips = [
            (-plat_half, -plat_half + 0.35, "concrete_smooth"),
            (-plat_half + 0.35, -plat_half + 0.85, "granite_cream"),
            (-plat_half + 0.85, -plat_half + 1.20, "tactile_white"),
            (-plat_half + 1.20, -plat_half + 1.36, "safety_dark"),
            (-plat_half + 1.36, -2.05, "granite_cream"),
            (-2.05, 2.05, "granite_dark"),
            (2.05, plat_half - 1.36, "granite_cream"),
            (plat_half - 1.36, plat_half - 1.20, "safety_dark"),
            (plat_half - 1.20, plat_half - 0.85, "tactile_white"),
            (plat_half - 0.85, plat_half - 0.35, "granite_cream"),
            (plat_half - 0.35, plat_half, "concrete_smooth"),
        ]
        for sa, sb, mk in strips:
            b.quad(mk, [
                to_blender(ps + sa, -half_len, plat_z), to_blender(ps + sb, -half_len, plat_z),
                to_blender(ps + sb, half_len, plat_z), to_blender(ps + sa, half_len, plat_z),
            ])
        for edge_s, flip in [(ps - plat_half, False), (ps + plat_half, True)]:
            q = [to_blender(edge_s, -half_len, track_z), to_blender(edge_s, half_len, track_z),
                 to_blender(edge_s, half_len, plat_z), to_blender(edge_s, -half_len, plat_z)]
            b.quad("concrete_smooth", q[::-1] if flip else q)

        # 3. Smooth cylindrical cast-concrete columns with flared conical mushroom capitals + cross-arms + clocks
        col_ts = [-52.0, -34.0, -16.0, 2.0, 20.0, 38.0, 56.0] if not phone else [-48.0, -16.0, 16.0, 48.0]
        c_segs = 10 if phone else 20
        for idx, ct in enumerate(col_ts):
            b.cylinder("concrete_column", to_blender(ps, ct, plat_z + 2.35), 0.52, 0.52, 4.70, c_segs)
            b.cylinder("concrete_smooth", to_blender(ps, ct, ceil_z - 0.35), 0.54, 1.38, 0.74, c_segs)
            b.tube("steel_dark", to_blender(ps - 2.6, ct, plat_z + 3.25), to_blender(ps + 2.6, ct, plat_z + 3.25), 0.05, 6)
            sec_mat = "sector_e" if idx % 2 == 0 else "sector_c"
            for ds in (-2.5, 2.5):
                b.box("db_blue", to_blender(ps + ds, ct, plat_z + 3.05), (0.48, 0.48, 0.48), bevel=0.02)
                for sgn in (-1.0, 1.0):
                    ty = ct + sgn * 0.25
                    q = ([to_blender(ps + ds - 0.22, ty, plat_z + 2.83), to_blender(ps + ds + 0.22, ty, plat_z + 2.83),
                          to_blender(ps + ds + 0.22, ty, plat_z + 3.27), to_blender(ps + ds - 0.22, ty, plat_z + 3.27)] if sgn > 0 else
                         [to_blender(ps + ds + 0.22, ty, plat_z + 2.83), to_blender(ps + ds - 0.22, ty, plat_z + 2.83),
                          to_blender(ps + ds - 0.22, ty, plat_z + 3.27), to_blender(ps + ds + 0.22, ty, plat_z + 3.27)])
                    b.quad(sec_mat, q, (0.0, 0.0, 1.0, 1.0))
            if idx % 2 == 0:
                clk_t = ct + 0.62
                b.box("steel_dark", to_blender(ps, clk_t, plat_z + 3.25), (0.82, 0.18, 0.82), bevel=0.04)
                r = 0.38
                b.quad("clock_face", [
                    to_blender(ps - r, clk_t + 0.10, plat_z + 3.25 - r), to_blender(ps + r, clk_t + 0.10, plat_z + 3.25 - r),
                    to_blender(ps + r, clk_t + 0.10, plat_z + 3.25 + r), to_blender(ps - r, clk_t + 0.10, plat_z + 3.25 + r),
                ], (0.0, 0.0, 1.0, 1.0))

        # Overhead 3/4 ICE RE signs, benches, hooded stainless bins & backlit Citylight ad vitrines
        for k_s, st in enumerate((-24.0, 10.0, 44.0)):
            b.box("db_blue", to_blender(ps, st, plat_z + 3.35), (3.1, 0.24, 0.76), bevel=0.02)
            for sgn in (-1.0, 1.0):
                ty = st + sgn * 0.13
                q = ([to_blender(ps - 1.5, ty, plat_z + 2.99), to_blender(ps + 1.5, ty, plat_z + 2.99),
                      to_blender(ps + 1.5, ty, plat_z + 3.71), to_blender(ps - 1.5, ty, plat_z + 3.71)] if sgn > 0 else
                     [to_blender(ps + 1.5, ty, plat_z + 2.99), to_blender(ps - 1.5, ty, plat_z + 2.99),
                      to_blender(ps - 1.5, ty, plat_z + 3.71), to_blender(ps + 1.5, ty, plat_z + 3.71)])
                b.quad("sign_tief", q, (0.0, 0.0, 1.0, 1.0))
            if not phone:
                b.box("wood_bench", to_blender(ps, st + 4.5, plat_z + 0.45), (0.55, 2.5, 0.06), bevel=0.02)
                b.box("steel_dark", to_blender(ps, st + 4.5, plat_z + 0.22), (0.52, 2.4, 0.08))
                b.cylinder("stainless", to_blender(ps, st + 6.4, plat_z + 0.52), 0.23, 0.23, 1.04, 10)
                add_citylight_vitrine(b, to_blender(ps, st - 4.2, plat_z), math.pi * 0.5, posters[(p_idx + k_s) % 3])

        _escalator_run(b, to_blender(ps, -6.0, plat_z), to_blender(ps, -15.0, ceil_z - 0.1), 1.5, phone)
        _escalator_run(b, to_blender(ps, 28.0, plat_z), to_blender(ps, 37.0, ceil_z - 0.1), 1.5, phone)

        # Continuous bright linear white LED bands along both platform edges in the slatted ceiling
        for edge_off in (-plat_half + 0.9, plat_half - 0.9):
            b.box("led_white", to_blender(ps + edge_off, 0.0, ceil_z - 0.06), (0.38, half_len * 1.92, 0.08))

    objs = b.finalize("Tief", uv_tile_m=2.4)

    # 4. Import REAL finished 3-car ICE 3neo (aerodynamic nose, doors, windows, bogies, red stripe) on Gleis 4!
    ice_glb = "db-ice-3neo-far.glb" if phone else "db-ice-3neo-near.glb"
    objs.extend(import_train_consist(ice_glb, col, [
        ("cab", to_blender(-1.2, -16.0, track_z), math.pi * 0.5),
        ("middle", to_blender(-1.2, 9.6, track_z), math.pi * 0.5),
        ("cab", to_blender(-1.2, 35.2, track_z), -math.pi * 0.5),
    ]))
    return objs
