"""Grow the skeleton of a street tree and place its twigs. Metres, y up, trunk at the origin.
Space colonization (Runions 2007): boughs grow toward clumps of free light inside the crown's outline."""
import numpy as np
from scipy.spatial import cKDTree

# shape: the outline's sine from its foot to its top, its power, and where along the crown it is widest (below 1: lower).
# forks: how many places on the bole carry limbs. twig: metres a picture shows, leaf length, metres between two leaves.
ELM = dict(height=15., reach=6.0, low=3.3, bare=3.7, top=6.6, clumps=92, bole=.27, card=(.56, .86), cards=2050, droop=.35, shape=(.17, .8, .62, 1.), forks=6, rise=(.55, .06), pipe=.45, seeds=(3, 11, 27),
           twig=dict(metres=.64, leaf=.07, gap=(.03, .0185), full=1.), scan="LeafSet014", bark="Bark001")
# A lime keeps its leader nearly to the top and hangs many slim boughs on it: a dense egg.
LINDEN = dict(height=15., reach=4.55, low=3., bare=3.3, top=7.6, clumps=118, bole=.22, card=(.44, .7), cards=2700, droop=.6, shape=(.2, .79, .8, .78), forks=8, rise=(1.1, .1), pipe=.47, seeds=(5, 14, 23),
              twig=dict(metres=.62, leaf=.095, gap=(.033, .025), full=1., tone=.84), scan="LeafSet004", bark="Bark012")
# A London plane opens from a few heavy limbs into a wide airy dome of big leaves.
PLANE = dict(height=17., reach=7.2, low=4.1, bare=4.6, top=7.4, clumps=112, bole=.3, card=(.8, 1.2), cards=1950, droop=.3, shape=(.19, .74, .55, 1.), forks=5, rise=(.7, .08), pipe=.47, seeds=(4, 9, 31),
             twig=dict(metres=1.4, leaf=.17, gap=(.08, .065), full=.9, tone=.86), scan="LeafSet010", bark="Bark009", patches=True)
# A horse chestnut is a heavy closed dome of hands of seven leaflets, its boughs sweeping low.
CHESTNUT = dict(height=15., reach=6.2, low=2.9, bare=3.3, top=7.4, clumps=112, bole=.3, card=(.8, 1.16), cards=2050, droop=.55, shape=(.24, .74, .6, .9), forks=7, rise=(.6, .06), pipe=.47, seeds=(7, 19, 33),
                twig=dict(metres=1.35, leaf=.15, gap=(.1, .13), full=1., hand=7, tone=.86), scan="LeafSet022", bark="Bark012")
# An oak: a few crooked heavy boughs and a broad crown of separate lumps.
OAK = dict(height=15., reach=6.9, low=3.4, bare=3.9, top=6.4, clumps=74, bole=.31, card=(.58, .9), cards=1980, droop=.2, shape=(.2, .75, .5, 1.), forks=5, rise=(.45, .04), pipe=.475, seeds=(6, 15, 28), crook=.3,
           twig=dict(metres=.64, leaf=.095, gap=(.036, .025), full=1.), scan="LeafSet016", bark="Bark001")
# A birch: a slim straight leader, fine boughs that rise and let their long twigs hang.
BIRCH = dict(height=14., reach=2.5, low=3.2, bare=3.6, top=7., clumps=78, bole=.15, card=(.48, .65), cards=2700, droop=2.4, shape=(.2, .79, .8, .8), forks=7, rise=(1.4, .16), pipe=.42, seeds=(8, 17, 26),
             twig=dict(metres=.85, leaf=.044, gap=(.02, .016), full=.3, tone=.84), scan="LeafSet014", bark="birch")
# A cherry: short bole, wide low vase. It is measured at twice its size, so its clumps and twigs are half as large.
# Its leaves are the elm's picture; in April it wears flowers instead (bloom: metres of a cluster).
CHERRY = dict(height=14., reach=6.3, low=3., bare=3.4, top=5.6, clumps=80, bole=.38, thin=.028, card=(1., 1.5), cards=1050, droop=.25, shape=(.24, .7, .5, 1.05), forks=5, rise=(.5, .08), pipe=.54, seeds=(2, 13, 21),
              twig=dict(metres=.64, leaf=.07, gap=(.03, .0185), full=1.), flowers=dict(metres=.62, leaf=.07, gap=(.05, .04), bloom=.1), scan="LeafSet014", bark="Bark012", leaves_of="elm")
