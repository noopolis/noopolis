"""NS Sprinter (SNG): blue sides with single dark windows between a white shoulder line and a white and yellow sill, yellow
doors, and the curved nose of ns_sng_cab.py. Dimensions in rail metres; the bands are measured on a side photograph."""
from math import cos, sin, tau

from fleet_mesh import Model, black, glass, rubber, steel
from livery_patch import patch, rounded
from ns_sng_cab import BLUE, BROW, CAB_GLASS, GASKET, LED, ROOF, SEAM, SKIRT, WHITE, YELLOW, bogies, cab

SEAL = "#14181c"
DOOR = "#e9a200"
# Foot, yellow line, white sill, blue side and white shoulder line; the roof edge above them leans in.
SILL, LINE, BLUE_FOOT, BLUE_HEAD, SHOULDER = .835, .97, 1.18, 3.24, 3.28
ROOF_EDGE = [(SHOULDER, 0, WHITE), (3.40, .018, BLUE), (3.55, .04, ROOF), (3.78, .13, ROOF), (3.92, .24, ROOF), (4.0, .38, ROOF)]
WINDOW = (1.80, 2.94)


class SngEnamel(Model):
    """Satin railway enamel finish with smooth glass reflections and subtle lower-body wear."""

    def __init__(self, spec, near, leaf=False):
        super().__init__(near)
        self.offset = spec["floor"] if leaf else 0.0
        self.displays = []

    def export(self, name):
        _, parts = super().export(name)
        if self.near:
            for i, (label, points, fields, triangles) in enumerate(parts):
                if label in (YELLOW + "|0", BLUE + "|0", WHITE + "|0", DOOR + "|0"):
                    def finish(x, y, z):
                        level = y + self.offset
                        clean = min(1.0, max(0.0, (level - 0.55) / 1.40))
                        drift = 0.04 * sin(1.05 * x) + 0.02 * sin(2.7 * x + 0.9)
                        return (max(0.02, min(0.22, 0.11 + drift)), 0.12 + 0.72 * clean, 0.62 - 0.16 * clean, 0.08)
                    parts[i] = (label[:-1] + "1", points, [finish(*p) for p in points], triangles)
                elif label.startswith(("glass|", "cabglass|")):
                    rough, metal = (0.32, 0.14) if label.startswith("cabglass|") else (0.38, 0.08)
                    parts[i] = (label, points, [(0.25, 0.5, rough, metal) for _ in points], triangles)
                elif label in (GASKET + "|0", SEAL + "|0", BROW + "|0", SKIRT + "|0"):
                    parts[i] = (label, points, [(0.25, 0.5, 0.78, 0.04) for _ in points], triangles)
        return name, parts


def _disc(body, paint, x, y, z, r):
    body.face(paint, [(x + r * cos(a * tau / 8), y + r * sin(a * tau / 8), z) for a in range(8)])


def door(spec, near):
    """One yellow leaf with a tall narrow dark window and a push button."""
    leaf = SngEnamel(spec, near, True)
    h, w = spec["doorHeight"], spec["doorWidth"] / 2.0
    if not near:
        leaf.side(DOOR, 0.0, h / 2.0, 0.0, w - 0.012, h)
        leaf.side("#1b2530", 0.0, h * 0.60, 0.024, w * 0.52, h * 0.62)
        return leaf
    half, tall = w / 2 - .008, h
    frame = rounded([(-w * .30, h * .26), (w * .30, h * .26), (w * .30, h * .93), (-w * .30, h * .93)], .10)
    pane = rounded([(-w * .24, h * .285), (w * .24, h * .285), (w * .24, h * .905), (-w * .24, h * .905)], .08)
    sheet = [(-half, 0), (half, 0), (half, tall), (-half, tall)]
    regions = [(DOOR, sheet), (SEAL, frame), (glass, pane)]
    # The sheet of the leaf with its window, seen from outside and from inside.
    for face, hand in ((.018, 1), (-.018, -1)):
        patch(leaf, sheet, regions, [], lambda x, y, z=abs(face): (x, y, z), hands=(hand,))
    for x in (-half, half):
        leaf.box(SEAL, (x, h / 2, 0.0), (.012, h, .034))
    leaf.side(rubber, 0.0, 0.03, 0.024, w - 0.016, 0.06)
    for paint, r, z in [(SEAL, 0.05, 0.024), (steel, 0.042, 0.029), ("#8fd650", 0.030, 0.034)]:
        _disc(leaf, paint, w * 0.38, 0.44, z, r)
    return leaf


def _bands(body, start, end, hand, width, base):
    """The plain bands under the windows, from the dark foot to the white sill."""
    mid, span, z = (start + end) / 2.0, end - start, hand * width / 2.0
    for paint, low, high in ((SKIRT, base, SILL), (YELLOW, SILL, LINE), (WHITE, LINE, BLUE_FOOT), (WHITE, BLUE_HEAD, SHOULDER)):
        body.side(paint, mid, (low + high) / 2.0, z, span, high - low)


