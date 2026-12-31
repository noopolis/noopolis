# The outside of a street car close up: the measured body is kept, and what is painted flat on it gets depth: wheels with
# tyre, spokes, brake and bolts, lamps with bowls and bulbs behind clear glass, lamp fields, mirror glass, a shut sunroof.
import math

import numpy as np

import car_shell
from car_mesh import Mesh, box, circle, grid, join, lathe, loft, plate, ring_plate, solid, tube
from car_trim import carpet_line

TO_ROAD = .0035     # a tyre is this much flat where it stands


def pieces(m):
    """The parts of a mesh that hang together, corners at one place welded: a number per face."""
    _, weld = np.unique(np.round(m.v * 2000).astype(np.int64), axis=0, return_inverse=True)
    f, up = weld.ravel()[m.f], list(range(int(weld.max()) + 1))

    def root(i):
        while up[i] != i:
            up[i] = up[up[i]]
            i = up[i]
        return i
    for a, b, c in f.tolist():
        ra, rb, rc = root(a), root(b), root(c)
        up[rb] = ra
        up[rc] = ra
    return np.array([root(i) for i in f[:, 0].tolist()])


def cut(m, height):
    """Cuts every triangle that crosses a height, so that a colour can end there in a clean line."""
    v, f, part = m.v.tolist(), [], []
    for tri, kind in zip(m.f.tolist(), m.part):
        up = [v[i][1] > height for i in tri]
        if all(up) or not any(up):
            f.append(tri)
            part.append(kind)
            continue
        lone = next(i for i in range(3) if up.count(up[i]) == 1)
        a, b, c = tri[lone], tri[(lone + 1) % 3], tri[(lone + 2) % 3]
        new = []
        for q in (b, c):
            t = (height - v[a][1]) / (v[q][1] - v[a][1])
            v.append([v[a][k] + t * (v[q][k] - v[a][k]) for k in range(3)])
            new.append(len(v) - 1)
        f += [[a, new[0], new[1]], [new[0], b, c], [new[0], c, new[1]]]
        part += [kind] * 3
    return Mesh(v, f, np.array(part, dtype=object), m.crease).called(m.name, m.open)


def seams(m, deep=.010, under=.010, lip=.0013):
    """Folds the open edges of the sheets in under their neighbour: gaps between panels are dark, never open. The dark
    begins a little on the sheet, as its edge is round, so that a gap has its true four or five millimetres."""
    _, first, weld = np.unique(np.round(m.v * 2000).astype(np.int64), axis=0, return_index=True, return_inverse=True)
    weld = weld.ravel()
    v, f = m.v[first], weld[m.f]
    face = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    normal = np.zeros_like(v)
    for k in range(3):
        np.add.at(normal, f[:, k], face)
    normal /= np.maximum(np.linalg.norm(normal, axis=1), 1e-12)[:, None]
    uses = {}
    for t, tri in enumerate(f.tolist()):
        for k in range(3):
            uses.setdefault(tuple(sorted((tri[k], tri[(k + 1) % 3]))), []).append((t, tri[k], tri[(k + 1) % 3]))
    rim = [u[0] for u in uses.values() if len(u) == 1 and u[0][1] != u[0][2]]
    out = np.zeros_like(v)
    for t, a, b in rim:
        way = np.cross(v[b] - v[a], face[t])
        way /= max(np.linalg.norm(way), 1e-12)
        out[a] += way
        out[b] += way
    out /= np.maximum(np.linalg.norm(out, axis=1), 1e-12)[:, None]
    points, n = np.vstack([v - out * lip + normal * .0005, v + normal * .0002, v + out * under - normal * deep]), len(v)
    faces = [q for _, a, b in rim for s in (0, n) for q in ((a + s, b + s, b + s + n), (a + s, b + s + n, a + s + n))]
    used, faces = np.unique(faces, return_inverse=True)
    return Mesh(points[used], faces.reshape(-1, 3), "car_rubber").called("seam", True)


def pick(m, keep):
    used, f = np.unique(m.f[keep], return_inverse=True)
    out = Mesh(m.v[used], f.reshape(-1, 3), m.part[keep], m.crease)
    return out.called(m.name, m.open)


