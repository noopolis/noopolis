"""The two domed towers of the Gendarmenmarkt, from laser heights of the city and a measured drawing of 1819.

Both have the same design: a cross with a porch of six columns to the north, east and south, a square block over it with a
seated group on each corner, a round drum with twelve columns and a ribbed dome. `u` runs to the east, `v` to the north.
"""
import math
from dataclasses import dataclass
import numpy as np
from masonry_figures import Figures
from masonry_carving import east_scene
from masonry_mesh import Masonry, Round, Side
from masonry_orders import baluster, brackets, capital, column, crowned, entablature, flight, frame, gable, pilaster, vase

FLOOR, SPRING, EAVE, APEX = 1.6, 13.4, 15.75, 21.8  # Porch floor, top of the capitals, cornice and gable.
COLUMNS = [(k - 2.5) * 4.72 for k in range(6)]
ROW, FRONT, EDGE = 19.2, 17.35, 20.0  # The column row, the wall behind it and the edge of the floor, from the axis.
HALF, FLOOR_HALF = 12.2, 12.8  # Half the width of an arm and of its floor.
FRIEZE, REACH = ROW + 0.52, 0.86
RECESS, INNER = 6.2, 11.6  # Half the width of the deep hall of the east porch, and its back wall.
TWELVE = [math.radians(15 + 30 * k) for k in range(12)]


@dataclass(frozen=True)
class Tower:
    """What differs between the two."""
    lift: float  # How much higher its square block and all above stand.
    dome: tuple[tuple[float, float], ...]  # The dome's outline from its foot, as measured.
    attic: float  # The top of the low walls beside the gables.
    raised: str  # The gilded figure.


FRENCH = Tower(0.0, ((6.45, 49.0), (6.2, 49.4), (6.02, 50.2), (5.95, 51.6), (5.82, 53.0), (5.5, 54.4), (5.15, 55.3), (4.62, 56.1), (3.95, 56.95), (3.15, 57.7), (2.3, 58.3), (1.85, 58.55)), 18.35, "raised")
GERMAN = Tower(0.45, ((6.6, 49.4), (6.3, 49.7), (6.02, 50.4), (5.9, 52.0), (5.8, 53.3), (5.56, 54.5), (5.2, 55.4), (4.7, 56.3), (4.05, 57.1), (3.3, 57.95), (2.4, 58.7), (1.95, 58.95)), 18.8, "raised")


def cross(half: float, front: float) -> list[tuple[float, float]]:
    """The outline of the cross, to the left round, whose west side joins the church."""
    return [(front, -half), (front, half), (half, half), (half, front), (-half, front), (-half, -front), (half, -front), (half, -half)]


def bays(side: Side, middles, h1: float, windows: bool) -> list:
    """The two storeys between pilasters: a framed blind window below and a panel or window above. Returns the openings."""
    out = []
    for s in middles:
        crowned(side, s, 2.75, 1.45, 3.35)
        frame(side, s, 9.45, 2.0 if windows else 2.3, 1.85)
        if windows:
            out.append((s, 9.45, 2.0, 1.85, 0.45, "glass", False))
        out.append((s, 2.75, 1.45, 3.35, 0.10, "plaster", False))
    return out


def course(side: Side, s0: float, s1: float) -> None:
    """The band between the storeys."""
    side.box(s0, s1, 8.02, 8.14, 0, 0.10)
    side.box(s0, s1, 8.14, 8.62, 0, 0.05)
    side.box(s0, s1, 8.62, 8.90, 0, 0.17)


def niche(side: Side, figures: Figures, s: float, figure: str = "book", detailed=False) -> tuple:
    """A niche with a standing figure; returns its opening."""
    crowned(side, s, 2.75, 1.5, 3.45)
    u, v, _ = side.point(s, 0, -0.805 if figure in ("reader", "mantle") else -0.42)
    figures.put(figure, u, v, 2.75, math.atan2(side.out[1], side.out[0]), 2.86, "relief", 2130 if detailed else 280)
    return (s, 2.75, 1.5, 3.45, 0.85, "plaster", True)


