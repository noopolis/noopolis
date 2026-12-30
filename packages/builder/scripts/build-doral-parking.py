"""Run after build-doral-aerial-wide.py and build-doral-palm-crowns.py. Reads the bays of the car parks off the air picture and writes them to lidar-site.json as
`bays`: x and z in hundredths, heading in degrees from south towards east, and what stands there (0 empty, 1 sedan, 2 dark SUV,
3 van, 4 coach, 5 one of the picture's own cars), and what each own car is as `carKinds`. The bays near the houses are 60 percent full on top of the picture's own cars,
the car parks of the town 25 percent. --preview <file> also draws them over the picture."""
import os
import json
import math
import random
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

from doral_photo_fit import AX0, AX1, AZ0, AZ1, H, W
from doral_site_clearance import clear_walks

REPO = Path(__file__).resolve().parents[3]
PICTURE = Path(os.environ.get("DORAL_ASSETS", "")) / "aerial-wide/resort-mid-1440m.jpg"
SITES = [REPO / "packages/registry/cities/doral/lidar-site.json", REPO / "packages/builder/public/doral-scene/lidar-site.json"]
UNIT, PITCH, HALF, CX, CZ = 2.4, 2.75, 300, -158, 46

# Rows of bay middles in pixels of the resort picture (1500 x 1080): start, end, heading of the cars.
RESORT = [
    ((1142, 210), (1133, 385), 90), ((1184, 192), (1168, 414), 90), ((1200.4, 193), (1187, 418), 90),
    ((1241.6, 188), (1224.4, 422), 90), ((1279, 182), (1268, 428), 90), ((1133, 161), (1238, 148), 0),
    ((1112, 526), (1174, 526), 0), ((1136, 556), (1204, 556), 0), ((1136, 574), (1204, 574), 0),
    ((1152, 608), (1202, 608), 0), ((1152, 626), (1202, 626), 0),
    ((1069, 810), (1153, 922), 127), ((1035.5, 848.5), (1116, 987.5), 127), ((1050, 850), (1128, 972), 127),
    ((557, 824), (557, 1040), 90), ((762, 1036), (978, 1036), 0),
]
COACHES = [(1223, 446, 0), (1235, 446, 0), (1247, 446, 0)]
# The same in scene units, for the car parks south of that picture.
SOUTH = [
    ((-155.5, 120.2), (-127.1, 120.2), 0), ((-156.2, 122.7), (-126, 122.7), 0), ((-173.8, 127.5), (-127.1, 127.5), 0),
    ((-173.8, 130), (-127.8, 130), 0), ((-174.3, 134.8), (-131.9, 134.8), 0), ((-174.3, 137.2), (-135.4, 137.2), 0),
    ((-170.5, 142.3), (-140.6, 142.3), 0), ((-169.9, 144.7), (-146.5, 148), 0), ((-169.8, 149.6), (-147.6, 152.7), 0),
    ((-230.8, 120.2), (-205.8, 123.9), 0), ((-246.4, 125.8), (-236, 127), 0), ((-232.5, 124.8), (-211.3, 127.5), 0),
    ((-247.4, 130.2), (-238, 131.5), 0), ((-232.5, 127.5), (-211, 130.8), 0), ((-247.1, 133.4), (-237.4, 134.7), 0),
    ((-235.5, 132.2), (-211.7, 135.4), 0), ((-236, 135), (-213, 138.3), 0), ((-266, 130.5), (-253.3, 132.2), 0),
    ((-265.5, 127.7), (-253, 129.3), 0), ((-205.2, 126), (-207.9, 142.7), 90),
    ((-108.3, 154.1), (-94.1, 141.6), 41), ((-104.5, 154), (-94.4, 145.4), 41), ((-100.7, 155.8), (-89.2, 148.6), 32), ((-90.6, 132.2), (-90.6, 146.5), 90),
]


def row(start, end, heading):
    n = max(1, round(math.dist(start, end) * UNIT / PITCH))
    return [(start[0] + (end[0] - start[0]) * i / n, start[1] + (end[1] - start[1]) * i / n, heading) for i in range(n + 1)]


