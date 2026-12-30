"""Keep the baked geometry and lower KTX2 mip levels for the arrival preview and phone halls."""
import json
from pathlib import Path
from struct import pack, pack_into, unpack_from

BUILDER = Path(__file__).resolve().parents[1]
SCENE = BUILDER / "public/doral-scene"
VENUES = BUILDER / "src/worlds/shared/three/venues"


def smaller(image, limit):
    width, height, depth, layers, faces, count, scheme = unpack_from("<7I", image, 20)
    if max(width, height) <= limit:
        return image
    assert (depth, layers, faces) == (0, 0, 1) and scheme in (1, 2)
    skip = 0
    while max(width, height) > limit:
        width, height = width // 2, height // 2
        skip += 1
    if skip >= count or width % 4 or height % 4:
        return image
    levels = [unpack_from("<3Q", image, 80 + k * 24) for k in range(skip, count)]
    dfd, dlen, kvd, klen, sgd, slen = unpack_from("<4I2Q", image, 48)
    data = bytearray(image[:80]) + bytearray(24 * len(levels))
    pack_into("<II", data, 20, width, height)
    pack_into("<I", data, 40, len(levels))
    pack_into("<I", data, 48, len(data))
    data += image[dfd:dfd + dlen]
    if klen:
        pack_into("<I", data, 56, len(data))
        data += image[kvd:kvd + klen]
    if slen:
        # BasisLZ has one 20-byte image descriptor per level before its shared tables.
        data += bytes(-len(data) % 8)
        pack_into("<QQ", data, 64, len(data), slen - skip * 20)
        data += image[sgd:sgd + 20] + image[sgd + 20 + skip * 20:sgd + slen]
    for k in reversed(range(len(levels))):
        start, length, raw_size = levels[k]
        pack_into("<3Q", data, 80 + k * 24, len(data), length, raw_size)
        data += image[start:start + length]
    return data


def reduce_images(path, target, limit):
    source = path.read_bytes()
    size = unpack_from("<I", source, 12)[0]
    doc = json.loads(source[20:20 + size])
    payload = source[28 + size:]
    pictures = {item["bufferView"] for item in doc["images"] if item["mimeType"] == "image/ktx2"}
    data = bytearray()
    for i, view in enumerate(doc["bufferViews"]):
        chunk = view.get("extensions", {}).get("EXT_meshopt_compression", view)
        assert chunk["buffer"] == 0
        pos = chunk.get("byteOffset", 0)
        block = payload[pos:pos + chunk["byteLength"]]
        if i in pictures:
            block = smaller(block, limit)
        chunk.update(byteOffset=len(data), byteLength=len(block))
        data += block
        data += bytes(-len(data) % 4)
    doc["buffers"][0]["byteLength"] = len(data)
    header = json.dumps(doc, separators=(",", ":"), ensure_ascii=False).encode()
    header += b" " * (-len(header) % 4)
    target.write_bytes(pack("<4sIII4s", b"glTF", 2, 28 + len(header) + len(data), len(header), b"JSON")
                       + header + pack("<I4s", len(data), b"BIN\0") + data)


def build():
    manifest = SCENE / "manifest.json"
    data = json.loads(manifest.read_text())
    for name in ("doral-arrival-houses", "doral-arrival-details"):
        target = SCENE / f"{name}-mid.glb"
        reduce_images(SCENE / f"{name}-near.glb", target, 256)
        data["parts"][name]["lods"]["mid"] = {"file": target.name, "bytes": target.stat().st_size}
    for name in ("hall-outside", "plenary-hall", "plenary-seats"):
        path = VENUES / f"venue-{name}-mid.glb"
        reduce_images(path, path, 1024 if name.startswith("plenary") else 512)
    sky = data["sky"]["domeBytes"] + data["sky"]["iblBytes"]
    parts = data["parts"].values()
    for part in parts:
        if part.get("firstView"):
            part["firstView"] = min(part["lods"], key=lambda level: part["lods"][level]["bytes"])
    data["firstViewBytes"] = sky + sum(p["lods"][p["firstView"]]["bytes"] for p in parts if p.get("firstView"))
    data["totalBytes"] = sky + sum(lod["bytes"] for p in parts for lod in p["lods"].values())
    manifest.write_text(json.dumps(data, indent=2) + "\n")


if __name__ == "__main__":
    build()
