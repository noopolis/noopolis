"""Real size for the plenary hall, and the press riser behind its south-west seats.

The hall is modelled from pictures, and a picture alone gives no scale. Heads, nameplates and the distance between the
seats all give the same factor. Scaling round the table top keeps each line of the solved cameras in its place.
"""
from __future__ import annotations

import math

import bmesh
import bpy
from mathutils import Matrix, Vector

from classical_parts import _link

HALL_SCALE = 0.60
PIVOT_Z, LIP_Z = 0.75, 0.62
# The real table top stands 25 mm lower than the pivot of the scaling.
TABLE_DROP = 0.025
CHAIR_SCALE = {"Chair_Leader_": (1.06, 0.94, 0.82), "Chair_Aide_": (0.86, 0.86, 0.80)}
# Front of the press riser, solved with the second camera: it runs diagonally across the corner.
RISER_OUT = Vector((-0.5800, -0.8146, 0.0))
RISER_AT = 6.08


def hall_z(z: float) -> float:
    """Heights above the table edge shrink round the table top, legs keep their feet on the floor."""
    if z >= LIP_Z:
        return PIVOT_Z + (z - PIVOT_Z) * HALL_SCALE
    return z * (PIVOT_Z + (LIP_Z - PIVOT_Z) * HALL_SCALE) / LIP_Z


def hall_point(p) -> Vector:
    return Vector((p[0] * HALL_SCALE, p[1] * HALL_SCALE, hall_z(p[2])))


def _fit_mesh(o: bpy.types.Object) -> None:
    """World-space copy of the mesh, cut at the table edge so that pictures on tall walls keep their place."""
    me = o.data.copy()
    me.transform(o.matrix_world)
    o.data, o.parent, o.matrix_world = me, None, Matrix.Identity(4)
    zs = [v.co.z for v in me.vertices]
    if min(zs) < LIP_Z - 1e-4 < max(zs):
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, LIP_Z), plane_no=(0, 0, 1))
        bm.to_mesh(me)
        bm.free()
    for v in me.vertices:
        v.co = hall_point(v.co)
    me.update()


def lights_to_real_size(scene: bpy.types.Scene) -> None:
    """Closer lamps need less power for the same light on the wall."""
    for o in [o for o in scene.objects if o.type == "LIGHT"]:
        o.location = hall_point(o.location)
        o.data.energy *= HALL_SCALE ** 2
        if o.data.type == "AREA":
            o.data.size *= HALL_SCALE
            o.data.size_y *= HALL_SCALE
        else:
            o.data.shadow_soft_size *= HALL_SCALE


def to_real_size(col: bpy.types.Collection) -> None:
    bpy.context.view_layer.update()
    for o in [o for o in col.objects if o.type in {"MESH", "FONT", "CURVE"}]:
        chair = next((s for n, s in CHAIR_SCALE.items() if o.name.startswith(n)), None)
        if chair:
            o.location = (o.location.x * HALL_SCALE, o.location.y * HALL_SCALE, 0.0)
            o.scale = chair
        elif o.type == "MESH":
            _fit_mesh(o)
            if o.name.startswith(("Plenary_Main_Oval", "SeatProps_")):
                # The foot of the table stays on the floor
                for v in o.data.vertices:
                    if v.co.z > 0.1:
                        v.co.z -= TABLE_DROP
        else:
            o.matrix_world = Matrix.Translation((0, 0, PIVOT_Z * (1 - HALL_SCALE))) @ Matrix.Scale(HALL_SCALE, 4) @ o.matrix_world


def behind_riser(x: float, y: float, room: float) -> bool:
    """True where something of this depth would touch the riser. In metres of the real hall."""
    return RISER_OUT.x * x + RISER_OUT.y * y > RISER_AT - room


def build_press_riser(col: bpy.types.Collection, mats: dict[str, bpy.types.Material]) -> None:
    """Pale panels with gold joints, gold band, white ledge, gold band, and the deck where the press stands."""
    along = Vector((-RISER_OUT.y, RISER_OUT.x, 0.0))
    south, left, right = -6.62, -6.21, 1.38

    def front(s: float) -> Vector:
        return RISER_OUT * RISER_AT + along * s

    # Outline of the raised floor: along the front, then to both walls of the corner
    a, b = front(left), front(right)
    corners = [a, b, Vector((b.x, south, 0)), Vector((-10.88, south, 0)), Vector((-10.88, a.y, 0))]
    bm = bmesh.new()

    def slab(points: list[Vector], z0: float, z1: float, mat: int) -> None:
        low, high = ([bm.verts.new((p.x, p.y, z)) for p in points] for z in (z0, z1))
        n = len(points)
        faces = [bm.faces.new(high), bm.faces.new(low[::-1])]
        faces += [bm.faces.new((low[i], low[(i + 1) % n], high[(i + 1) % n], high[i])) for i in range(n)]
        for f in faces:
            f.material_index = mat

    def rail(p: Vector, q: Vector, z0: float, z1: float, out: float, deep: float, mat: int) -> None:
        run = (q - p).normalized()
        toward = Vector((run.y, -run.x, 0.0))
        if toward.dot(RISER_OUT) > 0:
            toward = -toward
        slab([p + toward * out, q + toward * out, q + toward * (out - deep), p + toward * (out - deep)], z0, z1, mat)

    slab(corners, 0.0, 0.45, 0)
    for p, q in ((a, b), (b, corners[2]), (corners[4], a)):
        rail(p, q, 0.0, 0.862, 0.0, 0.05, 1)
        rail(p, q, 0.862, 0.947, 0.008, 0.058, 2)
        rail(p, q, 0.956, 0.989, 0.030, 0.150, 1)
        rail(p, q, 0.947, 0.956, -0.010, 0.030, 2)
        rail(p, q, 0.989, 1.070, 0.004, 0.054, 2)
    # Gold joints between the panels, one of them where the second picture shows it
    for k in range(6):
        s = -5.264 + 1.22 * k
        if left + 0.1 < s < right - 0.1:
            rail(front(s - 0.005), front(s + 0.005), 0.0, 0.862, 0.003, 0.020, 2)
    # The side towards the press: framed panels with a gold line, on a dark foot
    for p, q in ((a, b), (b, corners[2]), (corners[4], a)):
        rail(p, q, 0.45, 0.555, -0.050, 0.030, 3)
        rail(p, q, 0.800, 0.862, -0.050, 0.022, 1)
        rail(p, q, 0.555, 0.600, -0.050, 0.022, 1)
        rail(p, q, 0.600, 0.606, -0.050, 0.010, 2)
        rail(p, q, 0.794, 0.800, -0.050, 0.010, 2)
        run, count = q - p, max(1, round((q - p).length / 1.22))
        for k in range(count + 1):
            at = p + run * (k / count)
            half = run.normalized() * 0.045
            rail(at - half, at + half, 0.600, 0.800, -0.050, 0.022, 1)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    uv = bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        flat = abs(f.normal.z) > 0.5
        for lp in f.loops:
            c = lp.vert.co
            lp[uv].uv = (c.x / 1.44, c.y / 1.44) if flat else (c.dot(along) * 0.67, c.z * 0.67)
    mesh = bpy.data.meshes.new("Plenary_Press_Riser")
    bm.to_mesh(mesh)
    bm.free()
    for m in (mats["carpet"], mats["ivory_wall"], mats["riser_gold"], mats["walnut_dark"]):
        mesh.materials.append(m)
    _link(bpy.data.objects.new("Plenary_Press_Riser", mesh), col)
