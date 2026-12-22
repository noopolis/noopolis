"""Under and around the hall of Bir-Hakeim: vaulted deck, fluted iron columns, banded stone pillars, the four corner
towers, the fence of the hall below, and the glazed galleries that lead from one platform end down to the street."""
import math
import bpy
import bmesh
import numpy as np
from mathutils import Matrix
from paris_bir_hakeim_plan import (
    BAY, DECK, HALF_LEN, PIERS, STREET, TRUSSES, WALL_IN, WELL, Bars, add_box, add_lathe, add_poly, add_prism, new_obj, to_b,
)

Mats = dict[str, bpy.types.Material]
# The galleries at the +s end: level past the towers, down to a landing under the viaduct, then one stair to the street.
# The last stair ends short of the footway that crosses under the galleries at 45.5 m.
GALLERY = (5.30, 7.20)
RAMP_S, LANDING_S, LANDING_END, LANDING_H = 43.6, 51.2, 53.6, -4.05
LAST_STAIR = (1.45, 46.5)


def build_under(col: bpy.types.Collection, mats: Mats, lamps: list[dict]) -> None:
    vault, steel, iron, stone = (bmesh.new() for _ in range(4))
    bars = Bars()
    _deck(vault, steel, bars)
    for s in PIERS:
        for t in (-3.7, 3.7):
            _column(iron, s * (1.0 if abs(s) < 41 else 0.985), t)
        beam = s * (1.0 if abs(s) < 41 else 0.985)
        reach = WELL[2] - 0.10 if WELL[0] < beam < WELL[1] else WALL_IN + 0.25
        add_box(steel, beam - 0.22, beam + 0.22, -reach, reach, -1.98, DECK)
    for side in (1, -1):
        for s in PIERS[1:-1]:
            _pillar(stone, s, side)
        for s in (-1, 1):
            _tower(stone, s, side)
    for sa, sb in zip(PIERS, PIERS[1:]):
        for t in (-1.9, 1.9):
            for u in (0.25, 0.75):
                s = sa + (sb - sa) * u
                add_lathe(iron, s, t, [(0.16, -2.62), (0.20, -2.55), (0.05, -2.36), (0.02, -1.60)], sides=10)
                lamps.append({"type": "POINT", "pos": tuple(to_b(s, t, -2.85)), "energy": 85.0, "color": (1.0, 0.90, 0.74), "radius": 0.4})
    new_obj(col, "BH_DeckVaults", vault, mats["exterior_vault"], uv_scale=0.5, panels=-1)
    new_obj(col, "BH_ViaductSteel", steel, mats["exterior_steel"], uv_scale=0.45)
    new_obj(col, "BH_ViaductColumns", iron, mats["exterior_iron"], uv_scale=0.5)
    new_obj(col, "BH_ViaductPlinths", stone, mats["exterior_stone"], uv_scale=0.30)
    bars.link(col, "BH_ViaductBars", mats["exterior_riveted"])
    _fence(col, mats)
    _galleries(col, mats, lamps)


