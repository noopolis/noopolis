"""The Corinthian capital of the Colosseum's top colonnade: bell and plate, two rows of eight acanthus leaves, eight stalks
with their cups, scrolls at the four corners and in the middle of each side, and a flower on each side of the plate. Each
part is modelled once and set round the bell by its turns. Millimetres; a positive depth faces the viewer."""
from math import atan2, cos, pi, sin

import bmesh
import bpy
import numpy as np
from mathutils import Vector

from stone_sculpt import modify, solid, thin

TAU = 2 * pi
points, faces, cuts = [], [], {}
SPREAD = .001


def point(a, x, r, h, wrap=False):
    """A place `x` beside the middle of the part that stands at the angle `a`, `r` from the axis and `h` up."""
    if wrap:
        a, x = a + x / r, 0.
    return Vector(((x * cos(a) + r * sin(a)) * SPREAD, (x * sin(a) - r * cos(a)) * SPREAD, h * SPREAD))


def loft(rings, cut=None):
    """Joins sections. `cut`: the kind of the fine cuts along it and where across it each corner of a section lies."""
    loops = []
    for j, ring in enumerate(rings):
        if cut and len(ring) == len(cut[1]):
            for i, t in enumerate(cut[1]):
                cuts[len(points) + i] = (cut[0], t, j / (len(rings) - 1))
        loops.append(list(range(len(points), len(points) + len(ring))))
        points.extend(Vector(p) for p in ring)
    for a, b in zip(loops, loops[1:]):
        if len(a) == 1:
            faces.extend((a[0], x, y) for x, y in zip(b, b[1:] + b[:1]))
        elif len(b) == 1:
            faces.extend((x, y, b[0]) for x, y in zip(a, a[1:] + a[:1]))
        else:
            faces.extend((a[i - 1], a[i], b[i], b[i - 1]) for i in range(len(a)))
    faces.extend(tuple(loop) for loop in (loops[0], loops[-1]) if len(loop) > 2)


def along(rings, cut):
    """Two sections for one, on a smooth way through all."""
    arr, out = np.array(rings), []
    for i in range(len(rings) - 1):
        a, b, c, d = arr[max(i - 1, 0)], arr[i], arr[i + 1], arr[min(i + 2, len(rings) - 1)]
        out += [b, .5625 * (b + c) - .0625 * (a + d)]
    loft(out + [arr[-1]], cut)


def bell():
    loft([[(r * SPREAD * cos(i * TAU / 48), r * SPREAD * sin(i * TAU / 48), h * SPREAD) for i in range(48)] for h, r in (
        (0, 392), (3, 400), (30, 402), (44, 392), (83, 391), (375, 385), (570, 394), (774, 408), (886, 435), (897, 450), (913, 453), (931, 438))])
    # The plate: four hollow sides with cut corners, a step, a hollow and a bead on its edge.
    outline = []
    for j in range(4):
        for x in (-534, -505, -430, -347, -260, -180, -90, 0, 90, 180, 260, 347, 430, 505, 534):
            outline.append(point(j * pi / 2, x, 451 + 149 * (x / 534) ** 2, 0))
    loft([[p * s + Vector((0, 0, z * SPREAD)) for p in outline] for z, s in (
        (912, .91), (921, .955), (926, .962), (952, .968), (980, .975), (985, .966), (992, .934), (1004, .945), (1010, .99), (1022, 1), (1086, 1), (1097, .992), (1100, .98))])


SECTION = [(-1, 0), (-.83, .64), (-.65, .5), (-.53, -.44), (-.36, .8), (-.24, -.62), (-.13, 1.05), (0, 1.2), (.13, 1.05), (.24, -.62), (.36, .8), (.53, -.44),
           (.65, .5), (.83, .64), (1, 0), (.90, -.73), (.49, -1.49), (0, -1.72), (-.49, -1.49), (-.9, -.73)]
