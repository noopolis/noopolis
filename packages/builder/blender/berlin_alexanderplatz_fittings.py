"""What stands and hangs in the hall of Alexanderplatz: signs, frames for screens and clocks, kiosks, lifts, seats and lamps."""
import math

import numpy as np

from berlin_alexanderplatz_plan import MIDDLE, PLATFORMS, RIBS, RIB_PLATES, lining, track_lines
from station_fittings import bell_lamp, bench, lift, show_case, waste
from station_kit import Kit
from station_platforms import FLOOR
from station_signs import NAVY, letters, painted, painted_box, warning

NORTH, SOUTH = PLATFORMS
TEAL, PALE, RED, DARK, GREY = "7fa9ad", "c9d6d6", "b3261f", "23282c", "8b9094"
GREEN, BLUE = "2f8a4a", "1d4f9c"
# The lamps' light, as warm as on pictures of the hall after dark.
WARM = (1.0, 0.66, 0.38)
# The frames that carry two screens and a clock: the running ones hang there (berlin-alexanderplatz-live.ts).
FRAMES = ((26.0, NORTH, ("4", "3")), (-30.0, NORTH, ("4", "3")), (24.5, SOUTH, ("2", "1")), (-30.0, SOUTH, ("2", "1")))


def middle(platform, u: float) -> float:
    return (platform.edge(0, u) + platform.edge(1, u)) / 2


def build_signs(kit: Kit) -> None:
    for platform in PLATFORMS:
        for opening, hole in zip(platform.openings, platform.holes):
            across = [p[1] for p in hole]
            side = 1 if platform is NORTH else -1
            u = opening["middle"][0] + opening["entry"] * (opening["length"] / 2 - 1.0)
            exit_sign(kit, u, (max(across) if side > 0 else min(across)) + side * 0.35, side)
        for u in ((-16.0, 34.5, 62.0) if platform is SOUTH else (-60.0, -4.5, 34.5, 64.0)):
            v = middle(platform, u) + (2.9 if platform is SOUTH else -2.9)
            for d in (-1.0, 1.0):
                kit["mast"].tube((u + d, v, FLOOR), (u + d, v, 4.7), 0.05)
            painted_box(kit, NAVY, u - 1.35, u + 1.35, v - 0.09, v + 0.09, 4.15, 4.65)
            for face in (1, -1):
                letters(kit, "Alexanderplatz", (u, v + face * 0.1, 4.39), 0.29, (0, face))
    for u, platform, tracks in FRAMES:
        frame(kit, u, platform, tracks)


def exit_sign(kit: Kit, u: float, v: float, side: int) -> None:
    """Two blue boards on either side of a mast at the head of a stair, the warning of the wire below them."""
    kit["mast"].tube((u, v, FLOOR), (u, v, 4.75), 0.1, 12)
    warning(kit, u, v, 3.45)
    for v0, v1, lines in ((v - side * 0.12, v - side * 2.32, True), (v + side * 0.12, v + side * 1.3, False)):
        a, b = sorted((v0, v1))
        painted_box(kit, NAVY, u - 0.07, u + 0.07, a, b, 3.92, 4.6)
        for face in (1, -1):
            if not lines:
                continue
            start, way = (b, -1) if face > 0 else (a, 1)
            for text, along, paint in (("S", 0.32, GREEN), ("U", 0.68, BLUE)):
                y = start + way * along
                painted(kit, paint, [(u + face * 0.076, y + c * 0.14, 4.4 + d * 0.14) for c, d in ((-1, -1), (1, -1), (1, 1), (-1, 1))], toward=(face, 0, 0))
                letters(kit, text, (u + face * 0.082, y, 4.4), 0.21, (face, 0))
            letters(kit, "Ausgang", (u + face * 0.076, start + way * 1.0, 4.1), 0.22, (face, 0), align=0.0)


def frame(kit: Kit, u: float, platform, tracks) -> None:
    v = middle(platform, u)
    for d in (-1.9, 1.9):
        kit["mast"].tube((u, v + d, FLOOR), (u, v + d, 5.1), 0.09, 12)
    kit["mast"].box(u - 0.07, u + 0.07, v - 3.9, v + 3.9, 5.06, 5.22)
    for d, number in ((-2.9, tracks[0]), (2.9, tracks[1])):
        painted_box(kit, NAVY, u - 0.16, u + 0.16, v + d - 0.34, v + d + 0.34, 5.24, 5.92)
        for face in (1, -1):
            letters(kit, number, (u + face * 0.166, v + d, 5.58), 0.5, (face, 0))
        kit["mast"].box(u - 0.03, u + 0.03, v + d - 0.75, v + d - 0.69, 4.94, 5.06)
        kit["mast"].box(u - 0.03, u + 0.03, v + d + 0.69, v + d + 0.75, 4.94, 5.06)
    kit["mast"].box(u - 0.03, u + 0.03, v - 0.03, v + 0.03, 4.95, 5.06)


