"""Lower platform hall (Gleise 1 to 8) on the mapped tracks: four platforms, columns on the walls between the tracks, and the open well."""
import math
import bpy
from mathutils import Vector
from hbf_hall_fixtures import escalator_run, gallery_balustrade
from hbf_mesh import MeshBucket, add_citylight_vitrine, platform_sign, to_blender
from hbf_stairs import fixed_stair
from hbf_tief_upper import FLIGHTS, FLOOR_Z, build_upper_floor
from hbf_tracks import LOW_PLATFORMS, LOW_TRACKS, low_ring, low_s
from hbf_trains import import_train_consist

HALF, WEST, EAST = 72.0, -41.0, 42.4
RAIL_Z, PLAT_Z, CEIL_Z = 0.04, 0.80, 6.45
BED_Z = RAIL_Z - 0.24
# Walls between the paired tracks; the round columns stand on them, 13.8 m apart.
WALLS = tuple(0.5 * (LOW_TRACKS[i] + LOW_TRACKS[i + 1]) for i in (1, 3, 5))
COLUMN_T = tuple(-27.4 + 13.8 * k for k in range(-3, 8))
WALL_TOP = RAIL_Z + 1.05
TUNNEL, TUNNEL_TOP = 46.0, 5.6  # Length and clear height of the tunnels at both ends


def _strip(b: MeshBucket, mat: str, s0: float, s1: float, z: float) -> None:
    b.quad(mat, [to_blender(low_s(s0, HALF), HALF, z), to_blender(low_s(s1, HALF), HALF, z),
                 to_blender(low_s(s1, -HALF), -HALF, z), to_blender(low_s(s0, -HALF), -HALF, z)])


def _tracks(b: MeshBucket, phone: bool) -> None:
    b.prism("slab_track_low", [(WEST, -HALF), (EAST, -HALF), (EAST, HALF), (WEST, HALF)], BED_Z - 0.1, BED_Z)
    for s in LOW_TRACKS:
        b.prism("slab_track_low", low_ring(s - 1.12, s + 1.12, -HALF, HALF), BED_Z, BED_Z + 0.06)
        for dr in (-0.7175, 0.7175):
            b.prism("steel_rail", low_ring(s + dr - 0.036, s + dr + 0.036, -HALF, HALF), BED_Z + 0.08, RAIL_Z)
        b.prism("steel_dark", low_ring(s - 0.05, s + 0.05, -HALF, HALF), RAIL_Z + 4.95, RAIL_Z + 5.08)  # Contact rail
        t = -40.0
        while t <= 44.0:
            if abs(s + 14.0) < 15.0 or not phone:
                b.box("safety_dark", to_blender(low_s(s, t), t, BED_Z + 0.09), (2.08, 0.24, 0.07))
            t += 1.4 if phone else 0.72


def _walls(b: MeshBucket, phone: bool) -> None:
    for k, s in enumerate(WALLS):
        b.prism("concrete_smooth", low_ring(s - 0.34, s + 0.34, -HALF, HALF), BED_Z, WALL_TOP - 0.07)
        b.prism("granite_cream", low_ring(s - 0.4, s + 0.4, -HALF, HALF), WALL_TOP - 0.07, WALL_TOP)
        for side in (-1.0, 1.0):  # Low cable trough beside the wall
            a, c = sorted((s + side * 0.34, s + side * 0.95))
            b.prism("concrete_smooth", low_ring(a, c, -HALF, HALF), BED_Z, RAIL_Z + 0.14)
        for t in COLUMN_T:
            _column(b, low_s(s, t), t, phone)
        for t in (-14.5, 14.0) if phone else (-28.2, -14.5, -0.8, 14.0, 27.5):
            _marker(b, low_s(s, t), t)
        for t in (-16.0, 25.0):
            c = to_blender(low_s(s, t), t, 0.0)
            b.box("steel_dark", c + Vector((0, 0, WALL_TOP + 1.2)), (0.14, 0.14, 2.4))
            b.box("steel_dark", c + Vector((0, 0, WALL_TOP + 2.5)), (1.1, 0.4, 0.62), bevel=0.02)
            b.box("signal_red", c + Vector((0.3, 0.22 if k % 2 else -0.22, WALL_TOP + 2.55)), (0.16, 0.05, 0.16))


