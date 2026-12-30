"""The Konzerthaus on the Gendarmenmarkt, from laser heights of the city, its architect's drawings of 1818 and photographs.

A high hall between two wings, a porch of six Ionic columns on a podium, and the great stairs between two side blocks.
`u` runs to the east, towards the square, and `v` to the north.
"""
import math
import numpy as np
from gendarmenmarkt_monument import build_monument
from masonry_figures import Figures
from masonry_carving import theatre_scene
from masonry_mesh import Masonry, Side
from masonry_orders import brackets, entablature, gable, ionic

BASE, SPRING, EAVE = 5.15, 16.95, 19.65  # Top of the ground floor, foot and top of the main entablature.
FRONT, WING, BACK, REAR = 22.85, 13.0, -26.0, -28.6  # The planes of the walls to the east and west.
SOUTH, STEP_S, HALL_S, HALL_N, STEP_N, NORTH = -40.6, -24.4, -16.7, 15.3, 22.7, 38.7
MIDDLE, HALF = -0.6, 14.1  # The porch's middle and half its width.
FLOOR, EDGE = 4.7, 29.9  # The porch's floor and its edge.
RIDGE, WING_TOP = -6.4, 23.75
HALL_WALL, HALL_EAVE, HALL_APEX = 27.2, 28.6, 32.2
LOWER, UPPER = (6.75, 4.35), (12.25, 3.55)  # Foot and height of the two rows of windows.
BLOCK_END = 38.4

OUTLINE = [(FRONT, STEP_S), (FRONT, STEP_N), (WING, STEP_N), (WING, NORTH), (BACK, NORTH), (BACK, HALL_N), (REAR, HALL_N), (REAR, HALL_S),
           (BACK, HALL_S), (BACK, SOUTH), (WING, SOUTH), (WING, STEP_S)]


def windows(side: Side, s0: float, s1: float, pattern: str, post: float = 0.5, rows=(LOWER, UPPER), depth: float = 0.55) -> list:
    """Openings side by side between slender posts: `w` holds a window, `b` a blind field, `d` a door in the lower row."""
    pitch, out = (s1 - s0) / len(pattern), []
    for k, kind in enumerate(pattern):
        s = s0 + (k + 0.5) * pitch
        for row, (h, t) in enumerate(rows):
            if kind == "d" and row == 0:
                out.append((s, FLOOR, pitch - post, h + t - FLOOR, depth, "sash", False))
            else:
                out.append((s, h, pitch - post, t, 0.3 if kind == "b" else depth, "plaster" if kind == "b" else "sash", False))
    for k in range(len(pattern) + 1):
        s = min(max(s0 + k * pitch, s0 + post * 0.25), s1 - post * 0.25)
        w = post * (0.5 if 0 < k < len(pattern) else 0.25)
        for h, t in rows:
            side.box(s - w - 0.05, s + w + 0.05, h + t - 0.24, h + t, 0, 0.09)
            side.box(s - w - 0.05, s + w + 0.05, h, h + 0.14, 0, 0.07)
    return out


def band(side: Side, s0: float, s1: float) -> None:
    """The beam between the two rows of windows and the sill under the lower one."""
    low, high = LOWER[0] + LOWER[1], UPPER[0]
    side.box(s0, s1, low + 0.1, high - 0.35, 0, 0.06)
    side.box(s0, s1, high - 0.35, high - 0.08, 0, 0.18)
    side.box(s0, s1, BASE + 0.02, BASE + 0.34, 0, 0.16)


def pier(side: Side, s0: float, s1: float, out: float = 0.16, top: float = SPRING) -> None:
    """A flat pier with its foot and its capital band."""
    side.mesh.fresh()
    side.box(s0, s1, BASE + 0.02, top - 0.5, 0, out)
    side.box(s0 - 0.06, s1 + 0.06, BASE + 0.02, BASE + 0.4, 0, out + 0.08)
    side.box(s0 - 0.06, s1 + 0.06, top - 0.5, top - 0.18, 0, out + 0.07)
    side.box(s0 - 0.14, s1 + 0.14, top - 0.18, top, 0, out + 0.16)


