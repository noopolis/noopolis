# Seats of the street cars: cushions as one skin with side rolls, sewn grooves and ribs across, head rests on two posts,
# side plates, runners and belts. Lengths in metres, for one seat about x = 0, then set in place.
import math

import numpy as np

from car_mesh import Mesh, box, curve, ease, grid, join, lathe, rotation, spline, sweep, tube, volume

SEW = .0035     # half the width of a sewn groove


def about(points, spread=(-2.2, -1, 0, 1, 2.2)):
    """Sample places that catch the groove at each point."""
    return [p + k * SEW for p in points for k in spread]


def cushion(half, thick, long, front, seams, ribs, cloth, side, power=5., puff=.007, roll=.03, back_part=None, splits=()):
    """A sewn cushion lying along +z with its sat side up (+y). half, thick: curves over 0..1 along it; front(a, s): how far
    the sat side stands out, a from -1 to 1 across; seams: across the cushion, as shares of half; ribs: seams across it, as
    shares of its length; splits: grooves along it at these shares, through ribs and all."""
    inner = max(seams) if seams else 1.
    a = np.unique(np.round(np.r_[np.linspace(-1, 1, 31), [sign * v for sign in (1, -1) for v in about(seams, (-.022 / SEW, -.009 / SEW, 0, .009 / SEW, .022 / SEW))],
                                 about(splits, (-.02 / SEW, -.008 / SEW, 0, .008 / SEW, .02 / SEW))], 5))
    a = a[(a >= -1) & (a <= 1)]
    under = np.linspace(1, -1, 15)[1:-1]
    # Its ends are round: rings close together there, and at the ribs.
    ends = .5 - .5 * np.cos(np.linspace(0, math.pi, 34))
    s = np.unique(np.round(np.r_[ends, [r + k / long for r in ribs for k in (-.018, -.007, 0, .007, .018)]], 5))
    s = s[(s >= 0) & (s <= 1)]
    round_end = np.maximum(1 - np.abs(2 * s - 1) ** 9, 0) ** (1 / 3.2)
    rings, kinds = [], []
    for t, e in zip(s, round_end):
        w, h = float(half(t)) * (.55 + .45 * e), float(thick(t)) * e
        edge = np.maximum(1 - np.abs(a) ** power, 0) ** (1 / power)
        sewn = np.zeros_like(a)
        for q in seams:
            sewn = np.maximum(sewn, np.exp(-((np.abs(a) - q) * w / SEW) ** 2))
        for q in splits:
            sewn = np.maximum(sewn, 1.6 * np.exp(-((a - q) * w / SEW) ** 2))
        middle = ease((inner - np.abs(a)) / .06)
        nearest = min((abs(t - r) * long for r in ribs), default=1.)
        cells = np.array(sorted([-.12, *ribs, 1.12]))
        k = np.clip(np.searchsorted(cells, t) - 1, 0, len(cells) - 2)
        full = 1 - abs(2 * (t - cells[k]) / (cells[k + 1] - cells[k]) - 1) ** 3 if len(ribs) else 0
        rise = np.array([front(x, t) for x in a]) + middle * (puff * full - SEW * 1.1 * math.exp(-(nearest / SEW) ** 2)) - SEW * 1.5 * sewn + roll * np.exp(-((np.abs(a) - .82) / .17) ** 2)
        top = np.c_[a * w, h * .5 * edge + rise * edge * e, np.full(len(a), t * long)]
        low_edge = np.maximum(1 - np.abs(under) ** power, 0) ** (1 / power)
        low = np.c_[under * w, -h * .5 * low_edge, np.full(len(under), t * long)]
        rings.append(np.vstack([top, low]))
    m = grid(rings, side, around=True, crease=60)
    n, count = len(s), len(a) + len(under)
    m.v = np.vstack([m.v, rings[0].mean(0), rings[-1].mean(0)])
    j = np.arange(count)
    k = (j + 1) % count
    m.f = np.vstack([m.f, np.c_[j, k, np.full(count, n * count)], np.c_[(n - 1) * count + k, (n - 1) * count + j, np.full(count, n * count + 1)]])
    # The cloth ends at the seams, on the sat side only.
    centre = np.r_[(a[:-1] + a[1:]) / 2, np.full(count - len(a) + 1, 9.)]
    cell = np.r_[np.tile(np.tile(np.arange(count), n - 1), 2), np.full(2 * count, count - 1)]
    m.part = np.where((np.abs(centre[cell]) < inner) & (len(seams) > 0), cloth, side).astype(object)
    middle = m.v[m.f].mean(1)
    if back_part:
        m.part[middle[:, 1] < -.2 * thick(np.clip(middle[:, 2] / long, 0, 1)) * .5] = back_part
    m.open = False
    return m.flip() if volume(m) < 0 else m


