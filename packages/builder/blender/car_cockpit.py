"""Dashboards with a binnacle over the driver and a separate centre stack. All points from the wheel and windscreen."""
import numpy as np

from car_dash import Stand, dial, knob, vent
from car_mesh import box, circle, ease, grid, plate, ring_plate, round_rect, tube


def dashboard(c):
    touring = c.style in ("touring", "classic")
    truck = c.style in ("delivery", "utility")
    x, y, z = c.wheel
    width = c.wall - .002
    nose = z + (.235 if truck else .253)
    crown = max(y + .064, c.screen[1] + .016)
    # A padded rail curves into the doors. The top reaches forward to the curved bottom of the windscreen.
    rows = []
    for q in np.linspace(-width, width, 43):
        t = abs(q / width)
        top = crown - .032 * t ** 4 - (.024 if c.style == "round" else 0)
        lip = nose + .020 * t ** 2 - .036 * ease((t - .94) / .06)
        hood = .038 * ease((.228 - abs(q - x)) / .085)
        front = c.screen[2] + .156 * (1 - t ** 2)
        if c.style in ("delivery", "luxury"):
            front -= .110 if c.style == "delivery" else .050
            top -= .047
            hood *= .54
        row = [(front, c.screen[1] - .026), (front * .63 + lip * .37, top - .011),
               (lip + .092, top + .8 * hood), (lip + .033, top + hood), (lip + .008, top + hood - .005),
               (lip, top + hood - .024), (lip, y - .103), (lip + .008, y - .117), (lip + .024, y - .120),
               (lip + .026, y - .258), (lip + .042, y - .281), (front, y - .243)]
        rows.append([(q, h, a) for a, h in row])
    pad = grid(rows, "car_dash", crease=52).called("dash", True)
    pad.part[np.arange(len(pad.f)) % (len(rows[0]) - 1) < 6] = "car_plastic"
    out = [pad, *ends(c, nose, width), *binnacle(x, y, nose)]
    # The footwell returns from the bottom of the glove box to the carpet beside the centre tunnel.
    toe = min(c.pedal_z + .05, nose + .23)
    lining = [(.027, y - .249), (.048, y - .298), (.091, y - .315),
              (toe - nose, c.floor + .132), (toe - nose - .044, c.floor + .027)]
    out.append(grid([[(q, h, nose + z) for z, h in lining] for q in (-width + (.151 if c.style == "delivery" else .016), -.146)], "car_carpet").called("dash", True))
    front = Stand((x, y + .003, nose - .013), (0, .045, -1))
    # Raised glass rings surround the individual dials. Distance between them leaves room for the trip display.
    face = [plate(round_rect(.343, .146, .052), .009, "car_dial"),
            ring_plate(round_rect(.358, .158, .058), round_rect(.338, .138, .048), .021, "car_plastic")]
    for sign in (-1, 1):
        cx = sign * .092
        face += [ring_plate(circle(.061, 32, cx), circle(.058, 32, cx), .018, "car_steel")]
        face += dial(cx, .0, .048, 12, ["0", "40", "80", "120", "160", "200"] if sign == 1 else ["0", "2", "4", "6", "8"], 0, .011)
    face += [plate(round_rect(.047, .033, .003), .012, "car_screen")]
    face += [plate(circle(.003, 8), .011, shade).at(k * .012, .036, 0) for k, shade in enumerate(("car_red", "car_amber", "car_print"), -1)]
    out += front.put(face, "instruments")
    for s in (-1, 1):
        out += Stand((s * (width - .079), y - .051, nose + .009), (-s * .12, 0, -1)).put(vent(.089, .070), "side vent")
    lid = Stand((-x, y - .198, nose + .017), (0, 0, -1))
    out += lid.put([plate(round_rect(.406, .139, .016), .005, "car_plastic"),
                    ring_plate(round_rect(.408, .14, .016), round_rect(.402, .134, .014), .006, "car_dial"),
                    box((.09, .018, .013), .005, "car_steel", 1).at(0, .033, .007)], "glove box")
    for s in (-1, 1):
        out += [tube([(s * .155, y - .114, nose), (s * .44, y - .114, nose + .006), (s * (width - .025), y - .114, nose + .016)], .003, "car_steel", 6).called("dash")]
    return out + controls(c, nose, touring, truck)


