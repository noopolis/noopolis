"""A plain bra, briefs and pumps in the shared standing frame."""
import math

from people_anatomy import trunk, contour, leg_section, leg_point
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
    outer, inner = (20, 8) if fine else (8, 2)
    start = -math.pi / 3
    return ([start + (math.pi - 2 * start) * i / outer for i in range(outer + 1)]
            + [math.pi - start + (math.pi + 2 * start) * i / inner for i in range(1, inner)])


# Fractions of stature from the adult ANSUR II hip-breadth 20-40% band
# measurements. Invert the standing leg scale before authoring.
HIP = .2091 / 2
RISE = .24 + (.4818 - .282) * .21 / .23


def opening(angle, side):
    # The outer arc maps to half the pelvis. Both inner arcs follow the same
    # centre line, in the same bone, down to the lowest point of the gusset.
    t = (angle + math.pi / 3) / (5 * math.pi / 3)
    if t >= 1 - 1e-8 or t <= 1e-8:
        u = 2 * math.cos(angle)
        return .047 * u, RISE + .009 * u * u, 0, 1
    c, s = math.cos(math.pi * t), math.sin(math.pi * t)
    # Rise from the gusset around the front of the hip. The back covers
    # more of the seat. Both halves share the same central endpoints.
    y = RISE + .009 + .041 * s ** 1.53 * (1 + .77 * c)
    x = (.047 + .026 * s ** .7) * c - .004 * s
    x -= .021 * max(0, -c) * mound(s, .46, .38)
    return x, y, side * HIP * s, 1


def brief_edge(angles):
    back = 4 * math.pi / 3
    right = [opening(angle, 1) for angle in angles if angle <= back + 1e-8]
    return right + [(x, y, -z, joint) for x, y, z, joint in right[-2:0:-1]]


def torso_point(angle, y, ahead, depth, width, joint, full, raised=0):
    c, s = math.cos(angle), math.sin(angle)
    depth, width = trunk("woman", y, depth, width, .004 if full else 0)
    x, z = ahead + depth * c, width * s
    x = contour(x, y, z, c)
    # Broad soft volumes, with the cup shape falling away toward the sternum and armpit.
    x += (.043 if full else .032) * max(0, c) * mound(abs(z), .043, .039) * mound(y, .661, .041)
    x -= .007 * max(0, -c) * mound(abs(z), .045, .034) * mound(y, .461, .039)
    x += .007 * max(0, c) * mound(y, .527, .039)
    x -= .004 * max(0, c) * mound(y, .748 - abs(z) * .17, .01)
    return x + raised * c, y, z + raised * s, joint


def torso_rows(fine, full):
    extra = 1 if full else 0
    hips, waist, rib = .106 + .004 * extra, .074 + .006 * extra, .084 + .005 * extra
    # Rows 0 to 3 shape the briefs. Rows 7 to 12 trace the bra.
    rows = [
        (.481, -.006, .071, hips, 1),
        (.49, -.005, .071, hips * .976, (1, 2, .12)),
        (.498, -.004, .07, hips * .946, (1, 2, .2)),
        (.511, -.003, .068, hips * .895, (1, 2, .24)),
        (.532, -.002, .062, waist * 1.12, (1, 2, .4)),
        (.555, -.003, .058 + .005 * extra, waist * 1.036, (1, 2, .78)),
        (.584, -.002, .061, rib * .957, 2),
        (.621, .001, .066, rib, 2),
        (.628, .002, .066, rib, 2),
        (.642, .002, .068, rib * 1.035, 2),
        (.667, .002, .069, rib * 1.095, 2),
        (.693, .001, .069, rib * 1.13, 2),
        (.708, .0, .068, rib * 1.15, 2),
        (.709, -.002, .065, .094, 2),
        (.746, -.005, .059, .099, 2),
        (.755, -.006, .055, .098, 2),
        (.763, -.006, .051, .094, 2),
        (.768, -.005, .049, .095, 2),
        (.774, -.004, .045, .078, 2),
        (.78, -.004, .039, .055, 2),
    ]
    if fine:
        return list(enumerate(rows))
    return [(i, rows[i]) for i in (0, 2, 4, 5, 7, 8, 10, 11, 12, 13, 16, 19)]


