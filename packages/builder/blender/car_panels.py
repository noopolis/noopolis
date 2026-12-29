"""Outer panels for the additional street bodies. Section stations and wheel centres stay fixed at every distance.
Coordinates in metres, with positive z toward the nose. A pair of panels shares the same stamped edge."""
import math

import numpy as np

from car_mesh import box, grid, tube


def across(rows, z):
    return float(np.interp(z, *zip(*rows)))


def pair(m):
    return [m, m.mirrored()]


def sheet(rows, name, normal):
    m = grid(rows, "car_" + name, crease=51)
    f = m.v[m.f]
    if np.cross(f[:, 1] - f[:, 0], f[:, 2] - f[:, 0]).sum(0) @ normal < 0:
        m.flip()
    return m


def waist(c, z):
    """The fold under the windows. The bonnet and the boot meet the same crease at each end of the cabin."""
    w, h = across(c.glass_x, z), across(c.belt, z)
    for sign, start, end in ((1, c.belt[-1][0], c.nose), (-1, c.belt[0][0], c.tail_z)):
        if sign * (z - start) > 0:
            t = (z - start) / (end - start)
            w = (1 - t) * w + t * (c.wall + .003)
            h += ((c.bonnet if sign > 0 else c.boot) - h) * (.44 * t + .56 * t * t)
    return w, h


def flank(c, z, detail):
    """The open wheel wells, rolls along the sills and two shoulder lines."""
    low, half = c.clearance, c.body_half
    w, h = waist(c, z)
    dz = min(abs(z - hub[1]) for hub in (c.hub_front, c.hub_rear))
    r, arch = c.tyre_r, c.tyre_r + .061
    over = dz <= arch + 1e-6
    if over:
        low = r + math.sqrt(max(0, arch * arch - dz * dz))
    bulge = max(0, 1 - max(0, dz - arch) / .155)
    end = max(0., 1 - min(c.nose - z, z - c.tail_z) / .40) ** 2
    x = half - .018 * (1 - bulge) - .064 * end
    roll = min(.085, (h - low) * .31)
    row = [(x - .032, low), (x, low + roll), (x - .012, h - roll), (w, h)]
    if detail == 2:
        row = [(x - .105, low + .012), (x - .014, low), (x, low + .018), (x - .002, low + .039),
               (x - .018, low + roll), (x - .029, low + roll + .019),
               (x - .022, h - roll - .044), (x - .004, h - roll), (x - .009, h - roll + .021), (w, h)]
    if detail == 0:
        row = [(x - .002, low), row[2], row[-1]]
    return [(u, y, z) for u, y in row]


def panels(c, detail):
    front, back = c.belt[-1][0], c.belt[0][0]
    stations = [c.tail_z, back, front, c.nose]
    if detail:
        stations += [z for z, _ in c.belt] + [c.tail_z + .18, c.nose - .18]
    for _, hub in (c.hub_front, c.hub_rear):
        r = c.tyre_r + .061
        stations.extend(hub + r * np.cos(np.linspace(0, math.pi, [5, 11, 23][detail])))
        stations += [hub - r - .022, hub + r + .022]
    zs = sorted(set(round(z, 6) for z in stations if c.tail_z <= z <= c.nose))
    flank_rows = [flank(c, z, detail) for z in zs]
    out = pair(sheet(flank_rows, "paint", [1, 0, 0]))
    # Underside between the sills and inner arch walls. The floor never crosses the rubber.
    out.append(sheet([[(s * (c.wall - .18), c.clearance + .006, z) for s in (-1, 1)] for z in [c.tail_z, c.nose]], "trim", [0, -1, 0]))
    if detail:
        out += pair(sheet([[r[0], (c.wall - .18, r[0][1] + .02, r[0][2]), (c.wall - .18, c.clearance + .006, r[0][2])] for r in flank_rows], "trim", [-1, -1, 0]))
    for sign, border in ((1, front), (-1, back)):
        if sign < 0 and c.style == "pickup":
            out += load_bed(c, back, zs, detail)
            continue
        cap = []
        for z in zs:
            if (z - border) * sign < -1e-5:
                continue
            w, h = waist(c, z)
            cap.append([(f * w, h + .037 * (1 - f * f), z) for f in np.linspace(-1, 1, [3, 7, 17][detail])])
        out.append(sheet(cap, "paint", [0, 1, 0]))
    return out


