"""Fitted lingerie and pumps in the shared standing frame."""
import math

from people_tailoring import mound, shape_rings


def surface(model, rows, paints, shade=1, caps=False):
    """Emit strips of one continuous surface, splitting only at paint boundaries."""
    count = len(rows[0])
    faces = {}
    for row, paint_row in enumerate(paints):
        for column, paint in enumerate(paint_row):
            a = row * count + column
            b = row * count + (column + 1) % count
            faces.setdefault(paint, []).extend([
                (a, b, a + count), (a + count, b, b + count),
            ])
    if caps:
        for i in range(1, count - 1):
            faces[paints[0][0]].append((0, i + 1, i))
    points = [vertex for row in rows for vertex in row]
    for paint, triangles in faces.items():
        indices = sorted({i for face in triangles for i in face})
        remap = {i: new for new, i in enumerate(indices)}
        model.build(paint, [points[i][:3] for i in indices],
                    [tuple(remap[i] for i in face) for face in triangles],
                    [points[i][3] for i in indices], shade)


def leg_angles(fine):
    outer, inner = (24, 8) if fine else (8, 2)
    start = -math.pi / 3
    return ([start + (math.pi - 2 * start) * i / outer for i in range(outer + 1)]
            + [math.pi - start + (math.pi + 2 * start) * i / inner for i in range(1, inner)])


def opening(angle, side):
    c, s = math.cos(angle), math.sin(angle)
    inner = -math.sqrt(3) / 2
    outward = max(0, s - inner)
    # The two leg openings share the gusset's inner edge.
    x = .062 * c + (.003 + .006 * c) * min(1, outward / .45)
    y = .397 + .048 * abs(c) + .078 * (outward / (1 - inner)) ** 2.5
    return x, y, side * .058 * outward, 1


def brief_edge(angles):
    back = 4 * math.pi / 3
    right = [opening(angle, 1) for angle in angles if angle <= back + 1e-8]
    return right + [(x, y, -z, joint) for x, y, z, joint in right[-2:0:-1]]


def torso_point(angle, y, ahead, depth, width, joint, full, raised=0):
    c, s = math.cos(angle), math.sin(angle)
    x, z = ahead + depth * c, width * s
    # Broad soft volumes, with the cup shape falling away toward the sternum and armpit.
    x += (.051 if full else .042) * max(0, c) * mound(abs(z), .045, .032) * mound(y, .672, .041)
    x -= .011 * max(0, -c) * mound(abs(z), .045, .034) * mound(y, .481, .037)
    x += .007 * max(0, c) * mound(y, .527, .039)
    x -= .004 * max(0, c) * mound(y, .748 - abs(z) * .17, .01)
    return x + raised * c, y, z + raised * s, joint


def torso_rows(fine, full):
    extra = 1 if full else 0
    hips, waist, rib = .106 + .012 * extra, .080 + .010 * extra, .087 + .005 * extra
    # Rows 0 to 3 shape the briefs. Rows 7 to 12 trace the bra.
    rows = [
        (.486, -.005, .066, (hips + .107) / 2, 1),
        (.493, -.003, .069, hips * .99, (1, 2, .12)),
        (.502, -.003, .070, hips * .965, (1, 2, .2)),
        (.508, -.002, .069, hips * .943, (1, 2, .24)),
        (.523, .002, .067, waist * 1.09, (1, 2, .4)),
        (.56, .001, .061 + .005 * extra, waist, (1, 2, .78)),
        (.596, .001, .063, rib * .975, 2),
        (.621, .001, .066, rib, 2),
        (.628, .002, .066, rib, 2),
        (.642, .002, .068, rib * 1.035, 2),
        (.667, .002, .069, rib * 1.095, 2),
        (.693, .001, .069, rib * 1.13, 2),
        (.708, .0, .068, rib * 1.15, 2),
        (.734, -.003, .064, .1025, 2),
        (.746, -.005, .059, .113, 2),
        (.755, -.006, .055, .112, 2),
        (.763, -.006, .051, .104, 2),
        (.768, -.005, .049, .095, 2),
        (.774, -.004, .045, .078, 2),
        (.78, -.004, .039, .055, 2),
    ]
    if fine:
        return list(enumerate(rows))
    return [(i, rows[i]) for i in (0, 2, 3, 5, 7, 8, 10, 11, 12, 14, 16, 19)]


def bra_line(angle, full):
    c, s = max(0, math.cos(angle)), abs(math.sin(angle))
    return .647 + (.071 if full else .063) * mound(s, .64, .37) * c - .002 * c


def fitted_torso(model, name, full):
    model.select(name)
    bottom = brief_edge(leg_angles(model.fine))
    count = len(bottom)
    angles = [math.tau * i / count for i in range(count)]
    rows = [bottom]
    paints = []
    for index, (level, ahead, depth, width, joint) in torso_rows(model.fine, full):
        points = []
        for angle in angles:
            c = math.cos(angle)
            y = level
            if index < 4:
                y -= .010 * c * c
            if 7 <= index <= 12:
                low = .619 + .011 * (1 - max(0, c))
                top = bra_line(angle, full)
                fraction = {7: 0, 8: .15, 9: .32, 10: .62, 11: .92, 12: 1}[index]
                y = low + (top - low) * fraction
            relief = .001 if index < 4 else .0017 if 7 <= index <= 12 else 0
            points.append(torso_point(angle, y, ahead, depth, width, joint, full, relief))
        rows.append(points)
        paint = ("lower" if index < 2 else "lace" if index == 2 else
                 "top" if index in (9, 10, 11) else "lace" if index in (8, 12) else "skin")
        paints.append([paint] * count)
    surface(model, rows, paints)
    neck_rings = [(.765, -.006, .036, .043, 2), (.782, -.005, .04, .05, 2),
                  (.791, -.005, .036, .039, (2, 3, .26)), (.804, -.005, .032, .032, (2, 3, .5)),
                  (.82, -.004, .031, .031, (3, 2, .24)), (.837, -.002, .031, .03, 3),
                  (.866, .005, .029, .028, 3)]
    if not model.fine:
        neck_rings = [neck_rings[i] for i in (0, 2, 4, 6)]
    model.loft("skin", [(y, x, 0, d * .905, w * .905, j) for y, x, d, w, j in neck_rings],
               24 if model.fine else 8, .93)
    straps(model, rows)