def _side_bays(body, spec, start, end, hand, seats_end=None):
    """One side between two doors: a dark rounded window in each bay of the blue band, and the seats behind."""
    span, z = end - start, hand * spec["width"] / 2.0
    if span <= 0.04:
        return
    _bands(body, start, end, hand, spec["width"], spec["underside"])
    # Seats keep the bays of the plain train, so riders sit where the simulation puts them.
    seated = (seats_end or end) - start
    count = max(1, round(seated / spec["pitch"]))
    step, floor = seated / count, spec["floor"]
    ceiling = spec["height"] - 0.174
    seat_y = min(floor + 0.46, ceiling - 0.93)
    for bay in range(count):
        cx = start + (bay + 0.5) * step
        if body.near and step > 0.63 and seat_y > 0.27:
            for dx in ([0, .61] if step > 1.64 else [0]):
                body.seat(cx + dx, seat_y, hand * (spec["width"] / 2.0 - 0.431), "#2b4d82", ceiling=ceiling, floor=floor - 0.094)
            if bay % 2 == 0:
                body.tube("#d4a428", (cx - step * 0.36, floor, z * 0.49), (cx - step * 0.36, WINDOW[1], z * 0.49), 0.020, 5)
    if seats_end:
        _cab_door(body, start, end, hand, abs(z))
        return
    low, high = WINDOW
    for bay in range(count):
        cx, left, right = start + (bay + 0.5) * step, start + bay * step, start + (bay + 1) * step
        wide = min(step * .40, .72)
        sheet = [(left, BLUE_FOOT), (right, BLUE_FOOT), (right, BLUE_HEAD), (left, BLUE_HEAD)]
        if not body.near:
            body.side(BLUE, cx, (BLUE_FOOT + BLUE_HEAD) / 2, z, step, BLUE_HEAD - BLUE_FOOT)
            body.side("#1b2530", cx, (low + high) / 2, z + hand * .012, 2 * wide, high - low)
            continue
        frame = rounded([(cx - wide, low), (cx + wide, low), (cx + wide, high), (cx - wide, high)], .14)
        pane = rounded([(cx - wide + .05, low + .05), (cx + wide - .05, low + .05), (cx + wide - .05, high - .05), (cx - wide + .05, high - .05)], .11)
        patch(body, sheet, [(BLUE, sheet), (GASKET, frame), (glass, pane)], [], lambda x, y: (x, y, abs(z)), hands=(hand,))


def _cab_door(body, start, end, hand, z):
    """The stretch behind the nose: the dark band runs back over the cab door, the white line falls under it."""
    def back(points):
        return [(end + SEAM - u, y) for u, y in points]
    sheet = [(start, BLUE_FOOT), (end, BLUE_FOOT), (end, BLUE_HEAD), (start, BLUE_HEAD)]
    far, rise = end + SEAM - start, .46
    white = back([(SEAM, 2.38), (far, 2.38 + rise * (far - SEAM)), (far, BLUE_HEAD), (SEAM, BLUE_HEAD)])
    dark = back([(SEAM, 2.505), (far, 2.505 + rise * (far - SEAM)), (far, 3.237), (SEAM, 3.237)])
    seam = back(rounded([(2.49, 1.24), (2.99, 1.24), (2.99, 3.20), (2.49, 3.20)], .10))
    leaf = back(rounded([(2.51, 1.26), (2.97, 1.26), (2.97, 3.18), (2.51, 3.18)], .09))
    pane = back(rounded([(2.55, 2.31), (2.93, 2.31), (2.93, 3.106), (2.55, 3.106)], .07))
    # The gap round the leaf is a thin dark line; the leaf itself repeats the paint of the side.
    regions = [(BLUE, sheet), (WHITE, white), (GASKET, dark)]
    if body.near:
        patch(body, sheet, regions, [], lambda x, y: (x, y, z), hands=(hand,))
        for a, b in zip(seam, seam[1:] + seam[:1]):
            i = seam.index(a)
            c, d = leaf[(i + 1) % len(leaf)], leaf[i]
            quad = [(x, y, hand * (z + .004)) for x, y in (a, b, c, d)]
            body.face(GASKET, quad if hand < 0 else quad[::-1])
        face = [(x, y, hand * (z + .005)) for x, y in pane]
        body.face("#0a0d10", face if hand < 0 else face[::-1])
        for u in (2.42, 3.02):
            body.tube(steel, (end + SEAM - u, 1.13, hand * (z + .035)), (end + SEAM - u, 2.72, hand * (z + .035)), .016, 6)
        for y in (1.55, 2.07):
            body.side(SEAL, end + SEAM - 2.62, y, hand * (z + .006), .15, .18)
            body.side(steel, end + SEAM - 2.62, y, hand * (z + .010), .11, .03)
    else:
        patch(body, sheet, regions, [], lambda x, y: (x, y, z), hands=(hand,))