def load_bed(c, back, zs, detail):
    # A separate cab wall, steel rails and a ribbed liner between the rear wheel tubs.
    out = []
    floor, inner = .831, c.wall - .105
    at = c.tail_z + .065
    stops = sorted([at, back] + [z for z in zs if at < z < back])
    rail = []
    for z in stops:
        x, y = waist(c, z)
        rail.append([(x, y, z), (inner, y, z), (inner, floor, z)])
    out += pair(sheet(rail, "trim", [-1, 1, 0]))
    out.append(sheet([[(s * inner, floor, z) for s in (-1, 1)] for z in (at, back)], "trim", [0, 1, 0]))
    for z, sign in ((back, -1), (at, 1)):
        w, h = waist(c, z)
        out.append(sheet([[(s * w, y, z) for s in (-1, 1)] for y in (floor - .018, h)], "paint", [0, 0, sign]))
    out.append(sheet([[(s * waist(c, z)[0], waist(c, z)[1], z) for s in (-1, 1)] for z in (c.tail_z, at)], "trim", [0, 1, 0]))
    if detail == 2:
        for x in np.linspace(-inner + .075, inner - .075, 17):
            out.append(box((.035, .018, back - at - .018), .006, "car_trim", 1).at(x, floor + .004, (at + back) / 2))
    return out


def greenhouse(c, detail):
    """Each door light lies between a pair of posts. The roof rolls down onto their upper ends."""
    out = []
    fractions = np.linspace(-1, 1, [3, 7, 17][detail])
    def roof(z, f):
        top = across(c.roof_mid, z) + .048
        return (f * (across(c.roof_half, z) + .053), top + (across(c.roof_side, z) + .043 - top) * (.22 * f**2 + .78 * f**6), z)
    def edge(z, f):
        x, h = waist(c, z)
        return (x * f, h + .037 * (1 - f * f), z)
    sections = [z for z, _ in c.roof_mid]
    if detail == 2:
        sections = sorted(sections + [(a + b) / 2 for a, b in zip(sections, sections[1:])])
    out.append(sheet([[roof(z, f) for f in fractions] for z in sections], "paint", [0, 1, 0]))
    for i, sign in ((-1, 1), (0, -1)):
        high, low = sections[i], c.belt[i][0]
        def point(f, t):
            xyz = (1 - t) * np.array(edge(low, f)) + t * np.array(roof(high, f))
            xyz[2] += sign * .044 * (1 - f * f) * math.sin(t * math.pi)
            return xyz
        for a, b, name in [(-1, -.915, "paint"), (-.915, .915, "glass"), (.915, 1, "paint")]:
            fs = np.linspace(a, b, len(fractions) if name == "glass" else 2)
            out.append(sheet([[point(f, t) for f in fs] for t in np.linspace(0, 1, [2, 3, 6][detail])], name, [0, 0, sign]))
        if detail == 2:
            for t in (0, 1):
                out.append(tube([point(f, t) for f in fractions], .009, "car_trim", 6))
    b = c.post_b
    bounds = [(sections[0], c.belt[0][0]), (c.post_c[0][0][2], c.post_c[0][1][2]),
              (b[1][0][2], b[1][1][2]), (b[0][0][2], b[0][1][2]),
              (c.post_a[1][0][2], c.post_a[1][1][2]), (sections[-1], c.belt[-1][0])]
    for i, ((u, v), (a, b)) in enumerate(zip(bounds, bounds[1:])):
        ss = [0, 1] + [(z - u) / (a - u) for z in sections if u < z < a]
        ss += [(z - v) / (b - v) for z, _ in c.belt if v < z < b]
        ss = sorted(set(ss))
        rows = []
        for t in np.linspace(0, 1, [2, 3, 7][detail]):
            line = []
            for s in ss:
                p = (1 - t) * np.array(edge(v + (b - v) * s, 1)) + t * np.array(roof(u + (a - u) * s, 1))
                p[0] += .017 * math.sin(t * math.pi)
                line.append(p)
            rows.append(line)
        out += pair(sheet(rows, ["paint", "glass", "trim", "glass", "paint"][i], [1, 0, 0]))
        if detail == 2:
            for j in (0, -1):
                out += pair(tube([line[j] for line in rows], .009, "car_trim", 6))
        if detail == 2:
            for j in (0, -1):
                out += pair(tube(rows[j], .012, "car_trim", 6))
    return out


