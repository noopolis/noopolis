"""Platforms with their edges and stairs, and the tracks beside them, of the baked station halls."""
import math
import numpy as np

from station_kit import Kit, Platform

FLOOR = 0.788  # The mapped platforms lie at 0.77 m; the model's paving covers them.
BED = -0.085


def build_platforms(kit: Kit, platforms: list[Platform]) -> None:
    for p in platforms:
        us = p.steps()
        for side in (0, 1):
            out = 1 if side else -1
            for a, b in zip(us, us[1:]):
                e = lambda u, d: p.edge(side, u, d)
                # The outer metre: dark and pale blocks at the edge, a row of slabs, the dark band.
                kit["edge"].face([(a, e(a, 0), FLOOR), (b, e(b, 0), FLOOR), (b, e(b, 1.13), FLOOR), (a, e(a, 1.13), FLOOR)],
                                 uv=[(a / 4.5, 0), (b / 4.5, 0), (b / 4.5, 1), (a / 4.5, 1)], toward=(0, 0, 1))
                kit["slabs"].face([(a, e(a, 0), FLOOR - 0.17), (b, e(b, 0), FLOOR - 0.17), (b, e(b, 0), FLOOR), (a, e(a, 0), FLOOR)], toward=(0, out, 0))
                kit["concrete"].face([(a, e(a, 0), FLOOR - 0.17), (b, e(b, 0), FLOOR - 0.17), (b, e(b, 0.12), FLOOR - 0.17), (a, e(a, 0.12), FLOOR - 0.17)], toward=(0, 0, -1))
                kit["concrete"].face([(a, e(a, 0.12), BED - 0.1), (b, e(b, 0.12), BED - 0.1), (b, e(b, 0.12), FLOOR - 0.17), (a, e(a, 0.12), FLOOR - 0.17)], toward=(0, out, 0))
        inner = [(u, p.edge(0, u, 1.13)) for u in us] + [(u, p.edge(1, u, 1.13)) for u in reversed(us)]
        kit["slabs"].polygon([inner, *p.holes], FLOOR)
        for u, d in ((us[0], -1), (us[-1], 1)):
            kit["concrete"].face([(u, p.edge(0, u), BED), (u, p.edge(1, u), BED), (u, p.edge(1, u), FLOOR), (u, p.edge(0, u), FLOOR)], toward=(d, 0, 0))


def build_tracks(kit: Kit, lines, beds, hoods: dict[int, float], west: float, east: float) -> None:
    """`beds`: how far the bed reaches to either side of each track. `hoods`: where the hood over a conductor rail lies beside its track."""
    assert len(lines) == len(beds), f"{len(lines)} tracks run through the hall"
    for number, (line, (north, south)) in enumerate(zip(lines, beds)):
        pts = np.array(line, float)
        us = np.arange(max(west, pts[0, 0]), min(east, pts[-1, 0]), 2.4)
        vs = np.interp(us, pts[:, 0], pts[:, 1])
        slope = np.gradient(vs, us)
        run = np.concatenate([[0.0], np.cumsum(np.hypot(np.diff(us), np.diff(vs)))])
        n = np.stack([-slope, np.ones_like(slope)], 1) / np.hypot(1.0, slope)[:, None]
        at = lambda i, d, h: (us[i] + n[i, 0] * d, vs[i] + n[i, 1] * d, h)
        for i in range(len(us) - 1):
            strip = lambda key, d0, d1, h0, h1, toward: kit[key].face([at(i, d0, h0), at(i + 1, d0, h0), at(i + 1, d1, h1), at(i, d1, h1)],
                uv=[(run[i] / 2.4, (d0 + h0) / 2.4 + 0.5), (run[i + 1] / 2.4, (d0 + h0) / 2.4 + 0.5), (run[i + 1] / 2.4, (d1 + h1) / 2.4 + 0.5), (run[i] / 2.4, (d1 + h1) / 2.4 + 0.5)], toward=toward)
            strip("bed", -1.2, 1.2, BED, BED, (0, 0, 1))
            strip("concrete", north, -1.2, BED + 0.012, BED + 0.012, (0, 0, 1))
            strip("concrete", 1.2, south, BED + 0.012, BED + 0.012, (0, 0, 1))
            if number in hoods:
                d = hoods[number]
                strip("hood", d - 0.115, d + 0.115, 0.29, 0.29, (0, 0, 1))
                for side in (-1, 1):
                    strip("hood", d + side * 0.115, d + side * 0.115, 0.17, 0.29, (0, side, 0))
                    strip("iron", d + side * 0.05, d + side * 0.05, BED, 0.17, (0, side, 0))
            for g in (-0.754, 0.754):
                strip("railtop", g - 0.037, g + 0.037, 0.004, 0.004, (0, 0, 1))
                for d in (-1, 1):
                    strip("rail", g + d * 0.037, g + d * 0.037, -0.04, 0.004, (0, d, 0))
                    strip("rail", g + d * 0.075, g + d * 0.02, BED, -0.04, (0, d, 1))


