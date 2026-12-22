"""Sculpted aerodynamic cab nose, dark smoked sloped windscreen, white side curves, headlight clusters, Scharfenberg coupler and bogies of NS SNG Sprinter."""
from math import cos, pi, sin, tau

from br481_cab import rail_wheel
from fleet_mesh import Model, black, rubber, steel

YELLOW = "#d07a00"
LED = [1.9, 0.78, -3.02]  # Self-lit orange letters
BLUE = "#153a8a"
WHITE = "#e6e9ec"
BROW = "#1c2127"
SKIRT = "#282c32"
ROOF = "#8e9498"
GASKET = "#101418"
CAST = "#404347"
EDGE = "#74787c"
RUBY = "#6c1820"
CAB_GLASS = "cabglass"
CAB_WALL = "#454b52"
CAB_CEIL = "#5e656c"
DESK = "#22272c"
FASCIA = "#363e46"
CONSOLE_SCREEN = "#506874"
SEAT_FABRIC = "#253b54"

# Smooth horizontal station sampling across cab width z = t * width (15 stations for curved bow).
BOW_TS = [-1.0, -.95, -.88, -.78, -.64, -.44, -.22, 0.0, .22, .44, .64, .78, .88, .95, 1.0]


def _bow_x(t, center_x, curve_back):
    """Smooth elliptical forward bow protrusion: furthest forward at t=0, curving back toward sides."""
    return center_x - curve_back * (1.0 - cos(t * pi * 0.5))


def _nose_ring(start, y, center_x, half_w, curve_back, bow_w=None):
    """Closed horizontal cross-section ring from rear cab wall `start` around the curved front nose."""
    bw = half_w if bow_w is None else bow_w
    front = [(_bow_x(t, center_x, curve_back), y, t * bw) for t in BOW_TS]
    return [(start, y, -half_w), *front, (start, y, half_w)]


