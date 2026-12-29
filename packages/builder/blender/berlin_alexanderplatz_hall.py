"""The hall of Alexanderplatz: double ribs, boards and lights of the roof, glass walls and glass ends."""
import math

import numpy as np

from berlin_alexanderplatz_plan import (BAY, END_POST, GUTTER, MIDDLE, NORTH_END, PLATFORMS, POST, RIB_PLATES, RIB_WIDE, RIBS, RIDGE_LIGHT, SCREEN_LOW, SLOT, SOUTH_END, WALL,
                                        WALL_TOP, lining, rib_line, roof)
from station_kit import Kit
from station_platforms import FLOOR, flight

SIDES = (-1, 1)


def across(side: int, off: float) -> float:
    return MIDDLE + side * off


def build_ribs(kit: Kit) -> None:
    line = rib_line()
    for c in RIBS:
        for side in SIDES:
            for plate in RIB_PLATES:
                rib_plate(kit, line, side, c + plate - RIB_WIDE / 2, c + plate + RIB_WIDE / 2)
            rungs(kit, line, side, c)
            v = across(side, 18.25)
            kit["concrete"].box(c - 1.3, c + 1.3, v - 0.75, v + 0.75, -0.1, 0.5)


def rib_plate(kit: Kit, line, side: int, u0: float, u1: float) -> None:
    """One of the two boxes of a rib: its two cheeks, the inner edge that the hall sees and the outer one."""
    steel = kit["steel"]
    run = 0.0
    for (x0, h0, ox0, oh0), (x1, h1, ox1, oh1) in zip(line, line[1:]):
        v0, v1, w0, w1 = (across(side, x) for x in (x0, x1, ox0, ox1))
        length = math.hypot(x1 - x0, h1 - h0)
        uv = [(run / 2, 0), ((run + length) / 2, 0), ((run + length) / 2, 0.5), (run / 2, 0.5)]
        for u, d in ((u0, -1), (u1, 1)):
            steel.face([(u, v0, h0), (u, v1, h1), (u, w1, oh1), (u, w0, oh0)], uv=uv, toward=(d, 0, 0))
        steel.face([(u0, v0, h0), (u0, v1, h1), (u1, v1, h1), (u1, v0, h0)], uv=[(run / 2, 0), ((run + length) / 2, 0), ((run + length) / 2, 0.2), (run / 2, 0.2)],
                   toward=(0, -side * (h1 - h0), -(x0 - x1)))
        if h0 < 11:
            steel.face([(u0, w0, oh0), (u0, w1, oh1), (u1, w1, oh1), (u1, w0, oh0)], toward=(0, side, 0))
        run += length


def rungs(kit: Kit, line, side: int, c: float) -> None:
    """The plates that tie the two boxes of a rib, 2.5 m apart."""
    inner = np.array([(p[0], p[1]) for p in line])
    outer = np.array([(p[2], p[3]) for p in line])
    along = np.concatenate([[0.0], np.cumsum(np.linalg.norm(np.diff(inner, axis=0), axis=1))])
    at = lambda edge, s: [float(np.interp(s, along, edge[:, k])) for k in (0, 1)]
    u0, u1 = c + RIB_PLATES[0] + RIB_WIDE / 2, c + RIB_PLATES[1] - RIB_WIDE / 2
    s = 1.25
    while s < along[-1] - 0.5:
        a, b = s - 0.22, s + 0.22
        (x0, h0), (x1, h1), (y0, g0), (y1, g1) = at(inner, a), at(inner, b), at(outer, a), at(outer, b)
        ring = [(across(side, x), h) for x, h in ((x0, h0), (x1, h1), (y1, g1), (y0, g0))]
        # Set back a little from the inner edge.
        ring = [tuple(p + (q - p) * 0.08 for p, q in zip(ring[i], ring[3 - i])) if i < 2 else ring[i] for i in range(4)]
        mid = np.mean(ring, axis=0)
        for p, q in zip(ring, ring[1:] + ring[:1]):
            m = np.mean([p, q], axis=0) - mid
            kit["steel"].face([(u0, *p), (u0, *q), (u1, *q), (u1, *p)], toward=(0, m[0], m[1]))
        s += 2.5


# Metres from the middle where the lining and the skin bend.
BENDS = (RIDGE_LIGHT, 5.3, 7.1, 8.9, 10.7, SLOT[0], SLOT[1], 14.2, 15.6, WALL)
PURLINS = (5.3, 7.1, 8.9, 10.7, 14.2)