def bra_line(angle, full):
    c, s = max(0, math.cos(angle)), abs(math.sin(angle))
    return .65 + c * (.022 + (.043 if full else .038) * mound(s, .66, .39))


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
                # The waistband dips in front and rises over the hips.
                dx, low, dz, _ = bottom[len(points)]
                top = .509 - .026 * max(0, c) ** 2 - .011 * max(0, -c) ** 2
                if index < 3:
                    t = (.43, .76, 1)[index]
                    tx = -.004 + .07 * c - .009 * max(0, -c) * mound(abs(math.sin(angle)), .44, .37)
                    tz = (.096 + .002 * full) * math.sin(angle)
                    bulge = math.sin(math.pi * t)
                    x = dx + t * (tx - dx) + c * bulge * (.003 if c > 0 else .005)
                    z = dz + t * (tz - dz) + .002 * math.sin(angle) * bulge
                    points.append((x, low + (top - low) * t, z, joint))
                    continue
                y = .518 - .015 * max(0, c) ** 2
            if 7 <= index <= 12:
                low = .619 + .011 * (1 - max(0, c))
                top = bra_line(angle, full)
                fraction = {7: 0, 8: .15, 9: .33, 10: .53, 11: .77, 12: 1}[index]
                y = low + (top - low) * fraction
            if index == 13:
                y = .68 + .033 * max(0, c)
            relief = .0007 if index < 3 or 8 <= index <= 12 else 0
            points.append(torso_point(angle, y, ahead, depth, width, joint, full, relief))
        if model.fine and index in (4, 5, 6, 7):
            # Two tangent handles keep the arc from the hip crest to the
            # waist smooth, including after the height remap in the viewer.
            a, b = rows[-1], points
            mid = []
            for u, v, angle in zip(a, b, angles):
                y = .5 * (u[1] + v[1])
                z = .5 * (u[2] + v[2]) + math.sin(angle) * (.00018 if index == 4 else -.00056)
                x = .5 * (u[0] + v[0]) - .00062 * math.cos(angle)
                mid.append((x, y, z, {4: (1, 2, .32), 5: (1, 2, .59), 6: (1, 2, .89), 7: 2}[index]))
            rows.append(mid)
            paints.append(["skin"] * count)
        if model.fine and index in (10, 11, 12, 13, 14):
            # Follow the rib cage across the changing height of the cup.
            mid = []
            for angle, a, b in zip(angles, rows[-1], points):
                y = (a[1] + b[1]) / 2
                mid.append(torso_point(angle, y, ahead, depth, width, joint, full))
            rows.append(mid)
            paints.append(["top" if index <= 12 else "skin"] * count)
        rows.append(points)
        paint = "lower" if index <= 2 else "top" if 8 <= index <= 12 else "skin"
        paints.append([paint] * count)
    surface(model, rows, paints)
    # Continue directly into the neck. A second capped neck would leave
    # a gap above the shoulder line and a hard crease under the jaw.
    neck = [(.789, -.005, .039, .04, (2, 3, .2)), (.802, -.006, .032, .031, (2, 3, .45)),
            (.821, -.003, .028, .028, (3, 2, .22)), (.855, .006, .027, .026, 3)]
    neck_rows = [rows[-1]] + [[(x + d * math.cos(a), y, w * math.sin(a), j) for a in angles]
                              for y, x, d, w, j in (neck if model.fine else neck[1::2])]
    surface(model, neck_rows, [["skin"] * count] * (len(neck_rows) - 1))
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
        return x + (.002 if front else -.002), y + .0013, z

    def crown(z):
        lower = max(rows[-2], key=lambda vertex: abs(vertex[2]))
        upper = max(rows[-1], key=lambda vertex: abs(vertex[2]))
        t = (abs(z) - abs(lower[2])) / (abs(upper[2]) - abs(lower[2]))
        return lower[0] + t * (upper[0] - lower[0]), lower[1] + t * (upper[1] - lower[1]) + .002, z

    for side in (-1, 1):
        start = -11 if model.fine else -4
        edges = [[at(row, side * z, True) for row in rows[start:-1]]
                 + [crown(side * z)] + [at(row, side * z, False) for row in reversed(rows[start:-1])]
                 for z in (.057, .066)]
        points = [point for edge in edges for point in edge]
        length = len(edges[0])
        faces = [(a, b, c) for i in range(length - 1)
                 for a, b, c in ((i, i + 1, i + length), (i + 1, i + length + 1, i + length))]
        if side > 0:
            faces = [(a, c, b) for a, b, c in faces]
        model.build("top", points, faces, [2] * len(points), 1)


