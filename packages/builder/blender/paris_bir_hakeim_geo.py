"""Platforms, tracks, benches and the flights to the street of Bir-Hakeim."""
import math
import bpy
import bmesh
import numpy as np
from paris_bir_hakeim_plan import (
    Bars, BENCH_FRONT, BENCH_ROW, BENCH_SEAT, BENCHES, ESCALATOR, FLIGHT_FOOT, FLIGHT_TOP, HALF_LEN, LIP, STAIR, STREET,
    TRACK_AXIS, TRACK_BED, TRACK_HALF, TRUSSES, WALL_IN, WELL, add_box, add_poly, add_prism, new_obj, to_b,
)

Mats = dict[str, bpy.types.Material]


def build_platforms(col: bpy.types.Collection, mats: Mats) -> None:
    """The two platforms with their wells, riveted faces to the track, end railings and closed ends."""
    asphalt, coping, tactile, face, plate, warn = (bmesh.new() for _ in range(6))
    rails = Bars()
    s0, s1, t0, t1 = WELL
    for side in (1, -1):
        cuts = sorted({*TRUSSES[::3], s0, s1, HALF_LEN})
        for a, b in zip(cuts, cuts[1:]):
            add_box(coping, a, b, side * LIP, side * 3.45, -0.16, 0.010)
            add_box(tactile, a, b, side * 3.45, side * 3.90, -0.02, 0.012)
            bands = [3.90, t0, t1, WALL_IN + 0.02]
            for ta, tb in zip(bands, bands[1:]):
                if a >= s0 - 0.01 and b <= s1 + 0.01 and ta >= t0 - 0.01 and tb <= t1 + 0.01:
                    continue
                add_box(asphalt, a, b, side * ta, side * tb, -0.10, 0.008)
        # The face to the track: riveted plates between ribs, set back under the coping.
        add_box(face, -HALF_LEN, HALF_LEN, side * (TRACK_HALF + 0.10), side * (TRACK_HALF + 0.22), TRACK_BED - 0.10, -0.10)
        s = -HALF_LEN + 0.7
        while s < HALF_LEN:
            add_box(face, s - 0.05, s + 0.05, side * (TRACK_HALF + 0.02), side * (TRACK_HALF + 0.12), TRACK_BED, -0.16)
            s += 1.37
        add_box(face, -HALF_LEN, HALF_LEN, side * (TRACK_HALF + 0.03), side * (TRACK_HALF + 0.12), -0.42, -0.36)
        for s in (-27.0, -9.0, 9.0, 27.0):
            add_box(warn, s - 0.42, s + 0.42, side * (LIP + 0.015), side * (LIP + 0.03), -0.145, -0.01)
        # The sides of the well, down through the deck, and the plates that close both ends of the platform.
        for wall in (t0 - 0.06, t1):
            add_box(plate, s0 - 0.06, s1 + 0.06, side * wall, side * (wall + 0.06), -1.36, 0.0)
        for end in (s0 - 0.06, s1):
            add_box(plate, end, end + 0.06, side * t0, side * t1, -1.36, 0.0)
        for end in (-HALF_LEN, HALF_LEN - 0.10):
            add_box(plate, end, end + 0.10, side * (TRACK_HALF + 0.10), side * WALL_IN, -1.95, -0.02)
        _well_rail(rails, side)
        _end_rail(rails, side)
    new_obj(col, "BH_Asphalt", asphalt, mats["asphalt"], uv_scale=0.30)
    new_obj(col, "BH_Coping", coping, mats["limestone"], uv_scale=0.55)
    new_obj(col, "BH_Tactile", tactile, mats["tactile"], uv_scale=1.25)
    new_obj(col, "BH_PlatformFace", face, mats["track_plate"], uv_scale=0.7)
    new_obj(col, "BH_ApronWarn", warn, mats["warn_yellow"])
    new_obj(col, "BH_WellPlates", plate, mats["exterior_steel"], uv_scale=0.5)
    rails.link(col, "BH_Railings", mats["railing"])