STEP_H, STEP_RUN = 0.155, 0.31


def build_stairs(kit: Kit, platforms: list[Platform], lamps: list[dict], shaft=None, stair=None) -> None:
    """`shaft(kit, place, half, wide)` builds what stands in an opening that is no stair.
    `stair(kit, lamps, place, half, wide)` builds the stairs, else they fill the opening."""
    for p in platforms:
        for hole, opening in zip(p.holes, p.openings):
            if not opening:
                continue
            ring = np.array(hole, float)
            pairs = [(ring[i], ring[(i + 1) % len(ring)]) for i in range(len(ring))]
            a, b = max(pairs, key=lambda e: math.dist(*e))
            x = (b - a) / math.dist(a, b)
            x *= opening["entry"] * (1 if x[0] > 0 else -1)  # Towards the open end.
            y = np.array([-x[1], x[0]])
            along, across = (ring - ring.mean(0)) @ x, (ring - ring.mean(0)) @ y
            centre = ring.mean(0) + x * (along.max() + along.min()) / 2 + y * (across.max() + across.min()) / 2
            half, wide = (along.max() - along.min()) / 2, (across.max() - across.min()) / 2
            place = lambda s, t, h, c=centre, x=x, y=y: (*(c + x * s + y * t), h)
            surround(kit, place, half, wide, opening["kind"] == "stair")
            if opening["kind"] == "stair":
                (stair or flight)(kit, lamps, place, half, wide - 0.04)
            else:
                shaft(kit, place, half, wide)


def slab(kit: Kit, key: str, place, s0, s1, t0, t1, h0, h1) -> None:
    mid = np.array(place((s0 + s1) / 2, (t0 + t1) / 2, (h0 + h1) / 2))
    c = lambda s, t, h: place(s, t, h)
    for quad in ([c(s0, t0, h1), c(s1, t0, h1), c(s1, t1, h1), c(s0, t1, h1)], [c(s0, t0, h0), c(s1, t0, h0), c(s1, t1, h0), c(s0, t1, h0)],
                 [c(s0, t0, h0), c(s1, t0, h0), c(s1, t0, h1), c(s0, t0, h1)], [c(s0, t1, h0), c(s1, t1, h0), c(s1, t1, h1), c(s0, t1, h1)],
                 [c(s0, t0, h0), c(s0, t1, h0), c(s0, t1, h1), c(s0, t0, h1)], [c(s1, t0, h0), c(s1, t1, h0), c(s1, t1, h1), c(s1, t0, h1)]):
        kit[key].face(quad, toward=np.mean(quad, axis=0) - mid)


def surround(kit: Kit, place, half: float, wide: float, stair: bool) -> None:
    """Stone kerb, glass and stainless rails around an opening, its entry open."""
    if not stair:
        return
    h = FLOOR
    runs = [((half, -wide), (-half, -wide)), ((half, wide), (-half, wide)), ((-half, -wide), (-half, wide))]
    for (s0, t0), (s1, t1) in runs:
        length = math.hypot(s1 - s0, t1 - t0)
        lo, hi = (min(s0, s1), min(t0, t1)), (max(s0, s1), max(t0, t1))
        slab(kit, "concrete", place, lo[0] - 0.09, hi[0] + 0.09, lo[1] - 0.09, hi[1] + 0.09, h - 0.02, h + 0.1)
        for r, top in ((0.026, 1.02), (0.018, 0.9), (0.018, 0.16)):
            kit["inox"].tube(place(s0, t0, h + top), place(s1, t1, h + top), r)
        n = max(1, round(length / 1.45))
        for k in range(n + 1):
            f = k / n
            s, t = s0 + (s1 - s0) * f, t0 + (t1 - t0) * f
            slab(kit, "inox", place, s - 0.022, s + 0.022, t - 0.022, t + 0.022, h + 0.1, h + 1.0)
            if k < n:
                g = lambda q: (s0 + (s1 - s0) * (k + q) / n, t0 + (t1 - t0) * (k + q) / n)
                (p0, q0), (p1, q1) = g(0.03), g(0.97)
                kit["balustrade"].face([place(p0, q0, h + 0.18), place(p1, q1, h + 0.18), place(p1, q1, h + 0.88), place(p0, q0, h + 0.88)])


