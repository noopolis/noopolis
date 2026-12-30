"""One shared library of cut figures. All the poses use the same tangent normal atlas."""
import json
import math
from pathlib import Path
import struct
import zlib
import numpy as np


def normal_png(pixels):
    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data))
    h, w, _ = pixels.shape
    # Sample the upper hemisphere in equal solid angles. One palette index per normal.
    xy = np.arange(-8, 9) / 8.
    u, v = np.meshgrid(xy, xy)
    uv = np.column_stack((u.ravel(), v.ravel()))
    uv = uv[(uv ** 2).sum(axis=1) <= 1.]
    radius2 = (uv ** 2).sum(axis=1, keepdims=True)
    table = np.column_stack((uv * np.sqrt(2. - radius2), 1. - radius2))
    palette = np.rint(127.5 * (table + 1.)).astype("u1")
    lookup = np.zeros((17, 17), "u1")
    for j in range(17):
        for i in range(17):
            lookup[j, i] = np.argmin(((uv - [xy[i], xy[j]]) ** 2).sum(axis=1))
    n = pixels.astype("f") / 127.5 - 1.
    projected = n[:, :, :2] / np.sqrt(1. + np.maximum(0., n[:, :, 2:]))
    x, y = np.rint(np.clip(projected, -1., 1.) * 8 + 8).astype(int).transpose(2, 0, 1)
    indices = lookup[y, x]
    header = struct.pack(">2I5B", w, h, 8, 3, 0, 0, 0)
    rows = b"".join(b"\0" + row.tobytes() for row in indices)
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"PLTE", palette.tobytes()) +
            chunk(b"IDAT", zlib.compress(rows, 9)) + chunk(b"IEND", b""))


def write_library(root, phone=False):
    root = Path(root)
    # The stair bronzes and fountain have their own fitted files. The upper relief still uses the seated rider.
    files = [root / (name + ".npz") for name in
             ("apollo", "book", "griffin", "mantle", "raised", "reaching", "reader", "resting", "rider", "seated")]
    columns = math.ceil(math.sqrt(len(files)))
    rows = math.ceil(len(files) / columns)
    side = 96 if phone else 256
    pixels = np.full((side * rows, side * columns, 3), [128, 128, 255], dtype=np.uint8)
    meshes, views, accessors, data = [], [], [], bytearray()

    def put(blob, target=None):
        views.append({"buffer": 0, "byteOffset": len(data), "byteLength": len(blob)})
        if target:
            views[-1]["target"] = target
        data.extend(blob)
        data.extend(b"\0" * (-len(data) % 4))
        return len(views) - 1

    def attribute(values, position=False, light=False):
        indices = values.ndim == 1
        data = np.rint(values * 255).astype("u1") if light else values.astype("<u4" if indices else "<f4")
        view = put(data.tobytes(), 34963 if indices else 34962)
        attr = {"bufferView": view, "componentType": 5125 if indices else 5126, "count": len(values),
                "type": "SCALAR" if indices else f"VEC{values.shape[1]}"}
        if light:
            attr.update(componentType=5121, normalized=True)
        if position:
            attr.update(min=values.min(0).tolist(), max=values.max(0).tolist())
        accessors.append(attr)
        return len(accessors) - 1

    for k, file in enumerate(files):
        tile = np.load(file)
        x, y = k % columns, k // columns
        # The first stored row is v=0, matching the unflipped texture coordinates.
        src = tile["rgb"].astype("f")
        # Preserve the shallow muscles of the smooth cat when packing the normal palette.
        if file.stem == "panther":
            n = src / 127.5 - 1.
            n[:, :, :2] *= 2.25
            src = 127.5 * (1. + n / np.maximum(1e-6, np.linalg.norm(n, axis=2, keepdims=True)))
        # Area filtering at the same sample centres for both tiers.
        edges = np.linspace(0, len(src), side + 1)
        cells = np.arange(len(src))
        weight = np.maximum(0., np.minimum(edges[1:, None], cells + 1.) - np.maximum(edges[:-1, None], cells))
        weight = (weight * side / len(src)).astype("f")
        pixels[y * side:(y + 1) * side, x * side:(x + 1) * side] = np.stack(
            [weight @ src[:, :, i] @ weight.T for i in range(3)], axis=2).round().astype("u1")
        # Smart projection reaches both 0 and 1. Keep the border samples in this tile on both tiers.
        inset = np.clip(tile["uv"], .55 / side, 1. - .55 / side)
        uv = (inset + [x, y]) / [columns, rows]
        tangent = tile["tangent"]
        corners = tile["faces"].ravel()
        # UV and tangent seams split a corner without opening the silhouette.
        keys = np.column_stack((corners, np.rint(uv * 65535), np.rint(tangent * 127)))
        _, first, indices = np.unique(keys, axis=0, return_index=True, return_inverse=True)
        verts = corners[first]
        attributes = {"POSITION": attribute(tile["p"][verts], True), "NORMAL": attribute(tile["n"][verts]),
                      "TEXCOORD_0": attribute(uv[first]), "TANGENT": attribute(tangent[first])}
        light = tile["light"][verts]
        attributes["COLOR_0"] = attribute(np.column_stack((light, light, light, np.ones(len(light)))), light=True)
        meshes.append({"name": file.stem, "primitives": [{"attributes": attributes, "indices": attribute(indices.ravel()), "material": 0}]})
    image = put(normal_png(pixels))
    doc = {"asset": {"version": "2.0"}, "scene": 0, "scenes": [{"nodes": list(range(len(files)))}],
           "nodes": [{"mesh": i, "name": f.stem} for i, f in enumerate(files)], "meshes": meshes,
           "materials": [{"name": "Stone", "normalTexture": {"index": 0}}],
           "images": [{"bufferView": image, "mimeType": "image/png"}], "textures": [{"source": 0}],
           "accessors": accessors, "bufferViews": views, "buffers": [{"byteLength": len(data)}]}
    text = json.dumps(doc, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    name = "stone-casts-mobile.glb" if phone else "stone-casts-raw.glb"
    with (root / name).open("wb") as out:
        out.write(struct.pack("<III", 0x46546C67, 2, 28 + len(text) + len(data)))
        out.write(struct.pack("<II", len(text), 0x4E4F534A) + text)
        out.write(struct.pack("<II", len(data), 0x004E4942) + data)