def porch(m: Masonry, figures: Figures, tower: Tower, deep: bool, gable_kind: str | None = None) -> None:
    """One arm of the cross with its porch, to be built looking along +u."""
    for v in COLUMNS:
        with m.at(ROW, v, 0):
            column(m, FLOOR, SPRING, 0.66, 1.5)
    if deep:
        for way in (-1, 1):
            block = Side(m, (FRONT, way * RECESS if way > 0 else -HALF), (FRONT, HALF if way > 0 else -RECESS))
            mid = block.length / 2 + 0.05 * way
            pose = "reader" if way < 0 else "mantle"
            hole = niche(block, figures, mid, pose, tower is FRENCH)
            frame(block, mid, 9.45, 2.3, 1.85)
            figures.put("seated", *block.point(mid - 0.45, 0, 0.02)[:2], 9.5, 0.3, 1.6, "relief", 150, 1.1, 0.3)
            figures.put("book", *block.point(mid + 0.5, 0, 0.02)[:2], 9.5, -0.3, 1.7, "relief", 150, 1.1, 0.3)
            block.wall(0, block.length, FLOOR, SPRING + 0.8, [hole, (mid, 9.45, 2.3, 1.85, 0.08, "plaster", False)])
            course(block, 0, block.length)
            for v in (way * 7.08, way * 11.62):
                pilaster(block, v - block.a[1], FLOOR, SPRING, 1.12, 0.28, 1.5)
            wall = Side(m, (INNER, RECESS), (FRONT, RECESS)) if way > 0 else Side(m, (FRONT, -RECESS), (INNER, -RECESS))
            wall.wall(0, wall.length, FLOOR, SPRING + 0.8, [niche(wall, figures, wall.length / 2)])
            course(wall, 0, wall.length)
            pilaster(wall, 0.65 if way < 0 else wall.length - 0.65, FLOOR, SPRING, 1.0, 0.24, 1.5)
        back = Side(m, (INNER, -RECESS), (INNER, RECESS))
        holes = [niche(back, figures, RECESS - 3.95), niche(back, figures, RECESS + 3.95), (RECESS, FLOOR, 1.9, 5.0, 0.7, "door", False)]
        crowned(back, RECESS, FLOOR + 0.02, 1.9, 4.98)
        for s in (RECESS - 3.95, RECESS, RECESS + 3.95):
            frame(back, s, 9.45, 2.1, 1.85)
        back.wall(0, back.length, FLOOR, SPRING + 0.8, holes)
        course(back, 0, back.length)
        for s in (0.62, RECESS - 2.05, RECESS + 2.05, back.length - 0.62):
            pilaster(back, s, FLOOR, SPRING, 1.0, 0.24, 1.5)
    else:
        wall = Side(m, (FRONT, -HALF), (FRONT, HALF))
        holes = bays(wall, [HALF + v for v in (-9.44, -4.72, 4.72, 9.44)], SPRING, True)
        frame(wall, HALF, 9.45, 2.3, 1.85)
        wall.wall(0, wall.length, FLOOR, SPRING + 0.8, holes + [(HALF, FLOOR, 2.7, 6.3, 1.0, "door", True)])
        for a, b in ((0, HALF - 1.8), (HALF + 1.8, 2 * HALF)):
            course(wall, a, b)
        for v in COLUMNS:
            pilaster(wall, HALF + math.copysign(min(abs(v), 11.62), v), FLOOR, SPRING, 1.12, 0.28, 1.5)
    # The arm's two flanks.
    for a, b in (((FRONT, HALF), (HALF, HALF)), ((HALF, -HALF), (FRONT, -HALF))):
        flank = Side(m, a, b)
        flank.wall(0, flank.length, FLOOR, SPRING + 0.8, bays(flank, [flank.length / 2], SPRING, deep))
        course(flank, 0, flank.length)
        for s in (0.62, flank.length - 0.35):
            pilaster(flank, s, FLOOR, SPRING, 1.0 if s < 1 or s > 4.7 else 0.7, 0.26, 1.5)
    # The beam over the columns, seen from inside, the ceiling and the floor.
    low, back, end = SPRING, ROW - 0.52, HALF + 0.12
    m.face([(back, -end, low), (back, end, low), (FRIEZE, end, low), (FRIEZE, -end, low)])
    Side(m, (back, end), (back, -end)).patch(0, 2 * end, low, low + 0.8)
    for way in (-1, 1):
        m.face([(FRONT, way * (end - 1.0), low), (back, way * (end - 1.0), low), (back, way * end, low), (FRONT, way * end, low)][::-way])
        m.face([(FRONT, way * (end - 1.0), low), (back, way * (end - 1.0), low), (back, way * (end - 1.0), low + 0.8), (FRONT, way * (end - 1.0), low + 0.8)][::way])
    for u0, u1, v0, v1 in [(FRONT, back, -end, end)] + ([(INNER, FRONT, -RECESS, RECESS)] if deep else []):
        for h, way in ((low + 0.8, -1), (FLOOR, 1)):
            for a, b in zip(np.linspace(v0, v1, 9), np.linspace(v0, v1, 9)[1:]):
                m.face([(u0, a, h), (u1, a, h), (u1, b, h), (u0, b, h)][::way], "stone" if way < 0 else "step")
    for a, b in zip(np.linspace(-FLOOR_HALF, FLOOR_HALF, 9), np.linspace(-FLOOR_HALF, FLOOR_HALF, 9)[1:]):
        m.face([(back, a, FLOOR), (EDGE, a, FLOOR), (EDGE, b, FLOOR), (back, b, FLOOR)], "step")
    # The stairs between their two side blocks.
    flight(m, EDGE, FLOOR, 6.35, 9, 0.36)
    for way in (-1, 1):
        a, b = sorted((way * 6.35, way * 7.35))
        m.box(EDGE - 0.1, EDGE + 1.7, a, b, 0, FLOOR)
    # The gable with its scene, its roof and what stands on it.
    wide = HALF + 0.12 + REACH
    front = Side(m, (FRIEZE, -wide), (FRIEZE, wide))
    gable(front, 0, 2 * wide, EAVE, APEX, REACH)
    if gable_kind:
        figures.put(gable_kind, FRIEZE + 0.03, 0.0, EAVE + 0.05, 0.0, 1.0, "relief", 1112, 1.0)
    elif deep and tower is FRENCH:
        east_scene(figures, front, EAVE)
    else:
        figures.relief(front, 0, 2 * wide, EAVE, APEX)
    for way in (-1, 1):
        roof = [(HALF - 1.2, way * wide, EAVE + 0.02), (FRIEZE + REACH, way * wide, EAVE + 0.02), (FRIEZE + REACH, 0, APEX + 0.07), (HALF - 1.2, 0, APEX + 0.07)]
        m.face(roof[::-way], "roof")
        a, b = sorted((way * 10.75, way * HALF))
        m.box(HALF - 0.6, 18.4, a, b, EAVE, tower.attic - 0.25, top="roof")
        m.box(HALF - 0.6, 18.4, a - 0.1, b + 0.1, tower.attic - 0.25, tower.attic, bottom=True)
        a, b = sorted((way * 8.0, way * (HALF + 0.1)))
        m.box(18.3, 19.75, a, b, EAVE, tower.attic - 0.25)
        m.box(18.2, 19.88, a - 0.1, b + 0.12, tower.attic - 0.25, tower.attic, bottom=True)
        pose = "book" if (way < 0) == (tower is FRENCH) else "mantle"
        figures.put(pose, 19.1, way * 11.5, tower.attic, way * .35, 3.65, "statue", 285, 1.08, .96)
    m.box(18.35, 19.5, -0.58, 0.58, APEX - 1.0, 23.0 + tower.lift)
    m.box(18.2, 19.65, -0.72, 0.72, 23.0 + tower.lift, 23.2 + tower.lift, bottom=True)
    figures.put("mantle" if tower is FRENCH else "reader", 18.9, 0, 23.2 + tower.lift, 0., 3.9,
                "statue", 330, 1.05, .96)


