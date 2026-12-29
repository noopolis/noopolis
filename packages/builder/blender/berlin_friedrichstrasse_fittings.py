"""What stands and hangs in the hall of Friedrichstraße: masts, signs, clocks, lamps and banners."""
import numpy as np

from berlin_friedrichstrasse_plan import PLAN, PLATFORMS
from station_fittings import NIGHT_WHITE, bell_lamp, bench, lift, show_case, waste
from station_kit import Kit
from station_platforms import FLOOR
from station_signs import NAVY, letters, painted, painted_box, sign, warning

INKBLUE, GREY, TEAL, PALE = "101c4a", "8b9094", "7fa9ad", "c9d6d6"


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


PLATFORMS_BY_SOUTH = sorted(PLATFORMS, key=lambda p: -p.edge(0, 0.0))


def clock_post(kit: Kit, u: float, v: float) -> None:
    """The post with two boards and a clock: the running clock and screens hang on it."""
    kit["mast"].tube((u, v, FLOOR), (u, v, 4.05), 0.13, 12)
    kit["mast"].box(u - 0.04, u + 0.04, v - 2.2, v + 2.2, 3.91, 3.99)
    painted_box(kit, GREY, u - 0.2, u + 0.2, v - 0.2, v + 0.2, 3.55, 3.95)
    painted_box(kit, GREY, u - 0.16, u + 0.16, v - 0.17, v + 0.17, 2.95, 3.35)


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
                bell_lamp(kit, u, v, h, 10.4)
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
