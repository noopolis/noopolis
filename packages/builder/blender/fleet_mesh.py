import math
from collections import defaultdict

import bpy
from mathutils import Vector

rubber = "#20252a"
steel = "#9ca6aa"
rim = "#d4d9d7"
black = "#151d23"
glass = "glass"
white = "#f4f3e7"


class Model:
    def __init__(self, near):
        self.near = near
        self.faces = defaultdict(list)
        self.seats = []
        self.wheels = []
        self.displays = []

    def face(self, paint, points, tile=0):
        self.faces[(paint, tile)].append(points)

    def skin(self, paint, rings, ends=True):
        for first, last in zip(rings, rings[1:]):
            for index in range(len(first)):
                self.face(paint, [first[index-1], first[index], last[index], last[index-1]])
        if ends:
            self.face(paint, rings[0][::-1])
            self.face(paint, rings[-1])

    def box(self, paint, centre, size, bevel=0):
        mid, level, cross = centre
        length, height, width = size
        if min(size) <= 0:
            return
        left, right = mid-length/2, mid+length/2
        low, high = level-height/2, level+height/2
        front, back = cross-width/2, cross+width/2
        cut = min(bevel, min(size)*.45) if self.near else 0
        def ring(at, inset=0):
            return [(left+inset, at, front+inset), (right-inset, at, front+inset),
                    (right-inset, at, back-inset), (left+inset, at, back-inset)]
        self.skin(paint, [ring(low, cut), ring(low+cut), ring(high-cut), ring(high, cut)]
                  if cut else [ring(low), ring(high)])

    def side(self, paint, mid, level, cross, length, height, tile=0):
        direction = 1 if cross >= 0 else -1
        self.face(paint, [(mid+direction*along*length/2, level+up*height/2, cross)
                          for along, up in [(-1,-1),(1,-1),(1,1),(-1,1)]], tile)

    def end(self, paint, along, level, mid, width, height, tile=0):
        direction = 1 if along >= 0 else -1
        self.face(paint, [(along, level+up*height/2, mid-direction*across*width/2)
                          for across, up in [(-1,-1),(1,-1),(1,1),(-1,1)]], tile)

    def tube(self, paint, start, end, radius, sides=6):
        axis = (Vector(end)-Vector(start)).normalized()
        basis = axis.orthogonal().normalized()
        other = basis.cross(axis)
        offsets = [radius*(math.cos(angle)*basis+math.sin(angle)*other)
                   for angle in (step*math.tau/sides for step in range(sides))]
        self.skin(paint, [[tuple(Vector(point)+offset) for offset in offsets] for point in (start, end)])

    def wheel(self, along, level, cross, radius, width, spokes=False):
        self.wheels.append([along, level, cross, radius, width, spokes])
        if self.near:
            return
        for hand in ([-1,1] if not cross else [1 if cross > 0 else -1]):
            self.face(rubber,[(along+radius*math.cos(index*math.pi/4),level+radius*math.sin(index*math.pi/4),
                              cross+hand*width/2) for index in range(8)])
            self.side(steel, along, level, cross+hand*(width/2+.002), radius*.84, radius*.84)

    def seat(self, along, level, cross, colour="#407080", width=.43, ceiling=3, floor=0):
        if not self.near:
            return
        self.seats.append([round(value, 4) for value in (along,level,cross,ceiling,floor)])
        self.box(colour, (along, level-.055, cross), (.42,.11,width))
        self.box(colour, (along-.198, level+.245, cross), (.09,.52,width), .035)
        self.box(steel, (along, level-.245, cross), (.075,.326,.075))

    def export(self, name):
        parts = []
        for (paint, tile), polys in self.faces.items():
            rough, metal = {
                steel: (.32,.78), rim: (.21,.88), rubber: (.93,0), glass: (.11,.18),
                black: (.47,.24), "head": (.23,.18)
            }.get(paint, (.33,.28) if not tile else (.62,.04))
            vertices, coords, faces, seen = [], [], [], {}
            for poly in polys:
                indices = []
                for index, point in enumerate(poly):
                    corner = index if tile else 0
                    key = (tuple(point), corner)
                    if key not in seen:
                        seen[key] = len(vertices)
                        vertices.append(point)
                        coords.append((int(corner in [1,2]), int(corner >= 2), rough, metal))
                    indices.append(seen[key])
                if len(set(indices)) == len(indices):
                    faces.append(indices)
            mesh = bpy.data.meshes.new(name)
            mesh.from_pydata(vertices, [], faces)
            mesh.calc_loop_triangles()
            triangles = [tuple(triangle.vertices) for triangle in mesh.loop_triangles]
            positions = [tuple(vertex.co) for vertex in mesh.vertices]
            bpy.data.meshes.remove(mesh)
            parts.append((paint+"|"+str(tile), positions, coords, triangles))
        return name, parts


def wheel_model(radius, width, spokes):
    wheel = Model(True)
    sides = 24 if spokes else 18
    def ring(size, depth):
        return [(math.cos(step*math.tau/sides)*radius*size, math.sin(step*math.tau/sides)*radius*size, depth*width)
                for step in range(sides)]
    inner = .89 if spokes else .61
    wheel.skin(rubber, [ring(inner,-.48),ring(.92,-.5),ring(1,-.36),ring(1,.36),ring(.92,.5),ring(inner,.48)], False)
    wheel.skin(steel, [ring(inner,-.48),ring(inner,.48)], not spokes)
    wheel.tube(rim, (0,0,-width*.56), (0,0,width*.56), radius*.16, 10)
    for side in (-1,1):
        wheel.skin(rim, [ring(inner,side*.48),ring(inner-.04,side*.5)], False)
        for index in range(10 if spokes else 6):
            angle = index*math.tau/(10 if spokes else 6)
            def point(size, offset=0):
                return (math.cos(angle+offset)*radius*size, math.sin(angle+offset)*radius*size, side*width*.51)
            if spokes:
                wheel.face(steel, [point(.09),point(.89,.08),point(.89,.106),point(.09,.08)])
            else:
                wheel.face(black, [point(.22),point(.56,.07),point(.56,.65),point(.22,.51)])
    return wheel
