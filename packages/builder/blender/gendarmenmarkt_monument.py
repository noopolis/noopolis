"""The marble monument before the theatre's stairs: a poet on his base, four seated figures round it, steps and an iron fence.

Heights and rings are read from laser heights of the city, the rest from photographs.
"""
import math
from masonry_figures import Figures
from masonry_mesh import Masonry, Round

PLACE = 54.5, -0.6  # Its middle in the theatre's frame.
STEPS = (2.85, 0.36), (2.4, 0.54), (2.0, 0.74), (1.7, 0.95)  # Radius and top of each round step.
KERB, FENCE, PANELS = 5.0, 4.68, 20


def fence(m: Masonry) -> None:
    """Two rails between posts, with bars and scrolls in each panel."""
    ring = Round(m, FENCE)
    panel = ring.length / PANELS
    for h0, h1 in ((0.32, 0.36), (1.10, 1.16)):
        for k in range(PANELS):
            ring.box(k * panel, (k + 1) * panel, h0, h1, -0.02, 0.02, "bronze")
    for k in range(PANELS):
        ring.box(k * panel - 0.03, k * panel + 0.03, 0.16, 1.2, -0.03, 0.03, "bronze")
        for part, radius in ((0.27, 0.24), (0.73, 0.24)):
            ring.ring((k + part) * panel, 0.73, radius, radius - 0.035, 0.02, "bronze", 7)
        for part in (0.06, 0.5, 0.94):
            ring.box((k + part) * panel - 0.015, (k + part) * panel + 0.015, 0.36, 1.10, -0.012, 0.012, "bronze")


def build_monument(m: Masonry, figures: Figures) -> None:
    with m.at(*PLACE, 0):
        m.lathe([(KERB, 0.0), (KERB, 0.17), (4.35, 0.17), (4.35, 0.12), (STEPS[0][0], 0.12)], 40, "step")
        low = 0.12
        for k, (radius, top) in enumerate(STEPS):
            inner = STEPS[k + 1][0] if k + 1 < len(STEPS) else 0.4
            m.lathe([(radius, low), (radius, top), (inner, top)], 32, "step")
            low = top
        for half, h0, h1 in ((0.98, 0.95, 1.18), (0.66, 1.18, 2.52), (0.74, 2.52, 2.60), (0.84, 2.60, 2.72), (0.64, 2.72, 2.92)):
            m.box(-half, half, -half, half, h0, h1, "marble")
        figures.put("book", 0, 0, 2.92, 0.0, 2.62, "marble", 900, 1.2)
        for k in range(4):
            turn = math.pi / 4 + k * math.pi / 2
            figures.put("seated", 1.22 * math.cos(turn), 1.22 * math.sin(turn), 0.95, turn, 1.72, "marble", 560, 1.1)
        fence(m)