def build_roof(kit: Kit) -> None:
    first, last = RIBS[0], RIBS[-1]
    for side in SIDES:
        for x0, x1 in zip(BENDS, BENDS[1:]):
            v0, v1 = across(side, x0), across(side, x1)
            key = "slot" if x0 == SLOT[0] else "boards"
            run = lambda x: x * 1.25
            for u0, u1 in ((NORTH_END, first), *zip(RIBS, RIBS[1:]), (last, SOUTH_END)):
                kit[key].face([(u0, v0, lining(x0)), (u1, v0, lining(x0)), (u1, v1, lining(x1)), (u0, v1, lining(x1))],
                              uv=[((u0 - first) / BAY, run(x0) / 2.4), ((u1 - first) / BAY, run(x0) / 2.4), ((u1 - first) / BAY, run(x1) / 2.4), ((u0 - first) / BAY, run(x1) / 2.4)], toward=(0, 0, -1))
        for x in PURLINS:
            v, h = across(side, x), lining(x)
            kit["purlin"].box(NORTH_END, SOUTH_END, v - 0.06, v + 0.06, h - 0.2, h)
        skin(kit, side)
        eaves_girder(kit, side)
        # Lining over the end bays, where no light runs along the ridge.
        for u0, u1 in ((NORTH_END, first), (last, SOUTH_END)):
            kit["boards"].face([(u0, MIDDLE, lining(0)), (u1, MIDDLE, lining(0)), (u1, across(side, RIDGE_LIGHT), lining(RIDGE_LIGHT)), (u0, across(side, RIDGE_LIGHT), lining(RIDGE_LIGHT))], toward=(0, 0, -1))
    ridge_light(kit, first, last)
    for i, (a, b) in enumerate(zip(RIBS, RIBS[1:])):
        if i % 2 == 0:
            for side in SIDES:
                low, high = (across(side, 11.8), lining(11.8) - 0.3), (across(side, 4.0), lining(4.0) - 0.35)
                mid = (across(side, 8.2), lining(8.2) - 0.32)
                for p, q in ((a, b), (b, a)):
                    m = (p + q) / 2
                    kit["iron"].tube((p, *low), (m, *mid), 0.035, 4)
                    kit["iron"].tube((m, *mid), (q, *high), 0.035, 4)


def skin(kit: Kit, side: int) -> None:
    cuts = (RIDGE_LIGHT, 6.0, 8.5, 11.0, 13.0, 15.0, 16.9, 19.35)
    for x0, x1 in zip(cuts, cuts[1:]):
        v0, v1 = across(side, x0), across(side, x1)
        kit["skin"].face([(NORTH_END, v0, roof(x0)), (SOUTH_END, v0, roof(x0)), (SOUTH_END, v1, roof(x1)), (NORTH_END, v1, roof(x1))], toward=(0, 0, 1))
    v, low = across(side, 19.35), WALL_TOP
    kit["white"].face([(NORTH_END, v, low), (SOUTH_END, v, low), (SOUTH_END, v, roof(19.35)), (NORTH_END, v, roof(19.35))], toward=(0, side, 0))
    kit["white"].face([(NORTH_END, v, low), (SOUTH_END, v, low), (SOUTH_END, across(side, WALL), low), (NORTH_END, across(side, WALL), low)], toward=(0, 0, -1))
    for u0, u1 in ((NORTH_END, RIBS[0]), (RIBS[-1], SOUTH_END)):
        kit["skin"].face([(u0, MIDDLE, roof(0)), (u1, MIDDLE, roof(0)), (u1, across(side, RIDGE_LIGHT), roof(RIDGE_LIGHT)), (u0, across(side, RIDGE_LIGHT), roof(RIDGE_LIGHT))], toward=(0, 0, 1))


def eaves_girder(kit: Kit, side: int) -> None:
    """The light lattice girder that runs from rib to rib over the head of the wall."""
    v, low, high = across(side, 15.5), 8.35, 9.75
    cuts = [NORTH_END, *RIBS, SOUTH_END]
    for h in (low, high):
        kit["purlin"].box(NORTH_END, SOUTH_END, v - 0.09, v + 0.09, h, h + 0.13)
    for a, b in zip(cuts, cuts[1:]):
        n = max(2, 2 * round((b - a) / 3.0))
        for k in range(n):
            p, q = a + (b - a) * k / n, a + (b - a) * (k + 1) / n
            kit["purlin"].tube((p, v, high if k % 2 else low), (q, v, low if k % 2 else high), 0.04, 4)


