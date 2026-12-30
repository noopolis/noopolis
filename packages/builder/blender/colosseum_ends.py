"""What stands at the other balustrades of the Colosseum, after pieces found there and in other theatres: a dolphin that dives
along the slope with its tail in the air, a scroll with a leaf on its back, and the tendrils in the fields of the slabs."""
import math

import numpy as np

from stone_field import Field, curve, nearest, smooth


def crest_of(s, back, run, lo, hi):
    """A ragged fin along a line: rounded teeth that lean towards the tail."""
    def crest(x, f, z):
        g, h = np.broadcast_arrays(f[0], z[0])
        q = np.hypot(g[..., None] - back[:, 0], h[..., None] - back[:, 1])
        i = q.argmin(-1)
        t, near = run[i] / run[-1], np.take_along_axis(q, i[..., None], -1)[..., 0]
        tooth = np.clip(1 - ((run[i] / .066) % 1 - .30) ** 2 / .42, 0, 1)
        high = (.022 + .050 * tooth) * smooth(.0, .14, t) * smooth(1.0, .84, t)
        ribs = .0028 * np.cos(run[i] / .0165 * 2 * math.pi) * smooth(.004, .02, near)
        return np.maximum(near - high, x[:, 0, 0][:, None, None] - .013 - .013 * smooth(.06, 0, near) - ribs) * .8
    s.put(crest, (0, *lo), (.04, *hi), .008)


def dolphin(voxel):
    s = Field(.20, (-.48, .48), (0, 1.14), voxel)
    # Waves carry it: rollers that curl over, cut straight across the block.
    s.box(.17, (-.46, .46), (0, .07))
    f, z = np.meshgrid(s.f, s.z, indexing="ij")
    sea = np.minimum(z - .10 - .022 * np.sin((f + .1) * 2 * math.pi / .22), np.maximum(np.abs(f) - .45, z - .13))
    sea = np.maximum(sea, np.abs(f) - .45)
    groove = np.full(f.shape, 9.0)
    for m in (-.35, -.13, .09, .31):
        curl = spiral((m, .150), .052, .012, 1.35, math.radians(200), -1, 26)
        d, _, _ = nearest(curl, f, z)
        sea, groove = np.minimum(sea, np.minimum(np.hypot(f - m, z - .150) - .050, nearest(np.array([[m - .10, .095], [m - .052, .150]]), f, z)[0] - .02)), np.minimum(groove, d)

    def water(x, g, h):
        cut = s.plane(g, h)
        return np.maximum((x - .150 + (.010 * np.exp(-(groove[cut] / .008) ** 2) + .003 * np.cos((h[0] - g[0] * .4) * 2 * math.pi / .024))[None]) * .8, sea[cut][None])
    s.put(water, (0, -.46, .03), (.165, .46, .22), .004)
    # A great head, a back that arches, and a tail that swings up into the air.
    spine = curve([(0, .335, .235, .050), (0, .265, .262, .100), (0, .165, .318, .132), (0, .050, .405, .134), (0, -.055, .520, .114), (0, -.125, .650, .086), (0, -.145, .775, .062), (0, -.115, .880, .046), (0, -.075, .950, .036)], 7)
    s.chain(spine, .03, .90)
    s.egg((0, .240, .335), (.098, .092, .084), -30, .03)
    s.chain(curve([(0, .300, .262, .060), (0, .368, .236, .040), (0, .425, .232, .027), (0, .462, .246, .015)], 5), .012, 1.2)
    s.chain(curve([(0, .290, .205, .050), (0, .355, .186, .031), (0, .408, .186, .020), (0, .436, .196, .010)], 5), .010, 1.2)

    def mouth(x, f, z):
        line = .214 + .22 * np.clip(f - .40, 0, 1) + .35 * np.clip(.31 - f, 0, 1)
        return np.maximum(np.abs(z - line) - .0055 - .05 * np.clip(f - .33, 0, .07), np.maximum(.255 - f, f - .47))
    s.put(mouth, (0, .255, .17), (.12, .47, .27), .004, True)
    s.egg((.088, .272, .312), (.024, .028, .021), -20, .008, True)
    s.egg((.077, .272, .310), (.018, .019, .017), 0, .003)
    s.carve(lambda x, f, z: .0026 * np.exp(-((np.hypot(f - .272, z - .310) - .0215) / .003) ** 2) * (x > .05), (.05, .24, .28), (.11, .31, .345))
    s.chain(curve([(.070, .322, .325, .008), (.092, .288, .344, .015), (.098, .240, .338, .013), (.106, .200, .306, .006)], 5), .006)
    # A fin at each side like a leaf, and the fluke in two lobes that part.
    s.chain(curve([(.108, .170, .285, .036), (.150, .110, .250, .040), (.170, .030, .240, .030), (.176, -.045, .262, .008)], 6), .012, .55)
    line = spine[:, 1:3]
    way = np.gradient(line, axis=0)
    way /= np.linalg.norm(way, axis=1)[:, None]
    over = line + np.stack([way[:, 1], -way[:, 0]], 1) * spine[:, 3:] * .90
    over = over[(line[:, 1] > .40) & (line[:, 1] < .86)]
    crest_of(s, over, np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(over, axis=0), axis=1))]), (-.14, .36), (.26, .92))
    for lobe in ([(0, -.080, .940, .040), (.050, -.085, .985, .042), (.105, -.120, 1.020, .034), (.150, -.175, 1.045, .013)], [(0, -.070, .945, .036), (.045, -.020, .985, .036), (.092, .030, 1.000, .027), (.130, .085, .995, .010)]):
        s.chain(curve(lobe, 6), .014, 1)
    s.carve(lambda x, f, z: -.0036 * smooth(.2, .9, np.sin((z - .3 * f - .9 * x) * 2 * np.pi / .024)) * smooth(.030, .055, x), (0, -.22, .95), (.18, .12, 1.09))
    s.carve(lambda x, f, z: -.0034 * smooth(.2, .9, np.sin((f + 1.6 * z) * 2 * np.pi / .022)) * smooth(.125, .14, x), (.12, -.08, .20), (.2, .17, .33))
    # The line between back and belly, and the folds of the belly below it.
    side = curve([(.225, .238), (.140, .292), (.040, .385), (-.055, .510), (-.120, .650), (-.140, .775), (-.112, .880)], 12)
    s.groove(side, .0055, .0070, (.03, -.20, .18), (.2, .25, .90), .02)
    s.groove(side + np.array([-.018, -.020]), .0034, .0050, (.03, -.22, .16), (.2, .23, .89), .02)

    def folds(x, f, z):
        g, h = np.broadcast_arrays(f[0], z[0])
        d, run, _ = nearest(side + np.array([-.018, -.020]), g, h)
        under = (g + h) < np.interp(h, side[:, 1], side[:, 0] + side[:, 1]) - .045
        return (-.0040 * smooth(.3, .95, np.cos(run / .034 * 2 * np.pi)) * smooth(.012, .03, d) * under * smooth(.03, .10, run) * smooth(.80, .62, run))[None] * (x > -1)
    s.carve(folds, (0, -.25, .18), (.15, .22, .85))
    return s