def front(m: Masonry, a, b, parts, cellar=()) -> None:
    """One wall of the building. `parts` lists, along it, piers as widths and fields as (width, pattern); `cellar` holds
    the middles of the ground floor windows."""
    side, s, holes = Side(m, a, b), 0.0, []
    spare = side.length - sum(p if isinstance(p, float) else p[0] for p in parts)
    for part in parts:
        if isinstance(part, float):
            pier(side, s, s + part)
            s += part
            continue
        width = part[0] + spare / sum(not isinstance(p, float) for p in parts)
        if part[1]:
            holes += windows(side, s + 0.12, s + width - 0.12, part[1], part[2] if len(part) > 2 else 0.5)
            band(side, s, s + width)
        s += width
    side.wall(0, side.length, BASE, SPRING + 0.1, holes)
    side.wall(0, side.length, 0, BASE, [(x, 1.95, 1.25, 1.95, 0.5, "dark", False) for x in cellar])


def main_body(m: Masonry) -> None:
    wing, step = [3.0, (10.2, "bwwwwwb"), 0.0001], [0.9, (5.9, "www"), 1.9]
    side_front = [3.0, (7.4, "www"), 1.4, (4.4, "w", 1.1), 1.4, (4.4, "w", 1.1), 1.4, (4.4, "w", 1.1), 1.4, (7.4, "www"), 3.0]
    front(m, (FRONT, MIDDLE + HALF), (FRONT, STEP_N), step, [4.4])
    front(m, (FRONT, STEP_S), (FRONT, MIDDLE - HALF), step[::-1], [4.4])
    front(m, (FRONT, STEP_N), (WING, STEP_N), [1.9, (7.0, ""), 0.0001])
    front(m, (WING, STEP_S), (FRONT, STEP_S), [0.0001, (7.0, ""), 1.9])
    front(m, (WING, STEP_N), (WING, NORTH), wing[::-1], [2.9, 6.3, 9.7])
    front(m, (WING, SOUTH), (WING, STEP_S), wing, [6.4, 9.8, 13.2])
    for a, b in (((WING, NORTH), (BACK, NORTH)), ((BACK, SOUTH), (WING, SOUTH))):
        front(m, a, b, side_front, [5.6, 10.4, 19.5, 28.6, 33.4])
    front(m, (BACK, NORTH), (BACK, HALL_N), [3.0, (17.0, "bwwwwwwwwb"), 0.0001], [7.0, 11.0, 15.0, 19.0])
    front(m, (BACK, HALL_S), (BACK, SOUTH), [0.0001, (17.0, "bwwwwwwwwb"), 3.0], [5.0, 9.0, 13.0, 17.0])
    front(m, (REAR, HALL_N), (REAR, HALL_S), [2.6] + [(3.6, "w", 1.2), 1.3] * 5 + [(3.6, "w", 1.2), 2.6], [6.0, 16.0, 26.0])
    for a, b in (((BACK, HALL_N), (REAR, HALL_N)), ((REAR, HALL_S), (BACK, HALL_S))):
        front(m, a, b, [(2.0, "")])
    m.moulding([(0.42, 0), (0.42, 1.05), (0.30, 1.2), (0.30, 1.35), (0.14, 1.5), (0, 1.55)], OUTLINE, closed=True)
    m.moulding([(0, 4.45), (0.12, 4.5), (0.14, 4.75), (0.34, 4.9), (0.34, 5.08), (0.1, BASE), (0, BASE + 0.02)], OUTLINE, closed=True)
    m.moulding(entablature(SPRING, EAVE, 0.92), OUTLINE, closed=True)
    for a, b in zip(OUTLINE, OUTLINE[1:] + OUTLINE[:1]):
        side = Side(m, a, b)
        if side.length > 3:
            brackets(side, 0.1, side.length - 0.1, SPRING + 0.74 * (EAVE - SPRING), 0.16, 0.1, 0.72, 0.6)


