# Builds the body models as GLBs, headless in Blender:
#   /opt/homebrew/bin/blender -b --factory-startup --python blender/build_bodies.py -- [--only=cat,retriever] [--out=<dir>]
# Each four-legged animal gets one file, <name>.glb, holding its standing, lying and sleeping models at two levels of
# detail ("near" close up, "mid" from afar), and every animal's far models also go into far.glb, which a crowd loads
# once. Every face is a part (body, leg, foot, head, muzzle, ear, eye, ...) and every vertex carries four fields
# (shade, pattern, patches, underside) from which the page paints each breed's coats and markings
# (src/worlds/shared/three/body-glb-pets.ts). The files land in src/worlds/shared/three/bodies/.
import math
import os
import sys

import bpy
from mathutils import Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from body_glb import write_glb  # noqa: E402
from body_mesh import decimated, ellipsoid, flap, inward, melt, nearest, remove, rest_of, ring  # noqa: E402
from quadrupeds import SPECIES, fitted, rested  # noqa: E402
from coat_detail import surface_of, trim

HERE = os.path.dirname(os.path.abspath(__file__))
POSES = ("standing", "lying", "sleeping")
# Triangle budgets of the skin by level and pose; the far level drops the eyes' detail.
BUDGET = {"near": {"standing": 3900, "lying": 2400, "sleeping": 2100}, "mid": {"standing": 240, "lying": 200, "sleeping": 190}}


def arg(name, fallback):
    for a in sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []:
        if a.startswith("--" + name + "="):
            return a.split("=", 1)[1]
    return fallback


def unit(v):
    n = math.sqrt(sum(a * a for a in v)) or 1
    return tuple(a / n for a in v)