def _column(b: MeshBucket, s: float, t: float, phone: bool) -> None:
    segs = 10 if phone else 20
    in_well = FLOOR_Z if not -7.8 < t < 25.0 else 12.0
    top = CEIL_Z if in_well == FLOOR_Z else in_well
    b.cylinder("concrete_column", to_blender(s, t, 0.5 * (WALL_TOP - 0.5 + top)), 0.48, 0.48, top - WALL_TOP + 0.5, segs)
    b.cylinder("steel_dark", to_blender(s, t, 5.0), 0.5, 0.5, 0.05, segs)
    if top == CEIL_Z:
        b.cylinder("concrete_column", to_blender(s, t, CEIL_Z - 0.62), 0.5, 1.3, 1.25, 8)
        b.cylinder("steel_dark", to_blender(s, t, CEIL_Z - 0.015), 2.2, 2.2, 0.03, 8)


def _marker(b: MeshBucket, s: float, t: float) -> None:
    """Stop board for a 210 m train on both sides of the wall."""
    b.box("steel_dark", to_blender(s, t, 0.72), (0.98, 0.36, 0.68), bevel=0.01)
    for side in (-1.0, 1.0):
        x, h = s + side * 0.5, 0.17 * side
        b.quad("h_marker", [to_blender(x, t + h, 0.39), to_blender(x, t - h, 0.39), to_blender(x, t - h, 1.05), to_blender(x, t + h, 1.05)], (0.0, 0.0, 1.0, 1.0))


# From each edge inward: how far a strip reaches and what it is made of.
_STRIPS = ((0.0, 0.62, "granite_cream"), (0.62, 0.92, "safety_dark"), (0.92, 1.3, "tactile_white"), (1.3, 1.6, "safety_dark"))


def _platform(b: MeshBucket, index: int, phone: bool) -> None:
    west, east = LOW_PLATFORMS[index]
    mid = 0.5 * (west + east)
    for v0, v1, mat in _STRIPS:
        _strip(b, mat, west + v0, west + v1, PLAT_Z)
        _strip(b, mat, east - v1, east - v0, PLAT_Z)
    _strip(b, "granite_cream", west + 1.6, west + 3.2, PLAT_Z)
    _strip(b, "granite_light", west + 3.2, east - 3.2, PLAT_Z)
    _strip(b, "granite_cream", east - 3.2, east - 1.6, PLAT_Z)
    # Edge slab over a dark recess
    b.prism("concrete_smooth", low_ring(west, east, -HALF, HALF), PLAT_Z - 0.28, PLAT_Z - 0.002)
    b.prism("steel_dark", low_ring(west + 0.5, east - 0.5, -HALF, HALF), BED_Z, PLAT_Z - 0.28)

    posters = ("poster_1", "poster_2", "poster_3")
    for k, t in enumerate((-34.0, -20.0, 13.0, 36.0)):  # The A, C, E cubes hang over both edges
        for side in (west + 1.9, east - 1.9):
            c = to_blender(low_s(side, t), t, PLAT_Z + 2.75)
            b.tube("steel_dark", c + Vector((0, 0, 0.25)), Vector((c.x, c.y, CEIL_Z if not -7.8 < t < 25.0 else 12.0)), 0.03, 5)
            _cube(b, c, ("sector_a", "sector_e", "sector_c")[k % 3])
    for k, t in enumerate((-22.8, 30.0, 46.0)):
        _sign(b, low_s(mid, t), t, index, clock=index in (1, 2) and k < 2)
        if phone:
            continue
        for ds in (-1.3, 1.3):
            s = low_s(mid + ds, t + 3.0)
            b.box("wood_bench", to_blender(s, t + 3.0, PLAT_Z + 0.45), (0.58, 3.4, 0.06), bevel=0.02)
            b.box("steel_dark", to_blender(s, t + 3.0, PLAT_Z + 0.22), (0.52, 3.2, 0.08))
            b.box("steel_dark", to_blender(s - math.copysign(0.27, ds), t + 3.0, PLAT_Z + 0.75), (0.06, 3.4, 0.4))
        b.cylinder("stainless", to_blender(low_s(mid, t + 5.8), t + 5.8, PLAT_Z + 0.52), 0.3, 0.3, 1.04, 12)
        add_citylight_vitrine(b, to_blender(low_s(mid - 1.0, t + 7.4), t + 7.4, PLAT_Z), math.pi * 0.5, posters[(index + k) % 3])
        b.box("luggage_dark", to_blender(low_s(mid + 1.9, t + 4.4), t + 4.4, PLAT_Z + 0.34), (0.28, 0.46, 0.64), bevel=0.03)
    for side in (west + 0.6, east - 0.6) if index in (0, 3) else (west + 0.6, east - 0.6):
        t = -HALF + 2.0
        while t < HALF - 2.0:  # Broken line of lamps along the edge
            if not -8.6 < t < 24.6:
                b.box("led_white", to_blender(low_s(side, t), t, CEIL_Z - 0.03), (0.3, 2.0, 0.06))
            t += 2.9 if not phone else 5.8
    for t_foot, t_top in FLIGHTS[index]:
        esc, stair = mid + 0.95, mid - 0.85
        fixed_stair(b, to_blender(low_s(stair, t_foot), t_foot, PLAT_Z), to_blender(low_s(stair, t_top), t_top, FLOOR_Z), 1.9, 19 if phone else 38, soffit=0.92, body="concrete_smooth")
        escalator_run(b, to_blender(low_s(esc, t_foot), t_foot, PLAT_Z), to_blender(low_s(esc, t_top), t_top, FLOOR_Z), 1.55, phone)
        out = math.copysign(1.0, t_foot - t_top)
        # Closed stone pier under the first steps, with a red hose cabinet
        b.box("concrete_smooth", to_blender(low_s(stair, t_foot - out * 3.4), t_foot - out * 3.4, PLAT_Z + 0.72), (1.9, 1.9, 1.44))
        b.box("signal_red", to_blender(low_s(stair - 1.0, t_foot - out * 3.4), t_foot - out * 3.4, PLAT_Z + 0.95), (0.12, 0.42, 0.62))
        for s in (stair - 1.0, esc + 0.85):
            p = [to_blender(low_s(s, t), t, PLAT_Z) for t in (t_foot - out * 3.0, t_foot - out * 1.4)]
            gallery_balustrade(b, p[0], p[1])


