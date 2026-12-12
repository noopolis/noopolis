"""Rebuild with blender -b --factory-startup --python-exit-code 1 -P blender/build_trees.py
from packages/builder. Local y up, unit height and width, fork at .3. The instance
stretches these three measurements independently to fit the register and the site.
"""
import math
from pathlib import Path
from random import Random
import sys

import bpy
import bmesh
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).parent))
from body_glb import write_glb

# Crown profile, scaffold count, trunk radius, leaf spray radius, vertical aspect,
# height of the leader above the first fork, and crookedness of the scaffold.
HABIT = {
    "elm":       ("vase",  13, .021, .122, .98, .36, .12),
    "plane":     ("dome",  12, .026, .135, .94, .42, .24),
    "linden":    ("egg",   15, .023, .149, .94, .85, .09),
    "maple":     ("round", 13, .025, .142, .88, .53, .16),
    "chestnut":  ("dome",  14, .027, .152, .99, .56, .13),
    "ash":       ("vase",  12, .022, .106, .92, .57, .15),
    "blossom":   ("round", 10, .032, .149, .90, .43, .22),
    "birch":     ("egg",   14, .022, .114, .91, .94, .13),
    "willow":    ("drape", 14, .027, .119, .97, .44, .17),
    "poplar":    ("spire", 17, .039, .133, .84, .96, .06),
    "conifer":   ("tiers", 17, .032, .146, .66, .99, .04),
    "oak":       ("broad", 13, .031, .128, .82, .35, .29),
    "beech":     ("round", 14, .024, .142, .98, .76, .12),
    "robinia":   ("round", 11, .023, .108, .86, .57, .25),
    "jacaranda": ("broad", 13, .021, .124, .76, .27, .23),
    "lapacho":   ("vase",  12, .024, .134, .88, .48, .17),
    "silk-floss":     ("round", 12, .036, .124, .85, .34, .21),
    "tipa":      ("broad", 14, .023, .123, .74, .44, .24),
    "ficus":     ("dome",  14, .034, .153, .98, .44, .11),
    "olive":     ("broad", 11, .046, .110, .89, .22, .32),
    "umbrella":  ("table", 13, .018, .134, .93, .26, .12),
    "pine":      ("tiers", 14, .027, .135, .63, .93, .13),
    "cypress":   ("spire", 17, .048, .156, .72, .99, .03),
    "cherry":    ("broad", 11, .027, .136, .89, .32, .25),
    "palm":      ("fan",   14, .022, .102, .66, .57, .05),
    "ginkgo":    ("egg",   13, .028, .128, .79, .93, .11),
}

UP = Vector((0, 1, 0))


def radial(angle):
    return Vector((math.cos(angle), 0, math.sin(angle)))


def ico():
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1)
    bm.verts.index_update()
    points = [v.co.copy() for v in bm.verts]
    faces = [tuple(v.index for v in f.verts) for f in bm.faces]
    bm.free()
    return points, faces


POINTS, FACES = ico()


class Part:
    def __init__(self, name):
        self.name = name
        self.vertices, self.fields, self.faces = [], [], []

    def add(self, point, shade, mottle=0):
        self.vertices.append(point)
        self.fields.append((shade / 1.4, mottle, 0, 1))
        return len(self.vertices) - 1

    def export(self, scale, top):
        # Blender triangulates the fluted trunk and bent limbs, sharing the
        # ring vertices so their bark shading carries through each joint.
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata(self.vertices, [], self.faces)
        mesh.calc_loop_triangles()
        positions = [(v.co.x * scale, v.co.y / top, v.co.z * scale) for v in mesh.vertices]
        faces = [tuple(f.vertices) for f in mesh.loop_triangles]
        bpy.data.meshes.remove(mesh)
        return self.name, positions, self.fields, faces


