"""Cuts flat outlines (paint borders, windows) into a curved panel, so each border follows its own line."""
from math import ceil, hypot

from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt


def dense(points, step):
    """The closed outline with extra points, none further apart than `step`."""
    out = []
    for (ax, ay), (bx, by) in zip(points, points[1:] + points[:1]):
        parts = max(1, ceil(hypot(bx - ax, by - ay) / step))
        out += [(ax + (bx - ax) * k / parts, ay + (by - ay) * k / parts) for k in range(parts)]
    return out


def rounded(points, radius, parts=3):
    """The closed outline with its corners rounded; short edges keep a smaller radius."""
    out = []
    for index, corner in enumerate(points):
        ends = []
        for other in (points[index - 1], points[(index + 1) % len(points)]):
            length = hypot(other[0] - corner[0], other[1] - corner[1])
            share = min(radius, length * .45) / length
            ends.append([c + (o - c) * share for c, o in zip(corner, other)])
        for k in range(parts + 1):
            t = k / parts
            out.append(tuple((1 - t) ** 2 * a + 2 * t * (1 - t) * c + t * t * b for a, c, b in zip(ends[0], corner, ends[1])))
    return out


def inside(point, outline):
    x, y = point
    odd = False
    for (ax, ay), (bx, by) in zip(outline, outline[1:] + outline[:1]):
        if (ay > y) != (by > y) and x < (bx - ax) * (y - ay) / (by - ay) + ax:
            odd = not odd
    return odd


def patch(body, outline, regions, grid, place, hands=(1, -1)):
    """Fills `outline` with triangles cut along each region. The last region that holds a triangle paints it; a region
    without paint leaves a hole. `place` puts a flat point on the panel of the +z side; `hands` mirrors it."""
    points, edges = [], []
    for loop in [outline] + [region for _, region in regions]:
        first = len(points)
        points += loop
        edges += [(first + k, first + (k + 1) % len(loop)) for k in range(len(loop))]
    points += [point for point in grid if inside(point, outline)]
    verts, _, faces, *_ = delaunay_2d_cdt([Vector(p) for p in points], edges, [], 0, 1e-4)
    placed = [place(*vert) for vert in verts]
    for face in faces:
        middle = [sum(verts[k][axis] for k in face) / len(face) for axis in (0, 1)]
        if not inside(middle, outline):
            continue
        paint = next((paint for paint, region in reversed(regions) if inside(middle, region)), None)
        if paint is None:
            continue
        a, b, c = (Vector(placed[k]) for k in face)
        normal = (b - a).cross(c - a)
        if normal.length < 1e-9:
            continue
        order = list(face)
        # Outward is away from the middle line of the car, a little behind the panel.
        if normal.dot((a + b + c) / 3 - Vector((min(a.x, b.x, c.x) - 1.2, 1.9, 0))) < 0:
            order.reverse()
        for hand in hands:
            corners = [(x, y, z * hand) for x, y, z in (placed[k] for k in order)]
            body.face(paint, corners if hand > 0 else corners[::-1])
