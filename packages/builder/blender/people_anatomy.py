"""Fit the authored garment loops to the reduced MakeHuman sections in bind space."""
from math import cos, sin
from people_sections import ARMS, LEGS, MAN, WOMAN
from people_tailoring import mound


def section(table, y):
    if y <= table[0][0]:
        return table[0][1:]
    for (lo, a, b), (hi, c, d) in zip(table, table[1:]):
        if y <= hi:
            t = (y - lo) / (hi - lo)
            return a + t * (c - a), b + t * (d - b)
    return table[-1][1:]


def trunk(kind, y, depth, width, fabric=0):
    # Feather the measurement into the existing waistband and armholes.
    if kind == "child" or not .465 < y < .728:
        return depth, width
    wide, deep = section(WOMAN if kind == "woman" else MAN, y)
    blend = min(1, (y - .465) / .064, (.728 - y) / .06)
    return (depth + blend * (deep + fabric - depth) * .74,
            width + blend * (wide + fabric - width) * .85)


def contour(x, y, z, c):
    # Sternum, lumbar arch, scapulae and the groove along the spine.
    side = abs(z)
    front = .006 * mound(side, .046, .032) * mound(y, .682, .037)
    front -= .005 * mound(side, 0, .016) * mound(y, .69, .04)
    back = .006 * mound(y, .556, .065) - .004 * mound(y, .702, .068)
    back += (.005 * mound(side, 0, .012) - .006 * mound(side, .05, .027)) * mound(y, .704, .058)
    return x + max(0, c) * front + max(0, -c) * back


def arm_section(y, allowance=0):
    d, w = section(ARMS, y)
    # Elbow ridge, epicondyles, brachioradialis and biceps.
    taper = mound(y, .58, .019)
    bulge = mound(y, .526, .026)
    return (d + allowance + .003 * bulge - .004 * taper + .003 * mound(y, .644, .028),
            w + allowance + .002 * bulge - .003 * taper + .002 * mound(y, .645, .03))


def leg_section(y):
    d, w = section(LEGS, y)
    pit = mound(y, .223, .018)
    return (d - .003 * pit + .002 * mound(y, .334, .035),
            w - .004 * pit - .002 * mound(y, .253, .03) - .002 * mound(y, .176, .035))


def leg_point(x, y, z, a, side):
    c, s = cos(a), side * sin(a)
    # The medial calf sits higher. The tibial edge leads into the ankle.
    x += .004 * max(0, c) * mound(y, .24, .013)
    x -= .002 * max(0, -c) * mound(y, .175 - .011 * s, .031)
    x += .003 * mound(s, -.1, .32) * max(0, c) * mound(y, .137, .061)
    z += side * (.003 * mound(y, .313, .04) - .002 * mound(y, .244, .015))
    z += side * s * (.002 * mound(y, .068 - .004 * s, .009) + .003 * mound(y, .278 + .016 * s, .025))
    return x, z