def _cube(b: MeshBucket, c: Vector, mat: str) -> None:
    b.box("db_blue", c, (0.5, 0.5, 0.5), bevel=0.02)
    for sgn in (-1.0, 1.0):
        x, y = Vector((0.23 * sgn, 0, 0)), Vector((0, -0.26 * sgn, 0))
        up = Vector((0, 0, 0.23))
        b.quad(mat, [c + y - x - up, c + y + x - up, c + y + x + up, c + y - x + up], (0.0, 0.0, 1.0, 1.0))


def _sign(b: MeshBucket, s: float, t: float, index: int, clock: bool) -> None:
    c, up = to_blender(s, t, PLAT_Z + 3.35), Vector((0, 0, 0.37))
    b.box("db_blue", c, (3.1, 0.24, 0.78), bevel=0.02)
    for ds in (-1.2, 1.2):
        b.tube("steel_dark", c + Vector((ds, 0, 0.35)), Vector((c.x + ds, c.y, CEIL_Z)), 0.03, 4)
    if clock:  # The live clock face mounts below this rod, two metres on
        b.tube("steel_dark", to_blender(s, t + 2.0, 4.8), to_blender(s, t + 2.0, CEIL_Z), 0.03, 5)
    for sgn in (-1.0, 1.0):
        x, y = Vector((1.5 * sgn, 0, 0)), Vector((0, -0.13 * sgn, 0))
        corners = [c + y - x - up, c + y + x - up, c + y + x + up, c + y - x + up]
        platform_sign(b, f"sign_low{2 * index + 1}", corners, swap=sgn < 0.0)  # Seen from the south track 1 lies on the left


