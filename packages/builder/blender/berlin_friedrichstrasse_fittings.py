"""What stands and hangs in the hall of Friedrichstraße: masts, signs, clocks, lifts, benches, bins, lamps and banners."""
import math
import numpy as np

from berlin_friedrichstrasse_hall import painted
from berlin_friedrichstrasse_plan import FLOOR, PLAN, PLATFORMS, Kit

# The railway's lettering is narrower than ours.
NARROW = 0.72
NAVY, INKBLUE, WHITE, GREY, TEAL, PALE = "15245c", "101c4a", "e8eaec", "8b9094", "7fa9ad", "c9d6d6"


def letters(kit: Kit, text: str, at, height: float, face, key: str = "signwhite", align: float = 0.5) -> None:
    """A line of lettering centred on `at`, read by someone who looks against `face` (a level direction)."""
    polygons = PLAN["letters"][text]
    xs = [p[0] for f in polygons for p in f]
    shift = min(xs) + (max(xs) - min(xs)) * align
    right = (face[1], -face[0])  # Seen from the front, the reader's right hand.
    for f in polygons:
        points = [(at[0] + right[0] * (x - shift) * height * NARROW, at[1] + right[1] * (x - shift) * height * NARROW, at[2] + (y - 0.5) * height) for x, y in f]
        kit[key].face(points, toward=(*face, 0))


def painted_box(kit: Kit, paint: str, u0, u1, v0, v1, h0, h1) -> None:
    c = ((u0 + u1) / 2, (v0 + v1) / 2, (h0 + h1) / 2)
    for axis in range(3):
        for side in (0, 1):
            lo, hi = [u0, v0, h0], [u1, v1, h1]
            lo[axis] = hi[axis] = (hi if side else lo)[axis]
            a, b = [k for k in range(3) if k != axis]
            corner = lambda i, j: tuple((hi if i else lo)[k] if k == a else (hi if j else lo)[k] if k == b else lo[k] for k in range(3))
            quad = [corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1)]
            (kit["signblue"].face if paint == NAVY else lambda *a, **k: painted(kit, paint, *a, **k))(quad, toward=np.subtract(np.mean(quad, axis=0), c))


def sign(kit: Kit, u, v0, v1, h0, h1, lines, thick: float = 0.07) -> None:
    """A blue board across the platform, lettered on both sides; `lines` are (text, part of the way across, part up, height)."""
    painted_box(kit, NAVY, u - thick, u + thick, v0, v1, h0, h1)
    for face in (1, -1):
        for text, across, high, height in lines:
            v = (v1 + (v0 - v1) * across) if face > 0 else (v0 + (v1 - v0) * across)
            letters(kit, text, (u + face * (thick + 0.006), v, h0 + (h1 - h0) * high), height, (face, 0), align=0.0)
        kit["signwhite"].face([(u + face * (thick + 0.004), v0 + 0.04, h1 - 0.035), (u + face * (thick + 0.004), v1 - 0.04, h1 - 0.035),
                               (u + face * (thick + 0.004), v1 - 0.04, h1 - 0.015), (u + face * (thick + 0.004), v0 + 0.04, h1 - 0.015)], toward=(face, 0, 0))


def name_board(kit: Kit, u: float, v: float, h0: float, h1: float, wide: float) -> None:
    painted_box(kit, NAVY, u - wide / 2, u + wide / 2, v - 0.09, v + 0.09, h0, h1)
    for face in (1, -1):
        letters(kit, "Berlin Friedrichstraße", (u, v + face * 0.1, (h0 + h1) / 2 - 0.01), min((h1 - h0) * 0.58, wide / 11.2), (0, face))