def spiral(middle, r0, r1, turns, start, hand, n=26):
    """A line that winds from radius r0 in to r1."""
    t = np.linspace(0, 1, int(n * turns) + 1)
    r, a = r0 * (r1 / r0) ** t, start + hand * 2 * math.pi * turns * t
    return np.stack([middle[0] + r * np.cos(a), middle[1] + r * np.sin(a)], 1)


def scroll(voxel):
    """A console: a large roll at the foot, a small one at its head, a leaf on its back, a flower in each eye."""
    s = Field(.17, (-.48, .48), (0, 1.10), voxel)
    s.box(.165, (-.46, .46), (0, .06))
    low, high = (.165, .315), (-.235, .855)
    big, small = spiral(low, .245, .030, 2.4, math.radians(148), -1), spiral(high, .165, .022, 2.2, math.radians(-10), 1)
    band = np.concatenate([big[::-1], curve([big[0], (-.105, .540), (-.125, .660), small[0]], 10)[1:-1], small])
    f, z = np.meshgrid(s.f, s.z, indexing="ij")
    q, run, _ = nearest(band, f, z)
    r_low, r_high = np.hypot(f - low[0], z - low[1]), np.hypot(f - high[0], z - high[1])
    disc = np.minimum(np.minimum(r_low - .25, r_high - .168), nearest(curve([low, (-.02, .50), (-.10, .66), high], 10), f, z)[0] - .11)
    # A sweep like the foot of a column joins it to its plinth and to the slab behind.
    foot = np.maximum(np.maximum(z - .085 - .52 * np.clip((f + .44) / .36, 0, 1) ** 2.4, np.abs(f + .16) - .28), .04 - z)
    disc = np.minimum(disc, foot)

    def body(x, g, h):
        cut = s.plane(g, h)
        rise = .018 * np.clip(1 - (q[cut] / .024) ** 2, 0, 1) ** .5
        dish = .012 * smooth(.02, .06, q[cut])
        return np.maximum((x - (.112 + rise - dish)[None]) * .8, disc[cut][None])
    s.put(body, (0, -.46, .05), (.16, .46, 1.06), .008)
    for (a, b), r in ((low, .034), (high, .026)):
        s.egg((.118, a, b), (.030, r, r), 0, .004)
        s.carve(lambda x, g, h, a=a, b=b, r=r: .0035 * np.cos(6 * np.arctan2(h - b, g - a)) * smooth(r * 1.1, r * .7, np.hypot(g - a, h - b)) * (x > .11), (.10, a - r, b - r), (.17, a + r, b + r))
    # The leaf that covers the back of the roll: ribs that part from the middle, its edge in lobes.
    spine = np.concatenate([spiral(low, .262, .262, .43, math.radians(-62), 1, 60), curve([(.140, .578), (.052, .632), (.014, .705), (-.018, .770), (-.006, .824), (.034, .842), (.052, .816)], 8)[2:]])
    d, t, _ = nearest(spine, f, z)
    t = t / t.max()
    lobes = .100 * (1 - .55 * t ** 2) * (.78 + .22 * np.abs(np.sin(np.pi * t * 7)) ** .7) * smooth(1.02, .9, t)

    def leaf(x, g, h):
        cut = s.plane(g, h)
        ribs = .0045 * np.cos(2 * np.pi * (t[cut][None] * 7 - x * 7)) + .006 * np.exp(-(x / .010) ** 2)
        return np.maximum((d[cut][None] - .016 - ribs) * .8, x - lobes[cut][None])
    s.put(leaf, (0, -.12, .05), (.11, .46, .92), .006)
    return s