def _ends(b: MeshBucket, phone: bool) -> None:
    for s in (WEST, EAST):
        b.box("concrete_smooth", to_blender(s, 0.0, 0.5 * CEIL_Z), (0.6, HALF * 2.0, CEIL_Z + 0.6))
        b.box("steel_dark", to_blender(s, 0.0, 0.62), (0.68, HALF * 2.0, 0.12))  # Cable duct along the wall
        face, turn = s + math.copysign(0.33, -s), math.copysign(1.0, s)
        for k in range(0, 15, 2 if phone else 1):  # Station name and advertising beside the outer tracks
            t, name = -63.0 + 9.0 * k, k % 2 == 0
            wide, high, z = (1.5, 0.37, 2.95) if name else (0.9, 1.35, 2.75)
            b.box("db_blue" if name else "steel_dark", to_blender(s + math.copysign(0.31, -s), t, z), (0.02, 2.0 * wide + 0.12, 2.0 * high + 0.12))
            ends = [(t - turn * wide, z - high), (t + turn * wide, z - high), (t + turn * wide, z + high), (t - turn * wide, z + high)]
            b.quad("sign_name" if name else f"poster_{k % 3 + 1}", [to_blender(face, *p) for p in ends], (0.0, 0.0, 1.0, 1.0))
    # Four tunnel mouths: single tracks at the sides, a pair of tracks on either side of each wall
    gaps = ((LOW_TRACKS[0], LOW_TRACKS[0]), (LOW_TRACKS[1], LOW_TRACKS[2]), (LOW_TRACKS[3], LOW_TRACKS[4]), (LOW_TRACKS[5], LOW_TRACKS[6]), (LOW_TRACKS[7], LOW_TRACKS[7]))
    for end in (-1.0, 1.0):
        t, far = end * HALF, end * (HALF + TUNNEL)
        mouths = [(low_s(a, t) - 2.5, low_s(c, t) + 2.5) for a, c in gaps]
        b.box("concrete_column", to_blender(0.5 * (WEST + EAST), t, 0.5 * (TUNNEL_TOP + CEIL_Z) + 0.1), (EAST - WEST, 1.0, CEIL_Z - TUNNEL_TOP + 0.2))
        stops = [WEST, *[v for m in mouths for v in m], EAST]
        for s0, s1 in zip(stops[::2], stops[1::2]):
            if s1 - s0 > 0.1:
                b.box("concrete_column", to_blender(0.5 * (s0 + s1), t, 0.5 * (BED_Z + TUNNEL_TOP)), (s1 - s0, 1.0, TUNNEL_TOP - BED_Z))
        lo, hi = min(t, far), max(t, far)
        for (s0, s1), (a, c) in zip(mouths, gaps):
            ring = [(s0, lo), (s1, lo), (s1, hi), (s0, hi)]
            b.prism("slab_track_low", ring, BED_Z - 0.1, BED_Z)
            b.prism("concrete_smooth", ring, TUNNEL_TOP, TUNNEL_TOP + 0.2)
            for s in (s0, s1):
                b.box("concrete_smooth", to_blender(s, 0.5 * (lo + hi), 0.5 * (BED_Z + TUNNEL_TOP)), (0.3, TUNNEL, TUNNEL_TOP - BED_Z))
            b.box("tunnel_dark", to_blender(0.5 * (s0 + s1), far, 0.5 * (BED_Z + TUNNEL_TOP)), (s1 - s0, 0.2, TUNNEL_TOP - BED_Z))
            for x in {a, c}:
                for dr in (-0.7175, 0.7175):
                    b.prism("steel_rail", low_ring(x + dr - 0.036, x + dr + 0.036, lo, hi), BED_Z + 0.02, RAIL_Z)
                b.box("signal_red", to_blender(low_s(x, t) + 1.7, t - end * 0.8, 3.6), (0.18, 0.18, 0.36))
            for k in range(1, 5):  # Small lamps along the wall lead into the dark
                b.box("led_white", to_blender(s0 + 0.22, t + end * (TUNNEL * k / 5.0), 3.4), (0.08, 0.7, 0.12))


def build_tiefbahnhof(col: bpy.types.Collection, mats: dict[str, bpy.types.Material], phone: bool = False) -> list[bpy.types.Object]:
    b = MeshBucket(col, mats)
    _tracks(b, phone)
    _walls(b, phone)
    for index in range(len(LOW_PLATFORMS)):
        _platform(b, index, phone)
    _ends(b, phone)
    build_upper_floor(b, phone, (WEST, EAST, HALF, CEIL_Z))
    objs = b.finalize("Tief", uv_tile_m=2.4)

    # Three cars of an ICE 3neo stand at Gleis 3
    ice_glb = "db-ice-3neo-rounded-far.glb" if phone else "db-ice-3neo-rounded-near.glb"
    s, yaw = LOW_TRACKS[2], math.pi * 0.5
    objs.extend(import_train_consist(ice_glb, col, [
        (kind, to_blender(low_s(s, t), t, RAIL_Z), yaw * turn) for kind, t, turn in (("cab", 9.2, 1.0), ("middle", 34.6, 1.0), ("cab", 60.0, -1.0))
    ]))
    return objs
