# A small GLB writer for the body models: one mesh per pose and level of detail as one primitive, positions quantised
# to 16 bits (KHR_mesh_quantization, the node scales them back), four 8-bit fields per vertex (COLOR_0: shade,
# pattern, patches, underside), each vertex's part as a number into the mesh's extras.parts (_PART) and 16-bit
# indices. Plain Python, so the files stay byte-for-byte the same for the same input. The reader is
# src/worlds/shared/three/body-glb.ts.
import json
import struct

# Positions are stored as signed 16-bit fractions of this reach, in the body's own frame units.
REACH = 1.6


def _pad(data, fill=b"\x00"):
    return data + fill * ((4 - len(data) % 4) % 4)


def write_glb(path, meshes, extras, reach=REACH, generator="noopolis blender/build_bodies.py"):
    """meshes: list of (name, parts) where parts is a list of (part, positions, fields, triangles): positions
    [(x, y, z)], fields [(r, g, b, a)] in 0..1 and triangles [(i, j, k)] indexing them."""
    blob = bytearray()
    views, accessors, gltf_meshes, nodes = [], [], [], []

    def view(data, target):
        offset = len(blob)
        blob.extend(_pad(bytes(data)))
        views.append({"buffer": 0, "byteOffset": offset, "byteLength": len(data), "target": target})
        return len(views) - 1

    for name, parts in meshes:
        # One primitive a mesh: its parts' vertices one after another, each carrying its part's number (_PART).
        names, positions, fields, part_of, triangles = [], [], [], [], []
        for part, pos, fld, tris in parts:
            if not tris:
                continue
            if part not in names:
                names.append(part)
            base = len(positions)
            positions += pos
            fields += fld
            part_of += [names.index(part)] * len(pos)
            triangles += [(a + base, b + base, c + base) for a, b, c in tris]
        q = [max(-32767, min(32767, round(c / reach * 32767))) for p in positions for c in p]
        # Each vertex padded to 8 and 4 bytes, as glTF wants 4-byte aligned vertex attributes.
        pos = b"".join(struct.pack("<3hxx", *q[i * 3:i * 3 + 3]) for i in range(len(positions)))
        col = bytes(max(0, min(255, round(c * 255))) for f in fields for c in f)
        tag = b"".join(struct.pack("<Bxxx", k) for k in part_of)
        idx = struct.pack("<%dH" % (len(triangles) * 3), *[i for t in triangles for i in t])
        lo = [min(p[k] for p in positions) for k in range(3)]
        hi = [max(p[k] for p in positions) for k in range(3)]
        accessors.append({"bufferView": view(pos, 34962), "componentType": 5122, "normalized": True, "count": len(positions),
                          "type": "VEC3", "min": [round(v / reach * 32767) / 32767 for v in lo],
                          "max": [round(v / reach * 32767) / 32767 for v in hi]})
        views[-1]["byteStride"] = 8
        accessors.append({"bufferView": view(col, 34962), "componentType": 5121, "normalized": True,
                          "count": len(positions), "type": "VEC4"})
        accessors.append({"bufferView": view(tag, 34962), "componentType": 5121, "count": len(positions), "type": "SCALAR"})
        views[-1]["byteStride"] = 4
        accessors.append({"bufferView": view(idx, 34963), "componentType": 5123, "count": len(triangles) * 3,
                          "type": "SCALAR"})
        n = len(accessors)
        gltf_meshes.append({"name": name, "extras": {"parts": names},
                            "primitives": [{"attributes": {"POSITION": n - 4, "COLOR_0": n - 3, "_PART": n - 2}, "indices": n - 1}]})
        nodes.append({"name": name, "mesh": len(gltf_meshes) - 1, "scale": [reach, reach, reach]})
    doc = {
        "asset": {"version": "2.0", "generator": generator},
        "extensionsUsed": ["KHR_mesh_quantization"], "extensionsRequired": ["KHR_mesh_quantization"],
        "scene": 0, "scenes": [{"nodes": list(range(len(nodes)))}], "nodes": nodes, "meshes": gltf_meshes,
        "accessors": accessors, "bufferViews": views,
        "buffers": [{"byteLength": len(blob)}], "extras": extras,
    }
    text = _pad(json.dumps(doc, separators=(",", ":"), sort_keys=True).encode(), b" ")
    body = bytes(blob)
    total = 12 + 8 + len(text) + 8 + len(body)
    with open(path, "wb") as out:
        out.write(struct.pack("<III", 0x46546C67, 2, total))
        out.write(struct.pack("<II", len(text), 0x4E4F534A) + text)
        out.write(struct.pack("<II", len(body), 0x004E4942) + body)
    return total
