"""The three lodges further south of the court (blender -b --factory-startup --python build_far_lodges.py).

They are the houses of build_court_lodges.py on their own outlines, in a file of their own for the walk to the hall.
"""
from __future__ import annotations

import os
import sys

THIS_DIR = os.path.dirname(os.path.abspath(__file__))
if THIS_DIR not in sys.path:
    sys.path.insert(0, THIS_DIR)

import build_court_lodges

# Outlines from the city map, in metres from the origin of the court (x right, y away)
FAR_LODGES = {
    "Lodge1": [(42.7, -76.3), (44.2, -130.1), (15.8, -130.8), (14.4, -77.0)],
    "Lodge9": [(117.1, -87.4), (131.8, -139.9), (104.6, -147.4), (90.2, -94.8)],
    "Lodge10": [(82.3, -94.3), (84.5, -150.2), (58.1, -151.2), (56.2, -95.3)],
}

if __name__ == "__main__":
    build_court_lodges.main("venue-far-lodges", FAR_LODGES, "far_lodges_lm_gi", (1.0, 0.3))
