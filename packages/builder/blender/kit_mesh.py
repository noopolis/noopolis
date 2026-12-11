# The shapes the interior kit is modelled from, in the kit's own frame: metres, y up, the fixture's front toward +z,
# its footprint centred on x and z and its feet at y = 0. Each shape is a list of quads and triangles tagged with a
# part (carcass, door, handle, glass, ...), so the page can colour a part per city and hide or show the parts that move.
# Rounded boxes are bevelled in bmesh, so the edges catch the light as real furniture does. `lod` is "near" or "far":
# far shapes keep the outline with as few faces as it takes.
import math

import bmesh
import bpy
from mathutils import Matrix, Vector


class Shape:
    """Faces of one fixture: (part, [corner, ...]) with corners as (x, y, z) in the kit frame."""

    def __init__(self, lod):
        self.lod = lod
        self.faces = []

    @property
    def near(self):
        return self.lod == "near"

    def add(self, part, corners):
        self.faces.append((part, [tuple(c) for c in corners]))

    def extend(self, other, at=(0, 0, 0), yaw=0.0, scale=(1, 1, 1)):
        c, s = math.cos(yaw), math.sin(yaw)
        for part, pts in other.faces:
            out = []
            for x, y, z in pts:
                x, y, z = x * scale[0], y * scale[1], z * scale[2]
                out.append((at[0] + c * x + s * z, at[1] + y, at[2] - s * x + c * z))
            self.add(part, out)


def _segments(lod, near, far=0):
    return near if lod == "near" else far


def _from_bmesh(shape, part, bm, matrix=None):
    for face in bm.faces:
        pts = [tuple(matrix @ v.co if matrix else v.co) for v in face.verts]
        shape.add(part, pts)


def rbox(shape, part, lo, hi, r=0.0, segs=2, skip=()):
    """A box from corner lo to corner hi, its edges rounded by r (near only). `skip` names faces to leave out:
    "bottom", "top", "back", "front", "left", "right"."""
    lo, hi = Vector(lo), Vector(hi)
    size = hi - lo
    r = min(r, size.x / 2.2, size.y / 2.2, size.z / 2.2)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector((lo.x + (v.co.x + .5) * size.x, lo.y + (v.co.y + .5) * size.y, lo.z + (v.co.z + .5) * size.z))
    if r > 1e-4 and shape.near:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=r, segments=segs, profile=.5, affect="EDGES", clamp_overlap=True)
    if skip:
        drop = []
        for f in bm.faces:
            n = f.normal
            name = ("right" if n.x > .9 else "left" if n.x < -.9 else "top" if n.y > .9 else "bottom" if n.y < -.9
                    else "front" if n.z > .9 else "back" if n.z < -.9 else "")
            if name in skip:
                drop.append(f)
        bmesh.ops.delete(bm, geom=drop, context="FACES_ONLY")
    _from_bmesh(shape, part, bm)
    bm.free()


def box(shape, part, lo, hi):
    rbox(shape, part, lo, hi, 0)


def lathe(shape, part, profile, segs, at=(0, 0, 0), cap_top=True, cap_bottom=True, scale_xz=(1, 1)):
    """A surface of revolution about the y axis through `at`: profile [(radius, y)] from bottom to top."""
    segs = max(4, segs)
    rings = []
    for r, y in profile:
        rings.append([(at[0] + r * math.cos(2 * math.pi * i / segs) * scale_xz[0], at[1] + y,
                       at[2] + r * math.sin(2 * math.pi * i / segs) * scale_xz[1]) for i in range(segs)])
    for a, b in zip(rings, rings[1:]):
        for i in range(segs):
            j = (i + 1) % segs
            shape.add(part, [a[i], a[j], b[j], b[i]])
    if cap_bottom and profile[0][0] > 1e-4:
        shape.add(part, list(reversed(rings[0])))
    if cap_top and profile[-1][0] > 1e-4:
        shape.add(part, rings[-1])


def cylinder(shape, part, at, radius, height, segs, axis="y"):
    """A closed cylinder from `at` along an axis."""
    if axis == "y":
        lathe(shape, part, [(radius, 0), (radius, height)], segs, at)
        return
    tmp = Shape(shape.lod)
    lathe(tmp, part, [(radius, 0), (radius, height)], segs)
    rot = Matrix.Rotation(-math.pi / 2, 3, "Z") if axis == "x" else Matrix.Rotation(math.pi / 2, 3, "X")
    for p, pts in tmp.faces:
        shape.add(p, [tuple(Vector(at) + rot @ Vector(c)) for c in pts])


def tube(shape, part, path, radius, segs=6, closed_ends=True):
    """A round bar along a polyline (handles, rails, taps)."""
    pts = [Vector(p) for p in path]
    rings = []
    for i, p in enumerate(pts):
        a = pts[max(0, i - 1)]
        b = pts[min(len(pts) - 1, i + 1)]
        d = (b - a).normalized()
        up = Vector((0, 1, 0)) if abs(d.y) < .9 else Vector((1, 0, 0))
        u = d.cross(up).normalized()
        v = d.cross(u).normalized()
        rings.append([p + (u * math.cos(2 * math.pi * k / segs) + v * math.sin(2 * math.pi * k / segs)) * radius
                      for k in range(segs)])
    for a, b in zip(rings, rings[1:]):
        for k in range(segs):
            j = (k + 1) % segs
            shape.add(part, [a[k], a[j], b[j], b[k]])
    if closed_ends:
        shape.add(part, list(reversed(rings[0])))
        shape.add(part, rings[-1])


def panel(shape, part, lo, hi, inset=.012, frame_part=None, depth=.006):
    """A cabinet door or drawer front facing +z: a slab whose face carries a shallow raised panel (near only)."""
    rbox(shape, frame_part or part, lo, hi, .004, 1)
    if shape.near:
        x0, y0, _ = lo
        x1, y1, z1 = hi
        rbox(shape, part, (x0 + inset * 4, y0 + inset * 4, z1 - .001), (x1 - inset * 4, y1 - inset * 4, z1 + depth), .003, 1)


def bar_handle(shape, part, centre, length, vertical=False, standoff=.03):
    """A steel bar handle on a front facing +z."""
    x, y, z = centre
    if not shape.near:
        return
    if vertical:
        path = [(x, y - length / 2, z), (x, y - length / 2, z + standoff), (x, y + length / 2, z + standoff), (x, y + length / 2, z)]
    else:
        path = [(x - length / 2, y, z), (x - length / 2, y, z + standoff), (x + length / 2, y, z + standoff), (x + length / 2, y, z)]
    tube(shape, part, path, .006, 6)


def knob(shape, part, centre, r=.018):
    if shape.near:
        cylinder(shape, part, centre, r, .022, 8, axis="z")


def triangles(shape):
    """The shape as triangles (fans of its faces), each with its part."""
    out = []
    for part, pts in shape.faces:
        for i in range(1, len(pts) - 1):
            out.append((part, pts[0], pts[i], pts[i + 1]))
    return out


def scene_link(objects):
    """Unused in the build; kept so a person can look at a fixture in Blender's viewport when debugging."""
    for obj in objects:
        bpy.context.scene.collection.objects.link(obj)