def _deck(vault: bmesh.types.BMesh, steel: bmesh.types.BMesh, bars: Bars) -> None:
    """Shallow red-brown vaults between steel joists, open over the flights."""
    joists = [-HALF_LEN + BAY / 2.0 * k for k in range(2 * len(TRUSSES) - 1)]
    s0, s1, t0, t1 = WELL
    for s in joists:
        in_well = s0 - 0.1 < s < s1 + 0.1
        for lo, hi in (((-t0 + 0.08, t0 - 0.08),) if in_well else ((-WALL_IN, WALL_IN),)):
            add_box(steel, s - 0.04, s + 0.04, lo, hi, -1.62, DECK + 0.05)
            add_box(steel, s - 0.13, s + 0.13, lo, hi, -1.66, -1.62)
    for a, b in zip(joists, joists[1:]):
        # Cut each vault where the wells begin and end.
        cuts = sorted({a, b, *(c for c in (s0, s1) if a < c < b)})
        for p, q in zip(cuts, cuts[1:]):
            well = p >= s0 - 0.01 and q <= s1 + 0.01
            strips = ((-t0, t0), (-WALL_IN, -t1), (t1, WALL_IN)) if well else ((-WALL_IN, WALL_IN),)
            for lo, hi in strips:
                line = np.linspace(p, q, 7)
                for sa, sb in zip(line, line[1:]):
                    ha, hb = (-1.52 + 0.30 * math.sin(math.pi * (s - a) / (b - a)) for s in (sa, sb))
                    add_poly(vault, [to_b(sa, lo, ha), to_b(sb, lo, hb), to_b(sb, hi, hb), to_b(sa, hi, ha)])
    for t in (-3.7, 3.7, -1.25, 1.25):
        bars.add(to_b(-HALF_LEN, t, -1.80), to_b(HALF_LEN, t, -1.80), 0.26, 0.30)


def _column(bm: bmesh.types.BMesh, s: float, t: float) -> None:
    add_box(bm, s - 0.52, s + 0.52, t - 0.52, t + 0.52, STREET, STREET + 0.34)
    add_lathe(bm, s, t, [(0.50, STREET + 0.34), (0.50, STREET + 0.46), (0.40, STREET + 0.56)], sides=20)
    add_lathe(bm, s, t, [(0.36, STREET + 0.56), (0.31, -3.05)], sides=32, flute=0.035)
    add_lathe(bm, s, t, [(0.33, -3.05), (0.38, -3.00), (0.33, -2.93), (0.36, -2.62), (0.56, -2.32), (0.58, -2.24)], sides=20)
    add_box(bm, s - 0.60, s + 0.60, t - 0.60, t + 0.60, -2.24, -1.98)


def _banded(bm: bmesh.types.BMesh, s0: float, s1: float, t0: float, t1: float, h0: float, h1: float, course: float = 0.43) -> None:
    """Rusticated courses with rounded edges and a groove under each."""
    n = max(1, round((h1 - h0) / course))
    step = (h1 - h0) / n
    lo_t, hi_t = min(t0, t1), max(t0, t1)
    def ring(cut: float) -> list[tuple[float, float]]:
        r = 0.10
        a, b, c, d = s0 + cut, s1 - cut, lo_t + cut, hi_t - cut
        return [(a + r, c), (b - r, c), (b, c + r), (b, d - r), (b - r, d), (a + r, d), (a, d - r), (a, c + r)]
    for k in range(n):
        low = h0 + step * k
        add_prism(bm, ring(0.07), low, low + 0.055)
        add_prism(bm, ring(0.03), low + 0.055, low + 0.10)
        add_prism(bm, ring(0.0), low + 0.10, low + step - 0.045)
        add_prism(bm, ring(0.03), low + step - 0.045, low + step)


def _pillar(bm: bmesh.types.BMesh, s: float, side: int) -> None:
    t0, t1 = side * 7.04, side * 8.72
    add_box(bm, s - 1.02, s + 1.02, side * 6.98, side * 8.82, STREET, STREET + 0.62)
    _banded(bm, s - 0.90, s + 0.90, t0, t1, STREET + 0.62, -2.62)
    add_box(bm, s - 0.98, s + 0.98, side * 6.98, side * 8.80, -2.62, -2.48)
    add_box(bm, s - 0.82, s + 0.82, side * 7.10, side * 8.62, -2.48, -2.16)
    for ds in (-0.80, 0.80):
        add_box(bm, s + ds - 0.14, s + ds + 0.14, side * 7.10, side * 8.66, -2.36, -2.08)
    add_box(bm, s - 0.90, s + 0.90, side * 7.08, side * 8.66, -2.16, -1.90)