TOOTH = (0, .13, .24, .36, .53, .65, .83, 1), (1.2, .7, -1, .9, -1.1, .3, .7, -.6)
LOW_LEAF = [(399, 1, 62), (411, 47, 52), (416, 158, 46), (425, 215, 50), (444, 265, 58), (475, 296, 80), (513, 314, 116), (550, 294, 112), (561, 265, 92), (543, 252, 52)]
HIGH_LEAF = [(391, 8, 48), (397, 155, 42), (405, 298, 44), (426, 421, 50), (454, 508, 58), (492, 557, 74), (535, 577, 106), (575, 552, 102), (584, 518, 78), (568, 496, 42)]
LOW_LOBES = ([(45, 399, 2, 30), (67, 410, 67, 30), (96, 438, 110, 44), (127, 443, 128, 54), (146, 437, 139, 50)], [(24, 413, 97, 22), (58, 430, 168, 38), (92, 456, 206, 52), (132, 465, 227, 57), (145, 464, 247, 45)])
HIGH_LOBES = ([(27, 403, 125, 20), (51, 418, 237, 37), (76, 445, 286, 44), (109, 455, 319, 56), (147, 447, 355, 44)], [(29, 419, 266, 25), (46, 437, 378, 36), (78, 457, 432, 50), (115, 478, 461, 64), (143, 456, 482, 50)])
LOBE = [(-1, -.28), (-.78, .81), (-.62, .92), (-.38, -.48), (-.06, .96), (.15, .83), (.36, -.31), (.73, .73), (.90, .64), (1, -.18), (.64, -1.08), (0, -1.37), (-.77, -.98)]
LOBE_TIPS = [-11, 17, 18, -32, 23, 18, -22, 5, 4, -12, -13, -2, -12]


def acanthus(a, high):
    """A leaf that climbs the bell and turns over at its head. Its section has three folds; two lobes stand out on each side."""
    data, rings = HIGH_LEAF if high else LOW_LEAF, []
    for i, (r, z, w) in enumerate(data):
        before, after = data[max(i - 1, 0)], data[min(i + 1, len(data) - 1)]
        phi, ring = 0 if i == 0 else atan2(after[0] - before[0], after[1] - before[1]), []
        for x, y in SECTION:
            v = (17 + 1.2 * i) * y * (1 if i < 6 else (1.05, 1.0, .80, .55)[i - 6])
            curl = -(x * x) * max(i - 3, 0) * 4 + (y * 5 - 3 if i >= 7 else 0)
            # Every fold of the head ends in a tooth of its own.
            tooth = 17 * np.interp(abs(x), TOOTH[0], TOOTH[1]) * max(i - 5, 0) / 4
            ring.append(point(a, x * w, r + cos(phi) * v + sin(phi) * (curl + tooth), z - sin(phi) * v + cos(phi) * (curl + tooth), True))
        rings.append(ring)
    along(rings, (1, [x for x, _ in SECTION]))
    for sign in (-1, 1):
        for path in HIGH_LOBES if high else LOW_LOBES:
            rings = []
            for j, (cx, r, h, w) in enumerate(path):
                rings.append([point(a, sign * (cx + t * w * (1 - j * .12) + tip * (0, 0, 0, .35, 1.05)[j]), r + p * (14 + j * 3.1),
                                    h - t * w * (.33 + j * .174) + tip * (0, 0, 0, .3, 1.0)[j], True) for (t, p), tip in zip(LOBE, LOBE_TIPS)])
            along(rings, (2, [x for x, _ in LOBE]))


def stalk(a):
    """A fluted stalk, the ring on it, and the two leaves of its cup."""
    rings = []
    for r, h, w, t in ((395, 282, 41, 34), (421, 389, 39, 33), (449, 485, 47, 39), (478, 536, 64, 43), (488, 548, 76, 45), (490, 556, 72, 38), (490, 566, 80, 52), (491, 577, 90, 61), (491, 588, 86, 58), (486, 598, 62, 40), (483, 601, 48, 30)):
        rings.append([point(a, w * sin(TAU * i / 18) * (.65 if i % 2 and h < 545 else 1), r + t * cos(TAU * i / 18) * (.65 if i % 2 and h < 545 else 1), h) for i in range(18)])
    loft(rings, (3, [sin(TAU * i / 18) for i in range(18)]))
    for s in (-1, 1):
        rings = []
        for i, (x, r, z, w) in enumerate(((16, 486, 581, 27), (25, 507, 619, 37), (32, 522, 655, 46), (58, 528, 684, 52), (84, 527, 688, 48), (100, 512, 670, 34))):
            rings.append([point(a, s * (x + w * p), r + 23 * k, z - w * p * .7 + k * (0, 0, 0, 5, 12, 16)[i]) for p, k in ((-1, 0), (-.77, 1), (-.44, -.16), (-.03, 1), (.34, -.22), (.72, .76), (1, 0), (0, -1.83))])
        along(rings, (4, [-1, -.77, -.44, -.03, .34, .72, 1, 0]))


