"""North front as mapped: portal glass on the street line, six round doors, drooping canopy and the north legs of the offices."""
import math
from mathutils import Vector
from hbf_mesh import HALL_EAST, HALL_WEST, PORTAL_SLOPE, MeshBucket, portal_t, to_blender

DOORS = (-15.2, -6.2, -1.9, 2.5, 6.9, 15.9)
DOOR_R = 1.95
DOOR_TOP = 2.7
BEAM_Z = 3.4
NET_TOP = 21.9
NET_ROWS = (4.78, 6.3, 7.9, 9.3, 10.9, 12.55, 14.05, 15.5, 17.3, 18.9, 20.4, NET_TOP)
CANOPY_OUT = 15.5
# Canopy rim, measured in two views: from the far west horn to the east horn, t = base + slope * s
RIM_LINE = (-102.43, 0.303)
RIM = ((-14.1, 19.85), (-10.0, 22.1), (-4.9, 23.65), (0.5, 24.1), (5.5, 24.5), (13.5, 23.75), (19.4, 22.1))
BRIDGE_T, BRIDGE_Z = -82.6, 19.6
HALL_MID = 0.5 * (HALL_WEST + HALL_EAST)

# Office legs: inner and outer face, mapped north end (t at the inner face, slope), south end, column rows
LEGS = {
    -1.0: {"inner": -17.9, "outer": -41.4, "north": (-101.0, 0.397), "south": -52.0, "cols": (-46.3, -9.0, 7), "beams": (9.0, 15.3, 21.4), "low": -20.0},
    1.0: {"inner": 21.7, "outer": 41.2, "north": (-76.8, 0.07), "south": -38.0, "cols": (-48.7, -9.1, 4), "beams": (8.8, 12.95, 21.4), "low": 25.6},
}
LOW_Z, TOP_Z = 8.5, 46.0


def _at(s: float, z: float, off: float = 0.0) -> Vector:
    """Point on the portal line; `off` metres outward (north)."""
    k = 1.0 / math.hypot(1.0, PORTAL_SLOPE)
    return to_blender(s + off * PORTAL_SLOPE * k, portal_t(-1.0, s) - off * k, z)


def _glass_and_net(b: MeshBucket, phone: bool) -> None:
    w, e = HALL_WEST, HALL_EAST
    b.quad("glass_portal", [_at(e, BEAM_Z, 0.04), _at(w, BEAM_Z, 0.04), _at(w, NET_TOP, 0.04), _at(e, NET_TOP, 0.04)])
    b.quad("glass_portal_in", [_at(w, BEAM_Z, -0.04), _at(e, BEAM_Z, -0.04), _at(e, NET_TOP, -0.04), _at(w, NET_TOP, -0.04)])
    s = -11.3 - 2.07 * 2
    while s < e:
        b.tube("steel_dark", _at(s, BEAM_Z), _at(s, NET_TOP), 0.035, 4)
        s += 2.07 * (3 if phone else 1)
    for z in NET_ROWS:
        b.tube("steel_dark", _at(w, z), _at(e, z), 0.052, 4)
    mid, d = 0.5 * (_at(w, BEAM_Z) + _at(e, BEAM_Z)), _at(e, BEAM_Z) - _at(w, BEAM_Z)
    b.box("steel_dark", mid, (d.length, 0.42, 0.28), yaw=math.atan2(d.y, d.x))


def _doors(b: MeshBucket, phone: bool) -> None:
    n = 10 if phone else 20
    lean = math.atan(PORTAL_SLOPE)
    for s in DOORS:
        c = _at(s, 0.0)
        b.cylinder("steel_dark", c + Vector((0, 0, DOOR_TOP + 0.35)), DOOR_R + 0.12, DOOR_R + 0.12, 0.7, n)
        # Two curved side leaves; the way through stays open on both sides
        for start in (-0.62, math.pi - 0.62):
            pts = [c + Vector((DOOR_R * math.cos(start + 1.24 * i / 5 - lean), DOOR_R * math.sin(start + 1.24 * i / 5 - lean), 0.28)) for i in range(6)]
            up = Vector((0, 0, DOOR_TOP - 0.28))
            for p0, p1 in zip(pts, pts[1:]):
                b.quad("glass_clear", [p0, p1, p1 + up, p0 + up])
            for p in (pts[0], pts[-1]):
                b.tube("steel_dark", p, p + up, 0.035, 4)
    # Fixed glass between the drums
    stops = [HALL_WEST, *[v for s in DOORS for v in (s - DOOR_R * 0.92, s + DOOR_R * 0.92)], HALL_EAST]
    for s0, s1 in zip(stops[::2], stops[1::2]):
        if s1 - s0 > 0.4:
            b.quad("glass_clear", [_at(s0, 0.28), _at(s1, 0.28), _at(s1, BEAM_Z), _at(s0, BEAM_Z)])


def _canopy(b: MeshBucket, phone: bool, vault_pt) -> None:
    """Roof in front of the portal: narrows and droops from the hall vault to its rim."""
    steps, rows = (12, 3) if phone else (22, 5)

    def pt(q: float, v: float) -> Vector:
        s_hall = HALL_MID + q * 0.5 * (HALL_EAST - HALL_WEST)
        inner = vault_pt(portal_t(-1.0, s_hall), q, 0.1)
        s = RIM[0][0] + 0.5 * (q + 1.0) * (RIM[-1][0] - RIM[0][0])
        z = next(z0 + (z1 - z0) * (s - s0) / (s1 - s0) for (s0, z0), (s1, z1) in zip(RIM, RIM[1:]) if s <= s1 + 1e-6)
        rim = to_blender(s, RIM_LINE[0] + RIM_LINE[1] * s, z)
        return inner.lerp(rim, v)

    for i in range(steps):
        q0, q1 = -1.0 + 2.0 * i / steps, -1.0 + 2.0 * (i + 1) / steps
        for j in range(rows + 1):
            b.tube("steel_structural", pt(q0, j / rows), pt(q1, j / rows), 0.17 if j in (0, rows) else 0.10, 5)
        b.quad("glass_vault", [pt(q0, 0.0), pt(q0, 1.0), pt(q1, 1.0), pt(q1, 0.0)])
        b.tube("steel_dark", pt(q0, 0.0), pt(q0, 1.0), 0.24 if i == 0 else 0.052, 5)
    b.tube("steel_dark", pt(1.0, 0.0), pt(1.0, 1.0), 0.24, 5)