def windscreen(body, start, nose_end, half_w, h):
    """Sloped curved trapezoid smoked windscreen framed by golden-yellow A-pillars and dark charcoal forehead brow."""
    nose_tip = nose_end - 0.28
    rake = 0.42

    def wpt(t, y, width, offset, taper=0.0):
        # Gentle upward trapezoid taper matching the real CAF Civity cab profile.
        w_eff = width * (1.0 - taper * max(0.0, (y - 1.88) / 1.80))
        z = t * w_eff
        bow = (0.34 - 0.08 * max(0.0, (y - 1.88) / 1.80)) * (1.0 - cos(t * pi * 0.5))
        x = nose_tip - rake * (y - 1.88) - bow + offset
        return (x, y, z)

    def outline(t, low, top, r):
        edge = max(0.0, (abs(t) - 0.78) / 0.22)
        smile = 0.045 * t * t
        crown = 0.045 * (1.0 - t * t)
        return low + smile + r * edge, top + crown - r * edge

    def profile(width, low, top, r, offset, taper=0.08):
        return [(wpt(t, b, width, offset, taper), wpt(t, a, width, offset, taper)) for t in BOW_TS
                for b, a in [outline(t, low, top, r)]]

    # Outer edge matches r_yel_top seamlessly at y ~ 1.84 m (z = +/-1.41 m) and tapers cleanly up into roof cantrail.
    # Each ring starts flush with the nose below it, so no edge hangs over the apron.
    outer = profile(1.41, 1.80, 3.48, 0.10, -0.034, taper=0.09)
    lip = profile(1.32, 1.85, 3.44, 0.11, -0.030, taper=0.10)
    bead = profile(1.06, 1.95, 3.36, 0.09, 0.0, taper=0.12)
    gasket = profile(1.01, 1.99, 3.32, 0.08, 0.008, taper=0.12)
    pane = profile(0.97, 2.03, 3.28, 0.07, -0.020, taper=0.12)

    def loop(rows):
        return [v[0] for v in rows] + [v[1] for v in reversed(rows)]

    lo_outer, lo_lip, lo_bead = loop(outer), loop(lip), loop(bead)
    n = len(BOW_TS)
    for rings in ((lo_outer, lo_lip), (lo_lip, lo_bead)):
        first, last = rings
        total = len(first)
        for idx in range(total):
            # Top crown above windscreen is dark charcoal brow; side A-pillars and lower chin are golden yellow.
            top_crown = (n + 1 <= idx <= total - 2)
            paint = BROW if top_crown else YELLOW
            body.face(paint, [first[idx - 1], first[idx], last[idx], last[idx - 1]])

    body.skin(rubber, [lo_bead, loop(gasket)], False)
    body.skin(GASKET, [loop(gasket), loop(pane)], False)
    for left, right in zip(pane, pane[1:]):
        body.face(CAB_GLASS, [left[0], right[0], right[1], left[1]])

    # Seamless curved dark forehead brow wrapping from upper windscreen bezel directly into roof shoulders (zero corner ears).
    brow_mid = [wpt(t, 3.68, half_w - 0.16, -0.05, taper=0.0) for t in BOW_TS]
    brow_top = [wpt(t, h - 0.04, half_w - 0.24, -0.14, taper=0.0) for t in BOW_TS]
    brow_back = [(start, h, t * (half_w - 0.24)) for t in BOW_TS]
    top_outer = [v[1] for v in outer]
    # The yellow A-pillars run up past the dark brow into the roof.
    for low, high in ((top_outer, brow_mid), (brow_mid, brow_top)):
        for i in range(1, n):
            paint = YELLOW if max(abs(BOW_TS[i - 1]), abs(BOW_TS[i])) > 0.9 else BROW
            body.face(paint, [low[i - 1], low[i], high[i], high[i - 1]])
    body.skin(ROOF, [brow_top, brow_back], False)

    # Watertight side shoulder bridge from brow/windscreen outer edge back to cab wall `start` (eliminates cheek gaps & roof ears).
    for side in (-1, 1):
        idx = -1 if side > 0 else 0
        p_bot = outer[idx][0]
        p_top = outer[idx][1]
        p_mid = brow_mid[idx]
        p_rtop = brow_top[idx]
        p_rback = brow_back[idx]
        z_wall = side * half_w
        # Crisp white ribbon border hugging behind the yellow A-pillar (iconic NS Flow sweeping edge).
        p_w0 = (p_bot[0] - 0.14, p_bot[1], z_wall)
        p_w1 = (p_top[0] - 0.16, p_top[1], side * (half_w - 0.06))
        if side > 0:
            body.face(WHITE, [p_w0, p_bot, p_top, p_w1])
            body.face(BROW, [(start, 3.44, side * (half_w - 0.02)), p_w1, (start, 3.68, side * (half_w - 0.10))])
            body.face(YELLOW, [p_w1, p_top, p_mid, (start, 3.68, side * (half_w - 0.10))])
            body.face(ROOF, [(start, 3.68, side * (half_w - 0.10)), p_mid, p_rtop, p_rback])
        else:
            body.face(WHITE, [p_bot, p_w0, p_w1, p_top])
            body.face(BROW, [p_w1, (start, 3.44, side * (half_w - 0.02)), (start, 3.68, side * (half_w - 0.10))])
            body.face(YELLOW, [p_top, p_w1, (start, 3.68, side * (half_w - 0.10)), p_mid])
            body.face(ROOF, [p_mid, (start, 3.68, side * (half_w - 0.10)), p_rback, p_rtop])

    # Central upper LED third marker lamp recessed in the dark forehead brow.
    top_lamp = wpt(0.0, 3.62, 1.0, -0.026, taper=0.0)
    body.tube(GASKET, (top_lamp[0] - 0.02, top_lamp[1], 0.0), (top_lamp[0] + 0.018, top_lamp[1], 0.0), 0.056, 10)
    body.tube("railhead", (top_lamp[0] + 0.018, top_lamp[1], 0.0), (top_lamp[0] + 0.028, top_lamp[1], 0.0), 0.038, 10)

    # Dark destination display backing + live amber LED text mount inside upper smoked windscreen.
    def scr(y, z, off):
        w_eff = 0.97 * (1.0 - 0.12 * max(0.0, (y - 1.88) / 1.80))
        t = min(1.0, abs(z) / max(0.1, w_eff))
        bow = (0.34 - 0.08 * max(0.0, (y - 1.88) / 1.80)) * (1.0 - cos(t * pi * 0.5))
        return (nose_tip - rake * (y - 1.88) - bow + off - 0.042, y, z)

    body.face(GASKET, [scr(y, z, 0.038) for y, z in [(3.00, -0.78), (3.00, 0.78), (3.25, 0.78), (3.25, -0.78)]])
    body.displays.append(dict(at=scr(3.12, 0.0, 0.052), right=[0, 0, -1], width=1.0, rake=rake, ink=LED))

    # Single-arm windscreen wiper & pivot boss parked neatly on the right side of the windscreen.
    body.tube(black, scr(2.02, 0.02, 0.015), scr(2.02, 0.02, 0.082), 0.042, 8)
    body.tube(black, scr(2.02, 0.02, 0.072), scr(2.56, -0.41, 0.088), 0.016, 5)
    body.tube(GASKET, scr(2.16, -0.44, 0.092), scr(2.94, -0.38, 0.092), 0.020, 5)

    return outer


