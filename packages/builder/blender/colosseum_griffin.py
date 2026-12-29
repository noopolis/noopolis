"""The griffin at the foot of a balustrade, after the marble griffins found in the Colosseum: an eagle's head with a comb and a
beard, a wing whose long feathers lie under rows of short ones, ribs, sinews and claws."""
import math

import numpy as np

from stone_field import Field, curve, nearest, scales, smooth


def at(px, py):
    """From the drawing (900 to the metre, looking right) to forward and up."""
    f, z = (px - 745) / 900, .06 + (1000 - py) / 900
    return .04 + (f - .04) * (.78 if f < .04 else 1), .62 + (z - .62) * (1.24 if z > .62 else 1)


def line2(points, n=8):
    return curve([at(*p) for p in points], n)


def griffin(voxel):
    s = Field(.185, (-.48, .48), (0, 1.205), voxel)
    body(s)
    head(s)
    wing(s)
    skin(s)
    s.box(.18, (-.475, .475), (0, .06))
    return s


def body(s):
    s.chain(curve([(0, -.262, .315, .108), (0, -.19, .440, .120), (0, -.09, .520, .132), (0, .015, .580, .137), (0, .085, .600, .131)], 7), .03, .86)
    s.chain(curve([(0, .085, .640, .128), (0, .125, .730, .098), (0, .160, .820, .080), (0, .205, .895, .072)], 5), .03, .88)
    s.chain([(0, .13, .545, .085), (0, .10, .47, .06)], .04, .9)
    # Fore legs with their claws, then the hind ones.
    s.egg((.078, .095, .545), (.056, .085, .125), -20, .016)
    s.chain([(.080, .115, .545, .062), (.080, .178, .415, .046), (.080, .200, .375, .043), (.080, .255, .262, .034), (.080, .318, .140, .031), (.080, .345, .105, .034)], .02)
    s.egg((.080, .362, .094), (.043, .055, .032), -8, .015)
    for k, off in enumerate((-.034, -.0115, .0115, .034)):
        reach = .404 - .010 * (k in (0, 3))
        s.chain([(.080 + off, .362, .116, .012), (.080 + off * 1.12, reach, .101, .0148), (.080 + off * 1.16, reach + .015, .078, .0128)], .002)
        s.chain([(.080 + off * 1.1, reach + .020, .078, .006), (.080 + off * 1.1, reach + .032, .066, .003)], .004)
    s.egg((.092, -.245, .275), (.064, .128, .114), 12, .014)
    s.chain(curve([(.100, -.245, .280, .088), (.108, -.195, .297, .070), (.112, -.150, .306, .050)], 6), .02, .85)
    s.chain([(.114, -.148, .300, .046), (.116, -.215, .215, .034), (.118, -.318, .112, .025)], .014)
    s.chain([(.118, -.322, .100, .026), (.118, -.225, .085, .026)], .012)
    s.egg((.118, -.212, .083), (.039, .048, .027), 0, .012)
    for k, off in enumerate((-.030, -.010, .010, .030)):
        reach = -.172 - .008 * (k in (0, 3))
        s.chain([(.118 + off, reach - .034, .100, .011), (.118 + off * 1.1, reach, .090, .0130), (.118 + off * 1.14, reach + .012, .074, .0115)], .002)
        s.chain([(.118 + off * 1.1, reach + .016, .073, .0055), (.118 + off * 1.1, reach + .027, .064, .003)], .004)
    s.chain(curve([(0, -.335, .22, .030), (0, -.380, .135, .024), (0, -.415, .105, .021), (0, -.440, .150, .019), (0, -.430, .230, .018), (0, -.418, .300, .018), (0, -.430, .360, .019)], 6), .012)
    s.chain(curve([(0, -.430, .350, .019), (0, -.436, .395, .029), (0, -.428, .440, .022), (0, -.412, .475, .006)], 5), .008)


