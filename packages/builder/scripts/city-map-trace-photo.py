# Traces what a surveyed city's survey lacks from its open orthophoto (Berlin: TrueOrthophoto 2024, WMS, 10 cm a pixel):
# the white road paint (lane, stop and crossing lines, parking corners, bars, letters and arrows) as paint_lines.json and
# paint_areas.json, the red and green coats of cycle lanes as coloured_areas.json, and where cars stand along the kerbs as parked_areas.json, beside the survey's own layers
# (city-map-bake-survey-fetch.ts). city-map-bake-survey.ts then reads them.
# Needs numpy, opencv, pyproj and shapely. Tiles are kept in <folder>/orthophoto and fetched one at a time.
# Usage:
#   python packages/builder/scripts/city-map-trace-photo.py berlin [folder] [--look <tile x>_<tile y>]
import json
import math
import os
import subprocess
import sys
import time

import cv2
import numpy as np
from pyproj import Transformer
from shapely import STRtree, buffer, get_parts, make_valid, transform
from shapely.geometry import box, shape

SERVICE = "https://gdi.berlin.de/services/wms/truedop_2024?service=WMS&version=1.3.0&request=GetMap&layers=truedop_2024&styles=&crs=EPSG:25833"
SIDE, PX, EDGE, UP = 200, 10, 12, 3  # tile and margin in metres, pixels a metre, the finer grid shapes are read on
FINE, CELL = UP * PX, 1 / (UP * PX) ** 2
WIDTHS = ((.31, .12), (.44, .25), (9, .5))  # a line's measured width, blurred by the pixels, and what road paint comes in
DRIVEN = ("cm_fahrbahn", "ck_parkflaeche", "bz_gleiskoerper_strab")
RAISED = ("cl_gehweg", "cf_trennstreifen", "ce_gruenflaeche", "ci_oeffentlicher_platz", "cj_fussgaengerzone", "ch_radweg", "cb_haltestellenwartebereich")
TO = Transformer.from_crs(4326, 25833, always_xy=True)
BACK = Transformer.from_crs(25833, 4326, always_xy=True)


def disc(size):
    return cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (size, size))


class Layers:
    """Polygons of some layers, found by place."""

    def __init__(self, folder, names, half=False):
        self.shapes = []
        for name in names:
            with open(f"{folder}/{name}.json") as file:
                for feature in json.load(file)["features"]:
                    flat = transform(shape(feature["geometry"]), lambda p: np.stack(TO.transform(p[:, 0], p[:, 1]), 1))
                    whole = buffer(flat, max(.3, feature["properties"]["half"] - .3)) if half else make_valid(flat)
                    self.shapes += [part for part in get_parts(whole) if part.geom_type == "Polygon"]
        self.tree = STRtree(self.shapes)

    def mask(self, left, top, size):
        out = np.zeros((size, size), np.uint8)

        def pixels(ring):
            return ((np.array(ring.coords)[:, :2] - [left, top]) * [PX, -PX]).round().astype(np.int32)

        for i in self.tree.query(box(left, top - size / PX, left + size / PX, top)):
            polygon = self.shapes[i]
            one = np.zeros_like(out) if polygon.interiors else out
            cv2.fillPoly(one, [pixels(polygon.exterior)], 255)
            for hole in polygon.interiors:
                cv2.fillPoly(one, [pixels(hole)], 0)
            if polygon.interiors:
                out |= one
        return out


def fetch(folder, x, y):
    path = f"{folder}/{x}_{y}.jpg"
    if not os.path.exists(path) or os.path.getsize(path) < 20000:
        url = f"{SERVICE}&bbox={x},{y},{x + SIDE},{y + SIDE}&width={SIDE * PX}&height={SIDE * PX}&format=image/jpeg"
        subprocess.run(["curl", "-s", "-m", "90", "-o", path, url], check=True)
        time.sleep(.6)


def photo(folder, x, y):
    size = (SIDE + 2 * EDGE) * PX
    out = np.zeros((size, size, 3), np.uint8)
    for i in (-1, 0, 1):
        for j in (-1, 0, 1):
            path = f"{folder}/{x + i * SIDE}_{y + j * SIDE}.jpg"
            tile = cv2.imread(path) if os.path.exists(path) else None
            if tile is None:
                continue
            ox, oy = (i * SIDE + EDGE) * PX, (EDGE - j * SIDE) * PX
            x0, y0, x1, y1 = max(0, ox), max(0, oy), min(size, ox + SIDE * PX), min(size, oy + SIDE * PX)
            out[y0:y1, x0:x1] = tile[y0 - oy:y1 - oy, x0 - ox:x1 - ox]
    return out


