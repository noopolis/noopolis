"""The twig pictures: scanned leaves (ambientCG) laid on a twig, four twigs a sheet.
R, G: which way each leaf faces, B: its lightness with veins, A: cover."""
import glob
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import label, find_objects, zoom

def scans(folder, floor=8000):
    pick = lambda k: glob.glob(f"{folder}/*_{k}.png")[0]
    c = np.asarray(Image.open(pick("Color")).convert("RGB"), np.float32) / 255
    o = np.asarray(Image.open(pick("Opacity")).convert("L"), np.float32) / 255
    parts, _ = label(o > .4)
    out = []
    for i, s in enumerate(find_objects(parts)):
        own = parts[s] == i + 1
        if own.sum() < floor: continue
        y = c[s] @ [.3, .59, .11]
        y = y / np.median(y[own])
        # Veins and serrated edge stay; the light of the scanner goes.
        out.append((np.where(own, y, 1), o[s] * own))
    return out

def paste(sheet, leaf, foot, angle, length, narrow, facing, light):
    """Stamp a leaf with its stalk at foot. angle: where its tip points; narrow: seen from the side."""
    y, a = leaf
    h, w = a.shape
    scale = length / h
    c, s = np.cos(angle), np.sin(angle)
    R = int(length * 1.3) + 2
    x0, y0 = int(foot[0]) - R, int(foot[1]) - R
    X, Y = np.meshgrid(np.arange(2 * R) + x0 + .5 - foot[0], np.arange(2 * R) + y0 + .5 - foot[1])
    along, across = X * c + Y * s, -X * s + Y * c
    v, u = h - 1 - along / scale, w / 2 + across / (scale * narrow)
    ok = (v >= 0) & (v < h - 1) & (u >= 0) & (u < w - 1)
    vi, ui = np.clip(v, 0, h - 1).astype(int), np.clip(u, 0, w - 1).astype(int)
    cover, tone = np.where(ok, a[vi, ui], 0), y[vi, ui]
    N = sheet.shape[0]
    X, Y = X + foot[0], Y + foot[1]
    inside = (X >= 0) & (Y >= 0) & (X < N) & (Y < N) & (cover > .02)
    yy, xx = Y[inside].astype(int), X[inside].astype(int)
    cv = cover[inside][:, None]
    # Half a leaf is bent the other way: a fold along the vein.
    fold = np.sign(u[inside] - w / 2) * .16
    value = np.stack([.5 + .5 * np.clip(facing[0] - s * fold, -1, 1), .5 + .5 * np.clip(facing[1] + c * fold, -1, 1), np.clip(tone[inside] * light * .5, 0, 1)], 1)
    sheet[yy, xx, :3] = sheet[yy, xx, :3] * (1 - cv) + value * cv
    sheet[yy, xx, 3] = np.maximum(sheet[yy, xx, 3], cover[inside])

def flower(sheet, at, size, spin, facing, light):
    """A cherry flower: five round petals with a notch, a small dark eye with stamens."""
    N, R, tilt = sheet.shape[0], int(size) + 2, max(.4, np.sqrt(max(0, 1 - facing[0] ** 2 - facing[1] ** 2)))
    x0, y0 = int(at[0]) - R, int(at[1]) - R
    X, Y = np.meshgrid(np.arange(2 * R) + x0 + .5 - at[0], np.arange(2 * R) + y0 + .5 - at[1])
    way = np.arctan2(facing[1], facing[0]); u, v = (X * np.cos(way) + Y * np.sin(way)) / tilt, -X * np.sin(way) + Y * np.cos(way)
    r, a = np.hypot(u, v) / (size / 2), np.arctan2(v, u) + spin
    t = np.abs((a * 5 / (2 * np.pi)) % 1 - .5) * 2
    edge = .5 + .5 * np.sqrt(np.clip(t * 1.25, 0, 1)) - .13 * np.clip((t - .82) / .18, 0, 1)
    cover = np.clip((edge - r) * size / 2 + .5, 0, 1)
    tone = 1.04 - .34 * np.exp(-(r / .2) ** 2) - .2 * np.exp(-((t / .16) ** 2)) * np.clip(r * 1.6, 0, 1) - .07 * np.cos(a * 35) * np.exp(-((r - .32) / .1) ** 2)
    X, Y = X + at[0], Y + at[1]; ok = (X >= 0) & (Y >= 0) & (X < N) & (Y < N) & (cover > .02)
    yy, xx, cv = Y[ok].astype(int), X[ok].astype(int), cover[ok][:, None]
    dish = .3 * r[ok]; lean = np.stack([facing[0] - np.cos(np.arctan2(Y[ok] - at[1], X[ok] - at[0])) * dish, facing[1] - np.sin(np.arctan2(Y[ok] - at[1], X[ok] - at[0])) * dish], 1)
    value = np.concatenate([.5 + .5 * np.clip(lean, -1, 1), np.clip(tone[ok] * light * .5, 0, 1)[:, None]], 1)
    sheet[yy, xx, :3] = sheet[yy, xx, :3] * (1 - cv) + value * cv; sheet[yy, xx, 3] = np.maximum(sheet[yy, xx, 3], cover[ok])