def grow(kind, variant):
    profile, count, radius, size, aspect, leader, kink = HABIT[kind]
    rng = Random(kind + str(variant))
    between = rng.uniform
    wood, twig, leaf, edge, flower = [Part(n) for n in ("wood", "twig", "leaf", "edge", "flower")]

    def branch(points, radii, sides, part=wood, trunk=False):
        last = []
        axis = radial(between(0, math.tau))
        for j, (centre, r) in enumerate(zip(points, radii)):
            direction = (points[min(j + 1, len(points) - 1)] - points[max(j - 1, 0)]).normalized()
            tangent = direction.cross(axis).normalized()
            axis = tangent.cross(direction)
            ring = []
            for i in range(sides):
                a = math.tau * i / sides
                offset = axis * math.cos(a) + tangent * math.sin(a)
                flare = 1.38 if trunk and not j and i % 2 else 1
                shade = .74 + .20 * (i % 2) + between(-.09, .12)
                fleck = kind in ("birch", "plane", "palm", "silk-floss", "cherry") and rng.random() < .29
                ring.append(part.add(centre + offset * r * flare, shade, int(fleck)))
            if last:
                for i in range(sides):
                    part.faces.append((last[i-1], last[i], ring[i], ring[i-1]))
            last = ring

    def spray(centre, width, height, part):
        # Uneven leaf masses and fans of sunlit terminal leaves break up the
        # silhouette. Bottoms and the shaded interior stay dark.
        base = len(part.vertices)
        hue = between(.9, 1.12)
        for v in POINTS:
            k = between(.73, 1.23)
            p = centre + Vector((v.x * width, v.y * height, v.z * width)) * k
            light = (.59 + .41 * p.y + .22 * v.y) * hue
            part.add(p, light)
        part.faces.extend(tuple(base + v for v in f) for f in FACES)
        # Fold short fans out of the cluster surface. A willow has pendant
        # branchlets instead, with leaves trailing below the larger masses.
        for i in range(5):
            v = part.vertices[base + i * 2]
            side = radial(between(0, math.tau)) * (width * .27)
            tip = v.lerp(centre, -.22) + UP * between(-.014, .014)
            foot = v.lerp(centre, .28)
            if profile == "drape":
                tip = v - UP * between(.08, .2)
                side *= .57
            shade = between(.78, 1.18) * hue
            a = part.add(foot - side, shade * .85)
            b = part.add(foot + side, shade * .94)
            c = part.add(tip - side * .76, shade * 1.08)
            d = part.add(tip + side * .52 + UP * .018, shade * 1.12)
            part.faces.extend([(a, b, c), (b, d, c)])

    # Root buttresses, bole, collar and tapered leader.
    fork = radial(between(0, math.tau)) * (kink * .15) + UP * .3
    bulge = 1.65 if kind == "silk-floss" else 1
    branch([Vector(), fork * .22, fork * .55 + radial(variant) * (.038 * kink), fork * .83, fork],
           [radius * 1.55, radius * 1.1, radius * bulge, radius * .94, radius], 10, trunk=True)
    crown = fork + UP * (.66 * leader)
    branch([fork, crown], [radius, radius * .12], 6)
    for i in range(count):
        u = (i + between(.07, .92)) / count
        a = i * 2.39996 + between(-.37, .37)
        out, side = radial(a), radial(a + math.pi / 2)
        reach = {
            "vase": .35 * (1 - u**5) * (.8 + .35 * u),
            "dome": .36 * math.sqrt(1 - u**2),
            "egg": .35 * (1 - u**1.65),
            "round": .34 * math.sqrt(1 - (u * 1.6 - .63)**2),
            "broad": .37 * (1 - u**3),
            "drape": .39 * (1 - u**4),
            "spire": .32 * (1 - u**4),
            "tiers": .4 * (1 - u),
            "table": .38 * (1 - u**2),
            "fan": .45 * (1 - u**3),
        }[profile] * between(.87, 1.09)
        h = .42 + .48 * u
        if profile in ("table", "broad", "vase", "drape"):
            h = (.7 if profile == "table" else .56) + (.2 if profile == "table" else .34) * u
        start = fork.lerp(crown, u * .92)
        tip = out * reach + UP * (h + between(-.035, .035))
        bend = side * (kink * between(-.43, .43))
        elbow = start.lerp(tip, between(.34, .6)) + bend
        if profile in ("broad", "round", "dome", "vase", "table"):
            elbow += UP * between(-.055, .087) + out * between(-.037, .044)
        if profile == "vase":
            elbow -= out * .064
        if profile in ("tiers", "drape"):
            elbow += UP * .065
        if profile == "fan":
            start = crown
            elbow = start.lerp(tip, .5) + UP * .27
        thick = radius * (.26 if profile in ("fan", "tiers", "spire") else .54) * (1 - .5 * u)
        if profile in ("broad", "round", "dome", "vase", "table"):
            joint = start.lerp(elbow, .52) + side * between(-.042, .042) + UP * between(-.02, .04)
            branch([start, joint, elbow, tip], [thick, thick * .8, thick * .61, .002], 4)
        else:
            branch([start, elbow, tip], [thick, thick * .61, .002], 4)
        if profile == "fan":
            for j in range(1, 16):
                f = j / 16
                mid = start.lerp(elbow, f * 2) if f < .5 else elbow.lerp(tip, f * 2 - 1)
                for sign in (-1, 1):
                    end = mid + out * .09 + side * (.078 * sign * math.sin(math.pi * f)) - UP * .075
                    leaf.faces.append((leaf.add(mid, 1), leaf.add(mid + out * .043, 1.2), leaf.add(end, .75)))
            continue
        for j in (-1, 0, 1):
            end = tip + side * (j * size * 1.04) - out * (abs(j) * size * .72)
            end.y += between(-.06, .048) if j else .028
            if j:
                branch([elbow, end], [thick * .44, .0016], 3)
            for sign in (-1, 1):
                bud = end + side * (size * .49 * sign) + out * (.44 * size) + UP * between(.037, .103)
                branch([end, bud], [.002, .0005], 3, twig)
            width = size * between(.83, 1.09)
            height = width * aspect
            if profile == "drape" and u < .72:
                height = between(.14, .23)
                width *= .77
                end.y -= height * .64
            if profile == "tiers":
                end.y -= .04
            part = leaf if j == 0 else flower if j == 1 else edge
            spray(end, width, height, part)
            # Smaller off-centre tufts keep the large crowns from reading as
            # regular rings. Use the same leaf stage as their parent branch.
            if count <= 14 and j != 0 and profile != "tiers":
                tuft = end + side * (width * j * .72) + UP * between(-.085, .083)
                base = len(part.vertices)
                for k, v in enumerate([out, -out, side, -side, UP, -UP]):
                    p = tuft + v * (height if k >= 4 else width) * between(.44, .78)
                    part.add(p, (.75 + .35 * p.y + v.y * .21) * between(.86, 1.08))
                for k in (0, 1):
                    for l in (2, 3):
                        part.faces.extend([(base + k, base + l, base + 4), (base + l, base + k, base + 5)])
    parts = [p for p in (wood, twig, leaf, edge, flower) if p.faces]
    top = max(v.y for p in parts for v in p.vertices)
    width = max(math.hypot(v.x, v.z) for p in parts for v in p.vertices)
    return [p.export(.52 / width, top) for p in parts]


out = Path(__file__).resolve().parents[1] / "src/worlds/shared/three/trees"
out.mkdir(exist_ok=True)
args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
for kind in args or HABIT:
    if kind in ("elm", "plane", "linden", "maple", "blossom"):
        print(kind, "uses scripts/city-map-bake-tree-models.ts")
        continue
    models = [(str(i), grow(kind, i)) for i in range(3)]
    total = write_glb(out / (kind + ".glb"), models, {"kind": kind}, reach=1, generator="noopolis blender/build_trees.py")
    print(kind, total, "bytes", max(sum(len(part[3]) for part in model) for _, model in models), "triangles")
