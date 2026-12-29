"""The hall of Friedrichstraße: ironwork, roof, glass, platforms, track beds and stairs."""
import numpy as np

from berlin_friedrichstrasse_plan import EAST, PLAN, WEST, track_lines
from station_kit import Kit
from station_platforms import FLOOR, slab
from station_signs import painted

# The paints of the measured shapes and the materials that stand for them.
PAINT = {"3b4147": "steel", "24292e": "iron", "4c5258": "steel", "555b60": "steel", "cfc7b0": "boards", "7c7870": "concrete", "6b675f": "concrete", "dfe3e4": "sideglass"}
CLEAR = {"ebeae2", "ebeae1"}


def build_shed(kit: Kit) -> None:
    for name, faces in PLAN["hall"].items():
        south = name == "south"
        for paint, polygons in faces.items():
            for points in polygons:
                middle = np.mean(points, axis=0)
                if paint in LIVE or paint in BARS and thin(points):
                    continue
                if paint == "dfe3e4":
                    side_glass(kit, points, south)
                    continue
                if paint in CLEAR:
                    roof_glass(kit, points, "coolroof" if paint == "ebeae1" or not south else "warmroof")
                elif paint in PAINT:
                    key = PAINT[paint]
                    aim = (0, 0, -1) if key == "boards" else (0, (34 if south else 6) - middle[1], 0.3 if middle[2] < 2 else -0.3)
                    kit[key].face(points, toward=aim)
                else:
                    painted(kit, paint, points)


# The faces and hands of the S-Bahn clocks: the running clocks bring their own.
LIVE = {"f7f02cf", "181c20", "de3c1a", "162c52"}
# Bars of a few centimetres: the pictures of the glass show them.
BARS = {"3b4147", "24292e"}


def thin(points) -> bool:
    p = np.array(points)
    return min(np.linalg.norm(p[1] - p[0]), np.linalg.norm(p[2] - p[1])) < 0.065


def side_glass(kit: Kit, points, south: bool) -> None:
    """A wall's bay of glass in its four rows of panes, or a column of an end screen."""
    p = np.array(points)
    low, high = p[:, 2].min(), p[:, 2].max()
    if np.linalg.norm(p[1, :2] - p[0, :2]) < 3.0:
        cell = round(float(p[0, 1]) * 2) / 24.0
        both(kit, points, [(cell + (k in (1, 2)) / 24.0, (q[2] - low) / 0.55 / 5.0) for k, q in enumerate(points)], (1 if p[0, 0] > 0 else -1, 0, 0))
        return
    rows = [low, 2.58, 5.4, 7.8, high]
    for r, (h0, h1) in enumerate(zip(rows, rows[1:])):
        top = 0.4 if r == 3 else 1.0
        a, b = p[0], p[1]
        both(kit, [(a[0], a[1], h0), (b[0], b[1], h0), (b[0], b[1], h1), (a[0], a[1], h1)], [(0, 0), (1, 0), (1, top), (0, top)], (0, 1 if south else -1, 0))


def both(kit: Kit, points, uv, out) -> None:
    """The milky glass that the hall sees, and close before it the dark one that the street sees."""
    kit["sideglass"].face(points, uv=uv)
    kit["outglass"].face([(q[0] + out[0] * 0.05, q[1] + out[1] * 0.05, q[2]) for q in points], uv=uv, toward=out)


def roof_glass(kit: Kit, points, key: str) -> None:
    """Panes run up the slope: 26 to a bay; the picture shows four bays from the lower edge to the ridge."""
    low = min(p[2] for p in points)
    high = max(p[2] for p in points)
    uv = [(p[0] / 33.65, (p[2] - low) / max(0.05, high - low) if key == "coolroof" else (p[2] - 13.03) / 2.84) for p in points]
    kit[key].face(points, uv=uv, toward=(0, 0, 1))


# How far the bed reaches to the north and south of each track, from track 6 to track 1.
# The hoods over the conductor rails of the S-Bahn's two tracks, away from the island between them.
HOODS = {0: -1.45, 1: 1.45}
BEDS = ((-3.62, 1.8), (-1.8, 1.72), (-1.72, 1.8), (-1.8, 2.62), (-2.62, 1.8), (-1.8, 3.4))


def build_wires(kit: Kit) -> None:
    """The contact and carrying wires of the four regional tracks, held from the masts on the platforms."""
    masts = [m for island in PLAN["islands"] for m in island["masts"]]
    for line in track_lines()[2:]:
        us, vs = np.array(line, float).T
        at = lambda u, h: (float(u), float(np.interp(u, us, vs)), h)
        cuts = np.linspace(max(WEST, us[0]), min(EAST, us[-1]), 25)
        for a, b in zip(cuts, cuts[1:]):
            for h, r in ((5.5, 0.012), (6.6, 0.014)):
                kit["iron"].tube(at(a, h), at(b, h), r, 4)
        for u, v in masts:
            if abs(v - at(u, 0)[1]) < 9:
                kit["mast"].tube((u, v, 7.4), at(u, 6.6), 0.035, 6)
                kit["mast"].tube((u, v, 6.2), at(u, 5.75), 0.025, 6)
                kit["iron"].tube(at(u, 5.5), at(u, 6.6), 0.012, 4)


def shaft(kit: Kit, place, half: float, wide: float) -> None:
    slab(kit, "liftglass", place, -half + 0.05, half - 0.05, -wide + 0.05, wide - 0.05, FLOOR - 0.4, 3.14)
    for s in (-half + 0.06, 0.0, half - 0.06):
        for t in (-wide + 0.06, wide - 0.06):
            slab(kit, "iron", place, s - 0.05, s + 0.05, t - 0.05, t + 0.05, FLOOR - 0.4, 3.14)
    slab(kit, "iron", place, -half, half, -wide, wide, 3.14, 3.78)
