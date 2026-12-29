"""The ground floor of Alexanderplatz under the glass walls: dark piers, a band of pale stone, tall windows and the brick arches of the entrances."""
import math

from berlin_alexanderplatz_plan import MIDDLE, NORTH_END, PLAN, RIBS, SOUTH_END
from station_kit import Kit
from station_signs import NARROW

GROUND = PLAN["ground"]
# Metres from the middle of the hall to the stone on either side, and the heights of its parts.
FRONT = {-1: 19.8, 1: 20.6}
TOP, BAND, HEAD, SILL = -0.25, -0.75, -2.15, GROUND + 0.3
PIER = 0.55
# The bays with an entrance: the mapped doors.
DOORS = {-1: (-55.2, 0.9, 53.4), 1: (-55.5, -0.4, 51.1)}


def build_base(kit: Kit) -> None:
    cuts = [NORTH_END, *RIBS, SOUTH_END]
    for side in (-1, 1):
        for a, b in zip(cuts, cuts[1:]):
            parts = 1 if b - a < 10 else 2
            for k in range(parts):
                c, d = a + (b - a) * k / parts, a + (b - a) * (k + 1) / parts
                door = any(c <= at < d for at in DOORS[side])
                bay(kit, lambda s, out, h, c=c, side=side: (c + s, MIDDLE + side * (FRONT[side] + out), h), (0, side, 0), d - c, door)
        v0, v1 = sorted((MIDDLE + side * 18.9, MIDDLE + side * (FRONT[side] + 0.12)))
        kit["base"].face([(NORTH_END, v0, TOP), (SOUTH_END, v0, TOP), (SOUTH_END, v1, TOP), (NORTH_END, v1, TOP)], toward=(0, 0, 1))
    for u, d in ((NORTH_END, -1), (SOUTH_END, 1)):
        v0, v1 = MIDDLE - FRONT[-1], MIDDLE + FRONT[1]
        kit["base"].face([(u, v0, GROUND), (u, v1, GROUND), (u, v1, -0.4), (u, v0, -0.4)], uv=[(v0 / 3, GROUND / 3), (v1 / 3, GROUND / 3), (v1 / 3, 0), (v0 / 3, 0)], toward=(d, 0, 0))
    name(kit)


def bay(kit: Kit, place, front, length: float, door: bool) -> None:
    def flat(key: str, s0, s1, h0, h1, out=0.0) -> None:
        kit[key].face([place(s0, out, h0), place(s1, out, h0), place(s1, out, h1), place(s0, out, h1)], uv=[(s0 / 3, h0 / 3), (s1 / 3, h0 / 3), (s1 / 3, h1 / 3), (s0 / 3, h1 / 3)], toward=front)

    def cheek(key: str, s, way, h0, h1, d0, d1) -> None:
        kit[key].face([place(s, d0, h0), place(s, d1, h0), place(s, d1, h1), place(s, d0, h1)], toward=(way, 0, 0))

    flat("darkstone", 0, length, BAND, TOP, 0.12)
    kit["darkstone"].face([place(0, 0, BAND), place(length, 0, BAND), place(length, 0.12, BAND), place(0, 0.12, BAND)], toward=(0, 0, -1))
    # Half a dark pier at either end.
    for s0, s1, way in ((0.0, PIER, 1), (length - PIER, length, -1)):
        flat("darkstone", s0, s1, GROUND, BAND, 0.12)
        cheek("darkstone", s1 if way > 0 else s0, way, GROUND, BAND, 0.0, 0.12)
    if door:
        entrance(kit, place, front, length)
        return
    flat("base", PIER, length - PIER, HEAD, BAND)
    flat("panel_grey", PIER, length - PIER, GROUND, SILL)
    kit["shopwindow"].face([place(PIER, 0, SILL), place(length - PIER, 0, SILL), place(length - PIER, 0, HEAD), place(PIER, 0, HEAD)],
                           uv=[(0, 0), (1, 0), (1, 1), (0, 1)], toward=front)


def entrance(kit: Kit, place, front, length: float) -> None:
    """A flat arch of yellow brick, a deep porch behind it and a lit row of doors."""
    middle, half, spring, rise = length / 2, length / 2 - 1.1, -4.3, 2.0
    top = lambda s: spring + rise * math.sqrt(max(0.0, 1.0 - ((s - middle) / half) ** 2))
    n, deep = 20, -4.5
    cuts = [middle - half + 2 * half * k / n for k in range(n + 1)]
    brick = kit["brick"]
    uv = lambda points: [(s / 1.5, h / 1.5) for s, h in points]
    for s0, s1 in zip(cuts, cuts[1:]):
        ring = [(s0, top(s0)), (s1, top(s1)), (s1, BAND), (s0, BAND)]
        brick.face([place(s, 0, h) for s, h in ring], uv=uv(ring), toward=front)
        kit["base"].face([place(s0, 0, top(s0)), place(s1, 0, top(s1)), place(s1, deep, top(s1)), place(s0, deep, top(s0))], toward=(0, 0, -1))
        ring = [(s0, GROUND), (s1, GROUND), (s1, top(s1)), (s0, top(s0))]
        kit["porch"].face([place(s, deep, h) for s, h in ring], uv=[((s - middle + half) / (2 * half), (h - GROUND) / 5.0) for s, h in ring], toward=front)
    for s0, s1, edge, way in ((PIER, middle - half, middle - half, 1), (middle + half, length - PIER, middle + half, -1)):
        ring = [(s0, GROUND), (s1, GROUND), (s1, BAND), (s0, BAND)]
        brick.face([place(s, 0, h) for s, h in ring], uv=uv(ring), toward=front)
        brick.face([place(edge, 0, GROUND), place(edge, deep, GROUND), place(edge, deep, spring), place(edge, 0, spring)],
                   uv=uv([(0, GROUND), (deep, GROUND), (deep, spring), (0, spring)]), toward=(way, 0, 0))
    kit["base"].face([place(middle - half, 0, GROUND + 0.02), place(middle + half, 0, GROUND + 0.02), place(middle + half, deep, GROUND + 0.02), place(middle - half, deep, GROUND + 0.02)], toward=(0, 0, 1))


def name(kit: Kit) -> None:
    """The station's name in red letters on the wall towards the square."""
    text, height, u, v = "ALEXANDERPLATZ", 1.5, 86.0, MIDDLE - FRONT[-1] - 0.05
    faces = kit.letters[text]
    xs = [p[0] for f in faces for p in f]
    middle = (min(xs) + max(xs)) / 2
    for f in faces:
        kit["red"].face([(u - (x - middle) * height * NARROW * 1.15, v, 0.75 + (y - 0.5) * height) for x, y in f], toward=(0, -1, 0))
    kit["mast"].box(u - 7.5, u + 7.5, v + 0.05, v + 0.12, 0.0, 0.1)
