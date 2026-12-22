"""NS SNG Sprinter (CAF Civity) Flow livery coach and sliding blue doors. Dimensions in rail metres."""
from math import cos, sin, tau

from fleet_mesh import Model, black, glass, rim, rubber, steel
from ns_sng_cab import BLUE, BROW, CAB_GLASS, GASKET, LED, ROOF, SKIRT, WHITE, YELLOW, bogies, cab

SEAL = "#14181c"
WINDOW_BAND = "#1c222a"
DOOR_ACCENT = "#f0ba1e"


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
                if label in (YELLOW + "|0", BLUE + "|0", WHITE + "|0", DOOR_ACCENT + "|0"):
                    def finish(x, y, z):
                        level = y + self.offset
                        clean = min(1.0, max(0.0, (level - 0.55) / 1.40))
                        drift = 0.04 * sin(1.05 * x) + 0.02 * sin(2.7 * x + 0.9)
                        return (max(0.02, min(0.22, 0.11 + drift)), 0.12 + 0.72 * clean, 0.62 - 0.16 * clean, 0.08)
                    parts[i] = (label[:-1] + "1", points, [finish(*p) for p in points], triangles)
                elif label.startswith(("glass|", "cabglass|")):
                    rough, metal = (0.32, 0.14) if label.startswith("cabglass|") else (0.38, 0.08)
                    parts[i] = (label, points, [(0.25, 0.5, rough, metal) for _ in points], triangles)
                elif label in (GASKET + "|0", SEAL + "|0", BROW + "|0", SKIRT + "|0", WINDOW_BAND + "|0"):
                    parts[i] = (label, points, [(0.25, 0.5, 0.78, 0.04) for _ in points], triangles)
        return name, parts


def _disc(body, paint, x, y, z, r):
    body.face(paint, [(x + r * cos(a * tau / 8), y + r * sin(a * tau / 8), z) for a in range(8)])


def door(spec, near):
    """Authentic royal-blue SNG double-leaf sliding passenger door with inset glass, yellow edge trim and green button."""
    leaf = SngEnamel(spec, near, True)
    h, w = spec["doorHeight"], spec["doorWidth"] / 2.0
    if not near:
        leaf.side(BLUE, 0.0, h / 2.0, 0.0, w - 0.012, h)
        leaf.side("#243444", 0.0, h * 0.62, 0.024, w * 0.74, h * 0.54)
        return leaf
    # Royal-blue leaf shell with recessed tall smoked window pane and crisp yellow door-edge contrast strip.
    leaf.box(BLUE, (0.0, h * 0.16, 0.0), (w - 0.016, h * 0.32, 0.036))
    leaf.box(BLUE, (0.0, h * 0.96, 0.0), (w - 0.016, h * 0.08, 0.036))
    for side in (-1, 1):
        leaf.box(BLUE, (side * w * 0.45, h * 0.62, 0.0), (w * 0.10 - 0.012, h * 0.60, 0.036))
        leaf.box(SEAL, (side * w * 0.39, h * 0.62, 0.0), (w * 0.04, h * 0.60, 0.042))
        leaf.box(SEAL, (0.0, h * (0.62 + side * 0.285), 0.0), (w * 0.74, h * 0.03, 0.042))
    leaf.side(glass, 0.0, h * 0.62, 0.0, w * 0.74, h * 0.54, 2)
    leaf.side(rubber, 0.0, 0.045, 0.024, w - 0.016, 0.09)
    # Iconic vertical yellow outer visibility stripe + bottom yellow threshold marker.
    leaf.side(DOOR_ACCENT, -w * 0.44, h * 0.50, 0.024, 0.042, h * 0.92)
    leaf.side(DOOR_ACCENT, 0.0, 0.11, 0.024, w - 0.02, 0.024)
    # Recessed illuminated green door-open push button.
    for paint, r, z in [(SEAL, 0.056, 0.024), (steel, 0.046, 0.029), ("#8fd650", 0.035, 0.034)]:
        _disc(leaf, paint, w * 0.26, 0.56, z, r)
    return leaf


