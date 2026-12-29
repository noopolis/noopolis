"""Finish the measured sheets. Only the exterior survives from the distance file. In particular its wheel inserts,
flat cabin and false window backs cannot remain behind a clear pane."""
import numpy as np

from car_mesh import tube


def shell(c, parts, pieces, pick):
    out = []
    for key in ("car_trim", "car_chrome", "car_rim", "car_paint"):
        if key not in parts:
            continue
        m = parts[key]
        kinds, keep = pieces(m), np.ones(len(m.f), bool)
        for k in np.unique(kinds):
            rows = kinds == k
            p = m.v[m.f[rows]].reshape(-1, 3)
            x, y, z = p.T
            # The pulls sit over the two pressed finger bowls. Their feet turn back into the door skin.
            if c.style == "crossover" and key == "car_chrome" and .20 < np.ptp(z) < .30 and y.min() > .91 and y.max() < 1.10:
                at = np.unique(m.f[rows])
                centre = (p.min(0) + p.max(0)) * .5
                q = (m.v[at] - centre) * [.79, .79, .69]
                q[:, 0] -= np.sign(centre[0]) * (-.001 + .010 * (q[:, 2] / .095) ** 4)
                m.v[at] = q + centre
                m.part[rows] = "car_paint"
            # Loose inserts, down to bolts. The wheel arches themselves extend outside this cylinder.
            if any(np.abs(x).min() > hub - .22 and np.hypot(y - c.tyre_r, z - at).max() < c.tyre_r + .018 for hub, at in (c.hub_front, c.hub_rear)):
                keep[rows] = False
            if key == "car_rim" and z.max() < c.screen[2] and z.min() > c.quarter[0] and y.max() < c.belt[-1][1] + .025:
                keep[rows] = False
            if c.style == "delivery" and key == "car_trim" and z.max() < .53 and y.min() > .51 and np.ptp(z) > 2.4:
                keep[rows] = False
            if c.style == "city" and key == "car_trim" and y.max() < .46 and z.max() < -.56:
                keep[rows] = False
            if key != "car_paint" and np.abs(x).max() < c.wall - .045 and z.min() > c.quarter[0] and z.max() < c.screen[2] and y.max() < c.roof_mid[-1][1] - .015:
                keep[rows] = False
        # On cars with a separate clear lamp skin the old reflector occupies the new projector bowls.
        if key != "car_paint" and c.lens == "car_glass":
            for k in np.unique(kinds):
                rows = kinds == k
                x, y, z = m.v[m.f[rows]].reshape(-1, 3).T
                if z.min() > c.hub_front[1] and np.abs(x).min() > .33 and y.min() > c.tyre_r * 2 and y.max() < c.screen[1]:
                    keep[rows] = False
        # The undertray behind the carpet. Keep every edge that wraps up the outside of an arch.
        x, y, z = m.v.T
        if key == "car_trim":
            under = (abs(x) < c.wall) & (z > c.quarter[0]) & (z < c.pedal_z + .15) & (y < c.floor + .50)
            under &= (abs(x) < c.wall - .18) & (z > c.hub_rear[1] + c.tyre_r) & (z < c.hub_front[1] - c.tyre_r)
            y[under] = np.minimum(y[under], c.floor - .032)
            for hub, at in (c.hub_front, c.hub_rear):
                # Fold the wheel well up, leaving a finger of daylight between the liner and the rubber.
                r = np.hypot(y - c.tyre_r, z - at)
                inside = (r < c.tyre_r + .16) & (abs(x) < hub - .035)
                x[inside] = np.clip(x[inside], -hub + c.tyre_w / 2 + .04, hub - c.tyre_w / 2 - .04)
                arch = (r < c.tyre_r + .045) & (abs(x) > hub - c.tyre_w / 2 - .027)
                f = (c.tyre_r + .045) / np.maximum(r[arch], .001)
                y[arch] = (y[arch] - c.tyre_r) * f + c.tyre_r
                z[arch] = (z[arch] - at) * f + at
        if key == "car_paint" and c.style == "round":
            # The original floor pan is part of the outer sheet. Set its sides inside the rear arches.
            inside = (abs(x) < .68) & (y < .67) & (z < -.87)
            x[inside] = np.clip(x[inside], -.590, .590)
            floor = (abs(x) < .72) & (y < .276) & (abs(z) < 1.0)
            y[floor] = np.minimum(y[floor], .215)
            footwell = (abs(x) < .63) & (y < .69) & (z > .60)
            z[footwell] = np.maximum(.938, z[footwell])
        if key == "car_trim" and c.style == "city":
            # The old opaque lamp back closes the opening across the new reflector.
            a, h, d = m.v[m.f].mean(1).T
            keep &= ~((abs(a) > .317) & (abs(a) < .445) & (h > .704) & (h < .82) & (d > 1.074) & (d < 1.218))
            footwell = (abs(x) < .49) & (y < .71) & (z > .50)
            z[footwell] = np.maximum(.797, z[footwell])
        if keep.any():
            piece = pick(m, keep)
            if key == "car_paint":
                parts[key] = piece
            out.append(piece.called("body" if key == "car_paint" else "body trim", True))
    return out