def attachments(f, lumps, head, nose, near, rest_shift, pose, skin):
    """Ears, eyes and a dog's collar: (part, positions, triangles, rest positions) pieces."""
    sk, hw, hx, hy = f["skull"], f["headW"], head[0], head[1]
    pieces = []

    def add(part, pts, tris, inside):
        pieces.append((part, pts, inward(pts, tris, inside), [tuple(p[k] + rest_shift[k] for k in range(3)) for p in pts]))

    ears = f["ears"]
    for side in (-1, 1):
        # Ears: (root, tip, across, facing, width, thickness, bend) in skull units about the head's centre.
        if ears in ("cat", "tall", "up", "bat", "rose", "horse"):
            k = {"cat": (.32, 1.0, .36, .52, .62), "tall": (.3, 1.05, .32, .6, .62), "up": (.34, .9, .3, .42, .4),
                 "bat": (.3, 1.0, .34, .62, .55), "rose": (.3, .84, .42, .92, .8), "horse": (.42, .82, .28, .34, .26)}[ears]
            root = (hx - sk * .08, hy + sk * k[0], side * hw * k[2])
            tip = (hx - sk * .18, hy + sk * k[1], side * hw * k[3])
            pts, tris, hollow = flap(root, tip, (0, 0, 1), (1, 0, side * .3), sk * k[4], sk * .17,
                                     (sk*.082, 0, side*sk*.05), rows=7 if near else 2, cols=12 if near else 5)
        elif ears == "fold":
            root = (hx - sk * .02, hy + sk * .36, side * hw * .34)
            tip = (hx + sk * .3, hy + sk * .28, side * hw * .46)
            pts, tris, hollow = flap(root, tip, (0, 0, 1), (0, -1, 0), sk * .34, sk * .06, (0, sk * .1, 0), rows=5 if near else 2, cols=8 if near else 5)
        else:
            # Hanging ears from the top of the skull's side down past the cheek.
            drop, width, thick = {"flop": (.62, .42, .06), "long": (.95, .42, .06), "spaniel": (1.05, .55, .16)}[ears]
            root = (hx - sk * .12, hy + sk * .28, side * hw * .42)
            tip = (hx - sk * .13, hy + sk * (.18 - drop), side * hw * .74)
            pts, tris, hollow = flap(root, tip, (1, 0, 0), (0, 0, -side), sk * width*1.27, sk * (thick+.08), (0, 0, side * sk * .21),
                                     rows=6 if near else 2, cols=10 if near else 5)
        inner_part = "earin" if ears in ("cat", "tall", "up", "bat", "rose", "horse") else "ear"
        mid = [(root[k] + tip[k]) / 2 for k in range(3)]
        for part, keep in (("ear", False), (inner_part, True)):
            chosen = [t for t, h in zip(tris, hollow) if h == keep]
            add(part, pts, chosen, lambda c, m=mid: m)
        # An eye: a ball set into the skull, looking ahead and to the side; a pupil and a glint of light.
        spread = .45 if f["name"] == "cat" else .62 if f["name"] != "horse" else 1.2
        look = unit((math.cos(spread), .12, side * math.sin(spread)))
        slit = f["name"] == "cat"
        r = sk * (.135 if slit else .11 if f["name"] != "horse" else .09)
        start = (hx + sk * .25, hy + sk * .1, side * hw * .12)
        surface = skin(start, unit((look[0], .1, look[2] * 1.4)))
        if pose == "sleeping":
            pts, tris = ellipsoid(surface, (r*.64, r*.12, r*.91), 3, 5, side*spread)
            add("pupil", pts, tris, lambda c, o=surface: o)
            continue
        inset = .62 if slit else .5
        centre = tuple(surface[k] - look[k] * r * inset for k in range(3))
        pts, tris = ellipsoid(centre, (r, r, r), 8 if near else 3, 12 if near else 4)
        tris = inward(pts, tris, lambda c, o=centre: o)
        iris, pupil = [], []
        for t in tris:
            c = unit([sum(pts[i][k] for i in t) / 3 - centre[k] for k in range(3)])
            ahead = sum(c[k] * look[k] for k in range(3))
            across = abs(c[0] * look[2] - c[2] * look[0])
            dark = ahead > .72 and (across < .24 or not slit) if near else ahead > .3
            (pupil if dark else iris).append(t)
        rest = [tuple(p[k] + rest_shift[k] for k in range(3)) for p in pts]
        pieces.append(("eye", pts, iris, rest))
        pieces.append(("pupil", pts, pupil, rest))
        if near:
            g = tuple(centre[k] + look[k] * r * .92 + (0, r * .38, 0)[k] for k in range(3))
            gp, gt = ellipsoid(g, (r * .2, r * .2, r * .2), 4, 6)
            add("glint", gp, gt, lambda c, o=g: o)
    if near:
        trim(f, pose, head, nose, skin, add)
    if near and f["name"] not in ("cat", "horse"):
        base = (.27, (f["leg"] if pose == "standing" else f["paw"]*1.1) + f["depth"] * .78)
        at = ((base[0] * .35 + hx * .65), (base[1] * .35 + hy * .65) - sk * .08, 0)
        tilt = math.atan2(hx - base[0], hy - base[1]) * .8
        # Round the neck where the collar sits (a husky's ruff lies behind it).
        neck = sorted((l for l in lumps if l.part == "neck"), key=lambda l: math.dist(l.at, at))[:2]
        radius = max(l.r[2] for l in neck) * .95 if neck else hw * .4
        pts, tris = ring(at, radius, sk * .035, -tilt, 5, 18)
        add("collar", pts, tris, lambda c, o=at, rr=radius, tt=-tilt: _ring_core(c, o, rr, tt))
    return pieces


def _ring_core(p, at, radius, tilt):
    # The nearest point on the collar's core circle: inside its tube.
    x, y, z = p[0] - at[0], p[1] - at[1], p[2] - at[2]
    x, y = x * math.cos(-tilt) - y * math.sin(-tilt), x * math.sin(-tilt) + y * math.cos(-tilt)
    a = math.atan2(z, x)
    cx, cz = radius * math.cos(a), radius * math.sin(a)
    cx, cy = cx * math.cos(tilt), cx * math.sin(tilt)
    return (at[0] + cx, at[1] + cy, at[2] + cz)


