"""South front as mapped: portal glass on the street line, round doors, rising canopy, the two office fronts and the square."""
import math
from mathutils import Vector
from hbf_mesh import PORTAL_SLOPE, TOWER_FACE, MeshBucket, portal_t, to_blender
from hbf_trains import park_car

GLASS_W, GLASS_E = -19.0, TOWER_FACE[1.0]
DOORS, DOOR_R, DOOR_TOP, BEAM_Z = (-9.0, -4.6, -0.2, 4.1, 8.4, 12.8), 1.95, 3.0, 3.76
NET_TOP = 21.9
NET_ROWS = tuple(4.14 + 2.9 * k for k in range(7))
# Canopy rim from the west horn to the east horn: s, t, height
RIM = ((-16.7, 92.0, 22.3), (-11.0, 93.6, 25.0), (-5.0, 95.2, 26.7), (1.0, 96.7, 27.3), (7.0, 98.3, 26.6), (13.0, 99.9, 24.6), (19.0, 101.4, 20.9))
# Office fronts to the square: inner and outer corner; the legs run back to the bridge storeys.
FRONTS = {-1.0: ((-19.0, 72.0), (-40.0, 63.0)), 1.0: ((22.8, 89.0), (43.2, 98.0))}
LEG_NORTH = 40.0
FLOORS = tuple(44.25 - 6.85 * k for k in range(6))
COLUMNS = (0.0, 0.41, 0.59, 1.0)
TOP_Z = 46.0
# Light grey stair tower west of the offices, clear of them; its corner nearest the square, turned with the street line
STAIR_TOWER, STAIR_SIZE, STAIR_TOP = (-45.1, 60.0), (4.9, 8.0), 44.6
_K = 1.0 / math.hypot(1.0, PORTAL_SLOPE)
LEAN = -math.atan(PORTAL_SLOPE)


def _at(s: float, z: float, off: float = 0.0) -> Vector:
    """Point on the portal line; `off` metres outward (south)."""
    return to_blender(s - off * PORTAL_SLOPE * _K, portal_t(1.0, s) + off * _K, z)


def _portal(b: MeshBucket, phone: bool) -> None:
    w, e = GLASS_W, GLASS_E
    b.quad("glass_portal", [_at(w, BEAM_Z, 0.04), _at(e, BEAM_Z, 0.04), _at(e, NET_TOP, 0.04), _at(w, NET_TOP, 0.04)])
    b.quad("glass_portal_in", [_at(e, BEAM_Z, -0.04), _at(w, BEAM_Z, -0.04), _at(w, NET_TOP, -0.04), _at(e, NET_TOP, -0.04)])
    s = w + 0.4
    while s < e:
        b.tube("hall_steel", _at(s, BEAM_Z), _at(s, NET_TOP), 0.035, 4)
        s += 1.86 * (3 if phone else 1)
    for z in NET_ROWS:
        b.tube("hall_steel", _at(w, z), _at(e, z), 0.05, 4)
    b.box("hall_steel", 0.5 * (_at(w, BEAM_Z) + _at(e, BEAM_Z)), ((e - w) / _K, 0.42, 0.28), yaw=LEAN)

    n = 10 if phone else 20
    for s in DOORS:
        c = _at(s, 0.0)
        b.cylinder("hall_steel", c + Vector((0, 0, DOOR_TOP + 0.32)), DOOR_R + 0.12, DOOR_R + 0.12, 0.64, n)
        for start in (-0.62, math.pi - 0.62):  # Two curved side leaves; the way through stays open
            pts = [c + Vector((DOOR_R * math.cos(start + 1.24 * i / 5 + LEAN), DOOR_R * math.sin(start + 1.24 * i / 5 + LEAN), 0.28)) for i in range(6)]
            up = Vector((0, 0, DOOR_TOP - 0.28))
            for p0, p1 in zip(pts, pts[1:]):
                b.quad("glass_clear", [p0, p1, p1 + up, p0 + up])
            for p in (pts[0], pts[-1]):
                b.tube("hall_steel", p, p + up, 0.035, 4)
    stops = [w, *[v for s in DOORS for v in (s - DOOR_R * 0.92, s + DOOR_R * 0.92)], e]
    for s0, s1 in zip(stops[::2], stops[1::2]):
        if s1 - s0 > 0.2:
            b.quad("glass_clear", [_at(s0, 0.28), _at(s1, 0.28), _at(s1, BEAM_Z), _at(s0, BEAM_Z)])