def controls(c, nose, touring, truck):
    top, bottom = c.wheel[1] + .035, c.floor + .303
    height = top - bottom
    s = Stand((0, (top + bottom) / 2, nose - .066), (0, .20, -1))
    # The upper radius rolls into the top pad. The cheeks taper to the console at the floor.
    sections = []
    for v, w, deep in [(-height / 2, .218, -.013), (-height * .27, .244, -.005),
                       (.044, .274, 0), (height / 2 - .044, .294, 0), (height / 2, .328, -.012)]:
        sections.append([(q, v, deep + at) for q, at in round_rect(min(w, 2 * c.wheel[0] - .376), .102, .028)])
    out = s.put(grid(sections, "car_plastic", around=True, crease=55), "stack", z=-.052)
    h = height / 2
    out += outlets(nose - .078, top + .033, .035)
    width, high, y = (.188, .058, h - .085) if touring or truck else (.202, .097, h - .085)
    panel = [plate(round_rect(width, high, .006), .005, "car_screen"),
             ring_plate(round_rect(width + .008, high + .008, .009), round_rect(width, high, .006), .006, "car_steel")]
    out += s.put(panel, "radio", y=y)
    for i in range(-3, 4):
        out += s.put(box((.024, .015, .009), .002, "car_red" if i == 0 else "car_dial", 1), "switches", x=.032 * i, y=h - .185, z=.004)
    for i in (-1, 0, 1):
        out += s.put(knob(.023, .017), "heater", x=.080 * i, y=h - .244)
    out += s.put(plate(round_rect(.172, .034, .007), .003, "car_dial"), "ash tray", y=-h + .053)
    return out


def ends(c, nose, width):
    """Continue the padded lip round each corner to meet the door and the kick panel below it."""
    waist = np.interp(c.door[1], *zip(*c.belt))
    start = min(c.door[1] - .032, nose - .024)
    edge = min(waist + .012, c.wheel[1] + .039)
    rows = []
    for t in (0., .45, .80, 1.):
        x = width - .013 * (1 - t)
        z = start + t * (nose + .043 - start)
        rows.append([(x - .006, c.floor + .203, z), (x - .010, edge - .111, z),
                     (x - .016, edge - .029, z), (x - .015, edge - .009, z),
                     (x - .008, edge, z), (x + .006, edge, z)])
    flank = grid(rows, "car_plastic").called("dash", True)
    return [flank, flank.mirrored()]


def binnacle(x, y, nose):
    """A padded overhang casts a shadow across the raised rims and the trip display."""
    rows = []
    for angle in np.linspace(0, np.pi, 26):
        a, b = np.cos(angle), np.sin(angle) ** .55
        rows.append([(x + a * w, y + h * b - .013, nose + z) for w, h, z in
                     [(.207, .093, .057), (.205, .128, -.018), (.198, .133, -.060),
                      (.193, .129, -.073), (.19, .119, -.075), (.187, .111, -.066),
                      (.185, .106, .012)]])
    return [grid(rows, "car_plastic", crease=60).called("dash", True)]


def outlets(z, y, radius):
    """Two swivelling air outlets recessed in the centre of the soft pad."""
    stand = Stand((0, y, z), (0, .165, -1))
    base = box((.258, .103, .127), .041, "car_plastic", 3)
    out = stand.put(base, "stack", z=-.060)
    for x in [-.073, .073]:
        parts = [ring_plate(circle(radius + .003, 24), circle(radius, 24), .009, "car_steel"),
                 plate(circle(radius, 24), .005, "car_dial")]
        for k in (-2, -1, 0, 1, 2):
            half = (radius ** 2 - (k * .010) ** 2) ** .5
            parts.append(box((1.91 * half, .0034, .005), .001, "car_dash", 1).at(0, k * .010, .007))
        out += stand.put(parts, "middle vent", x=x, z=.004)
    return out
