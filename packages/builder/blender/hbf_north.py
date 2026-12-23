"""North half of the main hall: open well with stairs and escalators, first floor gallery edge, shops in the east tower."""
import math
from hbf_hall_fixtures import (
    escalator_run, gallery_balustrade, hanging_dir_sign, info_pillar, panoramic_lift, shopfront_bay,
)
from hbf_mesh import HALL_EAST, TOWER_FACE, MeshBucket, curve_dt, curve_t, portal_t, to_blender
from hbf_north_props import build_north_props, gallery_underside
from hbf_shops import build_tower_shops
from hbf_tracks import LOW_PLATFORMS, LOW_TRACKS, low_ring, low_s

EG_Z, OG_Z, UG_Z, PLAT_LOW_Z, TRACK_LOW_Z = 0.28, 4.65, -7.45, -13.9, -14.7
WELL_W, WELL_E, WELL_N, WELL_S = -15.8, 16.4, -67.4, -14.0
STAIR_FOOT_T = -51.3
# Basement concourse: cross hall between the two openings, and the walkway that runs on south
UG_NORTH, UG_SOUTH, UG_WALK = -47.2, -37.0, (-9.0, -0.7)
UG_COLUMNS = ((-0.45, -41.5), (10.2, -38.4), (-11.4, -40.0))
GALLERY_OFF, GALLERY_S = -37.7, -22.0
SHOP_S = TOWER_FACE[1.0]
PLAT_STAIR_T = -50.5  # Head of the moving stairs down to the platforms
# Stair flight and the four moving stairs, as (s centre, width).
STAIR = (3.8, 2.7)
DOWN_ESCALATORS = (1.35, 6.25)
UP_ESCALATORS = (-1.05, -3.0)
UP_FOOT_T, UP_HEAD_T = -66.4, -55.9
# The two round lifts of the S-Bahn platform, as mapped.
NORTH_LIFT_S = (-13.05, 6.5)


def gallery_t(s: float) -> float:
    """North edge of the first floor gallery; it runs along the curved track deck above."""
    return curve_t(s) + GALLERY_OFF * math.hypot(1.0, curve_dt(s))


def _floor(b: MeshBucket, ring: list[tuple[float, float]], z: float, mat: str = "granite_hall") -> None:
    """Flat floor over a four-sided outline given north west, north east, south east, south west."""
    nw, ne, se, sw = ring
    b.quad(mat, [to_blender(sw[0], sw[1], z), to_blender(se[0], se[1], z), to_blender(ne[0], ne[1], z), to_blender(nw[0], nw[1], z)])


def _ground_floor(b: MeshBucket) -> None:
    west, east = TOWER_FACE[-1.0], SHOP_S
    _floor(b, [(west, portal_t(-1.0, west)), (east, portal_t(-1.0, east)), (east, WELL_N), (west, WELL_N)], EG_Z)
    _floor(b, [(west, WELL_N), (WELL_W, WELL_N), (WELL_W, WELL_S), (west, WELL_S)], EG_Z)
    _floor(b, [(WELL_E, WELL_N), (east, WELL_N), (east, WELL_S), (WELL_E, WELL_S)], EG_Z)
    b.prism("granite_hall", [(-4.15, WELL_N), (0.0, WELL_N), (0.0, -66.1), (-4.15, -66.1)], EG_Z - 0.5, EG_Z)  # Foot of the up stairs

    # Panelled slab edge and the dark beam below it on all four sides of the well
    edges = [((WELL_W, WELL_N), (WELL_E, WELL_N), (0.0, -1.0)), ((WELL_E, WELL_N), (WELL_E, WELL_S), (1.0, 0.0)),
             ((WELL_W, WELL_S), (WELL_E, WELL_S), (0.0, 1.0)), ((WELL_W, WELL_N), (WELL_W, WELL_S), (-1.0, 0.0))]
    for (s0, t0), (s1, t1), (ns, nt) in edges:
        cs, ct, ls, lt = 0.5 * (s0 + s1), 0.5 * (t0 + t1), abs(s1 - s0), abs(t1 - t0)
        b.box("aluminum_fascia", to_blender(cs + ns * 0.15, ct + nt * 0.15, 0.5 * (EG_Z - 2.95) - 0.01), (max(ls, 0.3), max(lt, 0.3), EG_Z + 2.93))
        b.box("steel_dark", to_blender(cs + ns * 0.45, ct + nt * 0.45, -3.63), (max(ls, 0.5), max(lt, 0.5), 1.34))

    rail = [((7.15, WELL_N), (WELL_E, WELL_N)), ((WELL_E, WELL_N), (WELL_E, WELL_S)), ((WELL_W, WELL_N), (-4.15, WELL_N)),
            ((WELL_W, WELL_N), (WELL_W, WELL_S)), ((-3.4, WELL_S), (3.4, WELL_S)), ((-0.05, WELL_N), (0.45, WELL_N))]
    for (s0, t0), (s1, t1) in rail:
        gallery_balustrade(b, to_blender(s0, t0, EG_Z), to_blender(s1, t1, EG_Z))