def _canopy(b: MeshBucket, phone: bool, vault_pt) -> None:
    """Glass roof in front of the portal: long and high, a steel horn on either side."""
    steps, rows = (12, 4) if phone else (24, 7)

    def pt(q: float, v: float) -> Vector:
        s = 0.5 * (GLASS_W + GLASS_E) + q * 0.5 * (GLASS_E - GLASS_W)
        inner = vault_pt(portal_t(1.0, s), q, 0.1)
        x = 0.5 * (q + 1.0) * (len(RIM) - 1)
        i = min(int(x), len(RIM) - 2)
        r0, r1 = Vector(RIM[i]), Vector(RIM[i + 1])
        return inner.lerp(to_blender(*r0.lerp(r1, x - i)), v)

    for i in range(steps):
        q0, q1 = -1.0 + 2.0 * i / steps, -1.0 + 2.0 * (i + 1) / steps
        for j in range(rows + 1):
            b.tube("steel_light", pt(q0, j / rows), pt(q1, j / rows), 0.22 if j in (0, rows) else 0.13, 5)
        b.quad("glass_vault", [pt(q0, 0.0), pt(q0, 1.0), pt(q1, 1.0), pt(q1, 0.0)])
        if i:
            b.tube("steel_structural", pt(q0, 0.0), pt(q0, 1.0), 0.09, 5)
        if phone:
            continue
        for j in range(1, rows + 1):  # Lower layer of the lattice: slanting rods down from every joint
            low = 0.5 * (pt(q0, (j - 1) / rows) + pt(q1, j / rows)) - Vector((0, 0, 0.85))
            b.tube("steel_structural", pt(q0, (j - 1) / rows), low, 0.05, 4)
            b.tube("steel_structural", low, pt(q1, j / rows), 0.05, 4)
            b.tube("steel_structural", low, 0.5 * (pt(q1, (j - 1) / rows) + pt(2.0 * q1 - q0, j / rows)) - Vector((0, 0, 0.85)) if i < steps - 1 else pt(q1, (j - 0.5) / rows), 0.05, 4)
    for q in (-1.0, 1.0):
        b.tube("steel_structural", pt(q, 0.0), pt(q, 1.0), 0.42, 6)


