import math
from pathlib import Path

from mathutils import Vector

from body_glb import write_glb
from kit_mesh import Shape, rbox, triangles, tube


class Part(Shape):
    def block(self, paint, centre, size, bevel=0, segments=1):
        half = Vector(size) / 2
        rbox(self, paint, Vector(centre) - half, Vector(centre) + half, bevel, segments)

    def pin(self, paint, start, end, radius, sides=10):
        tube(self, paint, [start, end], radius, sides if self.near else 4)

    def shell(self, paint, sections, sides=20, power=.55):
        rings = []
        for xpos, height, lateral, width, depth in sections:
            ring = []
            for index in range(sides):
                angle = math.tau * index / sides
                sine, cosine = math.sin(angle), math.cos(angle)
                ring.append((xpos, height + math.copysign(abs(cosine) ** power * depth, cosine),
                             lateral + math.copysign(abs(sine) ** power * width, sine)))
            rings.append(ring)
        self.add(paint, reversed(rings[0]))
        self.add(paint, rings[-1])
        for before, after in zip(rings, rings[1:]):
            for index in range(sides):
                self.add(paint, [before[index-1], before[index], after[index], after[index-1]])

    def data(self):
        groups = {}
        for paint, first, second, third in triangles(self):
            vertices, faces = groups.setdefault(paint, ({}, []))
            faces.append(tuple(vertices.setdefault(point, len(vertices)) for point in (third, second, first)))
        return [(paint, list(vertices), [(1, 0, 0, 0)] * len(vertices), faces)
                for paint, (vertices, faces) in groups.items()]


def bake(directory, name, models):
    for lod in ("far", "near"):
        meshes = [(key, part.data()) for key, part in models(lod)]
        path = Path(directory) / (name + ("-far" if lod == "far" else "") + ".glb")
        size = write_glb(path, meshes, {}, generator="noopolis blender/build_creatures.py")
        print(path.name, size, {key: sum(len(faces) for _, _, _, faces in data) for key, data in meshes})
