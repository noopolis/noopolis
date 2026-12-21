# Builds the canal boats of the real-map cities in Blender and writes their triangles as JSON, so the models are
# reproducible from this file alone:
#   blender --background --factory-startup --python packages/builder/scripts/canal-boats-blender.py -- \
#     packages/builder/src/worlds/engines/street/three/canal-boats.json
# Every model is in metres: +X the direction of travel, +Y up, +Z to port, the waterline at y = 0. The JSON holds, per
# model, the triangles' corners (x, y, z rounded to millimetres) and one palette entry per triangle; a palette entry is
# a hex colour, or a hex colour and "lit" for a window that glows after dusk. Low poly on purpose: the boats draw
# instanced, a few hundred triangles each.
import json
import math
import sys

import bmesh
import bpy
from mathutils import Vector

OUT = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "canal-boats.json"


def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def material(name, hex_colour, lit=False):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat["hex"] = hex_colour
    mat["lit"] = lit
    return mat


def mesh_object(name, bm, mat):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj


def prism(name, ring, y0, y1, mat, top=True, bottom=False, flare=1.0):
    """A ring of (x, z) points extruded from y0 to y1, its top ring scaled by `flare` about the middle."""
    bm = bmesh.new()
    low = [bm.verts.new((x, y0, z)) for x, z in ring]
    high = [bm.verts.new((x * flare, y1, z * flare)) for x, z in ring]
    n = len(ring)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((low[i], low[j], high[j], high[i]))
    if top:
        bm.faces.new(high)
    if bottom:
        bm.faces.new(list(reversed(low)))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return mesh_object(name, bm, mat)


def box(name, cx, cy, cz, sx, sy, sz, mat, bevel=0.0):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector((cx + v.co.x * sx, cy + v.co.y * sy, cz + v.co.z * sz))
    obj = mesh_object(name, bm, mat)
    if bevel > 0:
        mod = obj.modifiers.new("bevel", "BEVEL")
        mod.width = bevel
        mod.segments = 1
        mod.limit_method = "NONE"
    return obj


def hull_ring(length, beam, bow, stern_round, steps=5):
    """The plan of a hull: a pointed, rounded bow of `bow` metres and a stern with rounded corners."""
    half, h, r = length / 2, beam / 2, stern_round
    quarter = [math.pi / 2 * k / steps for k in range(steps + 1)]
    # Starboard (-z) stern corner, the starboard side, the bow as half an ellipse to port, the port stern corner.
    ring = [(-half + r - r * math.cos(t), -h + r - r * math.sin(t)) for t in reversed(quarter)]
    ring += [(half - bow + bow * math.sin(math.pi * k / (2 * steps)), -h * math.cos(math.pi * k / (2 * steps)))
             for k in range(2 * steps + 1)]
    ring += [(-half + r - r * math.sin(t), h - r + r * math.cos(t)) for t in quarter]
    return dedupe(ring)


def dedupe(ring):
    out = []
    for p in ring:
        if not out or (abs(out[-1][0] - p[0]) > 1e-4 or abs(out[-1][1] - p[1]) > 1e-4):
            out.append(p)
    if len(out) > 1 and abs(out[0][0] - out[-1][0]) < 1e-4 and abs(out[0][1] - out[-1][1]) < 1e-4:
        out.pop()
    return out


def scaled(ring, sx, sz, dx=0.0):
    return [(x * sx + dx, z * sz) for x, z in ring]


def tour_boat(hull_hex, stripe_hex, cabin_hex, roof_hex):
    """A glass-roofed canal tour boat (rondvaartboot), 20 m by 4.2 m, 1.45 m over the water so it clears the bridges."""
    hull, stripe = material("hull", hull_hex), material("stripe", stripe_hex)
    cabin, roof = material("cabin", cabin_hex), material("roof", roof_hex)
    glass, deck = material("glass", "#2d3c46", True), material("deck", "#6b625a")
    ring = hull_ring(20.0, 4.2, 3.2, 0.9)
    prism("hull", ring, -0.15, 0.42, hull, top=False, flare=1.02)
    prism("stripe", scaled(ring, 1.02, 1.02), 0.42, 0.55, stripe, top=False)
    prism("deck", scaled(ring, 1.02, 1.02), 0.549, 0.55, deck, top=True)
    # The saloon: a low wall, the glass band all round and the curved glass roof.
    saloon = [(-8.4, -1.9), (6.4, -1.9), (7.6, -1.2), (7.6, 1.2), (6.4, 1.9), (-8.4, 1.9)]
    prism("wall", saloon, 0.55, 0.9, cabin, top=False)
    prism("band", saloon, 0.9, 1.3, glass, top=False, flare=0.985)
    roof_ring = scaled(saloon, 0.985, 0.985)
    prism("eave", roof_ring, 1.3, 1.36, roof, top=False, flare=0.97)
    prism("crown", scaled(roof_ring, 0.97, 0.97), 1.36, 1.45, glass, top=True, flare=0.86)
    for i in range(12):
        x = -7.9 + i * 1.22
        for side in (-1, 1):
            box("post", x, 1.1, side * 1.86, 0.05, 0.2, 0.03, cabin)
    # The skipper's lamp and a life ring at the stern.
    box("lamp", 7.0, 1.5, 0.0, 0.12, 0.06, 0.12, material("lamp", "#f2e3b5", True))
    box("ring", -9.3, 0.75, 0.0, 0.08, 0.25, 0.25, material("lifebuoy", "#e2582f"))


