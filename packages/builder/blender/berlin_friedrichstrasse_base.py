"""The stone ground floor of Friedrichstraße below the two glazed walls: piers, four tall windows to a bay, and a ledge."""
import math

from berlin_friedrichstrasse_plan import PLAN
from station_kit import Kit

GROUND = -7.2
# The top below the north wall, the south wall and the two ends, and how far the stone and the piers stand out.
TOP, STONE, PIER = (-0.5, -1.4, -1.0), 0.62, 0.16
SIDE, POST, SILL, HEAD = 1.25, 0.42, -6.85, 1.65
# The end along the street, as the city's map has it: past the hall, below the tracks.
STREET = [(64.2, 5.6), (66.5, 10.6), (77.3, 33.8), (79.5, 38.6), (75.1, 40.4)]


def build_base(kit: Kit) -> None:
    frames = PLAN["frames"]
    corners = {}
    for side, k in ((0, 0), (1, 2)):
        line = [f[k] for f in frames]
        for a, b in zip(line, line[1:]):
            bay(kit, a, b, TOP[side], STONE)
        for name, a, b, s in (("west", line[0], line[1], 0.0), ("east", line[-2], line[-1], math.dist(line[-2], line[-1]))):
            corners[name, side] = wall(a, b)[0](s, STONE, 0.0)[:2]
    for line in ([corners["west", 0], corners["west", 1]], [corners["east", 0], *STREET, corners["east", 1]]):
        for a, b in zip(line, line[1:]):
            n = max(1, round(math.dist(a, b) / 8.4))
            points = [tuple(p + (q - p) * i / n for p, q in zip(a, b)) for i in range(n + 1)]
            for c, d in zip(points, points[1:]):
                bay(kit, c, d, TOP[2], 0.0)


def wall(a, b):
    """Places on the wall from `a` to `b`: metres along it, metres out of it, height."""
    length = math.dist(a, b)
    along = ((b[0] - a[0]) / length, (b[1] - a[1]) / length)
    # Out is away from the middle of the halls.
    turn = 1 if (a[0] + b[0]) / 2 * -along[1] + ((a[1] + b[1]) / 2 - 25.0) * along[0] > 0 else -1
    out = (-along[1] * turn, along[0] * turn)
    return (lambda s, d, h: (a[0] + along[0] * s + out[0] * d, a[1] + along[1] * s + out[1] * d, h)), out, along


def bay(kit: Kit, a, b, top: float, deep: float) -> None:
    place, out, along = wall(a, b)
    length, stone = math.dist(a, b), kit["stone"]
    windows = 4 if length > 7 else 2 if length > 4.6 else 0
    head = top - HEAD
    front = (*out, 0)

    def flat(s0: float, s1: float, h0: float, h1: float, d: float = deep) -> None:
        stone.face([place(s0, d, h0), place(s1, d, h0), place(s1, d, h1), place(s0, d, h1)], uv=[(s0 / 3, h0 / 3), (s1 / 3, h0 / 3), (s1 / 3, h1 / 3), (s0 / 3, h1 / 3)], toward=front)

    def cheek(s: float, h0: float, h1: float, d0: float, d1: float, way: int) -> None:
        stone.face([place(s, d0, h0), place(s, d1, h0), place(s, d1, h1), place(s, d0, h1)], toward=(along[0] * way, along[1] * way, 0))

    def ledge(s0: float, s1: float, h: float, d0: float, d1: float, way: int) -> None:
        stone.face([place(s0, d0, h), place(s1, d0, h), place(s1, d1, h), place(s0, d1, h)], toward=(0, 0, way))

    flat(0, length, head, top)
    flat(0, length, GROUND, SILL)
    ledge(0, length, top, 0.0, deep, 1)
    if not windows:
        flat(0, length, SILL, head)
        return
    wide = (length - 2 * SIDE - (windows - 1) * POST) / windows
    flat(0, SIDE, SILL, head)
    flat(length - SIDE, length, SILL, head)
    for i in range(windows):
        s0, back = SIDE + i * (wide + POST), deep - 0.2
        s1 = s0 + wide
        if i:
            flat(s0 - POST, s0, SILL, head)
        cheek(s0, SILL, head, back, deep, 1)
        cheek(s1, SILL, head, back, deep, -1)
        ledge(s0, s1, head, back, deep, -1)
        ledge(s0, s1, SILL, back, deep, 1)
        kit["basewindow"].face([place(s0, back, SILL), place(s1, back, SILL), place(s1, back, head), place(s0, back, head)],
                               uv=[(i / 4, 0), ((i + 1) / 4, 0), ((i + 1) / 4, 1), (i / 4, 1)], toward=front)
    # Half a pier at either end of the bay.
    for s0, s1, way in ((0.0, 0.55, 1), (length - 0.55, length, -1)):
        flat(s0, s1, GROUND, top - 0.12, deep + PIER)
        cheek(s1 if way > 0 else s0, GROUND, top - 0.12, deep, deep + PIER, way)
        ledge(s0, s1, top - 0.12, deep, deep + PIER, 1)
