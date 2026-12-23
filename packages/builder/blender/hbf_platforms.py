"""Upper track deck: six tracks, the three island platforms beside them and what stands on the platforms."""
import math
from mathutils import Vector
from hbf_mesh import (
    VAULT_CROWN_Z, VAULT_EAVE_Z, MeshBucket, add_citylight_vitrine, add_ticket_machine, curve_frame, platform_sign, vault_half_w,
)
from hbf_stairs import FLIGHTS, build_flights
from hbf_tracks import DECK_EAST, DECK_WEST, PLATFORMS, TRACKS, curve_pt, plat_edges, rail_z, track_off

# Between these ends the north edge follows the outer S-Bahn track, clear of a train; beside them the deck carries the roof feet.
HALL_CUTS = (-24.0, -20.0, 23.5, 27.5)
LIFT_HOLE = 1.78
Hole = tuple[float, float, float, float]


def deck_edges(a: float) -> tuple[float, float]:
    near_west = max(0.0, min(1.0, (-190.0 - a) / 41.0))
    in_hall = max(0.0, min(1.0, (a - HALL_CUTS[0]) / 4.0, (HALL_CUTS[3] - a) / 4.0))
    north = -36.0 + 8.5 * near_west
    return north + (track_off(16, a) - 1.95 - north) * in_hall, 36.0 - 5.0 * near_west


def _holes(kind: str | None = None) -> list[Hole]:
    out = [f.hole() for f in FLIGHTS if kind in (None, f.platform)]
    for name, (_, _, _, _, lifts) in PLATFORMS.items():
        if kind in (None, name):
            for a in lifts:
                off = {"sbahn": -21.5, "main_mid": -1.6, "main_south": 18.3}[name]
                out.append((a - LIFT_HOLE, a + LIFT_HOLE, off - LIFT_HOLE, off + LIFT_HOLE))
    return out


def _cuts(a0: float, a1: float, step: float, holes: list[Hole], more: tuple[float, ...] = ()) -> list[float]:
    n = max(1, round((a1 - a0) / step))
    marks = {a0 + (a1 - a0) * i / n for i in range(n + 1)} | {v for h in holes for v in h[:2]} | set(more)
    out: list[float] = []
    for v in sorted(marks):
        if a0 <= v <= a1 and (not out or v - out[-1] > 0.02):
            out.append(v)
    return out


def _band(b: MeshBucket, mat: str, a0: float, a1: float, lo: tuple[float, float], hi: tuple[float, float],
          z: tuple[float, float], holes: list[Hole], up: bool = True) -> None:
    """Flat piece between two offsets, left open where a hole crosses it."""
    mid = 0.5 * (a0 + a1)
    spans = [(lo, hi)]
    for h0, h1, v0, v1 in sorted((h for h in holes if h[0] < mid < h[1]), key=lambda h: h[2]):
        last, end = spans.pop()
        if v1 <= last[0] or v0 >= end[0]:
            spans.append((last, end))
            continue
        spans += [(last, (v0, v0)), ((v1, v1), end)]
    for (l0, l1), (r0, r1) in spans:
        if r0 - l0 < 0.02 or r1 - l1 < 0.02:
            continue
        q = [curve_pt(a0, r0, z[0]), curve_pt(a1, r1, z[1]), curve_pt(a1, l1, z[1]), curve_pt(a0, l0, z[0])]
        b.quad(mat, q if up else q[::-1])


def _wall(b: MeshBucket, mat: str, a0: float, a1: float, off: tuple[float, float], z0: tuple[float, float], z1: tuple[float, float], south: bool) -> None:
    q = [curve_pt(a0, off[0], z0[0]), curve_pt(a1, off[1], z0[1]), curve_pt(a1, off[1], z1[1]), curve_pt(a0, off[0], z1[0])]
    b.quad(mat, q if south else q[::-1])


def _deck(b: MeshBucket, phone: bool) -> None:
    holes = _holes()
    cuts = _cuts(DECK_WEST, DECK_EAST, 14.0 if phone else 8.0, holes, HALL_CUTS)
    for a0, a1 in zip(cuts, cuts[1:]):
        mid = 0.5 * (a0 + a1)
        (n0, s0), (n1, s1), z = deck_edges(a0), deck_edges(a1), (rail_z(a0), rail_z(a1))
        top, low = (z[0] - 0.08, z[1] - 0.08), (z[0] - 0.78, z[1] - 0.78)
        _band(b, "slab_track" if abs(mid) < 88.0 else "ballast", a0, a1, (n0, n1), (s0, s1), top, holes)
        _band(b, "ceiling_slat", a0, a1, (n0, n1), (s0, s1), low, holes, up=False)
        parapet = 0.95 if HALL_CUTS[0] < mid < HALL_CUTS[3] else 0.15
        for off, south, rise in (((n0, n1), False, parapet), ((s0, s1), True, 0.15)):
            _wall(b, "concrete_smooth", a0, a1, off, low, (z[0] + rise, z[1] + rise), south)
    for a in (DECK_WEST, DECK_EAST):
        near, far = deck_edges(a)[::1 if a < 0 else -1]
        z = rail_z(a)
        b.quad("concrete_smooth", [curve_pt(a, near, z - 0.78), curve_pt(a, far, z - 0.78), curve_pt(a, far, z - 0.08), curve_pt(a, near, z - 0.08)])