def kiosk(kit: Kit, u: float, v: float, long: float, wide: float) -> None:
    """A glass kiosk with rounded ends on a dark foot, a striped blind behind its panes."""
    n = 36
    ring = lambda grow: [(u + math.copysign(long - wide, math.cos(a)) + math.cos(a) * (wide + grow), v + math.sin(a) * (wide + grow)) for a in (math.tau * k / n for k in range(n))]
    foot, roof = ring(0.0), ring(0.32)
    for i in range(n):
        (a, b), (c, d) = foot[i], foot[(i + 1) % n]
        out = (a + c - 2 * u, b + d - 2 * v, 0)
        painted(kit, DARK, [(a, b, FLOOR), (c, d, FLOOR), (c, d, FLOOR + 0.9), (a, b, FLOOR + 0.9)], toward=out)
        kit["kioskglass"].face([(a, b, FLOOR + 0.9), (c, d, FLOOR + 0.9), (c, d, FLOOR + 2.7), (a, b, FLOOR + 2.7)])
        inside = lambda p, q: (u + (p - u) * 0.93, v + (q - v) * 0.93)
        for low, high, paint in ((0.9, 1.7, GREY), (1.7, 2.7, TEAL if i % 2 else PALE)):
            (e, f), (g, h) = inside(a, b), inside(c, d)
            painted(kit, paint, [(e, f, FLOOR + low), (g, h, FLOOR + low), (g, h, FLOOR + high), (e, f, FLOOR + high)], toward=out)
        if i % 3 == 0:
            kit["mast"].box(a - 0.025, a + 0.025, b - 0.025, b + 0.025, FLOOR + 0.9, FLOOR + 2.7, bottom=False)
        (a, b), (c, d) = roof[i], roof[(i + 1) % n]
        kit["mast"].face([(a, b, FLOOR + 2.7), (c, d, FLOOR + 2.7), (c, d, FLOOR + 2.92), (a, b, FLOOR + 2.92)], toward=out)
    kit["mast"].polygon([roof], FLOOR + 2.92)
    kit["mast"].polygon([roof], FLOOR + 2.7, up=False)


def ticket_post(kit: Kit, u: float, v: float) -> None:
    kit["mast"].box(u - 0.06, u + 0.06, v - 0.06, v + 0.06, FLOOR, FLOOR + 1.1)
    painted_box(kit, RED, u - 0.13, u + 0.13, v - 0.17, v + 0.17, FLOOR + 0.95, FLOOR + 1.5)
    for face in (-1, 1):
        plate = lambda paint, v0, v1, h0, h1, out: painted(kit, paint, [(u + face * (0.13 + out), v + a, FLOOR + h) for a, h in ((v0, h0), (v1, h0), (v1, h1), (v0, h1))], toward=(face, 0, 0))
        plate(PALE, -0.13, 0.13, 1.33, 1.45, 0.004)
        plate(DARK, -0.09, 0.09, 1.1, 1.24, 0.004)
        plate(GREY, -0.06, 0.06, 1.155, 1.175, 0.008)


def wind_screen(kit: Kit, u: float, v: float) -> None:
    """The slatted screen between the seats that stand back to back."""
    for d in (-1.35, 1.35):
        kit["mast"].box(u + d - 0.05, u + d + 0.05, v - 0.09, v + 0.09, FLOOR, FLOOR + 2.5)
    for k in range(9):
        h = FLOOR + 1.0 + k * 0.17
        kit["mast"].box(u - 1.3, u + 1.3, v - 0.015, v + 0.015, h, h + 0.045)