def glazing(c, parts, pieces, pick):
    """The far files group some of the lamp and mirror glass with windows, some with lights."""
    windows, lenses, out = [], [], []
    for key in ("car_glass", "car_headlight"):
        m = parts[key]
        kinds = pieces(m)
        for k in np.unique(kinds):
            pane = pick(m, kinds == k)
            x, y, z = pane.v.T
            if z.min() > c.hub_front[1] - .04 and y.max() < c.screen[1]:
                if key == c.lens and np.ptp(x) > .195 and y.max() > c.tyre_r * 2:
                    pane.part[:] = "car_lens"
                    lenses.append(pane.called("lamp glass", True))
                elif key == "car_headlight" and c.lens == key:
                    out.append(pane.called("lamp box", True))
                continue
            if key == "car_headlight":
                continue
            if np.abs(x).min() > c.wall * 1.06 and np.ptp(z) < .24:
                pane.part[:] = "car_mirror"
                out.append(pane.called("body trim", True))
            elif np.ptp(y) > .18 and y.min() > c.floor + .51:
                pane.part[:] = "car_window"
                windows.append(pane.called("window", True))
    return windows, lenses, out


def rear_lights(c, tail, cut, pick):
    # The outer moulding and a recessed, stepped reflector. Its clear horizontal bands break up the red face.
    for a, b in c.tail_fields:
        tail = cut(cut(tail, a), b)
        y = tail.v[tail.f].mean(1)[:, 1]
        tail.part[(y >= a) & (y < b)] = "car_reverse"
    face = tail.copy()
    face.part[:] = "car_lens"
    face.v[:, 2] -= .002
    # Across the wrap round the wing the offset turns with the housing.
    side = np.clip((abs(tail.v[:, 0]) / (c.widen * c.body_half) - .55) * 2.4, 0, 1)
    tail.v[:, 0] *= 1 - .009 * side
    tail.v[:, 2] += .009 * (1 - side)
    return tail.called("tail lamp", True), face.called("tail lamp", True)


def wipers(windows, rise=0):
    """Trace each blade just off the screen, including the curve near the posts."""
    screens = [m for m in windows if m.v[:, 0].min() < -.20 and m.v[:, 0].max() > .20 and m.v[:, 2].mean() > 0]
    if not screens:
        raise ValueError("No front screen")
    screen = max(screens, key=lambda m: m.v[:, 2].max())
    a, b, d = (screen.v[screen.f[:, i]] for i in range(3))
    u, v = b - a, d - a
    cross = lambda x, y: x[:, 0] * y[:, 1] - x[:, 1] * y[:, 0]
    area = cross(u, v)
    width = screen.v[:, 0].max()
    base = screen.v[:, 1].min() + rise

    def on_glass(x, rise, off):
        y = base + rise
        w = (x, y, 0) - a
        inv = np.divide(1., area, where=abs(area) > 1e-8, out=np.zeros_like(area))
        p, q = cross(w, v) * inv, cross(u, w) * inv
        hits = (inv != 0) & (p >= -.002) & (q >= -.002) & (p + q <= 1.002)
        if not hits.any():
            return None
        return (x, y, (a[:, 2] + p * u[:, 2] + q * v[:, 2])[hits].max() + off)

    out = []
    for side in (-1, 1):
        blade = [point for t in np.linspace(-.11, .83, 17)
                 if (point := on_glass(t * side * width, .039 + .019 * t + side * .013, .013))]
        if len(blade) < 6:
            raise ValueError("Short wiper")
        arm = [on_glass(side * width * .19, .013, .026), blade[len(blade) // 2]]
        out.append(tube(blade, .005, "car_rubber", 6).called("wiper"))
        if arm[0]:
            out.append(tube(arm, .006, "car_trim", 6).called("wiper"))
    return out


def finish(c, parts, tools):
    pieces, pick, seams, cut, lamps = tools
    out = shell(c, parts, pieces, pick)
    windows, lenses, trim = glazing(c, parts, pieces, pick)
    out += trim + [seams(parts["car_paint"])]
    if c.style not in ("touring", "round"):
        out += wipers(windows, .034 if hasattr(c, "bonnet") else 0)
    for lens in lenses:
        out += lamps(c, lens)
    tail, face = rear_lights(c, parts["car_taillight"], cut, pick)
    out += [tail, *(parts[key].called("plate", True) for key in ("car_plate_yellow", "car_plate_blue"))]
    return out, [*windows, *lenses, face]