LONG, HIGH = 1.30, .42


def tendrils(step):
    """Heights over the field of a slab, LONG by HIGH metres: a stem in waves; from each wave a branch winds round a flower."""
    x, y = np.meshgrid(np.arange(0, LONG + step / 2, step), np.arange(0, HIGH + step / 2, step), indexing="ij")
    out, wave, middle_y, swing = np.zeros(x.shape), LONG / 2, HIGH / 2, .104

    def stem(line, r0, r1):
        q, run, _ = nearest(line, x, y)
        r = r0 + (r1 - r0) * run / run.max()
        shape = np.sqrt(np.clip(r * r - q * q, 0, 1)) * 1.25 - .0030 * np.exp(-((q - r * .42) / .0016) ** 2)
        np.maximum(out, np.where(q < r, shape, 0), out=out)

    def leaf(root, turn, long, wide, bend):
        """An acanthus leaf: three lobes on each side with a drilled eye between them, a ribbed middle, a tip that turns."""
        u, v = (x - root[0]) * math.cos(turn) + (y - root[1]) * math.sin(turn), (y - root[1]) * math.cos(turn) - (x - root[0]) * math.sin(turn)
        v = v - bend * u * np.abs(u) / long
        t, side = np.clip(u / long, 0, 1), np.abs(v)
        slant = np.clip((u - side * .75) / long, 0, 1)
        lobe = np.abs(np.sin(np.pi * np.clip(slant * 3.6 + .12, 0, 3.72)))
        half = wide * np.sin(np.pi * np.clip(t * .90 + .08, 0, 1)) ** .7 * (.50 + .50 * lobe ** .55)
        inside = (u > -.004) & (u < long) & (side < half)
        dome = np.sqrt(np.clip(1 - (side / np.maximum(half, 1e-4)) ** 2, 0, 1))
        shape = (.007 + .012 * t) * (.45 + .55 * dome) * (.62 + .38 * lobe) + .004 * np.exp(-(side / .0030) ** 2) - .003 * np.exp(-((lobe - .10) / .12) ** 2) * smooth(.15, .4, side / wide)
        out[inside] = np.maximum(out, shape)[inside]

    def outward(line, t, side, lean):
        """A point of a line and a way that leaves it to its left (1) or right (-1)."""
        i = min(int(t * (len(line) - 1)), len(line) - 2)
        way = line[i + 1] - line[i]
        return line[i], math.atan2(way[1], way[0]) + side * math.radians(lean)
    main = np.array([(t, middle_y + swing * math.sin(2 * math.pi * t / wave)) for t in np.linspace(-.02, LONG + .02, 120)])
    for k in range(4):
        up = 1 if k % 2 == 0 else -1
        middle = np.array((wave * (k / 2 + .25), middle_y - up * .032))
        branch = spiral(middle, .134, .046, 1.12, up * math.radians(42), -up, 40)
        # Leaves first: the stems lie over their roots.
        for t, long, wide, lean in ((.10, .105, .034, 48), (.27, .080, .028, 55), (.46, .066, .025, 60)):
            root, turn = outward(branch, t, up, lean)
            leaf(root, turn, long, wide, -up * .35)
        for t, side, long in ((.02, up, .095), (.155, up, .085)):
            root, turn = outward(main, (.02 + wave * (k / 2 + t)) / (LONG + .04), side, 42)
            leaf(root, turn, long, .030, -up * .30)
        root, turn = outward(branch, .80, -up, 40)
        leaf(root, turn, .040, .016, up * .3)
        stem(branch, .0105, .0060)
        for ring, (count, far, size) in enumerate(((7, .0235, .0165), (5, .0110, .0105))):
            for i in range(count):
                a = i * 2 * math.pi / count + .3 + ring * .5
                u, v = x - middle[0] - far * math.cos(a), y - middle[1] - far * math.sin(a)
                q = ((u * math.cos(a) + v * math.sin(a)) / size) ** 2 + ((v * math.cos(a) - u * math.sin(a)) / (size * .72)) ** 2
                np.maximum(out, (.015 + .005 * ring) * np.sqrt(np.clip(1 - q, 0, 1)) * (.75 + .25 * q), out=out)
        np.maximum(out, .023 * np.sqrt(np.clip(1 - ((x - middle[0]) ** 2 + (y - middle[1]) ** 2) / .0065 ** 2, 0, 1)), out=out)
    stem(main, .0118, .0118)
    return x, y, np.clip(out, 0, .03) * smooth(0, .012, np.minimum(np.minimum(x, LONG - x), np.minimum(y, HIGH - y)))