def _well_stairs(b: MeshBucket, phone: bool) -> None:
    # Fixed stair: three flights with two landings, between the two moving stairs
    cs, w = STAIR
    flights, landing = (15, 17, 14), 1.4
    tread, rise = (STAIR_FOOT_T - WELL_N - 2.0 * landing) / sum(flights), (EG_Z - UG_Z) / sum(flights)
    t, z = WELL_N, EG_Z
    for k, steps in enumerate(flights):
        t0, z0 = t, z
        for _ in range(steps):
            z -= rise
            b.box("granite_dark", to_blender(cs, t + tread * 0.5, z - rise * 0.5), (w, tread * 1.04, rise * 2.0))
            t += tread
        b.box("concrete_column", to_blender(cs, 0.5 * (t0 + t), 0.5 * (z0 + z) - 0.42), (math.hypot(t - t0, z0 - z), w, 0.3),
              yaw=-math.pi * 0.5, pitch=math.atan2(z0 - z, t - t0))
        if k < 2:
            b.box("granite_dark", to_blender(cs, t + landing * 0.5, z - 0.18), (w, landing, 0.36))
            t += landing
    for side in (-1.0, 1.0):
        b.tube("stainless", to_blender(cs + side * w * 0.5, WELL_N, EG_Z + 0.95), to_blender(cs + side * w * 0.5, STAIR_FOOT_T, UG_Z + 0.95), 0.032, 6)
    for s in DOWN_ESCALATORS:
        escalator_run(b, to_blender(s, STAIR_FOOT_T, UG_Z), to_blender(s, WELL_N, EG_Z), 1.62, phone)
    for s in UP_ESCALATORS:
        escalator_run(b, to_blender(s, UP_FOOT_T, EG_Z), to_blender(s, UP_HEAD_T, OG_Z), 1.62, phone)


def _basement(b: MeshBucket, phone: bool) -> None:
    """Shopping level in the open well: the cross hall at the foot of the stairs, a walkway south and both side aisles."""
    west, east, foot = -27.0, 29.5, (0.2, 7.4)
    floors = [(west, WELL_W, WELL_N, WELL_S), (WELL_E, east, WELL_N, WELL_S), (WELL_W, WELL_E, UG_NORTH, UG_SOUTH),
              (foot[0], foot[1], STAIR_FOOT_T, UG_NORTH), (-13.0, foot[0], PLAT_STAIR_T, UG_NORTH), (foot[1], 13.0, PLAT_STAIR_T, UG_NORTH),
              (UG_WALK[0], UG_WALK[1], UG_SOUTH, WELL_S)]
    for s0, s1, t0, t1 in floors:
        b.prism("granite_hall", [(s0, t0), (s1, t0), (s1, t1), (s0, t1)], UG_Z - 0.4, UG_Z)
        b.prism("aluminum_fascia", [(s0 + 0.02, t0 + 0.02), (s1 - 0.02, t0 + 0.02), (s1 - 0.02, t1 - 0.02), (s0 + 0.02, t1 - 0.02)], UG_Z - 1.15, UG_Z - 0.41)
    rails = [((WELL_W, WELL_N), (WELL_W, UG_NORTH)), ((WELL_E, WELL_N), (WELL_E, UG_NORTH)), ((WELL_W, UG_SOUTH), (WELL_W, WELL_S)),
             ((WELL_E, UG_SOUTH), (WELL_E, WELL_S)), ((WELL_W, UG_SOUTH), (UG_WALK[0], UG_SOUTH)), ((UG_WALK[1], UG_SOUTH), (WELL_E, UG_SOUTH)),
             ((UG_WALK[0], UG_SOUTH), (UG_WALK[0], WELL_S)), ((UG_WALK[1], UG_SOUTH), (UG_WALK[1], WELL_S)),
             ((WELL_W, UG_NORTH), (-13.0, UG_NORTH)), ((13.0, UG_NORTH), (WELL_E, UG_NORTH)), ((-13.0, PLAT_STAIR_T), (-13.0, UG_NORTH)),
             ((13.0, PLAT_STAIR_T), (13.0, UG_NORTH)), ((-13.0, PLAT_STAIR_T), (-12.0, PLAT_STAIR_T)), ((-8.4, PLAT_STAIR_T), (foot[0], PLAT_STAIR_T)),
             ((foot[1], PLAT_STAIR_T), (8.4, PLAT_STAIR_T)), ((12.0, PLAT_STAIR_T), (13.0, PLAT_STAIR_T)),
             ((foot[0], STAIR_FOOT_T), (foot[0], PLAT_STAIR_T)), ((foot[1], STAIR_FOOT_T), (foot[1], PLAT_STAIR_T))]
    for (s0, t0), (s1, t1) in rails:
        gallery_balustrade(b, to_blender(s0, t0, UG_Z), to_blender(s1, t1, UG_Z))
    for s0, s1 in ((west, WELL_W - 0.7), (WELL_E + 0.7, east)):
        b.prism("ceiling_dark", [(s0, WELL_N), (s1, WELL_N), (s1, WELL_S), (s0, WELL_S)], -3.1, -2.9)
        f0, f1 = (s0, s1 + 0.55) if s0 == west else (s0 - 0.55, s1)  # Up to the beam around the well
        b.box("aluminum_fascia", to_blender(0.5 * (f0 + f1), WELL_N - 0.45, -3.7), (f1 - f0, 1.0, 1.7))  # Closes the step down to the ceiling over the tracks
    b.box("ceiling_dark", to_blender(0.5 * (WELL_W + WELL_E), WELL_N - 0.55, -4.22), (WELL_E - WELL_W + 0.4, 0.9, 0.4))  # From the well beam to that ceiling
    info_pillar(b, 3.4, -41.0, UG_Z, "info_78")
    info_pillar(b, -4.5, -46.0, UG_Z, "info_14")
    for s, t in UG_COLUMNS:
        b.cylinder("concrete_column", to_blender(s, t, 0.5 * (UG_Z + 3.7)), 0.55, 0.55, 3.7 - UG_Z, 12 if phone else 20)
    for sc in (-10.2, 10.2):
        for ds in (-0.9, 0.9):
            escalator_run(b, to_blender(sc + ds, PLAT_STAIR_T - 11.2, PLAT_LOW_Z), to_blender(sc + ds, PLAT_STAIR_T, UG_Z), 1.5, phone)