def piping(half, thick, long, front, at, s0, s1, part, roll=.03, power=5.):
    """The thin welt sewn into a seam along a cushion."""
    out = []
    for sign in (1, -1):
        path = []
        for t in np.linspace(s0, s1, 22):
            e = max(1 - abs(2 * t - 1) ** 9, 0) ** (1 / 3.2)
            w, edge = float(half(t)) * (.55 + .45 * e), (1 - at ** power) ** (1 / power)
            y = float(thick(t)) * e * .5 * edge + (front(sign * at, t) + roll * math.exp(-((at - .82) / .17) ** 2)) * edge * e
            path.append((sign * at * w, y - .0008, t * long))
        out.append(tube(path, .0028, part, 6))
    return out


def lean(mesh, foot, degrees):
    """Stands a lying cushion up on its rear end: its sat side looks ahead, then leans back."""
    turn = np.array([[1, 0, 0], [0, math.sin(math.radians(degrees)), math.cos(math.radians(degrees))], [0, math.cos(math.radians(degrees)), -math.sin(math.radians(degrees))]])
    mesh.v = mesh.v @ turn.T + foot
    return mesh if np.linalg.det(turn) > 0 else mesh.flip()


def head_rest(wide, high, thick, foot, degrees, part):
    n = curve([(0, .80), (.25, .97), (.6, 1), (1, .86)])
    pad = cushion(lambda t: n(t) * wide / 2, lambda t: thick * (1 - .25 * ease((np.asarray(t, float) - .4) / .6)), high, lambda a, t: .008 * (1 - a * a), [.86], [], part, part, power=3.4, roll=0, puff=0)
    posts = [tube([(x, .0, -.10), (x, .0, .05)], .006, "car_steel", 8) for x in (-.065, .065)]
    cups = [tube([(x, .0, -.055), (x, .0, -.035)], .013, "car_plastic", 10) for x in (-.065, .065)]
    return [lean(m, foot, degrees).called(name) for m, name in ((pad, "head rest"), *((p, "head rest post") for p in posts), *((p, "head rest cup") for p in cups))]


