"""Things on the arrival drive read from the photo: lamp, beds, signs, hydrant, fountain and people."""
import math
import os

import bpy
from mathutils import Matrix, Vector

from arrival_photo_palms import PARTS, PhotoCamera

PEOPLE = os.path.join(PARTS, "clothes")
# file, photo column, distance (m), heading (0 = toward the camera), walking
PEOPLE_AT = [
    ("g20-summit-people/security-4/security-4-far-atlas.glb", 812, 46.0, 1.45, True),
    ("berlin-people/berlin-m10/berlin-m10-far-atlas.glb", 236, 62.0, 0.5, False),
    ("berlin-people/berlin-w-m12/berlin-w-m12-far-atlas.glb", 300, 63.5, -0.6, False),
    ("berlin-people/berlin-m10/berlin-m10-far-atlas.glb", 312, 64.0, 1.0, False),
    ("g20-summit-people/security-4/security-4-far-atlas.glb", 336, 61.5, 0.2, False),
    ("berlin-people/berlin-w-m12/berlin-w-m12-far-atlas.glb", 515, 63.0, -1.7, True),
]


class Shapes:
    """Simple closed shapes on one bmesh; m is the material number."""

    def __init__(self, bm, uv_layer):
        self.bm, self.uv = bm, uv_layer

    def face(self, points, m, smooth=False):
        f = self.bm.faces.new([self.bm.verts.new(p) for p in points])
        f.material_index, f.smooth = m, smooth
        for loop in f.loops:
            c = loop.vert.co
            loop[self.uv].uv = ((c.x + c.y) * 0.9, c.z * 0.9)
        return f

    def lathe(self, at, profile, m, sides=12, waves=0.0):
        """profile: (radius, height) from the bottom up."""
        rings = []
        for r, z in profile:
            rings.append([self.bm.verts.new((at[0] + math.cos(a) * r * (1 + waves * math.cos(a * 8)), at[1] + math.sin(a) * r * (1 + waves * math.cos(a * 8)), at[2] + z))
                          for a in (k / sides * math.tau for k in range(sides))])
        for low, high in zip(rings, rings[1:]):
            for k in range(sides):
                n = (k + 1) % sides
                f = self.bm.faces.new((low[k], low[n], high[n], high[k]))
                f.material_index, f.smooth = m, True
                for loop, uv in zip(f.loops, ((k, 0), (k + 1, 0), (k + 1, 1), (k, 1))):
                    loop[self.uv].uv = (uv[0] / sides * 1.4, loop.vert.co.z * 0.9)
        top = self.bm.faces.new(rings[-1])
        top.material_index = m

    def bar(self, a, b, width, thick, m, side=None):
        a, b = Vector(a), Vector(b)
        along = (b - a).normalized()
        s = (Vector(side) if side else along.cross(Vector((0, 0, 1)) if abs(along.z) < 0.9 else Vector((1, 0, 0)))).normalized()
        t = along.cross(s).normalized()
        c = [[p + s * (i * width / 2) + t * (j * thick / 2) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))] for p in (a, b)]
        for k in range(4):
            n = (k + 1) % 4
            self.face((c[0][k], c[0][n], c[1][n], c[1][k]), m)
        self.face(c[0][::-1], m)
        self.face(c[1], m)

    def leaves(self, rng, count, place, size, mats):
        """Loose leaf triangles; place() gives a point and the direction that looks out of the plant."""
        for _ in range(count):
            p, out = place()
            s, m = rng.uniform(*size), mats[int(rng.random() * len(mats))]
            a = Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 1))).cross(out).normalized()
            b = (out + Vector((rng.gauss(0, .45), rng.gauss(0, .45), rng.gauss(0.2, .45)))).normalized()
            c = Vector(p)
            self.face((c - a * s * 0.42, c + a * s * 0.42, c + b * s), m)