def ridge_light(kit: Kit, first: float, last: float) -> None:
    """Glass along the ridge: ten panes to a bay, five up each side, on a dark ridge beam."""
    rows = np.linspace(0.0, RIDGE_LIGHT, 5)
    for side in SIDES:
        for x0, x1 in zip(rows, rows[1:]):
            kit["skylight"].face([(first, across(side, x0), lining(x0) + 0.35), (last, across(side, x0), lining(x0) + 0.35), (last, across(side, x1), lining(x1) + 0.35), (first, across(side, x1), lining(x1) + 0.35)],
                                 uv=[(first, x0), (last, x0), (last, x1), (first, x1)], toward=(0, 0, -1))
        for x in rows[1:]:
            v, h = across(side, x), lining(x)
            kit["iron"].box(first, last, v - 0.035, v + 0.035, h + 0.12, h + 0.33)
        n = round((last - first) / (BAY / 7))
        for k in range(n + 1):
            u = first + (last - first) * k / n
            for x0, x1 in zip(rows, rows[1:]):
                bar(kit, "iron", (u, across(side, x0), lining(x0) + 0.28), (u, across(side, x1), lining(x1) + 0.28), 0.05)
        v = across(side, RIDGE_LIGHT)
        kit["boards"].face([(first, v, lining(RIDGE_LIGHT)), (last, v, lining(RIDGE_LIGHT)), (last, v, lining(RIDGE_LIGHT) + 0.35), (first, v, lining(RIDGE_LIGHT) + 0.35)], toward=(0, -side, 0))
        kit["skylight_out"].face([(first, MIDDLE, roof(0) + 0.2), (last, MIDDLE, roof(0) + 0.2), (last, v, roof(RIDGE_LIGHT)), (first, v, roof(RIDGE_LIGHT))], uv=[(first, 0), (last, 0), (last, RIDGE_LIGHT), (first, RIDGE_LIGHT)], toward=(0, 0, 1))
    kit["iron"].box(first, last, MIDDLE - 0.16, MIDDLE + 0.16, lining(0) - 0.12, lining(0) + 0.3)


def bar(kit: Kit, key: str, a, b, wide: float) -> None:
    """A flat bar across the hall, seen from below."""
    kit[key].face([(a[0] - wide / 2, a[1], a[2]), (a[0] + wide / 2, a[1], a[2]), (b[0] + wide / 2, b[1], b[2]), (b[0] - wide / 2, b[1], b[2])], toward=(0, 0, -1))


WALL_ROWS = (2.3, 3.65, 5.35, 7.3)


def build_walls(kit: Kit) -> None:
    posts = [RIBS[0] - 0.8 + POST * k for k in range(-12, 100)]
    posts = [u for u in posts if NORTH_END + 0.5 < u < SOUTH_END - 0.5]
    for side in SIDES:
        v = across(side, WALL)
        kit["sideglass"].face([(NORTH_END, v, -0.2), (SOUTH_END, v, -0.2), (SOUTH_END, v, WALL_TOP), (NORTH_END, v, WALL_TOP)], uv=[(NORTH_END, 0), (SOUTH_END, 0), (SOUTH_END, 10), (NORTH_END, 10)])
        away = across(side, WALL + 0.06)
        kit["outglass"].face([(NORTH_END, away, -0.2), (SOUTH_END, away, -0.2), (SOUTH_END, away, WALL_TOP), (NORTH_END, away, WALL_TOP)], toward=(0, side, 0))
        inner, outer = across(side, WALL - 0.32), across(side, WALL + 0.05)
        for u in posts:
            kit["steel"].box(u - 0.09, u + 0.09, min(inner, outer), max(inner, outer), -0.2, WALL_TOP, bottom=False)
            kit["iron"].box(u + POST / 2 - 0.03, u + POST / 2 + 0.03, v - 0.05, v + 0.05, -0.2, WALL_TOP, bottom=False)
        for h in (*WALL_ROWS, 0.55):
            kit["iron"].box(NORTH_END, SOUTH_END, v - 0.05, v + 0.05, h - 0.035, h + 0.035)
        kit["steel"].box(NORTH_END, SOUTH_END, v - 0.15, v + 0.15, WALL_TOP - 0.1, WALL_TOP + 0.2)
        kit["concrete"].box(NORTH_END, SOUTH_END, min(across(side, 17.4), v), max(across(side, 17.4), v), -0.4, -0.08)
    # The braced bays at the south end of the wall beside track 4.
    v = across(-1, WALL - 0.55)
    for a, b in ((RIBS[-2], RIBS[-1]), (RIBS[-1], SOUTH_END)):
        m = (a + b) / 2
        kit["steel"].box(a, b, v - 0.08, v + 0.08, 5.0, 5.18)
        for p, q in (((a + 0.9, v, 0.5), (m, v, 5.0)), ((b - 0.9, v, 0.5), (m, v, 5.0)), ((a + 0.9, v, 5.1), (m, v, 8.9)), ((b - 0.9, v, 5.1), (m, v, 8.9))):
            kit["steel"].tube(p, q, 0.09, 4)


