# The front of a street car's cabin: dashboard, instruments, middle stack, steering wheel, console and pedals. Everything
# is laid out for a driver on the left; the other hand is made when a car loads (street-car-models.ts).
import math

import numpy as np

from car_mesh import Mesh, box, circle, curve, ease, grid, join, lathe, loft, plate, ring_plate, rotation, round_rect, solid, spline, sweep, tube

DIGITS = {"0": [[(0, 0), (1, 0), (1, 2), (0, 2), (0, 0)]], "1": [[(.2, 1.6), (.6, 2), (.6, 0)]], "2": [[(0, 1.7), (.3, 2), (1, 2), (1, 1.1), (0, 0), (1, 0)]], "3": [[(0, 2), (1, 2), (.4, 1.15), (1, 1), (1, 0), (0, 0)]],
          "4": [[(.8, 0), (.8, 2), (0, .6), (1, .6)]], "5": [[(1, 2), (0, 2), (0, 1.1), (1, 1.1), (1, 0), (0, 0)]], "6": [[(1, 2), (0, 1.4), (0, 0), (1, 0), (1, 1), (0, 1)]], "7": [[(0, 2), (1, 2), (.4, 0)]],
          "8": [[(0, 0), (1, 0), (1, 2), (0, 2), (0, 0)], [(0, 1), (1, 1)]]}


def line(a, b, wide, z, part):
    """A flat printed stroke that looks along +z."""
    a, b = np.array(a, float), np.array(b, float)
    along = (b - a) / max(np.linalg.norm(b - a), 1e-9)
    side = np.array([-along[1], along[0]]) * wide / 2
    corners = [a - side, b - side, b + side, a + side]
    return Mesh([(*p, z) for p in corners], [(0, 1, 2), (0, 2, 3)], part).called("", True)


def text(word, x, y, high, z, part, wide=None):
    out, step, wide = [], high * .72, wide or high * .16
    for k, letter in enumerate(word):
        left = x - step * len(word) / 2 + k * step + step * .15
        for strokes in DIGITS[letter]:
            out += [line((left + a[0] * high * .22, y + (a[1] - 1) * high / 2), (left + b[0] * high * .22, y + (b[1] - 1) * high / 2), wide, z, part) for a, b in zip(strokes, strokes[1:])]
    return out


