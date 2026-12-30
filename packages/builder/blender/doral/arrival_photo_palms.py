"""The palm trunks of the photo, read from the photo with its solved camera.

Each trunk is a line of (u, v, width) in pixels of the 1024 x 399 photo, from the foot up. The line stands at the depth
of its foot, so our picture shows the same place, lean, curve and thickness. The finished library crowns sit on top.
"""
import json
import math
import os

import bpy
import numpy as np
from mathutils import Vector

PARTS = os.environ.get("DORAL_PARTS", "")
SCANS = os.path.join(PARTS, "scanned-textures")
PALMS_JSON = os.path.join(PARTS, "entrance-porch/arrival-palms.json")

# Where the trunk of each library palm meets its crown (metres in the part), and the part of its own height above it.
CROWN_AT = {
    "royal-palm-a": (0.42, -1.12, 11.6), "royal-palm-b": (1.72, -0.05, 6.6), "royal-palm-c": (-1.62, -1.16, 11.2),
    "royal-palm-d": (1.72, -1.24, 11.8), "royal-palm-e": (-1.85, 0.39, 11.2), "royal-palm-f": (-0.52, -1.12, 11.1), "date-palm": (0.0, 0.0, 4.1),
}
COCONUT, COCONUT_DARK, ROYAL, ROYAL_MOSS = range(4)  # columns of the bark picture