def pumps(model, across, ankle, angles, rim):
    count = len(angles)
    rows = []
    for step in (range(4) if model.fine else (0, 2)):
        row = []
        for angle in angles:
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
                x, z = .006 + .034 * c, .024 * s
                y = .055 - .011 * c
            row.append((x, y, across + z, ankle))
        rows.append(row)
    rows.append(rim)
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
            (.058, .001, .021, .018, ankle),
            (.073, -.002, *leg_section(.073), (knee, ankle, .2)),
            (.107, -.005, *leg_section(.107), knee),
            (.148, -.009, *leg_section(.148), knee),
            (.179, -.007, *leg_section(.179), knee),
            (.206, .001, *leg_section(.206), knee),
            (.227, .008, *leg_section(.227), (knee, hip, .25)),
            (.24, .01, *leg_section(.24), (hip, knee, .5)),
            (.266, .011, *leg_section(.266), (hip, knee, .15)),
            (.295, .009, *leg_section(.295), hip),
            (.331, .007, *leg_section(.331), hip),
            (.364, .002, *leg_section(.364), (hip, 1, .075)),
            (.392, -.001, *leg_section(.392), (hip, 1, .38)),
        ]
        if model.fine:
            rings = list(shape_rings(rings, .012))
        else:
            rings = [rings[i] for i in (0, 1, 4, 7, 10, 12)]
        rows = []
        for y, ahead, depth, width, joint in rings:
            ring = []
            for a in angles:
                c, s = math.cos(a), math.sin(a)
                x, z = leg_point(ahead + depth * c, y, across + side * width * s, a * side, side)
                # Keep the patella in line with the ankle. The thigh widens
                # laterally first, then turns in under the seat. Lift the
                # outer loops to follow the opening and keep a curved inseam.
                outer = (1 + s) * .5
                calf = mound(y, .166, .058)
                thigh = min(1., max(0., (y - .238) / .094))
                radius = (z - across) * (1 - .098 * calf - .114 * thigh - .059 * mound(y, .24, .034))
                z = across + radius + side * (.002 * thigh - .002 * mound(y, .236, .032))
                x = ahead + (x - ahead) * (1 + .026 * calf + .04 * thigh)
                # Round the knee cap and fill the medial quadriceps above
                # it. The silhouettes of the thigh and shin turn in at
                # different heights on the inside and outside of the leg.
                x -= .0027 * max(0, c) * mound(y, .24, .012)
                x += .0019 * max(0, c) * mound(y, .227, .01)
                z += side * (.0011 * mound(y, .24, .027) - .0022 * max(0, -s) * mound(y, .273, .033))
                upper = max(0, (y - .295) / .097) ** 1.6
                h = y + upper * (.031 * outer ** 1.65 + .003)
                x -= upper * .017 * max(0, -c) * (.8 + .2 * s)
                z += side * .003 * upper * outer
                z -= side * (.0011 * mound(y, .33, .035) + .002 * mound(y, .182, .034))
                # Carry the last two thigh sections into the opening.
                # This avoids a flat triangular fan beneath the briefs.
                if upper > 0:
                    tx, ty, tz, _ = opening(a, side)
                    blend = upper * .39
                    z += (tz - z) * blend
                    x += (tx - x) * blend
                    h += (ty - h) * blend * .54
                ring.append((x, h - .007 * c if joint == ankle else h, z, joint))
            rows.append(ring)
        rows.append([opening(a, side) for a in angles])
        if model.fine:
            # Relax the inner rings without moving the shared borders.
            for _ in range(2):
                new = [rows[0]]
                for a, b, c in zip(rows, rows[1:], rows[2:]):
                    ring = []
                    for left, point, right in zip(a, b, c):
                        t = (point[1] - left[1]) / (right[1] - left[1])
                        def relax(k):
                            return .61 * point[k] + .39 * ((1 - t) * left[k] + t * right[k])
                        ring.append((relax(0), point[1], relax(2), point[3]))
                    new.append(ring)
                rows = new + [rows[-1]]
        if side < 0:
            rows = [list(reversed(row)) for row in rows]
        paints = [["skin"] * len(angles)] * len(rings)
        surface(model, rows, paints)
        pumps(model, across, ankle, angles if side > 0 else [-a for a in reversed(angles)], rows[0])


def figures(model):
    fitted_torso(model, "figure", False)
    fitted_torso(model, "figure-full", True)
    heeled_legs(model)
