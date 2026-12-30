"""The marble monument before the theatre's stairs: a poet on his base, four seated figures round it, steps and an iron fence.

Heights and rings are read from laser heights of the city, the rest from photographs.
"""
import math
from masonry_figures import Figures
from masonry_mesh import Masonry

PLACE = 54.5, -0.6  # Its middle in the theatre's frame.
STEPS = (3.08, .28), (2.86, .44), (2.64, .60), (2.42, .76), (2.20, .92), (1.98, 1.075)
KERB, FENCE, PANELS = 5., 4.68, 24


def fence(m: Masonry) -> None:
    """One cut panel between each pair of turned posts. Both sides see the same pierced iron."""
    radius = FENCE * math.cos(math.pi / PANELS)
    half = FENCE * math.sin(math.pi / PANELS)
    for k in range(PANELS):
        with m.at(0, 0, 0, (k + .5) * math.tau / PANELS):
            with m.at(radius, -half, 0):
                m.lathe([(.046, .17), (.03, .205), (.051, .225), (.025, .27), (.027, .98),
                         (.049, 1.018), (.028, 1.078), (.028, 1.151), (0., 1.151)], 6, "bronze")
            for h0, h1 in ((.312, .335), (.959, .982), (1.103, 1.153)):
                m.box(radius - .023, radius + .023, -half, half, h0, h1, "bronze", bottom=True)
            panel = [(radius, -half, .313), (radius, half, .313), (radius, half, 1.104), (radius, -half, 1.104)]
            m.face(panel, "grille")
            m.face(panel[::-1], "grille")


def spout(m: Masonry) -> None:
    """Boss, arched brow and muzzle, with a tiny inset bore above the bowl."""
    with m.at(.58, 0., 1.824):
        rim = [(.176, 0.), (.173, .022), (.154, .037), (.146, .029), (.12, .066), (.069, .096), (0., .112)]
        for (r, x), (s, u) in zip(rim, rim[1:]):
            for k in range(20):
                a, b = k * math.pi / 10, (k + 1) * math.pi / 10
                edge = [(x, r * math.cos(t), r * math.sin(t)) for t in (a, b)]
                edge += [(u, s * math.cos(t), s * math.sin(t)) for t in ((b, a) if s else (0.,))]
                m.face(edge, "mask")
        m.face([(.108, .018 * math.cos(k * math.pi / 6), -.05 + .016 * math.sin(k * math.pi / 6))
                for k in range(12)], "dark")


def build_monument(m: Masonry, figures: Figures) -> None:
    with m.at(*PLACE, 0):
        m.lathe([(KERB, 0.0), (KERB, 0.17), (4.35, 0.17), (4.35, 0.12), (STEPS[0][0], 0.12)], 40, "step")
        low = 0.12
        for k, (radius, top) in enumerate(STEPS):
            inner = STEPS[k + 1][0] if k + 1 < len(STEPS) else 0.4
            m.lathe([(radius - .025, low), (radius - .025, low + .016), (radius, low + .027),
                     (radius, top - .015), (radius - .018, top), (inner - .025, top)], 8, "veined", math.pi / 8)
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
                m.box(.54, .549, -.345, .345, 2.15, 2.56, "marble")
                m.face([(.55, y, h) for y, h in ((-.315, 2.18), (.315, 2.18), (.315, 2.53), (-.315, 2.53))], "tablet")
                for sign in (-1, 1):
                    m.box(.549, .564, sign * .315 - .009, sign * .315 + .009, 2.17, 2.54, "marble")
                for top in (2.185, 2.54):
                    m.box(.549, .564, -.315, .315, top - .016, top, "marble")
                spout(m)
        figures.put("poet", 0, 0, 3.06, 0.0, 2.95, "marble", 900, 1.02)
        for k, (kind, tall, shift) in enumerate((("drama", 1.66, .18), ("tablet", 1.58, -.05),
                                                ("scroll", 1.6, .11), ("lyre", 1.66, -.17))):
            turn = math.pi / 4 + k * math.pi / 2
            figures.put(kind, 1.20 * math.cos(turn), 1.20 * math.sin(turn), 1.075, turn + shift, tall, "marble", 520, 1.04)
        fence(m)