# key, bark column, start of the bark picture (0 = most moss), foot (x, y) or distance or None, crown part, crown scale, crown foot height, line
TRUNKS = [
    ("l1", COCONUT, 0.00, None, "royal-palm-d", 0.92, 13.0, [(38, 262, 24), (36, 240, 18), (33, 200, 17), (29, 100, 16), (25, 0, 15)]),
    ("l2", COCONUT, 0.10, (36.31, -7.89), "royal-palm-c", 0.90, 12.8, [(99, 243, 18), (100, 225, 13), (102, 200, 12), (107, 150, 12), (112, 100, 12), (123, 0, 10)]),
    ("l3", ROYAL, 0.05, None, "royal-palm-a", 0.86, 13.0, [(190, 231, 21), (191, 200, 18), (192, 100, 17), (193, 0, 18)]),
    ("l4", COCONUT_DARK, 0.00, None, "royal-palm-c", 0.92, 12.6, [(290, 239, 15), (292, 210, 12), (297, 150, 11), (303, 100, 10), (307, 0, 9)]),
    ("l5", COCONUT_DARK, 0.05, (31.75, -0.72), "royal-palm-d", 0.88, 12.6, [(393, 232, 11), (391, 200, 9), (384, 150, 8), (373, 100, 8), (366, 50, 8), (362, 0, 8)]),
    ("l6", COCONUT, 0.00, None, "royal-palm-c", 0.95, 13.2, [(417, 254, 20), (420, 225, 15), (425, 190, 13), (431, 150, 12), (441, 90, 12), (449, 0, 12)]),
    ("l7", COCONUT, 0.16, (37.44, 1.06), "royal-palm-d", 0.92, 13.0, [(461, 240, 14), (465, 215, 11), (475, 160, 10), (484, 100, 9), (494, 0, 9)]),
    ("l8", COCONUT, 0.08, (32.80, 3.24), "royal-palm-d", 0.86, 11.8, [(517, 232, 13), (517, 215, 8), (517, 160, 7), (517, 80, 8), (522, 30, 7), (527, 0, 7)]),
    # on the island behind the red bed; the bed hides their feet
    ("i1", ROYAL_MOSS, 0.10, 60.0, "royal-palm-f", 1.0, 17.4, [(178, 190, 7), (178, 120, 7), (178, 50, 7)]),
    ("i2", COCONUT, 0.12, 60.0, "royal-palm-c", 0.86, 16.6, [(229, 194, 5), (223, 175, 4), (216, 150, 4), (211, 100, 3.5), (210, 55, 3.5)]),
    ("i3", COCONUT, 0.16, 60.0, "royal-palm-d", 0.88, 16.2, [(248, 194, 5), (248, 130, 4), (243, 55, 3.5)]),
    ("i4", COCONUT, 0.20, 60.0, "royal-palm-d", 0.86, 17.0, [(252, 194, 5), (257, 155, 4), (261, 120, 3.5), (262, 50, 3.5)]),
    ("i5", ROYAL, 0.12, 60.0, "royal-palm-a", 1.02, 18.6, [(279, 197, 9), (278, 100, 8), (277, 20, 8)]),
    ("i6", COCONUT, 0.14, 60.0, "royal-palm-c", 0.88, 17.2, [(318, 192, 6), (326, 150, 4.5), (330, 100, 4), (333, 45, 4)]),
    # behind the right kerb and the hedge
    ("r1", ROYAL, 0.10, (12.70, 10.38), "royal-palm-a", 0.88, 13.8, [(571, 212, 11), (574, 150, 10), (575, 100, 10), (573, 15, 8)]),
    ("r2", ROYAL, 0.18, (8.6, 11.8), "royal-palm-f", 0.84, 12.8, [(585, 208, 8), (587, 150, 7), (588, 100, 8), (589, 40, 7)]),
    ("r3", ROYAL_MOSS, 0.00, (17.22, 10.29), "royal-palm-f", 0.84, 12.4, [(590, 217, 11), (593, 190, 9), (596, 160, 9), (598, 100, 10), (600, 35, 7)]),
    ("r4", ROYAL, 0.16, (4.39, 14.82), "royal-palm-a", 0.72, 8.6, [(633, 208, 6), (633, 150, 5), (634, 90, 4.5)]),
    ("r5", ROYAL, 0.12, (7.87, 15.22), "royal-palm-f", 0.76, 11.6, [(642, 209, 8), (644, 150, 6.5), (647, 100, 6), (648, 65, 5)]),
    ("r6", ROYAL_MOSS, 0.02, (13.37, 14.25), "royal-palm-a", 0.76, 10.8, [(657, 211, 7), (659, 150, 6.5), (660, 80, 6)]),
    ("r7", ROYAL, 0.10, (14.6, 14.9), "royal-palm-f", 0.74, 10.9, [(667, 210, 8), (669, 150, 8), (669, 78, 6)]),
    ("r8", COCONUT, 0.14, (10.0, 16.4), "royal-palm-c", 0.62, 9.0, [(668, 209, 5), (672, 175, 4), (680, 130, 4), (684, 75, 3.5)]),
    ("r9", COCONUT, 0.06, (21.46, 13.27), "royal-palm-d", 0.92, 13.4, [(707, 218, 11), (708, 180, 9), (707, 140, 8), (704, 95, 7), (697, 50, 7), (688, 0, 7)]),
    ("r10", COCONUT, 0.02, (28.19, 12.48), "royal-palm-c", 0.90, 13.0, [(722, 229, 11), (720, 195, 7.5), (718, 140, 7), (715, 90, 6.5), (711, 45, 6.5), (707, 0, 6)]),
    ("r11", COCONUT, 0.20, (5.0, 19.6), "royal-palm-d", 0.56, 11.2, [(717, 207, 4), (720, 130, 3.5), (723, 55, 3)]),
    ("r12", COCONUT, 0.10, (23.88, 17.69), "royal-palm-c", 0.90, 13.8, [(779, 221, 10), (783, 180, 8), (787, 130, 7), (793, 80, 6), (800, 30, 6), (804, 0, 5)]),
    ("r13", COCONUT, 0.18, (3.0, 21.4), "royal-palm-c", 0.50, 7.6, [(744, 207, 4), (744, 160, 3), (745, 120, 3)]),
    ("r14", COCONUT, 0.18, (3.6, 23.0), "royal-palm-d", 0.50, 7.6, [(754, 207, 4), (760, 165, 3), (762, 122, 3)]),
    # the two date palms: in front of the canopy and at the pro-shop
    ("d1", COCONUT_DARK, 0.10, (32.29, 0.32), "date-palm", 0.49, 4.45, [(428, 228, 12), (429, 180, 10), (430, 135, 10)]),
    ("d2", COCONUT_DARK, 0.04, (30.12, 23.55), "date-palm", 0.42, 3.15, [(994, 222, 15), (993, 200, 14), (993, 180, 13)]),
]


class PhotoCamera:
    def __init__(self, cam: dict):
        yaw, tilt = cam["yaw"], cam["tilt"]
        self.at = Vector((cam["x"], cam["y"], cam["z"]))
        self.fwd = Vector((-math.sin(yaw) * math.cos(tilt), math.cos(yaw) * math.cos(tilt), -math.sin(tilt)))
        self.right = Vector((math.cos(yaw), math.sin(yaw), 0.0))
        self.up = self.right.cross(self.fwd)
        self.focal = 199.5 / math.tan(math.radians(cam["vfov"]) / 2)

    def ray(self, u: float, v: float) -> Vector:
        return self.fwd + self.right * ((u - 512) / self.focal) - self.up * ((v - 199.5) / self.focal)

    def ground(self, u: float, v: float, z: float = 0.32) -> Vector:
        d = self.ray(u, v)
        return self.at + d * ((z - self.at.z) / d.z)


