"""The parked cars of the air picture: place, heading and paint of every car in the car-park rows of the resort."""
import math

import cv2
import numpy as np

from doral_photo_fit import AX0, AX1, AZ0, AZ1, H, W

U = 2.4
MX, MZ = (AX1 - AX0) * U / W, (AZ1 - AZ0) * U / H  # metres in one pixel
CAR_L, CAR_W, PITCH = 4.8, 1.95, 2.75
# Rows of car middles in picture pixels: start, end, heading of the cars in degrees from south towards east.
ROWS = [
    ((1182, 194), (1172, 357), 90), ((1197.5, 194), (1189.5, 347), 90),
    ((1238.5, 189), (1229.5, 353), 90), ((1278, 182), (1268.5, 286), 90),
    ((1141, 213), (1141, 219), 90), ((1141, 246), (1134, 336), 90),
    ((1173, 155), (1216, 155), 0),
    ((1069, 810), (1153, 922), 127), ((1035.5, 848.5), (1116, 987.5), 127), ((1050, 850), (1128, 972), 127),
]
SINGLES = [(1249.5, 197, 0), (1249.5, 218, 0), (1249, 237, 0), (1246, 273, 0), (1244.5, 293, 0), (1242.5, 310, 0),
           (1241.5, 331, 0), (1240.5, 350, 0), (1240, 372, 0), (1238.5, 393, 0),
           (1118, 558, 20), (1191, 556, 0), (1170, 605, 0), (1180, 605, 0), (1193, 607, 0), (1123, 929, 60)]


def _footprint(px, py, deg, grow=0.0):
    """Corner pixels of a car that heads `deg` from south (picture down) towards east."""
    dx, dz = math.sin(math.radians(deg)), math.cos(math.radians(deg))
    l, w = CAR_L / 2 + grow, CAR_W / 2 + grow
    return np.array([((a * l * dx + b * w * dz) / MX + px, (a * l * dz - b * w * dx) / MZ + py)
                     for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))], np.float32)


def photo_cars(img, level_of):
    """Returns the cars [x, z in hundredths, heading, r, g, b] and the mask of the pixels they stand on."""
    spots = []
    for (x0, y0), (x1, y1), deg in ROWS:
        run = math.hypot((x1 - x0) * MX, (y1 - y0) * MZ)
        n = max(1, round(run / PITCH))
        spots += [(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, deg) for i in range(n + 1)]
    cars, mask = [], np.zeros((H, W), np.uint8)
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    for k, (px, py, deg) in enumerate(spots + SINGLES):
        body = np.zeros((H, W), np.uint8)
        cv2.fillConvexPoly(body, _footprint(px, py, deg, -0.25).round().astype(np.int32), 255)
        rgb = img[body > 0][:, ::-1].astype(float)
        hue, sat = hsv[body > 0][:, 0], hsv[body > 0][:, 1]
        level = level_of(px, py)
        green = ((hue >= 28) & (hue <= 75) & (sat > 45)).mean()
        differs = ((abs(rgb.mean(1) - level) > 22) | (sat > 60)).mean()
        if k < len(spots) and (differs < 0.42 or green > 0.45):
            continue
        # The paint is the clearest part of the car: its windows and its shade pull a plain mean down.
        lum = rgb.mean(1)
        paint = np.median(rgb[lum >= np.percentile(lum, 60)], 0)
        if paint.max() - paint.min() < 26:
            paint[:] = paint.mean()
        cars += [round((AX0 + px / W * (AX1 - AX0)) * 100), round((AZ0 + py / H * (AZ1 - AZ0)) * 100),
                 (deg + (180 if (k * 7) % 5 > 2 else 0)) % 360, *(int(c) for c in paint.clip(22, 246))]
        cv2.fillConvexPoly(mask, _footprint(px, py, deg, 0.75).round().astype(np.int32), 255)
    return cars, mask