def street_lamp(s: Shapes, at, top: float, iron: int, glass: int):
    x, y, z = at
    s.lathe(at, ((0.19, 0), (0.19, 0.55), (0.15, 0.62), (0.15, 0.86), (0.175, 0.9), (0.175, 0.98), (0.095, 1.06), (0.085, 1.5), (0.115, 1.53), (0.115, 1.6), (0.08, 1.64), (0.065, top - z - 1.35), (0.06, top - z - 0.95)), iron, 10)
    arm = top - 0.98
    s.lathe((x, y, arm - 0.12), ((0.07, 0), (0.13, 0.08), (0.13, 0.2), (0.05, 0.28), (0.05, 0.5), (0.02, 0.62)), iron, 8)
    for k in range(4):
        a = 1.3981 + math.pi / 4 + k * math.pi / 2
        px, py = x + math.cos(a) * 0.34, y + math.sin(a) * 0.34
        s.bar((x, y, arm), (px, py, arm + 0.02), 0.05, 0.07, iron)
        s.bar((x, y, arm - 0.22), (px, py, arm - 0.02), 0.03, 0.03, iron)
        s.lathe((px, py, arm - 0.30), ((0.008, 0), (0.035, 0.07), (0.02, 0.14), (0.055, 0.2), (0.04, 0.30), (0.03, 0.38), (0.09, 0.47), (0.095, 0.5)), iron, 8)
        s.lathe((px, py, arm + 0.20), ((0.075, 0), (0.125, 0.10), (0.13, 0.24), (0.115, 0.36), (0.07, 0.42)), glass, 10)
        s.lathe((px, py, arm + 0.60), ((0.12, 0), (0.125, 0.025), (0.05, 0.10), (0.02, 0.14), (0.006, 0.24)), iron, 8)


def folding_sign(s: Shapes, at, turn: float, h: float, w: float, board: int):
    """Two boards that lean on each other; turn is the direction the front looks."""
    n, side = Vector((math.cos(turn), math.sin(turn), 0)), (-math.sin(turn), math.cos(turn), 0)
    top = Vector((at[0], at[1], at[2] + h))
    for way in (1, -1):
        foot = Vector(at) + n * (way * h * 0.36)
        s.bar(foot, top, w, 0.035, board, side)
    s.bar(Vector(at) + n * (h * 0.2) + Vector((0, 0, h * .42)), Vector(at) - n * (h * 0.2) + Vector((0, 0, h * .42)), 0.02, 0.02, board)


def hydrant(s: Shapes, at, h: float, red: int, white: int):
    r = h * 0.2
    s.lathe(at, ((r * 1.25, 0), (r * 1.25, h * .06), (r * .85, h * .08), (r * .85, h * .56), (r * 1.1, h * .58), (r * 1.1, h * .63)), red, 10)
    s.lathe((at[0], at[1], at[2] + h * .63), ((r * 1.0, 0), (r * .95, h * .12), (r * .55, h * .25), (r * .25, h * .28), (r * .25, h * .36)), white, 10)
    for a in (0.0, math.pi * 0.5, math.pi, math.pi * 1.5):
        p = Vector((at[0], at[1], at[2] + h * .47))
        d = Vector((math.cos(a + 1.4), math.sin(a + 1.4), 0))
        s.bar(p + d * r * .7, p + d * r * 1.55, r * .75, r * .75, white)


def tiered_fountain(s: Shapes, at, stone: int, green: tuple, rng):
    """Three dark bowls on a carved stem inside a planted ring, 1.85 m tall as solved from the photo."""
    s.lathe(at, ((1.10, 0), (1.10, 0.10), (1.02, 0.12)), stone, 24)
    s.lathe(at, ((0.26, 0.1), (0.22, 0.24), (0.12, 0.34), (0.15, 0.46), (0.10, 0.56), (0.16, 0.64), (0.50, 0.74), (0.53, 0.78), (0.50, 0.79), (0.16, 0.73), (0.10, 0.78), (0.14, 0.92),
                    (0.08, 1.02), (0.13, 1.06), (0.35, 1.13), (0.37, 1.16), (0.34, 1.17), (0.11, 1.12), (0.07, 1.20), (0.10, 1.30), (0.06, 1.36), (0.21, 1.41), (0.23, 1.44), (0.20, 1.45),
                    (0.07, 1.42), (0.05, 1.50), (0.09, 1.60), (0.05, 1.70), (0.065, 1.76), (0.01, 1.86)), stone, 16)

    def ring():
        a, r = rng.random() * math.tau, 0.34 + 0.72 * math.sqrt(rng.random())
        return (at[0] + math.cos(a) * r, at[1] + math.sin(a) * r, at[2] + 0.14 + 0.16 * rng.random()), Vector((math.cos(a) * .4, math.sin(a) * .4, 1)).normalized()
    s.leaves(rng, 900, ring, (0.06, 0.12), green)


