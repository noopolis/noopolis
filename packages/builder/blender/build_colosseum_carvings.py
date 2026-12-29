"""The carved marble of the Colosseum for near eyes: a capital, and the griffin, sphinx and horn that end its balustrades.

Writes corners and triangles as text for `colosseum-carvings-data.ts`. The capital is `capital` of `masonry_orders.py`, the
beasts are melted like the other stone figures. Run from `packages/builder`:

    blender -b --factory-startup --python-exit-code 1 --python blender/build_colosseum_carvings.py
"""
import base64
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.append(str(HERE))
from masonry_figures import GRIFFIN, beast, melted  # noqa: E402
from masonry_mesh import Masonry  # noqa: E402
from masonry_orders import capital  # noqa: E402

OUT = HERE.parent / "src/worlds/engines/street/layout/colosseum-carvings-data.ts"
UNITS = 4096  # to a metre

WINGS = [((0.10, way * 0.10, 0.62), (-0.20, way * 0.20, 1.02 - k * 0.12), 0.05, 0.022) for way in (-1, 1) for k in range(3)]
# A lying body with a woman's head: the long hair falls on both sides of the neck.
SPHINX = [limb for limb in beast(0.50, 0.94) if limb[0][2] < 0.6 and limb[1][0] < 0.45] + WINGS + [
    ((0.28, 0, 0.52), (0.36, 0, 0.74), 0.11, 0.07), ((0.38, 0, 0.84), (0.39, 0, 0.92), 0.085, 0.09),
    ((0.33, 0.08, 0.90), (0.33, 0.10, 0.66), 0.045, 0.035), ((0.33, -0.08, 0.90), (0.33, -0.10, 0.66), 0.045, 0.035)]
# The horn curls up from its tip, and fruit lies in its mouth.
HORN = [((0.34, 0, 0.05), (0.12, 0, 0.05), 0.03, 0.06), ((0.12, 0, 0.05), (-0.06, 0, 0.18), 0.06, 0.09), ((-0.06, 0, 0.18), (-0.08, 0, 0.42), 0.09, 0.13),
        ((-0.08, 0, 0.42), (0.06, 0, 0.68), 0.13, 0.18), ((0.06, 0, 0.68), (0.12, 0, 0.76), 0.21, 0.21)] + [
        ((u, v, h), (u, v, h + 0.01), r, r) for u, v, h, r in ((0.10, 0.08, 0.92, 0.09), (0.22, -0.05, 0.88, 0.08), (0.06, -0.09, 0.90, 0.08), (0.14, 0.0, 1.0, 0.07), (0.24, 0.10, 0.84, 0.06))]


def welded(points: np.ndarray, triangles: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """One corner for each place, in whole units, without the triangles that vanish."""
    whole, index = np.unique(np.round(points * UNITS).astype(np.int16), axis=0, return_inverse=True)
    triangles = index.reshape(-1)[triangles]
    a, b, c = triangles.T
    return whole, triangles[(a != b) & (b != c) & (a != c)]


def text(name: str, points: np.ndarray, triangles: np.ndarray) -> str:
    whole, triangles = welded(points, triangles)
    print(name, len(whole), "corners", len(triangles), "triangles")
    pack = lambda a, kind: base64.b64encode(a.astype(kind).tobytes()).decode()
    return f'  {name}: {{\n    corners: "{pack(whole, "<i2")}",\n    triangles: "{pack(triangles, "<u2")}",\n  }},\n'


order = Masonry()
capital(order, 0.42, 1.35)
points, _, _, _, triangles = order.arrays()
parts = [text("capital", points, triangles)]
for name, limbs, count in (("griffin", GRIFFIN, 460), ("sphinx", SPHINX, 460), ("horn", HORN, 320)):
    points, _, triangles = melted(limbs, count, 0.0)
    parts.append(text(name, points, triangles))
OUT.write_text("// Written by blender/build_colosseum_carvings.py: corners as whole numbers (u, v, height; 4096 to a metre) and triangles.\n"
               "export const CARVINGS = {\n" + "".join(parts) + "} as const;\n")