def flight(kit: Kit, lamps: list[dict], place, half: float, wide: float) -> None:
    """Two flights with a landing between, from the open end down to a lit passage under the closed one."""
    s, h, i = half - 0.05, FLOOR, 0
    sides = []
    while s > -half + STEP_RUN:
        run = 1.6 if i == 14 else STEP_RUN
        kit["tread"].face([place(s, -wide, h - STEP_H), place(s, wide, h - STEP_H), place(s, wide, h), place(s, -wide, h)], toward=np.subtract(place(-1, 0, 0), place(0, 0, 0)))
        h -= STEP_H
        end = max(-half, s - run)
        kit["tread"].face([place(end, -wide, h), place(s, -wide, h), place(s, wide, h), place(end, wide, h)], toward=(0, 0, 1))
        if h < FLOOR - STEP_H * 1.5 or i == 0:
            kit["nosing"].face([place(end + 0.055, -wide, h + 0.003), place(end + 0.005, -wide, h + 0.003), place(end + 0.005, wide, h + 0.003), place(end + 0.055, wide, h + 0.003)], toward=(0, 0, 1))
        sides.append((s, end, h))
        s, i = end, i + 1
    depth, back = h, -half - 5.0
    for t, d in ((-wide, 1), (wide, -1)):
        aim = np.subtract(place(0, d, 0), place(0, 0, 0))
        kit["well"].face([place(back, t, depth), place(half, t, depth), place(half, t, FLOOR - 0.02), place(back, t, FLOOR - 0.02)], toward=aim)
        # A rail and a line of light follow the steps.
        rail = [(half - 0.1, FLOOR + 0.9), (-half + 0.1, depth + 0.9)]
        kit["inox"].tube(place(rail[0][0], t + d * 0.09, rail[0][1]), place(rail[1][0], t + d * 0.09, rail[1][1]), 0.022)
        for k in range(1, max(2, round(half * 2 / 4.2)) + 1):
            f0 = (k - 0.72) / max(2, round(half * 2 / 4.2))
            f1 = f0 + 1.35 / (half * 2)
            q = lambda f: (half - 2 * half * f, FLOOR + (depth - FLOOR) * f + 1.7)
            (s0, h0), (s1, h1) = q(f0), q(f1)
            if h0 > FLOOR - 0.25:
                continue
            kit["tube"].face([place(s0, t + d * 0.02, h0), place(s1, t + d * 0.02, h1), place(s1, t + d * 0.02, h1 + 0.09), place(s0, t + d * 0.02, h0 + 0.09)], toward=aim)
            lamps.append({"type": "POINT", "pos": lamp_at(place((s0 + s1) / 2, t + d * 0.35, (h0 + h1) / 2)), "energy": 60.0, "color": (1.0, 0.74, 0.36), "radius": 0.12})
    # Below the closed end: the wall down to the passage, its ceiling, floor and far end.
    lintel = min(FLOOR - 0.5, depth + 2.7)
    aim = np.subtract(place(1, 0, 0), place(0, 0, 0))
    kit["well"].face([place(-half, -wide, lintel), place(-half, wide, lintel), place(-half, wide, FLOOR - 0.02), place(-half, -wide, FLOOR - 0.02)], toward=aim)
    kit["well"].face([place(-half, -wide, lintel), place(-half, wide, lintel), place(back, wide, lintel), place(back, -wide, lintel)], toward=(0, 0, -1))
    kit["tread"].face([place(-half, -wide, depth), place(-half, wide, depth), place(back, wide, depth), place(back, -wide, depth)], toward=(0, 0, 1))
    kit["well"].face([place(back, -wide, depth), place(back, wide, depth), place(back, wide, lintel), place(back, -wide, lintel)], toward=aim)
    lamps.append({"type": "POINT", "pos": lamp_at(place(-half - 2.0, 0, lintel - 0.3)), "energy": 90.0, "color": (1.0, 0.86, 0.62), "radius": 0.2})


def lamp_at(p) -> tuple[float, float, float]:
    return (p[0], -p[1], p[2])
