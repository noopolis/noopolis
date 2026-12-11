# Turning a body's parts into meshes in Blender: metaball lumps melted into one smooth skin (polygonised, then
# decimated to a triangle budget per level of detail), plus thin attached pieces the metaballs cannot make (ears,
# eyes, a collar). Every lump carries the part it belongs to and where it sits in the standing pose, so each face
# knows its part and each vertex its standing ("rest") place, which the patterns are worked out from.
import math

import bmesh
import bpy

# A metaball's visible radius against its influence radius at stiffness 2 and threshold 0.6 (measured).
VISIBLE = .575


class Lump:
    """An ellipsoid of a part, centred at `at` with radii `r`, standing at `rest` in the standing pose."""

    def __init__(self, part, at, r, rest=None):
        self.part, self.at, self.r = part, tuple(at), tuple(r)
        self.rest = tuple(rest) if rest is not None else self.at

    def reach(self, p):
        # How far a point lies from the lump's centre in units of its radii (1 on its surface).
        return math.sqrt(sum(((p[k] - self.at[k]) / self.r[k]) ** 2 for k in range(3)))


def chain(part, points, step=.55):
    """Lumps along a polyline of (x, y, z, radius) points, close enough to melt into one smooth tube."""
    lumps = []
    for a, b in zip(points, points[1:]):
        length = math.dist(a[:3], b[:3])
        n = max(1, math.ceil(length / (step * min(a[3], b[3]))))
        for i in range(n):
            t = i / n
            p = [a[k] + (b[k] - a[k]) * t for k in range(4)]
            lumps.append(Lump(part, p[:3], (p[3], p[3], p[3])))
    last = points[-1]
    lumps.append(Lump(part, last[:3], (last[3], last[3], last[3])))
    return lumps


def _to_blender(p):
    # The body frame (x ahead, y up, z to the side) in Blender's z-up axes.
    return (p[0], -p[2], p[1])


def _from_blender(v):
    return (v[0], v[2], -v[1])


def melt(lumps, resolution):
    """The skin of the lumps as a Blender mesh object."""
    mb = bpy.data.metaballs.new("skin")
    mb.resolution = mb.render_resolution = resolution
    mb.threshold = .6
    for lump in lumps:
        e = mb.elements.new(type="ELLIPSOID")
        e.co = _to_blender(lump.at)
        e.radius = 1 / VISIBLE
        e.size_x, e.size_y, e.size_z = lump.r[0], lump.r[2], lump.r[1]
        e.stiffness = 2
    obj = bpy.data.objects.new("skin", mb)
    bpy.context.scene.collection.objects.link(obj)
    mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(obj)
    bpy.data.metaballs.remove(mb)
    out = bpy.data.objects.new("skin", mesh)
    bpy.context.scene.collection.objects.link(out)
    return out


def decimated(obj, triangles):
    """A copy of a mesh object collapsed to about `triangles` triangles: (positions, triangles) in the body frame."""
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    have = len(bm.faces)
    bm.free()
    mod = obj.modifiers.new("decimate", "DECIMATE")
    mod.decimate_type = "COLLAPSE"
    mod.ratio = min(1, triangles / max(1, have))
    mod.use_collapse_triangulate = True
    result = bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    obj.modifiers.remove(mod)
    bm = bmesh.new()
    bm.from_mesh(result)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    positions = [_from_blender(v.co) for v in bm.verts]
    index = {v: i for i, v in enumerate(bm.verts)}
    tris = [tuple(index[v] for v in f.verts) for f in bm.faces]
    bm.free()
    bpy.data.meshes.remove(result)
    return positions, tris


def remove(obj):
    mesh = obj.data
    bpy.data.objects.remove(obj)
    bpy.data.meshes.remove(mesh)


def nearest(lumps, p):
    """The lump a point belongs to: the one it lies deepest inside."""
    return min(lumps, key=lambda lump: lump.reach(p))


def rest_of(lump, p):
    """A point's place in the standing pose, carried by the lump it belongs to."""
    return tuple(p[k] - lump.at[k] + lump.rest[k] for k in range(3))


# Thin pieces, built as plain triangle lists in the body frame: (positions, triangles).