def widen(c, v, part):
    """The true width of the car, given to a point of the file: sheets grow, wheels and number plates only move out."""
    x, side = np.abs(v[:, 0]), np.sign(v[:, 0])
    if part in ("car_tyre", "car_rim"):
        return np.c_[v[:, 0] + side * c.body_half * (c.widen - 1), v[:, 1:]]
    if part.startswith("car_plate"):
        return v
    return np.c_[side * np.where(x < c.body_half, x * c.widen, x + c.body_half * (c.widen - 1)), v[:, 1:]]


def wheel(c):
    """A left wheel, its face towards +x, about its hub: tyre, rim of five double spokes, bolts and the brake behind."""
    R, r, w = c.tyre_r, c.rim_r, c.tyre_w / 2
    grooves = [g * w / .083 for g in (-.045, -.015, .015, .045)]
    across = sorted([*np.linspace(-w * .80, w * .80, 7), *(g + d for g in grooves for d in (-.0046, -.0040, .0040, .0046))])
    tread = [(R - .0045 * (abs(x) / (w * .8)) ** 3 - (.0075 if any(abs(x - g) < .0043 for g in grooves) else 0), x) for x in across]
    side = [(R - .010, .875), (R - .020, .935), (R - .038, .985), (R - .058, 1.), (R - .078, .975), (r + .020, .93), (r + .012, .92), (r + .010, .885), (r + .002, .86), (r - .004, .80)]
    ring = [(q, w * s) for q, s in side]
    tyre = lathe([(q, -x) for q, x in ring[::-1]] + tread + ring + [(r - .004, 0)], "car_tyre", 52, closed=True)
    tyre.crease = 32
    lip = w * .86
    barrel = lathe([(r + .001, lip), (r - .006, lip + .003), (r - .012, lip - .004), (r - .016, lip - .022), (r - .022, lip - .05), (r - .024, -lip + .02), (r - .008, -lip), (r + .001, -lip), (r - .002, 0)], "car_rim", 48, closed=True)
    parts = [tyre, barrel]
    face = lip - .012
    spokes = getattr(c, "spokes", 5)
    for k in range(spokes):
        for d in (-8.5, 8.5):
            a = math.radians(90 + 360 / spokes * k + d)
            foot = math.radians(90 + 360 / spokes * k + d * 1.35)
            rings = []
            for t in np.linspace(0, 1, 7):
                q, b = .036 + (r - .050) * t, foot + (a - foot) * t
                mid, across = np.array([math.cos(b), 0, math.sin(b)]) * q, np.array([-math.sin(b), 0, math.cos(b)])
                half, deep = .0125 - .003 * t + .004 * t ** 6, .012 + .006 * (1 - t)
                h = face - .018 + .016 * t ** 1.6
                rings.append([mid + across * half * u + np.array([0, h + deep * v, 0]) for u, v in ((-1, -1), (1, -1), (1, .25), (.72, .85), (.3, 1), (-.3, 1), (-.72, .85), (-1, .25))])
            parts.append(loft(rings, "car_rim", 35))
    parts.append(lathe([(0, face + .002), (.024, face + .002), (.029, face - .002), (.030, face - .008), (.052, face - .010), (.056, face - .016), (.056, face - .050), (0, face - .050)], "car_rim", 40))
    parts += [lathe([(0, face - .004), (.0075, face - .004), (.0085, face - .010), (0, face - .010)], "car_chrome", 6).at(.041 * math.cos(a), 0, .041 * math.sin(a)) for a in np.radians(90 + 90 * np.arange(4) + 45)]
    parts.append(tube([(0, 0, r - .020), (0, face * .8, r - .024)], .004, "car_rubber", 6).at(0, 0, 0))
    parts.append(lathe([(0, .012), (.062, .012), (.064, -.008), (.122, -.008), (.122, -.028), (0, -.028)], "car_disc", 48))
    block = [[(q * math.cos(a), h, q * math.sin(a)) for q, h in ((.088, .006), (.132, .006), (.138, -.002), (.138, -.036), (.088, -.044))] for a in np.radians(np.linspace(150, 212, 9))]
    parts.append(loft(block, "car_steel", 30))
    m = join(parts).called("wheel")
    m.turn("z", -90)
    m.crease = 32
    m.v[:, 1] = np.maximum(m.v[:, 1], -R + TO_ROAD)
    return m


def wheels(c):
    """The left front wheel in its place, then where all four stand: x, y, z of the hub and 1 or -1 for left or right."""
    home = wheel(c)
    out = []
    for x, z in (c.hub_front, c.hub_rear):
        for s in (1, -1):
            m = home.copy() if s > 0 else home.mirrored()
            at = (s * x, c.tyre_r - TO_ROAD, z)
            out.append((m.at(*at), (*at, s)))
    return out