def trunk_lines(resection: dict, ground_z=lambda x, y, fallback=0.32: 0.32) -> list[dict]:
    """World points and radii of every trunk from its foot to the crown, plus where the crown stands."""
    cam, out = PhotoCamera(resection["camera_bl"]), []
    for i, (key, bark, start, foot, part, scale, top_z, line) in enumerate(TRUNKS):
        u0, v0, _ = line[0]
        base = cam.at + cam.ray(u0, v0) * foot if isinstance(foot, float) else Vector((*foot, 0.32)) if foot else cam.ground(u0, v0)
        depth = (base - cam.at).dot(cam.fwd)
        z0 = ground_z(base.x, base.y) - 0.04
        pts = []
        for u, v, w in line:
            p = cam.at + cam.ray(u, v) * depth
            pts.append((p, 0.5 * w * depth / cam.focal))
        # The foot goes down to the ground of our model on the first direction of the trunk.
        first, r0 = pts[0]
        pts = [(Vector((first.x, first.y, z0)), r0)] + [p for p in pts if p[0].z > z0 + 0.12]
        # Above the picture the trunk goes on and slowly stands up.
        (a, _), (b, rb) = pts[-2], pts[-1]
        slope = (b - a) / max(0.2, b.z - a.z)
        while pts[-1][0].z < top_z - 0.3:
            step = min(1.4, top_z - pts[-1][0].z)
            slope = Vector((slope.x * 0.8, slope.y * 0.8, 1.0))
            rb = max(0.075, rb * 0.95)
            pts.append((pts[-1][0] + slope * step, rb))
        ax, ay, az = CROWN_AT[part]
        spin = (i * 2.399963) % math.tau
        top, c, s = pts[-1][0], math.cos(spin), math.sin(spin)
        crown = (top.x - (c * ax - s * ay) * scale, top.y - (s * ax + c * ay) * scale, top.z - az * scale - 0.05)
        out.append({"key": key, "bark": bark, "start": start, "points": pts, "near": depth < 30,
                    "part": part, "scale": scale, "spin": spin, "crown": crown})
    return out


def _smooth(pts: list, per_span: int) -> list:
    out = []
    for i in range(len(pts) - 1):
        p = [pts[max(0, i - 1)], pts[i], pts[i + 1], pts[min(len(pts) - 1, i + 2)]]
        for k in range(per_span):
            t = k / per_span
            w = (-0.5 * t + t * t - 0.5 * t ** 3, 1 - 2.5 * t * t + 1.5 * t ** 3, 0.5 * t + 2 * t * t - 1.5 * t ** 3, -0.5 * t * t + 0.5 * t ** 3)
            pos = sum((p[j][0] * w[j] for j in range(4)), Vector((0, 0, 0)))
            out.append((pos, max(0.05, p[1][1] * (1 - t) + p[2][1] * t)))
    return out + [pts[-1]]


def add_trunks(bm, uv_layer, lines: list[dict], material: int) -> None:
    for line in lines:
        rings, sides = _smooth(line["points"], 4 if line["near"] else 2), 14 if line["near"] else 8
        prev, u0, height = None, line["bark"] * 0.25 + 0.006, 0.0
        for i, (at, radius) in enumerate(rings):
            if i:
                height += (at - rings[i - 1][0]).length
            bulge = 1.0 + (0.035 * math.sin(height * 9.0) if line["bark"] in (COCONUT, COCONUT_DARK) else 0.0)
            ring = [bm.verts.new((at.x + math.cos(a) * radius * bulge, at.y + math.sin(a) * radius * bulge, at.z))
                    for a in (k / sides * math.tau for k in range(sides))]
            v = line["start"] + height / 8.0
            if v > 0.99:  # above 8 m the picture runs back down, but not into the moss
                v = 0.99 - (v - 0.99) % 0.6
            if prev:
                ring0, v_0 = prev
                for k in range(sides):
                    n = (k + 1) % sides
                    face = bm.faces.new((ring0[k], ring0[n], ring[n], ring[k]))
                    face.material_index = material
                    face.smooth = True
                    ua, ub = u0 + 0.238 * k / sides, u0 + 0.238 * (k + 1) / sides
                    for loop, uv in zip(face.loops, ((ua, v_0), (ub, v_0), (ub, v), (ua, v))):
                        loop[uv_layer].uv = uv
            prev = (ring, v)


def _noise(shape: tuple, cells: tuple, rng) -> np.ndarray:
    """Smooth noise that repeats at the left and right edge."""
    gy, gx = cells
    grid = rng.random((gy + 1, gx))
    y, x = np.linspace(0, gy - 1e-4, shape[0]), np.linspace(0, gx, shape[1], endpoint=False)
    iy, ix = y.astype(int), x.astype(int)
    fy, fx = (y - iy)[:, None], (x - ix)[None, :]
    fy, fx = fy * fy * (3 - 2 * fy), fx * fx * (3 - 2 * fx)
    a, b = grid[iy][:, ix], grid[iy][:, (ix + 1) % gx]
    c, d = grid[iy + 1][:, ix], grid[iy + 1][:, (ix + 1) % gx]
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy


def _scan(path: str, width: int, height: int) -> np.ndarray:
    img = bpy.data.images.load(os.path.join(SCANS, path))
    img.scale(width, height)
    px = np.array(img.pixels[:], dtype=np.float32).reshape(height, width, 4)[:, :, :3]
    bpy.data.images.remove(img)
    return px


def bark_pictures(size: int = 1024) -> tuple:
    """Four bark columns, 8 m tall: ringed coconut, dark coconut, smooth royal and mossy royal, from the scanned bark."""
    rng = np.random.default_rng(20261222)
    col, tile = size // 4, size // 8
    scan = _scan("palm_tree_bark/diffuse.jpg", col, tile)
    grey = scan.mean(axis=2)
    rings = np.concatenate([np.roll(grey, int(rng.integers(col)), axis=1)[:: (1 if k % 2 else -1)] for k in range(8)])
    rings = rings / rings.mean()
    up = np.linspace(0, 8, size)[:, None]
    big, mid, fine = _noise((size, col), (14, 3), rng), _noise((size, col), (70, 9), rng), _noise((size, col), (420, 60), rng)
    step = 0.5 + (0.12 + 0.55 * np.clip(big * 1.5 - 0.3, 0, 1)) * np.sin(up * math.tau / 0.135 + 7.0 * big + 5.0 * mid + 1.2 * fine)  # leaf scars about every 13 cm, clear in places
    fleck = _noise((size, col), (size, 96), rng)
    # Pale lichen and dark pores in irregular spots break up the leaf scars.
    lichen = np.clip((_noise((size, col), (230, 26), rng) - 0.55) * 5, 0, 1) * np.clip((big - 0.22) * 3, 0, 1)
    pores = np.clip((_noise((size, col), (260, 30), rng) - 0.58) * 5, 0, 1)
    line = np.clip(1 - np.abs(((up / 0.17 + 0.25 * big) % 1.0) - 0.5) * 9, 0, 1)

    def tint(value, colour):
        return np.clip(value[:, :, None] * np.array(colour)[None, None, :], 0, 1)

    def mossy(base, reach, amount):
        cover = np.clip((reach - up) / 2.2 + (mid - 0.5) * 0.5 + (fine - 0.5) * 0.9, 0, 1) * amount
        dark = tint((0.55 + 0.9 * fine) * (0.62 + 0.55 * step), (0.112, 0.104, 0.080))
        spots = (np.clip((0.6 * fleck + 0.4 * fine - 0.62) * 7, 0, 1) * np.clip((big - 0.25) * 2, 0, 1))[:, :, None]
        out = base * (1 - cover[:, :, None]) + dark * cover[:, :, None]
        return out * (1 - 0.35 * spots) + np.array((0.55, 0.55, 0.47)) * 0.35 * spots

    ringed = (0.30 + 0.70 * rings) * (0.70 + 0.40 * step) * (0.62 + 0.76 * fleck) * (0.80 + 0.40 * big) * (1 + 0.24 * lichen) * (1 - 0.30 * pores)
    smooth = (0.78 + 0.22 * rings) * (1 - 0.20 * line) * (0.80 + 0.40 * mid) * (0.9 + 0.2 * fine) * (1 + 0.16 * lichen) * (1 - 0.18 * pores)
    cols = [
        mossy(tint(ringed, (0.56, 0.52, 0.45)), 3.0, 0.92),
        mossy(tint(ringed * 0.62, (0.42, 0.375, 0.32)), 3.8, 0.85),
        mossy(tint(smooth, (0.55, 0.545, 0.47)), 0.7, 0.75),
        mossy(tint(smooth, (0.50, 0.47, 0.39)), 3.4, 0.62),
    ]
    height = [ringed * 0.6 + 0.45 * fine, ringed * 0.6 + 0.45 * fine, smooth * 0.35 + 0.1 * fine, smooth * 0.4 + 0.2 * fine]
    return np.concatenate(cols, axis=1), np.concatenate(height, axis=1)


def write_crowns(lines: list[dict]) -> None:
    """The crowns for the light bake and for doral-entrance-placements.ts (glTF: x, height, -y)."""
    rows = [{"key": t["key"], "part": t["part"], "at": [round(c, 2) for c in t["crown"]], "spin": round(t["spin"], 2), "scale": t["scale"]} for t in lines]
    with open(PALMS_JSON, "w") as f:
        json.dump(rows, f, indent=1)