def _plaza(b: MeshBucket, phone: bool) -> None:
    w, e = -28.0, 32.0
    for off0, off1, z0, z1 in ((-0.8, CANOPY_OUT + 18.0, 0.28, 0.28), (CANOPY_OUT + 18.0, CANOPY_OUT + 28.0, 0.28, 0.04)):
        n = [to_blender(s, portal_t(-1.0, s) - off1, z1) for s in (w, e)]
        f = [to_blender(s, portal_t(-1.0, s) - off0, z0) for s in (w, e)]
        b.quad("plaza_granite", [f[0], f[1], n[1], n[0]])
    b.cylinder("steel_dark", to_blender(0.0, -95.0, 2.1), 0.09, 0.09, 4.2, 10)
    lean = -math.atan(PORTAL_SLOPE)
    for s in (-16.0, -7.0, 7.0, 16.0):
        b.box("granite_dark", _at(s, 0.54, 13.5), (3.8, 0.9, 0.52), yaw=lean)
    if not phone:
        for s in range(-16, 21, 4):
            b.cylinder("stainless", _at(float(s), 0.72, 6.5), 0.06, 0.06, 0.90, 8)


def _bridge(b: MeshBucket) -> None:
    """Glazed footbridge between the two offices, just inside the portal."""
    mid, length = 0.5 * (LEGS[-1.0]["inner"] + LEGS[1.0]["inner"]), LEGS[1.0]["inner"] - LEGS[-1.0]["inner"]
    b.box("steel_dark", to_blender(mid, BRIDGE_T, BRIDGE_Z + 0.52), (length, 3.2, 1.04))
    for side in (-1.55, 1.55):
        b.box("steel_dark", to_blender(mid, BRIDGE_T + side, BRIDGE_Z + 3.05), (length, 0.12, 0.16))
        ends = [to_blender(s, BRIDGE_T + side, BRIDGE_Z + 1.04) for s in (LEGS[-1.0]["inner"], LEGS[1.0]["inner"])]
        b.quad("glass_clear", [ends[0], ends[1], ends[1] + Vector((0, 0, 2.0)), ends[0] + Vector((0, 0, 2.0))])


def _leg_ring(leg: dict, inner: float, outer: float, grow: float = 0.0) -> list[tuple[float, float]]:
    base, slope = leg["north"]
    ends = [base + slope * (s - leg["inner"]) - grow for s in (inner, outer)]
    return [(inner, ends[0]), (outer, ends[1]), (outer, leg["south"] + grow), (inner, leg["south"] + grow)]


def _office_leg(b: MeshBucket, side: float, phone: bool) -> None:
    leg = LEGS[side]
    inner, outer, low = leg["inner"], leg["outer"], leg["low"]
    b.prism("granite_hall", _leg_ring(leg, low, outer), 0.0, 0.28)
    b.prism("glass_curtain", _leg_ring(leg, low, outer - side * 0.05), 0.28, LOW_Z)
    b.prism("glass_curtain", _leg_ring(leg, inner, outer), LOW_Z, TOP_Z)
    b.prism("steel_structural", _leg_ring(leg, inner - side * 0.3, outer + side * 0.3, 0.3), LOW_Z - 0.35, LOW_Z + 0.35)
    for z in (15.3, 21.4, 28.0, 34.0, 40.0, 45.7):
        b.prism("steel_structural", _leg_ring(leg, inner - side * 0.3, outer + side * 0.3, 0.3), z - 0.32, z + 0.32)
    if not phone:
        for z in (12.0, 18.4, 24.8, 31.0, 37.0, 42.8):
            b.prism("steel_dark", _leg_ring(leg, inner - side * 0.03, outer + side * 0.03, 0.03), z - 0.07, z + 0.07)
    # Free column row on the hall side and the beams that tie it
    line = HALL_WEST if side < 0.0 else HALL_EAST
    t0, step, count = leg["cols"]
    rows = [t0 + step * i for i in range(count)]
    for t in rows:
        b.box("steel_structural", to_blender(line, t, 0.5 * TOP_Z), (0.56, 0.56, TOP_Z))
        b.box("steel_structural", to_blender(outer + side * 0.25, t, 0.5 * TOP_Z), (0.56, 0.56, TOP_Z))
    for z in leg["beams"]:
        b.box("steel_structural", to_blender(line, 0.5 * (rows[0] + rows[-1]), z), (0.4, abs(rows[-1] - rows[0]), 0.7))
    for s, t in _leg_ring(leg, inner, outer, 0.2)[:2]:
        b.box("steel_structural", to_blender(s, t, 0.5 * TOP_Z), (0.52, 0.52, TOP_Z))


def build_north_front(b: MeshBucket, phone: bool, vault_pt) -> None:
    _glass_and_net(b, phone)
    _doors(b, phone)
    _canopy(b, phone, vault_pt)
    _plaza(b, phone)
    _bridge(b)
    for side in (-1.0, 1.0):
        _office_leg(b, side, phone)