def build_islands(kit: Kit) -> None:
    numbers = (("4", "D", "3"), ("2", "C", "1"))
    for island, (north, zone, south) in zip(PLAN["islands"], numbers):
        for u, v in island["masts"]:
            kit["mast"].tube((u, v, FLOOR), (u, v, 9.6), 0.16, 12)
            kit["mast"].tube((u - 0.1, v + 0.42, FLOOR), (u - 0.1, v + 0.42, 9.2), 0.07)
            warning(kit, u, v, 3.0)
        for u, v, top in island["posts"]:
            kit["mast"].tube((u, v, FLOOR), (u, v, top), 0.08)
        frame = island["frame"]
        u, (v0, v1) = frame["u"], frame["board"]
        for v in (v0, v1):
            kit["inox"].box(u - 0.07, u + 0.07, v - 0.07, v + 0.07, FLOOR, 3.94)
        kit["inox"].box(u - 0.09, u + 0.09, v0 - 0.07, v1 + 0.07, 3.8, 3.94)
        kit["tube"].box(u - 0.2, u - 0.12, v0 + 0.3, v1 - 0.3, 3.86, 3.92)
        kit["tube"].box(u + 0.12, u + 0.2, v0 + 0.3, v1 - 0.3, 3.86, 3.92)
        sign(kit, u, v0 + 0.08, v1 - 0.08, 3.09, 3.79, (("Ausgang", 0.05, 0.62, 0.19), ("Georgenstraße", 0.05, 0.24, 0.15), ("S", 0.72, 0.62, 0.2), ("U", 0.84, 0.62, 0.2), ("Unter den Linden", 0.55, 0.24, 0.11)))
        for (a, b), number in zip(frame["sides"], (north, south)):
            sign(kit, u, a, b, 3.15, 3.7, ((number, 0.12, 0.5, 0.42), (zone, 0.62, 0.5, 0.42)) if b - a > 0.8 else ((number, 0.3, 0.5, 0.36),))
        clock_post(kit, *island["clock"])
        lift(kit, *island["lift"])
    u, v = PLAN["islands"][0]["name"]
    kit["mast"].tube((u, v, FLOOR), (u, v, 3.5), 0.1, 12)
    name_board(kit, u + 0.1, v - 0.2, 2.98, 3.42, 3.0)
    # The smaller boards of platforms 2 and 1, on two posts each.
    for at in (-23.3, 33.0):
        side = PLATFORMS_BY_SOUTH[0]
        v = (side.edge(0, at) + side.edge(1, at)) / 2 + 2.6
        name_board(kit, at, v, 2.45, 2.9, 2.6)
        for d in (-1.1, 1.1):
            kit["mast"].tube((at + d, v, FLOOR), (at + d, v, 2.9), 0.04)


def warning(kit: Kit, u: float, v: float, h: float) -> None:
    """The yellow triangle on a mast that warns of the wire, to both ends of the platform."""
    for face in (-1, 1):
        for key, half, out in (("15181b", 0.21, 0.175), ("e3b21c", 0.165, 0.18)):
            painted(kit, key, [(u + face * out, v - half, h + 0.21 - half * 0.72), (u + face * out, v + half, h + 0.21 - half * 0.72), (u + face * out, v, h + 0.21 + half)], toward=(face, 0, 0))


PLATFORMS_BY_SOUTH = sorted(PLATFORMS, key=lambda p: -p.edge(0, 0.0))


def clock_post(kit: Kit, u: float, v: float) -> None:
    """The post with two boards and a clock: the running clock and screens hang on it."""
    kit["mast"].tube((u, v, FLOOR), (u, v, 4.05), 0.13, 12)
    kit["mast"].box(u - 0.04, u + 0.04, v - 2.2, v + 2.2, 3.91, 3.99)
    painted_box(kit, GREY, u - 0.2, u + 0.2, v - 0.2, v + 0.2, 3.55, 3.95)
    painted_box(kit, GREY, u - 0.16, u + 0.16, v - 0.17, v + 0.17, 2.95, 3.35)


def lift(kit: Kit, u0: float, u1: float, v0: float, v1: float) -> None:
    kit["liftglass"].box(u0 + 0.05, u1 - 0.05, v0 + 0.05, v1 - 0.05, FLOOR, 3.14, bottom=False)
    for u in (u0 + 0.06, (u0 + u1) / 2, u1 - 0.06):
        for v in (v0 + 0.06, (v0 + v1) / 2, v1 - 0.06):
            if (u, v) != ((u0 + u1) / 2, (v0 + v1) / 2):
                kit["iron"].box(u - 0.05, u + 0.05, v - 0.05, v + 0.05, FLOOR, 3.14)
    kit["iron"].box(u0, u1, v0, v1, 3.14, 3.78)
    kit["inox"].box(u0 + 0.1, u1 - 0.1, v0 + 0.1, v1 - 0.1, FLOOR, FLOOR + 0.12)
    kit["tube"].box(u0 + 0.4, u1 - 0.4, v0 + 0.6, v1 - 0.6, 3.08, 3.12)
    # The two steel door leaves with their panes at either end, and the sign over them.
    for u in (u0 - 0.01, u1 - 0.02):
        for side in (0, 1):
            a, b = ((v0 + v1) / 2 - 1.0, (v0 + v1) / 2) if not side else ((v0 + v1) / 2, (v0 + v1) / 2 + 1.0)
            for c, d, low, high in ((a, a + 0.14, FLOOR, 2.95), (b - 0.14, b, FLOOR, 2.95), (a, b, 2.82, 2.95), (a, b, FLOOR, FLOOR + 0.3)):
                kit["inox"].box(u, u + 0.03, c, d, low, high)
    letters(kit, "Ausgang", ((u0 + u1) / 2, v0 - 0.01, 3.46), 0.2, (0, -1))
    letters(kit, "Ausgang", ((u0 + u1) / 2, v1 + 0.01, 3.46), 0.2, (0, 1))