def _tracks(b: MeshBucket, phone: bool) -> None:
    """1,435 mm slab tracks with sleepers; all of it stays below rail height + 0.16 m."""
    cuts = _cuts(DECK_WEST, DECK_EAST, 14.0 if phone else 7.0, [])
    for track in TRACKS:
        for a0, a1 in zip(cuts, cuts[1:]):
            o0, o1, z0, z1 = track_off(track, a0), track_off(track, a1), rail_z(a0), rail_z(a1)
            _band(b, "concrete_smooth", a0, a1, (o0 - 1.28, o1 - 1.28), (o0 + 1.28, o1 + 1.28), (z0 - 0.03, z1 - 0.03), [])
            for dr in (-0.7175, 0.7175):
                b.tube("steel_rail", curve_pt(a0, o0 + dr, z0 + 0.055), curve_pt(a1, o1 + dr, z1 + 0.055), 0.052, 4)
            if track >= 15:  # Yellow 750 V third rail on the side away from the platform
                dr = -1.16 if track == 16 else 1.16
                b.tube("third_rail", curve_pt(a0, o0 + dr, z0 + 0.11), curve_pt(a1, o1 + dr, z1 + 0.11), 0.042, 4)
        a = DECK_WEST + 1.0
        while a < DECK_EAST - 1.0:
            yaw = curve_frame(a)[3]
            c, u, v = curve_pt(a, track_off(track, a), rail_z(a) + 0.03), Vector((math.cos(yaw), math.sin(yaw), 0.0)) * 0.12, Vector((-math.sin(yaw), math.cos(yaw), 0.0)) * 1.12
            b.quad("sleeper_concrete", [c - u - v, c + u - v, c + u + v, c - u + v])  # Lies flush in the slab: only its top shows
            for side in (-1.0, 1.0):
                e, low = c + u * side, Vector((0.0, 0.0, -0.05))
                b.quad("sleeper_concrete", [e - v, e - v + low, e + v + low, e + v][::int(side)])
            a += 3.2 if phone else 1.5


# From each edge inward: how far a strip reaches and what it is made of.
_STRIPS = ((0.0, 0.42, "concrete_smooth"), (0.42, 0.80, "granite_light"), (0.80, 1.15, "tactile_white"), (1.15, 1.32, "safety_dark"))


def _platform(b: MeshBucket, kind: str, phone: bool) -> None:
    _, _, (west, east), pz, _ = PLATFORMS[kind]
    holes = _holes(kind)
    cuts = _cuts(west, east, 12.0 if phone else 7.0, holes)
    for a0, a1 in zip(cuts, cuts[1:]):
        (n0, s0), (n1, s1), z = plat_edges(kind, a0), plat_edges(kind, a1), (pz, pz)
        for v0, v1, mat in _STRIPS:
            _band(b, mat, a0, a1, (n0 + v0, n1 + v0), (n0 + v1, n1 + v1), z, holes)
            _band(b, mat, a0, a1, (s0 - v1, s1 - v1), (s0 - v0, s1 - v0), z, holes)
        m0, m1 = 0.5 * (n0 + s0), 0.5 * (n1 + s1)
        _band(b, "granite_light", a0, a1, (n0 + 1.32, n1 + 1.32), (m0 - 1.5, m1 - 1.5), z, holes)
        _band(b, "granite_light", a0, a1, (m0 + 1.5, m1 + 1.5), (s0 - 1.32, s1 - 1.32), z, holes)
        _band(b, "granite_dark", a0, a1, (m0 - 1.5, m1 - 1.5), (m0 + 1.5, m1 + 1.5), z, holes)
        low = (rail_z(a0) - 0.08, rail_z(a1) - 0.08)
        _wall(b, "concrete_smooth", a0, a1, (n0, n1), low, z, False)
        _wall(b, "concrete_smooth", a0, a1, (s0, s1), low, z, True)
    for a in (west, east):
        near, far = plat_edges(kind, a)[::1 if a < 0 else -1]
        low = rail_z(a) - 0.08
        b.quad("concrete_smooth", [curve_pt(a, near, low), curve_pt(a, far, low), curve_pt(a, far, pz), curve_pt(a, near, pz)])