def _tower(bm: bmesh.types.BMesh, end: int, side: int) -> None:
    """A corner tower: banded base, cornice, plain shaft and a rounded pediment with a wreath on its street face."""
    a, b = sorted((end * 39.55, end * 42.45))
    # Beside the wall inside the hall's length, and clear of the gallery beyond it.
    t0, t1 = side * 7.38, side * 8.85
    add_box(bm, a - 0.12, b + 0.12, t0, side * 8.99, STREET, STREET + 0.75)
    _banded(bm, a, b, t0, t1, STREET + 0.75, 0.42)
    for grow, h0, h1 in ((0.06, 0.42, 0.52), (0.16, 0.52, 0.62), (0.24, 0.62, 0.76)):
        add_box(bm, a - grow, b + grow, t0, t1 + side * grow, h0, h1)
    add_box(bm, a + 0.06, b - 0.06, t0, t1 - side * 0.05, 0.76, 1.35)
    add_box(bm, a + 0.16, b - 0.16, t0, t1 - side * 0.14, 1.35, 5.30)
    for grow, h0, h1 in ((0.02, 5.30, 5.40), (0.12, 5.40, 5.52)):
        add_box(bm, a - grow, b + grow, t0, t1 + side * grow, h0, h1)
    middle, half = (a + b) / 2.0, (b - a) / 2.0
    for grow, depth in ((0.10, 0.10), (-0.14, 0.0)):
        # Level shoulders, with the round arch between them.
        arch = [(middle + (half * 0.80 + grow) * math.cos(x), 5.56 + (0.86 + grow * 0.6) * math.sin(x)) for x in np.linspace(0.0, math.pi, 17)]
        top = [(b + grow, 5.52), (b + grow, 5.58 + grow * 0.4), *arch, (a - grow, 5.58 + grow * 0.4), (a - grow, 5.52)]
        faces = [t1 + side * depth, t0]
        rings = [[bm.verts.new(to_b(s, t, h)) for s, h in top] for t in faces]
        bm.faces.new(rings[0])
        bm.faces.new(rings[1])
        for i in range(len(top) - 1):
            bm.faces.new((rings[0][i], rings[0][i + 1], rings[1][i + 1], rings[1][i]))
    _arms(bm, middle, t1 - side * 0.14, side)


def _arms(bm: bmesh.types.BMesh, s: float, face: float, side: int) -> None:
    """Carved arms on a tower: a domed oval shield under a knop, wings at its shoulders, flowers and a garland below."""
    def boss(x: float, h: float, along: float, up: float, deep: float, turn: float = 0.0, fine: bool = False) -> None:
        c, d = math.cos(turn), math.sin(turn)
        at = Matrix(((c * along, 0.0, -d * up, 0.0), (0.0, deep, 0.0, 0.0), (d * along, 0.0, c * up, 0.0), (0.0, 0.0, 0.0, 1.0)))
        bmesh.ops.create_uvsphere(bm, u_segments=20 if fine else 8, v_segments=12 if fine else 5, radius=1.0, matrix=Matrix.Translation(to_b(s + x, face, h)) @ at)
    boss(0.0, 4.70, 0.50, 0.66, 0.24, fine=True)
    boss(0.0, 5.48, 0.12, 0.17, 0.20)
    boss(0.0, 5.32, 0.24, 0.09, 0.18)
    for hand in (-1, 1):
        for k in range(6):
            boss(hand * (0.60 + 0.035 * k), 5.26 - 0.14 * k, 0.26 - 0.018 * k, 0.060, 0.17 - 0.012 * k, hand * (1.05 - 0.14 * k))
        for x, h, r in ((0.66, 4.42, 0.12), (0.80, 4.30, 0.10), (0.68, 4.20, 0.11), (0.82, 4.48, 0.08)):
            boss(hand * x, h, r, r, 0.15)
        for k in range(8):
            x = math.pi / 2.0 * k / 7
            boss(hand * 0.64 * math.cos(x), 4.06 - 0.34 * math.sin(x), 0.11, 0.095, 0.16 - 0.006 * k)
        for k in range(5):
            boss(hand * (0.20 + 0.07 * k), 3.56 - 0.05 * abs(k - 2), 0.055, 0.05, 0.05)