def cab_interior(body, spec, start, nose_end):
    """Dark shadowed SNG driver cab interior behind the smoked laminated windscreen."""
    floor = spec["floor"]
    front = nose_end - 1.15
    body.face(CAB_CEIL, [(start, 3.34, -1.16), (front - 0.10, 3.34, -1.02), (front - 0.10, 3.34, 1.02), (start, 3.34, 1.16)])
    body.face(SKIRT, [(start, floor, -1.24), (front, floor, -1.10), (front, floor, 1.10), (start, floor, 1.24)])
    bx = start + 0.04
    body.end(CAB_WALL, bx, (floor + 1.68) / 2.0, 0.0, 2.52, 1.68 - floor)
    body.end(CAB_WALL, bx, (2.72 + 3.34) / 2.0, 0.0, 2.44, 3.34 - 2.72)
    for side in (-1, 1):
        body.end(CAB_WALL, bx, 2.20, side * 0.86, 0.74, 1.04)
        body.side(CAB_WALL, (start + front) / 2.0, (floor + 1.54) / 2.0, side * 1.26, front - start, 1.54 - floor)
    body.end(CAB_GLASS, bx + 0.01, 2.20, 0.0, 0.94, 1.04)
    body.box(DESK, (front - 0.25, 1.56, 0.0), (0.60, 0.42, 2.06))
    body.face(FASCIA, [(front - 0.55, 1.78, -0.94), (front + 0.02, 1.90, -0.94),
                       (front + 0.02, 1.90, 0.94), (front - 0.55, 1.78, 0.94)])
    for z in (-0.28, 0.24):
        body.face(CONSOLE_SCREEN, [(front - 0.36, 1.83, z - 0.15), (front - 0.12, 1.90, z - 0.15),
                                   (front - 0.12, 1.90, z + 0.15), (front - 0.36, 1.83, z + 0.15)])
    sx = start + 0.58
    body.box(SEAT_FABRIC, (sx, floor + 0.56, 0.0), (0.46, 0.12, 0.48))
    body.box(SEAT_FABRIC, (sx - 0.20, floor + 0.98, 0.0), (0.10, 0.76, 0.46))
    body.box(DESK, (sx - 0.20, floor + 1.44, 0.0), (0.075, 0.22, 0.26))


def _headlight_clusters(body, nose_end):
    """Sleek upward-swept cat-eye teardrop dark headlight housings sitting flush on the curved bow cheek."""
    def surface_x(y, z):
        # Exact interpolation of the front bow loft between r_white_top (y~1.30+0.34*t^2) and r_yel_top (y~1.80+0.14*t^2).
        t = min(1.0, abs(z) / 1.41)
        y_lo = 1.30 + 0.34 * (t * t)
        y_hi = 1.80 + 0.14 * (t * t)
        frac = max(0.0, min(1.0, (y - y_lo) / max(0.08, y_hi - y_lo)))
        cx = (nose_end - 0.14) * (1.0 - frac) + (nose_end - 0.28) * frac
        cb = 0.41 * (1.0 - frac) + 0.34 * frac
        return _bow_x(t, cx, cb)

    # Cat-eye teardrop contour centered cleanly inside the cheek (z in [0.76..1.24], y in [1.44..1.86]):
    # pointed upper-outer tail + rounded lower-inner bulb matching the real SNG headlamp housing.
    teardrop = [
        (0.24, 0.20), (0.14, 0.23), (0.01, 0.19), (-0.11, 0.10), (-0.20, -0.02),
        (-0.22, -0.12), (-0.15, -0.19), (-0.02, -0.20), (0.11, -0.14), (0.20, -0.04),
        (0.25, 0.08), (0.26, 0.16),
    ]
    for side in (-1, 1):
        pts_outer, pts_inner = [], []
        for u, v in teardrop:
            lz = side * (0.98 + u)
            ly = 1.63 + v
            pts_outer.append((surface_x(ly, lz) + 0.032, ly, lz))
            lz_i = side * (0.98 + u * 0.84)
            ly_i = 1.63 + v * 0.84
            pts_inner.append((surface_x(ly_i, lz_i) + 0.040, ly_i, lz_i))
        body.face(GASKET, pts_outer if side > 0 else list(reversed(pts_outer)))
        body.face(SKIRT, pts_inner if side > 0 else list(reversed(pts_inner)))
        # Main glowing LED projector lens + inner DRL + subtle tail lens strictly inside the black teardrop.
        for paint, dz, dy, rad, off in [
            ("railhead", 1.04, 1.69, 0.072, 0.048),
            ("head", 0.93, 1.56, 0.042, 0.047),
            (RUBY, 0.85, 1.50, 0.024, 0.046),
        ]:
            ring_pts = []
            for k in range(10):
                a = k * tau / 10.0
                lz = side * (dz + rad * cos(a))
                ly = dy + rad * sin(a)
                ring_pts.append((surface_x(ly, lz) + off, ly, lz))
            body.face(paint, ring_pts if side > 0 else list(reversed(ring_pts)))


