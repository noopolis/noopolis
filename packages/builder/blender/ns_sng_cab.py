"""The nose of the NS Sprinter: one curved shell with its livery cut along lines measured on photographs, the cab behind
the windscreen, lamps, coupler and bogies. Rail metres; `u` counts back from the tip of the nose, `z` from the middle."""
from math import acos, asin, ceil, cos, dist, pi, sin, tau

import numpy as np

from fleet_mesh import black, rubber, steel
from livery_patch import dense, patch, rounded

YELLOW = "#e08a00"
LED = [1.9, 0.78, -3.02]  # Self-lit orange letters
BLUE = "#0d479f"
WHITE = "#e4e6e8"
BROW = "#2f363d"
SKIRT = "#34393f"
ROOF = "#47535f"
GASKET = "#0d1013"
CAST = "#5b5f63"
EDGE = "#8b8f92"
CAB_GLASS = "cabglass"
CAB_WALL = "#3a4148"
DESK = "#1d2226"

SEAM, HIGH, LOW = 2.32, 4.0, .44  # the joint of the nose with the car, the roof and the foot of the apron
FULLNESS, SWEEP = 2.7, 2.05  # the plan curve: 2 is an ellipse, more is a flatter front; how far its corners reach back

_MIDDLE = np.array([(.44, .55), (.47, .31), (.53, .11), (.67, .02), (.87, 0), (1.33, 0), (1.44, .02), (1.58, .06), (1.79, .14), (1.99, .22),
                    (2.22, .40), (2.56, .63), (2.93, .86), (3.25, 1.09), (3.50, 1.32), (3.73, 1.55), (3.89, 1.78), (3.97, 2.01), (4.0, SEAM)])
_HALF = np.array([(.44, 1.24), (.60, 1.36), (.82, 1.43), (1.0, 1.44), (3.28, 1.44), (3.55, 1.40), (3.78, 1.31), (3.92, 1.20), (4.0, 1.06)])


def middle(y):
    """How far the middle line of the nose lies behind its tip."""
    return float(np.interp(y, *_MIDDLE.T))


def half_width(y):
    return float(np.interp(y, *_HALF.T))


def _corner(y):
    return min(SWEEP, .97 * (SEAM - middle(y)))


def shell(a, y):
    """The shell: `a` runs from the middle line (0) round the corner (1) and along the side to the joint (2)."""
    u, w, deep = middle(y), half_width(y), _corner(y)
    if a >= 1:
        return u + deep + (a - 1) * (SEAM - u - deep), y, w
    turn = max(0, a) * pi / 2
    return u + deep * (1 - max(0, cos(turn)) ** (2 / FULLNESS)), y, w * sin(turn) ** (2 / FULLNESS)


def _side(u, y):
    """A point seen from the side, on the shell."""
    at, deep = middle(y), _corner(y)
    if u >= at + deep:
        return 1 + (u - at - deep) / max(1e-6, SEAM - at - deep), y
    return acos(min(1, 1 - max(0, u - at) / deep) ** (FULLNESS / 2)) / (pi / 2), y


def _front(z, y):
    """A point seen from the front, on the shell."""
    return asin(min(1, z / half_width(y)) ** (FULLNESS / 2)) / (pi / 2), y


def _side_line(points, step):
    return [_side(*p) for p in dense(points, step)]


def _front_line(points, step):
    return [_front(*p) for p in dense(points, step)]


# Seen from the side: the blue wedge, the yellow line, the dark side window and its pane, the borders of yellow and apron.
WEDGE = [(SEAM, 2.38), (1.46, 1.945), (1.43, 1.91), (1.45, 1.87), (SEAM, 1.18)]
SILL_LINE = [(SEAM, .97), (1.16, .97), (1.445, .835), (SEAM, .835)]
SIDE_WINDOW = [(SEAM, 3.237), (2.08, 3.23), (1.84, 3.145), (1.63, 2.96), (1.355, 2.62), (1.06, 2.265), (1.08, 2.19), (1.29, 2.03), (1.37, 2.045), (SEAM, 2.505)]
SIDE_PANE = [(2.20, 3.15), (1.94, 3.095), (1.73, 2.96), (1.52, 2.70), (1.31, 2.40), (1.45, 2.155), (2.19, 2.48)]
YELLOW_EDGE = [(SEAM, 3.40), (2.02, 3.373), (1.785, 3.30), (1.57, 3.11), (1.35, 2.83), (1.13, 2.51), (.90, 2.10)]
APRON_EDGE = [(SEAM, .83), (1.445, .832), (1.16, .967), (.876, 1.106), (.53, 1.30)]
# Seen from the front: windscreen, pane, brow with its lamp window, headlamp and the opening for the coupler.
WINDSCREEN = [(0, 2.09), (.40, 2.095), (.78, 2.12), (.835, 2.27), (1.025, 3.365), (0, 3.405)]
PANE = [(0, 2.25), (.72, 2.265), (.79, 2.36), (.93, 3.31), (0, 3.33)]
FOREHEAD = [(0, 3.405), (1.025, 3.365), (1.06, 3.45), (1.10, 3.565), (1.15, 3.74), (1.13, 3.88), (1.02, 4.0), (0, 4.0)]
LAMP_WINDOW = [(0, 3.48), (.35, 3.48), (.47, 3.74), (0, 3.75)]
HEADLAMP = [(.73, 1.615), (.72, 1.73), (.775, 1.89), (.90, 2.03), (1.03, 2.085), (1.195, 2.11), (1.19, 1.935), (1.12, 1.775), (.98, 1.655), (.83, 1.61)]
COUPLER_WELL = [(0, 1.42), (.857, 1.405), (.80, 1.185), (.755, .98), (.68, .76), (.56, .68), (0, .665)]