def bench(kit: Kit, u: float, v: float) -> None:
    """Four wire seats back to back with four more."""
    kit["inox"].box(u - 1.2, u + 1.2, v - 0.04, v + 0.04, FLOOR + 0.3, FLOOR + 0.36)
    for d in (-0.9, 0.9):
        kit["inox"].box(u + d - 0.03, u + d + 0.03, v - 0.22, v + 0.22, FLOOR, FLOOR + 0.04)
        kit["inox"].box(u + d - 0.03, u + d + 0.03, v - 0.03, v + 0.03, FLOOR, FLOOR + 0.36)
    for k in range(4):
        a = u - 1.2 + k * 0.61
        for side in (-1, 1):
            q = lambda s, h: (v + side * s, FLOOR + h)
            line = [q(0.5, 0.42), q(0.42, 0.45), q(0.12, 0.41), q(0.05, 0.62), q(0.02, 0.86)]
            for (v0, h0), (v1, h1) in zip(line, line[1:]):
                kit["seat"].face([(a, v0, h0), (a + 0.55, v0, h0), (a + 0.55, v1, h1), (a, v1, h1)], toward=(0, side, 1.5))


def waste(kit: Kit, u: float, v: float) -> None:
    """The long steel bin with rounded ends and three openings."""
    n, long, wide = 20, 0.42, 0.28
    ring = [(u + math.copysign(long, math.cos(a)) + math.cos(a) * wide, v + math.sin(a) * wide) for a in (math.tau * k / n for k in range(n))]
    for (a, b), (c, d) in zip(ring, ring[1:] + ring[:1]):
        kit["inox"].face([(a, b, FLOOR + 0.04), (c, d, FLOOR + 0.04), (c, d, FLOOR + 1.0), (a, b, FLOOR + 1.0)], toward=(a + c - 2 * u, b + d - 2 * v, 0))
    kit["inox"].polygon([ring], FLOOR + 1.0)
    for side in (-1, 1):
        for d in (-0.42, 0.0, 0.42):
            painted(kit, "15181b", [(u + d - 0.13, v + side * (wide + 0.004), FLOOR + 0.72), (u + d + 0.13, v + side * (wide + 0.004), FLOOR + 0.72),
                                    (u + d + 0.13, v + side * (wide + 0.004), FLOOR + 0.84), (u + d - 0.13, v + side * (wide + 0.004), FLOOR + 0.84)], toward=(0, side, 0))


def show_case(kit: Kit, u: float, v: float) -> None:
    """A lit case on two feet with a picture of the city's own in it."""
    kit["inox"].box(u - 0.68, u + 0.68, v - 0.11, v + 0.11, FLOOR + 0.28, FLOOR + 1.98)
    for d in (-0.55, 0.55):
        kit["inox"].box(u + d - 0.05, u + d + 0.05, v - 0.09, v + 0.09, FLOOR, FLOOR + 0.28)
    for side in (-1, 1):
        w = v + side * 0.114
        kit["panel"].face([(u - 0.6, w, FLOOR + 0.36), (u + 0.6, w, FLOOR + 0.36), (u + 0.6, w, FLOOR + 1.9), (u - 0.6, w, FLOOR + 1.9)], toward=(0, side, 0))
        w += side * 0.004
        for h, height in ((1.62, 0.13), (1.4, 0.075)):
            letters(kit, "Willkommen in Berlin" if h > 1.5 else "Eine Stadt am Wasser", (u, w, FLOOR + h), height, (0, side), key="signink")