def _train_level(b: MeshBucket, phone: bool) -> None:
    """Tracks and platforms at their mapped places, seen through the open well."""
    north, south, west, east = -112.0, WELL_S - 0.2, -27.0, 29.5
    _floor(b, [(west, north), (east, north), (east, south), (west, south)], TRACK_LOW_Z, "slab_track_low")
    for s in LOW_TRACKS[1:-1]:
        for dr in (-0.7175, 0.7175):
            b.tube("steel_rail", to_blender(low_s(s + dr, north), north, TRACK_LOW_Z + 0.09), to_blender(low_s(s + dr, south), south, TRACK_LOW_Z + 0.09), 0.05, 4)
    for lo, hi in LOW_PLATFORMS[1:3]:
        b.prism("granite_cream", low_ring(lo, hi, north, south), TRACK_LOW_Z, PLAT_LOW_Z)
        for s in (lo + 1.0, hi - 1.0):
            _floor(b, low_ring(s - 0.2, s + 0.2, north, south), PLAT_LOW_Z + 0.01, "tactile_white")
        for t, top in ((-104.0, -4.3), (-88.0, -4.3), (-72.0, -4.3), (-44.0, UG_Z - 1.0)):
            b.cylinder("concrete_column", to_blender(low_s(0.5 * (lo + hi), t), t, 0.5 * (PLAT_LOW_Z + top)), 0.6, 0.6, top - PLAT_LOW_Z, 10 if phone else 18)
    b.prism("ceiling_dark", [(west, north), (east, north), (east, WELL_N - 0.9), (west, WELL_N - 0.9)], -4.5, -4.3)
    for lo, hi in LOW_PLATFORMS[1:3]:  # Lamp lines under the ceiling along both platforms
        for side in (lo + 1.7, hi - 1.7):
            for k in range(7):
                t = -108.0 + 5.4 * k
                b.box("warm_amber_led", to_blender(low_s(side, t), t, -4.53), (0.16, 3.4, 0.05))
    mid, z_mid, h = 0.5 * (west + east), 0.5 * (TRACK_LOW_Z - 2.9), -2.9 - TRACK_LOW_Z
    for t, top in ((north, -2.9), (south, UG_Z - 0.4)):  # Above the south wall the shopping level runs on
        b.box("well_concrete", to_blender(mid, t, 0.5 * (TRACK_LOW_Z + top)), (east - west, 0.3, top - TRACK_LOW_Z))
    for s in (west, east):
        b.box("well_concrete", to_blender(s, 0.5 * (north + south) + 0.15, z_mid), (0.3, south - north + 0.3, h))


