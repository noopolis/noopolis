from fleet_mesh import black, rim, rubber, steel

NYC_DARK_BLUE = "#13347c"
NYC_NOSE_BLUE = "#1944a2"
NYC_LIGHT_BLUE = "#2d93db"
NYC_YELLOW = "#e8b824"
NYC_REAR_YELLOW = "#e5b522"
NYC_ROOF_BLUE = "#163a8c"
PLATE_PAINT = "#f3cc63"


def quad_side(body, paint, x0, x1, y0_lo, y0_hi, y1_lo, y1_hi, z, hand):
    pts = [(x0, y0_lo, z), (x1, y1_lo, z), (x1, y1_hi, z), (x0, y0_hi, z)]
    body.face(paint, pts if hand > 0 else [pts[1], pts[0], pts[3], pts[2]])


def solid_spans(start, end, gaps):
    spans = [(start, end)]
    for g0, g1 in sorted(gaps):
        nxt = []
        for a, b in spans:
            if g1 <= a or g0 >= b:
                nxt.append((a, b))
            else:
                if g0 > a + .04:
                    nxt.append((a, g0))
                if g1 < b - .04:
                    nxt.append((g1, b))
        spans = nxt
    return spans


def sample_wave(body, paint, x_start, x_end, fn_lo, fn_hi, z, hand, steps=10):
    if x_end - x_start <= .04:
        return
    n = max(1, round(steps * (x_end - x_start) / 6.0))
    for i in range(n):
        xa = x_start + (x_end - x_start) * i / n
        xb = x_start + (x_end - x_start) * (i + 1) / n
        y0l, y0h = fn_lo(xa), fn_hi(xa)
        y1l, y1h = fn_lo(xb), fn_hi(xb)
        if max(y0h - y0l, y1h - y1l) > .01:
            quad_side(body, paint, xa, xb, y0l, max(y0l + .005, y0h), y1l, max(y1l + .005, y1h), z, hand)


def nyc_cab(body, spec, start, end, lower, upper):
    half, roof, base = spec["width"] / 2, spec["height"], spec["underside"]
    belt, cap = lower, roof - .18
    depth, tip = end - start, half * .91
    crown = end - depth * .26

    def ring(level, reach, width):
        return [(start, level, -half), (reach - .11, level, -width), (reach, level, -width * .84),
                (reach, level, width * .84), (reach - .11, level, width), (start, level, half)]

    # Heavy matte-black transit bumper (no bike rack), royal-blue lower nose, dark wrap windscreen and big brow.
    body.skin(rubber, [ring(base, end - .04, tip * .96), ring(base + .09, end + .03, tip * 1.005),
                       ring(base + .25, end + .02, tip * 1.005)], False)
    body.skin(NYC_NOSE_BLUE, [ring(base + .25, end, tip), ring(belt, end - .025, tip)], False)
    screen = ring(cap, crown, half * .91)
    body.skin(black, [ring(belt, end - .025, tip), screen], False)
    body.skin(NYC_DARK_BLUE, [screen, ring(roof - .09, crown - .05, half * .93),
                              ring(roof, crown - .16, half * .84)], False)
    body.face(NYC_DARK_BLUE, ring(roof, crown - .16, half * .84))

    # Subtle 2020s light-blue + yellow corner brow accent flush on the sloped front brow.
    def brow_strip(y0, y1, z0, z1, offset):
        def x_at(y):
            return crown - .05 * (y - cap) / ((roof - .09) - cap) + offset
        return [(x_at(y0), y0, z1), (x_at(y0), y0, z0), (x_at(y1), y1, z0), (x_at(y1), y1, z1)]

    for hand in (-1, 1):
        za, zb = (half * .46, half * .84) if hand > 0 else (-half * .84, -half * .46)
        body.face(NYC_LIGHT_BLUE, brow_strip(roof - .135, roof - .085, za, zb, .010))
        body.face(NYC_YELLOW, brow_strip(roof - .168, roof - .135, za, zb, .012))

    if not body.near:
        for hand in (-1, 1):
            body.end("head", end + .004, base + .44, hand * tip * .64, .30, .11)
        body.end("#ffca66", crown + .018, belt + (cap - belt) * .86, 0, half * 1.48, .22)
        return

    for hand in (-1, 1):
        body.end(black, end + .004, base + .44, hand * tip * .65, .40, .20)
        body.end("head", end + .012, base + .44, hand * tip * .62, .26, .10)
        body.end("left" if hand < 0 else "right", end + .012, base + .44, hand * tip * .80, .09, .09)
        body.tube(steel, (end - .011, belt + .06, hand * tip * .42), (crown + .10, cap - .22, hand * half * .56), .017)
        body.box(rubber, (start + .22, belt + .44, hand * (half + .08)), (.22, .34, .14), .045)
        body.tube(steel, (start + .18, belt + .46, hand * half * .88), (start + .18, belt + .46, hand * (half + .11)), .026)

    def wind(fraction, width_frac, offset):
        along = end - .025 + (crown - end + .025) * fraction + offset
        level = belt + (cap - belt) * fraction
        return [(along, level, half * width_frac * hand) for hand in (1, -1)]

    body.face("#2a4052", wind(.05, .78, .012) + wind(.72, .76, .012)[::-1], 2)
    body.face(black, wind(.75, .82, .015) + wind(.97, .82, .015)[::-1], 0)
    mid_f = .86
    along_m = end - .025 + (crown - end + .025) * mid_f + .028
    level_m = belt + (cap - belt) * mid_f
    rake = ((end - .025) - crown) / (cap - belt)
    body.displays.append(dict(
        at=(round(along_m, 4), round(level_m, 4), 0.0),
        right=[0, 0, -1],
        width=round(half * 2 * .74, 4),
        height=.20,
        rake=round(rake, 4),
    ))
    for marker in (-.34, 0.0, .34):
        body.end("!f5b634", crown - .020, roof - .095, marker, .07, .042)
    # Blank front number plate on viewer's right (driver's left), zero characters.
    body.end(PLATE_PAINT, end + .036, base + .14, -half * .52, .31, .16)


