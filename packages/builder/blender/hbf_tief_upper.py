"""Storey over the lower platforms: a floor north and south of the open well, and the flights that end on it."""
from hbf_hall_fixtures import gallery_balustrade
from hbf_mesh import MeshBucket, to_blender
from hbf_tracks import LOW_PLATFORMS, low_s

FLOOR_Z, ROOF_Z = 7.3, 12.0
WELL_N, WELL_S = -7.8, 25.0
# Foot and head of the two flights on each platform; the heads stand on a landing in front of the floor edge.
FLIGHTS = tuple(((foot, foot - 12.2), (foot + 5.6, 25.4)) for foot in (7.2, 7.2, 5.2, 5.2))
LANDING = 2.2
# Smaller openings over the two middle platforms, near the north end
SKYLIGHTS = tuple((0.5 * (w + e) - 4.6, 0.5 * (w + e) + 4.6, -36.0, -22.3) for w, e in LOW_PLATFORMS[1:3])


def _slab(b: MeshBucket, s0: float, s1: float, t0: float, t1: float, low: float) -> None:
    ring = [(s0, t0), (s1, t0), (s1, t1), (s0, t1)]
    b.prism("granite_hall", ring, FLOOR_Z - 0.3, FLOOR_Z)
    b.prism("ceiling_slat", ring, low, FLOOR_Z - 0.3)


def _rail(b: MeshBucket, s0: float, t0: float, s1: float, t1: float) -> None:
    gallery_balustrade(b, to_blender(s0, t0, FLOOR_Z), to_blender(s1, t1, FLOOR_Z))


def build_upper_floor(b: MeshBucket, phone: bool, hall: tuple[float, float, float, float]) -> None:
    west, east, half, low = hall
    # Floor north of the well, around the two openings
    (a0, a1, t0, t1), (c0, c1, _, _) = SKYLIGHTS
    for s0, s1, ta, tb in ((west, east, -half, t0), (west, a0, t0, t1), (a1, c0, t0, t1), (c1, east, t0, t1), (west, east, t1, WELL_N), (west, east, WELL_S, half)):
        _slab(b, s0, s1, ta, tb, low)
    for s0, s1, ta, tb in SKYLIGHTS:
        for p in ((s0, ta, s1, ta), (s0, tb, s1, tb), (s0, ta, s0, tb), (s1, ta, s1, tb)):
            _rail(b, *p)
            b.box("aluminum_fascia", to_blender(0.5 * (p[0] + p[2]), 0.5 * (p[1] + p[3]), 0.5 * (low + FLOOR_Z)), (max(0.12, p[2] - p[0]), max(0.12, p[3] - p[1]), FLOOR_Z - low + 0.04))

    # Landings in front of both edges, open where a flight arrives
    for edge, out, pick in ((WELL_N, 1.0, 0), (WELL_S, -1.0, 1)):
        last = west
        for (w, e), flights in zip(LOW_PLATFORMS, FLIGHTS):
            head = flights[pick][1]
            mid = low_s(0.5 * (w + e), edge)
            s0, s1, t_end = mid - 2.1, mid + 2.1, head
            if (t_end - edge) * out > 0.05:
                _slab(b, s0, s1, *sorted((edge, t_end)), low)
                for s in (s0, s1):
                    _rail(b, s, edge, s, t_end)
            _rail(b, last, edge, s0, edge)
            last = s1
        _rail(b, last, edge, east, edge)
        b.box("aluminum_fascia", to_blender(0.5 * (west + east), edge + out * 0.03, 0.5 * (low + FLOOR_Z) - 0.05), (east - west, 0.1, FLOOR_Z - low - 0.1))

    # Closed shell of the storey, with broken lines of lamps
    mid_s, z = 0.5 * (west + east), 0.5 * (low + ROOF_Z)
    b.prism("ceiling_dark", [(west, -half), (east, -half), (east, half), (west, half)], ROOF_Z, ROOF_Z + 0.2)
    for s in (west, east):
        b.box("concrete_smooth", to_blender(s, 0.0, z), (0.4, half * 2.0, ROOF_Z - low))
    for t in (-half, half):
        b.box("concrete_smooth", to_blender(mid_s, t, z), (east - west, 0.4, ROOF_Z - low))
    step = 8.0 if phone else 4.0
    for s in (-30.0, -9.75, 10.8, 31.5):
        t = -half + 4.0
        while t < half - 4.0:
            b.box("led_white", to_blender(s, t, ROOF_Z - 0.03), (0.3, 2.4, 0.06))
            t += step
