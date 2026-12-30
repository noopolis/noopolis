"""Fit the inner lining and the door reveals to the pressed surface, including its tumblehome at the rear."""
import numpy as np

from types import SimpleNamespace

from car_mesh import grid


def width(skin, points):
    """Outer x at each (height, length). A long door triangle can span several samples."""
    y, z = points.T
    result = np.zeros(len(y))
    order = np.argsort(z)
    p = skin.v[skin.f]
    low, high = p.min(axis=1), p.max(axis=1)
    keep = (low[:, 1] <= y.max()) & (high[:, 1] >= y.min()) & (high[:, 0] > .40)
    start, end = [np.searchsorted(z[order], q[keep, 2], side) for q, side in [(low, 'left'), (high, 'right')]]
    for (a, b, d), first, last in zip(p[keep], start, end):
        if first == last:
            continue
        u, v = b - a, d - a
        area = u[1] * v[2] - u[2] * v[1]
        if abs(area) < 1e-10:
            continue
        i = order[first:last]
        dy, dz = y[i] - a[1], z[i] - a[2]
        s, t = (dy * v[2] - dz * v[1]) / area, (dz * u[1] - dy * u[2]) / area
        hit = (s >= -1e-6) & (t >= -1e-6) & (s + t <= 1.000001)
        i = i[hit]
        result[i] = np.maximum(result[i], a[0] + s[hit] * u[0] + t[hit] * v[0])
    return result


def line_inside(c, pair, skin):
    # The window ledge follows the side glass. At a raked rear post the sheet can already be inboard
    # of that line. Draw the lining in where the metal turns, leaving room for the seam underneath.
    for m in pair:
        # Short bodies turn inward sharply by the front edge of the rear trim.
        if m.name == "door card" and c.style == "touring" and c.wall < .72:
            lip = m.v[:, 1] > c.belt[-1][1] - .07
            m.v[lip, 0] = np.minimum(m.v[lip, 0], c.wall + .003)
        if m.name == "side panel" and c.style == "city":
            m.v[:, 0] = np.minimum(m.v[:, 0], c.wall - .014)
        if m.name not in ('side panel', 'rear pillar'):
            continue
        if hasattr(c, 'bonnet'):
            m.v[:, 2] = np.maximum(m.v[:, 2], c.quarter[0] + .035)
        # Pull the top edge in with its neighbours even where the sheet ends at a window.
        high = m.v[:, 1] > c.tyre_r * 2 + .015
        outer = width(skin, m.v[high, 1:])
        x = m.v[high, 0]
        m.v[high, 0] = np.where(outer > .48, np.minimum(x, outer - .018), x)
        upper = m.v[:, 1] > c.belt[0][1] - .12
        m.v[upper, 0] -= .015


def shuts(c, skin, panels):
    """A narrow reveal follows the sheet from the window ledge to the rocker or the arch."""
    left, right = c.door
    style = getattr(c, "style", "")
    rear = getattr(c, 'rear', True) and style not in ('round', 'classic')
    boundaries = [(left, left - .035), (right, right + .032)]
    if rear:
        upper = max(c.quarter[0] + .035, c.hub_rear[1] + .08)
        if style == "crossover":
            upper = -1.244
        boundaries.append((upper, c.hub_rear[1] + c.tyre_r + .076))
    for head, foot in boundaries:
        top = np.interp(head, *zip(*c.belt)) - .008
        height = np.linspace(c.floor + .10, top, 67)
        t = (height - height[0]) / (height[-1] - height[0])
        z = head + (foot - head) * (1 - t ** 1.5)
        yz = np.stack((height, z), axis=1)
        x = width(skin, yz)
        ok = x > c.wall * .94
        for seq in np.split(np.flatnonzero(ok), np.flatnonzero(np.diff(np.flatnonzero(ok)) > 1) + 1):
            if len(seq) < 4:
                continue
            path = np.c_[x[seq] + .0021, yz[seq]]
            yield from reveal(path, [0, 0, GAP_HALF])
    yield from hatch(c, panels)


GAP_HALF = .002  # Four millimetres between adjoining panels.


def reveal(path, across):
    ribbon = grid(np.stack((path - across, path + across), axis=1), "car_gap").called("seam", True)
    yield ribbon
    yield ribbon.mirrored()


def hatch(c, panels):
    # Height of the sill, half width of the gate, top and width at the glass, bumper split.
    # Measure in the body's own coordinates before the mirrors are excluded from its width.
    style = getattr(c, "style", "")
    sill, edge, top, upper, split = {
        "crossover": (.613, .579, 1.214, .648, .939),
        "luxury": (.641, .570, 1.126, .612, .864),
        "touring": (.625, .562, .970, .57, .806),
        "round": (.515, .496, .953, .519, .755),
        "delivery": (.61, .700, 1.304, .70, .760),
        "city": (.587, .453, .897, .466, .694),
        "": (.536, .486, .930, .51, .683),
    }.get(style, (c.floor + .31, c.wall * .77, c.belt[0][1] - .07, c.wall * .79, c.floor + .52))
    sheet = np.vstack([m.v[m.f] for m in panels if m.name in ("body", "body trim", "tail lamp", "lamp glass")])
    sheet = sheet[sheet[:, :, 2].max(1) < c.hub_rear[1] + .03]
    back = SimpleNamespace(v=sheet.reshape(-1, 3)[:, [2, 1, 0]] * [-1, 1, 1], f=np.arange(sheet.size // 3).reshape(-1, 3))
    def trace(x, y, across):
        z = width(back, np.c_[y, x])
        # Do not bridge mesh openings or draw a stroke down the sides of the body.
        valid = np.flatnonzero(z > -c.hub_rear[1] + .14)
        jumps = (np.diff(valid) > 1) | (np.abs(np.diff(z[valid])) > .038)
        for run in np.split(valid, np.flatnonzero(jumps) + 1):
            if len(run) >= 3:
                yield from reveal(np.c_[x[run], y[run], -z[run] - .0025], across)
    t = np.linspace(0, 1, 56)
    yield from trace(edge * t, sill + .028 * t ** 4, [0, GAP_HALF, 0])
    yield from trace(edge + (upper - edge) * t ** 2, sill + .027 + (top - sill - .027) * t, [GAP_HALF, 0, 0])
    t = np.linspace(0, 1, 49)
    start = edge + (upper - edge) * ((split - sill - .027) / (top - sill - .027)) ** 2
    end = .885 if style == "crossover" else c.wall * .983
    yield from trace(start + (end - start) * t, split - .046 * t, [0, GAP_HALF, 0])
    if style == "crossover":
        z = np.linspace(-1.838, -1.57, 28)
        y = np.linspace(.893, .742, len(z))
        x = width(SimpleNamespace(v=sheet.reshape(-1, 3), f=back.f), np.c_[y, z])
        if np.all(x > .70):
            yield from reveal(np.c_[x + .0022, y, z], [0, GAP_HALF, 0])


def across_gap(p, faces):
    """The shortest edge points across the narrow reveal. Its direction replaces ambient light for this unlit strip."""
    ends = np.vstack((faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]))
    i, j = np.vstack((ends, ends[:, ::-1])).T
    length = np.linalg.norm(p[i] - p[j], axis=1)
    first = np.lexsort((length, i))
    _, offset = np.unique(i[first], return_index=True)
    other = j[first[offset]]
    delta = p - p[other]
    return delta / np.maximum(np.linalg.norm(delta, axis=1)[:, None], 1e-6)
