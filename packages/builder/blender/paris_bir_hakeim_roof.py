"""The roof of Bir-Hakeim: double riveted trusses on curved ribs, three lattice girders along the hall, the wall beam,
close glazing over the tracks, white boarded panels over the platforms and the coloured glass of both ends."""
import math
import bpy
import bmesh
from mathutils import Matrix
from paris_bir_hakeim_plan import (
    BAY, EAVE, HALF_LEN, JOINT, JOINT_FOOT, RIB, RIDGE, RIDGE_FOOT, TRUSSES, WALL_IN, WALL_OUT, Bars, add_box, add_poly, curve, new_obj, roof_h, to_b,
)

Mats = dict[str, bpy.types.Material]
# A rib's line from the floor up its wall and over to the girder under the glass.
RIB_LINE = [(RIB, 0.0), (RIB, 1.7)] + curve([(RIB, 1.7), (6.86, 2.5), (6.46, 3.28), (5.72, 3.92), (4.70, 4.40), (JOINT[0], JOINT_FOOT)], 3)[1:]
PAIR = 0.30  # Half the distance between the two frames of a truss.
BEAM = (6.34, 3.18, 4.12)


def _rib_h(t: float) -> float:
    for (ta, ha), (tb, hb) in zip(RIB_LINE[1:], RIB_LINE[2:]):
        if tb <= t <= ta:
            return ha + (hb - ha) * (ta - t) / max(1e-6, ta - tb)
    return JOINT_FOOT


def _foot_h(t: float) -> float:
    """Underside of the ridge girder's arch between the joint and the ridge."""
    u = 1.0 - abs(t) / JOINT[0]
    return JOINT_FOOT + (RIDGE_FOOT - JOINT_FOOT) * (u + 0.10 * math.sin(math.pi * u))


def _truss(heavy: Bars, light: Bars, plates: bmesh.types.BMesh, s: float, side: int) -> None:
    inward = 1.0 if s < 0 else -1.0
    ends = abs(s) > HALF_LEN - 0.01
    frames = ((s + inward * 0.12, s + inward * (0.12 + 2 * PAIR)) if ends else (s - PAIR, s + PAIR))
    for at in frames:
        # The rib: a flange down the platform face, a web back to the wall.
        heavy.path([to_b(at, side * t, h) for t, h in RIB_LINE], 0.15, 0.05)
        heavy.path([to_b(at, side * (t + 0.10 if h < 2.4 else t + 0.05), h + (0.0 if h < 2.4 else 0.09)) for t, h in RIB_LINE], 0.05, 0.16)
        add_box(plates, at - 0.02, at + 0.02, side * (RIB + 0.02), side * WALL_IN, 0.0, 3.05)
        # Rafter over the platform, with posts and braces down to the rib.
        heavy.add(to_b(at, side * EAVE[0], EAVE[1] - 0.09), to_b(at, side * JOINT[0], JOINT[1] - 0.09), 0.13, 0.15)
        stops = [6.55, 5.95, 5.35, 4.75, 4.15, JOINT[0]]
        for a, b in zip(stops, stops[1:]):
            light.add(to_b(at, side * a, _rib_h(a) + 0.05), to_b(at, side * a, roof_h(a) - 0.12), 0.06, 0.045)
            light.add(to_b(at, side * a, roof_h(a) - 0.12), to_b(at, side * b, _rib_h(b) + 0.05), 0.05, 0.035)
        # The lattice from the girder up to the ridge.
        n = 8
        line = [JOINT[0] * (1.0 - k / n) for k in range(n + 1)]
        heavy.add(to_b(at, side * JOINT[0], JOINT[1] - 0.13), to_b(at, 0.0, RIDGE[1] - 0.40), 0.12, 0.07)
        heavy.path([to_b(at, side * t, _foot_h(t)) for t in line], 0.12, 0.07)
        for a, b in zip(line, line[1:]):
            top_a, top_b = (JOINT[1] - 0.15 + (RIDGE[1] - 0.27 - JOINT[1]) * (1.0 - t / JOINT[0]) for t in (a, b))
            light.add(to_b(at, side * a, _foot_h(a)), to_b(at, side * a, top_a), 0.05, 0.04)
            light.add(to_b(at, side * a, _foot_h(a)), to_b(at, side * b, top_b), 0.05, 0.03)
            light.add(to_b(at, side * a, top_a), to_b(at, side * b, _foot_h(b)), 0.05, 0.03)
    # Ties and gusset plates between the two frames.
    a, b = min(frames), max(frames)
    for t, h in RIB_LINE[1::2]:
        light.add(to_b(a, side * t, h + 0.02), to_b(b, side * t, h + 0.02), 0.06, 0.03)
    for h in (0.35, 0.95, 1.55):
        light.add(to_b(a, side * RIB, h), to_b(b, side * RIB, h + 0.5), 0.05, 0.02)
        light.add(to_b(b, side * RIB, h), to_b(a, side * RIB, h + 0.5), 0.05, 0.02)
    for t in (2.6, 1.75, 0.9):
        light.add(to_b(a, side * t, _foot_h(t)), to_b(b, side * t, _foot_h(t)), 0.06, 0.03)
    add_box(plates, a - 0.10, b + 0.10, side * (JOINT[0] - 0.16), side * (JOINT[0] + 0.16), JOINT_FOOT - 0.05, JOINT_FOOT - 0.02)
    for at in frames:
        add_box(plates, at - 0.03, at + 0.03, side * (JOINT[0] - 0.30), side * (JOINT[0] + 0.30), JOINT_FOOT - 0.03, JOINT[1] - 0.10)


