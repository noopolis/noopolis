"""Dashboards with a binnacle over the driver and a separate centre stack. All points from the wheel and windscreen."""
import numpy as np

from car_dash import Stand, dial, knob, vent
from car_mesh import box, circle, ease, grid, plate, ring_plate, round_rect, tube


def dashboard(c):
    touring = c.style in ("touring", "classic")
    truck = c.style in ("delivery", "utility")
    x, y, z = c.wheel
    width = c.wall - .014
    nose = z + (.235 if truck else .253)
    crown = y + (.036 if touring else .057)
    # A padded rail curves into the doors. The top reaches forward to the curved bottom of the windscreen.
    rows = []
    for q in np.linspace(-width, width, 43):
        t = abs(q / width)
        top = crown - .032 * t ** 4 - (.024 if c.style == "round" else 0)
        lip = nose + .020 * t ** 2
        hood = .074 * ease((.228 - abs(q - x)) / .085)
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
    out = [grid(rows, "car_dash", crease=42).called("dash", True)]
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
    out = s.put(box((.274, height, .110), .014, "car_plastic", 2), "stack", z=-.055)
    h = height / 2
    if touring or truck:
        for i in (-1, 1):
            out += s.put(vent(.111, .071), "middle vent", x=i * .059, y=h - .056)
        width, high, y = .18, .046, h - .133
    else:
        for i in (-1, 1):
            out += s.put(vent(.036, .107, 7), "middle vent", x=i * .109, y=h - .079)
        width, high, y = .16, .099, h - .078
    panel = [plate(round_rect(width, high, .006), .005, "car_screen"),
             ring_plate(round_rect(width + .008, high + .008, .009), round_rect(width, high, .006), .006, "car_steel")]
    out += s.put(panel, "radio", y=y)
    for i in range(-3, 4):
        out += s.put(box((.024, .015, .009), .002, "car_red" if i == 0 else "car_dial", 1), "switches", x=.032 * i, y=h - .185, z=.004)
    for i in (-1, 0, 1):
        out += s.put(knob(.023, .017), "heater", x=.080 * i, y=h - .244)
    out += s.put(plate(round_rect(.172, .034, .007), .003, "car_dial"), "ash tray", y=-h + .053)
    return out
