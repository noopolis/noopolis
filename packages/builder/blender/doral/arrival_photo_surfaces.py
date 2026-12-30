"""Stamped road, kerb stones and gutter stones of the arrival drive, drawn to match the photo."""
import math

import bpy
import numpy as np
from mathutils import Vector

ROAD_TILE = 4.55  # metres of road in one picture


def _noise(size: tuple, cells: tuple, rng) -> np.ndarray:
    """Smooth noise that repeats on all four edges; cells are (rows, columns)."""
    (h, w), (gy, gx) = size, cells
    grid = rng.random((gy, gx)).astype(np.float32)
    y, x = np.linspace(0, gy, h, endpoint=False), np.linspace(0, gx, w, endpoint=False)
    iy, ix = y.astype(int), x.astype(int)
    fy, fx = (y - iy)[:, None], (x - ix)[None, :]
    fy, fx = fy * fy * (3 - 2 * fy), fx * fx * (3 - 2 * fx)
    a, b = grid[iy][:, ix], grid[iy][:, (ix + 1) % gx]
    c, d = grid[(iy + 1) % gy][:, ix], grid[(iy + 1) % gy][:, (ix + 1) % gx]
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy


def _fbm(size, cells, rng, octaves=4) -> np.ndarray:
    total, gain, weight = 0.0, 1.0, 0.0
    for k in range(octaves):
        total = total + gain * _noise(size, (cells[0] * 2 ** k, cells[1] * 2 ** k), rng)
        weight, gain = weight + gain, gain * 0.55
    return total / weight


def pack(name: str, value: np.ndarray, data: bool = False):
    h, w = value.shape[:2]
    img = bpy.data.images.new(name=name, width=w, height=h, alpha=False, float_buffer=False)
    if data:
        img.colorspace_settings.name = "Non-Color"
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[:, :, :3] = np.clip(value if value.ndim == 3 else value[:, :, None], 0, 1)
    img.pixels.foreach_set(rgba.ravel())
    img.pack()
    return img


def relief(height: np.ndarray, strength: float) -> np.ndarray:
    nx = (np.roll(height, 1, 1) - np.roll(height, -1, 1)) * strength
    ny = (np.roll(height, 1, 0) - np.roll(height, -1, 0)) * strength
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + 1.0)
    return np.stack((nx * inv * 0.5 + 0.5, ny * inv * 0.5 + 0.5, inv * 0.5 + 0.5), axis=2)