def _border(side, front, step, *corners):
    """An open border that starts in the side view and ends in the front view, closed over `corners`."""
    def path(points):
        return [p for a, b in zip(points, points[1:]) for p in dense([a, b], step)[:max(1, ceil(dist(a, b) / step))]]
    return [_side(*p) for p in path(side)] + [_front(*p) for p in path(front)] + [_front(*front[-1]), *corners]


def _livery(step):
    yellow = _border(YELLOW_EDGE, [(1.05, 1.95), (.80, 1.612), (0, 1.59)], step, (0, HIGH), (2, HIGH))
    apron = _border(APRON_EDGE, [(.93, 1.395), (.857, 1.405), (0, 1.42)], step, (0, LOW), (2, LOW))
    under = [_side(SEAM, .82), _side(2.05, LOW), (2, LOW)]
    return [
        (WHITE, dense([(0, LOW), (2, LOW), (2, HIGH), (0, HIGH)], step)), (YELLOW, yellow),
        (BLUE, _side_line(WEDGE, step)), (YELLOW, _side_line(SILL_LINE, step)), (SKIRT, apron), (None, under),
        (GASKET, _side_line(rounded(SIDE_WINDOW, .05), step)), (CAB_GLASS, _side_line(rounded(SIDE_PANE, .07), step)),
        (BROW, _front_line(FOREHEAD, step)), (GASKET, _front_line(LAMP_WINDOW, step)),
        (GASKET, _front_line(WINDSCREEN, step)), (CAB_GLASS, _front_line(PANE, step)),
        (GASKET, _front_line(rounded(HEADLAMP, .04), step)), (None, _front_line(COUPLER_WELL, step)),
    ]


def _on(nose_end, z, y, lift=.012):
    """A point just in front of the shell, seen from the front."""
    u, y, across = shell(*_front(abs(z), y))
    return nose_end - u + lift, y, across if z >= 0 else -across


def _disc(body, paint, nose_end, z, y, r, lift, sides=12):
    ring = [_on(nose_end, z + r * cos(k * tau / sides), y + r * sin(k * tau / sides), lift) for k in range(sides)]
    body.face(paint, ring[::-1])


def _lamps(body, nose_end):
    for hand in (-1, 1):
        for paint, z, y, r, lift in [(CAST, .945, 1.81, .088, .012), ("#23282c", .945, 1.81, .074, .016), ("head", .945, 1.81, .034, .020), ("railhead", 1.05, 1.965, .050, .014),
                                     ("#6c1820", 1.09, 1.84, .022, .014)]:
            _disc(body, paint, nose_end, hand * z, y, r, lift)
    _disc(body, "railhead", nose_end, -.05, 3.63, .055, .02)
    # Three wiper rods from the foot of the windscreen, and the joints of the bonnet.
    for start, end in [((0, 2.12), (-.55, 2.56)), ((-.10, 2.12), (-.52, 2.47)), ((-.56, 2.17), (-.54, 2.98))]:
        body.tube(black, _on(nose_end, *start, .05), _on(nose_end, *end, .06), .013, 5)
    for hand in (-1, 1):
        line = [(hand * (.443 - .126 * k / 6), 2.08 - .655 * k / 6) for k in range(7)]
        for (az, ay), (bz, by) in zip(line, line[1:]):
            quad = [_on(nose_end, az - .006, ay, .003), _on(nose_end, bz - .006, by, .003), _on(nose_end, bz + .006, by, .003), _on(nose_end, az + .006, ay, .003)]
            body.face(GASKET, quad)