def _pickets(rails: Bars, line: list[tuple[float, float]], height: float, pitch: float = 0.13) -> None:
    """A railing along (s, t) points: a handrail, two bars and pickets."""
    for h, size in ((height, 0.055), (height - 0.16, 0.026), (0.12, 0.03)):
        rails.path([to_b(s, t, h) for s, t in line], size, size)
    left = 0.0
    for (sa, ta), (sb, tb) in zip(line, line[1:]):
        length = math.hypot(sb - sa, tb - ta)
        at = left
        while at < length:
            s, t = sa + (sb - sa) * at / length, ta + (tb - ta) * at / length
            rails.add(to_b(s, t, 0.12), to_b(s, t, height - 0.16), 0.016, 0.016)
            at += pitch
        left = at - length


def _well_rail(rails: Bars, side: int) -> None:
    """Round the well: along the platform, a rounded corner, and back to the wall. The top of the flights stays open."""
    s0, s1, t0, _ = WELL
    r = 0.9
    line = [(s0, side * (t0 + 0.02))]
    line += [(s1 + 0.02 - r + r * math.sin(a), side * (t0 + 0.02 + r - r * math.cos(a))) for a in np.linspace(0.0, math.pi / 2, 7)]
    line.append((s1 + 0.02, side * WALL_IN))
    _pickets(rails, line, 1.08)


def _end_rail(rails: Bars, side: int) -> None:
    _pickets(rails, [(-HALF_LEN + 0.12, side * (LIP + 0.08)), (-HALF_LEN + 0.12, side * WALL_IN)], 1.12)
    # At the other end the platform runs on into the gallery that leads down to the street.
    _pickets(rails, [(HALF_LEN - 0.12, side * (LIP + 0.08)), (HALF_LEN - 0.12, side * 5.22)], 1.12)


def build_flights(col: bpy.types.Collection, mats: Mats) -> None:
    """On each platform an escalator and a stair side by side, from the platform down to the street."""
    stone, metal, truss, glass = (bmesh.new() for _ in range(4))
    rails = Bars()
    run = FLIGHT_FOOT - FLIGHT_TOP
    for side in (1, -1):
        e0, e1 = ESCALATOR
        c0, c1 = STAIR
        steps = 40
        for k in range(steps):
            sa, h = FLIGHT_TOP + run * k / steps, STREET * (k + 1) / steps
            add_box(stone, sa, sa + run / steps + 0.03, side * c0, side * c1, h - 0.10, h + 0.004)
            add_box(stone, sa - 0.012, sa + 0.012, side * c0, side * c1, h, h - STREET / steps)
        steps = 30
        for k in range(steps):
            sa, h = FLIGHT_TOP + run * k / steps, STREET * (k + 1) / steps
            add_box(metal, sa, sa + run / steps + 0.02, side * (e0 + 0.12), side * (e1 - 0.12), h - 0.05, h)
            add_box(metal, sa - 0.01, sa + 0.01, side * (e0 + 0.12), side * (e1 - 0.12), h, h - STREET / steps)
        # The landing plates at both ends, and the floor between the head of the well and the first steps.
        add_box(metal, WELL[0], FLIGHT_TOP, side * e0, side * e1, -0.08, 0.009)
        add_box(stone, WELL[0], FLIGHT_TOP, side * (c0 - 0.12), side * WELL[3], -0.08, 0.008)
        add_box(metal, FLIGHT_FOOT, FLIGHT_FOOT + 1.1, side * e0, side * c1, STREET, STREET + 0.03)
        for a, b, deep in ((e0, e1, 0.92), (c0, c1, 0.34)):
            _sloped(truss, side * a, side * b, 0.18 if deep > 0.5 else 0.10, deep)
        for t in (e0 + 0.05, e1 - 0.05):
            _balustrade(glass, rails, side * t)
        rails.add(to_b(FLIGHT_TOP, side * (c1 - 0.02), 0.95), to_b(FLIGHT_FOOT, side * (c1 - 0.02), STREET + 0.95), 0.045, 0.045)
    new_obj(col, "BH_StairSteps", stone, mats["limestone"], uv_scale=0.55)
    new_obj(col, "BH_EscalatorSteps", metal, mats["escalator"], uv_scale=2.0)
    new_obj(col, "BH_FlightTruss", truss, mats["exterior_steel"], uv_scale=0.6)
    new_obj(col, "BH_FlightGlass", glass, mats["balustrade_glass"])
    rails.link(col, "BH_Handrails", mats["wall_skirt"])


