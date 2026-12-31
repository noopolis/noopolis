# Builds the close level of the finished street cars, headless in Blender, from the measured body of the near level:
#   blender -b --factory-startup --python-exit-code 1 --python blender/build_cars.py -- --body=<open.json> --out=<raw.json> [--car=<id>]
# Before it, `node scripts/street-car-glb.ts open <near.glb> <open.json>` lays the body out as plain numbers. After it,
# `node scripts/street-car-glb.ts close <raw.json> <close.glb>` thins, packs and compresses. The light that reaches each
# corner is worked out here once: how much of the sky and the street it sees past everything else, and from which side. The
# length of that side tells how much room is in front of the corner: short in a fold or a footwell, 1 where nothing is near.
import json
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import car_cockpit  # noqa: E402
import car_dash  # noqa: E402
import car_fit  # noqa: E402
import car_outside  # noqa: E402
import car_skin  # noqa: E402
import car_seats  # noqa: E402
import car_trim  # noqa: E402
from car_mesh import Mesh, join, normals  # noqa: E402
from car_specs import CABINS  # noqa: E402

RAYS, LIFT = 96, .002
ROOM, TIGHT = .60, .35      # as far as a neighbour takes light from a corner (m), and the length of a side with no room at all
FAR = 6.                    # a ray that meets nothing so far is out in the street
GROUND, UNDER = .38, .04    # what the street gives back beside the sky's 1, and what the ground under the car does


def cabin(c):
    """What stands once inside, and what stands on the left and again, mirrored, on the right."""
    single, pair = car_trim.lining(c)
    bench = car_seats.bench(c) if getattr(c, "rear", True) else []
    dash = car_cockpit.dashboard(c) if hasattr(c, "style") else car_dash.dashboard(c)
    if not hasattr(c, "style"):
        dash += car_cockpit.outlets(c.stack[0][0] - .03, c.stack[0][1] + .057, .033)
    return [*car_seats.front_seat(c, 1), *pair], [*bench, *dash, *car_dash.steering(c), *car_dash.console(c), *single]


def read_body(path):
    with open(path) as file:
        return {name: Mesh(np.array(m["p"]).reshape(-1, 3), np.array(m["i"]).reshape(-1, 3), name, 40) for name, m in json.load(file).items()}


def parts_of(c, path):
    body, clear, wheel = car_outside.outside(c, read_body(path))
    pair, whole = cabin(c)
    skin = next(m for m in body if m.name == "body")
    if hasattr(c, "style"):
        car_skin.line_inside(c, pair, skin)
    body += car_skin.shuts(c, skin, [*body, *clear])
    return pair, whole, body, clear, wheel


def ways(n):
    """Directions spread evenly over the ball."""
    i = np.arange(n) + .5
    y, a = 1 - 2 * i / n, i * math.pi * (3 - math.sqrt(5))
    r = np.sqrt(1 - y * y)
    return np.c_[r * np.cos(a), y, r * np.sin(a)]


def light(points, normal, clear):
    """For each corner the side its light comes from, as long as it has room, and its share of what it would get with nothing
    around. `clear` tells how far each corner sees along a way."""
    way = ways(RAYS * 2)
    sums, open_ = np.zeros((len(points), 3)), np.zeros(len(points))
    plain, room, whole = np.zeros(len(points)), np.zeros(len(points)), np.zeros(len(points))
    at = points + normal * LIFT
    for d in way:
        share = normal @ d
        face = np.flatnonzero(share > .02)
        if d[1] >= 0:
            gives = np.ones(len(face))
        else:       # where the ray meets the ground: dark under the car, pale in the street
            t = at[face, 1] / -d[1]
            x, z = at[face, 0] + d[0] * t, at[face, 2] + d[2] * t
            off = np.maximum(np.maximum(np.abs(x) - .75, np.abs(z) - 1.85), 0)
            gives = UNDER + (GROUND - UNDER) * np.clip(off / .5, 0, 1)
        plain[face] += share[face] * (1 if d[1] >= 0 else GROUND)
        far = clear(at[face], d)
        got = share[face] * gives * (far >= FAR)
        whole[face] += share[face]
        room[face] += share[face] * np.minimum(far / ROOM, 1)
        open_[face] += got
        sums[face] += got[:, None] * d
    size = np.linalg.norm(sums, axis=1)
    side = np.where(size[:, None] > 1e-6, sums / np.maximum(size, 1e-6)[:, None], normal)
    side *= TIGHT + (1 - TIGHT) * (room / np.maximum(whole, 1e-6))[:, None]
    return side, np.clip(open_ / np.maximum(plain, 1e-6), 0, 1)