def roofs(m: Masonry, figures: Figures) -> None:
    """The low roofs of the wings with their gables, and the walls over the cornice of the front."""
    west, east = BACK - 0.92, WING + 0.92
    for a, b in ((SOUTH - 0.9, HALL_S), (HALL_N, NORTH + 0.9)):
        cuts = np.linspace(a, b, 7)
        for v0, v1 in zip(cuts, cuts[1:]):
            m.face([(east, v0, EAVE + 0.03), (east, v1, EAVE + 0.03), (RIDGE, v1, WING_TOP + 0.05), (RIDGE, v0, WING_TOP + 0.05)], "roof")
            m.face([(west, v1, EAVE + 0.03), (west, v0, EAVE + 0.03), (RIDGE, v0, WING_TOP + 0.05), (RIDGE, v1, WING_TOP + 0.05)], "roof")
    for side, way in ((Side(m, (east, NORTH), (west, NORTH)), 1), (Side(m, (west, SOUTH), (east, SOUTH)), -1)):
        gable(side, 0, side.length, EAVE, WING_TOP, 0.92, thick=0.75)
        figures.relief(side, 0, side.length, EAVE, WING_TOP)
        v = side.a[1] - way * 0.6
        for u, h, tall in ((WING - 0.5, EAVE, 3.3), (RIDGE, WING_TOP - 0.9, 3.0), (BACK + 0.5, EAVE, 3.3)):
            m.box(u - 1.1, u + 1.1, v - 1.1, v + 1.1, h, h + 1.35)
            m.box(u - 1.2, u + 1.2, v - 1.2, v + 1.2, h + 1.35, h + 1.55, bottom=True)
            figures.put("book", u, v, h + 1.55, way * math.pi / 2, tall)
    # The step beside the porch carries a low wall over its cornice.
    for v0, v1 in ((STEP_S, HALL_S + 0.05), (HALL_N - 0.05, STEP_N)):
        m.box(WING - 1.0, FRONT + 0.05, v0 - 0.05, v1 + 0.05, EAVE - 0.05, 20.5, top="roof")
        m.box(WING - 1.0, FRONT + 0.15, v0 - 0.15, v1 + 0.15, 20.45, 20.75, top="roof", bottom=True)


def hall(m: Masonry, figures: Figures) -> None:
    """The high hall with its row of small windows, its gables, the chariot and the bowls on its corners."""
    outline = [(FRONT + 0.1, HALL_S), (FRONT + 0.1, HALL_N), (REAR, HALL_N), (REAR, HALL_S)]
    row, foot = ((24.0, 2.85),), EAVE - 0.4
    for a, b in zip(outline, outline[1:] + outline[:1]):
        side = Side(m, a, b)
        end = 3.0
        count = 14 if side.length < 40 else 29
        pattern = "b" + "w" * (count - 2) + "b" if count == 14 else "bw" * 14 + "b"
        holes = windows(side, end, side.length - end, pattern, 0.5 if count == 14 else 0.62, row, 0.45)
        side.wall(0, side.length, foot, HALL_WALL + 0.1, holes)
        side.box(end, side.length - end, 23.55, 23.9, 0, 0.12)
        for s0, s1 in ((0, end), (side.length - end, side.length)):
            side.box(s0, s1, foot, HALL_WALL - 0.45, 0, 0.14)
            side.box(s0 - 0.05, s1 + 0.05, HALL_WALL - 0.45, HALL_WALL, 0, 0.24)
        brackets(side, 0.1, side.length - 0.1, HALL_WALL + 0.72 * (HALL_EAVE - HALL_WALL), 0.14, 0.1, 0.62, 0.6)
    m.moulding(entablature(HALL_WALL, HALL_EAVE, 0.8), outline, closed=True)
    south, north, mid = HALL_S - 0.8, HALL_N + 0.8, (HALL_S + HALL_N) / 2
    cuts = np.linspace(REAR - 0.8, FRONT + 0.9, 11)
    for u0, u1 in zip(cuts, cuts[1:]):
        m.face([(u0, south, HALL_EAVE + 0.03), (u1, south, HALL_EAVE + 0.03), (u1, mid, HALL_APEX + 0.05), (u0, mid, HALL_APEX + 0.05)], "roof")
        m.face([(u1, north, HALL_EAVE + 0.03), (u0, north, HALL_EAVE + 0.03), (u0, mid, HALL_APEX + 0.05), (u1, mid, HALL_APEX + 0.05)], "roof")
    for side in (Side(m, (FRONT + 0.1, south), (FRONT + 0.1, north)), Side(m, (REAR, north), (REAR, south))):
        gable(side, 0, side.length, HALL_EAVE, HALL_APEX, 0.8, thick=0.7)
        if side.out[0] > 0:
            theatre_scene(figures, side, HALL_EAVE, upper=True)
        else:
            figures.relief(side, 0, side.length, HALL_EAVE, HALL_APEX)
    for u in (FRONT - 0.9, REAR + 1.0):
        for v in (HALL_S + 0.7, HALL_N - 0.7):
            m.box(u - 1.0, u + 1.0, v - 1.0, v + 1.0, HALL_EAVE, 29.9)
            with m.at(u, v, 29.9):
                m.lathe([(0.75, 0), (0.6, 0.25), (0.22, 0.5), (0.2, 0.95), (0.62, 1.25), (1.2, 1.62), (1.28, 1.78), (1.1, 1.74), (0, 1.5)], 14, "bronze", crease=0.9)
    # The chariot of bronze over the front gable, drawn by two griffins, and a winged horse at the back.
    m.box(FRONT - 3.6, FRONT + 0.6, mid - 1.5, mid + 1.5, HALL_APEX - 0.6, HALL_APEX + 0.75)
    top = HALL_APEX + 0.75
    for way in (-1, 1):
        figures.put("griffin", FRONT - 0.75, mid + way * 1.02, top, way * .045, 2.72, "verdigris", 490, 1.01)
        with m.at(FRONT - 3.0, mid + way * 0.95, top + 0.75, math.pi / 2):
            Side(m, (0, 0), (1, 0)).ring(0.0, 0.0, 0.75, 0.55, 0.09, "verdigris")
    m.box(FRONT - 3.7, FRONT - 2.2, mid - 0.7, mid + 0.7, top + 0.75, top + 1.5, "verdigris")
    figures.put("apollo", FRONT - 2.9, mid, top + 1.5, 0.0, 3.25, "verdigris", 480, 1.08)
    m.box(REAR + 0.2, REAR + 3.4, mid - 1.3, mid + 1.3, HALL_APEX - 0.6, HALL_APEX + 0.6)
    figures.put("griffin", REAR + 1.6, mid, HALL_APEX + 0.6, math.pi, 3.6, "verdigris", 420, 1.0)