def town_lots():
    """The mapped car parks of the town, each with double rows along its long side."""
    cover = json.loads((REPO / "packages/registry/cities/doral-detailed/map.json").read_text())["cover"]
    flat, i, bays = cover["rings"], 0, []
    for kind in cover["kind"]:
        rings = []
        for _ in range(flat[i]):
            i += 1
            n = flat[i]
            rings.append(np.cumsum(np.array(flat[i + 1:i + 1 + 2 * n], float).reshape(-1, 2), 0) / 10)
            i += 2 * n
        i += 1
        lot = rings[0]
        middle = lot.mean(0)
        if kind != 1 or np.ptp(lot, 0).min() < 12 or (-262 < middle[0] < -54 and 0 < middle[1] < 170):
            continue
        sides = np.roll(lot, -1, 0) - lot
        along = sides[np.hypot(*sides.T).argmax()]
        along /= np.hypot(*along)
        across = np.array([-along[1], along[0]])
        turn = math.degrees(math.atan2(across[0], across[1])) % 360
        for v in np.arange(*(((lot - middle) @ across).min() + 1.5, ((lot - middle) @ across).max() - 1), 7.4):
            for side in (0, 2.2):
                for u in np.arange(((lot - middle) @ along).min() + 1, ((lot - middle) @ along).max() - 1, PITCH / UNIT):
                    x, z = middle + along * u + across * (v + side)
                    if inside(lot, x, z):
                        bays.append((x, z, turn))
    return bays


def inside(ring, x, z):
    hit = False
    for (ax, az), (bx, bz) in zip(ring, np.roll(ring, -1, 0)):
        if (az > z) != (bz > z) and x < (bx - ax) * (z - az) / (bz - az) + ax:
            hit = not hit
    return hit


# Length and width of a sedan, SUV, van and coach with a hand of air around them.
SIZES = {1: (4.95, 1.95), 2: (5.6, 2.15), 3: (5.9, 2.15), 4: (12.1, 2.6)}


def outline(x, z, heading, kind):
    s, c = math.sin(math.radians(heading)), math.cos(math.radians(heading))
    long, wide = (v / 2 / UNIT for v in SIZES[kind])
    return [(x + a * long * s + b * wide * c, z + a * long * c - b * wide * s) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]


def touch(a, b):
    """True when two convex outlines share ground."""
    for ring in (a, b):
        for (px, pz), (qx, qz) in zip(ring, ring[1:] + ring[:1]):
            one, two = ([(x - px) * (qz - pz) - (z - pz) * (qx - px) for x, z in shape] for shape in (a, b))
            if max(one) <= min(two) or max(two) <= min(one):
                return False
    return True


def fit(cars, bays, trees, houses, pick):
    """Gives each own car the largest kind that fits, then empties the bays whose car would stand in another car, a tree or a house."""
    placed, kinds = [], []
    rooms = [outline(x, z, heading, 1) for x, z, heading in cars]
    free = lambda shape, others: not any(math.dist(shape[0], other[0]) < 9 and touch(shape, other) for other in others)
    for i, (x, z, heading) in enumerate(cars):
        roll = pick.random()
        want = 3 if roll > 0.86 else 2 if roll > 0.40 else 1
        kind = next((k for k in range(want, 1, -1) if free(outline(x, z, heading, k), placed + rooms[i + 1:])), 1)
        placed.append(outline(x, z, heading, kind))
        kinds.append(kind)
    out = []
    for x, z, heading, stands in sorted(bays, key=lambda bay: -bay[3]):
        if 0 < stands < 5:
            shape = outline(x, z, heading, stands)
            if (not free(shape, placed) or any(abs(tx - x) < 4 and abs(tz - z) < 4 and inside(np.array(shape), tx, tz) for tx, tz in trees)
                    or any(np.abs(house.mean(0) - (x, z)).max() < 60 and (touch_any(shape, house)) for house in houses)):
                stands = 0
            else:
                placed.append(shape)
        out.append((x, z, heading, stands))
    return kinds, out


def touch_any(shape, house):
    return any(inside(house, x, z) for x, z in shape) or any(inside(np.array(shape), x, z) for x, z in house)