# Pictures of whole boughs, for tall trees and for the distance, then the half grown leaves of April that all kinds wear.
BOUGHS = [("LeafSet014", dict(metres=1.3, leaf=.075, gap=(.075, .024), full=1., bough=.05)),
          ("LeafSet004", dict(metres=1.2, leaf=.085, gap=(.075, .03), full=1., bough=.055, tone=.84)),
          ("LeafSet016", dict(metres=1.3, leaf=.1, gap=(.08, .032), full=1., bough=.06)),
          ("LeafSet014", dict(metres=.9, leaf=.036, gap=(.05, .02), full=1., bough=.07))]
KINDS = dict(elm=ELM, linden=LINDEN, plane=PLANE, chestnut=CHESTNUT, oak=OAK, birch=BIRCH, cherry=CHERRY)


def outline(form, y):
    """The crown's radius at height y: widest at half its height, arched over, its skirt hanging."""
    t = np.clip((y - form["low"]) / (form["height"] - form["low"]), 0, 1)
    a, b, p, q = form["shape"]
    return form["reach"] * np.clip(np.sin(np.pi * (a + b * t ** q)), 0, 1) ** p


def skeleton(form, rng):
    H, low = form["height"], form["low"]
    centres = []
    while len(centres) < form["clumps"]:
        y = low + (H - low) * rng.random()
        r = outline(form, y) * (.2 + .78 * rng.random() ** .5)
        a = rng.random() * 2 * np.pi
        # The lowest metre and a half is only the hanging skirt.
        if y < low + 1.6 and r < .55 * form["reach"]:
            continue
        p = np.array([r * np.cos(a), y, r * np.sin(a)])
        if all(np.linalg.norm((p - c) * [1, 1.5, 1]) > 1.12 for c in centres):
            centres.append(p)
        elif rng.random() < .02:
            centres.append(p)
    points = []
    for c in centres:
        size = rng.uniform(.8, 1.35)
        q = rng.normal(size=(85, 3))
        q *= (rng.random((85, 1)) ** (1 / 3)) / np.linalg.norm(q, axis=1, keepdims=True)
        points.append(c + q * [size, size * .55, size])
    free = np.concatenate(points)
    free = free[free[:, 1] < H]
    # The bole, then its leader up to a third of the crown.
    step, sway, nodes, parent = .2, rng.normal(size=4) * .09, [], []
    for i in range(int(form["top"] / step)):
        y = i * step
        nodes.append([sway[0] * np.sin(y * .7) + sway[1] * y * .25, y, sway[2] * np.sin(y * .6) + sway[3] * y * .25])
        parent.append(i - 1)
    nodes, bole = [np.array(n) for n in nodes], len(nodes)
    # Only a few places on the bole carry limbs.
    forks = np.array(sorted({int(y / step) for y in np.linspace(form["bare"], form["top"] - .1, form["forks"]) + rng.normal(size=form["forks"]) * .15}))
    forks = np.append(forks[forks < bole - 1], bole - 1)
    heading = [np.array([0, 1., 0])] * bole
    kids = np.zeros(bole, int)
    for _ in range(170):
        live = np.concatenate([forks, np.arange(bole, len(nodes))])
        tree = cKDTree(np.array(nodes)[live])
        d, near = tree.query(free, distance_upper_bound=9)
        keep = (d > .34) & np.isfinite(d)
        free, near = free[keep], near[keep]
        if not len(free):
            break
        near = live[near]
        pull = {}
        for f, n in zip(free, near):
            v = f - nodes[n]
            pull[n] = pull.get(n, 0) + v / np.linalg.norm(v)
        grown = 0
        for n, v in pull.items():
            v = v / (np.linalg.norm(v) + 1e-9)
            v = v + heading[n] * (.55 if n >= bole else .25) + rng.normal(size=3) * form.get("crook", .16)
            v[1] += form["rise"][1 if n >= bole else 0]
            v /= np.linalg.norm(v)
            p = nodes[n] + v * step
            nodes.append(p); parent.append(n); heading.append(v); grown += 1
        if not grown:
            break
    return np.array(nodes), np.array(parent), bole


def radii(nodes, parent, form):
    n = len(nodes)
    area = np.zeros(n)
    tip = np.ones(n, bool)
    tip[parent[parent >= 0]] = False
    for i in range(n - 1, 0, -1):
        if area[i] == 0:
            area[i] = 1
        area[parent[i]] += area[i] + .02
    r = area ** form["pipe"]
    r *= form["bole"] / r[int(1.3 / .2)]
    return np.maximum(r, .004), tip


