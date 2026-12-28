# Reads what lies between a surveyed city's streets and houses: the ground of churchyards, parks, cemeteries and
# courtyards (yard_areas.json: lawn, soil, path or paved, each piece over the ones before it) and the trees there that no
# register knows, with their heights (yard_trees.json). From the open orthophoto (city-map-trace-photo.py), the city's
# height models of the surface and of the ground (1 m), its green areas and the open map's greens and paths.
# Runs after city-map-bake-survey-fetch.ts and city-map-trace-photo.py, on their files.
# Usage:
#   python packages/builder/scripts/city-map-trace-yards.py berlin [folder]
import glob
import importlib.util
import json
import os
import sys
import zipfile

import cv2
import numpy as np
from shapely import buffer, transform
from shapely.geometry import shape

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("photo", os.path.join(HERE, "city-map-trace-photo.py"))
photo = importlib.util.module_from_spec(spec)
spec.loader.exec_module(photo)

CELL = .5
SURVEY = (*photo.DRIVEN, *photo.RAISED, "by_gehwegueberfahrt")
CANOPY, TREE = 2.5, 5  # how high a plant stands over the ground to hide it, and to be a tree (m)
LEAST = {"lawn": 20, "soil": 12, "path": 12, "paved": 6}  # the smallest piece of each ground (square metres)
WIDE = {"footway": 2, "path": 1.4, "pedestrian": 4, "steps": 2, "track": 2.6, "service": 3.4}
HARD = {"asphalt", "paved", "concrete", "paving_stones", "sett", "cobblestone", "concrete:plates", "unhewn_cobblestone"}


def heights(folder, kind, left, top, wide, deep):
    out = np.zeros((deep, wide), np.float32)
    for path in glob.glob(f"{folder}/heights/{kind}_*.zip"):
        with zipfile.ZipFile(path) as file:
            east, north, up = np.array(file.read(file.namelist()[0]).split(), np.float64).reshape(-1, 3).T
        column, row = np.floor(east - left).astype(int), np.floor(top - north).astype(int)
        inside = (column >= 0) & (column < wide) & (row >= 0) & (row < deep)
        out[row[inside], column[inside]] = up[inside]
    return out