def picture_mat(name: str, colour, normal, rough, strength: float):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]

    def tex(img):
        node = nt.nodes.new("ShaderNodeTexImage")
        node.image = img
        return node.outputs["Color"]
    nt.links.new(tex(colour), bsdf.inputs["Base Color"])
    if isinstance(rough, float):
        bsdf.inputs["Roughness"].default_value = rough
    else:
        nt.links.new(tex(rough), bsdf.inputs["Roughness"])
    nmap = nt.nodes.new("ShaderNodeNormalMap")
    nmap.inputs["Strength"].default_value = strength
    nt.links.new(tex(normal), nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def _cracks(size: int, count: int, rng, reach: tuple, width: tuple) -> np.ndarray:
    """Curved dark joints with thin ends, more of them across the drive, as in the photo (1 = joint)."""
    out, px = np.zeros((size, size), dtype=np.float32), size / ROAD_TILE
    for _ in range(count):
        length = float(np.clip(rng.lognormal(math.log(reach[0]), 0.5), 0.05, reach[1])) * px
        x, y = rng.random(2) * size
        angle, bend = math.pi / 2 + rng.normal(0, 0.55), rng.normal(0, 0.9) / max(length, 20)
        wide, dark = rng.uniform(*width), rng.uniform(0.45, 1.0)
        steps = max(4, int(length * 1.6))
        for k in range(steps):
            t = k / (steps - 1)
            r = wide * (0.3 + 0.7 * math.sin(math.pi * t) * rng.uniform(0.6, 1.0))
            edge = int(r + 2)
            cx, cy = int(x), int(y)
            for oy in range(-edge, edge + 1):
                for ox in range(-edge, edge + 1):
                    d = math.hypot(cx + ox - x, cy + oy - y)
                    v = dark * max(0.0, min(1.0, r + 0.6 - d))
                    if v > 0:
                        iy, ix = (cy + oy) % size, (cx + ox) % size
                        out[iy, ix] = max(out[iy, ix], v)
            x += math.cos(angle) * length / steps
            y += math.sin(angle) * length / steps
            angle += bend * length / steps + rng.normal(0, 0.09)
    return out


def road_mat(size: int = 1024):
    """Grey stamped slate: soft clouds, fine mottling, pale worn scuffs and thin dark curved joints."""
    rng = np.random.default_rng(17)
    s = (size, size)
    cloud, patch = _fbm(s, (3, 3), rng, 4), _fbm(s, (11, 15), rng, 4)
    fine, grain = _fbm(s, (60, 84), rng, 3), rng.random(s).astype(np.float32)
    joint = np.maximum(_cracks(size, 80, rng, (0.36, 1.0), (1.2, 2.3)), 0.95 * _cracks(size, 900, rng, (0.10, 0.36), (0.7, 1.4)))
    # The stamp leaves short broken edges between the joints: the ridge lines of a noise, in patches.
    edges = np.clip(1 - np.abs(_fbm(s, (26, 58), rng, 4) - 0.5) * 30, 0, 1) * np.clip((_fbm(s, (13, 18), rng, 3) - 0.47) * 6, 0, 1)
    joint = np.maximum(joint, 0.62 * edges)
    worn = np.clip((patch - 0.56) * 6, 0, 1) * np.clip((fine - 0.40) * 4, 0, 1)
    pits = np.clip((_fbm(s, (80, 120), rng, 2) - 0.66) * 7, 0, 1) * np.clip((0.52 - patch) * 6, 0, 1)
    tone = 1 + 0.12 * (cloud - 0.5) + 0.20 * (patch - 0.5) + 0.70 * (fine - 0.5) + 0.16 * (grain - 0.5) + 0.22 * worn
    tone = np.clip(tone, 0.45, 1.8) * (1 - 0.80 * joint) * (1 - 0.35 * pits)
    tone *= 0.285 / tone.mean()
    height = 0.45 * patch + 0.35 * fine + 0.04 * grain + 0.10 * worn - 0.8 * joint - 0.2 * pits
    rough = np.clip(0.58 - 0.7 * (cloud - 0.5) - 0.28 * worn + 0.35 * joint + 0.3 * (fine - 0.5), 0.24, 0.9)
    colour = tone[:, :, None] * np.array((0.985, 1.0, 1.035), dtype=np.float32)
    return picture_mat("Arrival_StampedConcrete", pack("Arrival_Road_Tex", colour),
                       pack("Arrival_Road_Norm", relief(height, 4.2), True), pack("Arrival_Road_Rough", rough, True), 1.0)


def gutter_mat():
    """Three rows of small paving stones at the kerb: v 0 at the kerb (dark, dirty), v 1 at the road (pale row)."""
    rng = np.random.default_rng(5)
    h, w = 256, 1024
    v, u = np.mgrid[0:h, 0:w].astype(np.float32) / np.array((h, w), dtype=np.float32)[:, None, None]
    row = np.minimum((v * 3).astype(int), 2)
    wobble = 0.010 * (_fbm((h, w), (4, 30), rng, 3) - 0.5)
    lv = (v * 3) % 1.0
    count = np.array((13, 13, 10))[row]
    along = (u + wobble) * count + np.array((0.0, 0.45, 0.2))[row]
    stone, lu = np.floor(along).astype(int) % count, along % 1.0
    gap = np.minimum(np.clip(np.minimum(lu, 1 - lu) / 0.055, 0, 1), np.clip(np.minimum(lv, 1 - lv) / 0.10, 0, 1))
    each = rng.random((3, 16)).astype(np.float32)[row, stone]
    grain, dirt = _fbm((h, w), (24, 96), rng, 3), _fbm((h, w), (3, 14), rng, 4)
    base = np.array((0.44, 0.52, 0.66))[row] * (0.80 + 0.42 * each) * (0.72 + 0.56 * grain)
    soil = np.clip(0.95 - v * 2.0 + 2.6 * (dirt - 0.5), 0, 0.80)
    tone = (base * (1 - soil) + 0.20 * soil) * (0.26 + 0.74 * gap)
    colour = tone[:, :, None] * np.array((0.99, 1.0, 0.985), dtype=np.float32)
    height = gap * (0.65 + 0.3 * grain) + 0.12 * each
    return picture_mat("Arrival_TwoRowStoneBand", pack("Arrival_Gutter_Tex", colour),
                       pack("Arrival_Gutter_Norm", relief(height, 3.6), True), 0.84, 0.9)


# The kerb picture: twelve split stone faces (four across, three up) with their mortar, over them the poured walk edge.
STONE_FACES = tuple((c / 4, (c + 1) / 4, r * 0.22, (r + 1) * 0.22) for r in range(3) for c in range(4))


def kerb_mat(size: int = 512):
    """Rough split granite blocks with pale mortar between them and dirt at the foot; above 0.68 plain poured concrete."""
    rng = np.random.default_rng(41)
    v, u = np.mgrid[0:size, 0:size].astype(np.float32) / size
    s = (size, size)
    lump, chip, grain = _fbm(s, (20, 18), rng, 4), _fbm(s, (52, 48), rng, 3), rng.random(s).astype(np.float32)
    col, row = np.minimum((u * 4).astype(int), 3), np.minimum((v / 0.22).astype(int), 2)
    lu, lv = (u * 4) % 1.0, np.clip((v - row * 0.22) / 0.22, 0, 1)
    each, warm = rng.random((3, 4)).astype(np.float32)[row, col], rng.random((3, 4)).astype(np.float32)[row, col]
    side = np.minimum(lu, 1 - lu) + 0.050 * (lump - 0.5) + 0.030 * (chip - 0.5)  # broken block ends
    stone = np.clip((side - 0.018) / 0.030, 0, 1)
    face = 0.60 + 0.34 * (each - 0.5) + 0.55 * (lump - 0.5) + 0.60 * (chip - 0.5) + 0.10 * (grain - 0.5)
    face *= 1 - 0.30 * np.clip((_fbm(s, (70, 80), rng, 3) - 0.58) * 6, 0, 1)
    dirt = np.clip(1 - lv / 0.30 + 1.3 * (lump - 0.5), 0, 1)
    face *= (1 - 0.42 * dirt) * (0.58 + 0.42 * np.clip(side / 0.07, 0, 1))
    mortar = 0.66 + 0.16 * (chip - 0.5) - 0.12 * dirt
    pour = 0.72 + 0.20 * (lump - 0.5) + 0.12 * (chip - 0.5) + 0.05 * (grain - 0.5)
    stain = np.clip((v - 0.84) * 40, 0, 1) * (0.18 + 0.30 * np.clip((lump - 0.4) * 4, 0, 1))
    blocks = v < 0.67
    tone = np.where(blocks, face * stone + mortar * (1 - stone), pour * (1 - stain))
    tint = np.stack((1.0 + 0.03 * (warm - 0.5), np.ones(s, np.float32), 1.0 + 0.05 * (warm - 0.5)), axis=2)
    height = np.where(blocks, stone * (0.55 + 0.9 * (lump - 0.5) + 0.7 * (chip - 0.5)), 0.4 + 0.25 * (chip - 0.5))
    return picture_mat("Arrival_GraniteKerb", pack("Arrival_Kerb_Tex", tone[:, :, None] * tint),
                       pack("Arrival_Kerb_Norm", relief(height, 2.6), True), 0.86, 0.9)


def _face(bm, uv_layer, points, material, uvs, up):
    f = bm.faces.new([bm.verts.new(p) for p in points])
    f.material_index = material
    for loop, uv in zip(f.loops, uvs):
        loop[uv_layer].uv = uv
    f.normal_update()
    if f.normal.dot(Vector(up)) < 0:
        f.normal_flip()


def kerb_stones(bm, uv_layer, points, normals, top: float, road: float, rng, stone_mat: int, dark_mat: int, gutter_mat_index: int):
    """Split granite blocks of 21 to 30 cm side by side along a line, each a little out of line, and the gutter rows at the foot."""
    dist = [0.0]
    for a, b in zip(points, points[1:]):
        dist.append(dist[-1] + math.dist(a, b))

    def at(d, w, z):
        d = max(0.0, min(dist[-1], d))
        i = min(len(points) - 2, max(k for k in range(len(points)) if dist[k] <= d + 1e-9))
        t = (d - dist[i]) / max(1e-6, dist[i + 1] - dist[i])
        n = [normals[i][k] * (1 - t) + normals[i + 1][k] * t for k in (0, 1)]
        return (points[i][0] * (1 - t) + points[i + 1][0] * t + n[0] * w, points[i][1] * (1 - t) + points[i + 1][1] * t + n[1] * w, z), n

    d = 0.0
    while d < dist[-1] - 0.12:
        length = min(rng.uniform(0.21, 0.30), dist[-1] - d)
        a, b = max(0.0, d - 0.007), d + length + 0.007  # a hair of overlap, so that nothing dark shows between them
        z, out = top + rng.uniform(-0.007, 0.007), 0.155 + rng.uniform(-0.006, 0.006)
        u0, u1, v0, v1 = rng.choice(STONE_FACES)
        (_, n) = at(0.5 * (a + b), 0, z)
        up, front = (0, 0, 1), (n[0], n[1], 0.15)
        cut = 0.018
        mid = v0 + (v1 - v0) * 0.55
        _face(bm, uv_layer, (at(a, 0, z)[0], at(a, out - cut, z)[0], at(b, out - cut, z)[0], at(b, 0, z)[0]), stone_mat, ((u0, v0), (u0, v1), (u1, v1), (u1, v0)), up)
        _face(bm, uv_layer, (at(a, out - cut, z)[0], at(a, out, z - cut)[0], at(b, out, z - cut)[0], at(b, out - cut, z)[0]), stone_mat, ((u0, v1), (u0, mid), (u1, mid), (u1, v1)), (n[0], n[1], 1))
        _face(bm, uv_layer, (at(a, out, z - cut)[0], at(a, out + 0.008, road)[0], at(b, out + 0.008, road)[0], at(b, out, z - cut)[0]), stone_mat, ((u0, v1), (u0, v0), (u1, v0), (u1, v1)), front)
        d += length
    for i in range(len(points) - 1):
        d0, d1 = dist[i], dist[i + 1]
        n = normals[i]
        dark = ((0.0, 0.0),) * 4
        _face(bm, uv_layer, (at(d0, -0.02, top - 0.02)[0], at(d0, 0.145, top - 0.03)[0], at(d1, 0.145, top - 0.03)[0], at(d1, -0.02, top - 0.02)[0]), dark_mat, dark, (0, 0, 1))
        _face(bm, uv_layer, (at(d0, 0.145, top - 0.03)[0], at(d0, 0.147, road)[0], at(d1, 0.147, road)[0], at(d1, 0.145, top - 0.03)[0]), dark_mat, dark, (n[0], n[1], 0.1))
        if gutter_mat_index >= 0:
            uvs = ((d0 / 2.6, 0.0), (d0 / 2.6, 1.0), (d1 / 2.6, 1.0), (d1 / 2.6, 0.0))
            _face(bm, uv_layer, (at(d0, 0.155, road + 0.012)[0], at(d0, 0.64, road + 0.008)[0], at(d1, 0.64, road + 0.008)[0], at(d1, 0.155, road + 0.012)[0]), gutter_mat_index, uvs, (0, 0, 1))


def poured_kerb(bm, uv_layer, points, normals, top: float, road: float, stone_mat: int, dark_mat: int):
    """The right side: a pale poured walk edge 45 cm wide with a dark, stained face and a joint about every 3 m."""
    d = 0.0
    for i in range(len(points) - 1):
        (a, b), (n0, n1) = (points[i], points[i + 1]), (normals[i], normals[i + 1])
        parts = max(1, round(math.dist(a, b) / 3.0))
        for k in range(parts):
            def at(t, w, z):
                n = [n0[j] * (1 - t) + n1[j] * t for j in (0, 1)]
                return (a[0] * (1 - t) + b[0] * t + n[0] * w, a[1] * (1 - t) + b[1] * t + n[1] * w, z)
            step = math.dist(a, b) / parts
            t0, t1 = k / parts, (k + 1) / parts - 0.012 / step / parts
            u0 = 0.17 * (i % 5)
            u1 = u0 + 0.8
            _face(bm, uv_layer, (at(t0, 0, top), at(t0, 0.44, top - 0.004), at(t1, 0.44, top - 0.004), at(t1, 0, top)), stone_mat, ((u0, 0.70), (u0, 0.82), (u1, 0.82), (u1, 0.70)), (0, 0, 1))
            _face(bm, uv_layer, (at(t0, 0.44, top - 0.004), at(t0, 0.455, road), at(t1, 0.455, road), at(t1, 0.44, top - 0.004)), stone_mat, ((u0, 0.87), (u0, 0.93), (u1, 0.93), (u1, 0.87)), (n0[0], n0[1], 0.1))
            _face(bm, uv_layer, (at(t0, 0.455, road + 0.006), at(t0, 0.50, road + 0.004), at((k + 1) / parts, 0.50, road + 0.004), at((k + 1) / parts, 0.455, road + 0.006)), dark_mat, ((0, 0),) * 4, (0, 0, 1))
        d += math.dist(a, b)