def front_seat(c, side):
    """One front seat; side is 1 for the car's left. Its lever sits at the door."""
    x, y, z = c.seat_x * side, c.seat_y, c.seat_z
    half_c, thick_c = curve([(0, .222), (.3, .243), (.75, .25), (1, .235)]), curve([(0, .10), (.5, .13), (1, .145)])
    rise_c = lambda a, t: .012 * a * a - .010 * math.exp(-((t - .30) / .25) ** 2) * (1 - a * a)
    long_c = .50
    seat = cushion(half_c, thick_c, long_c, rise_c, [.66], [.20, .38, .56, .74], "car_cloth", "car_fabric", roll=.030, back_part="car_plastic")
    welt = piping(half_c, thick_c, long_c, rise_c, .66, .06, .93, "car_piping", roll=.030)
    parts = [seat.called("seat cushion")] + [w.called("seat cushion") for w in welt]
    for m in parts:
        m.turn("x", -5).at(x, y - .068, z)
    half_b, thick_b = curve([(0, .205), (.25, .238), (.55, .247), (.8, .222), (1, .165)]), curve([(0, .13), (.35, .115), (.75, .085), (1, .070)])
    rise_b = lambda a, t: (.018 * math.exp(-((t - .28) / .20) ** 2) - .008 * math.exp(-((t - .72) / .2) ** 2)) * (1 - a * a)
    long_b, foot, slope = .60, np.array([x, y - .02, z - .045]), 21
    back = cushion(half_b, thick_b, long_b, rise_b, [.64], [.17, .31, .45, .59, .73, .87], "car_cloth", "car_fabric", roll=.034, back_part="car_plastic")
    out = [lean(back, foot, slope).called("seat back")] + [lean(w, foot, slope).called("seat back") for w in piping(half_b, thick_b, long_b, rise_b, .64, .05, .94, "car_piping", roll=.034)]
    top = foot + rotation("x", -slope) @ np.array([0, long_b + .035, 0])
    out += head_rest(.27, .185, .085, top, slope - 6, "car_fabric")
    pocket = grid([[(px, py - .006 * math.sin(math.pi * (px + .15) / .3) - .004, pz) for px in np.linspace(-.15, .15, 13)] for pz, py in zip(np.linspace(.12, .34, 7), np.linspace(-.062, -.052, 7))], "car_fabric").flip()
    out.append(lean(pocket, foot, slope).called("seat back pocket", True))
    # What carries it: a pan, two side covers with the hinge, and runners on the floor.
    low = c.floor
    pan = box((.40, .05, .40), .015, "car_plastic").at(x, y - .150, z + .25)
    covers = [box((.020, .075, .44), .010, "car_plastic", 3).turn("x", -9).at(x + s * .262, y - .085, z + .165) for s in (1, -1)]
    hinges = [lathe([(0, -.012), (.034, -.012), (.038, -.006), (.038, .006), (.034, .012), (0, .012)], "car_plastic", 20).turn("z", 90).at(x + s * .262, y - .035, z - .015) for s in (1, -1)]
    knob = lathe([(0, 0), (.030, 0), (.034, .006), (.034, .018), (.028, .024), (0, .024)], "car_plastic", 24).turn("z", -90 * side).at(x + side * .274, y - .035, z - .015)
    runners = [box((.036, .028, .46), .006, "car_steel", 1).at(x + s * .19, low + .016, z + .20) for s in (1, -1)]
    legs = [box((.030, y - .160 - low - .026, .034), .004, "car_steel", 1).at(x + s * .19, (y - .160 + low + .026) / 2, z + dz) for s in (1, -1) for dz in (.06, .36)]
    bar = tube([(x - .13, y - .165, z + .36), (x - .13, y - .165, z + .49), (x + .13, y - .165, z + .49), (x + .13, y - .165, z + .36)], .006, "car_steel", 8)
    buckle = [box((.018, .075, .034), .006, "car_plastic", 2).turn("x", -20).at(x - side * .292, y - .005, z + .02), box((.012, .006, .022), .002, "car_red", 1).turn("x", -20).at(x - side * .292, y + .033, z + .006),
              box((.010, .075, .018), .003, "car_plastic", 1).turn("x", -20).at(x - side * .292, y - .072, z + .044)]
    if getattr(c, "style", "") in ("city", "box"):
        knob.at(-.021 * side, 0, 0)
    named = [(pan, "seat frame"), *((m, "seat cover") for m in covers), *((m, "seat hinge") for m in hinges), (knob, "seat knob"), *((m, "seat runner") for m in runners), *((m, "seat leg") for m in legs), (bar, "seat bar"), *((m, "buckle") for m in buckle)]
    out = parts + out + [m.called(n) for m, n in named]
    for m in out:
        m.name = ("left " if side > 0 else "right ") + m.name
    return out


def bench(c):
    """The rear bench: one cushion with two hollows, a split back and two head rests."""
    wide, y, z = c.bench_half, c.bench_y, c.bench_z
    hollow = lambda a: math.exp(-((abs(a) - .50) / .23) ** 2)
    half_c, thick_c = (lambda t: wide * np.ones_like(np.asarray(t, float))), curve([(0, .12), (.5, .15), (1, .16)])
    rise_c = lambda a, t: -.022 * hollow(a) * math.exp(-((t - .35) / .35) ** 2)
    seat = cushion(half_c, thick_c, c.bench_long, rise_c, [.90], [.24, .46, .68], "car_cloth", "car_fabric", power=14, roll=.012, splits=(-.055, .055))
    out = [seat.turn("x", -8).at(0, y - .070, z).called("bench cushion")]
    long_b, slope, foot = c.bench_high, c.bench_lean, np.array([0, y - .01, z - .05])
    for sign in (1, -1):
        half_b, thick_b = curve([(0, wide / 2 - .004), (.5, wide / 2 - .003), (1, wide / 2 - .02)]), curve([(0, .13), (.5, .11), (1, .085)])
        rise_b = lambda a, t: (-.020 * (1 - a * a) + .014 * math.exp(-((t - .25) / .2) ** 2) * (1 - a * a))
        back = cushion(half_b, thick_b, long_b, rise_b, [.80], [.20, .38, .56, .74, .90], "car_cloth", "car_fabric", power=9, roll=.016, back_part="car_carpet")
        out.append(lean(back.at(sign * wide / 2, 0, 0), foot, slope).called("bench back"))
        top = foot + rotation("x", -slope) @ np.array([0, long_b + .030, 0]) + (sign * wide * .54, 0, 0)
        out += head_rest(.24, .125, .070, top, slope - 8, "car_fabric")
        out.append(box((.020, .060, .030), .006, "car_plastic", 2).turn("x", -30).at(sign * .10, y + .035, z + .030).called("rear buckle"))
        out.append(box((.012, .005, .020), .002, "car_red", 1).turn("x", -30).at(sign * .10, y + .063, z + .014).called("rear buckle"))
    return out
