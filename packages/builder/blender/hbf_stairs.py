"""Six flights from the first floor galleries up to the platforms, each a fixed stair beside a moving stair."""
import math
from dataclasses import dataclass
from mathutils import Vector
from hbf_hall_fixtures import escalator_run, gallery_balustrade
from hbf_mesh import STADTBAHN_Z, MeshBucket, to_blender
from hbf_tracks import PLATFORMS, curve_pt, curve_xy, plat_edges

OG_Z = 4.65
FOOT_S, RUN, HEAD_ROOM = 19.0, 10.9, 4.0  # First step, length of the flight, and where the opening above it begins
HALF_W, STAIR_W, ESC_W = 1.9, 1.9, 1.45
DECK_LOW = STADTBAHN_Z - 0.78


@dataclass(frozen=True)
class Flight:
    platform: str
    side: float  # -1 west of the hall, 1 east
    a_foot: float
    off: float

    def at(self, d: float, v: float, z: float) -> Vector:
        """Point d metres up the flight and v metres south of its middle."""
        return curve_pt(self.a_foot + self.side * d, self.off + v, z)

    @property
    def top_z(self) -> float: return PLATFORMS[self.platform][3]

    def hole(self) -> tuple[float, float, float, float]:
        """Opening in deck and platform: from and to along the curve, from and to across it."""
        ends = sorted((self.a_foot + self.side * HEAD_ROOM, self.a_foot + self.side * RUN))
        return ends[0], ends[1], self.off - HALF_W, self.off + HALF_W


def _flight(platform: str, side: float) -> Flight:
    a, off = side * FOOT_S, 0.0
    for _ in range(20):
        off = round(0.5 * sum(plat_edges(platform, a)), 2)
        a += side * FOOT_S - curve_xy(a, off)[0]
    return Flight(platform, side, a, off)


FLIGHTS = tuple(_flight(p, side) for p in PLATFORMS for side in (-1.0, 1.0))


def lobby_bays(side: float, bay_w: float) -> dict[int, tuple[float, float]]:
    """First floor shop bays that are the way to a flight instead, with the opening in the wall behind each."""
    out = {}
    for f in FLIGHTS:
        if f.side == side:
            t = -f.at(25.3 - FOOT_S, 0.0, 0.0).y
            out[round(t / bay_w)] = (t - HALF_W - 0.25, t + HALF_W + 0.25)
    return out


def fixed_stair(b: MeshBucket, bot: Vector, top: Vector, width: float, steps: int, soffit: float = 0.36, body: str = "concrete_column") -> None:
    """Straight stone flight between two floors, with a soffit `soffit` metres deep and two handrails. A deep one gets side strings."""
    d = top - bot
    run = math.hypot(d.x, d.y)
    yaw, u = math.atan2(d.y, d.x), Vector((d.x / run, d.y / run, 0.0))
    n, tread, rise = Vector((-u.y, u.x, 0.0)), run / steps, d.z / steps
    for i in range(steps):
        # The top of the last step is the floor above
        b.box("granite_dark", bot + u * (tread * (i + 0.5)) + Vector((0, 0, rise * (i + 0.5))), (tread * 1.02, width, rise), yaw=yaw)
    pitch = -math.atan2(d.z, run)
    b.box(body, 0.5 * (bot + top) - Vector((0, 0, 0.14 + 0.5 * soffit)), (d.length, width, soffit), yaw=yaw, pitch=pitch)
    for side in (-0.5, 0.5):
        if soffit > 0.5:  # The string covers the ends of the steps
            b.box(body, 0.5 * (bot + top) + n * (side * (width + 0.06)) + Vector((0, 0, 0.12 - 0.5 * soffit)), (d.length, 0.06, soffit + 0.5), yaw=yaw, pitch=pitch)
        rail = n * (side * width) + Vector((0, 0, 0.95))
        b.tube("stainless", bot + rail, top + rail, 0.03, 6)


def _casing(b: MeshBucket, f: Flight) -> None:
    """Walls beside the flight, from the wall behind the lobby to the platform."""
    slope = (f.top_z - OG_Z) / RUN
    wall, d0 = HALF_W, 25.0 - FOOT_S
    for v in (-wall, wall):
        flip = (v > 0.0) == (f.side > 0.0)
        for a, c, z0a, z0c, z1 in ((d0, RUN, OG_Z + slope * d0 - 0.7, f.top_z - 0.7, DECK_LOW), (HEAD_ROOM, RUN, DECK_LOW, DECK_LOW, f.top_z)):
            for out, flipped in ((0.0, flip), (0.12, not flip)):
                w = v + math.copysign(out, v)
                q = [f.at(a, w, min(z0a, z1)), f.at(c, w, min(z0c, z1)), f.at(c, w, z1), f.at(a, w, z1)]
                b.quad("warm_well_wall", q[::-1] if flipped else q)
    s, z1 = f.side * 25.3, OG_Z + slope * (25.15 - FOOT_S) - 0.2
    t = -f.at(25.3 - FOOT_S, 0.0, 0.0).y
    b.box("warm_well_wall", to_blender(s, t, 0.5 * (OG_Z + z1)), (0.3, 2.0 * wall + 0.6, z1 - OG_Z))  # Closes the space under the flight
    for v in (-wall - 0.24, wall + 0.24):
        b.box("warm_well_wall", to_blender(s, t + v, 0.5 * (OG_Z + 9.2)), (0.3, 0.36, 9.2 - OG_Z))
    for d, z0, z1, face in ((HEAD_ROOM, DECK_LOW, f.top_z, 1.0), (RUN, f.top_z - 0.7, f.top_z, -1.0)):
        q = [f.at(d, -wall, z0), f.at(d, wall, z0), f.at(d, wall, z1), f.at(d, -wall, z1)]
        b.quad("warm_well_wall", q if face * f.side > 0.0 else q[::-1])


def build_flights(b: MeshBucket, phone: bool) -> None:
    for f in FLIGHTS:
        stair_v, esc_v = -HALF_W + STAIR_W * 0.5, HALF_W - 0.12 - ESC_W * 0.5
        fixed_stair(b, f.at(0.0, stair_v, OG_Z), f.at(RUN, stair_v, f.top_z), STAIR_W - 0.04, 18 if phone else 36)
        escalator_run(b, f.at(0.0, esc_v, OG_Z), f.at(RUN, esc_v, f.top_z), ESC_W, phone)
        _casing(b, f)
        z = f.top_z
        rail = HALF_W + 0.1
        for p, q in (((HEAD_ROOM, -rail), (RUN, -rail)), ((HEAD_ROOM, rail), (RUN, rail)), ((HEAD_ROOM - 0.1, -rail), (HEAD_ROOM - 0.1, rail))):
            gallery_balustrade(b, f.at(*p, z), f.at(*q, z))


def lobby_sign(b: MeshBucket, side: float, t: float) -> None:
    """Blue sign on the lintel over the way to the platforms, read from the hall."""
    s, z, hw, hh = side * 19.62, OG_Z + 3.86, 2.6, 0.38
    b.box("db_blue", to_blender(s, t, z), (0.14, 2.0 * hw + 0.1, 2.0 * hh + 0.08))
    x = s - side * 0.08
    q = [to_blender(x, t - side * hw, z - hh), to_blender(x, t + side * hw, z - hh), to_blender(x, t + side * hw, z + hh), to_blender(x, t - side * hw, z + hh)]
    b.quad("sign_upper_dir", q, (0.0, 0.0, 1.0, 1.0))
