"""Cross-section cages in Blender coordinates (+X forward, +Y up, +Z lateral).

Sections give the two silhouette points and half width of a ring. In-between rings
interpolate all three curves together. The quad strips are triangulated at export.
"""
import math
import bpy
from mathutils import Vector


def refined(rows):
    for index, (here, after) in enumerate(zip(rows, rows[1:])):
        before = rows[max(0, index-1)]
        last = rows[min(index+2, len(rows)-1)]
        yield here
        yield tuple((9*(b+c)-a-d)/16 for a, b, c, d in zip(before, here, after, last))
    yield rows[-1]


class Skin:
    def __init__(self, fit, pose, near):
        self.fit, self.name = fit, fit["name"]
        self.sleeping, self.low, self.near = pose == "sleeping", pose != "standing", near
        self.fine = near and not self.low
        self.points, self.quads, self.tags = [], [], []

    def sweep(self, part, rings):
        start = len(self.points)
        count = len(rings[0])
        for ring in rings:
            self.points.extend(ring)
        self.quads.append(tuple(range(start, start+count)))
        for row in range(len(rings)-1):
            for column in range(count):
                first = start+row*count+column
                last = start+row*count+(column+1) % count
                self.quads.append((first, first+count, last+count, last))
        self.quads.append(tuple(reversed(range(len(self.points)-count, len(self.points)))))
        self.tags.extend([part]*(len(self.quads)-len(self.tags)))

    def loft(self, part, rows, sides=16, smooth=True, vertical=False, power=1, map_point=None, cage=False):
        """Rows are (station, low, high, width[, lateral, shear]). Vertical rows run down."""
        rows = [tuple(row)+(0,)*(6-len(row)) for row in rows]
        if smooth and self.near:
            rows = list(refined(rows))
        sides = sides if self.fine or cage else max(6, sides*3//4) if self.near else 7
        rings = []
        for station, low, high, width, lateral, shear in rows:
            ring = []
            for index in range(sides):
                angle = math.tau*index/sides
                cosine, sine = math.cos(angle), math.sin(angle)
                across = math.copysign(abs(cosine)**power, cosine)
                first = station + shear*across
                second = (low+high + (high-low)*across)/2
                third = lateral + math.copysign(abs(sine)**power, sine)*width
                point = (second, first, third) if vertical else (first, second, third)
                ring.append(map_point(*point) if map_point else point)
            rings.append(ring)
        if cage:
            return rings
        self.sweep(part, rings)

    def trunk(self, sections, rear, front):
        """Cut four rectangular sockets in the flanks, each matching a 16-point leg."""
        self.sockets = {}
        self.sweep("body", self.loft("body", sections, sides=16, smooth=False, cage=True))
        removed = set()
        for side, middle in ((1,5),(-1,11)):
            for fore, start in ((True,front),(False,rear)):
                for row in range(start,start+4):
                    for column in range(middle-2,middle+2):
                        removed.add(1+row*16+column)
                ring = []
                for dx, dz in [(4,0),(4,-1),(4,-2),(3,-2),(2,-2),(1,-2),(0,-2),(0,-1),
                               (0,0),(0,1),(0,2),(1,2),(2,2),(3,2),(4,2),(4,1)]:
                    ring.append((start+dx)*16+middle+dz)
                self.sockets[side,fore] = ring
        self.quads = [face for index,face in enumerate(self.quads) if index not in removed]
        self.tags = ["body"]*len(self.quads)

    def limb(self, side, fore, sections):
        previous = self.sockets[side,fore]
        rings = self.loft("leg",sections,16,False,True,cage=True)
        shoulder = []
        for index, point in enumerate(rings[0]):
            root = Vector(self.points[previous[index]])
            joint = Vector(point)
            bulge = math.sin(index*math.pi/8)
            offset = Vector((0,.015,bulge*.026))
            shoulder.append(tuple(root.lerp(joint,.56)+offset))
        for ring in [shoulder]+rings:
            order = list(range(len(self.points),len(self.points)+16))
            self.points.extend(ring)
            for index in range(16):
                self.quads.append((previous[index-1],order[index-1],order[index],previous[index]))
                self.tags.append("foot" if self.name == "horse" and ring[0][1] < .213 else "leg")
            previous = order
        self.quads.append(tuple(reversed(previous)))
        self.tags.append(self.tags[-1])

    def subdivide(self):
        """Round the connected trunk and limbs once, before the smaller, independent details."""
        mesh = bpy.data.meshes.new("Anatomy")
        mesh.from_pydata(self.points, [], self.quads)
        mesh.update()
        tags = ["body","leg","foot"]
        for face, tag in zip(mesh.polygons, self.tags):
            face.material_index = tags.index(tag)
        obj = bpy.data.objects.new("Anatomy",mesh)
        bpy.context.collection.objects.link(obj)
        modifier = obj.modifiers.new("Round muscles", "SUBSURF")
        modifier.levels = 1
        result = obj.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
        self.points = [tuple(vertex.co) for vertex in result.vertices]
        self.quads = [tuple(face.vertices) for face in result.polygons]
        self.tags = [tags[face.material_index] for face in result.polygons]
        bpy.data.objects.remove(obj,do_unlink=True)
        bpy.data.meshes.remove(mesh)

    def path(self, part, rows, sides=8, smooth=True):
        """A swept oval, parallel transported along the locks, tails, lips and ear rims."""
        rows = [tuple(row) if len(row) == 5 else (*row, row[3]) for row in rows]
        if smooth and self.near:
            rows = list(refined(rows))
        rings = []
        axis = Vector((0, 0, 1))
        for index, row in enumerate(rows):
            centre = Vector(row[:3])
            direction = Vector(rows[min(len(rows)-1, index+1)][:3])-Vector(rows[max(index-1, 0)][:3])
            if abs(direction.normalized().dot(axis)) > .995:
                axis = Vector((0, 1, 0))
            normal = axis.cross(direction).normalized()
            axis = direction.cross(normal).normalized()
            angles = [math.tau*i/sides for i in range(sides)]
            rings.append([tuple(centre+normal*(row[3]*math.cos(a))+axis*(row[4]*math.sin(a))) for a in angles])
        self.sweep(part, rings)

    def oval(self, part, centre, radii, sides=10, rows=6, turn=0, tilt=0):
        """Flattened ellipsoid with the long axis turned toward the cheek or foot."""
        def transform(x, y, z):
            x, y = x*math.cos(tilt)-y*math.sin(tilt), x*math.sin(tilt)+y*math.cos(tilt)
            return (centre[0]+x*math.cos(turn)-z*math.sin(turn), centre[1]+y,
                    centre[2]+z*math.cos(turn)+x*math.sin(turn))
        sections = []
        for index in range(rows):
            angle = (index/(rows-1)-.5)*3.02
            height = radii[1]*math.cos(angle)
            sections.append((radii[0]*math.sin(angle), -height, height, radii[2]*math.cos(angle)))
        self.loft(part, sections, sides, False, map_point=transform)

    def export(self, fields):
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata(self.points, [], self.quads, shade_flat=False)
        mesh.update()
        parts = list(dict.fromkeys(self.tags))
        for face, tag in zip(mesh.polygons, self.tags):
            face.material_index = parts.index(tag)
        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.collection.objects.link(obj)
        if not self.near:
            mod = obj.modifiers.new("Crowd silhouette", "DECIMATE")
            mod.ratio = min(1, 366 / len(mesh.loop_triangles))
            mod.use_collapse_triangulate = True
            mesh = obj.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
        mesh.calc_loop_triangles()
        groups = {}
        for triangle in mesh.loop_triangles:
            tag = parts[triangle.material_index]
            vertices, faces = groups.setdefault(tag, ({}, []))
            faces.append(tuple(vertices.setdefault(i, len(vertices)) for i in triangle.vertices))
        result = []
        for tag, (vertices, faces) in groups.items():
            points = [tuple(mesh.vertices[index].co) for index in vertices]
            result.append((tag, points, [fields(self, tag, point) for point in points], faces))
        original = obj.data
        bpy.data.objects.remove(obj, do_unlink=True)
        bpy.data.meshes.remove(original)
        return result