def seated(name, x, z, shirt_hex, skin_hex, y0=0.32):
    """A passenger sitting on a thwart: torso, head."""
    box(name + "-torso", x, y0 + 0.42, z, 0.17, 0.27, 0.21, material(name + "-shirt", shirt_hex))
    box(name + "-head", x + 0.02, y0 + 0.82, z, 0.11, 0.12, 0.1, material(name + "-skin", skin_hex))


def sloep(hull_hex, rim_hex, people):
    """An open saloon sloop of 6.5 m by 2.3 m with an outboard and a few people on board."""
    hull, rim = material("hull", hull_hex), material("rim", rim_hex)
    floor, bench = material("floor", "#8a6b4c"), material("bench", "#a98456")
    ring = hull_ring(6.5, 2.3, 1.6, 0.45, 4)
    prism("hull", ring, -0.1, 0.5, hull, top=False, flare=1.05)
    outer = scaled(ring, 1.05, 1.05)
    inner = scaled(ring, 0.9, 0.84, -0.1)
    # The rim between the outer and inner edge, the inner side down to the floor, and the floor.
    bm = bmesh.new()
    o = [bm.verts.new((x, 0.58, z)) for x, z in outer]
    i_ = [bm.verts.new((x, 0.58, z)) for x, z in inner]
    for k in range(len(outer)):
        j = (k + 1) % len(outer)
        bm.faces.new((o[k], o[j], i_[j], i_[k]))
    mesh_object("rim", bm, rim)
    prism("gunwale", outer, 0.5, 0.58, rim, top=False)
    prism("inside", inner, 0.3, 0.58, material("inside", "#c9b9a0"), top=False)
    prism("floor", inner, 0.29, 0.3, floor, top=True)
    for x in (-1.4, 0.4):
        box("bench", x, 0.45, 0.0, 0.18, 0.04, 0.95, bench)
    box("console", 1.6, 0.6, 0.55, 0.3, 0.3, 0.3, material("console", "#e8e4da"))
    box("motor", -3.35, 0.55, 0.0, 0.22, 0.35, 0.18, material("motor", "#2b2d30"))
    for k, (x, z, shirt) in enumerate(people):
        seated("p%d" % k, x, z, shirt, ["#c99a74", "#8d5d3e", "#e0b896", "#6b4430"][k % 4])


MODELS = {
    "tour-boat": lambda: tour_boat("#1f2f45", "#e9ecec", "#eef0ee", "#dfe4e4"),
    "tour-boat-green": lambda: tour_boat("#22392f", "#d8cfb8", "#f0eadb", "#e4ded0"),
    "sloep": lambda: sloep("#eceae4", "#7a5134", [(-1.4, 0.55, "#2f6fa8"), (-1.4, -0.55, "#d24f4f"), (0.4, 0.5, "#f0c24a"), (1.6, -0.5, "#3c8f63")]),
    "sloep-wood": lambda: sloep("#6d4a2f", "#4a3020", [(-1.4, 0.0, "#e6e1d6"), (0.4, -0.5, "#6a4c93"), (1.6, -0.5, "#1f2933")]),
}


def export():
    depsgraph = bpy.context.evaluated_depsgraph_get()
    palette, tris, colours = [], [], []
    keys = {}
    for obj in bpy.context.scene.objects:
        if obj.type != "MESH":
            continue
        ev = obj.evaluated_get(depsgraph)
        me = ev.to_mesh()
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.triangulate(bm, faces=bm.faces)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        mat = obj.data.materials[0]
        key = (mat["hex"], bool(mat["lit"]))
        if key not in keys:
            keys[key] = len(palette)
            palette.append([key[0], "lit"] if key[1] else key[0])
        for face in bm.faces:
            for v in face.verts:
                co = obj.matrix_world @ v.co
                tris += [round(co.x, 3), round(co.y, 3), round(co.z, 3)]
            colours.append(keys[key])
        bm.free()
        ev.to_mesh_clear()
    return {"palette": palette, "triangles": tris, "colours": colours}


out = {}
for name, build in MODELS.items():
    clear()
    build()
    out[name] = export()
    print(name, len(out[name]["colours"]), "triangles")
with open(OUT, "w") as f:
    json.dump(out, f, separators=(",", ":"))
    f.write("\n")
