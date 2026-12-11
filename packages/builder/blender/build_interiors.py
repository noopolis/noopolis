# Builds the interior kit as GLBs, headless in Blender:
#   /opt/homebrew/bin/blender -b --factory-startup --python blender/build_interiors.py -- [--out=<dir>]
# Every fixture (kit_wet.py, kit_rooms.py) is modelled twice: "near" with rounded edges and its small parts, "far" as
# its outline in a few faces. Each face carries its part and its ambient occlusion, baked here by casting rays from
# the face over the fixture, the floor and (for a fixture that stands against one) the wall behind it. The files land in
# src/worlds/shared/three/interiors/ (near.glb, far.glb), and each fixture's sheet (size, wall, contacts, hinge) with
# the kit's part colours in src/worlds/shared/layout/interior-kit.json, which layout code reads without the models.
import json
import math
import os
import sys

from mathutils import Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from body_glb import write_glb  # noqa: E402
from kit_mesh import Shape, triangles  # noqa: E402
from kit_rooms import BUILDERS as ROOMS  # noqa: E402
from kit_detail import BUILDERS as DETAIL, grain
from kit_devices import BUILDERS as DEVICES
from kit_trade import BUILDERS as TRADE
from kit_street import BUILDERS as STREET
from kit_wet import BUILDERS as WET  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
REACH = 2.4
# Triangle budgets per fixture: the far model is what a whole floor of desks or a tower's flats can afford.
BUDGET = {"near": 2600, "far": 180}
PALETTE = {
    "iron": "#303e39", "accent": "#376480", "stop": "#ff4526", "go": "#43db82", "muted": "#393731",
    "grain": "#96683f", "sky": "#a7bfd2", "sun": "#ffc278", "hills": "#72899a", "forest": "#365957",
    "bread": "#c97f39", "amber": "#ffb018",
    "porcelain": "#f2f1ec", "seat": "#f7f6f1", "water": "#a8cad0", "chrome": "#c9cfd2", "carcass": "#e9e5db",
    "door": "#efece4", "plinth": "#6b6862", "mirror-frame": "#d8d2c4", "mirror": "#b8ccd2", "glass": "#d9e9eb",
    "cup": "#e8d8b0", "panel": "#eeeae2", "inner": "#f6f4ee", "rail": "#ecebe8", "towel": "#e3a98c", "handle": "#aeb5b8",
    "worktop": "#c7b08c", "steel": "#b4bcbf", "dark": "#2e2f31", "enamel": "#f3f2ee", "hob": "#1d1f22", "burner": "#55575b",
    "oven-door": "#2c2e31", "oven-glass": "#141619", "inside": "#f4f7f7", "bottle": "#6f9a6a", "carton": "#e9e2cf",
    "jar": "#c89a5a", "door-shelf": "#e3eaec", "plate": "#f4f1ea", "running-water": "#bfe0e8", "glow": "#ff5a1f",
    "oven-light": "#f6b54a", "upholstery": "#a8705c", "cushion": "#c98a6e", "back": "#c07f63", "wood": "#b08860",
    "wood-dark": "#6e4f37", "paper": "#efe9dc", "book-a": "#8c3b32", "book-b": "#34506b", "book-c": "#c9a24a",
    "book-d": "#4f6e4a", "screen": "#1c2a33", "metal-dark": "#3a3b3d", "lampshade": "#efe0bd", "ceramic": "#c7b79c",
    "pot": "#b8765a", "soil": "#4a3a2c", "leaf": "#4f7a44", "leaf-light": "#6f9b55", "bed-frame": "#8a6a50",
    "headboard": "#b49b80", "mattress": "#f2ecdf", "duvet": "#d9c9b0", "sheet": "#f7f4ec", "pillow": "#fbf7ef",
    "top": "#d8c3a0", "keys": "#2f3134", "fabric": "#3c4a55", "marble": "#ece7df", "tread": "#a97b52", "riser": "#efe9dd",
    "stone": "#8c8378", "tile": "#2f6a63", "grout": "#e8e2d6", "brass": "#c59a46", "leaf-door": "#f1ede4",
    "door-frame": "#ece6da", "leaf-panel": "#f1ede4", "keys-light": "#d9d9d6",
}
# Fixed ray directions over the hemisphere about +z (a Fibonacci spiral, cosine weighted), so a build is repeatable.
def hemisphere(n):
    out = []
    for i in range(n):
        r = math.sqrt((i + .5) / n)
        a = i * 2.399963229728653
        out.append((r * math.cos(a), r * math.sin(a), math.sqrt(max(0, 1 - r * r))))
    return out


def arg(name, fallback):
    for a in sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []:
        if a.startswith("--" + name + "="):
            return a.split("=", 1)[1]
    return fallback