def _leg(b: MeshBucket, side: float, phone: bool) -> None:
    (s0, t0), (s1, t1) = FRONTS[side]
    ring = [(s0, t0), (s1, t1), (s1, LEG_NORTH), (s0, LEG_NORTH)]
    inset = [(s0 + side * 0.5, t0 - 0.6), (s1 - side * 0.5, t1 - 0.6), (s1 - side * 0.5, LEG_NORTH), (s0 + side * 0.5, LEG_NORTH)]
    b.prism("granite_hall", ring, 0.0, 0.28)
    b.prism("glass_curtain", inset, 0.28, TOP_Z)
    for z in FLOORS:
        b.prism("concrete_smooth", [(s + (0.08 * side if s == inset[0][0] else -0.08 * side), t - 0.08 if t > LEG_NORTH else t + 0.08) for s, t in inset], z - 0.2, z + 0.2)
        if not phone:
            b.prism("warm_shelf", [(s + (0.6 * side if s == inset[0][0] else -0.6 * side), t - 0.6 if t > LEG_NORTH else t) for s, t in inset], z - 0.36, z - 0.26)

    def front(f: float) -> tuple[float, float]:
        return s0 + (s1 - s0) * f, t0 + (t1 - t0) * f

    yaw, length = math.atan2(-(t1 - t0), s1 - s0), math.hypot(s1 - s0, t1 - t0)
    mid = front(0.5)
    for z in (*FLOORS, TOP_Z):
        b.box("steel_light", to_blender(*mid, z), (length + 0.5, 0.62, 0.52), yaw=yaw)
        for s, t in ((s0, t0), (s1, t1)):
            b.box("steel_light", to_blender(s, 0.5 * (t + LEG_NORTH), z), (0.62, t - LEG_NORTH, 0.52))
    for f in COLUMNS:
        b.box("steel_light", to_blender(*front(f), 0.5 * TOP_Z), (0.62, 0.62, TOP_Z), yaw=yaw)
    for s, t in ((s0, t0), (s1, t1)):
        n = max(2, round((t - LEG_NORTH) / 8.0))
        for i in range(1, n + 1):
            b.box("steel_light", to_blender(s, t + (LEG_NORTH - t) * i / n, 0.5 * TOP_Z), (0.56, 0.56, TOP_Z))
    if phone:
        return
    # Each bay has its own dark frame inside the steel
    edge = Vector((math.sin(-yaw), -math.cos(yaw), 0.0)) * 0.12
    for z in FLOORS:
        for dz in (-0.42, 0.42):
            b.box("steel_dark", to_blender(*mid, z + dz) + edge, (length - 0.5, 0.2, 0.3), yaw=yaw)
    for f in COLUMNS:
        for df in (-0.021, 0.021):
            if 0.0 < f + df < 1.0:
                b.box("steel_dark", to_blender(*front(f + df), 0.5 * TOP_Z) + edge, (0.28, 0.2, TOP_Z - 0.4), yaw=yaw)
    # Window grid of the two wide bays and the narrow one between them
    out = Vector((math.sin(-yaw), -math.cos(yaw), 0.0)) * -0.46
    for f0, f1, count in ((0.0, 0.41, 5), (0.41, 0.59, 2), (0.59, 1.0, 5)):
        for i in range(1, count):
            p = to_blender(*front(f0 + (f1 - f0) * i / count), 0.0) - out * -1.0
            b.box("steel_dark", p + Vector((0, 0, 0.5 * TOP_Z)), (0.13, 0.12, TOP_Z - 0.6), yaw=yaw)
    for z0 in FLOORS:
        for k in (1, 2, 3):
            z = z0 - 6.85 * k / 4.0
            if z > 0.6:
                b.box("steel_dark", to_blender(*mid, z) + out, (length - 0.8, 0.12, 0.13), yaw=yaw)


def _stair_tower(b: MeshBucket, phone: bool) -> None:
    (s, t), (wide, deep) = STAIR_TOWER, STAIR_SIZE
    u, v = (-_K, -PORTAL_SLOPE * _K), (PORTAL_SLOPE * _K, -_K)
    ring = [(s, t), (s + u[0] * wide, t + u[1] * wide)]
    ring += [(p + v[0] * deep, q + v[1] * deep) for p, q in ring[::-1]]
    b.prism("tower_panel", ring, 0.0, STAIR_TOP)
    cs, ct = 0.25 * sum(p[0] for p in ring), 0.25 * sum(p[1] for p in ring)
    grow = [(cs + (p - cs) * 1.012, ct + (q - ct) * 1.012) for p, q in ring]
    z = 3.4
    while z < STAIR_TOP:
        b.prism("steel_dark", grow, z - 0.05, z + 0.05)
        z += 3.4 if not phone else 6.8
    for i in range(4):
        (p0, q0), (p1, q1) = grow[i], grow[(i + 1) % 4]
        for f in (0.0, 0.5):
            b.tube("steel_dark", to_blender(p0 + (p1 - p0) * f, q0 + (q1 - q0) * f, 0.0), to_blender(p0 + (p1 - p0) * f, q0 + (q1 - q0) * f, STAIR_TOP), 0.05, 4)
    b.cylinder("steel_dark", to_blender(cs, ct, STAIR_TOP + 1.0), 0.05, 0.05, 2.0, 6)