def white_bed(s: Shapes, at, r: float, kerb: int, dark: int, green: tuple, white: int, rng):
    s.lathe(at, ((r + 0.16, 0), (r + 0.16, 0.11), (r + 0.02, 0.12)), kerb, 28)
    s.lathe(at, ((r - 0.05, 0.10), (r * 0.8, 0.34), (r * 0.45, 0.46), (0.05, 0.5)), dark, 20)

    def dome(lift):
        def place():
            a, q = rng.random() * math.tau, math.sqrt(rng.random())
            return (at[0] + math.cos(a) * r * q, at[1] + math.sin(a) * r * q, at[2] + 0.10 + (0.44 + lift) * math.sqrt(max(0.0, 1 - q * q * .92))), Vector((math.cos(a) * q, math.sin(a) * q, 0.7)).normalized()
        return place
    s.leaves(rng, 1500, dome(0.0), (0.07, 0.13), green)
    s.leaves(rng, 520, dome(0.05), (0.05, 0.085), (white,))


def leafy_band(s: Shapes, line, height: float, rows, dark: int, kerb: int, rng, density: float):
    """A planted band along (x, y, ground z). rows: (from, to, height, materials) measured back from the line."""
    for (x0, y0, z0), (x1, y1, z1) in zip(line, line[1:]):
        a, b = Vector((x0, y0, 0)), Vector((x1, y1, 0))
        t = (b - a).normalized()
        back = Vector((-abs(t.y), t.x * (1 if t.y > 0 else -1), 0))  # away from the camera (-x)
        s.face((a + Vector((0, 0, .26)), b + Vector((0, 0, .26)), b + Vector((0, 0, z1)), a + Vector((0, 0, z0))), kerb)
        for d0, d1, h, mats in rows:
            p = [a + back * d0, b + back * d0, b + back * d1, a + back * d1]
            zs = (z0, z1, z1, z0)
            low, high = [q + Vector((0, 0, z - .05)) for q, z in zip(p, zs)], [q + Vector((0, 0, z + h * .72)) for q, z in zip(p, zs)]
            s.face(high, mats[0])
            s.face((low[0], low[1], high[1], high[0]), mats[0])
            s.face((low[3], low[2], high[2], high[3]), dark)

            def place(a=a, b=b, d0=d0, d1=d1, h=h):
                u, w = rng.random(), rng.random()
                z = z0 + (z1 - z0) * u
                if rng.random() < 0.5:
                    return a + (b - a) * u + back * (d0 - 0.02) + Vector((0, 0, z + h * w)), (Vector((0, 0, .5)) - back).normalized()
                return a + (b - a) * u + back * (d0 + (d1 - d0) * w) + Vector((0, 0, z + h * (.72 + .2 * rng.random()))), Vector((0, 0, 1))
            s.leaves(rng, int((b - a).length * (d1 - d0 + h) * density), place, (0.10, 0.20), mats)