def dial(x, y, r, marks, numbers, value, z=0.):
    """A round instrument that looks along +z: numbers at even steps from 225 degrees clockwise to -45."""
    angle = lambda t: math.radians(225 - 270 * t)
    at = lambda t, q: (x + q * r * math.cos(angle(t)), y + q * r * math.sin(angle(t)))
    out = [solid(Mesh(*face(circle(r * 1.07, 36, x, y), circle(r * .985, 36, x, y), z, .006), "car_plastic", 25))]
    for k in range(marks + 1):
        long = k % max(marks // (len(numbers) - 1), 1) == 0
        out.append(line(at(k / marks, .95), at(k / marks, .80 if long else .88), r * (.034 if long else .018), z + .0012, "car_print"))
    for k, n in enumerate(numbers):
        out += text(n, *at(k / (len(numbers) - 1), .63), r * .17, z + .0012, "car_print")
    out.append(line(at(value, -.16), at(value, .84), r * .045, z + .0034, "car_needle"))
    out.append(lathe([(0, .006), (r * .13, .005), (r * .14, .0015), (0, .0015)], "car_plastic", 16).turn("x", 90).at(x, y, z))
    return out


def face(outer, inner, z, thick):
    m = ring_plate(outer, inner, thick, "car_plastic")
    return m.v + (0, 0, z), m.f


def vent(w, h, slats=5):
    """An air vent that looks along +z: frame, dark throat, slats and the little lever."""
    out = [ring_plate(round_rect(w, h, .010), round_rect(w - .014, h - .014, .006), .010, "car_plastic"), plate(round_rect(w - .010, h - .010, .006), .001, "car_dial").at(0, 0, -.012)]
    inner = h - .014
    for k in range(slats):
        y = -inner / 2 + inner * (k + .5) / slats
        out.append(sweep([(-w / 2 + .0065, y, 0), (w / 2 - .0065, y, 0)], [(-.0045, .0014), (.0045, -.0014), (.0042, .0006)], "car_plastic", up=(0, 1, 0)))
    out.append(box((.012, .007, .010), .002, "car_plastic", 1).at(0, 0, .009))
    return out


def knob(r, high, part="car_plastic"):
    """A turning knob that looks along +z, with its white line."""
    m = lathe([(0, 0), (r, 0), (r * .97, high * .8), (r * .88, high), (0, high)], part, 20).turn("x", 90)
    return [m, line((0, r * .35), (0, r * .85), .0016, high + .0006, "car_print")]


class Stand:
    """A place on a panel: x to the panel's right as one looks at it, y up it, z out of it."""

    def __init__(self, at, out, up=(0, 1, 0)):
        z = np.array(out, float) / np.linalg.norm(out)
        x = np.cross(up, z)
        x /= np.linalg.norm(x)
        self.at, self.axes = np.array(at, float), np.stack([x, np.cross(z, x), z], 1)

    def put(self, meshes, name="", x=0., y=0., z=0.):
        out = []
        for m in meshes if isinstance(meshes, list) else [meshes]:
            m.v = (m.v + (x, y, z)) @ self.axes.T + self.at
            out.append(m.called(name or m.name, m.open))
        return out


class Slab:
    """The soft slab from door to door: each cut along the car goes from the windscreen over a ledge to a lip, back into one
    long scoop, over a shelf to the front edge and down to the knees. Towards the doors the scoop runs out like a crescent."""

    def __init__(self, c):
        self.c, self.wide = c, c.dash_half
        self.mid, self.end, self.low = np.array(c.dash_mid), np.array(c.dash_end), np.array(c.dash_low)

    def cut(self, q):
        c, far, wx = self.c, abs(q), self.c.wheel[0]
        t = np.clip((far - .40) / (self.wide - .432), 0, 1)
        k = len(self.end)
        p = np.vstack([self.mid[:k] + (self.end - self.mid[:k]) * (1 - math.sqrt(1 - t * t)), self.mid[k:]])
        cup = ease((.235 - abs(q - wx)) / .05)                                   # the scoop is deeper before the driver
        p[5:8, 0] += .014 * cup
        p[7:12, 1] -= np.array([.036, .042, .042, .030, .012]) * cup
        p[8:10, 1] += np.array([.026, .010]) * ease((.128 - far) / .02)          # and rises behind the middle panel
        n, m = len(self.low), len(p)
        p[m - n:] += (self.low - p[m - n:]) * ease((.26 - far) / .12)            # which stands on a foot nearer to the seats
        p[m - n:, 0] += .026 * ease((.112 - far) / .010)                         # with a hollow for what is fitted in it
        p[:, 0] -= c.dash_wrap * (far / self.wide) ** 2.4 * np.clip((p[:, 0] - .53) / (p[0, 0] - .53), 0, 1)
        p[9:15, 0] += .020 * ease((far - self.wide + .05) / .05)
        return p

    def at(self, q, u):
        """Points (y, z) on the cut at q; u counts its corners."""
        p = self.cut(q)
        n = np.arange(len(p))
        return np.stack([curve(np.c_[n, p[:, 1]])(u), curve(np.c_[n, p[:, 0]])(u)], -1)

    def sheet(self):
        wide, wx = self.wide, self.c.wheel[0]
        x = np.unique(np.round(np.r_[np.linspace(-wide, wide, 35), [s * v for s in (1, -1) for v in (.108, .118, .128, .60, .63, .675)]], 4))
        u = np.linspace(0, len(self.mid) - 1, 3 * (len(self.mid) - 1) + 1)
        return grid([np.c_[np.full(len(u), q), self.at(q, u)] for q in x], "car_dash", crease=42).called("dash", True)

    def stand(self, q, u):
        """A place on the slab, z out of it."""
        (y0, z0), (y, z), (y1, z1) = self.at(q, np.array([u - .2, u, u + .2]))
        return Stand((q, y, z), (0, z1 - z0, y0 - y1) if z1 - z0 > 0 and u < 9 else (0, z0 - z1, -(y0 - y1)))


def oval(w, h, n=22):
    return [(w / 2 * math.cos(a), h / 2 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, n, endpoint=False)]


def dashboard(c):
    slab = Slab(c)
    wx, wide = c.wheel[0], slab.wide
    out = [slab.sheet()]
    out += instruments(c)
    for sx in (1, -1):
        out += slab.stand(sx * (wide - .117), 13).put([*vent(.104, .062), ring_plate(round_rect(.150, .076, .016), round_rect(.102, .060, .009), .012, "car_plastic").at(-sx * -.010, 0, -.003), box((.007, .034, .010), .002, "car_dial", 1).at(sx * .061, 0, .007)], "side vent", z=.004)
        top = slab.stand(sx * (wide - .165), 1.7)
        out += top.put([plate(oval(.150, .062), .003, "car_dash", .001), *[box((.085 - .004 * k * k, .0018, .002), .0005, "car_dial", 1).at(0, k * .009, .0024) for k in (-2, -1, 0, 1, 2)]], "dash speaker", z=.001)
    lid = plate(round_rect(.408, .096, .012), .003, "car_plastic", .001)
    pull = [ring_plate(oval(.104, .026), oval(.092, .017), .006, "car_plastic"), plate(oval(.094, .019), .001, "car_dial"), box((.046, .014, .006), .002, "car_plastic", 1)]
    out += slab.stand(-.436, 16.1).put([plate(round_rect(.414, .102, .013), .004, "car_dial").at(0, 0, -.002), lid, *[m.at(0, .012, .002) for m in pull]], "glove box", z=.003)
    pocket = [ring_plate(round_rect(.186, .082, .012), round_rect(.168, .064, .008), .010, "car_dash"), plate(round_rect(.176, .072, .008), .001, "car_dial").at(0, 0, .001)]
    out += slab.stand(wx + .215, 16.1).put(pocket, "pocket", z=.002)
    foot = [(q, *(slab.at(q, np.array([.55]))[0] + (.001, 0))) for q in np.linspace(-.42, .42, 25)]
    out.append(sweep(foot, [(-.008, -.002), (.008, -.002), (.008, .003), (-.008, .003)], "car_dial", up=(0, 1, 0)).called("demister"))
    return out + stack(c)


def instruments(c):
    """One dark half moon under the lip: fuel and heat, the speed and the turns of the engine."""
    x, y, z = c.dials
    moon = lambda w, h, low=0.: [(w * np.sign(math.cos(a)) * abs(math.cos(a)) ** .8, low + (h - low) * math.sin(a) ** .72) for a in np.linspace(0, math.pi, 40)]
    s = Stand((x, y, z), (0, -.08, -1))
    items = [plate(moon(.190, .130, .002), .002, "car_dial"), ring_plate(moon(.198, .138, -.006), moon(.184, .125, .006), .020, "car_plastic").at(0, 0, .004)]
    items += dial(.030, .058, .044, 10, [str(k) for k in range(0, 201, 40)], .0, .003) + dial(.120, .054, .034, 16, [str(k) for k in range(9)], .0, .003)
    items += [solid(Mesh(*face(circle(.0362, 36, -.062, .054), circle(.0335, 36, -.062, .054), .003, .006), "car_plastic", 25))]
    items += gauge(-.079, .056, .0145, .55) + gauge(-.045, .056, .0145, .42)
    items += [plate(round_rect(.026, .008, .002), .0012, "car_screen").at(.030, .040, .0036)]
    items += [plate(circle(.0032, 10), .0012, part).at(-.016 + k * .0105, .114, .003) for k, part in enumerate(("car_amber", "car_red", "car_screen", "car_red"))]
    return s.put(items, "instruments")


def gauge(x, y, r, value):
    """A small quarter instrument with five marks."""
    at = lambda t, q: (x + q * r * math.cos(math.radians(150 - 120 * t)), y - r * .3 + q * r * math.sin(math.radians(150 - 120 * t)))
    out = [solid(Mesh(*face(circle(r * 1.08, 28, x, y), circle(r * .97, 28, x, y), .003, .005), "car_plastic", 25))]
    out += [line(at(k / 4, 1.02), at(k / 4, .84), r * .07, .0042, "car_needle" if k == 0 else "car_print") for k in range(5)]
    return out + [line(at(value, .0), at(value, .92), r * .08, .0052, "car_needle")]


def stack(c):
    """The middle: two rows of vents, switches, the heater, the radio and a drawer on a panel that runs down to the console."""
    (z0, y0), (z1, y1) = c.stack
    top, low = np.array([0, y0, z0]), np.array([0, y1, z1])
    long = np.linalg.norm(top - low)
    way = np.cross(top - low, (1, 0, 0))
    way *= -np.sign(way[2])
    s = Stand((top + low) / 2, way)
    high = lambda y: (y - (y0 + y1) / 2) * long / (y0 - y1)
    out = s.put(box((.226, long, .10), .009, "car_plastic", 2), "stack", z=-.05)
    for k in (1, -1):
        out += s.put(vent(.099, .038, 4), "middle vent", x=k * .0555, y=high(y0 - .024), z=.001) + s.put(vent(.099, .044), "middle vent", x=k * .0555, y=high(y0 - .067), z=.001)
    out += s.put([box((.006, .022, .008), .002, "car_dial", 1).at(0, high(y0 - d), 0) for d in (.024, .067)], "switches", z=.003)
    out += s.put([box((.034, .019, .010), .0045, "car_plastic", 1).at(k * .0405, 0, 0) for k in range(-2, 3)], "switches", y=high(y0 - .110), z=.004)
    out += s.put(plate(round_rect(.224, .003, .001), .001, "car_dial"), "switches", y=high(y0 - .143), z=.0006)
    for k, r, lift in ((-1, .021, 0), (0, .017, .010), (1, .021, 0)):
        arc = lambda a0, a1, part: ring_part(r + .004, r + .009, a0, a1, part)
        ring = [arc(-20, 90, "car_red"), arc(90, 200, "car_plate_blue")] if k < 0 else [line(((r + .005) * math.cos(a), (r + .005) * math.sin(a)), ((r + .009) * math.cos(a), (r + .009) * math.sin(a)), .0014, .0011, "car_print") for a in np.radians(np.linspace(-20, 200, 9))]
        grip = box((2 * r * .92, .010, .012), .004, "car_plastic", 1).at(0, 0, .020)
        out += s.put([*knob(r, .016), grip, *ring], "heater", x=k * .072, y=high(y0 - .187 + lift), z=.001)
    out += s.put([plate(round_rect(.070, .008, .003), .001, "car_dial"), box((.010, .014, .010), .003, "car_plastic", 1).at(-.028, 0, .004)], "heater", y=high(y0 - .226), z=.001)
    radio = [box((.184, .052, .016), .004, "car_dial", 2), plate(round_rect(.092, .017, .002), .0012, "car_screen").at(0, .012, .008)]
    radio += [box((.013, .008, .005), .0015, "car_plastic", 1).at(-.0375 + k * .015, -.013, .009) for k in range(6)]
    for k in (1, -1):
        radio += [m.at(k * .074, 0, .008) for m in knob(.0115, .012)]
    out += s.put(radio, "radio", y=high(y0 - .272), z=.001)
    out += s.put([plate(round_rect(.196, .036, .006), .005, "car_plastic", .002), box((.05, .006, .008), .002, "car_plastic", 1).at(0, .008, .007)], "ash tray", y=high(y0 - .324), z=.001)
    return out


def ring_part(r0, r1, a0, a1, part, n=14):
    """A flat printed piece of a ring that looks along +z."""
    a = np.radians(np.linspace(a0, a1, n))
    p = np.r_[np.c_[r0 * np.cos(a), r0 * np.sin(a), np.full(n, .0011)], np.c_[r1 * np.cos(a), r1 * np.sin(a), np.full(n, .0011)]]
    i = np.arange(n - 1)
    return Mesh(p, np.r_[np.c_[i, n + i, n + i + 1], np.c_[i, n + i + 1, i + 1]], part).called("", True)


def steering(c):
    """Wheel with an oval pad on three spokes that widen into the rim, column cover, two stalks and the lock."""
    at, r = np.array(c.wheel, float), c.wheel_r
    s = Stand(at, (0, math.sin(math.radians(c.wheel_lean)), -math.cos(math.radians(c.wheel_lean))))
    ring = [(r * math.cos(a), r * math.sin(a), 0) for a in np.linspace(0, 2 * math.pi, 48, endpoint=False)]
    grip = [(.0122 * math.cos(a) * (1 + .06 * math.cos(3 * a)), .0145 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 12, endpoint=False)]
    out = [sweep(ring, grip, "car_plastic", closed=True).called("steering wheel")]
    pad = []
    for t, z in ((0, -.052), (.80, -.052), (1, -.040), (1, -.022), (.93, -.010), (.75, -.004), (.4, .0), (0, .001)):
        pad.append([(.086 * t * math.cos(a), .052 * t * math.sin(a) - .004, z) for a in np.linspace(0, 2 * math.pi, 32, endpoint=False)])
    out.append(loft(pad, "car_plastic", 45).called("steering wheel"))
    for a, k in ((4, 1), (176, 1), (270, 1.25)):
        rings = []
        for q, w, z, thick in zip((.035, .060, .085, .110, .135, .158, r - .012, r - .003), (.040, .036, .029, .025, .026, .034, .050, .064), (-.030, -.027, -.023, -.018, -.012, -.007, -.003, -.001), (.016, .015, .013, .012, .011, .010, .009, .005)):
            turn = lambda u: math.radians(a) + u * w * k / q
            rings.append([(q * math.cos(turn(u)), q * math.sin(turn(u)), z + v * thick) for u, v in circle(1, 10)])
        out.append(loft(rings, "car_plastic").called("steering wheel"))
    m = s.put(out)
    cover = [[(p[0] * w, p[1] * h - .010, z) for p in round_rect(.105, .105, .030, 3)] for z, w, h in ((-.056, .84, .84), (-.066, .98, .98), (-.12, 1.04, 1.02), (-.23, 1.06, 1.12), (-.295, 1.06, 1.14))]
    m += s.put(loft(cover, "car_plastic", 40), "column cover")
    m += s.put(box((.042, .010, .016), .003, "car_red", 1), "hazard switch", y=.044, z=-.100)
    for k in (1, -1):
        m += s.put([tube([(k * .045, .006, -.085), (k * .10, .012, -.080), (k * .150, .018, -.068)], np.array([.0065, .006, .0065]), "car_plastic", 8), tube([(k * .150, .018, -.068), (k * .186, .022, -.058)], np.array([.0085, .0075]), "car_plastic", 8)], "stalk")
    m += s.put([lathe([(0, 0), (.013, 0), (.013, .014), (0, .014)], "car_steel", 18).turn("z", -90).at(.052, -.032, -.12), box((.022, .003, .018), .001, "car_steel", 1).at(.078, -.032, -.12)], "lock") if not c.driven else []
    return m


def console(c):
    """The middle of the floor: tunnel, tray, gear lever in its boot, hand brake; and three pedals."""
    y, out = c.floor, []
    ends = [(.60, .125, .30), (.50, .125, .30), (.44, .118, .215), (.30, .110, .165), (.10, .096, .150), (-.02, .082, .150), (-.16, .078, .150), (-.38, .078, .140), (-.50, .078, .125), (-.52, .072, .110)]
    ends = [(z + c.gear_z - .255, w, h) for z, w, h in ends]
    if c.seat_x <= .355:
        ends = [(z, min(w, c.seat_x - .313 + .15 * max(0, z - c.seat_z - .20)), h) for z, w, h in ends]
    rings = [[(p[0] * w / .10, y - .02 + (p[1] + .5) * (h + .02), z) for p in round_rect(.20, 1., .03, 4)] for z, w, h in ends]
    rings = [[(px, min(py, y + h), z) for px, py, z in ring] for ring, (_, _, h) in zip(rings, ends)]
    out.append(loft(rings, "car_plastic", 40).called("console"))
    top = lambda z: y + curve([(e[0], e[2]) for e in ends[::-1]])(z)
    gz = c.gear_z
    boot = [(0, 0), (.052, 0)] + [(.050 - .034 * t + .0035 * math.sin(t * 6 * math.pi * 2), .004 + .125 * t) for t in np.linspace(.03, 1, 24)] + [(0, .130)]
    out.append(ring_plate(round_rect(.135, .150, .03), round_rect(.105, .115, .03), .010, "car_plastic").turn("x", -90).at(0, top(gz) - .002, gz).called("gear frame"))
    lean = lambda m: m.turn("x", -12).at(0, top(gz), gz)
    out.append(lean(lathe(boot, "car_fabric", 24)).called("gear boot"))
    out.append(lean(tube([(0, .12, 0), (0, .196, 0)], .0065, "car_steel", 10)).called("gear lever"))
    out.append(lean(lathe([(0, .180), (.012, .180), (.014, .202), (.020, .222), (.0235, .238), (.0225, .250), (.014, .259), (0, .261)], "car_plastic", 24)).called("gear lever"))
    hz = c.brake_z
    arm = [(-.0, top(hz) - .005, hz), (0, top(hz) + .020, hz - .05), (0, top(hz) + .045, hz - .125), (0, top(hz) + .062, hz - .185)]
    out.append(tube(arm[:3], .010, "car_steel", 10).called("hand brake"))
    out.append(tube(spline(arm[1:], 8), np.array([.012, .0145, .015, .0145, .0145, .015, .0145, .011]), "car_plastic", 14).called("hand brake"))
    out.append(tube([arm[3], (0, arm[3][1] + .005, arm[3][2] - .014)], .0055, "car_steel", 10).called("hand brake"))
    out.append(box((.050, .012, .13), .005, "car_fabric", 2).at(0, top(hz) + .002, hz - .035).called("hand brake"))
    out.append(ring_plate(round_rect(.13, .11, .015), round_rect(.115, .095, .010), .012, "car_plastic").turn("x", -90).at(0, top(gz + .16) - .002, gz + .155).called("tray"))
    wx, pz = c.wheel[0], c.pedal_z
    for name, dx, w, h, up in (("clutch", .115, .055, .050, .0), ("brake", .005, .060, .050, .0), ("gas", -.105, .042, .110, -.055)):
        px, py = wx + dx, y + .155 + up
        arm = spline([(px, min(c.wheel[1] - .27, y + .42), pz + .13), (px, y + .30, pz + .10), (px, py + .02, pz + .025)], 9)
        out.append(sweep(arm, [(.004, .008), (-.004, .008), (-.004, -.008), (.004, -.008)], "car_rubber").called(name + " pedal"))
        pad = box((w, h, .012), .004, "car_rubber", 2)
        ribs = [box((w - .012, .0035, .004), .001, "car_rubber", 1).at(0, k * .011, -.007) for k in range(-int(h / .028), int(h / .028) + 1)]
        out += [m.turn("x", 28 if name != "gas" else 40).at(px, py, pz + .012).called(name + " pedal") for m in [pad, *ribs]]
    return out