CLOCK = (0.8, 82.0)
FLAGS, FLAG_T = (-28.2, -26.4, -24.1), 81.0
BENCHES = tuple((s, 82.0) for s in (-7.3, -3.0, 0.4, 5.6, 12.0, 16.5))
SEATS = ((-10.5, 103.0), (-4.0, 104.5), (6.0, 107.0), (12.5, 108.5))


TAXIS = ((-12.4, "taxi_ivory"), (-6.9, "taxi_ivory"), (-1.6, "ice_white"), (6.6, "taxi_ivory"), (12.6, "ice_white"), (20.4, "taxi_sign"))
UMBRELLAS = ((-46.5, 71.5), (-43.8, 72.3), (-41.0, 73.2), (-38.2, 74.1))


def _square(b: MeshBucket, phone: bool) -> None:
    w, e = -48.0, 48.0
    for off0, off1, z0, z1 in ((-0.8, 62.0, 0.28, 0.28), (62.0, 72.0, 0.28, 0.04)):
        f = [_at(s, z0, off0) for s in (w, e)]
        n = [_at(s, z1, off1) for s in (w, e)]
        b.quad("plaza_granite", [n[0], n[1], f[1], f[0]])
    b.cylinder("steel_dark", to_blender(*CLOCK, 2.6), 0.1, 0.1, 5.0, 10)
    for s, t in BENCHES:  # Granite blocks along the taxi stand
        b.box("granite_light", to_blender(s, t, 0.58), (1.35, 0.6, 0.6), bevel=0.03)
    for s, t in SEATS:
        b.box("granite_dark", to_blender(s, t, 0.5), (3.8, 0.9, 0.44), yaw=LEAN, bevel=0.03)
        b.box("wood_bench", to_blender(s, t, 0.75), (3.6, 0.8, 0.06), yaw=LEAN)
    for s, paint in TAXIS:  # The taxi stand between the granite blocks and the doors
        park_car(b, "taxi", to_blender(s, 78.9 + PORTAL_SLOPE * max(0.0, s - 6.0), 0.28), LEAN if s > 6.0 else 0.0, paint, phone)
    for s, t in UMBRELLAS:  # Closed sunshades of a cafe
        b.cylinder("hall_steel", to_blender(s, t, 1.55), 0.035, 0.035, 2.55, 6)
        b.cylinder("red_accent", to_blender(s, t, 2.1), 0.24, 0.07, 1.6, 8)
    for k, s in enumerate(FLAGS):
        b.cylinder("stainless", to_blender(s, FLAG_T, 4.8), 0.05, 0.07, 9.1, 8)
        top, n = 9.1, 5
        for i in range(n):  # The cloth hangs in soft folds
            z0, z1 = top - 2.9 * i / n, top - 2.9 * (i + 1) / n
            wave = [(0.12 + 0.62 * math.sin(1.1 + 0.55 * j), 0.13 * math.sin(2.2 * j + k)) for j in (i, i + 1)]
            q = [to_blender(s, FLAG_T, z0), to_blender(s + wave[0][0], FLAG_T + wave[0][1], z0 - 0.2),
                 to_blender(s + wave[1][0], FLAG_T + wave[1][1], z1 - 0.2), to_blender(s, FLAG_T, z1)]
            mat = ("ice_white", "plant_green", "ice_white")[k]
            b.quad(mat, q)
            b.quad(mat, q[::-1])


def build_south_front(b: MeshBucket, phone: bool, vault_pt) -> None:
    _portal(b, phone)
    _canopy(b, phone, vault_pt)
    for side in (-1.0, 1.0):
        _leg(b, side, phone)
    _stair_tower(b, phone)
    _square(b, phone)
