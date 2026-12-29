"""The measured shapes of Friedrichstraße station for its bake, and its mapped platforms and tracks.

`scripts/city-map-bake-friedrichstrasse.ts` writes them. Frame: `u` along the north rail, `v` across it to the south,
`h` above the rail head, all in metres.
"""
import json
import os
import numpy as np

from station_kit import Kit, Platform, acrossed, joined

PLAN = json.load(open(os.environ["FRIEDRICHSTRASSE_SHAPES"], encoding="utf-8"))
WEST, EAST = -92.0, 84.0

# Texture repeats per metre of the materials that are mapped by their place.
SCALES = {"slabs": 1.0 / 3.0, "boards": 1.0 / 2.4, "steel": 1.0 / 2.0, "concrete": 1.0 / 2.4, "bed": 1.0 / 2.4, "well": 1.0 / 3.0, "tread": 1.0 / 1.2}


def friedrichstrasse_kit() -> Kit:
    return Kit("Fried", SCALES, PLAN["letters"])


PLATFORMS = [Platform(p, WEST, EAST) for p in PLAN["platforms"]]


def track_lines() -> list[list[tuple[float, float]]]:
    """The six tracks through the hall, each joined from its mapped pieces, from north to south."""
    # Beyond the platforms the tracks meet: only the pieces that reach them count.
    pieces = [[tuple(p) for p in t] for t in PLAN["tracks"] if min(p[0] for p in t) < EAST and max(p[0] for p in t) > WEST]
    through = [l for l in joined(pieces) if l[0][0] < -60 and l[-1][0] > 50]
    return sorted(through, key=lambda l: np.interp(0.0, *acrossed(l)))