END_ROWS = (9.5, 12.5, 15.1)


def rim(x: float) -> float:
    """The outer edge of the white rim around a glass end."""
    return 4.45 + 15.55 * math.sqrt(1.0 - (x / 18.55) ** 2)


def both_faces(kit: Kit, u: float, d: int, points) -> None:
    for w, way in ((u + d * 0.25, d), (u - d * 0.1, -d)):
        kit["white"].face([(w, *p) for p in points], toward=(way, 0, 0))


def build_ends(kit: Kit) -> None:
    offs = [-17.05 + 34.1 * k / 48 for k in range(49)]
    glass_top = lambda x: 4.45 + 14.3 * math.sqrt(max(0.0, 1.0 - (x / 17.15) ** 2))
    wide = max(x for x in offs if glass_top(x) > SCREEN_LOW)
    for u, d in ((NORTH_END, -1), (SOUTH_END, 1)):
        for x0, x1 in zip(offs, offs[1:]):
            h0, h1 = max(SCREEN_LOW, glass_top(x0)), max(SCREEN_LOW, glass_top(x1))
            v0, v1 = MIDDLE + x0, MIDDLE + x1
            if h0 > SCREEN_LOW or h1 > SCREEN_LOW:
                kit["endglass"].face([(u, v0, SCREEN_LOW), (u, v1, SCREEN_LOW), (u, v1, h1), (u, v0, h0)], uv=[(v0, SCREEN_LOW), (v1, SCREEN_LOW), (v1, h1), (v0, h0)])
                w = u + d * 0.06
                kit["outglass"].face([(w, v0, SCREEN_LOW), (w, v1, SCREEN_LOW), (w, v1, h1), (w, v0, h0)], toward=(d, 0, 0))
            # The white rim between the glass and the roof's edge.
            both_faces(kit, u, d, [(v0, h0), (v1, h1), (v1, rim(x1)), (v0, rim(x0))])
            if h0 > SCREEN_LOW or h1 > SCREEN_LOW:
                kit["white"].face([(u - d * 0.1, v0, h0), (u - d * 0.1, v1, h1), (u + d * 0.25, v1, h1), (u + d * 0.25, v0, h0)], toward=(0, 0, -1))
            kit["white"].face([(u - d * 0.1, v0, rim(x0)), (u - d * 0.1, v1, rim(x1)), (u + d * 0.25, v1, rim(x1)), (u + d * 0.25, v0, rim(x0))], toward=(0, 0, 1))
        for side in SIDES:
            # The feet of the rim, and the plain piers between them and the glass walls.
            edge, mid, out = across(side, 17.05), across(side, 18.3), across(side, 19.4)
            both_faces(kit, u, d, [(edge, -0.4), (mid, -0.4), (mid, 6.0), (across(side, 17.6), 9.0), (edge, rim(17.05))])
            lo, hi = sorted((across(side, 17.5), out))
            kit["concrete"].box(min(u - d * 0.1, u - d * 1.2), max(u - d * 0.1, u - d * 1.2), lo, hi, -0.4, GUTTER[2])
            kit["white"].face([(u - d * 0.1, edge, -0.4), (u + d * 0.25, edge, -0.4), (u + d * 0.25, edge, SCREEN_LOW), (u - d * 0.1, edge, SCREEN_LOW)], toward=(0, -side, 0))
        ends = lambda x, half, key, deep: kit[key].box(min(u, u - d * deep), max(u, u - d * deep) + 0.02, MIDDLE + x - half, MIDDLE + x + half, SCREEN_LOW, glass_top(x), bottom=False)
        k = 0
        while (x := -0.3 + END_POST * k) < 17:
            for p in {x, x - 2 * END_POST * k}:
                if abs(p) < wide:
                    ends(p, 0.11, "steel", 0.3)
            k += 1
        for h in END_ROWS:
            half = 17.15 * math.sqrt(1.0 - ((h - 4.45) / 14.3) ** 2)
            kit["steel"].box(min(u, u - d * 0.3), max(u, u - d * 0.3), MIDDLE - half, MIDDLE + half, h - 0.1, h + 0.1)
        glazing(kit, u, d)
        kit["white"].box(min(u + d * 0.2, u - d * 0.4), max(u + d * 0.2, u - d * 0.4), MIDDLE - 17.1, MIDDLE + 17.1, SCREEN_LOW - 0.3, SCREEN_LOW + 0.15)
        # The level truss behind the lower beam.
        back = u - d * 2.6
        kit["purlin"].box(back - 0.07, back + 0.07, MIDDLE - 17.0, MIDDLE + 17.0, SCREEN_LOW - 0.36, SCREEN_LOW - 0.22)
        for k in range(12):
            v0, v1 = MIDDLE - 17.0 + 34.0 * k / 12, MIDDLE - 17.0 + 34.0 * (k + 1) / 12
            kit["purlin"].tube((u if k % 2 else back, v0, SCREEN_LOW - 0.28), (back if k % 2 else u, v1, SCREEN_LOW - 0.28), 0.05, 4)
        portal(kit, u, d)


