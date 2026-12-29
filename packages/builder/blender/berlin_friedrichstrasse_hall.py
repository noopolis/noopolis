"""The hall of Friedrichstraße: ironwork, roof, glass, platforms, track beds and stairs."""
import math
import numpy as np

from berlin_friedrichstrasse_plan import BED, EAST, FLOOR, PLAN, PLATFORMS, WEST, Kit, track_lines

# The paints of the measured shapes and the materials that stand for them.
PAINT = {"3b4147": "steel", "24292e": "iron", "4c5258": "steel", "555b60": "steel", "cfc7b0": "boards", "7c7870": "concrete", "6b675f": "concrete", "dfe3e4": "sideglass"}
CLEAR = {"ebeae2", "ebeae1"}


def build_shed(kit: Kit) -> None:
    for name, faces in PLAN["hall"].items():
        south = name == "south"
        for paint, polygons in faces.items():
            for points in polygons:
                middle = np.mean(points, axis=0)
                if paint in LIVE or paint in BARS and thin(points):
                    continue
                if paint == "dfe3e4":
                    side_glass(kit, points, south)
                    continue
                if paint in CLEAR:
                    roof_glass(kit, points, "coolroof" if paint == "ebeae1" or not south else "warmroof")
                elif paint in PAINT:
                    key = PAINT[paint]
                    aim = (0, 0, -1) if key == "boards" else (0, (34 if south else 6) - middle[1], 0.3 if middle[2] < 2 else -0.3)
                    kit[key].face(points, toward=aim)
                else:
                    painted(kit, paint, points)


GLOWING = {"f4f2ea": "signwhite", "f5f7d9": "lamp"}
# The faces and hands of the S-Bahn clocks: the running clocks bring their own.
LIVE = {"f7f02cf", "181c20", "de3c1a", "162c52"}
# Bars of a few centimetres: the pictures of the glass show them.
BARS = {"3b4147", "24292e"}
SWATCHES: list[str] = []


def thin(points) -> bool:
    p = np.array(points)
    return min(np.linalg.norm(p[1] - p[0]), np.linalg.norm(p[2] - p[1])) < 0.065


def side_glass(kit: Kit, points, south: bool) -> None:
    """A wall's bay of glass in its four rows of panes, or a column of an end screen."""
    p = np.array(points)
    low, high = p[:, 2].min(), p[:, 2].max()
    if np.linalg.norm(p[1, :2] - p[0, :2]) < 3.0:
        cell = round(float(p[0, 1]) * 2) / 24.0
        both(kit, points, [(cell + (k in (1, 2)) / 24.0, (q[2] - low) / 0.55 / 5.0) for k, q in enumerate(points)], (1 if p[0, 0] > 0 else -1, 0, 0))
        return
    rows = [low, 2.58, 5.4, 7.8, high]
    for r, (h0, h1) in enumerate(zip(rows, rows[1:])):
        top = 0.4 if r == 3 else 1.0
        a, b = p[0], p[1]
        both(kit, [(a[0], a[1], h0), (b[0], b[1], h0), (b[0], b[1], h1), (a[0], a[1], h1)], [(0, 0), (1, 0), (1, top), (0, top)], (0, 1 if south else -1, 0))


def both(kit: Kit, points, uv, out) -> None:
    """The milky glass that the hall sees, and close before it the dark one that the street sees."""
    kit["sideglass"].face(points, uv=uv)
    kit["outglass"].face([(q[0] + out[0] * 0.05, q[1] + out[1] * 0.05, q[2]) for q in points], uv=uv, toward=out)


def painted(kit: Kit, paint: str, points, toward=None) -> None:
    """A face of plain paint: its colour lies in one small picture that all paints share."""
    if paint in GLOWING:
        kit[GLOWING[paint]].face(points, toward=toward)
        return
    if paint not in SWATCHES:
        SWATCHES.append(paint)
    kit["paint"].face(points, uv=[((SWATCHES.index(paint) + 0.5) / 32.0, 0.5)] * len(points), toward=toward)