def porch(m: Masonry, figures: Figures) -> None:
    """The porch: a deep floor behind six columns, its beam, ceiling and gable."""
    south, north = MIDDLE - HALF, MIDDLE + HALF
    beam = 29.6
    line = [(FRONT, south), (beam, south), (beam, north), (FRONT, north)]
    for k in range(6):
        with m.at(28.85, MIDDLE + (k - 2.5) * 5.08, 0):
            ionic(m, FLOOR, SPRING, 0.66)
    # The wall behind: five bays of windows, the lower ones doors, between flat piers.
    wall = Side(m, (FRONT, south), (FRONT, north))
    holes = []
    for k in range(5):
        s = HALF + (k - 2) * 5.08
        holes += windows(wall, s - 1.35, s + 1.35, "d", 0.5)
        wall.box(s - 1.6, s + 1.6, 11.25, 12.1, 0, 0.14)
    for k in range(6):
        s = min(max(HALF + (k - 2.5) * 5.08, 0.62), 2 * HALF - 0.62)
        pier(wall, s - 0.6, s + 0.6, 0.2)
    wall.wall(0, wall.length, FLOOR, SPRING + 0.9, holes)
    for a, b in zip(np.linspace(south, north, 11), np.linspace(south, north, 11)[1:]):
        for u0, u1 in ((FRONT, 26.4), (26.4, EDGE)):
            m.face([(u0, a, FLOOR), (u1, a, FLOOR), (u1, b, FLOOR), (u0, b, FLOOR)], "step")
        m.face([(FRONT, b, SPRING + 0.9), (28.1, b, SPRING + 0.9), (28.1, a, SPRING + 0.9), (FRONT, a, SPRING + 0.9)])
        m.face([(28.1, b, SPRING), (beam, b, SPRING), (beam, a, SPRING), (28.1, a, SPRING)])
    inside = Side(m, (28.1, north), (28.1, south))
    inside.patch(0, inside.length, SPRING, SPRING + 0.9)
    for v, way in ((south, 1), (north, -1)):
        a, b = v, v + way * 1.2
        m.face([(FRONT, a, SPRING), (FRONT, b, SPRING), (28.1, b, SPRING), (28.1, a, SPRING)][::way])
        m.face([(FRONT, b, SPRING), (28.1, b, SPRING), (28.1, b, SPRING + 0.9), (FRONT, b, SPRING + 0.9)][::-way])
    # Beams across the ceiling, from the piers to the columns.
    for k in range(6):
        v = MIDDLE + (k - 2.5) * 5.08
        if 0 < k < 5:
            m.box(FRONT, 28.1, v - 0.45, v + 0.45, SPRING + 0.25, SPRING + 0.9, bottom=True)
    profile = entablature(SPRING, EAVE, 0.92)
    m.moulding(profile, line, finishes={(1, 7): "frieze"})
    for a, b in zip(line, line[1:]):
        side = Side(m, a, b)
        brackets(side, 0.1, side.length - 0.1, SPRING + 0.74 * (EAVE - SPRING), 0.16, 0.1, 0.72, 0.6)
    wide, apex = HALF + 0.92, 22.7
    front_side = Side(m, (beam, MIDDLE - wide), (beam, MIDDLE + wide))
    gable(front_side, 0, 2 * wide, EAVE, apex, 0.92, thick=0.6)
    theatre_scene(figures, front_side, EAVE)
    for way in (-1, 1):
        m.face([(FRONT, MIDDLE + way * wide, EAVE + 0.03), (beam + 0.92, MIDDLE + way * wide, EAVE + 0.03), (beam + 0.92, MIDDLE, apex + 0.06), (FRONT, MIDDLE, apex + 0.06)][::-way], "roof")
    for v, h in ((MIDDLE - HALF + 0.4, EAVE), (MIDDLE, apex - 0.9), (MIDDLE + HALF - 0.4, EAVE)):
        m.box(27.7, 29.7, v - 1.0, v + 1.0, h, h + 1.25)
        m.box(27.6, 29.8, v - 1.1, v + 1.1, h + 1.25, h + 1.45, bottom=True)
        kind = "book" if v < MIDDLE else "mantle" if v == MIDDLE else "raised"
        figures.put(kind, 28.7, v, h + 1.45, 0.0, 2.85, "bronze", 300, 1.05, 1.)
    # The podium's two sides, each with the passage under the porch.
    for a, b in (((EDGE, north), (FRONT, north)), ((FRONT, south), (EDGE, south))):
        side = Side(m, a, b)
        middle = side.length * (0.55 if a[0] == EDGE else 0.45)
        side.wall(0, side.length, 0, FLOOR, [(middle, 0.02, 3.4, 4.0, 1.6, "dark", False)])
        side.box(0, side.length, FLOOR - 0.35, FLOOR, 0, 0.2)