def main():
    city = sys.argv[1] if len(sys.argv) > 1 else "berlin"
    folder = sys.argv[2] if len(sys.argv) > 2 else os.path.join(".local/survey", city)
    corners = np.array([[int(n) for n in os.path.basename(p)[:-4].split("_")] for p in glob.glob(f"{folder}/orthophoto/*_*.jpg")])
    (left, low), (right, high) = corners.min(0), corners.max(0) + photo.SIDE
    wide, deep = int((right - left) / CELL), int((high - low) / CELL)
    image, side = np.zeros((deep, wide, 3), np.uint8), int(photo.SIDE / CELL)
    for x, y in corners:
        one = cv2.imread(f"{folder}/orthophoto/{x}_{y}.jpg")
        r, c = int((high - y - photo.SIDE) / CELL), int((x - left) / CELL)
        if one is not None:
            image[r:r + side, c:c + side] = cv2.resize(one, (side, side), interpolation=cv2.INTER_AREA)
    tall = heights(folder, "DOM1", left, high, right - left, high - low) - heights(folder, "DGM1", left, high, right - left, high - low)
    over = cv2.resize(tall, (wide, deep), interpolation=cv2.INTER_NEAREST)

    def features(name):
        with open(f"{folder}/{name}.json") as file:
            return json.load(file)["features"]

    flat = lambda geometry: transform(shape(geometry), lambda p: np.stack(photo.TO.transform(p[:, 0], p[:, 1]), 1))
    cells = lambda ring: ((np.array(ring.coords)[:, :2] - [left, high]) / [CELL, -CELL]).round().astype(np.int32)

    def fill(shapes):
        out = np.zeros((deep, wide), np.uint8)
        for one in shapes:
            for part in getattr(one, "geoms", [one]):
                if part.geom_type == "Polygon" and not part.is_empty:
                    # A hole counts only inside its own outline.
                    cv2.fillPoly(out, [cells(part.exterior), *map(cells, part.interiors)], 1) if not part.interiors else out.__ior__(cv2.fillPoly(np.zeros_like(out), [cells(ring) for ring in (part.exterior, *part.interiors)], 1))
        return out

    ground = {}
    for feature in features("map_ground"):
        ground.setdefault(feature["properties"]["look"], []).append(flat(feature["geometry"]))
    streets = fill([flat(f["geometry"]) for name in SURVEY for f in features(name)])
    # Some houses stand only in the city's register, and a roof is as tall as a crown. What lies underground (1200) is no house.
    registered = [flat(f["geometry"]) for f in features("houses") if str(f["properties"].get("lag")) != "1200"]
    houses, taken = fill(ground["house"] + registered), fill(ground["water"] + ground["cover"])
    free = (streets | houses | taken) == 0
    greens = features("open_greens")
    formal = fill([flat(f["geometry"]) for f in greens if f["geometry"]["type"] != "LineString"]) > 0
    lines = [(flat(f["geometry"]), f["properties"]) for f in greens if f["geometry"]["type"] == "LineString"]
    trail = lambda hard: fill([buffer(line, WIDE[p["look"]] / 2, cap_style="flat") for line, p in lines if (p.get("surface", "") in HARD) == hard]) > 0

    near = cv2.dilate(houses, photo.disc(5)) > 0
    canopy = cv2.morphologyEx(((over > CANOPY) & ~near).astype(np.uint8), cv2.MORPH_OPEN, photo.disc(5)) > 0
    lab = cv2.GaussianBlur(cv2.cvtColor(image, cv2.COLOR_BGR2LAB), (0, 0), 1.6).astype(np.float32)
    light, red, yellow = lab[..., 0], lab[..., 1] - 128, lab[..., 2] - 128
    plant = yellow - 1.3 * red  # high on grass and leaves, about nought on stone and earth
    smooth = lambda mask, size: cv2.morphologyEx(cv2.morphologyEx(mask.astype(np.uint8), cv2.MORPH_CLOSE, photo.disc(size)), cv2.MORPH_OPEN, photo.disc(size)) > 0
    living = plant > 7
    lawn = smooth(free & (living | canopy), 5)
    # Trodden earth and gravel are redder than plants; bare crowns in the photo of early spring let them through.
    earth = cv2.morphologyEx((formal & free & ~near & (red > 2) & (plant < 6)).astype(np.uint8), cv2.MORPH_OPEN, photo.disc(3)) > 0
    grey = smooth(free & ~living & ~canopy & (yellow < 5), 7)
    pale = smooth(free & ~living & ~canopy & (light > 150) & (yellow > 7), 7)  # the light gravel of promenades
    lawn |= formal & free & ~grey & ~pale
    looks = {
        "paved": free, "lawn": lawn, "soil": earth & (light < 95), "path": (earth & (light >= 95)) | trail(False) & lawn | pale, "hard": trail(True) & lawn,
    }
    areas = []
    back = lambda ring: np.stack(photo.BACK.transform(*np.array(ring, float).T), 1).round(7).tolist()
    for look, mask in looks.items():
        kind = "paved" if look == "hard" else look
        # Every piece reaches a cell under what lies beside it, so no gap stays between two of them.
        mask = cv2.dilate((mask & (cv2.dilate(free.astype(np.uint8), photo.disc(3)) > 0)).astype(np.uint8), photo.disc(3) if look in ("paved", "lawn") else photo.disc(1))
        count, names, stats, _ = cv2.connectedComponentsWithStats(mask, connectivity=4)
        small = stats[:, 4] * CELL ** 2 < LEAST[kind]
        small[0] = True
        mask = (~small[names]).astype(np.uint8)
        # Tiles of 100 m keep each piece small.
        step = int(100 / CELL)
        for r in range(0, deep, step):
            for c in range(0, wide, step):
                block = cv2.copyMakeBorder(mask[r:r + step + 1, c:c + step + 1], 1, 1, 1, 1, cv2.BORDER_CONSTANT)
                found, order = cv2.findContours(block, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_SIMPLE)
                if order is None:
                    continue
                for i, ring in enumerate(found):
                    if order[0][i][3] >= 0 or cv2.contourArea(ring) * CELL ** 2 < 3:
                        continue
                    rings, hole = [ring], order[0][i][2]
                    while hole >= 0:
                        if cv2.contourArea(found[hole]) * CELL ** 2 > 3:
                            rings.append(found[hole])
                        hole = order[0][hole][0]
                    rings = [cv2.approxPolyDP(one, 1.1, True)[:, 0] for one in rings]
                    rings = [one for one in rings if len(one) > 2]
                    if not rings:
                        continue
                    middle = light[r:r + step + 1, c:c + step + 1][block[1:-1, 1:-1] > 0]
                    place = [[*back((one - 1 + [c, r] + .5) * [CELL, -CELL] + [left, high])] for one in rings]
                    areas.append({"type": "Feature", "properties": {"look": kind, "light": int(np.median(middle))}, "geometry": {"type": "Polygon", "coordinates": [[*one, one[0]] for one in place]}})

    # Trees: the tops of the canopy, the highest first, clear of the ones the map has.
    known = np.array([photo.TO.transform(*f["geometry"]["coordinates"]) for f in features("map_trees")])
    room = free | (fill(ground["park"]) > 0) & (streets == 0)
    crown = np.where(cv2.resize((canopy & room).astype(np.uint8), (right - left, high - low), interpolation=cv2.INTER_NEAREST) > 0, tall, 0)
    crown = cv2.GaussianBlur(np.minimum(crown, 32), (0, 0), 1.1)
    peaks = np.argwhere((crown == cv2.dilate(crown, photo.disc(5))) & (crown > TREE))
    peaks = peaks[np.argsort(-crown[tuple(peaks.T)])]
    cell, taken_by, trees = 9, {}, []
    for x, y in known:
        taken_by.setdefault((int(x // cell), int(y // cell)), []).append((x, y, 3.5))
    for r, c in peaks:
        x, y, height = left + c + .5, high - r - .5, float(crown[r, c])
        apart, key = min(9, max(4.5, .4 * height)), (int(x // cell), int(y // cell))
        if any(np.hypot(x - a, y - b) < max(apart, d) for i in (-1, 0, 1) for j in (-1, 0, 1) for a, b, d in taken_by.get((key[0] + i, key[1] + j), [])):
            continue
        taken_by.setdefault(key, []).append((x, y, apart))
        lon, lat = photo.BACK.transform(x, y)
        trees.append({"type": "Feature", "properties": {"height": round(height, 1)}, "geometry": {"type": "Point", "coordinates": [round(lon, 7), round(lat, 7)]}})
    for name, found in (("yard_areas", areas), ("yard_trees", trees)):
        with open(f"{folder}/{name}.json", "w") as file:
            json.dump({"type": "FeatureCollection", "features": found}, file)
    tally = {}
    for area in areas:
        tally[area["properties"]["look"]] = tally.get(area["properties"]["look"], 0) + 1
    print(tally, "points", sum(len(ring) for a in areas for ring in a["geometry"]["coordinates"]), "trees", len(trees), "beside", len(known))
    if "--look" in sys.argv:
        np.savez_compressed(f"{folder}/yard_look.npz", image=image, plant=plant, red=red, yellow=yellow, canopy=canopy, corner=[left, high])


if __name__ == "__main__":
    main()
