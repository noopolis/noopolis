"""The sizes of Alexanderplatz station for its bake: the hall as measured on pictures, the rest from the city's map.

`scripts/city-map-bake-alexanderplatz.ts` writes the mapped part. Frame: `u` along the hall to the south-east, `v` across
it to the south-west, `h` above the rail head, all in metres.
"""
import json
import math
import os

import numpy as np

from station_kit import Kit, Platform, acrossed, joined

PLAN = json.load(open(os.environ["ALEXANDERPLATZ_SHAPES"], encoding="utf-8"))
# How far the platforms and tracks of the model reach, and the hall with its two glass ends.
WEST, EAST = -112.0, 98.0
# A whole number of track pieces reaches a little further.
TRACK_EAST = EAST + 1.3
NORTH_END, SOUTH_END = -72.2, 92.1
MIDDLE = -0.7

# Seventeen double ribs, and a wider bay at either end.
BAY = 8.63
RIBS = [9.9 + BAY * (k - 8) for k in range(17)]
RIB_PLATES, RIB_WIDE = (-0.83, 0.83), 0.38
# Metres from the middle of the hall: its glass walls, the edges of the light along the ridge, the narrow light beside it.
WALL, RIDGE_LIGHT, SLOT = 19.0, 3.45, (12.35, 12.8)
WALL_TOP, SCREEN_LOW = 9.75, 5.85
# The steel posts of the walls, five to a bay, and those of the glass ends.
POST, END_POST = BAY / 5, 3.42


def lining(off: float) -> float:
    """The height of the boards under the roof, `off` metres from the middle: an arch, then a level strip to the wall."""
    arch = lambda x: 4.6 + 14.4 * math.sqrt(1.0 - (x / 17.2) ** 2)
    knee = 15.6
    return arch(off) if off <= knee else arch(knee) + (WALL_TOP + 0.25 - arch(knee)) * (off - knee) / (WALL - knee)


GUTTER = (17.0, 19.35, 10.25)


def roof(off: float) -> float:
    """The height of the roof's skin: an arch down to a level gutter over the wall."""
    return 4.45 + 15.4 * math.sqrt(1.0 - (off / 18.4) ** 2) if off < GUTTER[0] else GUTTER[2]


def rib_line(count: int = 28) -> list[tuple[float, float, float, float]]:
    """Half a rib from its foot to the ridge: the inner edge (off, h), then the outer one."""
    inner = []
    for k in range(count + 1):
        a = math.pi / 2 * k / count
        inner.append((17.77 * math.cos(a) ** (2 / 1.915), -0.84 + 19.47 * math.sin(a) ** (2 / 1.915)))
    inner = [(17.72, 0.5)] + [p for p in inner if p[1] > 1.0]
    out = []
    for i, (x, h) in enumerate(inner):
        a, b = inner[max(0, i - 1)], inner[min(len(inner) - 1, i + 1)]
        n = np.array([b[1] - a[1], a[0] - b[0]]) / math.dist(a, b)
        deep = 1.05 - 0.6 * (1.0 - x / 17.77) ** 1.5
        top = lining(x) - 0.03 if x < 15 else 99.0
        ox, oh = x + n[0] * deep, h + n[1] * deep
        out.append((x, h, float(ox) if i < len(inner) - 1 else 0.0, min(float(oh), max(top, h + 0.3))))
    return out


PLATFORMS = sorted((Platform(p, WEST, EAST, slant=0.6) for p in PLAN["platforms"]), key=lambda p: p.edge(0, 0.0))


def track_lines() -> list[list[tuple[float, float]]]:
    """Tracks 4, 3, 2 and 1, each joined from its mapped pieces, cut where the model ends."""
    through = [l for l in joined([tuple(p) for p in t] for t in PLAN["tracks"]) if l[0][0] < WEST and l[-1][0] > EAST]
    end = lambda l, u: (u, float(np.interp(u, *acrossed(l))))
    return sorted(([end(l, WEST), *(p for p in l if WEST < p[0] < TRACK_EAST), end(l, TRACK_EAST)] for l in through), key=lambda l: np.interp(0.0, *acrossed(l)))


SCALES = {"slabs": 1.0 / 3.0, "boards": 1.0 / 2.4, "steel": 1.0 / 2.0, "concrete": 1.0 / 2.4, "bed": 1.0 / 2.4, "well": 1.0 / 3.0, "tread": 1.0 / 1.2, "skin": 1.0 / 2.4}


def alexanderplatz_kit() -> Kit:
    return Kit("Alex", SCALES, PLAN["letters"])