def main():
    pick = random.Random(20261222)
    picture = np.asarray(Image.open(PICTURE).convert("RGB")).astype(float)
    size = picture.shape[0]

    def asphalt(x, z, heading):
        """No leaves and no lawn under the middle and the two ends of the bay."""
        s, c = math.sin(math.radians(heading)), math.cos(math.radians(heading))
        for k in (-0.8, 0, 0.8):
            px, pz = int((x + s * k - CX + HALF) / (2 * HALF) * size), int((z + c * k - CZ + HALF) / (2 * HALF) * size)
            if not (1 < px < size - 2 and 1 < pz < size - 2):
                return False
            r, g, b = picture[pz - 1:pz + 2, px - 1:px + 2].reshape(-1, 3).mean(0)
            if g > r * 1.04 and g > b * 1.10 or r > b * 1.35 and r < 170:
                return False
        return True

    to_unit = lambda p: (AX0 + p[0] / W * (AX1 - AX0), AZ0 + p[1] / H * (AZ1 - AZ0))
    seen = [bay for a, b, h in RESORT for bay in row(to_unit(a), to_unit(b), h)]
    near = seen + [bay for a, b, h in SOUTH for bay in row(a, b, h)]
    site = json.loads(SITES[0].read_text())
    cars, trees = np.array(site["cars"], float).reshape(-1, 6)[:, :2] / 100, np.array(site["trees"], float).reshape(-1, site["treeStride"])[:, :2] / 10
    bays, count = [], {"near": 0, "near full": 0, "town": 0, "town full": 0}
    for share, name, spots in ((0.60, "near", near), (0.25, "town", town_lots())):
        for x, z, heading in spots:
            if ((x, z, heading) not in seen and not asphalt(x, z, heading)) or np.hypot(*(trees - (x, z)).T).min() * UNIT < 1.6:
                continue
            if any(math.hypot(x - q[0], z - q[1]) * UNIT < 1.9 for q in bays):
                continue
            own = np.hypot(*(cars - (x, z)).T).min() * UNIT < 1.9
            roll, kind = pick.random(), pick.random()
            stands = 5 if own else 0 if roll > share else 2 if kind < 0.58 else 3 if kind < 0.74 else 1
            bays.append((x, z, (heading + (180 if pick.random() < 0.35 else 0)) % 360, stands))
            count[name] += 1
    bays += [(*to_unit(c), c[2], 4) for c in COACHES]
    houses = [np.array(poly["ring10"], float).reshape(-1, 2) / 10 for poly in site["roofPolys"] + site["townPolys"]]
    town_trees = np.array(site["townTrees"], float).reshape(-1, site["treeStride"])[:, :2] / 10
    own_cars = np.array(site["cars"], float).reshape(-1, 6)[:, :3] / (100, 100, 1)
    for i, (x, z, heading) in enumerate(own_cars):
        for j in range(i):
            step = own_cars[j, :2] - (x, z)
            gap = np.hypot(*step) * UNIT
            along = abs(step @ (math.sin(math.radians(heading)), math.cos(math.radians(heading)))) * UNIT
            if gap < 5 and along > 0.95 * gap:  # nose to nose, a hand too close in the picture: both roll back
                move = step / np.hypot(*step) * (5.01 - gap) / 2 / UNIT
                own_cars[i, :2] -= move
                own_cars[j, :2] += move
    site["cars"] = [round(v) for (x, z, h), rgb in zip(own_cars, np.array(site["cars"]).reshape(-1, 6)[:, 3:].tolist()) for v in (x * 100, z * 100, h, *rgb)]
    site["carKinds"], bays = fit(own_cars.tolist(), bays, np.concatenate((trees, town_trees)), houses, random.Random(7))
    for x, z, _, stands in bays:
        count["near full" if abs(x - CX) < 110 and abs(z - CZ) < 115 else "town full"] += stands > 0
    flat = [v for x, z, heading, stands in bays for v in (round(x * 100), round(z * 100), round(heading), stands)]
    print(count, "coaches", len(COACHES), "bytes", len(json.dumps(flat, separators=(",", ":"))))
    if "--preview" in sys.argv:
        image = Image.fromarray(picture.astype("uint8"))
        draw = ImageDraw.Draw(image)
        for x, z, heading, stands in bays:
            s, c = math.sin(math.radians(heading)), math.cos(math.radians(heading))
            long, wide = (5, 1.25) if stands == 4 else (2.4, 0.95)
            box = [((x + (a * long * s + b * wide * c) / UNIT - CX + HALF) / (2 * HALF) * size, (z + (a * long * c - b * wide * s) / UNIT - CZ + HALF) / (2 * HALF) * size)
                   for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
            draw.polygon(box, outline=["#888888", "#ffee00", "#ff2020", "#ffffff", "#ff00ff", "#00ffff"][stands])
        image.save(sys.argv[sys.argv.index("--preview") + 1])
        return
    for path in SITES:
        site["bays"] = flat
        if path == SITES[1]:
            clear_walks(site)
        path.write_text(json.dumps(site, separators=(",", ":")))


main()