def build_roof(col: bpy.types.Collection, mats: Mats, lamps: list[dict]) -> None:
    heavy, light, bars = Bars(), Bars(), Bars()
    plates, mesh, wood, zinc, glass, tubes = (bmesh.new() for _ in range(6))
    for s in TRUSSES:
        for side in (1, -1):
            _truss(heavy, light, plates, s, side)
        add_box(plates, s - 0.42, s + 0.42, -0.20, 0.20, RIDGE_FOOT - 0.05, RIDGE_FOOT - 0.01)
        add_box(plates, s - 0.03, s + 0.03, -0.22, 0.22, RIDGE_FOOT, RIDGE[1] - 0.35)
    drop = to_b(0.0, 0.0, -1.0)
    for sa, sb in zip(TRUSSES, TRUSSES[1:]):
        # Along the hall: the ridge girder and the two girders under the edges of the glass.
        heavy.lattice(to_b(sa, 0.0, RIDGE[1] - 0.36), to_b(sb, 0.0, RIDGE[1] - 0.36), drop * (RIDGE[1] - 0.36 - RIDGE_FOOT), 9, 0.10, 0.045)
        heavy.add(to_b(sa, 0.0, RIDGE[1] - 0.05), to_b(sb, 0.0, RIDGE[1] - 0.05), 0.14, 0.10)
        for side in (1, -1):
            t = side * JOINT[0]
            heavy.lattice(to_b(sa, t, JOINT[1] - 0.10), to_b(sb, t, JOINT[1] - 0.10), drop * (JOINT[1] - 0.10 - JOINT_FOOT), 10, 0.10, 0.045)
            _panels(wood, zinc, glass, sa, sb, side)
            for k in range(4):
                s = sa + BAY * k / 4.0
                if k:
                    heavy.add(to_b(s, side * EAVE[0], EAVE[1] - 0.05), to_b(s, t, JOINT[1] - 0.05), 0.07, 0.11)
                bars.add(to_b(s, t, JOINT[1] - 0.02), to_b(s, 0.0, RIDGE[1] - 0.02), 0.075, 0.12)
            for k in range(1, 16):
                s = sa + BAY * k / 16.0
                if k % 4:
                    bars.add(to_b(s, t, JOINT[1] - 0.01), to_b(s, 0.0, RIDGE[1] - 0.01), 0.026, 0.05)
            for u in (0.5,):
                heavy.add(to_b(sa, t * u, roof_h(JOINT[0] * u) - 0.11), to_b(sb, t * u, roof_h(JOINT[0] * u) - 0.11), 0.09, 0.12)
            for at in (4.9, 6.2):
                light.add(to_b(sa, side * at, roof_h(at) - 0.05), to_b(sb, side * at, roof_h(at) - 0.05), 0.05, 0.07)
            _wall_beam(heavy, light, mesh, tubes, sa, sb, side, lamps)
    new_obj(col, "BH_Gussets", plates, mats["steel"], uv_scale=1.0)
    new_obj(col, "BH_WoodEaves", wood, mats["roof_boards"], uv_scale=0.5, panels=-1)
    new_obj(col, "BH_RoofZinc", zinc, mats["roof_zinc"], uv_scale=0.35, panels=1)
    sky = new_obj(col, "BH_SkylightGlass", glass, mats["skylight_glass"], uv_scale=0.28, panels=1)
    if sky:
        sky.visible_shadow = False
    new_obj(col, "BH_BeamMesh", mesh, mats["beam_mesh"], uv_scale=1.0)
    new_obj(col, "BH_WallTubes", tubes, mats["tube_glow"])
    heavy.link(col, "BH_SteelTrusses", mats["riveted"])
    light.link(col, "BH_SteelWeb", mats["steel_bars"])
    bars.link(col, "BH_GlazingBars", mats["steel_bars"])
    _gable(col, mats, HALF_LEN - 0.05, "Blue")
    _gable(col, mats, -HALF_LEN + 0.05, "Yellow")
    _bell_lamps(col, mats, lamps)