def coats(image, road):
    """The red and green coats of cycle lanes, and the mask of all of them."""
    lab = cv2.cvtColor(image, cv2.COLOR_BGR2LAB).astype(int) - 128
    red, yellow, found, every = lab[..., 1], lab[..., 2], [], np.zeros(road.shape, np.uint8)
    for tone, mask in (("red", (red > 7) & (yellow > 0) & (yellow < red * .85)), ("green", (red < -9) & (yellow < 12) & (yellow > -8))):
        mask = cv2.morphologyEx(cv2.morphologyEx((mask & (road > 0)).astype(np.uint8), cv2.MORPH_CLOSE, disc(9)), cv2.MORPH_OPEN, disc(7))
        count, ids, stats, _ = cv2.connectedComponentsWithStats(mask, connectivity=4)
        for i in range(1, count):
            x, y, w, h, area = stats[i]
            if area < 12 * PX * PX or max(w, h) < 8 * PX:
                continue
            every[ids == i] = 1
            if all(0 <= v / PX - EDGE < SIDE for v in (x + w / 2, y + h / 2)):
                rings, _ = cv2.findContours((ids[y:y + h, x:x + w] == i).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
                found.append(("coloured_areas", ((cv2.approxPolyDP(max(rings, key=len), 1.3, True).reshape(-1, 2) + [x, y] + .5) / PX).tolist(), tone))
    return found, every


def parked(image, road, paint, coated):
    """The places along the edge of a road where the picture shows vehicles, not asphalt or paint."""
    lab, size = cv2.cvtColor(image, cv2.COLOR_BGR2LAB), image.shape[0]
    small = cv2.resize(lab, None, fx=.2, fy=.2, interpolation=cv2.INTER_AREA)
    inside = cv2.resize(road, small.shape[:2], interpolation=cv2.INTER_AREA) > 250
    if not inside.any():
        return []
    share, off = cv2.blur(inside.astype(np.float32), (25, 25)), 0
    for channel, weight in enumerate((1, 2.2, 2.2)):
        # The asphalt round about, carried on under what is not road.
        values = small[..., channel]
        spread = cv2.blur(np.where(inside, values, 0).astype(np.float32), (25, 25)) / np.maximum(share, .01)
        ground = np.where(inside, values, np.where(share > .01, spread, np.median(values[inside]))).astype(np.uint8)
        off = off + (weight * (lab[..., channel] - cv2.resize(cv2.medianBlur(ground, 41), (size, size)).astype(np.float32))) ** 2
    strange = ((np.sqrt(off) > 17) & (road > 0) & (cv2.dilate(coated, disc(9)) == 0)).astype(np.uint8)
    strange = cv2.morphologyEx(cv2.morphologyEx(strange, cv2.MORPH_CLOSE, disc(5)), cv2.MORPH_OPEN, disc(13))
    lines = np.zeros((size, size), np.uint8)
    for kind, points, _ in paint:
        if kind == "paint_lines":
            cv2.polylines(lines, [(np.array(points) * PX).round().astype(np.int32)], False, 1)
    edge = cv2.dilate((road == 0).astype(np.uint8), disc(17))
    count, ids, stats, _ = cv2.connectedComponentsWithStats(strange, connectivity=4)
    found = []
    for i in range(1, count):
        x, y, w, h, area = stats[i]
        one = (ids[y:y + h, x:x + w] == i).astype(np.uint8)
        if area < 4 * PX * PX or not (one & edge[y:y + h, x:x + w]).any() or not all(0 <= v / PX - EDGE < SIDE for v in (x + w / 2, y + h / 2)):
            continue
        rings, _ = cv2.findContours(one, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
        # Bars painted close together are no car, nor is a new surface wider than a bay.
        if (one & lines[y:y + h, x:x + w]).sum() > .055 * area or min(cv2.minAreaRect(max(rings, key=len))[1]) > 6.4 * PX:
            continue
        found.append(("parked_areas", ((cv2.approxPolyDP(max(rings, key=len), 1.5, True).reshape(-1, 2) + [x, y] + .5) / PX).tolist(), 0))
    return found


def patches(image, road, coated):
    """The bright patches on even grey ground that can be paint."""
    lab = cv2.cvtColor(image, cv2.COLOR_BGR2LAB)
    light = lab[..., 0].astype(np.float32)
    tint = np.hypot(lab[..., 1].astype(np.float32) - 128, lab[..., 2].astype(np.float32) - 128)
    tint = np.where(cv2.dilate(coated, disc(9)) > 0, tint * .4, tint)
    size = light.shape[0]
    base = cv2.blur(cv2.morphologyEx(lab[..., 0], cv2.MORPH_OPEN, disc(11)).astype(np.float32), (5, 5))
    top = light - base
    power = top / np.clip(base * .11, 7, 17)
    small = cv2.resize(lab[..., 0], None, fx=.25, fy=.25, interpolation=cv2.INTER_AREA)
    middle = cv2.resize(cv2.medianBlur(small, 31), (size, size)).astype(np.float32)
    # Vehicles and roofs: bright or coloured things wider than any line.
    body = cv2.dilate(cv2.morphologyEx(((light > middle + 26) | (tint > 21)).astype(np.uint8), cv2.MORPH_OPEN, disc(9)), disc(9))
    # A line ends where it is half as bright as its middle.
    peak = cv2.dilate(np.where(road > 0, top, 0).astype(np.float32), disc(7))
    score = np.where((tint < 17) & (road > 0) & (body == 0), np.minimum(power, 2 * top / np.maximum(peak, 1)), 0).astype(np.float32)
    beside = cv2.dilate((score > .7).astype(np.uint8), disc(3))
    fine = (cv2.resize(score, None, fx=UP, fy=UP, interpolation=cv2.INTER_CUBIC) > 1).astype(np.uint8)
    count, ids, stats, _ = cv2.connectedComponentsWithStats(fine, connectivity=8)
    found = []
    for i in range(1, count):
        x, y, w, h, area = stats[i]
        middle_at = (x + w / 2) / FINE - EDGE, (y + h / 2) / FINE - EDGE
        if area * CELL < .022 or not all(0 <= v < SIDE for v in middle_at):
            continue
        x0, y0 = max(0, x - 24) // UP * UP, max(0, y - 24) // UP * UP
        one = ids[y0:min(size * UP, y + h + 24), x0:min(size * UP, x + w + 24)] == i
        rings, _ = cv2.findContours(one.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
        ring = max(rings, key=len)
        (cx, cy), (rw, rh), turn = cv2.minAreaRect(ring)
        long, short = max(rw, rh) / FINE, min(rw, rh) / FINE
        coarse = one[::UP, ::UP].astype(np.uint8)
        window = np.s_[y0 // UP:y0 // UP + coarse.shape[0], x0 // UP:x0 // UP + coarse.shape[1]]
        ys, xs = np.nonzero((cv2.dilate(coarse, disc(11)) > 0) & (cv2.dilate(coarse, disc(3)) == 0) & (beside[window] == 0))
        if len(ys) < 8 or not coarse.any():
            continue
        # Yellow paint is a building site's, gone when the site is.
        if np.percentile(lab[..., 2][window][coarse > 0], 70) - 128 > 8:
            continue
        # The ground round it, metre by metre: even and grey on most sides.
        ground, hue, cell = light[window][ys, xs], tint[window][ys, xs], (ys // 10) * 1000 + xs // 10
        order = np.argsort(cell)
        cells = [c for c in np.split(order, np.nonzero(np.diff(cell[order]))[0] + 1) if len(c) > 5]
        if not cells:
            continue
        spread = np.median([np.subtract(*np.percentile(ground[c], [90, 10])) / max(40, np.median(ground[c])) for c in cells])
        plain = abs(np.median(ground) / max(1, np.median(middle[window][ys, xs])) - 1) < .12
        if spread > (.32 if plain else .17) or np.median([np.percentile(hue[c], 70) for c in cells]) > 16 or power[window][coarse > 0].mean() < 1.25:
            continue
        found.append({"at": np.array([(cx + x0) / FINE, (cy + y0) / FINE]), "long": long, "short": short, "wide": area * CELL / max(long, .1),
                      "turn": math.radians(turn if rw >= rh else turn + 90), "ring": (ring.reshape(-1, 2) + [x0, y0]) / FINE, "one": one, "corner": (x0, y0), "row": False})
    return rows(found)


def rows(found):
    """Short dashes count only in a row, and the row gives their direction."""
    places = np.array([o["at"] for o in found]).reshape(-1, 2)
    for o in found:
        if o["long"] > 1.3 or o["short"] > .5:
            continue
        away = places - o["at"]
        reach = np.hypot(*away.T)
        near, best = away[(reach > .25) & (reach < 2.6)], None
        for to in near:
            to = to / np.hypot(*to)
            on = np.abs(near @ [-to[1], to[0]]) < .13
            if on.sum() > 1 and (best is None or on.sum() > len(best)):
                best = near[on]
        if best is not None:
            along = np.linalg.svd(best)[2][0]
            o["turn"], o["row"] = math.atan2(along[1], along[0]), True
    return [o for o in found if o["long"] >= (.28 if o["row"] else .5)]


def width(measured):
    return next(w for most, w in WIDTHS if measured < most)


def outline(ring):
    return "paint_areas", (cv2.approxPolyDP(np.float32(ring).reshape(-1, 1, 2), .045, True).reshape(-1, 2) + .5 / FINE).tolist(), 0


def bent(o, along, across, points):
    """The patch as one stroke, straight or bent, when it is one."""
    x, y = (points - o["at"]) @ along, (points - o["at"]) @ across
    step = np.floor((x - x.min()) / .5).astype(int)
    line, widths = [], []
    for i in range(step.max() + 1):
        px, py = x[step == i], y[step == i]
        if len(px) < 4 or np.ptp(py) > .62:
            return None
        line.append((px.mean(), py.mean()))
        widths.append(len(px) * CELL / max(np.ptp(px), .05))
    if len(line) < 2:
        return None
    line = np.array(line)
    line[0, 0], line[-1, 0] = x.min() + .03, x.max() - .03
    if len(line) > 4:
        line[1:-1, 1] = (line[:-2, 1] + line[1:-1, 1] + line[2:, 1]) / 3
    path = np.float32([o["at"] + along * a + across * b for a, b in line]).reshape(-1, 1, 2)
    return "paint_lines", cv2.approxPolyDP(path, .035, False).reshape(-1, 2).tolist(), width(float(np.median(widths)))


def straightest(points, random):
    """The longest straight stroke in a net of lines: its ends, width and the points it takes."""
    some = points[random.integers(len(points), size=min(1500, len(points)))]
    i, j = random.integers(len(some), size=(2, 260))
    to = some[j] - some[i]
    reach = np.hypot(*to.T)
    good = (reach > .8) & (reach < 9)
    if not good.any():
        return None
    to, start = to[good] / reach[good, None], some[i][good]
    dx, dy = some[None, :, 0] - start[:, None, 0], some[None, :, 1] - start[:, None, 1]
    held = (np.abs(dy * to[:, None, 0] - dx * to[:, None, 1]) < .07) & (np.abs(dx * to[:, None, 0] + dy * to[:, None, 1]) < 6)
    best = int(held.sum(1).argmax())
    at, along = start[best], to[best]
    for _ in range(3):
        away = points - at
        near = points[(np.abs(away @ [-along[1], along[0]]) < .1) & (np.abs(away @ along) < 7)]
        at = near.mean(0)
        along = np.linalg.svd(near - at, full_matrices=False)[2][0]
    x, y = (points - at) @ along, (points - at) @ [-along[1], along[0]]
    filled = np.nonzero(np.bincount(np.floor((x[np.abs(y) < .1] + 400) / .1).astype(int), minlength=8001) > 3)[0]
    if not len(filled):
        return None
    run = max(np.split(filled, np.nonzero(np.diff(filled) > 4)[0] + 1), key=len)
    a, b = run[0] * .1 - 400, run[-1] * .1 - 399.9
    if b - a < 1.3:
        return None
    across = float(np.median([((np.abs(y) < .4) & (x >= g) & (x < g + .1)).sum() * CELL / .1 for g in np.arange(a, b - .05, .1)]))
    if across > .75:
        return None
    taken = (x >= a) & (x <= b) & (np.abs(y) < max(.16, across * .75))
    return ("paint_lines", [(at + along * (a + .03)).tolist(), (at + along * (b - .03)).tolist()], width(across)), taken


def strokes(o):
    """One patch as clean lines, and what is left of it as outlines."""
    along = np.array([math.cos(o["turn"]), math.sin(o["turn"])])
    if o["long"] < 1.3 and o["short"] < .42:
        x = (o["ring"] - o["at"]) @ along
        return [("paint_lines", [(o["at"] + along * (x.min() + .03)).tolist(), (o["at"] + along * (x.max() - .03)).tolist()], width(o["wide"]))]
    ys, xs = np.nonzero(o["one"])
    points = (np.stack([xs, ys], 1) + o["corner"] + .5) / FINE
    whole = bent(o, along, np.array([-along[1], along[0]]), points) if o["long"] > 1.3 else None
    if whole:
        return [whole]
    # Letters, arrows, bicycles and corner marks keep their shape.
    if o["long"] < 3:
        return [outline(o["ring"])]
    found, random = [], np.random.default_rng(1)
    while len(points) * CELL > .12 and len(found) < 60:
        next_ = straightest(points, random)
        if not next_:
            break
        found.append(next_[0])
        points = points[~next_[1]]
    if not found:
        return [outline(o["ring"])]
    rest = np.zeros(o["one"].shape, np.uint8)
    at = np.floor(points * FINE - o["corner"]).astype(int)
    rest[at[:, 1], at[:, 0]] = 1
    count, ids, stats, _ = cv2.connectedComponentsWithStats(rest, connectivity=4)
    for i in range(1, count):
        if stats[i, 4] * CELL > .09:
            rings, _ = cv2.findContours((ids == i).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
            found.append(outline((max(rings, key=len).reshape(-1, 2) + o["corner"]) / FINE))
    return found


def main():
    args = sys.argv[1:]
    look = args[args.index("--look") + 1:] if "--look" in args else []
    args = args[:args.index("--look")] if look else args
    city = args[0] if args else "berlin"
    folder = args[1] if len(args) > 1 else f".local/survey/{city}"
    pictures = f"{folder}/orthophoto"
    os.makedirs(pictures, exist_ok=True)
    driven, raised, roads = Layers(folder, DRIVEN), Layers(folder, RAISED), Layers(folder, ("map_roads",), half=True)
    low, far = np.min([s.bounds[:2] for s in driven.shapes], 0), np.max([s.bounds[2:] for s in driven.shapes], 0)
    tiles = [tuple(map(int, one.split("_"))) for one in look] or [(x, y) for x in range(int(low[0] // SIDE) * SIDE, int(far[0]) + 1, SIDE)
                                                              for y in range(int(low[1] // SIDE) * SIDE, int(far[1]) + 1, SIDE)]
    for tile in tiles:
        fetch(pictures, *tile)
    layers = {"paint_lines": [], "paint_areas": [], "coloured_areas": [], "parked_areas": []}
    for x, y in tiles:
        left, top, size = x - EDGE, y + SIDE + EDGE, (SIDE + 2 * EDGE) * PX
        high, surveyed = raised.mask(left, top, size) > 0, cv2.morphologyEx(driven.mask(left, top, size), cv2.MORPH_CLOSE, disc(5))
        surveyed[high] = 0
        road = cv2.erode(np.where(high, 0, surveyed | roads.mask(left, top, size)).astype(np.uint8), disc(7))
        if not road.any():
            continue
        image = photo(pictures, x, y)
        lanes, coated = coats(image, surveyed)
        shapes = [one for patch in patches(image, road, coated) for one in strokes(patch)]
        vehicles = parked(image, surveyed, shapes, coated)
        # What shines on a vehicle is no paint.
        bodies = [np.float32(ring) for _, ring, _ in vehicles]
        shapes = [s for s in shapes if not any(cv2.pointPolygonTest(b, tuple(map(float, np.mean(s[1], 0))), False) > 0 for b in bodies)] + lanes + vehicles
        for kind, points, wide in shapes:
            at = np.array(points)
            lon, lat = BACK.transform(left + at[:, 0], top - at[:, 1])
            line = np.stack([lon, lat], 1).round(7).tolist()
            layers[kind].append({"type": "Feature", "properties": {"look": wide},
                                 "geometry": {"type": "LineString", "coordinates": line} if kind == "paint_lines" else {"type": "Polygon", "coordinates": [line + line[:1]]}})
        print(x, y, len(shapes), flush=True)
        if look:
            image = cv2.resize(image, None, fx=2, fy=2, interpolation=cv2.INTER_CUBIC)
            cv2.imwrite(f"{folder}/look_{x}_{y}_photo.jpg", image)
            for kind, points, wide in shapes:
                colour = (255, 255, 0) if kind == "parked_areas" else (0, 255, 255) if kind == "coloured_areas" else (0, 255, 0) if kind == "paint_areas" else (0, 0, 255) if wide < .2 else (0, 160, 255) if wide < .4 else (255, 0, 255)
                cv2.polylines(image, [(np.array(points) * PX * 2).round().astype(np.int32)], kind != "paint_lines", colour, 1, cv2.LINE_AA)
            cv2.imwrite(f"{folder}/look_{x}_{y}_paint.jpg", image)
    if not look:
        for kind, features in layers.items():
            with open(f"{folder}/{kind}.json", "w") as file:
                json.dump({"type": "FeatureCollection", "features": features}, file)
            print(kind, len(features))


if __name__ == "__main__":
    main()
