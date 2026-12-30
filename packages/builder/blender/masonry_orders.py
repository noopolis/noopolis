"""Classical parts built on a `Masonry` mesh: columns, pilasters, capitals, entablatures, gables, framed windows, vases."""
import math
import numpy as np
from masonry_mesh import Masonry, Side


def leaf(mesh: Masonry, radius: float, h: float, tall: float, wide: float, turn: float, curl: float, finish: str) -> None:
    """A leaf of a capital: it climbs the bell, folded along its rib, and its tip curls out."""
    rows = ((0.0, 0.0, 0.9), (0.12, 0.72, 1.0), (1.0, 0.92, 0.45))
    points = []
    for out, up, w in rows:
        o = radius + out * curl
        points += [(o, -w * wide / 2, h + up * tall), (o + 0.07 * tall, 0.0, h + up * tall), (o, w * wide / 2, h + up * tall)]
    with mesh.at(0, 0, 0, turn):
        for i in range(2):
            for k in (0, 1):
                a, b = 3 * i + k, 3 * i + k + 1
                mesh.face([points[a], points[b], points[b + 3], points[a + 3]], finish)


def capital(mesh: Masonry, r: float, tall: float, finish: str = "column") -> None:
    """A Corinthian capital over a shaft of radius `r`, from the height 0 of the frame."""
    mesh.lathe([(r * 1.12, 0), (r * 1.12, 0.05 * tall), (r * 1.02, 0.5 * tall), (r * 1.3, 0.86 * tall)], 10, finish)
    for row, (h, height, curl) in enumerate(((0.05, 0.40, 0.42), (0.30, 0.42, 0.52))):
        for k in range(8):
            leaf(mesh, r * (1.0 + 0.05 * row), h * tall, height * tall, r * 0.78, (k + 0.5 * row) * math.tau / 8, curl * r, finish)
    for k in range(4):  # The volutes at the corners.
        leaf(mesh, r * 1.08, 0.52 * tall, 0.36 * tall, r * 0.55, (k + 0.5) * math.tau / 4, 0.62 * r, finish)
        with mesh.at(0, 0, 0, (k + 0.5) * math.tau / 4):
            mesh.box(r * 1.42, r * 1.72, -r * 0.15, r * 0.15, 0.68 * tall, 0.86 * tall, finish, bottom=True)
    # The top slab, hollowed on each side.
    corner, inner, outline = r * 1.86, r * 1.30, []
    for k in range(4):
        q = (k + 0.5) * math.tau / 4
        for d, o in ((-0.07, corner), (0.07, corner), (math.tau / 8, inner)):
            outline.append((o * math.cos(q + d), o * math.sin(q + d)))
    for (a, b) in zip(outline, outline[1:] + outline[:1]):
        mesh.face([(*a, 0.86 * tall), (*b, 0.86 * tall), (*b, tall), (*a, tall)], finish)
    mesh.face([(*p, 0.86 * tall) for p in reversed(outline)], finish)


def column(mesh: Masonry, h0: float, h1: float, r: float, cap: float, sides: int = 14, finish: str = "column") -> None:
    """A Corinthian column from its foot to the top of its capital."""
    mesh.fresh()
    foot, p = r * 1.05, 1.38 * r
    mesh.box(-p, p, -p, p, h0, h0 + 0.32 * r, finish)
    mesh.lathe([(1.36 * r, h0 + 0.32 * r), (1.40 * r, h0 + 0.46 * r), (1.32 * r, h0 + 0.62 * r), (1.12 * r, h0 + 0.70 * r),
                (1.22 * r, h0 + 0.88 * r), (foot, h0 + 1.02 * r)], sides, finish, crease=1.0)
    low, high = h0 + 1.02 * r, h1 - cap
    mesh.lathe([(foot, low), (r, low + 0.2), (r * 0.985, low + (high - low) * 0.4), (r * 0.93, low + (high - low) * 0.72), (r * 0.86, high)], sides, finish)
    with mesh.at(0, 0, h1 - cap):
        capital(mesh, r * 0.86, cap, finish)