def _gallery(b: MeshBucket, lifts: list[tuple[float, float]]) -> None:
    """First floor gallery from the central shops to the edge below the track deck, cut around the two lifts."""
    west, east, hole = -20.0, HALL_EAST, 1.85
    cuts = sorted({west, east, -4.05, 0.05, *[v for s, _ in lifts for v in (s - hole, s + hole)], *[float(v) for v in range(-18, 21, 4)]})
    for s0, s1 in zip(cuts, cuts[1:]):
        if s1 - s0 < 0.05:
            continue
        spans = [(None, GALLERY_S)]
        for ls, lt in lifts:
            if abs(0.5 * (s0 + s1) - ls) < hole:
                spans = [(None, lt - hole), (lt + hole, GALLERY_S)]
        for t0, t1 in spans:
            n0, n1 = (gallery_t(s0), gallery_t(s1)) if t0 is None else (t0, t0)
            ring = [(s0, n0), (s1, n1), (s1, t1), (s0, t1)]
            b.prism("granite_hall", ring, OG_Z - 0.36, OG_Z)
            b.prism("ceiling_field", [(s0, n0 + 0.4), (s1, n1 + 0.4), (s1, t1), (s0, t1)], OG_Z - 1.0, OG_Z - 0.37)
        e0, e1 = to_blender(s0, gallery_t(s0), 0.0), to_blender(s1, gallery_t(s1), 0.0)
        mid, d = 0.5 * (e0 + e1), e1 - e0
        b.box("aluminum_fascia", mid + to_blender(0.0, 0.0, OG_Z - 0.62), (d.length, 0.30, 1.22), yaw=math.atan2(d.y, d.x))
        if not -4.05 <= 0.5 * (s0 + s1) <= 0.05:
            gallery_balustrade(b, e0 + to_blender(0.0, 0.0, OG_Z), e1 + to_blender(0.0, 0.0, OG_Z))

    # Landing of the two moving stairs from the ground floor
    head = UP_HEAD_T
    b.prism("granite_hall", [(-4.05, head), (0.05, head), (0.05, gallery_t(0.05)), (-4.05, gallery_t(-4.05))], OG_Z - 0.9, OG_Z)
    for s in (-4.05, 0.05):
        gallery_balustrade(b, to_blender(s, head, OG_Z), to_blender(s, gallery_t(s), OG_Z))

    gallery_underside(b, gallery_t, GALLERY_S, lifts)


BOARD_S, BOARD_T, BOARD_L = -17.05, -78.1, 12.9


def _signs(b: MeshBucket) -> None:
    # Departure board on the west column row: three screens side by side
    b.box("hall_steel", to_blender(BOARD_S - 0.12, BOARD_T, 4.42), (0.22, BOARD_L, 2.55))
    for s, t, width, z in ((3.9, -69.2, 3.4, 2.74), (18.9, -66.6, 3.6, 3.05)):
        hanging_dir_sign(b, s, t, z, "sign_upper_dir", width, 0.86, hang=False)
        for side in (-0.42, 0.42):
            b.tube("hall_steel", to_blender(s + side * width, t, EG_Z), to_blender(s + side * width, t, z), 0.05, 6)
    b.cylinder("hall_steel", to_blender(7.3, -69.1, 1.7), 0.08, 0.08, 2.9, 10)
    b.box("hall_steel", to_blender(0.2, -69.2, 2.6), (0.32, 0.32, 4.6))


def build_north_hall(b: MeshBucket, lifts: list[tuple[float, float]], phone: bool) -> None:
    _ground_floor(b)
    _well_stairs(b, phone)
    _basement(b, phone)
    _train_level(b, phone)
    for s, t in lifts:
        panoramic_lift(b, s, t, PLAT_LOW_Z, EG_Z, phone, cab=False)
    _gallery(b, lifts)
    build_tower_shops(b, phone, gallery_t(HALL_EAST))
    mats = ("shop_flowers", "shop_cafe", "shop_presse", "shop_bakery", "shop_drogerie", "shop_apotheke")
    for k, shop_s in enumerate((-14.6, -9.0, -3.2, 3.2, 9.0, 14.6)):
        shopfront_bay(b, shop_s, GALLERY_S, OG_Z - 0.05, -1.0, 5.2, mats[k], phone, along_s=True)
    build_north_props(b, phone)
    _signs(b)
    # Glass of the west side below the track deck, where the office tower has not begun
    b.box("concrete_smooth", to_blender(TOWER_FACE[-1.0] - 0.3, 0.5 * (-40.25 - 52.0), 4.6), (0.3, 11.75, 9.2))