def straps(model, rows):
    # Sample the shoulder silhouette at two lateral positions and carry each ribbon over it.
    def at(row, z, front):
        hits = []
        for a, b in zip(row, row[1:] + row[:1]):
            if min(a[2], b[2]) <= z < max(a[2], b[2]):
                t = (z - a[2]) / (b[2] - a[2])
                hits.append(tuple(a[i] + t * (b[i] - a[i]) for i in range(2)))
        x, y = (max if front else min)(hits)
        return x + (.0028 if front else -.0028), y + .0013, z

    def crown(z):
        lower = max(rows[-2], key=lambda vertex: abs(vertex[2]))
        upper = max(rows[-1], key=lambda vertex: abs(vertex[2]))
        t = (abs(z) - abs(lower[2])) / (abs(upper[2]) - abs(lower[2]))
        return lower[0] + t * (upper[0] - lower[0]), lower[1] + t * (upper[1] - lower[1]) + .002, z

    ribbons = [("top", (.060, .072))]
    if model.fine:
        ribbons = [("lace", (.060, .062)), ("top", (.062, .070)), ("lace", (.070, .072))]
    for side in (-1, 1):
        for paint, bounds in ribbons:
            start = -9 if model.fine else -5
            edges = [[at(row, side * z, True) for row in rows[start:-1]]
                     + [crown(side * z)] + [at(row, side * z, False) for row in reversed(rows[start:-1])]
                     for z in bounds]
            points = [point for edge in edges for point in edge]
            length = len(edges[0])
            faces = [(a, b, c) for i in range(length - 1)
                     for a, b, c in ((i, i + 1, i + length), (i + 1, i + length + 1, i + length))]
            if side > 0:
                faces = [(a, c, b) for a, b, c in faces]
            model.build(paint, points, faces, [2] * len(points), 1)


def pumps(model, across, ankle):
    count = 24 if model.fine else 8
    rows = []
    for step in (range(5) if model.fine else (0, 2, 4)):
        row = []
        for i in range(count):
            angle = math.tau * i / count
            c, s = math.cos(angle), math.sin(angle)
            x = .036 + .074 * c
            z = .030 * s * (1 - .41 * max(0, c) - .22 * max(0, -c))
            sole = .003 + .042 * min(1, max(0, (.063 - x) / .084)) ** 1.35
            if step == 0:
                x, z = .036 + .073 * c, z * .92
                y = sole
            elif step == 1:
                y = sole + .004
            elif step == 2:
                x, z = .035 + .073 * c, z * 1.03
                y = sole + .009
            else:
                x, z = .006 + (.037 if step == 3 else .033) * c, .024 * s
                y = .059 - .011 * c + (.002 if step == 4 else 0)
            row.append((x, y, across + z, ankle))
        rows.append(row)
    surface(model, rows, [["shoe"] * count] * (len(rows) - 1), caps=True)
    model.loft("shoe", [(0, -.031, across, .0034, .0032, ankle),
                        (.006, -.031, across, .0033, .0031, ankle),
                        (.032, -.029, across, .0044, .0045, ankle),
                        (.045, -.025, across, .0105, .012, ankle)],
               10 if model.fine else 5)


def heeled_legs(model):
    model.select("legs-heels")
    angles = leg_angles(model.fine)
    for side, hip in [(-1, 10), (1, 13)]:
        across = side * .051
        knee, ankle = hip + 1, hip + 2
        rings = [
            (.048, .001, .023, .022, ankle),
            (.073, -.002, .022, .020, (knee, ankle, .2)),
            (.107, -.004, .023, .021, knee),
            (.148, -.005, .029, .026, knee),
            (.185, -.003, .033, .030, knee),
            (.206, .003, .034, .031, knee),
            (.227, .009, .032, .030, (knee, hip, .25)),
            (.24, .012, .035, .032375, (hip, knee, .5)),
            (.266, .011, .036, .035, (hip, knee, .15)),
            (.312, .008, .041, .039, hip),
            (.334, .006, .045, .042, hip),
            (.346, .005, .047, .044, hip),
            (.38, .002, .052, .047, hip),
            (.409, -.003, .057, .050, (hip, 1, .2)),
        ]
        if model.fine:
            rings = list(shape_rings(rings, .018))
        else:
            rings = [rings[i] for i in (0, 4, 7, 10, 11, 13)]
        rows = []
        for y, ahead, depth, width, joint in rings:
            rows.append([(ahead + depth * math.cos(a), y, across + side * width * math.sin(a), joint)
                         for a in angles])
        rows.append([opening(a, side) for a in angles])
        if side < 0:
            rows = [list(reversed(row)) for row in rows]
        paints = [["shin" if y < .334 else "lace" if y < .346 else "skin"] * len(angles)
                  for y, *_ in rings]
        surface(model, rows, paints)
        pumps(model, across, ankle)


def figures(model):
    fitted_torso(model, "figure", False)
    fitted_torso(model, "figure-full", True)
    heeled_legs(model)
