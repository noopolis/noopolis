"""The carved stones of the Colosseum for near eyes, modelled after the pieces found in the building: the capital of the top
colonnade and what stands at the doors between the seats. Writes the shapes of all levels and the map of the fine cuts of
each stone into a folder, from which `scripts/pack-stones.mjs` lays the one file the page fetches. Run from `packages/builder`:

    blender -b --factory-startup -t 4 --python-exit-code 1 --python blender/build_colosseum_stones.py -- --out=<dir> [--only=capital] [--look]
    SHARP=<sharp> node scripts/pack-stones.mjs <dir> src/worlds/engines/street/three/stones/colosseum.bin
"""
import sys
from pathlib import Path

import numpy as np
from mathutils.bvhtree import BVHTree

HERE = Path(__file__).resolve().parent
sys.path.append(str(HERE))
import stone_sculpt as kit  # noqa: E402

ARGS = dict(a.lstrip("-").partition("=")[::2] for a in sys.argv[sys.argv.index("--") + 1:]) if "--" in sys.argv else {}
OUT = Path(ARGS["out"])


def build(name, parts, size, reach, floor=None):
    """Bakes and packs one stone: `parts` as (name, high, turns, mirrored, share of the map, levels)."""
    near = [levels[0] for *_, levels in parts]
    kit.unwrap(near, {o.name: dense for o, (_, _, _, _, dense, _) in zip(near, parts)})
    kit.bake_cuts([(levels[0], high) for _, high, _, _, _, levels in parts], size, reach, OUT / f"{name}.png")
    points, triangles = kit.whole([(high if len(high.data.polygons) < 60000 else levels[0], turns, both) for _, high, turns, both, _, levels in parts])
    tree, levels = BVHTree.FromPolygons(points.tolist(), triangles.tolist(), all_triangles=True), []
    for k in range(len(parts[0][5])):
        units = []
        for _, _, turns, both, _, objects in parts:
            p, n, uv, t = kit.corners(objects[k], k == 0)
            if both:
                # In the middle, where the mirrored half begins, the skin looks straight ahead.
                n[np.abs(p[:, 0]) < 1e-4, 0] = 0
                n /= np.maximum(np.linalg.norm(n, axis=1), 1e-6)[:, None]
            # The light is worked out where the first copy stands.
            q, m = kit.turned(p, turns[0], False), kit.turned(n, turns[0], False)
            light = kit.open_sky(q, m, tree, 48 if k == 0 else 32, floor=floor)
            stream, count, faces = kit.packed(p, n, uv, light, t, k == 0)
            units.append((stream, count, faces, turns, both, k == 0))
        levels.append(units)
        print("LEVEL", name, k, "triangles", sum(u[2] * len(u[3]) * (1 + u[4]) for u in units), "bytes before zip", sum(len(u[0]) for u in units))
    return levels


def look(name, parts, eyes):
    if "look" in ARGS:
        whole = kit.solid("whole", *kit.whole([(levels[0], turns, both) for _, _, turns, both, _, levels in parts]))
        for k, (eye, at, lens) in enumerate(eyes):
            kit.clay(OUT / f"{name}-look-{k}.png", [whole], eye, at, lens)
        kit.bpy.data.objects.remove(whole)


def capital():
    import colosseum_capital
    parts = colosseum_capital.parts()
    look("capital", parts, (((0, -3.2, .9), (0, 0, .55), 60), ((.35, -1.35, .95), (.12, 0, .72), 60)))
    return build("capital", parts, 1024, .012)


def animal(name, sculpt, budgets, size, voxel=.0027, care=None):
    """A piece whose two sides are alike: a solid in a field of cells, thinned, and one half of it kept."""
    field = sculpt(voxel)
    points, quads = kit.skin(field.d, np.array([field.x[0], field.f[0], field.z[0]], float), voxel)
    points[:, 1] *= -1
    high = kit.solid(name, points, quads[:, ::-1])
    if care:
        kit.weigh(high, care(points))
    near = kit.thin(high, budgets[0], name + "-0", calm=2, care=.8 if care else 0)
    levels = [near] + [kit.thin(near, b, f"{name}-{k + 1}") for k, b in enumerate(budgets[1:])]
    parts = [(name, high, [0.], True, 1.0, [kit.half(o) for o in levels])]
    look(name, parts, (((2.6, -1.9, 1.0), (0, 0, .55), 50), ((.9, -1.2, 1.1), (0, -.15, .8), 50)))
    return build(name, parts, size, .012, floor=0)


def griffin():
    from colosseum_griffin import griffin as sculpt
    head = lambda p: .25 + .75 * ((p[:, 1] < -.15) & (p[:, 2] > .80))
    return animal("griffin", sculpt, (4000, 1200, 330, 90), 1024, care=head)


def dolphin():
    from colosseum_ends import dolphin as sculpt
    return animal("dolphin", sculpt, (2300, 700, 220, 70), 1024)


def scroll():
    from colosseum_ends import scroll as sculpt
    return animal("scroll", sculpt, (1700, 560, 180, 60), 1024)


def panel():
    """The tendrils in the fields of the balustrades. It looks to its right and runs along the depth, as the slope does."""
    from colosseum_ends import HIGH, LONG, tendrils
    across, up, height = tendrils(.0016)
    n, m = across.shape
    points = np.stack([height, LONG / 2 - across, up], -1).reshape(-1, 3)
    i, j = np.meshgrid(np.arange(n - 1), np.arange(m - 1), indexing="ij")
    a = (i * m + j).reshape(-1)
    high = kit.solid("panel", points, np.stack([a, a + 1, a + m + 1, a + m], 1))
    near = kit.thin(high, 1900, "panel-0", calm=1)
    parts = [("panel", high, [0.], False, 1.0, [near] + [kit.thin(near, b, f"panel-{k}") for k, b in enumerate((420, 60, 2))])]
    look("panel", parts, (((1.6, 0, .21), (0, 0, .21), 50), ((.5, -.5, .35), (0, -.2, .2), 50)))
    return build("panel", parts, 1024, .008)


kit.reset()
STONES = {"capital": capital, "griffin": griffin, "dolphin": dolphin, "scroll": scroll, "panel": panel}
OUT.mkdir(parents=True, exist_ok=True)
for name in ARGS.get("only", ",".join(STONES)).split(","):
    kit.write_stone(OUT, name, STONES[name]())
