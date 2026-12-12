import math
import bpy
from mathutils import Vector
from people_tailoring import light

# Carry the neckline up the trapezius, leaving a sloping deltoid cap.
# The same deformation applies to straps and pivots.
def shoulder_line(x, y, z):
    lift = min(1, max(0, (y - .57) / .175), max(0, (.837 - y) / .059))
    slope = min(1, max(0, (abs(z) - .026) / .08))
    return x, y + lift * (.028 - .022 * slope), z


JOINTS = [
    ("pelvis", (0, .45, 0), 0), ("chest", (0, .53, 0), 1), ("head", (.005, .785, 0), 2),
]
for side, name, start in [(-1, "L", 4), (1, "R", 7)]:
    JOINTS.extend([
        ("shoulder." + name, (-.006, .745, side * .118), 2),
        ("elbow." + name, (-.024, .572, side * .118), start),
        ("wrist." + name, (.015, .425, side * .118), start + 1),
    ])
for side, name, start in [(-1, "L", 10), (1, "R", 13)]:
    JOINTS.extend([
        ("hip." + name, (0, .45, side * .051), 1),
        ("knee." + name, (.012, .24, side * .051), start),
        ("ankle." + name, (0, .055, side * .051), start + 1),
    ])
JOINTS.append(("prop", (0, 0, 0), 0))
JOINTS = [(name, shoulder_line(*pivot), parent) for name, pivot, parent in JOINTS]


def armature():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete()
    data = bpy.data.armatures.new("People")
    rig = bpy.data.objects.new("People", data)
    bpy.context.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    for number, (name, pivot, parent) in enumerate(JOINTS, 1):
        bone = data.edit_bones.new(name)
        bone.head = pivot
        bone.tail = next((point for _, point, ancestor in JOINTS if ancestor == number),
                         Vector(pivot) + Vector((0, -.07, 0)))
        if parent:
            bone.parent = data.edit_bones[JOINTS[parent - 1][0]]
    bpy.ops.object.mode_set(mode="OBJECT")
    return rig


class Model:
    def __init__(self, rig, fine):
        self.rig = rig
        self.fine = fine
        self.meshes = {}
        self.name = None

    def select(self, name):
        self.name = name
        self.meshes[name] = []

    def build(self, paint, positions, triangles, weights, shade):
        mesh = bpy.data.meshes.new(self.name)
        if self.name not in ("head", "quilt"):
            # Body seams share a four-unit grid in the GLB's signed 16-bit space.
            # Keep full precision on the face for eyelid and lip contacts.
            grid = 1.6 * 4 / 32767
            positions = [tuple(round(c / grid) * grid for c in shoulder_line(*point)) for point in positions]
        mesh.from_pydata(positions, [], triangles)
        mesh.update()
        assert not mesh.validate(), self.name
        obj = bpy.data.objects.new(self.name + "/" + paint, mesh)
        bpy.context.collection.objects.link(obj)
        obj.modifiers.new("Skin", 'ARMATURE').object = self.rig
        groups = {}
        for index, value in enumerate(weights):
            first, second, blend = (value, value, 0) if isinstance(value, int) else value
            for number, weight in [(first, 1 - blend), (second, blend)]:
                if weight <= 0:
                    continue
                if number not in groups:
                    groups[number] = obj.vertex_groups.new(name=JOINTS[number - 1][0])
                groups[number].add([index], weight, 'REPLACE')
        part = []
        for vertex in mesh.vertices:
            influences = sorted(((next(key for key, group in groups.items() if group.index == entry.group),
                                   entry.weight) for entry in vertex.groups), key=lambda pair: -pair[1])
            first, second = influences[0], influences[-1]
            tone = shade * light(self.name, paint, vertex.co) if self.fine else shade
            part.append((tone, first[0] / 255, second[0] / 255, second[1] if len(influences) > 1 else 0))
        mesh.calc_loop_triangles()
        self.meshes[self.name].append((paint, [tuple(vertex.co) for vertex in mesh.vertices],
                                       part, [tuple(face.vertices) for face in mesh.loop_triangles]))

    def loft(self, paint, rings, sides=None, exponent=1, shade=1, axis="y", contour=None, sculpt=None, frontal=False, cap_bottom=True, cap_top=True):
        count = sides or (16 if self.fine else 8)
        points, weights, triangles = [], [], []

        def power(value):
            return math.copysign(abs(value) ** exponent, value)

        for row, (height, ahead, across, depth, width, influence) in enumerate(rings):
            for index in range(count):
                angle = math.tau * index / count
                if frontal:
                    angle -= .74 * math.sin(angle)
                front = ahead + depth * power(math.cos(angle))
                lateral = across + width * power(math.sin(angle))
                if contour and front > ahead:
                    front += contour(height, lateral)
                if sculpt:
                    front, lateral = sculpt(front, height, lateral, angle)
                points.append((front, height, lateral) if axis == "y" else (height, front, -lateral))
                weights.append(influence(lateral) if callable(influence) else influence)
                if row:
                    here = row * count + index
                    after = row * count + (index + 1) % count
                    triangles.extend([(here - count, after - count, here), (here, after - count, after)])
        last = len(points) - count
        for index in range(1, count - 1):
            if cap_bottom:
                triangles.append((0, index + 1, index))
            if cap_top:
                triangles.append((last, last + index, last + index + 1))
        self.build(paint, points, triangles, weights, shade)

    def oval(self, paint, center, size, joint, shade=1):
        ahead, height, across = center
        depth, tall, width = size
        steps = 7 if self.fine else 4
        angles = [math.pi * (.96 * index / steps - .48) for index in range(steps + 1)]
        self.loft(paint, [(height + tall * math.sin(angle), ahead, across, depth * math.cos(angle),
                          width * math.cos(angle), joint) for angle in angles], 10 if self.fine else 5, shade=shade)

    def cord(self, paint, path, radius, joint):
        points, triangles = [], []
        count = 6 if self.fine else 4
        for row, point in enumerate(path):
            tangent = (Vector(path[min(row + 1, len(path) - 1)]) - Vector(path[max(row - 1, 0)])).normalized()
            across = tangent.cross(Vector((0, 0, 1))).normalized()
            if across.length < .1:
                across = tangent.cross(Vector((1, 0, 0))).normalized()
            up = across.cross(tangent)
            for index in range(count):
                angle = math.tau * index / count
                points.append(Vector(point) + radius * (math.cos(angle) * across + math.sin(angle) * up))
                if row:
                    here = row * count + index
                    after = row * count + (index + 1) % count
                    triangles.extend([(here - count, after - count, here), (here, after - count, after)])
        weights = [joint(p[1]) for p in points] if callable(joint) else [joint] * len(points)
        self.build(paint, points, triangles, weights, 1)