def blender_clear(meshes):
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    v, f, at = [], [], 0
    for m in meshes:
        v += m.v.tolist()
        f += (m.f + at).tolist()
        at += len(m.v)
    tree = BVHTree.FromPolygons(v, f)

    def clear(points, way):
        d = Vector(way)
        return np.array([FAR if hit is None else hit for hit in (tree.ray_cast(p, d, FAR)[3] for p in points.tolist())])
    return clear


def lay_out(meshes, clear=None):
    """All corners of the parts by material: places, normals, light and triangles."""
    by = {}
    for m in meshes:
        p, n, part = normals(m)
        for k in np.unique(part.astype(str)):
            by.setdefault(k, []).append((p[np.repeat(part == k, 3)], n[np.repeat(part == k, 3)]))
    out = {}
    for k in sorted(by):
        p, n = np.vstack([a for a, _ in by[k]]), np.vstack([b for _, b in by[k]])
        _, first, back = np.unique(np.c_[np.round(p * 50000), np.round(n * 60)].astype(np.int64), axis=0, return_index=True, return_inverse=True)
        p, n = p[first], n[first]
        out[k] = {"p": p.round(6).ravel().tolist(), "n": n.round(4).ravel().tolist(), "i": back.ravel().tolist()}
        if k == "car_gap":
            side = car_skin.across_gap(p, back.reshape(-1, 3))
            out[k]["l"] = np.c_[side, np.ones(len(side))].round(3).ravel().tolist()
        elif clear:
            side, much = light(p, n, clear)
            # The chrome handle may cover a corner shared by an entire door. The shade under it
            # belongs to the recess, never to the full triangle. The same applies behind a clear lens.
            if k in ("car_paint", "car_taillight", "car_reverse"):
                floor = .75 if k == "car_paint" else .85
                dark = much < floor
                side[dark] = n[dark]
                much[dark] = floor
            out[k]["l"] = np.c_[side, much].round(3).ravel().tolist()
    return out


def build(name, body_path, sight=blender_clear, meet=car_fit.blender_meet):
    """Three groups: what stands once, what the right side repeats mirrored, and one wheel for all four places."""
    c = CABINS[name]
    pair, whole, body, clear, wheel = parts_of(c, body_path)
    right = [m.mirrored() for m in pair]
    every = {}
    for m in [*whole, *body, *clear, *(p for p in pair), *(w for w, _ in wheel)]:
        every.setdefault(m.name, []).append(m)
    for m in right:
        every.setdefault(f"right {m.name.replace('left ', '')}", []).append(m)
    cut = car_fit.clashes({name: join(own) for name, own in every.items()}, meet)
    # The upper sheet is visible on both sides. A seat lining can meet an inner wheel tub,
    # but must never come out through the metal above the arches.
    skin = next(m for m in body if m.name == "body")
    coat = car_outside.pick(skin, skin.v[skin.f, 1].min(1) > c.tyre_r * 2 + .05)
    for m in (*pair, *right):
        if m.name in ("rear pillar", "side panel", "middle pillar", "door card") and meet(m, coat):
            cut.append((m.name, "outer sheet"))
    if cut:
        raise ValueError(f"Parts of {name} cut into each other: {cut}")
    clear_way = sight([*whole, *body, *pair, *right, *(w for w, _ in wheel)])
    for m in whole:     # the instruments and pedals keep their order for a driver on the right, all else is mirrored
        m.part = np.array([f"{p}@{'shift' if m.name == 'instruments' or m.name.endswith('pedal') else 'hand'}" for p in m.part], dtype=object)
    home = wheel[0][0]
    return {"wheelX": c.wheel[0], "hubs": [list(at) for _, at in wheel],
            "groups": {"whole": lay_out([*whole, *body, *clear], clear_way), "pair": lay_out(pair, clear_way), "wheel": lay_out([home], clear_way)}}


def argument(name, fallback=None):
    for a in sys.argv:
        if a.startswith(f"--{name}="):
            return a.split("=", 1)[1]
    return fallback


if __name__ == "__main__":
    made = build(argument("car", "hatch-compact-b"), argument("body"))
    with open(argument("out"), "w") as file:
        json.dump(made, file)
    print({group: sum(len(m["i"]) // 3 for m in parts.values()) for group, parts in made["groups"].items()})
