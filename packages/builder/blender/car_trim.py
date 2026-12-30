# What lines a street car's cabin: door cards, side panels, pillars, roof, floor, shelf, belts, visors and mirror. The
# lines of the windows come from the measured body (car_specs.py), so that the trim ends where the glass begins.
import math

import numpy as np

from car_dash import Stand
from car_mesh import box, circle, curve, ease, grid, lathe, loft, plate, ring_plate, round_rect, spline, sweep, tube


def panel(c, z0, z1, low, depth, cloth, name, count=(64, 46), house=lambda z, y: 0):
    """A side lining from the window down; cloth: its field from and to ahead, and from and to below the window. depth(z, y) is how far it stands into the cabin from its plain wall, house(z, y) how far at the least."""
    belt, glass, wall = curve(c.belt), curve(c.glass_x), c.wall
    rows, inset = [], np.array([cloth[2] - .002, cloth[2], cloth[2] + .002, cloth[3] - .002, cloth[3], cloth[3] + .002])
    zs = np.unique(np.round(np.r_[np.linspace(z0, z1, count[0]), [b for b in cloth[:2] for b in (b - .003, b, b + .003)]], 4))
    share = np.unique(np.r_[np.linspace(.030, .30, 14), inset, np.linspace(.30, 1, count[1] - 14)])        # below the window: metres, then shares
    for z in zs:
        top, pane = float(belt(z)), float(glass(z))
        lip = [(pane - .008, top - .004), (pane - .014, top + .006), (pane - .026, top + .009), (pane - .036, top + .002), (wall - .003, top - .016)]
        ys = np.where(share <= .30, top - share, top - .30 - (share - .30) / .70 * (top - .30 - low))
        end = ease(min(z - z0, z1 - z) / .02)
        sewn = lambda z, d: .003 * bump(z, d, (cloth[0], cloth[1], cloth[2], cloth[3]), .006)
        rows.append([(x, y, z) for x, y in lip] + [(wall - np.maximum(end * depth(z, y), house(z, y)) - sewn(z, d), y, z) for y, d in zip(ys, share)])
    m = grid(rows, "car_plastic", crease=50)
    j, i = np.arange(len(m.f)) % (len(m.f) // 2) % (len(rows[0]) - 1) - len(lip), np.arange(len(m.f)) % (len(m.f) // 2) // (len(rows[0]) - 1)
    across, down = (zs[i] + zs[i + 1]) / 2, np.where(j >= 0, (share[np.clip(j, 0, len(share) - 2)] + share[np.clip(j, 0, len(share) - 2) + 1]) / 2, 0)
    m.part[(j >= 0) & (across > cloth[0]) & (across < cloth[1]) & (down > cloth[2]) & (down < cloth[3])] = "car_cloth"
    m.part[(down < cloth[2])] = "car_dash"
    m = m.called(name, True)
    towards = np.cross(m.v[m.f[:, 1]] - m.v[m.f[:, 0]], m.v[m.f[:, 2]] - m.v[m.f[:, 0]]).sum(0)
    return m if towards[0] < 0 else m.flip()


def bump(z, y, box_, soft):
    z0, z1, y0, y1 = box_
    return ease((z - z0) / soft + .5) * ease((z1 - z) / soft + .5) * ease((y - y0) / soft + .5) * ease((y1 - y) / soft + .5)


def grille(r):
    """A round loudspeaker cover that looks along +z."""
    out = [lathe([(0, 0), (r, 0), (r, .004), (r * .93, .006), (r * .90, .003), (0, .0032)], "car_plastic", 20).turn("x", 90)]
    return out + [grid([[(*p, .0038) for p in circle(q, 18)] for q in (size, size - .0032)], "car_dial", around=True) for size in np.linspace(r * .25, r * .84, 7)]


def door(c):
    """The left door from inside."""
    z0, z1 = c.door
    fitted = hasattr(c, "style")
    lift = c.floor - .24
    # The arm pad sits just below the stitched insert, in line with the front seat cushion.
    pad = min(c.seat_y + .143, np.interp(z1 - .34, *zip(*c.belt)) - .176) if fitted else .70
    reach = np.clip((c.wall - c.seat_x - .274) / .082, .32, 1.) if fitted else 1.
    arm = lambda z, y: .050 * bump(z, y, (z0 + .14, z1 - .40, pad - .054, pad), .027) + .023 * bump(z, y, (z0 + .10, z1 - .34, pad - .135, pad), .065)
    depth = lambda z, y: .012 + reach * arm(z, y) + min(.034, .047 * reach) * bump(z, y, (.02, z1 - .20, c.floor + .09, c.floor + .215), .030) + .006 * bump(z, y, (z0 + .05, z1 - .14, pad - .20, pad + .13), .02) - .014 * ease((z - z1 + .20) / .03)
    out = [panel(c, z0, z1, c.floor + .055, depth, (z0 + .07, z1 - .36, .095, .195), "door card")]
    wall = Stand((c.wall, 0, 0), (-1, 0, 0))
    at = lambda z: -z * np.sign(wall.axes[2, 0] * -1)
    # Position the trim relative to the moulded card, not the flat datum behind it.
    def place(meshes, name, z, y, offset=0):
        out.extend(wall.put(meshes, name, x=at(z), y=y, z=depth(z, y) + offset))
    place(grille(.070), "door speaker", z1 - .119, c.floor + .165, .004)
    cup = [ring_plate(round_rect(.130, .056, .016), round_rect(.114, .042, .012), .011, "car_plastic"), plate(round_rect(.116, .044, .012), .002, "car_dial").at(0, 0, .003), box((.084, .016, .008), .003, "car_steel", 2).at(.006, 0, .009)]
    place(cup, "door opener", z1 - .285, pad + .092, .002)
    crank = [lathe([(0, 0), (.022, 0), (.021, .010), (.014, .014), (0, .014)], "car_plastic", 16).turn("x", 90), box((.020, .115, .010), .005, "car_plastic", 1).at(0, -.050, .016), tube([(0, -.098, .018), (0, -.098, .046)], np.array([.010, .012]), "car_plastic", 9)]
    if fitted:
        start, end = z0 + .16, z1 - .405
        span = end - start
        # The pull is part of the armrest. The small inset below its lip stays dark.
        armrest = [box((span, .042, .058 * reach), .011, "car_fabric", 2),
                   box((span * .56, .010, .025 * reach), .004, "car_dial", 1).at(.03, .020, .001)]
        place(armrest, "door card", (start + end) / 2, pad - .011, -.016 * reach)
        controls = [box((.019, .008, .015), .002, "car_dial", 1).at(q, .003, 0) for q in (-.014, .014)]
        out += wall.put(controls, "window switch", x=at(end - .052), y=pad + .010, z=.018 + .052 * reach)
    else:
        out += wall.put([m.turn("z", -38) for m in crank], "window crank", x=at(z1 - .40), y=.585, z=.034)
    out += wall.put(tube([(0, 0, 0), (0, .020, 0)], .005, "car_plastic", 8), "lock knob", x=at(z0 + .06), y=float(curve(c.belt)(z0 + .06)) + .006, z=.020)
    return out


def quarter(c):
    """The panel beside the rear bench, pushed in where the wheel turns behind it."""
    z0, z1 = c.quarter
    house = lambda z, y: (c.wall - c.hub_rear[0] + c.tyre_w / 2 + .022) * ease((c.tyre_r + .045 - np.hypot(z - c.hub_rear[1], y - c.tyre_r)) / .022)
    depth = lambda z, y: .016 + .030 * bump(z, y, (z0 + .30, z1 - .10, .62, .68), .04) + .006 * bump(z, y, (z0 + .1, z1 - .05, .50, .83), .02)
    out = [panel(c, z0, z1, c.floor + .055, depth, (z0 + .16, z1 - .07, .095, .195), "side panel", (44, 40), house)]
    wall = Stand((c.wall, 0, 0), (-1, 0, 0))
    if not getattr(c, "rear", True):
        return out
    return out + wall.put(grille(.060), "rear speaker", x=(z1 - .12) * -np.sign(-wall.axes[2, 0]), y=.52, z=.014)


def pillar(front, rear, inset, part, name, n=14, wide=9):
    """A lining between two window edges, bulged into the cabin."""
    a, b = spline(front, n), spline(rear, n)
    rows = []
    for p, q in zip(a, b):
        mid = (p + q) / 2
        way = np.array([-mid[0], .25 * abs(mid[0]), 0]) / np.linalg.norm([mid[0], .25 * mid[0]])
        rows.append([p + (q - p) * t + np.array([-np.sign(mid[0]), -.6, -.6]) * .005 + way * inset * (1 - abs(2 * t - 1) ** 3.5) for t in np.linspace(0, 1, wide)])
    m = grid(rows, part, crease=60).called(name, True)
    inward = np.cross(m.v[m.f[:, 1]] - m.v[m.f[:, 0]], m.v[m.f[:, 2]] - m.v[m.f[:, 0]]).sum(0)
    return m if inward[0] * np.sign(m.v[:, 0].mean()) < 0 else m.flip()


def roof(c):
    """Lining, visors, mirror, reading light and grips."""
    middle, side, wide = curve(c.roof_mid), curve(c.roof_side), curve(c.roof_half)
    rows = []
    for z in np.linspace(c.roof_mid[0][0], c.roof_mid[-1][0], 40):
        m, s, w = float(middle(z)), float(side(z)), float(wide(z))
        rows.append([(w * u, m - (m - s) * (.42 * abs(u) ** 2 + .58 * abs(u) ** 7), z) for u in np.linspace(-1, 1, 41)] )
    lining = grid(rows, "car_lining", crease=60)
    if np.cross(lining.v[lining.f[0][1]] - lining.v[lining.f[0][0]], lining.v[lining.f[0][2]] - lining.v[lining.f[0][0]])[1] > 0:
        lining.flip()
    out = [lining.called("roof lining", True)]
    z = c.roof_mid[-1][0]
    y = float(middle(z))
    visor_w = min(.40, float(wide(z)) - .118) if hasattr(c, "style") else .40
    for s in (1, -1):
        visor = box((visor_w, .150, .018), .008, "car_lining", 3).turn("x", 90 - 14).at(s * (.085 + visor_w / 2), y - .024, z - .108)
        out += [visor.called("sun visor"), tube([(s * .13, y - .012, z - .030), (s * (.06 + visor_w), y - .016, z - .030)], .0045, "car_plastic", 8).called("sun visor")]
    out += [box((.10, .022, .075), .008, "car_plastic", 3).at(0, y - .020, z - .10).called("mirror foot"), tube([(0, y - .030, z - .085), (0, c.mirror[1] + .010, c.mirror[2] + .022)], .007, "car_plastic", 10).called("mirror foot")]
    lean = lambda m: m.turn("x", 6).turn("y", 180).at(*c.mirror)
    shell = [[(p[0] * k, p[1] * k, d) for p in round_rect(.235, .062, .026, 5)] for k, d in ((.80, -.026), (.95, -.018), (1, -.004), (1, .004), (.965, .007))]
    out += [lean(loft(shell, "car_plastic", 40)).called("mirror"), lean(plate(round_rect(.222, .050, .021, 5), .001, "car_mirror").at(0, 0, .0072)).called("mirror")]
    lz = -.30
    out += [box((.115, .020, .075), .008, "car_lining", 2).at(0, float(middle(lz)) - .008, lz).called("reading light"), box((.075, .008, .050), .004, "car_print", 2).at(0, float(middle(lz)) - .019, lz).called("reading light")]
    for s, gz in ((s, z) for z in ([c.seat_z + .04, c.bench_z + .06] if getattr(c, "rear", True) else [c.seat_z]) for s in (1, -1)):
        gx, gy = s * (float(wide(gz)) - .075), float(side(gz)) + .008
        path = spline([(gx, gy + .010, gz - .10), (gx - s * .018, gy - .022, gz - .080), (gx - s * .024, gy - .032, gz), (gx - s * .018, gy - .022, gz + .080), (gx, gy + .010, gz + .10)], 16)
        out.append(tube(path, .0085, "car_lining", 10).called("grip"))
    return out


def shelf(c):
    z1, z0 = c.shelf
    rows = [[(x, c.shelf_y + .012 * ease((z1 - z) / (z1 - z0)) - .010 * ease((z - z1 + .02) / .02) - .02 * ease((abs(x) - .60) / .03), z - .10 * (abs(x) / .64) ** 3 * -ease((z1 - z) / (z1 - z0))) for x in np.linspace(-.64, .64, 41)] for z in np.linspace(z1, z0, 16)]
    m = grid(rows, "car_carpet", crease=60)
    m = m if np.cross(m.v[m.f[0][1]] - m.v[m.f[0][0]], m.v[m.f[0][2]] - m.v[m.f[0][0]])[1] > 0 else m.flip()
    front = box((1.22, .022, .014), .005, "car_carpet", 2).at(0, c.shelf_y - .010, z1 + .004)
    out = [m.called("shelf", True), front.called("shelf")]
    if abs(z1 - z0) < .22:
        return out
    for s in (1, -1):
        out += [g.turn("x", -90).at(s * .47, c.shelf_y + .010, (z0 + z1) / 2 + .05).called("shelf speaker") for g in grille(.062)]
    return out


def carpet_line(c):
    """The carpet from the side, from the wall before the feet to the bench: (z, y)."""
    y = c.floor
    end = c.bench_z + c.bench_long - .13 if getattr(c, "rear", True) else c.seat_z - .47
    flat = c.seat_z if hasattr(c, "style") else -.30
    line = spline([(c.pedal_z + .16, min(y + .50, c.wheel[1] - .277) if hasattr(c, "style") else y + .50), (c.pedal_z + .15, y + .30), (c.pedal_z + .10, y + .12), (c.pedal_z, y + .02), (c.pedal_z - .08, y), (flat, y), (end + .13, y), (end + .05, y + .02), (end + .01, y + .10), (end, y + .19)], 44)
    if hasattr(c, "style"):
        line[:, 1] = np.maximum(line[:, 1], y)
    return line


def floor(c):
    y = c.floor
    def width(z):
        if not hasattr(c, "style"):
            return c.wall
        edge = c.hub_front[0] - c.tyre_w / 2 - .016
        if getattr(c, "style", "") == "city" and z < -.45:
            return c.wall - .134 * ease((-z - .45) / .125)
        return c.wall - (c.wall - edge) * ease((z - c.hub_front[1] + c.tyre_r + .13) / .095)
    rows = [[(x, h, z) for x in np.linspace(-width(z), width(z), 25)] for z, h in carpet_line(c)]
    m = grid(rows, "car_carpet", crease=60)
    m = m if m.v[m.f[600]].shape and np.cross(m.v[m.f[600][1]] - m.v[m.f[600][0]], m.v[m.f[600][2]] - m.v[m.f[600][0]])[1] > 0 else m.flip()
    out = [m.called("carpet", True)]
    style = getattr(c, "style", "")
    end = min(c.door[1], c.hub_front[1] - c.tyre_r - .036) if style else .68
    start = c.door[0]
    offset = {"city": .060, "round": .021}.get(style, .008)
    mat_x = min(.385, c.seat_x) if style else .385
    foot = {"city": .164, "": .225}.get(style, .208)
    for s in (1, -1):
        out.append(box((.036, .070, end - start), .012, "car_plastic", 2).at(s * (c.wall - offset), y + .034, (start + end) / 2).called("sill"))
        out.append(box((.40, .010, .38), .004, "car_fabric", 1).at(s * mat_x, y + .008, c.pedal_z - .31).called("mat"))
        out.append(box((.36, .010, .26), .004, "car_fabric", 1).at(s * mat_x, y + .008, c.seat_z - .26).called("rear mat"))
    out.append(box((.24, .008, .20), .003, "car_rubber", 1).at(c.wheel[0], y + .016, c.pedal_z - .28).called("mat"))
    out.append(box((.060, .15, .020), .006, "car_rubber", 1).turn("x", 38).at(c.wheel[0] + foot, y + .10, c.pedal_z + .02).called("foot rest"))
    return out


def belt(c):
    """The front belt of a free seat: from the reel at the sill up to the guide on the pillar and back to the sill."""
    x, y, z = c.guide
    web = [(-.024, -.0007), (.024, -.0007), (.024, .0007), (-.024, .0007)]
    guide = [box((.014, .045, .066), .006, "car_plastic", 2).at(x + .008, y, z), box((.012, .010, .056), .003, "car_dial", 1).at(x + .001, y - .012, z)]
    up = [(c.wall - .030, c.floor + .08, z - .015), (c.wall - .034, .60, z - .015), (c.wall - .040, .86, z - .010), (x - .004, y - .014, z)]
    down = [(x - .010, y - .014, z), (c.wall - .050, .86, z + .020), (c.wall - .044, .60, z + .030), (c.wall - .040, c.floor + .06, z + .045)]
    out = guide + [sweep(spline(p, 16), web, "car_webbing", up=(-1, 0, .001)) for p in (up, down)]
    out += [box((.006, .060, .050), .002, "car_steel", 1).at(c.wall - .046, .70, z + .026), box((.012, .030, .054), .004, "car_plastic", 2).at(c.wall - .048, .735, z + .025)]
    return [m.called("belt") for m in out]


def rear_belt(c):
    x, y, z = c.rear_guide
    web = [(-.023, -.0007), (.023, -.0007), (.023, .0007), (-.023, .0007)]
    path = spline([(x, y, z), (x - .02, y - .028, z + .13), (x - .03, y - .15, z + .215), (x - .015, c.bench_y + .15, c.bench_z + .15), (x + .005, c.bench_y + .055, c.bench_z + .15)], 18)
    out = [sweep(path, web, "car_webbing", up=(0, .3, 1)), box((.066, .030, .040), .008, "car_plastic", 2).at(x, y + .006, z - .012)]
    return [m.called("rear belt") for m in out]


def kick(c):
    """Closes the side beside the feet, ahead of the door."""
    clear = c.wall + .004 - (c.hub_front[0] - c.tyre_w / 2 - .016)        # room for the front wheel
    start, span = (c.hub_front[1] - c.tyre_r - .15, .09) if hasattr(c, "style") else (c.pedal_z + .07, .05)
    rows = [[(c.wall + .004 - clear * ease((z - start) / span), y, z) for y in np.linspace(min(.90, c.belt[-1][1] - .02), c.floor - .01, 9)] for z in np.linspace(c.door[1] - .03, c.pedal_z + .17, 13)]
    return grid(rows, "car_carpet").flip().called("kick panel", True)


def lining(c):
    left = [kick(c), *door(c), *quarter(c), pillar(c.post_a[0], c.post_a[1], c.post_in, "car_plastic", "front pillar"), pillar(c.post_b[0], c.post_b[1], c.post_in, "car_plastic", "middle pillar", 10), pillar(c.post_c[0], c.post_c[1], c.post_in, "car_plastic", "rear pillar")]
    rear = getattr(c, "rear", True)
    whole = roof(c) + (shelf(c) if rear else []) + floor(c)
    if not rear and c.style == "city":
        whole.append(box((1.07, .039, .503), .018, "car_carpet").at(0, .641, -.866).called("load floor"))
    elif not rear:
        whole.append(box((1.61, 1.502, .034), .012, "car_lining").at(0, 1.275, .373).called("bulkhead"))
        for k in range(-3, 4):
            whole.append(box((.032, 1.36, .035), .01, "car_plastic").at(.20 * k, 1.275, .397).called("bulkhead"))
    return whole, left + belt(c) + (rear_belt(c) if rear else [])
