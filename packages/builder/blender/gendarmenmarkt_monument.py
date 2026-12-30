"""The marble monument before the theatre's stairs: a poet on his base, four seated figures round it, steps and an iron fence.

Heights and rings are read from laser heights of the city, the rest from photographs.
"""
import math
from masonry_figures import Figures
from masonry_mesh import Masonry, Round, Side

PLACE = 54.5, -0.6  # Its middle in the theatre's frame.
STEPS = (3.08, .315), (2.84, .505), (2.56, .695), (2.26, .885), (1.98, 1.075)  # Radius and top of each round step.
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
        for part, radius in ((0.27, .287), (0.73, .287)):
            ring.ring((k + part) * panel, 0.73, radius, radius - .027, 0.02, "bronze", 7)
        for part in (0.06, 0.5, 0.94):
            ring.box((k + part) * panel - 0.015, (k + part) * panel + 0.015, 0.36, 1.10, -0.012, 0.012, "bronze")


def build_monument(m: Masonry, figures: Figures) -> None:
    with m.at(*PLACE, 0):
        m.lathe([(KERB, 0.0), (KERB, 0.17), (4.35, 0.17), (4.35, 0.12), (STEPS[0][0], 0.12)], 40, "step")
        low = 0.12
        for k, (radius, top) in enumerate(STEPS):
            inner = STEPS[k + 1][0] if k + 1 < len(STEPS) else 0.4
            m.lathe([(radius - .025, low), (radius - .025, low + .016), (radius, low + .027),
                     (radius, top - .015), (radius - .018, top), (inner - .025, top)], 8, "step", math.pi / 8)
            low = top
        # Four individual bowls spring from the neck of the fountain. Leave the corners for the seated arts.
        m.lathe([(.86, low), (.86, 1.15), (.73, 1.17), (.69, 1.24), (.69, 1.34), (.77, 1.39),
                 (.77, 1.55), (0., 1.55)], 24, "marble")
        for k in range(4):
            with m.at(0, 0, 0, k * math.pi / 2):
                with m.at(.89, 0, 0, scale=(1., .86, 1.)):
                    m.lathe([(0., 1.38), (.38, 1.4), (.53, 1.46), (.62, 1.53), (.64, 1.61),
                             (.62, 1.63), (.56, 1.63), (.52, 1.58), (.3, 1.54), (0., 1.54)], 16, "marble")
                with m.at(.815, .815, 0, math.pi / 4):
                    m.box(-.25, .16, -.25, .25, low, 1.55, "marble")
        for half, h0, h1 in ((.65, 1.54, 1.65), (.58, 1.65, 2.01), (.555, 2.01, 2.05),
                             (.54, 2.05, 2.68), (.565, 2.68, 2.74), (.60, 2.74, 2.81),
                             (.625, 2.81, 2.87), (.65, 2.87, 2.91), (.46, 2.91, 3.06)):
            m.box(-half, half, -half, half, h0, h1, "marble", bottom=True)
        for k in range(4):
            with m.at(0, 0, 0, k * math.pi / 2):
                m.box(.54, .556, -.345, .345, 2.15, 2.56, "marble")
                for sign in (-1, 1):
                    m.box(.556, .569, sign * .315 - .009, sign * .315 + .009, 2.17, 2.54, "marble")
                for top in (2.185, 2.54):
                    m.box(.556, .569, -.315, .315, top - .016, top, "marble")
                with m.at(.58, 0, 1.82):
                    ring = Side(m, (0, -.2), (0, .2))
                    ring.ring(.2, 0, .166, .123, .029, "marble", 18)
        figures.put("poet", 0, 0, 3.06, 0.0, 2.95, "marble", 900, 1.02)
        for k, (kind, tall, shift) in enumerate((("drama", 1.66, .18), ("tablet", 1.58, -.05),
                                                ("scroll", 1.6, .11), ("lyre", 1.66, -.17))):
            turn = math.pi / 4 + k * math.pi / 2
            figures.put(kind, 1.20 * math.cos(turn), 1.20 * math.sin(turn), 1.075, turn + shift, tall, "marble", 520, 1.04)
        fence(m)