def occlusion(tris, sheet, rays):
    """Each triangle's shade, 1 open to the room to about .45 deep in a corner."""
    verts, polys = [], []
    for _, a, b, c in tris:
        polys.append((len(verts), len(verts) + 1, len(verts) + 2))
        verts += [a, b, c]
    w, h, d = sheet["size"]
    big = max(w, d) + 1.5
    floor = [(-big, 0, -big), (big, 0, -big), (big, 0, big), (-big, 0, big)]
    polys.append(tuple(range(len(verts), len(verts) + 4)))
    verts += floor
    if sheet.get("wall"):
        z = -d / 2 - .002
        polys.append(tuple(range(len(verts), len(verts) + 4)))
        verts += [(-big, 0, z), (big, 0, z), (big, h + 1, z), (-big, h + 1, z)]
    tree = BVHTree.FromPolygons(verts, polys, epsilon=0.0)
    dirs = hemisphere(rays)
    shades = []
    for _, a, b, c in tris:
        a, b, c = Vector(a), Vector(b), Vector(c)
        n = (b - a).cross(c - a)
        if n.length < 1e-12:
            shades.append(1.0)
            continue
        n.normalize()
        centre = (a + b + c) / 3
        t = (b - a).normalized()
        u = n.cross(t)
        hidden = 0.0
        for side in (1, -1):  # a face is seen from both sides; keep the side that is more open
            nn = n * side
            origin = centre + nn * 1e-3
            hits = 0
            for x, y, zz in dirs:
                direction = (t * x + u * y * side + nn * zz).normalized()
                hit = tree.ray_cast(origin, direction, .45)
                if hit[0] is not None:
                    hits += 1 - hit[3] / .45 * .5
            hidden = hits / len(dirs) if side == 1 else min(hidden, hits / len(dirs))
        shades.append(max(.42, 1 - .62 * hidden))
    return shades


def build(name, builder, lod, rays):
    shape = Shape(lod)
    sheet = builder(shape)
    if name in ("desk", "coffee-table", "dining-table"):
        width, height, depth = sheet["size"]
        grain(shape, width, depth, .42 if name == "coffee-table" else height)
    tris = triangles(shape)
    shades = occlusion(tris, sheet, rays)
    if sheet.get("smooth"):
        samples = {}
        for (part, *points), shade in zip(tris, shades):
            for p in points:
                samples.setdefault((part, p), []).append(shade)
        smooth = {key: sum(values) / len(values) for key, values in samples.items()}
    # One part per primitive group: vertices are shared where position, part and shade agree.
    parts = {}
    for (part, a, b, c), shade in zip(tris, shades):
        q = round(shade * 31) / 31
        entry = parts.setdefault(part, ({}, [], [], []))
        index, pos, fld, out = entry
        corner = []
        for p in (a, b, c):
            if sheet.get("smooth"):
                q = smooth[part, p]
            key = (round(p[0], 4), round(p[1], 4), round(p[2], 4), q)
            if key not in index:
                index[key] = len(pos)
                pos.append(tuple(p))
                fld.append((q, 0, 0, 1))
            corner.append(index[key])
        out.append(tuple(corner))
    return sheet, [(part, pos, fld, out) for part, (_, pos, fld, out) in parts.items()], len(tris)


def write_kit(builders, prefix, reach):
    out = arg("out", os.path.join(HERE, "..", "src", "worlds", "shared", "three", "interiors"))
    manifest = os.path.join(HERE, "..", "src", "worlds", "shared", "layout", prefix + "-kit.json")
    os.makedirs(out, exist_ok=True)
    meshes = {"near": [], "far": []}
    sheets = {}
    for name in sorted(builders):
        for lod, rays in (("near", 24), ("far", 10)):
            sheet, parts, count = build(name, builders[name], lod, rays)
            if count > BUDGET[lod]:
                raise SystemExit(f"{name}/{lod}: {count} triangles over the budget of {BUDGET[lod]}")
            meshes[lod].append((f"{name}/{lod}", parts))
            sheet = dict(sheet)
            sheet[lod] = count
            sheets.setdefault(name, {}).update(sheet)
        print(f"{name}: near {sheets[name]['near']} far {sheets[name]['far']} triangles")
    sizes = {}
    for lod in ("near", "far"):
        filename = ("street-" if prefix == "street" else "") + lod + ".glb"
        sizes[lod] = write_glb(os.path.join(out, filename), meshes[lod], {"kit": f"noopolis.{prefix}-kit.v1"}, reach,
                               "noopolis blender/build_interiors.py")
    doc = {"format": f"noopolis.{prefix}-kit.v1", "reach": reach, "colors": PALETTE, "fixtures": sheets}
    with open(manifest, "w") as f:
        json.dump(doc, f, indent=1, sort_keys=True)
        f.write("\n")
    print(json.dumps(sizes))


if __name__ == "__main__":
    write_kit(STREET, "street", 4)
    write_kit({**WET, **ROOMS, **DETAIL, **TRADE, **DEVICES}, "interior", REACH)