def bowl(r, deep, part="car_bowl"):
    """A lamp's reflector that opens to +z, with its bulb."""
    depth = [(r * math.sqrt(t), -deep * (1 - t)) for t in np.linspace(.02, 1, 9)]
    m = lathe([(0, -deep)] + depth + [(r * 1.05, .002), (r * 1.05, -deep * .5), (0, -deep - .004)], part, 32, closed=False)
    return [m.turn("x", 90), lathe([(0, -.006), (.006, -.006), (.007, .010), (.005, .020), (0, .022)], "car_bulb", 14).turn("x", 90).at(0, 0, -deep + .004)]


def lamps(c, lens):
    """Behind each clear lamp glass: a dark box that follows it, two bowls and the amber one at the corner."""
    out = []
    kinds = pieces(lens)
    for k in np.unique(kinds):
        glass = pick(lens, kinds == k)
        side = np.sign(glass.v[:, 0].mean())
        # The box: the glass drawn back into the car, and a wall from its rim to there.
        edges = {}
        _, weld = np.unique(np.round(glass.v * 2000).astype(np.int64), axis=0, return_inverse=True)
        weld = weld.ravel()
        for tri in glass.f:
            for a, b in ((0, 1), (1, 2), (2, 0)):
                key = tuple(sorted((weld[tri[a]], weld[tri[b]])))
                edges.setdefault(key, []).append((tri[a], tri[b]))
        middle = glass.v.mean(0)
        inside = lambda v: middle + (v - middle) * (.97, .92, 1) - (0, 0, .085)
        back = Mesh(inside(glass.v), glass.f, "car_bowl_dark")
        rim = [e[0] for e in edges.values() if len(e) == 1]
        wall = [m for a, b in rim for m in (glass.v[a], glass.v[b], inside(glass.v[b]), inside(glass.v[a]))]
        n = np.arange(len(rim)) * 4
        sides = Mesh(wall, np.vstack([np.c_[n, n + 1, n + 2], np.c_[n, n + 2, n + 3]]), "car_bowl_dark")
        out += [back.called("lamp box", True), sides.called("lamp box", True)]
        for i, spec in enumerate(c.lamp_bowls):
            x, r = spec[:2]
            part = spec[2] if isinstance(spec[2], str) else "car_bowl_amber" if i == len(c.lamp_bowls) - 1 else "car_bowl"
            near = glass.v[np.argsort(np.abs(glass.v[:, 0] - side * x))[:14]]
            low, high = near[:, 1].min(), near[:, 1].max()
            z = near[:, 2].min() - .012
            y = (low + high) / 2 + .002
            if hasattr(c, "style"):
                # The lens sweeps around the wing. Each bowl sits under the patch in front of it.
                q = glass.v[np.argsort(abs(glass.v[:, 0] - side * x))[:6]]
                y = spec[2]
                z = q[:, 2].mean() - .044
                if c.style in ("round", "city"):
                    z = (1.615, 1.576, 1.561)[i] if c.style == "round" else (1.151, 1.143, 1.063)[i]
                    r *= .81
            out += [m.at(side * x, y, z).called("lamp bowl") for m in bowl(r, .045, part)]
    return out