def block(m: Masonry, figures: Figures, lift: float) -> None:
    """The square block over the crossing with round windows, and a seated group on each corner."""
    big, small, turn = 12.05, 11.25, 7.0
    path = [(big, -big), (big, -turn), (small, -turn), (small, turn), (big, turn), (big, big)]
    outline = [q for k in range(4) for q in (path if k == 0 else [(p[0] * math.cos(k * math.pi / 2) - p[1] * math.sin(k * math.pi / 2), p[0] * math.sin(k * math.pi / 2) + p[1] * math.cos(k * math.pi / 2)) for p in path])[:-1]]
    top = 22.6 + lift
    for k, (a, b) in enumerate(zip(outline, outline[1:] + outline[:1])):
        side = Side(m, a, b)
        eyes = {0: [side.length / 2], 2: [2.6, side.length - 2.6], 4: [side.length / 2]}.get(k % 5, [])
        for s in eyes:
            frame(side, s, 19.1 + lift, 2.9, 2.0, 0.1, 0.06)
            eye(side, s, 20.1 + lift, 0.52)
        side.wall(0, side.length, EAVE - 0.3, top - 0.7, [], "plaster")
    m.moulding([(0, 18.55 + lift), (0.16, 18.55 + lift), (0.16, 18.85 + lift), (0, 18.95 + lift)], outline, closed=True)
    m.moulding([(0, top - 0.85), (0.1, top - 0.8), (0.1, top - 0.6), (0.38, top - 0.35), (0.38, top - 0.1), (0.46, top), (0, top + 0.03)], outline, closed=True)
    m.face([(*q, top + 0.02) for q in ((small, -small), (small, small), (-small, small), (-small, -small))], "roof")
    for k in range(4):
        with m.at(0, 0, 0, k * math.pi / 2):
            m.box(turn, big, turn, big, top - 0.1, top + 0.03)
            m.box(7.25, 11.6, 7.25, 11.6, top, top + 0.55)
            with m.at(9.35, 9.35, top + 0.55, math.pi / 4):
                m.lathe([(2.35, 0), (2.35, 0.25), (1.75, 0.75), (1.55, 1.2), (1.6, 1.35), (1.6, 1.85), (0, 1.85)], 16)
            figures.put("seated", 9.35, 9.35, top + 2.4, math.pi / 4, 3.15, triangles=620, wide=1.25)