def ends(c, detail):
    out = []
    for sign, at, name, centre, inner, height in ((1, c.nose, "headlight", *c.front_light), (-1, c.tail_z, "taillight", *c.rear_light)):
        # Curved face with an opening cut around each lens. Its upper line runs into the shoulder.
        cap_w, top = waist(c, at)
        flank_edge = flank(c, at, detail)
        mid_w = flank_edge[-2][0]
        outer = mid_w - .027
        def face(x, y, d=0):
            return (x, y, at + sign * (d + .091 * (1 - (x / mid_w) ** 4)))
        def level(x, t):
            return centre + height * (t - .5) + c.sweep * (abs(x) - inner) ** 2
        span = np.linspace(inner, outer, [2, 4, 10][detail])
        xs = [0., *span, mid_w]
        upper, lower = [], []
        for x in xs:
            r = x / mid_w
            upper.append([face(x, level(max(inner, x), 1)), (r * cap_w, top + .037 * (1 - r * r), at)])
            lower.append([(r * flank_edge[0][0], c.clearance, at),
                          face(x, c.clearance + .071, -.018), face(x, level(max(inner, x), 0))])
        for rows in (upper, lower):
            out += pair(sheet(rows, "paint", [0, 0, sign]))
        for points, part in (([0, inner], "paint"), (span, name), ([outer, mid_w], "paint")):
            out += pair(sheet([[face(x, level(max(inner, x), t)) for x in points] for t in (0, 1)], part, [0, 0, sign]))
        if detail:
            # Wrap the leading edge down the side into the pressed steel wing.
            p = [face(mid_w, level(mid_w, t)) for t in (0, 1)]
            out += pair(sheet([[flank_edge[-2], flank_edge[-1]], p], "paint", [1, 0, sign]))
        if detail == 2:
            belt = [face(x, level(x, t)) for t, points in ((1, span), (0, span[::-1])) for x in points]
            out += pair(tube(belt, .007, "car_trim", 6, closed=True))
        def strip(y, wide, high, part, depth=.005):
            coords = np.linspace(-wide, wide, [3, 7, 17][detail])
            out.append(sheet([[face(x, y + h, depth) for x in coords] for h in [-high / 2, high / 2]], part, [0, 0, sign]))
        if sign == 1:
            strip(centre, inner * .97, .188, "trim")
            strip(c.clearance + .151, mid_w * .84, .121, "trim")
            if detail:
                for h in np.linspace(-.082, .082, 6 if detail == 2 else 3):
                    strip(centre + h, inner * .956, .009, "chrome", .013)
            plate_y = centre - .172
        else:
            strip(c.clearance + .107, mid_w * .88, .065, "trim")
            if detail:
                strip(centre + .086, inner * .95, .015, "chrome")
            plate_y = centre - .050
        def plaque(low, high, material, depth):
            return sheet([[(x * sign, plate_y + y, at + sign * (.091 + depth)) for x in (low, high)]
                          for y in (-.055, .055)], material, [0, 0, sign])
        if detail:
            out.append(box((.553, .137, .018), .006, "car_trim", 1).at(0, plate_y, at + sign * .095))
        out += [plaque(-.26, .26, "plate_yellow", .015), plaque(-.26, -.195, "plate_blue", .016)]
    return out


def hardware(c, detail):
    if not detail:
        return []
    out = []
    x, y = waist(c, c.door[1])
    z = c.door[1] - .07
    # Short pedestal, body colour casing and the actual rearward surface of the mirror.
    out += pair(tube([(x - .018, y + .021, z + .08), (c.body_half + .033, y + .073, z)], .033, "car_trim", 8))
    out += pair(box((.185, .126, .129), .047, "car_paint", detail).at(c.body_half + .05, y + .094, z))
    out += pair(box((.149, .094, .014), .006, "car_glass", detail).at(c.body_half + .05, y + .095, z - .063))
    if detail == 1:
        return out
    for z in [c.door[1], c.door[0], c.hub_rear[1] + .076]:
        rows = flank(c, z, detail)
        path = [(x + .001, y, a) for x, y, a in rows[(1 if detail == 2 else 0):]]
        out += pair(tube(path, .0036, "car_trim", 5))
    for z in (c.door[0] + .16, c.hub_rear[1] + .275):
        near = flank(c, z, detail)
        x, y, _ = near[-2]
        out += pair(box((.033, .035, .182), .013, "car_paint", detail).at(x + .014, y - .011, z))
        if detail == 2:
            out += pair(box((.021, .049, .128), .009, "car_trim", 1).at(x, y - .027, z))
    return out


def wheels(c, detail):
    out = []
    r, w, rim = c.tyre_r, c.tyre_w, c.rim_r
    n = [8, 12, 40][detail]
    angles = np.arange(n) * (2 * math.pi / n)
    for x, z in (c.hub_front, c.hub_rear):
        for part, sections in (("tyre", [(-w / 2, r), (w / 2, r), (w / 2, rim)]),
                               ("rim", [(w / 2, rim), (w / 2 - .014, 0)])):
            if part == "tyre" and detail:
                sections = [(-w / 2, r - .022), (-w * .37, r), (w * .37, r), (w / 2, r - .022), (w / 2, rim)]
            rows = [[(x + dx, r + radius * math.cos(a), z + radius * math.sin(a)) for a in angles] for dx, radius in sections]
            out += pair(grid(rows, "car_" + part, around=True).flip())
        if detail == 2:
            for a in np.arange(c.spokes) * 2 * math.pi / c.spokes:
                out += pair(box((.012, rim * .86, .044), .004, "car_chrome", 1).turn("x", math.degrees(a)).at(x + w * .5, r + .49 * rim * math.cos(a), z + .49 * rim * math.sin(a)))
    return out