def head(s):
    s.egg((0, .232, .922), (.062, .082, .076), -6, .02)
    s.egg((.030, .262, .905), (.034, .055, .042), -10, .015)
    s.chain(curve([(0, .285, .925, .040), (0, .335, .925, .034), (0, .378, .900, .024), (0, .397, .862, .012), (0, .394, .832, .004)], 6), .012, .82)
    s.chain(curve([(0, .265, .872, .034), (0, .315, .866, .021), (0, .346, .859, .012), (0, .364, .857, .004)], 5), .008, .85)

    def mouth(x, f, z):
        line = .881 + .10 * (f - .30) - 2.2 * (f - .335) ** 2 * (f > .335)
        return np.maximum(np.abs(z - line) - .0045 - .03 * np.clip(f - .30, 0, .06), np.maximum(.268 - f, f - .374))
    s.put(mouth, (0, .268, .84), (.05, .374, .90), .004, True)
    s.chain([(.046, .205, .962, .012), (.052, .258, .955, .0145), (.041, .306, .932, .008)], .006)
    s.egg((.060, .268, .928), (.020, .022, .015), -12, .006, True)
    s.egg((.045, .268, .927), (.0135, .0135, .0125), 0, .002)
    s.carve(lambda x, f, z: .0022 * np.exp(-((np.hypot(f - .268, z - .927) - .0150) / .0022) ** 2) * (x > .03), (.03, .24, .90), (.08, .30, .955))
    s.egg((.018, .352, .915), (.006, .010, .005), -20, .003, True)
    s.chain([(.050, .188, .945, .022), (.062, .158, .965, .017), (.066, .128, .982, .005)], .008)
    s.chain([(.070, .186, .948, .010), (.078, .158, .966, .008), (.078, .140, .976, .003)], .004, 1, True)
    for x, w in ((0, .012), (.014, .010)):
        s.chain([(x, .262 + .012 * math.sin(4.2 * t + x * 60) + .010 * t, .862 - .155 * t, w * (1 - .75 * t ** 2)) for t in np.linspace(0, 1, 14)], .004)
    neck = curve([(.255, .990), (.190, .985), (.125, .920), (.080, .840), (.040, .765), (-.010, .700)], 12)
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(neck, axis=0), axis=1))])

    def comb(x, f, z):
        g, h = np.broadcast_arrays(f[0], z[0])
        q = np.hypot(g[..., None] - neck[:, 0], h[..., None] - neck[:, 1])
        i = q.argmin(-1)
        tooth = np.abs(np.sin(np.pi * run[i] / .034)) ** .6
        r = np.take_along_axis(q, i[..., None], -1)[..., 0] - .013 - .011 * tooth * smooth(0, .05, run[i]) * smooth(run[-1], run[-1] - .05, run[i])
        return np.maximum(r[None], x - .013 + .003 * (1 - tooth)[None])
    s.put(comb, (0, -.04, .67), (.02, .28, 1.0), .008)


def feather(relief, f, z, root, way, long, wide, low, high):
    """Lays one short feather over what is there: round at its tip, raised there, with a shaft and slanted cuts beside it."""
    u, v = (f - root[0]) * way[0] + (z - root[1]) * way[1], (z - root[1]) * way[0] - (f - root[0]) * way[1]
    t = u / long
    half = wide * np.where(t < .55, .82 + .18 * smooth(-.1, .5, t), np.sqrt(np.clip(1 - ((t - .55) / .45) ** 2, 0, 1)))
    inside = (t > -.15) & (t < 1) & (np.abs(v) < half)
    edge = np.clip((half - np.abs(v)) / .006, 0, 1)
    shape = (low + (high - low) * np.clip(t, 0, 1) ** 1.2) * np.sqrt(np.clip(edge, .12, 1)) + .0017 * np.exp(-(v / .0026) ** 2)
    shape -= .0014 * np.exp(-(((u - np.abs(v) * .8) / .0105) % 1 - .5) ** 2 / .02) * (np.abs(v) > .004) * edge
    relief[inside] = shape[inside]