def _side_bays(body, spec, start, end, hand):
    """Builds SNG Flow-livery side bays: white lower sill, deep royal-blue lower body, dark flush windows, white upper band."""
    span = end - start
    if span <= 0.04:
        return
    count = max(1, round(span / spec["pitch"]))
    step = span / count
    z = hand * spec["width"] / 2.0
    mid = (start + end) / 2.0
    low_y, high_y = spec["rows"][0]
    base, floor, height = spec["underside"], spec["floor"], spec["height"]

    # Flow livery side bands: dark skirt, white lower sill, royal-blue mid flank, dark glass, white upper frieze, dark cantrail.
    body.side(SKIRT, mid, (base + 0.72) / 2.0, z, span, 0.72 - base)
    body.side(WHITE, mid, (0.72 + 1.00) / 2.0, z, span, 0.28)
    body.side(BLUE, mid, (1.00 + low_y - 0.04) / 2.0, z, span, (low_y - 0.04) - 1.00)
    body.side(WINDOW_BAND, mid, (low_y - 0.04 + low_y) / 2.0, z, span, 0.04)
    body.side(WINDOW_BAND, mid, (high_y + high_y + 0.06) / 2.0, z, span, 0.06)
    body.side(WHITE, mid, (high_y + 0.06 + 3.22) / 2.0, z, span, 3.22 - (high_y + 0.06))

    if not body.near:
        body.side("#1d2b38", mid, (low_y + high_y) / 2.0, z + hand * 0.012, span, high_y - low_y)
        return

    post = min(step * 0.26, spec["pillar"])
    for bay in range(count):
        cx = start + (bay + 0.5) * step
        cy = (low_y + high_y) / 2.0
        body.side(glass, cx, cy, z - hand * 0.008, step - post, high_y - low_y, 2)
        for sign in (-1, 1):
            body.box(WINDOW_BAND, (cx + sign * (step / 2.0 - post / 4.0), cy, z), (post / 2.0, high_y - low_y, 0.055))
            body.side(SEAL, cx + sign * (step / 2.0 - post / 2.0), cy, z + hand * 0.012, 0.032, high_y - low_y)
            body.side(steel, cx, cy + sign * ((high_y - low_y) / 2.0 - 0.016), z + hand * 0.012, step - post, 0.018)
        # Preserve exact seat coordinates and clearance for riders.
        ceiling = height - 0.174
        seat_y = min(floor + 0.46, ceiling - 0.93)
        if step > 0.63 and seat_y > 0.27:
            body.seat(cx, seat_y, hand * (spec["width"] / 2.0 - 0.431), "#2b4d82", ceiling=ceiling, floor=floor - 0.094)
            if step > 1.64:
                body.seat(cx + 0.61, seat_y, hand * (spec["width"] / 2.0 - 0.431), "#2b4d82", ceiling=ceiling, floor=floor - 0.094)
        if bay % 2 == 0:
            body.tube("#d4a428", (cx - step * 0.36, floor, z * 0.49), (cx - step * 0.36, high_y + 0.1, z * 0.49), 0.020, 5)


def _threshold(body, spec, x, hand):
    w, y, z = spec["doorWidth"], spec["floor"], hand * spec["width"] / 2.0
    body.side(SKIRT, x, (y + spec["underside"]) / 2.0, z, w, y - spec["underside"])
    head = y + spec["doorHeight"]
    body.side(WHITE, x, (head + 3.22) / 2.0, z, w, 3.22 - head)
    if not body.near:
        return
    body.box(rubber, (x, y - 0.045, z - hand * 0.08), (w, 0.09, 0.17))
    body.side(DOOR_ACCENT, x, y - 0.032, z + hand * 0.012, w - 0.04, 0.026)
    for dx in (-1, 1):
        body.box(SEAL, (x + dx * (w / 2.0 + 0.018), y + spec["doorHeight"] / 2.0, z - hand * 0.02), (0.036, spec["doorHeight"], 0.075))
    body.box(SEAL, (x, head + 0.02, z - hand * 0.014), (w + 0.06, 0.04, 0.09))


def coach(spec, driving, near):
    """Builds one driving cab car or articulated middle car of the NS SNG Sprinter."""
    body = SngEnamel(spec, near)
    half = spec["cab" if driving else "middle"] / 2.0
    height, width, floor, base = spec["height"], spec["width"], spec["floor"], spec["underside"]
    start = -half + 0.085
    end = half - (spec["nose"] if driving else 0.085)
    length, middle = end - start, (start + end) / 2.0
    inset = half - spec["doorInset"]

    if driving:
        cab(body, spec, end, half)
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
        _side_bays(body, spec, cursor, end, hand)

        # Rounded dark roof cantrail and curved aerodynamic roof shoulders.
        bands = [(3.22, 0.0), (3.44, 0.02), (3.68, 0.10), (3.88, 0.18), (height, 0.24)]
        paints = [BROW, BROW, ROOF, ROOF]
        for (low, a), (high, b), paint in zip(bands, bands[1:], paints):
            body.face(paint, [(x, y, z - hand * d) for x, y, d in ((start, low, a), (end, low, a), (end, high, b), (start, high, b))])

        # Live amber side destination display above the forward passenger doorway on driving cars.
        if near and driving:
            dx = doorways[-1]
            body.box(SEAL, (dx, 3.04, z + hand * 0.014), (1.42, 0.26, 0.045), 0.012)
            body.side("#0a0e12", dx, 3.04, z + hand * 0.040, 1.36, 0.21)
            body.displays.append(dict(at=[dx, 3.04, z + hand * 0.048], right=[hand, 0, 0], width=1.28, ink=LED))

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