def outside(c, body):
    """The measured body with its flat places made round. body: {material: Mesh} straight from the file."""
    out, clear = [], []
    parts = {}
    for name, m in body.items():
        m.v = widen(c, m.v, name)
        parts[name] = m
    if hasattr(c, "style"):
        out, clear = car_shell.finish(c, parts, (pieces, pick, seams, cut, lamps))
        return out, clear, wheels(c)
    trim = parts["car_trim"]
    kinds, keep = pieces(trim), np.ones(len(trim.f), bool)
    for k in np.unique(kinds):
        rows = kinds == k
        p = trim.v[trim.f[rows]].reshape(-1, 3)
        low, high = p.min(0), p.max(0)
        for box_low, box_high in c.drop:
            if (low >= box_low).all() and (high <= box_high).all():
                keep[rows] = False
        for box_low, box_high, part in c.recolour:
            if (np.abs(p).min(0) >= box_low).all() and (np.abs(p).max(0) <= box_high).all():
                trim.part[rows] = part
        if high[2] - low[2] > 2.5 and high[1] < c.floor + .12:                 # the block under the floor stays under the carpet
            used = np.unique(trim.f[rows])
            trim.v[used, 1] = np.minimum(trim.v[used, 1], c.floor - .06)
        if low[1] > c.roof_hatch[0] - .03 and high[1] > c.roof_hatch[0] + .06 and high[1] < c.roof_hatch[0] + .10:
            used = np.unique(trim.f[rows])
            trim.v[used] = shut(c, trim.v[used])
    line = np.array(carpet_line(c))[::-1]                                      # and so do the wheel arches and the plate below
    rise, v = line[line[:, 0] > 0], trim.v
    under = (np.abs(v[:, 0]) < c.wall) & (v[:, 2] > -.70) & (v[:, 2] < c.pedal_z + .20) & (v[:, 1] < c.floor + .50)
    steep = under & (v[:, 1] > c.floor + .06) & (v[:, 2] > 0)
    v[steep, 2] = np.maximum(v[steep, 2], np.interp(v[steep, 1], rise[:, 1], rise[:, 0]) + .02)
    flat = under & ~steep
    v[flat, 1] = np.minimum(v[flat, 1], np.interp(v[flat, 2], line[:, 0], line[:, 1]) - .02)
    a, b, d = (trim.v[trim.f[:, k]] for k in range(3))
    way = np.cross(b - a, d - a)
    way /= np.maximum(np.linalg.norm(way, axis=1), 1e-12)[:, None]
    mid = (a + b + d) / 3
    (x1, z0, z1), y1 = c.lid
    keep &= ~((np.abs(way[:, 1]) > .55) & (np.abs(mid[:, 0]) < x1) & (mid[:, 1] < y1) & (mid[:, 1] > .82) & (mid[:, 2] > z0) & (mid[:, 2] < z1))
    face = (np.abs(mid[:, 0]) > c.body_half * c.widen - .02) & (way[:, 2] < -.8) & (mid[:, 1] > .88) & (mid[:, 2] < .56)
    trim.part[face] = "car_mirror"
    out.append(pick(trim, keep).called("body trim", True))
    glass = parts["car_glass"]
    kinds = pieces(glass)
    for k in np.unique(kinds):
        m = pick(glass, kinds == k)
        if m.v[:, 1].min() > c.roof_hatch[0] - .03:
            m.v = shut(c, m.v)
            m.part[:] = "car_glass"
            out.append(m.called("roof hatch", True))
        else:
            m.part[:] = "car_window"
            clear.append(m.called("window", True))
    lens = parts["car_headlight"]
    lens.part[:] = "car_lens"
    clear.append(lens.called("lamp glass", True))
    out += lamps(c, lens)
    tail = parts["car_taillight"]
    kinds = pieces(tail)
    tail = pick(tail, np.isin(kinds, [k for k in np.unique(kinds) if (kinds == k).sum() > 20]))
    low, ahead = c.tail_foot                                   # a stray corner of the measured lamp is sheet
    tail.part[((tail.v[tail.f][:, :, 1] < low) & (tail.v[tail.f][:, :, 2] > ahead)).any(1)] = "car_paint"
    for height in sorted({h for low_, high_, _ in c.tail_fields for h in (low_, high_)}):
        tail = cut(tail, height)
    high = tail.v[tail.f].mean(1)[:, 1]
    for low_, high_, part in c.tail_fields:
        tail.part[(high > low_) & (high < high_)] = part
    gaps = seams(parts["car_paint"])
    x, y, z = np.abs(gaps.v[gaps.f].mean(1)).T * np.array([[1], [1], [-1]])
    gaps = pick(gaps, ~((abs(y - low) < .035) & (z > ahead - .012) & (z < ahead + .05) & (x > .70)))
    out += [tail.called("tail lamp", True), gaps]
    for name in ("car_paint", "car_plate_yellow", "car_plate_blue", "car_chrome", "car_interior"):
        if name in parts:
            out.append(parts[name].called("body" if name == "car_paint" else "plate", True))
    return out, clear, wheels(c)


def shut(c, v):
    """Lets the tilted glass of the roof down on its front hinge."""
    y, z, degrees = c.roof_hatch
    a = math.radians(degrees)
    dy, dz = v[:, 1] - y, v[:, 2] - z
    return np.c_[v[:, 0], y + dy * math.cos(a) + dz * math.sin(a), z + dz * math.cos(a) - dy * math.sin(a)]