def wing(s):
    lead = line2([(735, 560), (805, 480), (765, 400), (745, 330), (790, 235), (842, 160), (815, 95), (740, 72), (650, 88), (575, 130), (535, 180)])
    rim = np.concatenate([lead, line2([(420, 320), (300, 450), (188, 575)])[4:], line2([(215, 612), (255, 634), (315, 628), (372, 606)]), line2([(470, 495), (560, 415), (612, 392), (640, 440), (650, 485), (690, 540)])])
    f, z = np.meshgrid(s.f, s.z, indexing="ij")
    edge, _, inside = nearest(rim, f, z, True)
    outline = np.where(inside, -edge, edge)
    q, run, _ = nearest(lead, f, z)
    a, b, c, e = (np.array(at(*p)) for p in ((535, 165), (640, 395), (188, 575), (372, 608)))

    def off(p, r):
        n = np.array((-(r - p)[1], (r - p)[0])) / np.linalg.norm(r - p)
        return (f - p[0]) * n[0] + (z - p[1]) * n[1]
    da, db = off(a, c), -off(b, e)
    across, way = np.clip(da / (da + db + 1e-6), 0, .9999), (c - a) / np.linalg.norm(c - a)
    along, full, n = (f - a[0]) * way[0] + (z - a[1]) * way[1], np.linalg.norm(c - a), 5
    # Five long feathers, each with a shaft, slanted cuts and a groove to the next.
    part = across * n - np.floor(across * n)
    mid = np.abs(part - .5)
    relief = .0115 * (1 - part) + .0030 * np.exp(-(mid / .07) ** 2) - .0065 * np.exp(-((.5 - mid) / .085) ** 2)
    relief -= .0019 * np.exp(-(((along + .011 * np.floor(across * n) - mid * .055) / .028) % 1 - .5) ** 2 / .010) * smooth(.06, .14, mid)
    # Three rows of short feathers from the front edge back, the lowest laid first; each points where the wing does.
    steps = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(lead, axis=0), axis=1))])
    inner = np.array(at(600, 300))
    for row, (back, long, wide, count, low, high) in enumerate(((.098, .105, .0290, 13, .0060, .0145), (.054, .092, .0270, 16, .0080, .0165), (.012, .078, .0245, 20, .0100, .0185))):
        for i in range(count):
            t = (i + (.5 if row % 2 else .1)) / count * steps[-1] * (.80 if row == 0 else .93) + .02
            p = np.array([np.interp(t, steps, lead[:, k]) for k in (0, 1)])
            aim = inner - p
            aim /= np.linalg.norm(aim) + 1e-9
            root = p + aim * back
            turn = aim * .45 + way * (1.05 if row == 0 else .85)
            feather(relief, f, z, root, turn / np.linalg.norm(turn), long, wide, low, high)
    cord = .015 * np.sqrt(np.clip(1 - (q / .017) ** 2, 0, 1)) + .0014 * np.sin(2 * np.pi * (run / .020 + q * 20))
    relief = np.where(q < .017, np.maximum(cord + .004, relief * smooth(.004, .017, q)), relief)
    tip = full * (1.0 - .10 * np.abs(2 * part - 1) ** 2.2 - .05 * across)
    outline = np.where((along > full * .7) & (da > 0) & (db > 0), np.maximum(outline, (along - tip) * .8), outline)
    core = np.minimum(.010 + .010 * smooth(.45, 0, np.hypot(f - .03, z - .60)), .002 + np.clip(-outline, 0, 1) * .8)
    relief = relief * np.sqrt(np.clip(-outline / .014, 0, 1))
    lean = .084 + .046 * np.sin(np.pi * np.clip((z - .62) / .75, 0, 1)) + .030 * smooth(0, -.42, f) * smooth(1.1, .8, z)

    def shape(x, g, h):
        cut = s.plane(g, h)
        w = np.abs(x - lean[cut][None])
        return np.maximum((w - core[cut][None] - relief[cut][None]) * .75, outline[cut][None])
    s.put(shape, (.05, -.47, .50), (.165, .16, 1.2), .006)


def skin(s):
    """Feathers on neck and breast, ribs, tufts on the legs, and the lines of shoulder, sinew and haunch."""
    def plumage(x, f, z):
        axis = np.interp(z, [.50, .64, .73, .82, .90], [.05, .085, .125, .160, .205])
        t, side = scales(np.arctan2(x, f - axis) / .36, -(z * .92 - (f - axis) * .35) / .036, .5)
        mask = smooth(.565, .60, z) * smooth(.895, .865, z + .25 * (f - .2)) * smooth(-.02, .03, f - axis + .10 + .10 * smooth(.62, .56, z)) * (x < .11)
        return mask * (.0052 * t ** 1.4 - .0025 * np.exp(-((.5 - np.abs(side)) / .07) ** 2) + .001 * np.exp(-(side / .08) ** 2))
    s.carve(plumage, (0, .02, .54), (.12, .30, .93))
    s.carve(lambda x, f, z: -.0035 * smooth(.35, .75, np.sin((f + .45 * z) * 2 * np.pi / .046)) * smooth(-.20, -.15, f) * smooth(.06, .01, f) * smooth(.36, .41, z) * smooth(.52, .47, z) * smooth(.05, .08, x), (.04, -.2, .36), (.125, .06, .52))
    s.carve(lambda x, f, z: .0032 * np.sin((z + .5 * f) * 2 * np.pi / .017) * smooth(.028, .044, np.interp(z, [.14, .262, .415, .52], [.318, .255, .178, .12]) - f) * smooth(.17, .22, z) * smooth(.50, .44, z), (.03, .05, .16), (.13, .32, .5))
    s.carve(lambda x, f, z: .0030 * np.sin((f - .35 * z) * 2 * np.pi / .018) * smooth(.235, .20, z) * smooth(.150, .17, z) * smooth(.12, .135, x), (.08, -.36, .15), (.17, -.16, .24))
    s.carve(lambda x, f, z: .003 * np.sin((z - .8 * f + 3 * x) * 2 * np.pi / .016) * smooth(.37, .39, z), (0, -.48, .36), (.04, -.41, .48))
    s.groove([(.030, .655), (.115, .665), (.160, .610), (.165, .545)], .005, .009, (.07, 0, .5), (.2, .2, .7))
    s.groove([(.185, .440), (.232, .330), (.285, .215), (.318, .160)], .0045, .0065, (.07, .15, .14), (.2, .35, .46))
    s.groove([(-.290, .400), (-.210, .405), (-.130, .355), (-.095, .300), (-.120, .245)], .0045, .009, (.07, -.32, .2), (.2, -.05, .45))