def cluster(sheet, at, wide, size, rng):
    """A ball of flowers: the ones at the back first, each turned away from the middle."""
    n = max(3, int(rng.uniform(24, 34) * (wide / (3 * size)) ** 2)); z = np.sort(rng.random(n) ** .75); dim = rng.uniform(.84, 1.02); squash = 1 + rng.normal(size=2) * .12
    for k, h in enumerate(z):
        a, r = k * 2.39996 + rng.normal() * .3, np.sqrt(max(0, 1 - min(h, 1) ** 2)); d = np.array([np.cos(a), np.sin(a)]) * r * squash * rng.uniform(.78, 1.1)
        flower(sheet, at + d * wide / 2, size * rng.uniform(.86, 1.12), rng.random() * 6.3, np.clip(d * .85 + rng.normal(size=2) * .12, -.9, .9), (.66 + .34 * h) * dim * rng.uniform(.95, 1.05))

def twig(leaves, rng, N, metres, leaf, count, bare=False, gap=(.042, .029), full=1., hand=0, tone=1., bloom=0, bough=0.):
    """An elm twig: a zigzag shoot, side shoots left and right in turn, a leaf at each bend.
    bough: metres between the twigs on a side shoot, for a picture of a whole bough."""
    sheet = np.zeros((N, N, 4), np.float32); sheet[..., :3] = [.5, .5, .5]
    px = N / metres
    shoots, jobs = [], []
    def shoot(foot, angle, length, level):
        n = max(3, int(length / (gap[1] if level > (1 if bough else 0) else bough if level else gap[0])))
        p, a, line = np.array(foot, float), angle, [np.array(foot, float)]
        bend = rng.normal() * (.05 if level else .018)
        for i in range(n):
            a += bend + (-1) ** i * .09 + rng.normal() * .04
            p = p + np.array([np.cos(a), np.sin(a)]) * length / n * px
            line.append(p.copy())
            side = 1 if i % 2 else -1
            if level == 0 and count[0] <= i < n - 1 and rng.random() < .9 * full:
                shoot(p, a + side * rng.uniform(.6, 1.15), length * rng.uniform(.38, .6) * (1.12 - .62 * i / n), 1)
            if bough and level == 1 and i and rng.random() < .92:
                shoot(p, a + side * rng.uniform(.5, 1.1), length * rng.uniform(.3, .55) * (1.1 - .5 * i / n), 2)
            for _ in range(2 if rng.random() < .45 else 1):
                jobs.append((p.copy(), a + side * rng.uniform(.6, 1.25), leaf * rng.uniform(.72, 1.18) * (1 if i < n - 1 else .8)))
        jobs.append((p.copy(), a, leaf * .85))
        shoots.append((line, level))
    shoot((N / 2, N - 2), -np.pi / 2, metres * .8, 0)
    big = Image.new("L", (N * 4, N * 4)); d = ImageDraw.Draw(big)
    for line, level in shoots:
        for i in range(len(line) - 1):
            d.line([tuple(line[i] * 4), tuple(line[i + 1] * 4)], fill=255, width=max(4, int((.010 if level == 0 else .006 if level == 1 else .004) * px * 4 * (1 - .6 * i / len(line)))))
        if bare:
            for q in line[1:]: d.ellipse([*(q * 4 - 5), *(q * 4 + 5)], fill=255)
    wood = np.asarray(big.resize((N, N), Image.LANCZOS), np.float32) / 255
    def bark():
        w = wood[..., None]
        sheet[..., :3] = sheet[..., :3] * (1 - w) + np.array([.5, .5, .16]) * w
        sheet[..., 3] = np.maximum(sheet[..., 3], wood)
    if bare: bark(); return sheet
    if bloom:
        # Flowers before leaves: round clusters on the short spurs of a dark twig, some of them at its tip.
        bark(); spots = []
        for p, a, size in [jobs[j] for j in rng.permutation(len(jobs))]:
            q = p + np.array([np.cos(a), np.sin(a)]) * bloom * .55 * px
            if min(*q) < .1 * N or max(*q) > .9 * N or any(np.hypot(*(q - o)) < bloom * .46 * px for o in spots): continue
            spots.append(q); cluster(sheet, q, bloom * rng.uniform(.5, 1.08) * px, .038 * px, rng)
        return sheet
    order = rng.permutation(len(jobs))
    for k, j in enumerate(order):
        if k == len(order) // 2: bark()
        p, a, size = jobs[j]
        # No leaf is cut by the picture's edge.
        q = p + np.array([np.cos(a), np.sin(a)]) * size * px
        if min(*p, *q) < .02 * N or max(p[0], *q) > .98 * N: continue
        if hand:
            # A hand: leaflets around the end of the stalk, the middle one longest.
            tilt, way, own = rng.uniform(0, .75), rng.random() * 2 * np.pi, tone * (.72 + .3 * k / len(order)) * rng.uniform(.9, 1.1)
            facing = np.sin(tilt) * np.array([np.cos(way), np.sin(way)])
            for t in sorted(range(hand), key=lambda t: -abs(t - (hand - 1) / 2)):
                off = (t - (hand - 1) / 2) / ((hand - 1) / 2); turn = a + off * 1.75
                lean = facing + .22 * np.array([-np.sin(turn), np.cos(turn)]) * np.sign(off)
                paste(sheet, leaves[rng.integers(len(leaves))], p, turn, size * px * (1 - .42 * abs(off) ** 1.4), max(.5, np.cos(tilt)), lean, own * rng.uniform(.93, 1.07))
            continue
        tilt, way = rng.uniform(.0, 1.05), rng.random() * 2 * np.pi
        facing = np.sin(tilt) * np.array([np.cos(way), np.sin(way)])
        # Leaves at the back lie in the shade of the front ones.
        paste(sheet, leaves[rng.integers(len(leaves))], p, a + rng.normal() * .2, size * px, max(.34, np.cos(tilt)), facing, tone * (.72 + .3 * k / len(order)) * rng.uniform(.9, 1.1))
    return sheet

def sheet_of(leaves, seed, N=512, metres=.64, leaf=.092, bare=False, **style):
    rng = np.random.default_rng(seed); K = 2; n = N // 2 * K; out = np.zeros((n * 2, n * 2, 4), np.float32)
    for i in range(4):
        t = twig(leaves, rng, n, metres, leaf, [rng.integers(1, 3)], bare, **style)
        # Colour under the edge of a leaf is the leaf's own, so small pictures get no dark rim.
        out[i // 2 * n:(i // 2 + 1) * n, i % 2 * n:(i % 2 + 1) * n] = t
    a = out[..., 3:]; pre = (out[..., :3] * a).reshape(N, K, N, K, 3).mean((1, 3)); al = a.reshape(N, K, N, K).mean((1, 3))
    rgb = pre / np.maximum(al, 1e-4)[..., None]; known = al > .02
    from scipy.ndimage import distance_transform_edt
    ix = distance_transform_edt(~known, return_distances=False, return_indices=True)
    return np.dstack([rgb[tuple(ix)], al])