def volute(a, s, outer):
    """A band that leaves the cup and rolls up: the large ones meet under the corners, the small ones under the flower."""
    nodes = [(182, 577, 45), (193, 674, 49), (252, 796, 50), (332, 853, 51)] if outer else [(189, 587, 33), (177, 700, 34), (159, 770, 39)]
    centre, wide, turns, start = ((467, 799), 95, 1.62, 2.19) if outer else ((79, 786), 57, 1.55, 2.14)
    way, steps = 1 if outer else -1, 44
    for j in range(steps):
        u = j / (steps - 1)
        angle, r = start - TAU * u * turns, wide * (1 - u) ** 1.12 + (13 if outer else 9)
        nodes.append((centre[0] + way * r * cos(angle), centre[1] + r * sin(angle), (44 if outer else 26) * (1 - .84 * u ** .8)))
    rings = []
    for i, (x, z, w) in enumerate(nodes):
        p, q = nodes[max(0, i - 1)], nodes[min(i + 1, len(nodes) - 1)]
        phi, roll = atan2(q[1] - p[1], q[0] - p[0]), max(0, i - 4) / steps
        if outer:
            depth, body = 477 + (x - 172) * .265 + min(i, 12) * 1.6 + roll * 14, 113 if i > 2 else 58
        else:
            depth, body = 480 - .09 * x + 8 * roll, 85 if i > 1 else 47
        ring = []
        for t, h in ((-1, -16), (-.87, 7), (-.64, 10), (-.49, -2), (.45, -3), (.69, 10), (.91, 7), (1, -16), (.65, -body), (-.67, -body)):
            dx, dz = -w * sin(phi) * t, w * cos(phi) * t
            ring.append(point(a, s * (x + dx), depth + h * (1 if outer else .68) + (.265 if outer else -.09) * dx, z + dz))
        rings.append(ring)
    loft(rings, (5, [-1, -.87, -.64, -.49, .45, .69, .91, 1, .65, -.67]))
    # Stone behind the roll, and the round eye in its middle.
    back, d, eye = (92, 535, 19) if outer else (53, 445, 12)
    disc = lambda r, deep: [point(a, s * (centre[0] + cos(TAU * j / 20) * r), deep, centre[1] + sin(TAU * j / 20) * r) for j in range(20)]
    loft([disc(back * k, d + deep) for deep, k in ((-89, .8), (-43, 1.1), (-10, 1.0), (4, .86), (8, .1))])
    front = (477 + (centre[0] - 172) * .265 + 34) if outer else 480 - .09 * centre[0] + 9
    loft([disc(eye * k, front + deep) for deep, k in ((-46, 1), (-4, 1), (5, .82), (9, .45), (10, .08))])