def eye(side: Side, s: float, h: float, r: float, wreath: float = 0.0) -> None:
    """A round window in a wall: dark glass in a raised ring."""
    turns = [k * math.tau / 12 for k in range(12)]
    ring = lambda q, o: [(side.point(s + q * math.cos(t), h + q * math.sin(t), o)) for t in turns]
    outer, crest, inner, pane = ring(r * 1.42 + wreath, 0.0), ring(r * 1.3 + wreath * 0.5, 0.14), ring(r, 0.12), ring(r, 0.03)
    for low, high in ((outer, crest), (crest, inner), (inner, pane)):
        for k in range(12):
            j = (k + 1) % 12
            side.mesh.face([low[k], low[j], high[j], high[k]])
    side.mesh.face(pane, "glass")


def drum(m: Masonry, figures: Figures, lift: float) -> None:
    """The round tower: its foot, the ring of columns before windows and niches, the railing and the low storey over it."""
    foot, spring, eave = 27.45 + lift * 0.4, 38.1, 40.85
    m.lathe([(9.45, 22.6 + lift), (9.45, 23.3 + lift), (9.2, 23.45 + lift), (9.2, foot - 0.35), (9.38, foot - 0.25), (9.38, foot), (6.7, foot)], 60, "plaster", crease=0.3)
    wall = Round(m, 6.75, -math.radians(15), 0.9)
    bay = wall.length / 12
    holes = []
    for k in range(12):
        s = (k + 0.5) * bay
        if k % 2:
            crowned(wall, s, 29.1, 1.2, 3.35, 0.8)
            holes.append((s, 29.1, 1.2, 3.35, 0.7, "plaster", True))
            q = math.radians(30 * k)
            kind = "book" if round(q * 12 / math.pi) % 4 else "mantle"
            figures.put(kind, 6.45 * math.cos(q), 6.45 * math.sin(q), 29.15, q, 2.65, "relief", 235, 1.1, .9)
        else:
            crowned(wall, s, 29.1, 1.35, 3.35, 0.8)
            holes.append((s, 29.1, 1.35, 3.35, 0.35, "glass", False))
        frame(wall, s, 35.05, 1.75, 1.3, 0.12, 0.06)
        pilaster(wall, k * bay, foot, spring, 0.85, 0.2, 1.3)
    wall.wall(0, wall.length, foot, spring + 0.4, holes)
    wall.box(0, wall.length, 34.1, 34.25, 0, 0.07)
    wall.box(0, wall.length, 34.25, 34.6, 0, 0.14)
    for q in TWELVE:
        with m.at(8.3 * math.cos(q), 8.3 * math.sin(q), 0, q):
            column(m, foot, spring, 0.55, 1.3)
    m.lathe([(6.75, spring + 0.4), (7.8, spring + 0.4), (7.8, spring), (8.82, spring)], 60, crease=0.1)
    frieze = 8.82
    m.lathe([(frieze + o, h) for o, h in entablature(spring, eave, 1.0)][:-1] + [(8.0, eave + 0.05)], 60, crease=0.1)
    ring = Round(m, frieze, 0.0, 9.0)
    brackets(ring, 0, ring.length, spring + 0.74 * (eave - spring), 0.16, 0.1, 0.8, 0.62)
    # The railing with a post over every column.
    m.lathe([(8.62, eave), (8.62, eave + 0.32), (8.15, eave + 0.32), (8.15, eave)], 60, crease=0.1)
    m.lathe([(8.15, eave + 1.5), (8.66, eave + 1.5), (8.66, eave + 1.78), (8.15, eave + 1.78), (8.15, eave + 1.5)], 60, crease=0.1)
    for q in TWELVE:
        with m.at(0, 0, 0, q):
            m.box(8.05, 8.72, -0.42, 0.42, eave, eave + 1.84)
            with m.at(8.4, 0, 0):
                vase(m, eave + 1.84, 0.36, 0.95)
        for k in range(8):
            t = q + math.radians(30) * (k + 1.35) / 9.7
            with m.at(8.4 * math.cos(t), 8.4 * math.sin(t), 0):
                baluster(m, eave + 0.32, 0.15, 1.18)