def _threshold(body, spec, x, hand):
    w, y, z = spec["doorWidth"], spec["floor"], hand * spec["width"] / 2.0
    body.side(SKIRT, x, (y + spec["underside"]) / 2.0, z, w, y - spec["underside"])
    head = y + spec["doorHeight"]
    body.side(DOOR, x, (head + 2.92) / 2.0, z, w, 2.92 - head)
    body.side(BLUE, x, (2.92 + BLUE_HEAD) / 2.0, z, w, BLUE_HEAD - 2.92)
    body.side(WHITE, x, (BLUE_HEAD + SHOULDER) / 2.0, z, w, SHOULDER - BLUE_HEAD)
    if not body.near:
        return
    body.box(rubber, (x, y - 0.045, z - hand * 0.08), (w, 0.09, 0.17))
    for dx in (-1, 1):
        body.box(SEAL, (x + dx * (w / 2.0 + 0.012), (y + 2.92) / 2.0, z - hand * 0.02), (0.024, 2.92 - y, 0.07))
    body.box(SEAL, (x, head + 0.01, z - hand * 0.014), (w, 0.02, 0.09))


def coach(spec, driving, near):
    """Builds one driving cab car or articulated middle car of the NS SNG Sprinter."""
    body = SngEnamel(spec, near)
    half = spec["cab" if driving else "middle"] / 2.0
    height, width, floor, base = spec["height"], spec["width"], spec["floor"], spec["underside"]
    start = -half + 0.085
    end = half - (SEAM if driving else 0.085)
    length, middle = end - start, (start + end) / 2.0
    inset = half - spec["doorInset"]

    if driving:
        cab(body, spec, half)
    else:
        body.box(black, (end - 0.01, (height + base) / 2.0, 0.0), (0.06, height - base, width - 0.06))
    # Articulated dark ribbed rubber gangway bellows at car joints.
    for gx in ([start] if driving else [start, end]):
        body.box("#181c20", (gx, (height + base) / 2.0, 0.0), (0.14, height - base - 0.24, width - 0.04))
        if near:
            for k in (-2, -1, 0, 1, 2):
                for hand in (-1, 1):
                    body.side(black if k % 2 else "#2a2f35", gx + 0.026 * k, (height + base) / 2.0, hand * (width / 2.0 + 0.014), 0.016, height - base - 0.30)

    body.box("#494c50", (middle, floor - 0.052, 0.0), (length, 0.104, width - 0.18))
    body.box(ROOF, (middle, height - 0.087, 0.0), (length, 0.174, width - 0.44))

    doorways = [-inset, inset] if spec["doors"] > 1 else [-inset]
    for hand in (-1, 1):
        z = hand * width / 2.0
        cursor = start
        for doorway in doorways:
            left, right = doorway - spec["doorWidth"] / 2.0, doorway + spec["doorWidth"] / 2.0
            if left < start or right > end:
                continue
            _side_bays(body, spec, cursor, left, hand)
            _threshold(body, spec, doorway, hand)
            cursor = right
        _side_bays(body, spec, cursor, end, hand, half - spec["nose"] if driving else None)

        # The roof edge leans in above the white shoulder line.
        for (low, a, paint), (high, b, _) in zip(ROOF_EDGE, ROOF_EDGE[1:]):
            body.face(paint, [(x, y, z - hand * d) for x, y, d in ((start, low, a), (end, low, a), (end, high, b), (start, high, b))])

        # Live amber side destination display above the forward passenger doorway on driving cars.
        if near and driving:
            dx = doorways[-1]
            body.box(SEAL, (dx, 3.08, z + hand * 0.014), (1.30, 0.22, 0.045), 0.012)
            body.side("#0a0e12", dx, 3.08, z + hand * 0.040, 1.25, 0.18)
            body.displays.append(dict(at=[dx, 3.08, z + hand * 0.048], right=[hand, 0, 0], width=1.10, ink=LED))

    if near:
        # Rooftop streamlined HVAC pods & equipment fairings inside 4.00..4.20 m envelope (well under 4.6 m clearance).
        for idx in (-1, 1):
            cx = middle + idx * length * 0.26
            unit_l = min(length * 0.28, 2.2)
            body.box("#686e72", (cx, height + 0.065, 0.0), (unit_l, 0.13, width * 0.56), 0.045)
            for hand in (-1, 1):
                body.side(black, cx, height + 0.065, hand * (width * 0.28 + 0.005), unit_l * 0.82, 0.075, 3)
            body.box(SKIRT, (cx, base - 0.06, 0.0), (unit_l, 0.16, width * 0.60))

    bogies(body, spec, half, driving)
    return body
