"""Fit the inner lining and the door reveals to the pressed surface, including its tumblehome at the rear."""
import numpy as np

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


def shuts(c, skin):
    """A narrow reveal follows the sheet from the window ledge to the rocker or the arch."""
    left, right = c.door
    rear = getattr(c, 'rear', True) and c.style not in ('round', 'classic')
    boundaries = [(left, left - .035), (right, right + .032)]
    if rear:
        boundaries.append((max(c.quarter[0] + .035, c.hub_rear[1] + .08), c.hub_rear[1] + c.tyre_r + .076))
    for head, foot in boundaries:
        top = np.interp(head, *zip(*c.belt)) - .008
        height = np.linspace(c.floor + .10, top, 44)
        t = (height - height[0]) / (height[-1] - height[0])
        z = head + (foot - head) * (1 - t ** 1.5)
        yz = np.stack((height, z), axis=1)
        x = width(skin, yz)
        ok = x > c.wall * .94
        for seq in np.split(np.flatnonzero(ok), np.flatnonzero(np.diff(np.flatnonzero(ok)) > 1) + 1):
            if len(seq) < 4:
                continue
            path = np.c_[x[seq] + .0013, yz[seq]]
            ribbon = grid(np.stack((path - [0, 0, .0026], path + [0, 0, .0026]), axis=1), 'car_gap').called('seam', True)
            yield ribbon
            yield ribbon.mirrored()