def stairs(m: Masonry, figures: Figures) -> None:
    """The great stairs between two side blocks with an animal of bronze and its rider on each."""
    south, north = MIDDLE - HALF, MIDDLE + HALF
    inner_s, inner_n = south + 2.75, north - 2.75
    # The narrow shadow under each worn lip separates the long slabs. The masonry closes the ends.
    rise, tread = FLOOR / 27, .33
    for k in range(27):
        u, h = EDGE + k * tread, FLOOR - k * rise
        line = [(u, h), (u + .026, h - .012), (u + .026, h - .048), (u, h - .057), (u, h - rise)]
        if k < 26:
            line.append((u + tread, h - rise))
        for (x, y), (a, b) in zip(line, line[1:]):
            m.face([(x, inner_s, y), (a, inner_s, b), (a, inner_n, b), (x, inner_n, y)], "granite")
    for v, sign in ((inner_s, 1), (inner_n, -1)):
        # A sloping curb abuts the level pedestal, projecting into the flight.
        path = [(v, -.04), (v + .36 * sign, -.04), (v + .36 * sign, .285), (v + .33 * sign, .325), (v, .325)]
        ends = [[(u, z, max(0, y + h)) for z, h in path] for u, y in [(EDGE, FLOOR), (EDGE + 26 * tread, 0)]]
        for a, b in zip(ends, (1, -1)):
            m.face(a[::-b * sign], "coping")
        for a, b, c, d in zip(ends[0], ends[0][1:], ends[1], ends[1][1:]):
            m.face([a, b, d, c][::sign], "coping")
    for v0, v1 in ((south, inner_s), (inner_n, north)):
        path = [(EDGE - 0.4, v0), (BLOCK_END, v0), (BLOCK_END, v1), (EDGE - 0.4, v1)]
        for a, b in zip(path, path[1:]):
            side = Side(m, a, b)
            side.wall(0, side.length, 0, BASE - 0.3, [])
        m.moulding([(0.28, 0), (0.28, 1.05), (0.1, 1.3), (0, 1.35)], path)
        m.moulding([(0, BASE - 0.75), (0.1, BASE - 0.7), (0.1, BASE - 0.42), (0.26, BASE - 0.3), (0.26, BASE - 0.02), (-1.4, BASE)], path)
        mid = (v0 + v1) / 2
        m.box(33.8, 38.1, mid - 0.95, mid + 0.95, BASE - 0.02, BASE + 0.28, "verdigris")
        lion = mid > MIDDLE
        figures.put("lion" if lion else "panther", 35.9, mid, BASE + .28, 0., 2.25 if lion else 2.16,
                    "verdigris", 550, 1.)
        figures.put("rider" if lion else "harp", 35.78, mid, BASE + 1.12, .07 if lion else -.10,
                    2.24, "verdigris", 310, 1.05)


def build_theatre(m: Masonry, figures: Figures) -> None:
    main_body(m)
    roofs(m, figures)
    hall(m, figures)
    porch(m, figures)
    stairs(m, figures)
    build_monument(m, figures)