def crown(m: Masonry, figures: Figures, tower: Tower) -> None:
    """The low storey with round windows, the ribbed copper dome with gilded discs, the lantern and the gilded figure."""
    eave, top = 40.85, 48.0 + tower.lift * 0.6
    m.lathe([(8.1, eave + 0.04), (7.15, eave + 0.04), (7.15, 43.0), (6.95, 43.15), (6.8, 43.15), (6.8, top), (7.0, top + 0.05), (7.0, top + 0.15), (7.35, top + 0.3), (7.35, top + 0.42), (7.5, top + 0.5), (6.4, top + 0.55)], 60, "plaster", crease=0.3)
    wall = Round(m, 6.8, -math.radians(15), 0.9)
    bay = wall.length / 12
    for k in range(12):
        s = (k + 0.5) * bay
        eye(wall, s, 45.7, 0.66, 0.16)
        frame(wall, s, 44.2, 2.3, 3.0, 0.1, 0.05)
        wall.box(k * bay - 0.42, k * bay + 0.42, 43.15, top, 0, 0.22)
        q = math.radians(-15 + 30 * k)
        with m.at(6.95 * math.cos(q), 6.95 * math.sin(q), 0):
            m.lathe([(0.34, top + 0.5), (0.34, top + 1.05), (0.2, top + 1.1)], 8, "bronze")
            vase(m, top + 1.05, 0.3, 1.25, "bronze", 7)
    dome = [np.array(p) for p in tower.dome]
    m.lathe([(6.6, top + 0.5)] + [tuple(p) for p in dome], 60, "copper", crease=1.0)
    outs = []
    for i, p in enumerate(dome):
        a, b = dome[max(0, i - 1)], dome[min(len(dome) - 1, i + 1)]
        d = (b - a) / np.linalg.norm(b - a)
        outs.append(np.array((d[1], -d[0])))
    for q in TWELVE:
        with m.at(0, 0, 0, q):
            for (p0, n0), (p1, n1) in zip(zip(dome, outs), zip(dome[1:], outs[1:])):
                w0, w1 = 0.05 + 0.036 * p0[0], 0.05 + 0.036 * p1[0]
                a, b = p0 + n0 * 0.14, p1 + n1 * 0.14
                m.face([(a[0], -w0, a[1]), (a[0], w0, a[1]), (b[0], w1, b[1]), (b[0], -w1, b[1])], "rib")
                m.face([(p0[0] - 0.1, -w0 - 0.04, p0[1]), (a[0], -w0, a[1]), (b[0], -w1, b[1]), (p1[0] - 0.1, -w1 - 0.04, p1[1])], "rib")
                m.face([(a[0], w0, a[1]), (p0[0] - 0.1, w0 + 0.04, p0[1]), (p1[0] - 0.1, w1 + 0.04, p1[1]), (b[0], w1, b[1])], "rib")
    # A gilded disc high in every field.
    i = next(k for k, p in enumerate(dome) if p[1] > 54.2)
    middle, n = (dome[i] + dome[i + 1]) / 2, (outs[i] + outs[i + 1]) / 2
    n /= np.linalg.norm(n)
    up = np.array((-n[1], n[0]))
    for k in range(12):
        with m.at(0, 0, 0, math.radians(30 * k)):
            for r0, r1, o0, o1, finish in ((0.86, 0.72, 0.02, 0.16, "rib"), (0.72, 0.6, 0.16, 0.13, "gold"), (0.6, 0.18, 0.13, 0.22, "gold"), (0.18, 0.0, 0.22, 0.26, "gold")):
                ring = [[(*(middle * (1, 1) + n * o + up * r * math.sin(t))[:1], r * math.cos(t), (middle + n * o + up * r * math.sin(t))[1]) for t in np.arange(14) * math.tau / 14] for r, o in ((r0, o0), (r1, o1))]
                for a in range(14):
                    b = (a + 1) % 14
                    m.face([ring[0][a], ring[0][b], ring[1][b], ring[1][a]], finish)
    h = dome[-1][1]
    m.lathe([(1.85, h - 0.05), (2.08, h), (2.08, h + 0.2), (1.7, h + 0.28), (1.62, h + 0.55), (1.95, h + 0.62), (1.95, h + 0.74), (1.25, h + 1.25), (0.85, h + 1.75), (0.6, h + 2.0), (0.6, h + 2.4), (0.72, h + 2.45), (0, h + 2.46)], 24, "copper", crease=0.5)
    figures.put(tower.raised, 0, 0, h + 2.45, 0.0, (66.6 - h - 2.45) / 1.24, "gold", 600, 1.15)