def island_bed(s: Shapes, resection: dict, red, yellow, green, dark: int, kerb: int, lawn: int, rng):
    """The red band with the yellow edge beside the island; its foot follows the photo from u 130 to 280. The carved fountain wall stands free."""
    cam = PhotoCamera(resection["camera_bl"])
    line = []
    for u, v, d in ((130, 208.6, 55), (165, 208.6, 54), (200, 208.5, 53), (240, 208, 51.5), (280, 207.7, 50.5)):
        p = cam.at + cam.ray(u, v) * d
        line.append((p.x, p.y, min(p.z, 0.82)))
    leafy_band(s, line, 0.5, ((0.0, 0.95, 0.42, red), (0.95, 1.55, 0.56, yellow)), dark, kerb, rng, 48.0)
    centre = Vector((-3.0, -4.0, 0.30))
    for (x0, y0, z0), (x1, y1, z1) in zip(line, line[1:]):
        a, b = Vector((x0, y0, z0 + .22)), Vector((x1, y1, z1 + .22))
        a1, b1 = (p + (centre - p).normalized() * 1.5 for p in (a, b))
        a2, b2 = (p + (centre - p).normalized() * 3.4 for p in (a, b))
        a1.z, b1.z, a2.z, b2.z = z0 + .30, z1 + .30, 0.29, 0.29
        for q in ((a1, b1, b2, a2),):
            f = s.face(q, lawn)
            f.normal_update()
            if f.normal.z < 0:
                f.normal_flip()
            for loop in f.loops:
                loop[s.uv].uv = (loop.vert.co.x * .18, loop.vert.co.y * .18)


def _pose(arm, walking: bool, phase: float):
    def turn(name, axis, angle):
        bone = arm.pose.bones.get(name)
        if not bone:
            return
        at = bone.matrix.to_translation()
        bone.matrix = Matrix.Translation(at) @ Matrix.Rotation(angle, 4, axis) @ Matrix.Translation(-at) @ bone.matrix
        bpy.context.view_layer.update()
    for side, sign in (("L", 1), ("R", -1)):
        turn(f"upperarm.{side}", "Y", sign * 0.72)  # arms from the rest pose down to the body
        swing = sign * (0.5 if walking else 0.06) * phase
        turn(f"upperarm.{side}", "X", swing * 0.8)
        turn(f"lowerarm.{side}", "X", -0.35 if walking else -0.15)
        turn(f"thigh.{side}", "X", -swing * 0.95)
        if walking:
            turn(f"calf.{side}", "X", 0.55 if swing > 0 else 0.08)
            turn(f"shin.{side}", "X", 0.55 if swing > 0 else 0.08)


def people(resection: dict, ground: float) -> list:
    """Finished people of the people library, far size, posed and turned into plain meshes."""
    cam, out = PhotoCamera(resection["camera_bl"]), []
    for i, (file, u, depth, heading, walking) in enumerate(PEOPLE_AT):
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=os.path.join(PEOPLE, file))
        new = [o for o in bpy.data.objects if o not in before]
        arm = next(o for o in new if o.type == "ARMATURE")
        body = next(o for o in new if o.type == "MESH" and o.data.materials)
        _pose(arm, walking, 1.0 if i % 2 else -1.0)
        mesh = bpy.data.meshes.new_from_object(body.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        mesh.transform(body.matrix_world)
        name = "Arrival_Person_" + os.path.basename(os.path.dirname(file))
        mat = bpy.data.materials.get(name)
        if not mat:
            mat = mesh.materials[0]
            mat.name = name
            for img in {n.image for n in mat.node_tree.nodes if n.type == "TEX_IMAGE" and n.image}:
                img.scale(256, 256)
        mesh.materials.clear()
        mesh.materials.append(mat)
        p = cam.at + cam.ray(u, 200) * depth
        toward = math.atan2(cam.at.y - p.y, cam.at.x - p.x)  # the models look along -y
        low = min(v.co.z for v in mesh.vertices)
        mesh.transform(Matrix.Translation((p.x, p.y, ground - low)) @ Matrix.Rotation(toward + math.pi / 2 + heading, 4, "Z"))
        while len(mesh.uv_layers) > 1:
            mesh.uv_layers.remove(mesh.uv_layers[-1])
        mesh.uv_layers[0].name = "UVMap"
        while mesh.color_attributes:
            mesh.color_attributes.remove(mesh.color_attributes[0])
        for o in new:
            bpy.data.objects.remove(o, do_unlink=True)
        out.append(bpy.data.objects.new(f"Arrival_Person_{i}", mesh))
        bpy.context.scene.collection.objects.link(out[-1])
    return out