def _face(b: MeshBucket, mat: str, c: Vector, n_dir: Vector, t_dir: Vector, out: float, hw: float, hh: float, tracks: bool = False) -> None:
    """Both faces of a hanging sign; one with track numbers shows each number on the side of its track."""
    up = Vector((0, 0, hh))
    for sgn in (-1.0, 1.0):
        f, w = c + n_dir * (sgn * out), t_dir * (hw * sgn)
        corners = [f - w - up, f + w - up, f + w + up, f - w + up]
        if tracks:  # Seen from the east the lower, southern track lies on the left
            platform_sign(b, mat, corners, swap=sgn < 0.0)
        else:
            b.quad(mat, corners, (0.0, 0.0, 1.0, 1.0))


def _roof_z(a: float, off: float) -> float:
    q = min(1.0, abs(off) / vault_half_w(a))
    return VAULT_EAVE_Z + (VAULT_CROWN_Z - VAULT_EAVE_Z) * math.sqrt(1.0 - q * q)


def _signs(b: MeshBucket, kind: str) -> None:
    """Overhead platform signs from 15 m up, clear of the trains; the live clocks mount separately."""
    pz = PLATFORMS[kind][3]
    for i, a in enumerate((-78.0, -34.0, 0.0, 34.0, 78.0)):
        mid, yaw = 0.5 * sum(plat_edges(kind, a)), curve_frame(a)[3]
        n_dir, t_dir = Vector((math.cos(yaw), math.sin(yaw), 0.0)), Vector((-math.sin(yaw), math.cos(yaw), 0.0))
        c = curve_pt(a, mid, pz + 4.45)
        for dr in (-1.25, 1.25):
            b.tube("steel_dark", curve_pt(a, mid + dr, pz + 4.86), curve_pt(a, mid + dr, _roof_z(a, mid + dr)), 0.032, 4)
        b.box("db_blue", c, (0.24, 3.2, 0.80), yaw=yaw, bevel=0.02)
        _face(b, {"sbahn": "sign_sbahn", "main_mid": "sign_main13", "main_south": "sign_main11"}[kind], c, n_dir, t_dir, 0.13, 1.55, 0.37, tracks=True)
        if abs(a) < 40.0:  # Rod of the live clock beside the sign
            b.tube("steel_dark", curve_pt(a + 1.2, mid + 2.1, pz + 4.59), curve_pt(a + 1.2, mid + 2.1, _roof_z(a, mid + 2.1)), 0.03, 4)
        sec = curve_pt(a - 1.2, mid - 2.1, pz + 4.35)
        b.tube("steel_dark", sec + Vector((0, 0, 0.25)), curve_pt(a - 1.2, mid - 2.1, _roof_z(a, mid - 2.1)), 0.025, 4)
        b.box("db_blue", sec, (0.50, 0.50, 0.50), yaw=yaw, bevel=0.02)
        _face(b, "sector_c" if i % 2 == 0 else "sector_e", sec, n_dir, t_dir, 0.26, 0.23, 0.23)


# Benches, bins, posters and ticket machines stand in four groups along each platform, clear of the stairs and lifts.
FURNITURE = (-72.0, -56.0, 34.0, 62.0)


def _furniture(b: MeshBucket, kind: str, index: int, phone: bool) -> None:
    pz = PLATFORMS[kind][3]
    posters = ("poster_1", "poster_2", "poster_3")
    for k, a in enumerate(FURNITURE):
        mid, yaw = 0.5 * sum(plat_edges(kind, a + 8.0)), curve_frame(a)[3]
        bench = curve_pt(a + 8.0, mid, pz)
        b.box("steel_dark", bench + Vector((0, 0, 0.22)), (2.4, 0.54, 0.08), yaw=yaw, bevel=0.02)
        b.box("wood_bench", bench + Vector((0, 0, 0.45)), (2.4, 0.52, 0.06), yaw=yaw, bevel=0.02)
        b.box("steel_structural", bench + Vector((0, 0, 0.72)), (2.4, 0.06, 0.36), yaw=yaw, bevel=0.015)
        b.cylinder("stainless", curve_pt(a + 10.2, mid, pz + 0.52), 0.22, 0.22, 1.04, 12)
        add_citylight_vitrine(b, curve_pt(a + 12.6, mid, pz), yaw, posters[(k + index) % 3])
        if not phone:
            add_ticket_machine(b, curve_pt(a + 15.8, mid, pz), yaw)


def build_track_deck(b: MeshBucket, phone: bool) -> None:
    _deck(b, phone)
    _tracks(b, phone)
    build_flights(b, phone)
    for i, kind in enumerate(PLATFORMS):
        _platform(b, kind, phone)
        _signs(b, kind)
        _furniture(b, kind, i, phone)