def nyc_rear(body, spec, half, depth, height, width):
    # 2020s bright yellow engine fascia, heavy black bumper, dark blue top cap, amber rear route box.
    fascia_lo, fascia_hi = depth + .24, height - .14
    body.end(NYC_REAR_YELLOW, -half - .002, (fascia_lo + fascia_hi) / 2, 0, width - .04, fascia_hi - fascia_lo)
    body.end(NYC_DARK_BLUE, -half - .002, height - .07, 0, width - .08, .14)
    body.box(rubber, (-half - .02, depth + .12, 0), (.09, .24, width - .02), .02)
    body.end(black, -half - .010, 2.63, 0, .96, .32)
    for hand in (-1, 1):
        body.end(black, -half - .008, 1.18, hand * width * .43, .20, .78)
        body.end("brake", -half - .014, .96, hand * width * .43, .14, .14)
        body.end("brake", -half - .014, 1.20, hand * width * .43, .14, .14)
        body.end("left" if hand < 0 else "right", -half - .014, 1.44, hand * width * .43, .14, .12)
    body.end("brake", -half - .012, 2.84, 0, .56, .055)
    if not body.near:
        body.end("#ffca66", -half - .016, 2.63, 0, .56, .16)
        return
    body.displays.append(dict(
        at=(round(-half - .024, 4), 2.63, 0.0),
        right=[0, 0, 1],
        width=.72,
        height=.20,
        short=True,
    ))
    body.end(black, -half - .009, 1.28, 0, 1.14, .54)
    for slat in range(5):
        body.end("#393d42", -half - .013, 1.07 + slat * .105, 0, 1.08, .048)
    for marker in (-.34, 0.0, .34):
        body.end("!d62828", -half - .012, height - .07, marker, .065, .04)
    # Blank rear plate centered above matte-black bumper.
    body.end(PLATE_PAINT, -half - .016, depth + .34, 0, .31, .16)


def nyc_roof_and_sides(body, spec, start, end, doorways):
    width, height = spec["width"], spec["height"]
    half_w = width / 2
    door_w = spec["doorWidth"]

    # Smooth 2020s light-blue + yellow side waves (clipped around right-side door openings).
    def upper_curve(x):
        t = max(0.0, min(1.0, (x + 3.2) / 8.8))
        return 2.94 - .28 * (t * t * (3 - 2 * t))

    def lower_curve(x):
        t = max(0.0, min(1.0, (x + 5.9) / 9.2))
        return .56 + .32 * (t * t * (3 - 2 * t))

    for hand in (-1, 1):
        z_wave = hand * (half_w + .014)
        z_ribbon = hand * (half_w + .018)
        # Upper roof cantrail wave (continuous above windows on both sides).
        sample_wave(body, NYC_LIGHT_BLUE, -3.2, end, upper_curve, lambda _x: height - .08, z_wave, hand, 12)
        sample_wave(body, NYC_YELLOW, -2.8, end, lambda x: upper_curve(x) - .075, upper_curve, z_ribbon, hand, 12)
        # Lower body wave, strictly clear of right-side door openings.
        gaps = [(d - door_w / 2 - .03, d + door_w / 2 + .03) for d in doorways] if hand > 0 else []
        for a, b in solid_spans(start, end, gaps):
            # Yellow corner wrap at very rear connecting cleanly into the yellow back fascia.
            if a < -4.9:
                quad_side(body, NYC_REAR_YELLOW, a, min(b, -5.25), .48, .96, .48, .72, z_ribbon, hand)
            lo_a, lo_b = max(a, -5.4), min(b, 3.8)
            if lo_b > lo_a + .05:
                sample_wave(body, NYC_LIGHT_BLUE, lo_a, lo_b, lambda _x: .48, lower_curve, z_wave, hand, 10)
                sample_wave(body, NYC_YELLOW, max(lo_a, -5.1), lo_b, lower_curve, lambda x: min(.97, lower_curve(x) + .085), z_ribbon, hand, 10)

    # Full-length streamlined dark-blue battery roof pod instead of European twin silver boxes.
    body.box(NYC_ROOF_BLUE, (-.35, height + .115, 0), (9.1, .23, width * .84), .085)
    for hand in (-1, 1):
        body.side(NYC_LIGHT_BLUE, -.35, height + .115, hand * (width * .42 + .005), 8.2, .072)
    if body.near:
        for vent in (-3.2, .6, 2.4):
            body.box(black, (vent, height + .232, 0), (1.15, .016, width * .54))
        # Kerb-side amber route sign in upper window behind front door.
        body.side(black, 2.55, 2.40, half_w + .018, 1.32, .24)
        body.displays.append(dict(
            at=(2.55, 2.40, round(half_w + .032, 4)),
            right=[1, 0, 0],
            width=1.18,
            height=.145,
        ))
        # Subtle steel wheel-arch accent strip along lower kerb edge.
        for hand in (-1, 1):
            body.side(rim, -.35, spec["underside"] + .025, hand * (half_w + .012), 1.4, .022)