def flower(a):
    """The stem from between the scrolls, and an open flower on the edge of the plate."""
    rings = []
    for r, h, w in ((410, 535, 18), (438, 725, 17), (447, 858, 21), (486, 965, 30)):
        rings.append([point(a, w * cos(TAU * i / 10), r + w * sin(TAU * i / 10), h) for i in range(10)])
    loft(rings)
    for j in range(7):
        f, rings = j - 3, []
        lean = f * .4
        for r, z, w, t in ((479, 874, 15, 19), (498, 922, 31, 34), (516, 964, 38, 40), (532, 1004, 36, 40), (530, 1048, 28, 30), (520, 1070, 14, 16)):
            x, z = sin(lean) * (z - 867) * .62, z - f * f * (z - 866) * .063
            rings.append([point(a, x + w * sin(TAU * h / 12) * (1 if h % 6 else .8), r - abs(f) * 9 + cos(lean) * 12 + t * cos(TAU * h / 12) * (.72 if h in (0, 1, 11) else 1), z - w * sin(TAU * h / 12) * sin(lean)) for h in range(12)])
        loft(rings, (4, [sin(TAU * h / 12) for h in range(12)]))
    loft([[point(a, 17 * k * cos(TAU * i / 12), 566 + deep, 985 + 17 * k * sin(TAU * i / 12)) for i in range(12)] for deep, k in ((-30, 1), (0, 1), (8, .7), (11, .1))])


def depth_of_cuts(q):
    """How deep the chisel went along the folds, 0 to 1."""
    code, u, v = q.T
    code, a = code.round().astype(int), np.abs(u)
    g = lambda t: np.exp(-t * t)
    fold = lambda x, w: g((a - x) / w) - .3 * g((a - x - w * 1.5) / (w * 1.6))
    fade = np.clip((1 - v) * 4, 0, 1)
    out = (code == 1) * fade * (fold(.23 + .07 * v, .05) + .7 * fold(.58 - .04 * v, .06) + .5 * fold(.05, .025) * v + .45 * fold(.80, .04))
    out += (code == 2) * (.75 * fold(.35 + .1 * v, .07) + .35 * fold(.08, .04) * v + .5 * fold(.72, .05))
    out += (code == 3) * .7 * (fold(.27, .05) + fold(.73, .045)) * np.clip(3 - v * 6, 0, 1)
    out += (code == 4) * (.8 * fold(.39, .07) + .4 * fold(.73, .05))
    return out + (code == 5) * .45 * fold(.62, .085)


# name, builder, turns round the bell, mirrored, share of the map, triangles of each level
STEPS = lambda n, start=0.: [start + TAU * j / n for j in range(n)]
PARTS = [
    ("bell", bell, [0.], False, .55, (760, 420, 200, 90)),
    ("low", lambda: acanthus(0, False), STEPS(8, pi / 8), False, 1.0, (640, 200, 60, 16)),
    ("high", lambda: acanthus(0, True), STEPS(8), False, 1.0, (640, 200, 60, 16)),
    ("stalk", lambda: stalk(0), STEPS(8, pi / 8), False, 1.0, (240, 70, 20, 6)),
    ("corner", lambda: volute(0, 1, True), STEPS(4), True, 1.0, (620, 190, 56, 16)),
    ("middle", lambda: volute(0, 1, False), STEPS(4), True, 1.0, (380, 110, 24, 8)),
    ("flower", lambda: flower(0), STEPS(4), False, 1.0, (380, 110, 30, 10)),
]


def parts():
    """Each part as (name, high model, turns, mirrored, share of the map, its levels)."""
    out = []
    for name, build, turns, both, dense, budgets in PARTS:
        points.clear()
        faces.clear()
        cuts.clear()
        build()
        o = solid(name, points, faces)
        mark = o.data.attributes.new("cut", "FLOAT_VECTOR", "POINT")
        for i, value in cuts.items():
            mark.data[i].vector = value
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        bm.to_mesh(o.data)
        bm.free()
        o.data.shade_smooth()
        if name != "bell":
            modify(o, "SUBSURF", levels=2)
        near = thin(o, budgets[0], name + "-0")
        if name != "bell":
            modify(o, "SUBSURF", levels=2)
            q = np.array([d.vector[:] for d in o.data.attributes["cut"].data])
            normal, place = np.array([v.normal[:] for v in o.data.vertices]), np.array([v.co[:] for v in o.data.vertices])
            place -= normal * (depth_of_cuts(q) * .0055)[:, None]
            o.data.vertices.foreach_set("co", place.ravel())
            o.data.update()
        o.data.shade_smooth()
        out.append((name, o, turns, both, dense, [near] + [thin(near, b, f"{name}-{k + 1}") for k, b in enumerate(budgets[1:])]))
    return out
