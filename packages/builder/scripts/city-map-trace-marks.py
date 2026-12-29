# Reads the standard road markings out of a surveyed city's orthophoto: arrows, bicycles, BUS letters and the fields of
# cycle streets, each as one point with its kind, heading and size (paint_marks.json). What is left of the traced paint
# becomes clean strokes (paint_strokes.json): the lines that lie on asphalt and the bars among the loose shapes. Every
# other loose shape is left out. city-map-bake-survey.ts draws the marks as the clean shapes of city-map-marks.json.
# Runs after city-map-trace-photo.py, on its files.
# Usage:
#   python packages/builder/scripts/city-map-trace-marks.py berlin [folder]
import importlib.util
import json
import math
import os
import sys
from multiprocessing import Pool

import cv2
import numpy as np

spec = importlib.util.spec_from_file_location("trace_photo", os.path.join(os.path.dirname(os.path.abspath(__file__)), "city-map-trace-photo.py"))
photo = importlib.util.module_from_spec(spec)
spec.loader.exec_module(photo)
SIDE, PX, EDGE = photo.SIDE, photo.PX, photo.EDGE
with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "city-map-marks.json")) as file:
    SHAPES = json.load(file)  # kind: rings of [forward, right] in metres, round the middle
ROOM, REACH = .45, 1.3  # clear ground round a marking, and how far its middle may lie from where the trace found a piece
FITS = {"straight": .77, "right": .77, "left": .77, "straight-right": .77, "straight-left": .77, "every-way": .77, "bicycle": .86, "bicycle-long": .66, "bus": .54, "bay": .87, "speed-10": .64, "speed-20": .64, "speed-30": .64, "number-30": .7}
CONTRAST = {"bicycle": .33, "bicycle-long": .33, "bus": .33, "speed-10": .15, "speed-20": .15, "speed-30": .15, "number-30": .33}
EVEN = .8  # the share of the ground round a sign that is as light as the rest of it: what lies beside a car is not
GREY = 9  # how far from grey the ground round a sign may be
STANDS, BROWN, UNEVEN = .3, 7, 36  # how far paint stands out (0 to 1), and how brown and how unlike the ground beside it may be
SAND = .3  # the share of brown ground within three metres that makes a building site
# What is no sign but fits one a little: lane dashes, a line and rows of short dashes. A sign has to beat them.
PLAIN = [[[[a, w], [b, w], [b, -w], [a, -w]] for a, b in runs] for w in (.06, .125) for runs in (
    [(-1.5, 1.5)], [(-3, 3)], [(-.5, .5)], [(-2.5, -1.5), (-.5, .5), (1.5, 2.5)], [(-2.1, -1.6), (-1.2, -.7), (-.25, .25), (.7, 1.2), (1.6, 2.1)], [(-3, 0)], [(0, 3)], [(-2.5, 2.5)])]