def shaft(mesh: Masonry, r: float, low: float, neck: float) -> None:
    """Two arrises and the hollow of each flute. The shader eases the depth to zero in the distance."""
    count = 24 * 3
    angles = np.repeat(np.arange(24), 3) + np.tile([-.41, 0., .41], 24)
    angles *= math.tau / 24
    ring = np.column_stack((np.cos(angles), np.sin(angles)))
    k = np.arange(count)
    j = (k + 1) % count
    side = np.vstack((np.column_stack((k, j, j + count)), np.column_stack((k, j + count, k + count))))
    loops = [(r, low), (.976 * r, low + (neck - low) * .48), (.86 * r, neck)]
    points = np.vstack([np.column_stack((ring * radius, np.full(count, h))) for radius, h in loops])
    normals = np.tile(np.column_stack((ring, np.full(count, .009))), (len(loops), 1))
    mesh.add(points, np.vstack([side + i * count for i in range(len(loops) - 1)]), normals, "flute")
    mesh.seed[-1][:] = 2 * (mesh.next_seed // 2) + np.tile(k % 3 == 1, len(loops))


def ionic(mesh: Masonry, h0: float, h1: float, r: float, finish: str = "column") -> None:
    """An Ionic column with two tori, a fluted shaft and an egg band under the scrolls."""
    mesh.fresh()
    p, low, neck = 1.36 * r, h0 + .80, h1 - 1.05 * r
    mesh.box(-p, p, -p, p, h0, h0 + .17, finish)
    base = [(1.26, .17), (1.36, .20), (1.39, .27), (1.35, .34), (1.10, .45),
            (1.13, .50), (1.22, .53), (1.26, .60), (1.21, .66), (1.08, .68), (1., .80)]
    mesh.lathe([(a * r, h0 + h) for a, h in base], 16, finish, crease=1.28)
    shaft(mesh, r, low, neck)
    mesh.lathe([(.80 * r, neck), (.93 * r, neck + .028), (.93 * r, neck + .083),
                (.86 * r, neck + .1), (.86 * r, neck + .28), (1.12 * r, neck + .42)], 16, finish)
    mesh.box(-r, r, -1.06 * r, 1.06 * r, neck + .39, neck + .90 * r, finish, bottom=True)
    first = mesh.count
    for k in range(20):
        with mesh.at(0, 0, neck, math.tau * k / 20):
            # The pointed ends rest on the bead. The inner halves lie within the echinus.
            egg = [(.56, 0, .085), (.56, .075, .205), (.56, .056, .28),
                   (.56, 0, .302), (.56, -.056, .28), (.56, -.075, .205)]
            for a, b in zip(egg, egg[1:] + egg[:1]):
                mesh.face([a, b, (.65, 0, .207)], finish)
    face = Side(mesh, (0, 0), (0, 1))
    for s in (-1.12 * r, 1.12 * r):
        face.ring(s, neck + .48 * r, .42 * r, 0., .98 * r, finish, 12)
        face.ring(s, neck + .48 * r, .32 * r, .27 * r, 1.01 * r, finish, 8)
        face.ring(s, neck + .48 * r, .14 * r, 0., 1.05 * r, finish, 6)
    with mesh.at(0, 0, neck):
        placement = np.column_stack((mesh.turn, mesh.move))
        mesh.casts.append((first, mesh.count, "ionic", placement.round(6).ravel().tolist()))
    mesh.box(-1.12 * r, 1.12 * r, -1.2 * r, 1.2 * r, neck + .90 * r, h1, finish, bottom=True)


def pilaster(side: Side, s: float, h0: float, h1: float, w: float, out: float, cap: float, finish: str = "stone") -> None:
    """A flat column on a wall, with a flat capital."""
    side.mesh.fresh()
    side.box(s - w * 0.62, s + w * 0.62, h0, h0 + 0.22, 0, out + 0.12, finish)
    side.box(s - w * 0.56, s + w * 0.56, h0 + 0.22, h0 + 0.5, 0, out + 0.07, finish)
    side.box(s - w / 2, s + w / 2, h0 + 0.5, h1 - cap, 0, out, finish)
    side.prism([(s - w * 0.5, h1 - cap), (s + w * 0.5, h1 - cap), (s + w * 0.74, h1 - 0.14 * cap), (s - w * 0.74, h1 - 0.14 * cap)], 0, out + 0.06, finish)
    for row, (low, high, n) in enumerate(((0.06, 0.42, 3), (0.34, 0.70, 2), (0.60, 0.86, 3))):
        for k in range(n):
            x = s + (k - (n - 1) / 2) * w * 0.36 * (1.25 if row == 2 else 1.0)
            y0, y1 = h1 - cap * (1 - low), h1 - cap * (1 - high)
            a, b, c, d = side.point(x - w * 0.16, y0, out + 0.05), side.point(x + w * 0.16, y0, out + 0.05), side.point(x + w * 0.14, y1, out + 0.24), side.point(x - w * 0.14, y1, out + 0.24)
            side.mesh.face([a, b, c, d], finish)
            side.mesh.face([d, c, side.point(x + w * 0.12, y1, out + 0.06), side.point(x - w * 0.12, y1, out + 0.06)], finish)
    side.box(s - w * 0.80, s + w * 0.80, h1 - 0.14 * cap, h1, 0, out + 0.24, finish)


def entablature(h0: float, h1: float, reach: float) -> list[tuple[float, float]]:
    """The profile over columns: three bands, the frieze, the cornice standing out by `reach`."""
    t = h1 - h0
    # The bands step out over a small slope: a level ledge as thin as a finger breaks into dashes from across a street.
    return [(0, h0), (0, h0 + 0.10 * t), (0.04, h0 + 0.10 * t + 0.05), (0.04, h0 + 0.22 * t), (0.08, h0 + 0.22 * t + 0.05), (0.08, h0 + 0.30 * t), (0.16, h0 + 0.33 * t),
            (0.02, h0 + 0.33 * t), (0.02, h0 + 0.62 * t), (0.12, h0 + 0.66 * t), (0.12, h0 + 0.71 * t), (0.22, h0 + 0.74 * t),
            (reach * 0.86, h0 + 0.80 * t), (reach * 0.86, h0 + 0.90 * t), (reach, h1), (0, h1 + 0.06)]


def brackets(side: Side, s0: float, s1: float, h: float, tall: float, o0: float, o1: float, gap: float, slope: float = 0.0) -> None:
    """The row of small blocks under a cornice; `slope` lifts it along the way."""
    n = max(1, round((s1 - s0) / gap))
    for k in range(n):
        s, w = s0 + (k + 0.5) * (s1 - s0) / n, gap * 0.24
        a, b = h + (s - w - s0) * slope, h + (s + w - s0) * slope
        p, face = side.point, side.mesh.face
        face([p(s - w, a, o1), p(s + w, b, o1), p(s + w, b + tall, o1), p(s - w, a + tall, o1)])
        face([p(s - w, a, o0), p(s + w, b, o0), p(s + w, b, o1), p(s - w, a, o1)])
        face([p(s - w, a, o0), p(s - w, a, o1), p(s - w, a + tall, o1), p(s - w, a + tall, o0)])
        face([p(s + w, b, o1), p(s + w, b, o0), p(s + w, b + tall, o0), p(s + w, b + tall, o1)])


def gable(side: Side, s0: float, s1: float, h0: float, apex: float, reach: float, field: str = "plaster", thick: float = 0.62) -> None:
    """A gable on a cornice from `s0` to `s1` that stands out by `reach`: the sunk field and the two sloping cornices."""
    mid = (s0 + s1) / 2
    # Sample the sky behind the relief as well as at the three deeply shaded corners.
    for i in range(10):
        a, b = i / 10, (i + 1) / 10
        bottom, top = h0 + a * (apex - h0), h0 + b * (apex - h0)
        left = s0 + a * (mid - s0)
        for k in range(10 - i):
            x = left + k * (s1 - s0) / 10
            y = x + (s1 - s0) / 10
            line = [side.point(x, bottom, 0.03), side.point(y, bottom, 0.03), side.point((x + y) / 2, top, 0.03)]
            side.mesh.face(line, field)
            if k:
                side.mesh.face([line[0], line[2], side.point(x - (y - x) / 2, top, 0.03)], field)
    slope = (apex - h0) / (mid - s0)
    for way in (1, -1):
        at = lambda s: s if way > 0 else s0 + s1 - s
        def strip(low0, low1, o0, o1):
            a, b = [(at(s0 + max(0.0, -d) / slope), h0 + max(0.0, d)) for d in (low0, low1)]
            c, d = (at(mid), apex + low1), (at(mid), apex + low0)
            outline = [b, a, d, c] if way > 0 else [c, d, a, b]
            side.prism(outline, o0, o1)
        strip(-thick, -thick * 0.62, 0, reach * 0.30)
        strip(-thick * 0.62, -0.22 * thick, 0, reach * 0.84)
        strip(-0.22 * thick, 0.10 * thick, 0, reach)
    half = Side(side.mesh, side.point(s0, 0)[:2], side.point(mid, 0)[:2])
    other = Side(side.mesh, side.point(mid, 0)[:2], side.point(s1, 0)[:2])
    n = half.length
    low = h0 - thick * 0.62 - 0.17
    brackets(half, n * 0.10, n * 0.985, low + n * 0.10 * slope, 0.17, 0, reach * 0.72, 0.62, slope)
    brackets(other, n * 0.015, n * 0.90, apex - thick * 0.62 - 0.17 - n * 0.015 * slope, 0.17, 0, reach * 0.72, 0.62, -slope)


def frame(side: Side, s: float, h: float, w: float, t: float, band: float = 0.16, out: float = 0.07) -> None:
    """A raised border round a panel or a window."""
    side.box(s - w / 2 - band, s - w / 2, h - band, h + t + band, 0, out)
    side.box(s + w / 2, s + w / 2 + band, h - band, h + t + band, 0, out)
    side.box(s - w / 2, s + w / 2, h + t, h + t + band, 0, out)
    side.box(s - w / 2, s + w / 2, h - band, h, 0, out)


def crowned(side: Side, s: float, h: float, w: float, t: float, scale: float = 1.0) -> None:
    """The dressing of a window or niche: its border, a sill on two feet, a lintel on brackets and a small gable."""
    k = scale
    e, top = w / 2 + 0.24 * k, h + t
    for a, b in ((-e, -w / 2), (w / 2, e)):
        side.box(s + a, s + b, h, top + 0.12 * k, 0, 0.09 * k)
    side.box(s - w / 2, s + w / 2, top, top + 0.12 * k, 0, 0.09 * k)
    side.box(s - e - 0.12 * k, s + e + 0.12 * k, h - 0.2 * k, h, 0, 0.2 * k)
    side.box(s - e - 0.02 * k, s + e + 0.02 * k, top + 0.12 * k, top + 0.56 * k, 0, 0.12 * k)
    for x in (-e - 0.06 * k, e - 0.14 * k):
        side.box(s + x, s + x + 0.2 * k, top - 0.15 * k, top + 0.56 * k, 0, 0.24 * k)
        side.box(s + x, s + x + 0.2 * k, h - 0.42 * k, h - 0.2 * k, 0, 0.14 * k)
    g, low = e + 0.32 * k, top + 0.56 * k
    side.box(s - g, s + g, low, low + 0.14 * k, 0, 0.38 * k)
    side.prism([(s - g, low + 0.14 * k), (s + g, low + 0.14 * k), (s, low + 0.14 * k + g * 0.42)], 0, 0.14 * k)
    for way in (1, -1):
        a, b, c, d = (s - way * g, low + 0.14 * k), (s, low + 0.14 * k + g * 0.42), (s, low + 0.30 * k + g * 0.42), (s - way * g, low + 0.28 * k)
        side.prism([a, b, c, d] if way > 0 else [d, c, b, a], 0, 0.40 * k)


def vase(mesh: Masonry, h: float, r: float, tall: float, finish: str = "stone", sides: int = 8) -> None:
    mesh.lathe([(r * 0.55, h), (r * 0.3, h + 0.16 * tall), (r * 0.8, h + 0.34 * tall), (r, h + 0.58 * tall), (r * 0.62, h + 0.7 * tall),
                (r * 0.82, h + 0.76 * tall), (r * 0.4, h + 0.9 * tall), (0, h + tall)], sides, finish, crease=1.1)


def baluster(mesh: Masonry, h: float, r: float, tall: float) -> None:
    mesh.lathe([(r * 0.8, h), (r, h + 0.34 * tall), (r * 0.42, h + 0.78 * tall), (r * 0.8, h + tall)], 5, "stone", crease=1.2)


def flight(mesh: Masonry, u0: float, h: float, half: float, steps: int, tread: float, finish: str = "step") -> float:
    """Steps going down along +u from the edge `u0` of a floor at `h`, closed at both ends; returns where they end."""
    rise = h / steps
    for k in range(steps):
        a, b, top = u0 + k * tread, u0 + (k + 1) * tread, h - k * rise
        mesh.face([(a, -half, top - rise), (a, half, top - rise), (a, half, top), (a, -half, top)], finish)
        if k < steps - 1:
            mesh.face([(a, -half, top - rise), (b, -half, top - rise), (b, half, top - rise), (a, half, top - rise)], finish)
            for v, way in ((-half, 1), (half, -1)):
                mesh.face([(a, v, 0), (b, v, 0), (b, v, top - rise), (a, v, top - rise)][::way], finish)
    return u0 + (steps - 1) * tread
