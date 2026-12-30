"""Cut a pleated tunic around the posed trunk, hang the mantle across it and gather the sleeves at each elbow."""
import math
import numpy as np


def drape(add, rows):
    points = np.vstack(rows)
    width = len(rows[0])
    faces = []
    for row in range(len(rows) - 1):
        for i in range(width):
            a, b = width * row + i, width * row + (i + 1) % width
            faces.extend(((a, b, b + width), (a, b + width, a + width)))
    last = len(points) - width
    for i in range(1, width - 1):
        faces.extend(((0, i + 1, i), (last, last + i, last + i + 1)))
    add(points, faces)


def robe(add, kind, bones):
    seated = kind == "seated"
    arts = kind in ("lyre", "drama", "tablet", "scroll")
    way = -1 if kind in ("reader", "book", "reaching") else 1
    # Hem, calf, knee, belt, rib cage, shoulder and neck. The cloth lies outside the underlying skin.
    pattern = np.array([
        (.013, .122, .142), (.031, .128, .148), (.106, .119, .137), (.275, .105, .122),
        (.433, .106, .119), (.52, .085, .092), (.54, .091, .105), (.65, .108, .117),
        (.736, .087, .155), (.768, .069, .131), (.79, .054, .061)])
    a = np.arange(136) * math.tau / 136
    c, s = np.cos(a), np.sin(a)
    rows = []
    for h in np.linspace(pattern[0, 0], pattern[-1, 0], 146):
        if kind in ("rider", "harp") and h < .39:
            continue
        depth, wide = (np.interp(h, pattern[:, 0], col) for col in pattern.T[1:])
        hem = np.clip((.52 - h) * 9, 0, 1)
        slope = a + .17 * np.cos(7 * h + 2 * a) + .08 * way * h
        folds = .012 * np.sin(12 * slope) + .005 * np.sin(25 * slope + 4 * h) + .003 * np.sin(38 * slope)
        fall = h + .067 * s * way + .069 * s * s + .024 * np.cos(a + h * 9)
        sash = .009 * np.cos(114 * fall) + .004 * np.sin(224 * fall)
        tuck = .018 * np.exp(-((fall - .677) / .013) ** 2)
        r = (hem * folds + (1 - hem) * (sash + tuck + .004 * np.sin(8 * slope)))
        if arts or kind == "poet":
            # Broad diagonal folds hang between the shoulder and the opposite waist.
            fall = h + .14 * s + .074 * s * s + .032 * np.sin(2 * a + 8 * h)
            ridge = .013 * np.cos(83 * fall) + .0045 * np.cos(151 * fall - 1.8 * s)
            relief = .009 * np.sin(12 * slope + 11 * h) + .005 * np.sin(27 * slope + h * 5)
            r = hem * folds + (1 - hem) * (.59 * ridge + .64 * relief)
        r += .008 * np.exp(-((h - .025) / .006) ** 2)
        centre = .018 + .035 * hem * (1 - s) * .5
        row = np.column_stack((centre + c * (depth + r), h + .011 * np.sin(slope * 3) * hem, s * (wide + r)))
        blend = np.clip((h - .48) * 4.2, 0, 1)
        row += blend * (np.column_stack((row, np.ones(len(row)))) @ bones[2].T - row)
        if seated and h < .47:
            # Follow the thighs to the knees, then let the hem fall vertically in front of the shins.
            angle = np.clip((h - .16) / .135, 0, 1) * 1.41
            x = row[:, 0] - .02
            row[:, 0] = np.interp(h, [.01, .18, .24, .45, .47], [.18, .20, .215, .02, .015]) + x * np.cos(angle)
            row[:, 1] = np.interp(h, [.01, .18, .24, .45, .47], [.038, .184, .27, .45, .47]) + x * np.sin(angle)
        if arts and h < .52:
            # From the ankles over the knees to the hollow at the waist. Gather one side of the hem.
            x = row[:, 0] - centre
            angle = np.interp(h, [.012, .21, .29, .41, .52], [0., .16, 1.28, 1.43, 0.])
            row[:, 0] = np.interp(h, [.012, .22, .30, .45, .52], [.198, .199, .188, .04, .018]) + x * np.cos(angle)
            row[:, 1] = np.interp(h, [.012, .15, .26, .38, .45, .52], [.184, .321, .432, .447, .458, .52]) + x * np.sin(angle)
            row[:, 1] += .043 * np.clip(1 - h * 5, 0, 1) * (s + .45 * np.cos(3 * slope) + 1.)
            row[:, 2] *= 1 + .22 * np.clip((.46 - h) * 6., 0, 1)
        if kind == "poet" and h < .735:
            # A fold of the cloak caught at the breast, across the left leg, exposing the right boot.
            drop = np.clip((.66 - h) * 3.8, 0, 1)
            row[:, 1] += drop * np.maximum(.0, .23 * s + .12 * c) * (.79 - h)
            row[:, 0] -= drop * (.008 + .042 * s)
            row[:, 2] -= drop * .017
            row[:, 0] += .017 * np.cos(slope * 6 + h * 12) * np.clip(c, 0, 1)
        rows.append(row[::-1])
    drape(add, rows)


def sleeves(add, paths):
    a = np.arange(56) * math.tau / 56
    for path in paths:
        for i in range(2):
            start, end = map(np.array, path[i:i + 2])
            delta = end - start
            axis = delta / np.linalg.norm(delta)
            u = np.cross(axis, [0, 0, 1])
            u /= np.linalg.norm(u)
            v = np.cross(axis, u)
            rows = []
            for t in np.linspace(-.11, 1.06 if not i else .86, 34):
                r = (.040 if i else .052) - .01 * t
                gather = .003 * np.cos(21 * t + 2 * np.sin(a)) + .003 * np.sin(7 * a + t * 1.4)
                p = (np.outer(np.cos(a), u) + np.outer(np.sin(a), v)) * (r + gather)[:, None]
                p[:, 1] -= .016 * (1 - np.cos(a))
                rows.append(p + start + delta * t)
            drape(add, rows)


def pages(add, paths):
    centre = np.mean([tuple(p[2]) for p in paths], axis=0) + np.array((.017, .041, 0))
    for way in (-1, 1):
        rows = []
        for v in np.linspace(-.061, .061, 10):
            t = np.linspace(0, .107, 16)
            x = .015 * np.sin(30 * t) + .17 * t
            points = np.column_stack((np.r_[x, x[::-1] + .022], np.full(32, v), way * np.r_[t, t[::-1]]))
            rows.append(points + centre + [-v * .72, 0, 0])
        drape(add, rows)