def cab(body, spec, start, nose_end):
    """Builds the sculpted aerodynamic NS SNG cab nose (start..nose_end = body-to-tip, width 2.88 m, height 4.00 m)."""
    half_w, h, base = spec["width"] / 2.0, spec["height"], spec["underside"]
    c0 = start

    # 1. Lower dark charcoal aerodynamic bumper skirt & obstacle plough (rounded bow, y = 0.24 .. 1.02 m).
    r_plough = _nose_ring(c0, 0.24, nose_end - 0.24, half_w * 0.88, 0.44, half_w * 0.85)
    r_base = _nose_ring(c0, base, nose_end - 0.08, half_w, 0.48, half_w * 0.97)
    r_skirt = _nose_ring(c0, 1.02, nose_end - 0.02, half_w, 0.48, half_w * 0.99)
    body.skin(SKIRT, [r_plough, r_base, r_skirt], False)
    body.face(black, r_plough)

    # 2. Sweeping satin white lower band wrapping front nose & rising up around the headlight cheeks.
    r_white_mid = _nose_ring(c0, 1.20, nose_end - 0.05, half_w, 0.45, half_w * 0.99)
    r_white_top = [(c0, 1.50, -half_w)] + [
        (_bow_x(t, nose_end - 0.14, 0.41), 1.30 + 0.34 * (t * t), t * (half_w * 0.985)) for t in BOW_TS
    ] + [(c0, 1.50, half_w)]
    body.skin(WHITE, [r_skirt, r_white_mid, r_white_top], False)

    # 3. Rounded golden-yellow lower nose apron meeting the windscreen lower lip seamlessly (ZERO logo).
    r_yel_top = [(c0, 1.88, -half_w)] + [
        (_bow_x(t, nose_end - 0.28, 0.34), 1.80 + 0.14 * (t * t), t * (half_w * 0.98)) for t in BOW_TS
    ] + [(c0, 1.88, half_w)]
    body.skin(YELLOW, [r_white_top, r_yel_top], False)

    if body.near:
        outer = windscreen(body, c0, nose_end, half_w, h)
        cab_interior(body, spec, c0, nose_end)
        _headlight_clusters(body, nose_end)
    else:
        r_scr_top = _nose_ring(c0, 3.44, nose_end - 0.94, half_w * 0.92, 0.28, half_w * 0.88)
        r_brow = _nose_ring(c0, 3.88, nose_end - 1.24, half_w * 0.86, 0.22, half_w * 0.82)
        body.skin("#1b2530", [r_yel_top, r_scr_top], False)
        body.skin(BROW, [r_scr_top, r_brow], False)
        body.face(ROOF, r_brow)

    # 4. Watertight sculpted cab side flanks (blue lower wedge, sweeping white cheek curve, smoked side cab window).
    for side in (-1, 1):
        z = side * half_w
        if body.near:
            idx = -1 if side > 0 else 0
            p_bot = outer[idx][0]
            p_top = outer[idx][1]
            p_w0 = (p_bot[0] - 0.14, p_bot[1], z)
            p_w1 = (p_top[0] - 0.16, p_top[1], side * (half_w - 0.06))
            w0, w1, wy0, wy1 = c0 + 0.14, c0 + 0.84, 1.92, 3.08
            # Diagonal sweeping blue-to-white Flow curve along the lower cab flank.
            body.face(BLUE, [(c0, 1.02, z), (c0 + 0.48, 1.02, z), (c0 + 0.90, 1.62, z), (c0, 1.88, z)])
            body.face(WHITE, [(c0 + 0.48, 1.02, z), (p_bot[0], 1.02, z), (p_bot[0], 1.64, z), (c0 + 0.90, 1.62, z)])
            body.face(BLUE, [(c0, 1.88, z), (c0 + 0.90, 1.62, z), (w1, wy0, z), (c0, wy0, z)])
            body.face(WHITE, [(c0 + 0.90, 1.62, z), (p_bot[0], 1.64, z), p_bot, p_w0, (w1, wy0, z)])
            body.face(GASKET, [(c0, wy0, z), (w0, wy0, z), (w0, wy1, z), (c0, wy1, z)])
            body.face(GASKET, [(w1, wy0, z), p_w0, p_w1, (w1, wy1, z)])
            body.face(GASKET, [(c0, wy1, z), (w1, wy1, z), p_w1, (c0, 3.44, side * (half_w - 0.02))])
            body.side(CAB_GLASS, (w0 + w1) / 2.0, (wy0 + wy1) / 2.0, z - side * 0.014, w1 - w0, wy1 - wy0)
            body.box(black, (c0 + 0.84, 2.38, z + side * 0.05), (0.16, 0.24, 0.10), 0.025)
        else:
            body.face(BLUE, [(c0, 1.02, z), (c0 + 0.62, 1.02, z), (c0, 1.88, z)])
            body.face(YELLOW, [(c0, 1.88, z), (c0 + 1.34, 1.88, z), (c0 + 0.78, 3.44, z), (c0, 3.44, z)])

    # Detailed Scharfenberg automatic coupler recessed cleanly inside <= nose_end (+10.84 m).
    if body.near:
        cx = nose_end - 0.18
        body.end(black, cx - 0.08, 0.76, 0.0, 0.86, 0.48)
        body.box(CAST, (cx, 0.78, 0.0), (0.28, 0.30, 0.52))
        body.box(EDGE, (cx + 0.09, 0.80, 0.0), (0.12, 0.22, 0.38))
        body.box("#9e2228", (cx + 0.02, 0.96, 0.0), (0.24, 0.06, 0.36))
        body.tube(steel, (cx + 0.12, 0.81, 0.10), (cx + 0.16, 0.81, 0.10), 0.038, 6)
        body.tube(black, (cx + 0.12, 0.81, -0.10), (cx + 0.15, 0.81, -0.10), 0.048, 6)
        body.box(CAST, (cx + 0.04, 0.60, 0.0), (0.20, 0.12, 0.34))
        for hand in (-1, 1):
            body.tube(black, (cx - 0.06, 0.60, 0.24 * hand), (cx - 0.22, 0.40, 0.36 * hand), 0.032, 5)
            body.end("#d6a428", cx + 0.09, 0.80, 0.24 * hand, 0.045, 0.09)


def bogies(body, spec, half, driving):
    """Articulated SNG bogies with realistic cast frames and machined rail wheels."""
    r, span = spec["wheel"], spec["wheelbase"] / 2.0
    pivots = [half - spec["pivot"]] if driving else [half]
    for pivot in pivots:
        body.box(rubber, (pivot, r + 0.16, 0.0), (2.0 * span + 0.36, 0.26, 1.24))
        for hand in (-1, 1):
            if body.near:
                body.box(SKIRT, (pivot, 0.50, hand * 0.88), (2.0 * span + 0.40, 0.20, 0.16))
                body.box(black, (pivot, 0.38, hand * 0.99), (1.24, 0.15, 0.12))
            for axle in (-1, 1):
                x = pivot + axle * span
                body.wheel(x, r, hand * 0.718, r, 0.14)
                if body.near:
                    body.tube(CAST, (x, r, 0.78 * hand), (x, r, 0.99 * hand), 0.135, 6)
                    body.side(EDGE, x, r, 1.00 * hand, 0.13, 0.12)