def branches(nodes, parent, r, thin):
    """Chains of nodes from the thickest child on; each starts on its parent's axis."""
    kids = [[] for _ in nodes]
    for i, p in enumerate(parent):
        if p >= 0:
            kids[p].append(i)
    out, todo = [], [(0, -1)]
    while todo:
        start, before = todo.pop()
        chain = [before] if before >= 0 else []
        at = start
        while True:
            chain.append(at)
            if not kids[at]:
                break
            order = sorted(kids[at], key=lambda k: -r[k])
            todo += [(k, at) for k in order[1:] if r[k] > thin]
            if r[order[0]] <= thin:
                break
            at = order[0]
        if len(chain) > 2:
            out.append(chain)
    return out


def smooth(nodes, parent, times):
    p = nodes.copy()
    kids = np.zeros(len(p))
    np.add.at(kids, parent[1:], 1)
    for _ in range(times):
        s = np.zeros_like(p)
        np.add.at(s, parent[1:], p[1:])
        mean = s / np.maximum(kids, 1)[:, None]
        q = p.copy()
        inner = (kids > 0) & (np.arange(len(p)) > 1)
        q[inner] = .5 * p[inner] + .25 * mean[inner] + .25 * p[parent[inner]]
        p = q
    return p


def twigs(nodes, parent, r, form, rng):
    """One card for each twig: foot, direction, the flat side's normal, length."""
    H = form["height"]
    thin = np.flatnonzero((r < (1.45 * form["thin"] if "thin" in form else .024)) & (nodes[:, 1] > form["low"] - .6))
    tip = np.ones(len(nodes), bool); tip[parent[parent >= 0]] = False
    order = np.concatenate([rng.permutation(thin[tip[thin]]), rng.permutation(thin[~tip[thin]])])[: form["cards"]]
    out = []
    mid = np.array([0, form["low"] + .45 * (H - form["low"]), 0])
    for i in order:
        along = nodes[i] - nodes[parent[i]]
        along /= np.linalg.norm(along) + 1e-9
        out_ = (nodes[i] - mid) / [form["reach"], .55 * (H - form["low"]), form["reach"]]
        out_ /= np.linalg.norm(out_) + 1e-9
        side = rng.normal(size=3)
        d = along * (.8 if tip[i] else .25) + out_ * .55 + side * (.28 if tip[i] else .6)
        d[1] -= form["droop"] * rng.random()
        d /= np.linalg.norm(d)
        # Leaves lie toward the light: up and out, each twig a little otherwise.
        up = np.array([0, .5, 0]) + out_ * .5 + rng.normal(size=3) * .6
        n = up - d * (up @ d)
        n /= np.linalg.norm(n) + 1e-9
        size = rng.uniform(*form["card"])
        out.append(np.concatenate([nodes[i] - d * .06 * size, d, n, [size]]))
    out = np.array(out)
    # Nobody walks into a twig.
    return out[np.minimum(out[:, 1], out[:, 1] + out[:, 4] * out[:, 9] * 1.6) > 3.1]


def openness(cards, form):
    """How much of the sky each twig sees through the leaves of the others (rays through a density grid)."""
    cell, mid = .35, cards[:, :3] + cards[:, 3:6] * cards[:, 9:] * .5
    lo = mid.min(0) - 2
    size = np.ceil((mid.max(0) + 2 - lo) / cell).astype(int)
    grid = np.zeros(size)
    np.add.at(grid, tuple(((mid - lo) / cell).astype(int).T), cards[:, 9] ** 2 * .5)
    from scipy.ndimage import gaussian_filter
    grid = gaussian_filter(grid, .8) / cell ** 3 * .5
    seen = 0.
    k = 26
    for i in range(k):
        y = (i + .5) / k * 1.15 - .15
        a = i * 2.39996
        d = np.array([np.cos(a) * np.sqrt(1 - y * y), y, np.sin(a) * np.sqrt(1 - y * y)])
        through = np.zeros(len(mid))
        for s in range(1, 22):
            q = ((mid + d * s * cell - lo) / cell).astype(int)
            ok = np.all((q >= 0) & (q < size), 1)
            q = np.clip(q, 0, size - 1)
            through += np.where(ok, grid[tuple(q.T)], 0) * cell
        seen = seen + np.exp(-through)
    return seen / k


def grow(form, seed):
    rng = np.random.default_rng(seed)
    nodes, parent, bole = skeleton(form, rng)
    r, _ = radii(nodes, parent, form)
    nodes = smooth(nodes, parent, 3)
    cards = twigs(nodes, parent, r, form, rng)
    return nodes, parent, r, cards, openness(cards, form)