def fields(f, part, rest, shade_noise):
    """A vertex's four fields from its standing place: shade, pattern (tabby stripes or spots), patches, underside."""
    x, y, z = rest
    L, D = f["leg"], f["depth"]
    v = Vector((x, y, z))
    under = max(0.0, min(1.0, .5 - (y - (L + D * .55)) / D * 1.3)) if part in ("body", "neck") else \
        {"muzzle": .8, "head": .35 if y < 0 else .35, "leg": .7, "foot": 1.0, "tail": .4}.get(part, .5)
    if part in ("head", "muzzle"):
        under = max(0.0, min(1.0, .5 - (y - (L + D * 1.1)) / (f["skull"] * .9))) * .8 + (.2 if part == "muzzle" else 0)
    grain = Vector((x * 19, y * 62, z * 48))
    shade = 1.05 - .16 * under + .062 * shade_noise.noise(v * 9) + .07 * shade_noise.noise(grain)
    if part == "earin":
        shade *= .77 + .25 * min(1, abs(z) / f["headW"])
    if part == "tail" and f["name"] == "horse":
        shade *= .68
    pattern = 0.0
    if f.get("pattern") == "stripes":
        warp = .05 * noise.noise(v * 7)
        if part in ("leg", "foot"):
            pattern = .5 + .5 * math.sin(2 * math.pi * (y * 7 + warp * 1.5))
        elif part == "tail":
            pattern = .5 + .5 * math.sin(2 * math.pi * ((y - x) * 6 + warp * 1.5))
        elif part in ("head", "muzzle"):
            pattern = (.5 + .5 * math.sin(2 * math.pi * (z * 16 + warp * 2))) * max(0, min(1, (y - L - D) / f["skull"] * 2))
        else:
            pattern = (.5 + .5 * math.sin(2 * math.pi * (x * 5.5 + warp * 2.5 + abs(z) * 1.5))) * (1 - under) ** .5
    elif f.get("pattern") == "spots":
        # Small round spots: only the cells' near centres (Voronoi F1 runs -1 at a centre to 1 far away).
        d = noise.noise(v * 11, noise_basis="VORONOI_F1")
        pattern = max(0.0, min(1.0, (-.25 - d) / .15))
    patches = .5 + .5 * noise.noise(v * 3.2 + Vector((7.1, 3.3, 1.7)))
    return (max(0, min(1, shade / 1.3)), max(0, min(1, pattern)), max(0, min(1, patches)), under)


def build(name, out_dir):
    f = fitted(name)
    meshes, far = [], []
    shade_noise = noise
    for pose in POSES:
        lumps, head, nose = rested(f, pose)
        standing_head = rested(f, "standing")[1] if pose != "standing" else head
        shift = (standing_head[0] - head[0], standing_head[1] - head[1], 0)
        skin = melt(lumps, f["paw"] * .32)
        for level in ("near", "mid"):
            pos, tris = decimated(skin, BUDGET[level][pose])
            owners = [nearest(lumps, tuple(sum(pos[i][k] for i in t) / 3 for k in range(3))) for t in tris]
            tris = inward(pos, tris, lambda c: nearest(lumps, c).at)
            vert_owner = [nearest(lumps, p) for p in pos]
            pieces = {}
            for t, lump in zip(tris, owners):
                pieces.setdefault(lump.part, []).append(t)
            parts = [(part, pos, ts, [rest_of(o, p) for o, p in zip(vert_owner, pos)]) for part, ts in pieces.items()]
            parts += attachments(f, lumps, head, nose, level == "near", shift, pose, surface_of(pos, tris))
            prims = []
            for part, p, ts, rest in parts:
                used = sorted({i for t in ts for i in t})
                index = {i: n for n, i in enumerate(used)}
                prims.append((part, [p[i] for i in used], [fields(f, part, rest[i], shade_noise) for i in used],
                              [tuple(index[i] for i in t) for t in ts]))
            mesh = (pose + "/" + level, prims)
            (meshes if level == "near" else far).append(mesh)
        remove(skin)
    extras = {"scale": f["scale"], "legs": round(f["leg"], 4)}
    size = write_glb(os.path.join(out_dir, name + ".glb"), meshes, extras)
    print(name, "scale", f["scale"], "legs", round(f["leg"], 4), "bytes", size)
    return [(name + "/" + mesh_name, prims) for mesh_name, prims in far], extras


def main():
    out_dir = os.path.abspath(arg("out", os.path.join(HERE, "..", "src", "worlds", "shared", "three", "bodies")))
    os.makedirs(out_dir, exist_ok=True)
    only = [n for n in arg("only", "").split(",") if n]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    noise.seed_set(7)
    far, sizes = [], {}
    for name in SPECIES:
        if only and name not in only:
            continue
        meshes, extras = build(name, out_dir)
        far += meshes
        sizes[name] = extras
    if not only:
        print("far", "bytes", write_glb(os.path.join(out_dir, "far.glb"), far, {"bodies": sizes}))


main()