def _sloped(bm: bmesh.types.BMesh, ta: float, tb: float, above: float, deep: float) -> None:
    """The box under a flight, down to the ground, with a side that rises `above` the steps."""
    top = [(FLIGHT_TOP, -0.10), (FLIGHT_FOOT, STREET)]
    low = [(FLIGHT_FOOT - (FLIGHT_FOOT - FLIGHT_TOP) * deep / -STREET, STREET), (FLIGHT_TOP, -0.10 - deep)]
    # Under the steps, a sloping soffit; at both sides, a cheek.
    add_poly(bm, [to_b(low[1][0], ta, low[1][1]), to_b(low[1][0], tb, low[1][1]), to_b(low[0][0], tb, low[0][1]), to_b(low[0][0], ta, low[0][1])])
    add_poly(bm, [to_b(top[0][0], ta, top[0][1]), to_b(top[0][0], tb, top[0][1]), to_b(low[1][0], tb, low[1][1]), to_b(low[1][0], ta, low[1][1])])
    for t, inward in ((ta, tb), (tb, ta)):
        step = 0.05 if inward > t else -0.05
        for edge in (t, t + step):
            add_poly(bm, [to_b(FLIGHT_TOP, edge, above), to_b(FLIGHT_FOOT, edge, STREET + above), to_b(FLIGHT_FOOT, edge, STREET), to_b(low[0][0], edge, STREET), to_b(FLIGHT_TOP, edge, low[1][1])])
        add_poly(bm, [to_b(FLIGHT_TOP, t, above), to_b(FLIGHT_FOOT, t, STREET + above), to_b(FLIGHT_FOOT, t + step, STREET + above), to_b(FLIGHT_TOP, t + step, above)])
        add_poly(bm, [to_b(FLIGHT_FOOT, t, STREET + above), to_b(FLIGHT_FOOT, t, STREET), to_b(FLIGHT_FOOT, t + step, STREET), to_b(FLIGHT_FOOT, t + step, STREET + above)])


def _balustrade(glass: bmesh.types.BMesh, rails: Bars, t: float) -> None:
    line = [(WELL[0] + 0.15, 0.0), (FLIGHT_TOP, 0.0), (FLIGHT_FOOT, STREET), (FLIGHT_FOOT + 0.8, STREET)]
    for (sa, ha), (sb, hb) in zip(line, line[1:]):
        add_poly(glass, [to_b(sa, t, ha + 0.16), to_b(sb, t, hb + 0.16), to_b(sb, t, hb + 0.92), to_b(sa, t, ha + 0.92)])
        rails.add(to_b(sa, t, ha + 0.95), to_b(sb, t, hb + 0.95), 0.09, 0.05, caps=True)
        rails.add(to_b(sa, t, ha + 0.13), to_b(sb, t, hb + 0.13), 0.10, 0.07)