def model(rings):
    """A marking as the photo would show it, forward up."""
    points = np.concatenate([np.array(r) for r in rings])
    half = np.abs(points).max(0) + ROOM
    w, h = int(math.ceil(half[1] * PX)) * 2 + 1, int(math.ceil(half[0] * PX)) * 2 + 1
    big = np.zeros((h * 8, w * 8), np.uint8)
    for ring in rings:
        at = np.array(ring)
        cv2.fillPoly(big, [np.stack([(at[:, 1] * PX + w / 2) * 8, (h / 2 - at[:, 0] * PX) * 8], 1).round().astype(np.int32)], 255)
    small = cv2.resize(big, (w, h), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
    return np.minimum(1, cv2.GaussianBlur(small, (0, 0), 1) * 1.3)


ARROWS = [kind for kind in SHAPES if kind not in ("bicycle", "bicycle-long", "bay")]
NUMBERS = {kind: model(SHAPES[kind][2:]) for kind in SHAPES if kind.startswith("speed-")}
MODELS, PLAINS = {kind: model(rings) for kind, rings in SHAPES.items()}, [model(rings) for rings in PLAIN]


def shine(image):
    """How much a pixel stands out as white paint from the ground round it, 0 to 1."""
    lab = cv2.cvtColor(image, cv2.COLOR_BGR2LAB)
    light = lab[..., 0].astype(np.float32)
    base = cv2.blur(cv2.morphologyEx(lab[..., 0], cv2.MORPH_OPEN, photo.disc(11)).astype(np.float32), (5, 5))
    return np.clip((light - base) / 45, 0, 1), lab


def headings(at, lines):
    """The ways a marking can point here: along the longer lines round it."""
    near = lines[np.hypot(lines[:, 0] - at[0], lines[:, 1] - at[1]) < 14] if len(lines) else lines
    if not len(near):
        return []
    votes = np.zeros(60)
    np.add.at(votes, (near[:, 2] // 3).astype(int) % 60, near[:, 3])
    votes = votes + np.roll(votes, 1) + np.roll(votes, -1)
    first = int(votes.argmax())
    out, rest = [first], votes.copy()
    for k in range(-8, 9):
        rest[(first + k) % 60] = 0
    if rest.max() > .3 * votes.max():
        out.append(int(rest.argmax()))
    return [k * 3 + 1.5 for k in out]


def best_fit(power, at, ways, kinds, ease=0.):
    """The marking that fits best round a place: fit, kind, place and heading (degrees from north, clockwise)."""
    best, size = (0, "", at, 0.), 92
    for way in ways:
        for turn in (way + side + small for side in (0, 180) for small in (-6, -3, 0, 3, 6)):
            # Forward up: turn the photo by the heading round the place.
            spin = cv2.getRotationMatrix2D((float(at[0]), float(at[1])), turn, 1)
            spin[:, 2] += [size / 2 - at[0], size / 2 - at[1]]
            window = cv2.warpAffine(power, spin, (size, size), flags=cv2.INTER_LINEAR)
            if window.max() < .3:
                continue
            for kind in kinds:
                shape = MODELS[kind]
                value, x, y = fit(window, shape, size / 2 - .5, size / 2 - .5, int(REACH * PX))
                # A sign has to beat plain dashes and lines at its own place.
                if value > max(best[0], FITS[kind] - ease) and value > max(fit(window, one, x, y, 4)[0] for one in PLAINS) + .02:
                    best = (value, kind, cv2.invertAffineTransform(spin) @ [x, y, 1], turn % 360)
    return best


def number(power, at, turn):
    """The number in a speed's oval, by its first digit alone."""
    spin = cv2.getRotationMatrix2D((float(at[0]), float(at[1])), turn, 1)
    spin[:, 2] += [46 - at[0], 46 - at[1]]
    window = cv2.warpAffine(power, spin, (92, 92), flags=cv2.INTER_LINEAR)
    return max(NUMBERS, key=lambda kind: fit(window, NUMBERS[kind], 45.5, 45.5, 3)[0])


def fit(window, shape, x, y, reach):
    """How well a shape fits with its middle within a reach of a place, and where it fits best."""
    h, w = shape.shape
    x0, y0 = [int(np.clip(round(c - (n - 1) / 2) - reach, 0, window.shape[0] - n)) for c, n in ((x, w), (y, h))]
    room = window[y0:round(y + (h - 1) / 2) + reach + 1, x0:round(x + (w - 1) / 2) + reach + 1]
    _, value, _, (dx, dy) = cv2.minMaxLoc(cv2.matchTemplate(room, shape, cv2.TM_CCOEFF_NORMED))
    return value, x0 + dx + (w - 1) / 2, y0 + dy + (h - 1) / 2


def contrast(power, kind, at, turn):
    """How far a fitted marking's paint stands out from the ground between and round its strokes, in the photo's own strength."""
    shape = np.zeros(power.shape, np.uint8)
    rings = [r.astype(np.float32) for r in lay(kind, at, turn)]
    cv2.fillPoly(shape, [r.round().astype(np.int32) for r in rings], 1)
    hull = np.zeros_like(shape)
    cv2.fillPoly(hull, [cv2.convexHull(np.concatenate(rings)).round().astype(np.int32)], 1)
    off = (cv2.dilate(hull, photo.disc(7)) > 0) & (cv2.dilate(shape, photo.disc(3)) == 0)
    if not off.any():
        return 0.
    # An arrow counts by its weakest part, so that a dash alone is no arrow.
    weakest = 1.
    for part in rings if kind not in CONTRAST else [None]:
        own = shape if part is None else cv2.fillPoly(np.zeros_like(shape), [part.round().astype(np.int32)], 1)
        weakest = min(weakest, power[own > 0].mean()) if own.any() else weakest
    return float(weakest - power[off].mean())


def fields(image, lab):
    """The signs of cycle streets: a cream field with a blue disc and the word behind it. Middle, heading, and the field's and
    the disc's length and width in metres, with how far the disc lies ahead of the field's middle."""
    light, blue = lab[..., 0], ((lab[..., 2] < 123) & (lab[..., 0] > 50) & (lab[..., 0] < 185) & (lab[..., 1] < 142)).astype(np.uint8)
    blue = cv2.morphologyEx(cv2.morphologyEx(blue, cv2.MORPH_CLOSE, photo.disc(7)), cv2.MORPH_OPEN, photo.disc(5))
    count, parts, stats, _ = cv2.connectedComponentsWithStats(blue)
    out = []
    for i in range(1, count):
        x, y, w, h, area = stats[i]
        if not (100 < area < 700 and max(w, h) < 42) or min(x, y) < 40 or x + w + 40 > image.shape[1] or y + h + 40 > image.shape[0]:
            continue
        window = np.s_[y - 32:y + h + 32, x - 32:x + w + 32]
        disc = (parts[window] == i).astype(np.uint8)
        pale = ((light[window] > 128) & (lab[..., 2][window] > 121)).astype(np.uint8) | cv2.dilate(disc, photo.disc(3))
        pale = cv2.morphologyEx(cv2.morphologyEx(pale, cv2.MORPH_CLOSE, photo.disc(3)), cv2.MORPH_OPEN, photo.disc(13))
        _, own = cv2.connectedComponents(pale)
        cy, cx = np.argwhere(disc).mean(0)
        if not own[int(cy), int(cx)]:
            continue
        own = (own == own[int(cy), int(cx)]).astype(np.uint8)
        (fx, fy), size, turn = cv2.minAreaRect(np.argwhere(own)[:, ::-1].astype(np.float32))
        long, wide = max(size) + 1, min(size) + 1
        beyond = (cv2.dilate(own, photo.disc(9)) > 0) & (cv2.dilate(own, photo.disc(3)) == 0)
        cream = (own > 0) & (cv2.dilate(disc, photo.disc(5)) == 0)
        if not (39 < long < 58 and 17 < wide < 31 and own.sum() > .8 * long * wide and np.median(light[window][beyond]) < 122 and cream.any()
                and np.percentile(lab[..., 2][window][disc > 0], 30) < 121 and np.median(lab[..., 2][window][cream]) > 125):
            continue
        a = math.radians(turn if size[0] >= size[1] else turn + 90)
        along = np.array([math.cos(a), math.sin(a)])
        ahead = float(np.dot([cx - fx, cy - fy], along))
        along, ahead = (along, ahead) if ahead >= 0 else (-along, -ahead)
        spots = (np.argwhere(disc)[:, ::-1] - [cx, cy]) @ np.stack([along, [-along[1], along[0]]], 1)
        reach = np.percentile(np.abs(spots), 97, 0) * 2
        if not (.25 < ahead / PX < .9 and 16 < reach[0] < 34 and reach[1] > 7):
            continue
        out.append((np.array([fx + x - 32, fy + y - 32]), math.degrees(math.atan2(along[0], -along[1])) % 360, [round(float(v) / PX, 2) for v in (long, wide, *reach, ahead)]))
    return out


def even(power, lab, kind, at, turn):
    """The share of the ground round a marking that is of one lightness, other paint aside; none when it is green or brown."""
    hull = np.zeros(power.shape, np.uint8)
    cv2.fillPoly(hull, [cv2.convexHull(np.concatenate(lay(kind, at, turn)).astype(np.float32)).round().astype(np.int32)], 1)
    ground = lab[(cv2.dilate(hull, photo.disc(13)) > 0) & (cv2.dilate(hull, photo.disc(3)) == 0) & (cv2.dilate(power, photo.disc(3)) < .3)].astype(float)
    if len(ground) < 40 or np.abs(np.median(ground[:, 1:], 0) - 128).max() > GREY:
        return 0.
    return float((np.abs(ground[:, 0] - np.median(ground[:, 0])) < 9).mean())


def lay(kind, at, turn):
    """A marking's outline on the photo, in pixels."""
    a, rings = math.radians(turn), [np.array(r) for r in SHAPES[kind]]
    return [np.stack([at[0] + (r[:, 0] * math.sin(a) + r[:, 1] * math.cos(a)) * PX, at[1] - (r[:, 0] * math.cos(a) - r[:, 1] * math.sin(a)) * PX], 1) for r in rings]


def flat(folder, name):
    """A traced layer in the photo's own metres: points and look of each piece."""
    with open(f"{folder}/{name}.json") as file:
        features = json.load(file)["features"]
    out = []
    for feature in features:
        line = feature["geometry"]["coordinates"]
        out.append(np.array(line if feature["geometry"]["type"] == "LineString" else line[0][:-1]))
    if not out:
        return [], []
    x, y = photo.TO.transform(*np.concatenate(out).T[:2])
    ends = np.cumsum([len(p) for p in out])[:-1]
    return np.split(np.stack([x, y], 1), ends), [f["properties"]["look"] for f in features]


def bar(ring):
    """A loose shape as one clean bar, when it is one: its ends and width."""
    (cx, cy), (rw, rh), turn = cv2.minAreaRect(np.float32(ring))
    long, short = max(rw, rh), min(rw, rh)
    area = abs(cv2.contourArea(np.float32(ring)))
    if not (.45 < long < 7 and .07 < area / max(long, .1) < .7 and area > .58 * long * short and long > 1.6 * short):
        return None
    a = math.radians(turn if rw >= rh else turn + 90)
    to = np.array([math.cos(a), math.sin(a)]) * (long / 2 - .03)
    return [[cx, cy] - to, [cx, cy] + to], photo.width(area / long)


def painted(power, lab, sand, points):
    """Whether a stroke is paint on asphalt: it stands out along its length, and the ground on both sides of it is alike
    and grey. The edge of a fence, a trench or a car has two sides, and sand is brown."""
    a, b = points[0], points[-1]
    x, y = np.clip(((a + b) / 2).astype(int), 0, power.shape[0] - 1)
    if sand[y, x] > SAND:
        return False
    length = max(np.hypot(*(b - a)), .01)
    along = (b - a) / length
    at = a + np.linspace(.1, .9, max(3, int(length / PX * 4)))[:, None] * (b - a)

    def read(image, off):
        p = np.clip((at + np.array([-along[1], along[0]]) * off * PX).round().astype(int), 0, power.shape[0] - 1)
        return image[p[:, 1], p[:, 0]].astype(float)
    sides = [[np.median(read(lab[..., layer], off)) for off in (-.5, .5)] for layer in (0, 2)]
    stands = float(np.median(np.maximum.reduce([read(power, off) for off in (-.1, 0, .1)])))
    return stands > STANDS and max(sides[1]) - 128 < BROWN and abs(sides[0][0] - sides[0][1]) < UNEVEN


def work(job):
    folder, x, y, lines, areas, coats = job
    left, top = x - EDGE, y + SIDE + EDGE
    image = photo.photo(f"{folder}/orthophoto", x, y)
    if not image.any():
        return [], [], [True] * len(lines)
    power, lab = shine(image)
    here = lambda ring: (ring - [left, top]) * [PX, -PX]
    coated = np.zeros(power.shape, np.uint8)
    for ring in coats:
        cv2.fillPoly(coated, [here(ring).round().astype(np.int32)], 1)
    # A coloured coat is no sand.
    lab[..., 2][cv2.dilate(coated, photo.disc(9)) > 0] = 128
    sand = cv2.blur((lab[..., 2] > 130).astype(np.float32), (61, 61))
    lines, areas = [here(p) for p in lines], [here(p) for p in areas]
    ends = np.array([[*p[0], *p[-1]] for p in lines]).reshape(-1, 4)
    to, middles = ends[:, 2:] - ends[:, :2], (ends[:, 2:] + ends[:, :2]) / 2
    long = np.hypot(*to.T) / PX
    axes = np.stack([middles[:, 0] / PX, middles[:, 1] / PX, np.degrees(np.arctan2(to[:, 0], -to[:, 1])) % 180, long], 1)[long > 1.8]
    spots = [p.mean(0) for p in areas if np.hypot(*np.ptp(p, 0)) > .5 * PX] + [m for m, l in zip(middles, long) if 3.4 < l < 5.6]
    # The trace leaves out what is painted on a coloured coat.
    count, _, stats, centres = cv2.connectedComponentsWithStats(cv2.dilate(((power > .3) & (cv2.erode(coated, photo.disc(5)) > 0)).astype(np.uint8), photo.disc(5)))
    on_coats = [centres[i] for i in range(1, count) if stats[i, 4] > 50]
    marks, taken = [], np.zeros(power.shape, np.uint8)
    for at, turn, size in fields(image, lab):
        a = math.radians(turn)
        ahead, aside = np.array([math.sin(a), -math.cos(a)]) * size[0] * PX / 2, np.array([math.cos(a), math.sin(a)]) * size[1] * PX / 2
        cv2.fillPoly(taken, [np.array([at + ahead + aside, at + ahead - aside, at - ahead - aside, at - ahead + aside]).round().astype(np.int32)], 1)
        marks.append(("cycle-street", at, turn, size))
    found, tried = [], set()
    for at in spots + on_coats:
        key = tuple((np.array(at) / 6).round().astype(int))
        if key in tried or not EDGE * PX * .5 < min(at) <= max(at) < power.shape[0] - EDGE * PX * .5:
            continue
        tried.add(key)
        ways = headings(np.array(at) / PX, axes)
        value, kind, place, turn = best_fit(power, at, ways, ARROWS)
        if not kind:
            # A bicycle on a coat also faces who crosses it, and it is longer there.
            both, on = ways + [way + 90 for way in ways], coated[int(at[1]), int(at[0])]
            for kinds in (("bay",), *((("bicycle-long",),) if on else ()), ("bicycle",)):
                value, kind, place, turn = best_fit(power, at, both, kinds, .06 if on else 0)
                if kind:
                    break
        if kind.startswith("speed-"):
            kind = number(power, place, turn)
        elif kind in CONTRAST | {"bay": 0} and not coated[int(at[1]), int(at[0])] and even(power, lab, kind, place, turn) < EVEN:
            continue
        if kind and sand[int(place[1]), int(place[0])] < SAND and contrast(power, kind, place, turn) > CONTRAST.get(kind, .52):
            found.append((value, kind, place, turn))
    for value, kind, place, turn in sorted(found, key=lambda one: -one[0]):
        own = np.zeros_like(taken)
        cv2.fillPoly(own, [cv2.convexHull(np.concatenate(lay(kind, place, turn)).astype(np.float32)).astype(np.int32)], 1)
        if (own & taken).sum() > .15 * own.sum():
            continue
        taken |= cv2.dilate(own, photo.disc(5))
        marks.append((kind, place, turn, [round(float(value), 2)]))
    inside = lambda p: 0 <= p[0] / PX - EDGE < SIDE and 0 <= p[1] / PX - EDGE < SIDE
    covered = lambda p: taken[tuple(np.clip(np.array(p).round().astype(int), 0, power.shape[0] - 1))[::-1]] > 0
    bars = []
    for ring in areas:
        one = bar(ring / PX) if inside(ring.mean(0)) and not covered(ring.mean(0)) else None
        if one and painted(power, lab, sand, np.array(one[0]) * PX):
            bars.append((np.array(one[0]) * [1, -1] + [left, top], one[1]))
    kept = [not covered((line[0] + line[-1]) / 2) and painted(power, lab, sand, line) for line in lines]
    return [(kind, p / PX * [1, -1] + [left, top], turn, size) for kind, p, turn, size in marks if inside(p)], bars, kept


def main():
    args = sys.argv[1:]
    city = args[0] if args else "berlin"
    folder = args[1] if len(args) > 1 else f".local/survey/{city}"
    (lines, looks), (areas, _), (coats, _) = [flat(folder, name) for name in ("paint_lines", "paint_areas", "coloured_areas")]
    tile = lambda points: tuple((np.floor(points.mean(0) / SIDE) * SIDE).astype(int))
    of = {}
    for kind, pieces in enumerate((lines, areas)):
        for i, points in enumerate(pieces):
            of.setdefault(tile(points), ([], []))[kind].append(i)
    spans = [(ring.min(0) - EDGE, ring.max(0) + EDGE) for ring in coats]
    keys = sorted({(x, y) for x, y in of} | {tile(ring) for ring in coats})
    jobs, own = [], []
    for x, y in keys:
        near = [(dx, dy) for dx in (0, -SIDE, SIDE) for dy in (0, -SIDE, SIDE)]
        close = lambda pieces, kind: [i for dx, dy in near for i in of.get((x + dx, y + dy), ([], []))[kind]
                                      if x - EDGE < pieces[i].mean(0)[0] < x + SIDE + EDGE and y - EDGE < pieces[i].mean(0)[1] < y + SIDE + EDGE]
        some = close(lines, 0)
        own.append((some, len(of.get((x, y), ([], []))[0])))
        jobs.append((folder, int(x), int(y), [lines[i] for i in some], [areas[i] for i in close(areas, 1)],
                     [ring for ring, (low, high) in zip(coats, spans) if low[0] < x + SIDE and high[0] > x and low[1] < y + SIDE and high[1] > y]))
    marks, strokes = [], []
    back = lambda points: np.stack(photo.BACK.transform(*np.atleast_2d(points).T), 1).round(7).tolist()

    def compass(at, turn):
        """A heading on the photo's grid as one from true north."""
        a = math.radians(turn)
        (east, north), (to_east, to_north) = np.stack(photo.BACK.transform(*np.stack([at, at + np.array([math.sin(a), math.cos(a)]) * 50]).T), 1)
        return round(math.degrees(math.atan2((to_east - east) * math.cos(math.radians(north)), to_north - north)) % 360, 1)
    with Pool(4) as pool:
        for (some, mine), (found, bars, kept) in zip(own, pool.imap(work, jobs, 4)):
            marks += [{"type": "Feature", "properties": {"look": kind, "heading": compass(at, turn), "size": size}, "geometry": {"type": "Point", "coordinates": back(at)[0]}} for kind, at, turn, size in found]
            # The tile's own lines come first.
            strokes += [(lines[i], looks[i]) for i, good in list(zip(some, kept))[:mine] if good] + bars
    tally = {}
    for mark in marks:
        tally[mark["properties"]["look"]] = tally.get(mark["properties"]["look"], 0) + 1
    print(tally, "lines and bars", len(strokes), "of", len(lines), "lines and", len(areas), "loose shapes")
    for name, features in (("paint_marks", marks), ("paint_strokes", [{"type": "Feature", "properties": {"look": wide}, "geometry": {"type": "LineString", "coordinates": back(line)}} for line, wide in strokes])):
        with open(f"{folder}/{name}.json", "w") as file:
            json.dump({"type": "FeatureCollection", "features": features}, file)


if __name__ == "__main__":
    main()
