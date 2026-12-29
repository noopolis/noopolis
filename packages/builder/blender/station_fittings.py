"""Lifts, seats, bins, show cases and lamps that the baked station halls share."""
import math

from station_kit import Kit
from station_platforms import FLOOR
from station_signs import letters, painted

# The lamps after dark, which the eye takes for white.
NIGHT_WHITE = (1.0, 0.955, 0.88)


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


def bell_lamp(kit: Kit, u: float, v: float, h: float, top: float) -> None:
    """A bell lamp that hangs from `top`; its light leaves at `h`."""
    kit["iron"].tube((u, v, h + 0.1), (u, v, top), 0.012, 4)
    for (r0, h0), (r1, h1) in zip(((0.05, 0.34), (0.09, 0.2), (0.2, 0.08)), ((0.09, 0.2), (0.2, 0.08), (0.24, 0.0))):
        for k in range(10):
            a, b = math.tau * k / 10, math.tau * (k + 1) / 10
            ring = lambda r, t, z: (u + math.cos(t) * r, v + math.sin(t) * r, h + z)
            kit["iron"].face([ring(r0, a, h0), ring(r0, b, h0), ring(r1, b, h1), ring(r1, a, h1)], toward=(math.cos(a), math.sin(a), 0.4))
    kit["lamp"].polygon([[(u + math.cos(math.tau * k / 10) * 0.19, v + math.sin(math.tau * k / 10) * 0.19) for k in range(10)]], h + 0.03, up=False)