def roof_glass(kit: Kit, points, key: str) -> None:
    """Panes run up the slope: 26 to a bay; the picture shows four bays from the lower edge to the ridge."""
    low = min(p[2] for p in points)
    high = max(p[2] for p in points)
    uv = [(p[0] / 33.65, (p[2] - low) / max(0.05, high - low) if key == "coolroof" else (p[2] - 13.03) / 2.84) for p in points]
    kit[key].face(points, uv=uv, toward=(0, 0, 1))


def build_platforms(kit: Kit) -> None:
    for p in PLATFORMS:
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


# How far the bed reaches to the north and south of each track, from track 6 to track 1.
# The hoods over the conductor rails of the S-Bahn's two tracks, away from the island between them.
HOODS = {0: -1.45, 1: 1.45}
BEDS = ((-3.62, 1.8), (-1.8, 1.72), (-1.72, 1.8), (-1.8, 2.62), (-2.62, 1.8), (-1.8, 3.4))


def build_tracks(kit: Kit) -> None:
    lines = track_lines()
    assert len(lines) == 6, f"{len(lines)} tracks run through the hall"
    for number, (line, (north, south)) in enumerate(zip(lines, BEDS)):
        pts = np.array(line, float)
        us = np.arange(max(WEST, pts[0, 0]), min(EAST, pts[-1, 0]), 2.4)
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
            if number in HOODS:
                d = HOODS[number]
                strip("hood", d - 0.115, d + 0.115, 0.29, 0.29, (0, 0, 1))
                for side in (-1, 1):
                    strip("hood", d + side * 0.115, d + side * 0.115, 0.17, 0.29, (0, side, 0))
                    strip("iron", d + side * 0.05, d + side * 0.05, BED, 0.17, (0, side, 0))
            for g in (-0.754, 0.754):
                strip("railtop", g - 0.037, g + 0.037, 0.004, 0.004, (0, 0, 1))
                for d in (-1, 1):
                    strip("rail", g + d * 0.037, g + d * 0.037, -0.04, 0.004, (0, d, 0))
                    strip("rail", g + d * 0.075, g + d * 0.02, BED, -0.04, (0, d, 1))


def build_wires(kit: Kit) -> None:
    """The contact and carrying wires of the four regional tracks, held from the masts on the platforms."""
    masts = [m for island in PLAN["islands"] for m in island["masts"]]
    for line in track_lines()[2:]:
        us, vs = np.array(line, float).T
        at = lambda u, h: (float(u), float(np.interp(u, us, vs)), h)
        cuts = np.linspace(max(WEST, us[0]), min(EAST, us[-1]), 25)
        for a, b in zip(cuts, cuts[1:]):
            for h, r in ((5.5, 0.012), (6.6, 0.014)):
                kit["iron"].tube(at(a, h), at(b, h), r, 4)
        for u, v in masts:
            if abs(v - at(u, 0)[1]) < 9:
                kit["mast"].tube((u, v, 7.4), at(u, 6.6), 0.035, 6)
                kit["mast"].tube((u, v, 6.2), at(u, 5.75), 0.025, 6)
                kit["iron"].tube(at(u, 5.5), at(u, 6.6), 0.012, 4)


STEP_H, STEP_RUN = 0.155, 0.31


def build_stairs(kit: Kit, lamps: list[dict]) -> None:
    for p in PLATFORMS:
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
                flight(kit, lamps, place, half, wide - 0.04)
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
        nose = s - 0.045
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


def shaft(kit: Kit, place, half: float, wide: float) -> None:
    slab(kit, "liftglass", place, -half + 0.05, half - 0.05, -wide + 0.05, wide - 0.05, FLOOR - 0.4, 3.14)
    for s in (-half + 0.06, 0.0, half - 0.06):
        for t in (-wide + 0.06, wide - 0.06):
            slab(kit, "iron", place, s - 0.05, s + 0.05, t - 0.05, t + 0.05, FLOOR - 0.4, 3.14)
    slab(kit, "iron", place, -half, half, -wide, wide, 3.14, 3.78)