def _fence(col: bpy.types.Collection, mats: Mats) -> None:
    """Pickets between the pillars, with the middle arch open as the way in."""
    bars = Bars()
    for side in (1, -1):
        t = side * 7.85
        for i, (sa, sb) in enumerate(zip(PIERS, PIERS[1:])):
            if i == 2:
                continue
            a = sa + (1.05 if i else 1.85)
            b = sb - (1.05 if i < 4 else 1.85)
            for h in (STREET + 0.22, STREET + 1.82):
                bars.add(to_b(a, t, h), to_b(b, t, h), 0.05, 0.05)
            n = round((b - a) / 0.15)
            for k in range(n + 1):
                s = a + (b - a) * k / n
                post = k % 16 == 0
                bars.add(to_b(s, t, STREET), to_b(s, t, STREET + (2.12 if post else 2.02)), 0.07 if post else 0.022, 0.07 if post else 0.022)
    bars.link(col, "BH_StreetFence", mats["exterior_dark"])


def _galleries(col: bpy.types.Collection, mats: Mats, lamps: list[dict]) -> None:
    panel, glass, stone, roof, brick = (bmesh.new() for _ in range(5))
    bars = Bars()
    g0, g1 = GALLERY
    steps = 24
    run = LANDING_S - RAMP_S
    def floor(s: float) -> float:
        return LANDING_H * min(1.0, max(0.0, (s - RAMP_S) / run))
    for side in (1, -1):
        add_box(stone, HALF_LEN, RAMP_S, side * g0, side * g1, -0.16, 0.0)
        for k in range(steps):
            sa, h = RAMP_S + run * k / steps, LANDING_H * (k + 1) / steps
            add_box(stone, sa, sa + run / steps + 0.02, side * g0, side * g1, h - 0.16, h)
            add_box(stone, sa - 0.012, sa + 0.012, side * g0, side * g1, h, h - LANDING_H / steps)
        line = [HALF_LEN, *(RAMP_S + run * k / 4 for k in range(5)), LANDING_END]
        for t in (side * (g0 - 0.06), side * (g1 + 0.06)):
            for a, b in zip(line, line[1:]):
                if abs(t) < g0 and a >= LANDING_S - 0.01:
                    continue  # Open to the landing between the galleries.
                fa, fb = floor(a), floor(b)
                for e in (-0.02, 0.02):
                    add_poly(panel, [to_b(a, t + e, fa - 0.45), to_b(b, t + e, fb - 0.45), to_b(b, t + e, fb + 1.0), to_b(a, t + e, fa + 1.0)])
                add_poly(glass, [to_b(a, t, fa + 1.0), to_b(b, t, fb + 1.0), to_b(b, t, fb + 2.55), to_b(a, t, fa + 2.55)])
                for h, size in ((-0.42, 0.14), (0.08, 0.06), (1.0, 0.10), (1.95, 0.05), (2.55, 0.14)):
                    bars.add(to_b(a, t, fa + h), to_b(b, t, fb + h), 0.10, size)
                for k in range(5):
                    s = a + (b - a) * k / 5
                    bars.add(to_b(s, t, floor(s) + (1.0 if k else -0.45)), to_b(s, t, floor(s) + 2.55), 0.05 if k else 0.12, 0.05 if k else 0.10)
        for a, b in ((HALF_LEN, RAMP_S), (RAMP_S, LANDING_S), (LANDING_S, LANDING_END)):
            fa, fb = floor(a) + 2.62, floor(b) + 2.62
            for lift, bm in ((0.0, panel), (0.10, roof)):
                add_poly(bm, [to_b(a, side * (g0 - 0.25), fa + lift), to_b(b, side * (g0 - 0.25), fb + lift), to_b(b, side * (g0 + g1) / 2, fb + 0.42 + lift), to_b(a, side * (g0 + g1) / 2, fa + 0.42 + lift)])
                add_poly(bm, [to_b(a, side * (g1 + 0.25), fa + lift), to_b(b, side * (g1 + 0.25), fb + lift), to_b(b, side * (g0 + g1) / 2, fb + 0.42 + lift), to_b(a, side * (g0 + g1) / 2, fa + 0.42 + lift)])
        for s in (43.7, 48.0, LANDING_END - 0.1):
            for t in (g0 - 0.02, g1 + 0.02):
                add_lathe(panel, s, side * t, [(0.16, STREET), (0.16, STREET + 0.12), (0.075, STREET + 0.2), (0.07, floor(s) - 0.75), (0.15, floor(s) - 0.52)], sides=10)
        lamps.append({"type": "POINT", "pos": tuple(to_b(46.0, side * 6.25, floor(46.0) + 2.3)), "energy": 40.0, "color": (1.0, 0.92, 0.78), "radius": 0.3})
    # The landing on its brick base, and the last stair back under the hall.
    half, foot = LAST_STAIR
    add_box(stone, LANDING_S, LANDING_END, -g1, g1, LANDING_H - 0.16, LANDING_H)
    add_box(brick, LANDING_S + 0.10, LANDING_END - 0.10, -g0 + 0.2, g0 - 0.2, STREET, LANDING_H - 0.16)
    steps, run = 16, LANDING_S - foot
    for k in range(steps):
        sa, h = LANDING_S - run * k / steps, LANDING_H + (STREET - LANDING_H) * (k + 1) / steps
        add_box(stone, sa - run / steps - 0.02, sa, -half, half, h - 0.16, h)
        add_box(stone, sa - 0.012, sa + 0.012, -half, half, h, h + (LANDING_H - STREET) / steps)
    for t in (-half, half):
        for e in (-0.05, 0.05):
            add_poly(brick, [to_b(LANDING_S, t + e, STREET), to_b(LANDING_S, t + e, LANDING_H), to_b(foot, t + e, STREET)])
        bars.add(to_b(LANDING_S, t, LANDING_H + 0.95), to_b(foot, t, STREET + 0.95), 0.05, 0.05)
        for k in range(12):
            s = foot + run * (k + 0.5) / 12
            h = STREET + (LANDING_H - STREET) * (k + 0.5) / 12
            bars.add(to_b(s, t, h), to_b(s, t, h + 0.95), 0.025, 0.025)
    for s, sides in ((LANDING_S, ((-g0 + 0.06, -half), (half, g0 - 0.06))), (LANDING_END, ((-g1, g1),))):
        for a, b in sides:
            for h in (0.10, 0.95):
                bars.add(to_b(s, a, LANDING_H + h), to_b(s, b, LANDING_H + h), 0.05, 0.05)
            n = max(2, round((b - a) / 0.14))
            for k in range(n + 1):
                t = a + (b - a) * k / n
                bars.add(to_b(s, t, LANDING_H), to_b(s, t, LANDING_H + 0.95), 0.022, 0.022)
    lamps.append({"type": "POINT", "pos": tuple(to_b(51.6, 0.0, -2.35)), "energy": 60.0, "color": (1.0, 0.90, 0.74), "radius": 0.3})
    new_obj(col, "BH_GalleryPanels", panel, mats["exterior_steel"], uv_scale=0.6)
    new_obj(col, "BH_GalleryGlass", glass, mats["gallery_glass"])
    new_obj(col, "BH_GallerySteps", stone, mats["exterior_step"], uv_scale=0.5)
    new_obj(col, "BH_GalleryRoof", roof, mats["roof_zinc"], uv_scale=0.35, panels=1)
    new_obj(col, "BH_GalleryBase", brick, mats["exterior_brick"], uv_scale=0.2124)
    bars.link(col, "BH_GalleryBars", mats["exterior_bars"])