def glazing(kit: Kit, u: float, d: int) -> None:
    """The white bars of the outer glazing: panes of 1.7 by 1.55 m, each parted by a thin bar left or right of its middle."""
    pitch, first, w = 1.703, -1.09, u + d * 0.12
    half = lambda h: 17.15 * math.sqrt(1.0 - (max(h - 4.45, 0.0) / 14.3) ** 2)
    top = lambda v: 4.45 + 14.3 * math.sqrt(max(0.0, 1.0 - ((v - MIDDLE) / 17.15) ** 2))
    rows = [SCREEN_LOW + 0.15] + [7.74 + 1.54 * k for k in range(7)]
    strip = lambda v, h0, h1, wide: kit["white"].face([(w, v - wide, h0), (w, v + wide, h0), (w, v + wide, h1), (w, v - wide, h1)], toward=(d, 0, 0))
    for h in rows[1:]:
        kit["white"].face([(w, MIDDLE - half(h), h - 0.03), (w, MIDDLE + half(h), h - 0.03), (w, MIDDLE + half(h), h + 0.03), (w, MIDDLE - half(h), h + 0.03)], toward=(d, 0, 0))
    for k in range(-10, 11):
        v = first + pitch * k
        if top(v) > SCREEN_LOW + 0.5:
            strip(v, SCREEN_LOW, top(v), 0.05)
        for i, (h0, h1) in enumerate(zip(rows, rows[1:] + [99.0])):
            thin = v + pitch * (0.36 if (i + k) % 2 else 0.64)
            if top(thin) > h0 + 0.3:
                strip(thin, h0, min(h1, top(thin)), 0.022)


def portal(kit: Kit, u: float, d: int) -> None:
    """The lattice arch behind each glass end, that carries the wind on the glass to the ribs."""
    line = [p for p in rib_line() if p[1] > 1]
    lift = lambda p: (p[0] * 1.02, p[1] + 0.25)
    near, far = u - d * 6.0, u - d * 9.6
    for side in SIDES:
        pts = [lift(p) for p in line]
        for a, b in zip(pts, pts[1:]):
            for w, r in ((u - d * 2.4, 0.06), (near, 0.08), (far, 0.08)):
                kit["steel"].tube((w, across(side, a[0]), a[1]), (w, across(side, b[0]), b[1]), r, 4)
        for i in range(0, len(pts) - 2, 2):
            a, b = pts[i], pts[i + 2]
            kit["steel"].tube((near, across(side, a[0]), a[1]), (far, across(side, b[0]), b[1]), 0.045, 4)
            kit["steel"].tube((far, across(side, a[0]), a[1]), (near, across(side, b[0]), b[1]), 0.045, 4)
        # The broad plate that ends the lattice.
        for a, b in zip(pts, pts[1:]):
            kit["steel"].face([(far, across(side, a[0]), a[1]), (far - d * 0.9, across(side, a[0]), a[1]), (far - d * 0.9, across(side, b[0]), b[1]), (far, across(side, b[0]), b[1])], toward=(0, -side * 0.5, -0.5))