def _panels(wood: bmesh.types.BMesh, zinc: bmesh.types.BMesh, glass: bmesh.types.BMesh, sa: float, sb: float, side: int) -> None:
    eave, joint = (side * EAVE[0], EAVE[1]), (side * JOINT[0], JOINT[1])
    add_poly(wood, [to_b(sa, *eave), to_b(sb, *eave), to_b(sb, *joint), to_b(sa, *joint)])
    # Outside: standing-seam zinc from the head of the wall to the edge of the glass.
    out, up = (side * (WALL_OUT + 0.20), 4.94), (side * (JOINT[0] - 0.05), JOINT[1] + 0.22)
    add_poly(zinc, [to_b(sa, *out), to_b(sb, *out), to_b(sb, *up), to_b(sa, *up)])
    for k in range(8):
        s = sa + BAY * (k + 0.5) / 8.0
        add_poly(zinc, [to_b(s - 0.02, *out), to_b(s - 0.02, *up), to_b(s, up[0], up[1] + 0.05), to_b(s, out[0], out[1] + 0.05)])
        add_poly(zinc, [to_b(s + 0.02, *out), to_b(s, out[0], out[1] + 0.05), to_b(s, up[0], up[1] + 0.05), to_b(s + 0.02, *up)])
    add_box(zinc, sa, sb, side * (JOINT[0] - 0.07), side * (JOINT[0] + 0.02), JOINT[1] - 0.02, JOINT[1] + 0.24)
    add_poly(glass, [to_b(sa, *joint), to_b(sb, *joint), to_b(sb, 0.0, RIDGE[1]), to_b(sa, 0.0, RIDGE[1])])


def _wall_beam(heavy: Bars, light: Bars, mesh: bmesh.types.BMesh, tubes: bmesh.types.BMesh, sa: float, sb: float, side: int, lamps: list[dict]) -> None:
    """The open beam along each wall: dark wire mesh behind its braces, tubes under it and lamps on it that light the boards."""
    t, low, high = BEAM
    a, b = sa + PAIR + 0.04, sb - PAIR - 0.04
    heavy.add(to_b(sa, side * t, high), to_b(sb, side * t, high), 0.12, 0.09)
    heavy.add(to_b(sa, side * t, low), to_b(sb, side * t, low), 0.14, 0.11)
    add_box(mesh, a, b, side * (t + 0.07), side * (t + 0.09), low, high)
    add_box(mesh, a, b, side * (t + 0.09), side * WALL_IN, low - 0.04, low)
    stops = [a + (b - a) * k / 4 for k in range(5)]
    for k, (p, q) in enumerate(zip(stops, stops[1:])):
        heavy.add(to_b(p, side * t, low), to_b(p, side * t, high), 0.07, 0.06)
        ends = (low, high) if k % 2 else (high, low)
        light.add(to_b(p, side * t, ends[0]), to_b(q, side * t, ends[1]), 0.05, 0.03)
    heavy.add(to_b(b, side * t, low), to_b(b, side * t, high), 0.07, 0.06)
    middle = (sa + sb) / 2
    for ds in (-1.25, 1.25):
        add_box(mesh, middle + ds - 0.72, middle + ds + 0.72, side * (t - 0.10), side * (t + 0.02), low - 0.17, low - 0.08)
        add_box(tubes, middle + ds - 0.66, middle + ds + 0.66, side * (t - 0.075), side * (t - 0.005), low - 0.215, low - 0.17)
        add_box(mesh, middle + ds - 0.72, middle + ds + 0.72, side * (t - 0.09), side * (t + 0.05), high + 0.05, high + 0.11)
        add_box(tubes, middle + ds - 0.66, middle + ds + 0.66, side * (t - 0.06), side * (t + 0.02), high + 0.11, high + 0.135)
    lamps.append({"type": "AREA", "pos": tuple(to_b(middle, side * (t - 0.20), low - 0.26)), "sx": 4.0, "sy": 0.2, "energy": 46.0, "color": (1.0, 0.95, 0.86), "rot": (0.55 * side, 0.0, 0.0)})
    lamps.append({"type": "AREA", "pos": tuple(to_b(middle, side * (t - 0.05), high + 0.16)), "sx": 4.0, "sy": 0.2, "energy": 30.0, "color": (1.0, 0.94, 0.84), "rot": (math.pi, 0.0, 0.0)})


