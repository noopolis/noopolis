"""The six upper tracks and the platforms between them, on the mapped rails the simulated trains run on."""
import json
import math
from pathlib import Path
from mathutils import Vector
from hbf_mesh import PLAT_SBAHN_Z, PLAT_Z, curve_frame, to_blender

# Shared with the view, which puts the trains on the same lines: offsets from the station curve at even steps.
_DATA = json.loads((Path(__file__).parent.parent / "src/worlds/engines/street/layout/berlin-hbf-tracks.json").read_text())
# The deck runs until the city map's own viaducts take over; the view hides the mapped tracks between these ends.
DECK_WEST, DECK_EAST = float(_DATA["west"]), float(_DATA["east"])
TRACKS = (16, 15, 14, 13, 12, 11)

# Platform: the track on its north and south side with the distance of its edge from that track, ends, height, round lifts.
# The edges leave 3 to 15 cm to every door: a wide car swings out more in the curve than a narrow one.
PLATFORMS = {
    "sbahn": ((16, 1.60), (15, 1.553), (-81.0, 79.0), PLAT_SBAHN_Z, (-13.05, 6.5)),
    "main_mid": ((14, 1.58), (13, 1.56), (DECK_WEST, 149.0), PLAT_Z, (-15.0, 14.2)),
    "main_south": ((12, 1.575), (11, 1.56), (DECK_WEST, 149.0), PLAT_Z, (-10.6, 18.6)),
}


def track_off(track: int, a: float) -> float:
    """Offset of a track from the station curve at curve position a."""
    v = _DATA["offsets"][str(track)]
    x = (a - DECK_WEST) / (DECK_EAST - DECK_WEST) * (len(v) - 1)
    i = min(max(math.floor(x), 0), len(v) - 2)
    f = x - i
    p0 = v[i - 1] if i > 0 else 2.0 * v[0] - v[1]
    p3 = v[i + 2] if i + 2 < len(v) else 2.0 * v[-1] - v[-2]
    p1, p2 = v[i], v[i + 1]
    return p1 + 0.5 * f * (p2 - p0 + f * (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3 + f * (3.0 * (p1 - p2) + p3 - p0)))


def rail_z(a: float) -> float:
    pts = _DATA["railZ"]
    for (a0, z0), (a1, z1) in zip(pts, pts[1:]):
        if a <= a1:
            return z0 + (z1 - z0) * max(0.0, (a - a0) / (a1 - a0))
    return pts[-1][1]


def plat_edges(kind: str, a: float) -> tuple[float, float]:
    (north, dn), (south, ds) = PLATFORMS[kind][:2]
    return track_off(north, a) + dn, track_off(south, a) - ds


def curve_xy(a: float, off: float) -> tuple[float, float]:
    tc, _, across, _ = curve_frame(a)
    return a + across[0] * off, tc + across[1] * off


def curve_pt(a: float, off: float, z: float) -> Vector:
    return to_blender(*curve_xy(a, off), z)


# The lower tracks as mapped: where each crosses the middle of the station, and how far they drift east per metre south.
LOW_TRACKS = (-37.6, -22.1, -17.1, -2.4, 3.4, 18.2, 24.0, 38.9)
LOW_SLOPE = 0.0122
LOW_EDGE = 1.6
LOW_PLATFORMS = tuple((LOW_TRACKS[i] + LOW_EDGE, LOW_TRACKS[i + 1] - LOW_EDGE) for i in range(0, 8, 2))


def low_s(s: float, t: float) -> float: return s + LOW_SLOPE * t


def low_ring(s0: float, s1: float, t0: float, t1: float) -> list[tuple[float, float]]:
    """Outline between two lines that run with the lower tracks."""
    return [(low_s(s0, t0), t0), (low_s(s1, t0), t0), (low_s(s1, t1), t1), (low_s(s0, t1), t1)]