def _coupler(body, nose_end):
    """The dark well behind the apron and the automatic coupler in it, kept inside the length of the car."""
    rim = [p for p in dense(COUPLER_WELL, .2) if p[0] > 0 or p in (COUPLER_WELL[0], COUPLER_WELL[-1])]
    back = nose_end - .80
    for hand in (-1, 1):
        for a, b in zip(rim, rim[1:]):
            quad = [_on(nose_end, hand * a[0], a[1], 0), _on(nose_end, hand * b[0], b[1], 0), (back, b[1], hand * b[0] * .92), (back, a[1], hand * a[0] * .92)]
            body.face("#14171a", quad if hand > 0 else quad[::-1])
    body.end("#0b0d0f", back + .01, 1.04, 0, 1.62, .78)
    if not body.near:
        return
    x = nose_end - .02
    body.box("#2b2f33", (x - .14, 1.21, 0), (.26, .16, .66), .02)
    body.box("#9e2228", (x - .14, 1.30, 0), (.20, .025, .56))
    for z in (-.25, .25):
        body.face("#e2b400", [(x - .008, 1.16, z + .05), (x - .008, 1.16, z - .05), (x - .008, 1.25, z)])
    body.box(CAST, (x - .16, .97, 0), (.24, .30, .62), .03)
    body.box(CAST, (x - .52, .97, 0), (.52, .20, .22))
    body.tube(EDGE, (x - .05, .98, .15), (x - .005, .98, .15), .115, 12)
    body.tube("#3b3f43", (x - .01, .98, .15), (x + .012, .98, .15), .07, 10)
    body.tube("#050607", (x - .05, .98, -.15), (x - .02, .98, -.15), .115, 12)
    body.box(EDGE, (x - .35, 1.02, -.56), (.30, .42, .26), .02)
    body.tube("#a02a2c", (x - .06, .77, -.06), (x - .02, .64, -.26), .018, 6)


def _interior(body, spec, nose_end):
    """The cab as the windscreen shows it: floor, back wall, desk, seat and the board of the destination."""
    floor, seam, wide = spec["floor"], nose_end - SEAM, 1.34
    front = nose_end - .62
    body.face(DESK, [(seam, floor, -wide), (front, floor, -.9), (front, floor, .9), (seam, floor, wide)])
    body.end(CAB_WALL, seam - .72, (floor + 3.4) / 2, 0, 2 * wide, 3.4 - floor)
    body.end("#8f969b", seam - .71, 2.35, .55, .62, 1.1)
    body.face(CAB_WALL, [(seam - .72, 3.40, wide), (nose_end - 1.72, 3.40, .95), (nose_end - 1.72, 3.40, -.95), (seam - .72, 3.40, -wide)])
    body.box(DESK, (nose_end - 1.10, 1.78, 0), (.52, .46, 1.60), .04)
    for z in (-.45, 0, .45):
        body.face("#4d6b86", [(nose_end - 1.22, 2.03, z + .16), (nose_end - 1.22, 2.03, z - .16), (nose_end - 1.10, 2.17, z - .16), (nose_end - 1.10, 2.17, z + .16)])
    body.box("#27354a", (nose_end - 1.90, floor + .62, 0), (.46, .12, .48), .03)
    body.box("#27354a", (nose_end - 2.12, floor + 1.15, 0), (.12, .92, .46), .04)
    board = nose_end - 1.27
    body.end("#08090a", board, 3.18, 0, 1.50, .25)
    body.displays.append(dict(at=(board + .012, 3.18, 0.0), right=[0, 0, -1], width=1.15, ink=LED))


def cab(body, spec, nose_end):
    step = .07 if body.near else .5
    columns = 13 if body.near else 4
    rows = 44 if body.near else 9
    grid = [(a, LOW + (HIGH - LOW) * (r + .5) / rows) for r in range(rows)
            for a in [(k + .5) / columns for k in range(columns)] + ([1.2, 1.5, 1.8] if body.near else [])]
    regions = _livery(step)
    if not body.near:
        regions = [(paint if paint != CAB_GLASS else "#1b2530", region) for paint, region in regions]

    def place(a, y):
        u, y, z = shell(a, y)
        return nose_end - u, y, z
    patch(body, dense([(0, LOW), (2, LOW), (2, HIGH), (0, HIGH)], step), regions, grid, place)
    _coupler(body, nose_end)
    if body.near:
        _lamps(body, nose_end)
        _interior(body, spec, nose_end)


def bogies(body, spec, half, driving):
    """Articulated SNG bogies with realistic cast frames and machined rail wheels."""
    r, span = spec["wheel"], spec["wheelbase"] / 2.0
    pivots = [half - spec["pivot"]] if driving else [half]
    for pivot in pivots:
        body.box(rubber, (pivot, r + 0.16, 0.0), (2.0 * span + 0.36, 0.26, 1.24))
        for hand in (-1, 1):
            if body.near:
                body.box("#4a3f37", (pivot, 0.50, hand * 0.88), (2.0 * span + 0.40, 0.20, 0.16))
                body.box(black, (pivot, 0.38, hand * 0.99), (1.24, 0.15, 0.12))
            for axle in (-1, 1):
                x = pivot + axle * span
                body.wheel(x, r, hand * 0.718, r, 0.14)
                if body.near:
                    body.tube("#4a3f37", (x, r, 0.78 * hand), (x, r, 0.99 * hand), 0.135, 6)
                    body.side(steel, x, r, 1.00 * hand, 0.13, 0.12)