def ellipsoid(at, r, rows, cols, turn=0.0, tilt=0.0):
    """An ellipsoid, turned `turn` about y and tilted `tilt` about z, as rows of latitude by columns of longitude."""
    pts = [(0, -1, 0)]
    for i in range(1, rows):
        a = math.pi * i / rows - math.pi / 2
        for j in range(cols):
            b = 2 * math.pi * j / cols
            pts.append((math.cos(a) * math.cos(b), math.sin(a), math.cos(a) * math.sin(b)))
    pts.append((0, 1, 0))
    out = []
    for x, y, z in pts:
        x, y, z = x * r[0], y * r[1], z * r[2]
        x, y = x * math.cos(tilt) - y * math.sin(tilt), x * math.sin(tilt) + y * math.cos(tilt)
        x, z = x * math.cos(turn) - z * math.sin(turn), x * math.sin(turn) + z * math.cos(turn)
        out.append((at[0] + x, at[1] + y, at[2] + z))
    tris = []
    for j in range(cols):
        tris.append((0, 1 + (j + 1) % cols, 1 + j))
    for i in range(rows - 2):
        for j in range(cols):
            a, b = 1 + i * cols + j, 1 + i * cols + (j + 1) % cols
            c, d = a + cols, b + cols
            tris += [(a, b, d), (a, d, c)]
    top = len(out) - 1
    for j in range(cols):
        base = 1 + (rows - 2) * cols
        tris.append((top, base + j, base + (j + 1) % cols))
    return out, tris


def flap(root, tip, across, facing, width, thick, bend=(0.0, 0.0, 0.0), rows=5, cols=8):
    """An ear: a leaf from its root to its tip, `width` along `across` at the root narrowing to a point, `thick`
    through, its hollow turned toward `facing` and bowed by `bend` at its middle. Returns (positions, triangles,
    inner), inner marking the faces of the hollow."""
    ax = [tip[k] - root[k] for k in range(3)]
    length = math.sqrt(sum(a * a for a in ax)) or 1
    u = [a / length for a in ax]
    dot = sum(across[k] * u[k] for k in range(3))
    side = [across[k] - dot * u[k] for k in range(3)]
    s = math.sqrt(sum(a * a for a in side)) or 1
    side = [a / s for a in side]
    through = [u[1] * side[2] - u[2] * side[1], u[2] * side[0] - u[0] * side[2], u[0] * side[1] - u[1] * side[0]]
    if sum(through[k] * facing[k] for k in range(3)) < 0:
        through = [-a for a in through]
    out, tris, inner = [], [], []
    for i in range(rows + 1):
        t = i / rows
        # Broad at the root, rounding out a little, then narrowing to the tip.
        w = width * (1 - t) ** .75 * (1 + .25 * math.sin(math.pi * t))
        bow = math.sin(math.pi * t)
        for j in range(cols):
            a = 2 * math.pi * j / cols
            c, d = math.cos(a) * w / 2, math.sin(a) * thick / 2 * (1 - t * .6)
            # The hollow: the facing half of the leaf dips in toward its back.
            if math.sin(a) > 0:
                d -= (1 - abs(math.cos(a))) * thick * .55 * (1 - t * .8)
            out.append(tuple(root[k] + ax[k] * t + side[k] * c + through[k] * d + bend[k] * bow for k in range(3)))
    for i in range(rows):
        for j in range(cols):
            a, b = i * cols + j, i * cols + (j + 1) % cols
            c, d = a + cols, b + cols
            tris += [(a, b, d), (a, d, c)]
            hollow = 0 < j < cols // 2 and i < rows - 1
            inner += [hollow, hollow]
    cap = len(out)
    out.append(tuple(root[k] - u[k] * thick * .2 for k in range(3)))
    for j in range(cols):
        tris.append((cap, (j + 1) % cols, j))
        inner.append(False)
    return out, tris, inner


def ring(at, radius, tube, axis_tilt, rows=6, cols=20):
    """A collar: a torus about the neck, its axis tilted `axis_tilt` from upright toward the head."""
    out, tris = [], []
    for j in range(cols):
        a = 2 * math.pi * j / cols
        for i in range(rows):
            b = 2 * math.pi * i / rows
            rr = radius + tube * math.cos(b)
            x, y, z = rr * math.cos(a), tube * math.sin(b), rr * math.sin(a)
            x, y = x * math.cos(axis_tilt) - y * math.sin(axis_tilt), x * math.sin(axis_tilt) + y * math.cos(axis_tilt)
            out.append((at[0] + x, at[1] + y, at[2] + z))
    for j in range(cols):
        for i in range(rows):
            a, b = j * rows + i, j * rows + (i + 1) % rows
            c, d = ((j + 1) % cols) * rows + i, ((j + 1) % cols) * rows + (i + 1) % rows
            tris += [(a, c, d), (a, d, b)]
    return out, tris


def inward(positions, tris, inside):
    """The triangles wound as the look models wind theirs: each face's cross product pointing into the body, toward
    `inside(centre)` (a point inside the piece near that face)."""
    out = []
    for t in tris:
        a, b, c = (positions[i] for i in t)
        u = [b[k] - a[k] for k in range(3)]
        v = [c[k] - a[k] for k in range(3)]
        n = (u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0])
        centre = [(a[k] + b[k] + c[k]) / 3 for k in range(3)]
        towards = [q - p for q, p in zip(inside(centre), centre)]
        out.append(t if sum(n[k] * towards[k] for k in range(3)) >= 0 else (t[0], t[2], t[1]))
    return out