def _gable(col: bpy.types.Collection, mats: Mats, s: float, colour: str) -> None:
    """The glass that closes an end over the tracks, on a flat arch the trains run under, with steel panels at its sides."""
    pane, panel = bmesh.new(), bmesh.new()
    bars = Bars()
    half = 4.35
    def arch(t: float) -> float:
        return 3.62 + 0.62 * (1.0 - (t / half) ** 2) ** 0.5 if abs(t) < half else 3.62
    line = [-half + 2.0 * half * k / 20 for k in range(21)]
    for a, b in zip(line, line[1:]):
        add_poly(pane, [to_b(s, a, arch(a)), to_b(s, b, arch(b)), to_b(s, b, roof_h(b) - 0.04), to_b(s, a, roof_h(a) - 0.04)])
        bars.add(to_b(s, a, arch(a)), to_b(s, b, arch(b)), 0.16, 0.18)
        bars.add(to_b(s, a, roof_h(a) - 0.06), to_b(s, b, roof_h(b) - 0.06), 0.16, 0.10)
        bars.add(to_b(s, a, arch(a)), to_b(s, a, roof_h(a) - 0.04), 0.05, 0.06)
    for side in (1, -1):
        for a, b in ((half, 5.10), (5.10, 6.40), (6.40, WALL_IN)):
            low = 2.55 if a > 5.0 else 3.10
            add_poly(panel, [to_b(s, side * a, low), to_b(s, side * b, low), to_b(s, side * b, roof_h(b)), to_b(s, side * a, roof_h(a))])
        for t in (half, 5.10, 6.40, WALL_IN - 0.05):
            bars.add(to_b(s, side * t, 0.0 if t > 5.0 else arch(half)), to_b(s, side * t, roof_h(t)), 0.12, 0.12)
        bars.add(to_b(s, side * half, 3.10), to_b(s, side * 5.10, 3.10), 0.10, 0.12)
        bars.add(to_b(s, side * 5.10, 2.55), to_b(s, side * WALL_IN, 2.55), 0.10, 0.12)
    obj = new_obj(col, f"BH_{colour}Gable", pane, mats[f"{colour.lower()}_gable"], uv_scale=0.4, keep_uv=False)
    if obj:
        obj.visible_shadow = False
    new_obj(col, f"BH_{colour}GablePanels", panel, mats["steel"], uv_scale=0.6)
    bars.link(col, f"BH_{colour}GableBars", mats["steel_bars"])


def _bell_lamps(col: bpy.types.Collection, mats: Mats, lamps: list[dict]) -> None:
    """Blue enamel bells with white insides, hung over the middle of each platform."""
    blue, white, bulb = bmesh.new(), bmesh.new(), bmesh.new()
    rods = Bars()
    for sa in TRUSSES[:-1]:
        for side in (1, -1):
            s, t, h = sa + BAY / 2.0, side * 3.90, 3.36
            def ring(bm: bmesh.types.BMesh, r1: float, r2: float, h0: float, h1: float, cap: bool = False) -> None:
                bmesh.ops.create_cone(bm, cap_ends=cap, segments=20, radius1=r1, radius2=r2, depth=h1 - h0, matrix=Matrix.Translation(to_b(s, t, (h0 + h1) / 2)))
            for r1, r2, h0, h1 in ((0.30, 0.26, 0.0, 0.05), (0.26, 0.16, 0.05, 0.13), (0.16, 0.085, 0.13, 0.17), (0.085, 0.08, 0.17, 0.40), (0.08, 0.03, 0.40, 0.44)):
                ring(blue, r1, r2, h + h0, h + h1)
            for r1, r2, h0, h1 in ((0.293, 0.253, -0.002, 0.045), (0.253, 0.05, 0.045, 0.115)):
                ring(white, r1, r2, h + h0, h + h1)
            bmesh.ops.create_icosphere(bulb, subdivisions=2, radius=0.055, matrix=Matrix.Translation(to_b(s, t, h + 0.04)))
            rods.add(to_b(s, t, h + 0.42), to_b(s, t, roof_h(t)), 0.022, 0.022)
            lamps.append({"type": "POINT", "pos": tuple(to_b(s, t, h - 0.10)), "energy": 38.0, "color": (1.0, 0.93, 0.80), "radius": 0.30})
    for bm in (blue, white):
        for face in bm.faces:
            face.smooth = True
    new_obj(col, "BH_LampBlue", blue, mats["enamel_blue"])
    new_obj(col, "BH_LampWhite", white, mats["enamel_white"])
    new_obj(col, "BH_LampBulb", bulb, mats["lamp_bulb"])
    rods.link(col, "BH_LampRods", mats["enamel_blue"])
