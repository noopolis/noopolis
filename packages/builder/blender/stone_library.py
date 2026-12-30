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
    header = struct.pack(">2I5B", w, h, 8, 2, 0, 0, 0)
    rows = b"".join(b"\0" + row.tobytes() for row in pixels)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(rows, 9)) + chunk(b"IEND", b"")


def write_library(root):
    root = Path(root)
    files = sorted(root.glob("*.npz"))
    columns = math.ceil(math.sqrt(len(files)))
    rows = math.ceil(len(files) / columns)
    side = len(np.load(files[0])["rgb"])
    pixels = np.full((side * rows, side * columns, 3), [128, 128, 255], dtype=np.uint8)
    meshes, views, accessors, data = [], [], [], bytearray()

    def put(blob, target=None):
        views.append({"buffer": 0, "byteOffset": len(data), "byteLength": len(blob)})
        if target:
            views[-1]["target"] = target
        data.extend(blob)
        data.extend(b"\0" * (-len(data) % 4))
        return len(views) - 1

    def attribute(values, position=False):
        indices = values.ndim == 1
        view = put(values.astype("<u4" if indices else "<f4").tobytes(), 34963 if indices else 34962)
        attr = {"bufferView": view, "componentType": 5125 if indices else 5126, "count": len(values),
                "type": "SCALAR" if indices else f"VEC{values.shape[1]}"}
        if position:
            attr.update(min=values.min(0).tolist(), max=values.max(0).tolist())
        accessors.append(attr)
        return len(accessors) - 1

    for k, file in enumerate(files):
        tile = np.load(file)
        x, y = k % columns, k // columns
        # The first stored row is v=0, matching the unflipped texture coordinates.
        pixels[y * side:(y + 1) * side, x * side:(x + 1) * side] = tile["rgb"]
        uv = (tile["uv"] + [x, y]) / [columns, rows]
        tangent = tile["tangent"]
        corners = tile["faces"].ravel()
        # UV and tangent seams split a corner without opening the silhouette.
        keys = np.column_stack((corners, np.rint(uv * 65535), np.rint(tangent * 127)))
        _, first, indices = np.unique(keys, axis=0, return_index=True, return_inverse=True)
        verts = corners[first]
        attributes = {"POSITION": attribute(tile["p"][verts], True), "NORMAL": attribute(tile["n"][verts]),
                      "TEXCOORD_0": attribute(uv[first]), "TANGENT": attribute(tangent[first])}
        meshes.append({"name": file.stem, "primitives": [{"attributes": attributes, "indices": attribute(indices.ravel()), "material": 0}]})
    # Quantise the perturbation, keeping exact vertical normals over the margin.
    image = put(normal_png(np.bitwise_and(pixels, np.uint8(248))))
    doc = {"asset": {"version": "2.0"}, "scene": 0, "scenes": [{"nodes": list(range(len(files)))}],
           "nodes": [{"mesh": i, "name": f.stem} for i, f in enumerate(files)], "meshes": meshes,
           "materials": [{"name": "Stone", "normalTexture": {"index": 0}}],
           "images": [{"bufferView": image, "mimeType": "image/png"}], "textures": [{"source": 0}],
           "accessors": accessors, "bufferViews": views, "buffers": [{"byteLength": len(data)}]}
    text = json.dumps(doc, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    with (root / "stone-casts-raw.glb").open("wb") as out:
        out.write(struct.pack("<III", 0x46546C67, 2, 28 + len(text) + len(data)))
        out.write(struct.pack("<II", len(text), 0x4E4F534A) + text)
        out.write(struct.pack("<II", len(data), 0x004E4942) + data)