# The openings that hold a moving stair beside the fixed one, by the platform's side and the opening's middle.
MOVING = ((-1, -48.5), (1, -48.5), (-1, 16.7))
MOVING_WIDE = 1.5


def stair(kit: Kit, lamps: list[dict], place, half: float, wide: float) -> None:
    """The fixed stair, and in some openings a moving one on the side towards the middle of the station."""
    u, v, _ = place(0, 0, 0)
    side = 1 if v > MIDDLE else -1
    if not any(side == s and abs(u - at) < 2 for s, at in MOVING):
        flight(kit, lamps, place, half, wide)
        return
    way = 1 if (place(0, 1, 0)[1] > v) == (side < 0) else -1
    at = lambda s, t, h: place(s, t * way, h)
    fixed = wide - MOVING_WIDE / 2 - 0.1
    flight(kit, lamps, lambda s, t, h: at(s, t - (wide - fixed), h), half, fixed)
    low, high = -half - 1.0, half - 1.4
    drop = FLOOR - 4.6
    t0, t1 = wide - MOVING_WIDE, wide - 0.05
    kit["moving"].face([at(high, t0 + 0.2, FLOOR + 0.02), at(high, t1 - 0.2, FLOOR + 0.02), at(low, t1 - 0.2, drop), at(low, t0 + 0.2, drop)], uv=[(0, 0), (0, 1), (30, 1), (30, 0)], toward=(0, 0, 1))
    kit["moving"].face([at(high, t0 + 0.2, FLOOR + 0.02), at(high, t1 - 0.2, FLOOR + 0.02), at(half + 0.5, t1 - 0.2, FLOOR + 0.02), at(half + 0.5, t0 + 0.2, FLOOR + 0.02)], uv=[(0, 0), (0, 1), (-2, 1), (-2, 0)], toward=(0, 0, 1))
    for t in (t0 + 0.1, t1 - 0.1):
        rail = [(low, drop + 0.95), (high, FLOOR + 0.98), (half + 0.5, FLOOR + 0.98), (half + 0.75, FLOOR + 0.8), (half + 0.78, FLOOR + 0.5), (half + 0.62, FLOOR + 0.25)]
        for (s0, h0), (s1, h1) in zip(rail, rail[1:]):
            kit["rubber"].tube(at(s0, t, h0), at(s1, t, h1), 0.045, 6)
        kit["balustrade"].face([at(low, t, drop + 0.1), at(high, t, FLOOR + 0.1), at(high, t, FLOOR + 0.94), at(low, t, drop + 0.92)])
        kit["balustrade"].face([at(high, t, FLOOR + 0.1), at(half + 0.62, t, FLOOR + 0.1), at(half + 0.7, t, FLOOR + 0.94), at(high, t, FLOOR + 0.94)])
        for s0, h0, s1, h1 in ((low, drop, high, FLOOR + 0.02), (high, FLOOR + 0.02, half + 0.62, FLOOR + 0.02)):
            kit["inox"].tube(at(s0, t, h0 + 0.06), at(s1, t, h1 + 0.06), 0.08, 4)


def build_canopies(kit: Kit) -> None:
    """Glass canopies on steel posts over the platforms' ends before the hall."""
    for platform in PLATFORMS:
        for u0, u1 in ((SOUTH_END + 0.6, platform.east - 0.4),):
            m = [(platform.edge(0, u) + platform.edge(1, u)) / 2 for u in (u0, u1)]
            for u, v in zip((u0 + 1.0, u1 - 1.0), m):
                kit["mast"].tube((u, v, FLOOR), (u, v, 4.0), 0.1, 10)
                kit["mast"].box(u - 0.06, u + 0.06, v - 2.6, v + 2.6, 3.95, 4.1)
            for side in SIDES:
                kit["canopy"].face([(u0, m[0], 4.15), (u1, m[1], 4.15), (u1, m[1] + side * 2.8, 4.5), (u0, m[0] + side * 2.8, 4.5)])
