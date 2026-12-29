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
from masonry_figures import melted  # noqa: E402
from masonry_mesh import Masonry  # noqa: E402
from masonry_orders import capital  # noqa: E402

OUT = HERE.parent / "src/worlds/engines/street/layout/colosseum-carvings-data.ts"
UNITS = 4096  # to a metre

# A seated beast with raised wings, one unit tall, that looks along +u: haunches, chest, forelegs, tail and five feathers a side.
SIDES = (-1, 1)
SEATED_BEAST = [((-0.22, 0, 0.17), (-0.12, 0, 0.30), 0.17, 0.16), ((-0.14, 0, 0.28), (0.12, 0, 0.55), 0.16, 0.155), ((0.13, 0, 0.60), (0.18, 0, 0.78), 0.125, 0.09),
                ((-0.36, 0, 0.08), (-0.46, 0, 0.22), 0.04, 0.03), ((-0.46, 0, 0.22), (-0.38, 0, 0.36), 0.03, 0.035)]
for way in SIDES:
    SEATED_BEAST += [((-0.20, way * 0.12, 0.17), (0.02, way * 0.15, 0.13), 0.125, 0.075), ((0.0, way * 0.15, 0.04), (0.14, way * 0.15, 0.035), 0.05, 0.045),
                     ((0.16, way * 0.09, 0.50), (0.22, way * 0.09, 0.06), 0.07, 0.045), ((0.22, way * 0.09, 0.035), (0.33, way * 0.09, 0.035), 0.05, 0.042)]
    SEATED_BEAST += [((0.07 - k * 0.05, way * 0.145, 0.56 - k * 0.035), (-0.10 - k * 0.075, way * 0.205, 1.04 - k * 0.12), 0.055, 0.035) for k in range(5)]
GRIFFIN = SEATED_BEAST + [((0.19, 0, 0.86), (0.27, 0, 0.88), 0.095, 0.08), ((0.30, 0, 0.88), (0.42, 0, 0.82), 0.06, 0.018)] + [((0.17, way * 0.05, 0.94), (0.11, way * 0.075, 1.06), 0.032, 0.012) for way in SIDES]
# The sphinx has a woman's head: a knot behind, and long hair on both sides of the neck.
SPHINX = SEATED_BEAST + [((0.20, 0, 0.88), (0.21, 0, 0.95), 0.085, 0.095), ((0.08, 0, 0.95), (0.05, 0, 0.93), 0.06, 0.05)] + [((0.17, way * 0.085, 0.92), (0.15, way * 0.10, 0.66), 0.045, 0.035) for way in SIDES]
# The horn curls up from its tip behind to its mouth in front, where fruit is heaped.
HORN = [((-0.40, 0, 0.20), (-0.32, 0, 0.07), 0.02, 0.05), ((-0.32, 0, 0.07), (-0.14, 0, 0.09), 0.05, 0.085), ((-0.14, 0, 0.09), (0.04, 0, 0.24), 0.085, 0.115),
        ((0.04, 0, 0.24), (0.12, 0, 0.46), 0.115, 0.145), ((0.12, 0, 0.46), (0.15, 0, 0.60), 0.145, 0.175), ((0.15, -0.1, 0.63), (0.15, 0.1, 0.63), 0.115, 0.115), ((0.05, 0, 0.63), (0.26, 0, 0.63), 0.115, 0.115)] + [
        ((u, v, h), (u, v, h + 0.01), r, r) for u, v, h, r in ((0.27, 0.07, 0.76, 0.085), (0.26, -0.09, 0.75, 0.08), (0.13, 0.12, 0.77, 0.08), (0.10, -0.11, 0.78, 0.085), (0.18, 0.0, 0.86, 0.09), (0.05, 0.02, 0.84, 0.075), (0.31, -0.01, 0.70, 0.06))]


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
for name, limbs, count in (("griffin", GRIFFIN, 640), ("sphinx", SPHINX, 640), ("horn", HORN, 560)):
    points, _, triangles = melted(limbs, count, 0.0)
    parts.append(text(name, points, triangles))
OUT.write_text("// Written by blender/build_colosseum_carvings.py: corners as whole numbers (u, v, height; 4096 to a metre) and triangles.\n"
               "export const CARVINGS = {\n" + "".join(parts) + "} as const;\n")