def build_tower(m: Masonry, figures: Figures, tower: Tower) -> None:
    for k, turn in enumerate((0.0, math.pi / 2, -math.pi / 2)):
        gable_kind = "german-gable" if (tower is GERMAN and k == 1) else "french-gable" if (tower is FRENCH and k == 2) else None
        with m.at(0, 0, 0, turn):
            porch(m, figures, tower, deep=k == 0, gable_kind=gable_kind)
    # The west wall, which the church hides below.
    Side(m, (-HALF, HALF), (-HALF, -HALF)).wall(0, 2 * HALF, 0, SPRING + 0.8, [], "plaster")
    m.moulding([(0.12, 0), (0.12, 0.35), (0, 0.42), (0, FLOOR - 0.28), (0.1, FLOOR - 0.22), (0.1, FLOOR), (-1.4, FLOOR)], cross(FLOOR_HALF, EDGE), "stone", closed=True)
    line = cross(HALF + 0.12, FRIEZE)
    m.moulding(entablature(SPRING, EAVE, REACH), line, closed=True)
    for a, b in zip(line, line[1:] + line[:1]):
        if math.dist(a, b) > 1:
            side = Side(m, a, b)
            brackets(side, 0.1, side.length - 0.1, SPRING + 0.74 * (EAVE - SPRING), 0.16, 0.1, 0.7, 0.62)
    block(m, figures, tower.lift)
    drum(m, figures, tower.lift)
    crown(m, figures, tower)