def build_furniture(kit: Kit) -> None:
    kiosk(kit, 1.5, middle(NORTH, 1.5), 2.9, 1.75)
    kiosk(kit, 30.6, middle(SOUTH, 30.6) + 1.2, 2.6, 1.7)
    for u0, u1, v0, v1 in ((89.2, 91.6, -8.0, -5.8), (89.2, 91.6, 7.3, 9.5)):
        lift(kit, u0, u1, v0, v1)
    seats = ((NORTH, (71.4, 31.0, -26.0, -34.0, -63.0)), (SOUTH, (66.0, 58.0, 5.0, -25.5, -35.0, -62.0)))
    for platform, places in seats:
        for u in places:
            v = middle(platform, u)
            bench(kit, u, v)
            wind_screen(kit, u, v)
    for platform, bins, cases, posts in ((NORTH, (24.0, -8.0, 52.0, -37.5), (73.6, -22.8), ((36.2, -5.8), (9.0, -5.8), (-41.0, -6.0))), (SOUTH, (51.0, 23.0, -8.4, -56.0), (62.3, -38.0), ((50.2, 6.6), (36.0, 6.3), (-23.0, 6.0)))):
        for u in bins:
            waste(kit, u, middle(platform, u))
        for u in cases:
            show_case(kit, u, middle(platform, u))
        for u, v in posts:
            ticket_post(kit, u, v)


def build_lamps(kit: Kit, day: list[dict], night: list[dict]) -> None:
    """Bell lamps under the roof's boards, two rows on each side, one to a bay. After dark their warm light, and what the
    bells let out upwards, is all that the roof and its ribs get. By day they are off, and as much light comes up from the sunlit floors."""
    for a, b in zip(RIBS, RIBS[1:]):
        for side in (-1, 1):
            for off in (6.2, 11.4):
                u, v, top = (a + b) / 2, MIDDLE + side * off, lining(off) - 0.1
                h = top - 0.75
                bell_lamp(kit, u, v, h, top)
                # The bells shade the boards beside them: the light of the outer row starts lower and further in.
                low = (MIDDLE + side * 10.0, h - 2.4) if off > 10 else (v, h - 0.02)
                night.append({"type": "AREA", "pos": (u, -low[0], low[1]), "energy": 750.0, "sx": 0.4, "sy": 0.4, "color": WARM})
                up = {"type": "POINT", "pos": (u, -v, h - 0.6), "radius": 0.15}
                night.append({**up, "energy": 14.0, "color": WARM})
                day.append({**up, "energy": 170.0, "color": (0.94, 0.97, 1.0)})


def build_mast_lamps(kit: Kit, night: list[dict]) -> None:
    """Masts with two lamps each over the platforms in the open, and a light under each canopy."""
    for platform in PLATFORMS:
        for u in (-81.0, -95.0, -107.0):
            if u < platform.west + 1:
                continue
            v = middle(platform, u)
            kit["mast"].tube((u, v, FLOOR), (u, v, 5.4), 0.07, 10)
            kit["mast"].box(u - 0.04, u + 0.04, v - 1.3, v + 1.3, 5.36, 5.44)
            for d in (-1.1, 1.1):
                kit["mast"].box(u - 0.14, u + 0.14, v + d - 0.32, v + d + 0.32, 5.26, 5.36)
                kit["lamp"].face([(u - 0.1, v + d - 0.27, 5.255), (u + 0.1, v + d - 0.27, 5.255), (u + 0.1, v + d + 0.27, 5.255), (u - 0.1, v + d + 0.27, 5.255)], toward=(0, 0, -1))
            night.append({"type": "AREA", "pos": (u, -v, 5.2), "energy": 260.0, "sx": 0.4, "sy": 1.6, "color": WARM})
        u = platform.east - 2.6
        night.append({"type": "AREA", "pos": (u, -middle(platform, u), 3.8), "energy": 110.0, "sx": 1.5, "sy": 3.0, "color": WARM})


def build_wires(kit: Kit) -> None:
    """The contact and carrying wires of tracks 2 and 1, held from the ribs."""
    for line in track_lines()[2:]:
        us, vs = np.array(line, float).T
        at = lambda u, h: (float(u), float(np.interp(u, us, vs)), h)
        cuts = np.linspace(max(-72.0, us[0]), min(92.0, us[-1]), 20)
        for a, b in zip(cuts, cuts[1:]):
            for h, r in ((5.5, 0.012), (6.3, 0.014)):
                kit["iron"].tube(at(a, h), at(b, h), r, 4)
        for c in RIBS[1::4]:
            u = c + RIB_PLATES[0]
            v = at(u, 0)[1]
            kit["mast"].tube((u, v, 6.3), (u, v, 6.9), 0.03, 6)
            kit["mast"].tube((u, v - 1.6, 6.9), (u, v + 1.6, 6.9), 0.035, 6)
            for d in (-1.5, 1.5):
                kit["iron"].tube((u, v + d, 6.9), (u, v + d, lining(abs(v + d - MIDDLE)) - 0.4), 0.014, 4)
            kit["iron"].tube(at(u, 5.5), at(u, 6.3), 0.012, 4)