def build_furniture(kit: Kit) -> None:
    south, middle = PLATFORMS_BY_SOUTH[0], PLATFORMS_BY_SOUTH[1]
    axis = lambda p, u: (p.edge(0, u) + p.edge(1, u)) / 2
    for p, benches, bins, cases in ((middle, (-46.0, -33.6, 6.6, 40.0), (0.9, -36.0, 44.6), (-37.5, 9.8)), (south, (-37.0, -30.0, 2.6, 24.0, 40.0), (-3.6, -27.4, 21.0), (-34.4, 28.0))):
        for u in benches:
            bench(kit, u, axis(p, u))
        for u in bins:
            waste(kit, u, axis(p, u) + 0.3)
        for u in cases:
            show_case(kit, u, axis(p, u))


# The lamps after dark, which the eye takes for white.
NIGHT_WHITE = (1.0, 0.955, 0.88)


def build_lamps(kit: Kit, day: list[dict], night: list[dict]) -> None:
    """Bell lamps on the long pipes under the roof, over the middle of each platform's two halves. After dark their
    white light, and what the bells let out upwards, is all that the roof, its beams and the columns get."""
    frames = PLAN["frames"]
    for p in PLATFORMS:
        island = p is PLATFORMS_BY_SOUTH[-1]
        for i in range(1, len(frames) - 1):
            u = frames[i][1][0] + 4.2
            for side in (0, 1):
                v, h = p.edge(side, u, 2.6), 7.7
                if island and i % 2:
                    continue
                kit["iron"].tube((u, v, h + 0.1), (u, v, 10.4), 0.012, 4)
                for (r0, h0), (r1, h1) in zip(((0.05, 0.34), (0.09, 0.2), (0.2, 0.08)), ((0.09, 0.2), (0.2, 0.08), (0.24, 0.0))):
                    for k in range(10):
                        a, b = math.tau * k / 10, math.tau * (k + 1) / 10
                        ring = lambda r, t, z: (u + math.cos(t) * r, v + math.sin(t) * r, h + z)
                        kit["iron"].face([ring(r0, a, h0), ring(r0, b, h0), ring(r1, b, h1), ring(r1, a, h1)], toward=(math.cos(a), math.sin(a), 0.4))
                kit["lamp"].polygon([[(u + math.cos(math.tau * k / 10) * 0.19, v + math.sin(math.tau * k / 10) * 0.19) for k in range(10)]], h + 0.03, up=False)
                down = {"type": "AREA", "pos": (u, -v, h - 0.02), "energy": 340.0, "sx": 0.4, "sy": 0.4}
                day.append({**down, "color": (1.0, 0.91, 0.78)})
                night.append({**down, "color": NIGHT_WHITE})
                night.append({"type": "POINT", "pos": (u, -v, h + 0.5), "energy": 190.0, "color": NIGHT_WHITE, "radius": 0.15})


def build_banners(kit: Kit) -> None:
    """Plain cloths between the columns of the two halls, with a greeting of the city."""
    row = [f[1] for f in PLAN["frames"]]
    at = lambda u: float(np.interp(u, [c[0] for c in row], [c[1] for c in row]))
    for u0, u1, h0, h1, paint in ((-5.6, -2.7, 3.9, 6.0, TEAL), (-5.4, 1.6, 6.4, 8.2, PALE), (-39.0, -32.4, 6.4, 8.2, INKBLUE), (3.2, 4.4, 3.8, 6.6, TEAL)):
        v = at((u0 + u1) / 2)
        slope = at(u1) - at(u0)
        for side in (-1, 1):
            w = lambda u: v + slope * ((u - u0) / (u1 - u0) - 0.5) + side * 0.02
            painted(kit, paint, [(u0, w(u0), h0), (u1, w(u1), h0), (u1, w(u1), h1), (u0, w(u0), h1)], toward=(0, side, 0))
            if u1 - u0 > 6:
                letters(kit, "Willkommen in Berlin" if paint == PALE else "Museumsinsel zu Fuß", ((u0 + u1) / 2, w((u0 + u1) / 2) + side * 0.03, (h0 + h1) / 2), 0.66, (0, side), key="signink" if paint == PALE else "clothwhite")