def build_tracks(col: bpy.types.Collection, mats: Mats) -> None:
    """Two tracks for rubber tyres: broad steel runways, running rails, side guide bars and dark coarse ballast."""
    ballast = bmesh.new()
    nx, ny = 150, 26
    rng = np.random.default_rng(17)
    grid = []
    for ix in range(nx + 1):
        s, row = -HALF_LEN + 2.0 * HALF_LEN * ix / nx, []
        for iy in range(ny + 1):
            t = (-1.0 + 2.0 * iy / ny) * (TRACK_HALF + 0.12)
            near = min(abs(t + TRACK_AXIS), abs(t - TRACK_AXIS))
            row.append(ballast.verts.new(to_b(s, t, TRACK_BED + max(0.0, 1.0 - near / 1.38) * 0.085 + float(rng.uniform(-0.026, 0.030)))))
        grid.append(row)
    for a, b in zip(grid, grid[1:]):
        for iy in range(ny):
            ballast.faces.new((a[iy], b[iy], b[iy + 1], a[iy + 1]))
    new_obj(col, "BH_Ballast", ballast, mats["ballast"], uv_scale=0.8, panels=1)

    sleepers = bmesh.new()
    tops, webs, runs = Bars(), Bars(), Bars()
    for axis in (-TRACK_AXIS, TRACK_AXIS):
        s = -HALF_LEN + 0.32
        while s < HALF_LEN - 0.32:
            add_box(sleepers, s - 0.13, s + 0.13, axis - 1.18, axis + 1.18, TRACK_BED + 0.02, TRACK_BED + 0.150)
            s += 0.66
        def line(bars: Bars, t: float, w: float, low: float, high: float) -> None:
            h = TRACK_BED + (low + high) / 2
            bars.path([to_b(s, axis + t, h) for s in TRUSSES], w, high - low)
        for t in (-0.72, 0.72):
            line(webs, t, 0.075, 0.15, 0.255)
            line(tops, t, 0.088, 0.255, 0.295)
        for t in (-0.99, 0.99):
            line(webs, t, 0.15, 0.15, 0.215)
            line(runs, t, 0.26, 0.215, 0.245)
        for t in (-1.26, 1.26):
            line(webs, t, 0.05, 0.20, 0.33)
            line(runs, t, 0.07, 0.33, 0.37)
        line(webs, 0.0, 0.07, 0.15, 0.20)
        line(runs, 0.0, 0.11, 0.20, 0.23)
    new_obj(col, "BH_Sleepers", sleepers, mats["sleeper"], uv_scale=0.95)
    webs.link(col, "BH_RailWebs", mats["rail_side"])
    tops.link(col, "BH_RailTops", mats["rail_top"])
    runs.link(col, "BH_TireTracks", mats["tire_track"])


def build_benches(col: bpy.types.Collection, mats: Mats) -> None:
    """Rounded plinths of white tiles against the walls, four shell seats on each."""
    plinth, top, seats = bmesh.new(), bmesh.new(), bmesh.new()
    for side in (1, -1):
        for middle in BENCHES:
            def outline(grow: float) -> list[tuple[float, float]]:
                half, reach = BENCH_ROW + grow, WALL_IN - BENCH_FRONT + grow
                arc = [(middle + half * u, side * (WALL_IN - reach * (1.0 - abs(u) ** 4) ** 0.5)) for u in np.linspace(-1.0, 1.0, 21)]
                return arc if side > 0 else arc[::-1]
            add_prism(plinth, outline(0.0), 0.0, 0.40)
            add_prism(top, outline(0.02), 0.40, 0.435)
            for place in range(4):
                _shell_seat(seats, middle + (place - 1.5) * 0.95, side)
    new_obj(col, "BH_BenchPlinths", plinth, mats["metro_tile"], uv_scale=0.80)
    new_obj(col, "BH_BenchTops", top, mats["enamel_white"])
    new_obj(col, "BH_ShellSeats", seats, mats["shell_seat"])


def _shell_seat(bm: bmesh.types.BMesh, s: float, side: int) -> None:
    """One moulded shell: a lip, the seat, a bend and a leaning back, its sides turned up."""
    profile = [(-0.24, 0.455), (-0.19, 0.49), (-0.02, 0.485), (0.12, 0.49), (0.20, 0.56), (0.25, 0.70), (0.30, 0.86), (0.32, 0.92)]
    across = [(-0.235, 0.05), (-0.18, 0.012), (0.0, 0.0), (0.18, 0.012), (0.235, 0.05)]
    for skin in (0.0, -0.018):
        grid = [[bm.verts.new(to_b(s + ds * (0.86 if h > 0.85 else 1.0), side * (BENCH_SEAT + dt - up * (1.0 if h > 0.6 else 0.0)), h + skin + (0.0 if h > 0.6 else up)))
                 for ds, up in across] for dt, h in profile]
        for a, b in zip(grid, grid[1:]):
            for k in range(len(across) - 1):
                bm.faces.new((a[k], a[k + 1], b[k + 1], b[k]))
    for ds in (-0.13, 0.13):
        add_box(bm, s + ds - 0.02, s + ds + 0.02, side * (BENCH_SEAT - 0.1), side * (BENCH_SEAT + 0.1), 0.43, 0.485)


