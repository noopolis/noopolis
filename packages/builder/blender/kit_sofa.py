import math

import bmesh
from mathutils import Vector

from kit_mesh import lathe, rbox
from kit_wet import sheet


def cushion(s, part, center, half, radius, profile, axis):
    def point(v):
        p = Vector([half[i] * a for i, a in enumerate(v)])
        core = Vector([max(-h + radius, min(h - radius, x)) for x, h in zip(p, half)])
        return Vector(center) + profile(core + (p - core).normalized() * radius)

    mesh = bmesh.new()
    bmesh.ops.create_cube(mesh, size=2)
    bmesh.ops.subdivide_edges(mesh, edges=list(mesh.edges), cuts=7, use_grid_fill=True)
    for vertex in mesh.verts:
        coords = []
        for u, h in zip(vertex.co, half):
            step = round(4 * abs(u))
            value = [0, .5 * (1 - radius / h), 1 - radius / h, 1 - .52 * radius / h, 1][step]
            coords.append(math.copysign(value, u))
        vertex.co = point(coords)
    for face in mesh.faces:
        s.add(part, [v.co for v in face.verts])
    mesh.free()

    cross = 3 - axis
    loops = []
    for side in range(4):
        roll = radius / half[side % 2 * cross]
        for t in [-1, -1 + roll * .52, -1 + roll, -.5 * (1 - roll), 0, .5 * (1 - roll), 1 - roll, 1 - roll * .52]:
            v = Vector()
            v[axis] = 0
            v[0], v[cross] = [(t, -1), (1, t), (-t, 1), (-1, -t)][side]
            loops.append(point(v) - .0027 * v)
    rings = []
    up = Vector()
    up[axis] = 1
    for i, p in enumerate(loops):
        normal = up.cross(loops[(i + 1) % len(loops)] - loops[i - 1]).normalized()
        rings.append([p + .004 * (up * math.sin(k * math.tau / 5) + normal * math.cos(k * math.tau / 5)) for k in range(5)])
    for i, ring in enumerate(rings):
        for j in range(5):
            s.add("welt", [ring[j - 1], ring[j], rings[i - 1][j], rings[i - 1][j - 1]])


def sofa_seat(s, height=.93):
    rbox(s, "upholstery", (-.4, .105, -.43), (.4, .287, .312), .03, 2)
    rbox(s, "upholstery", (-.4, .275, -.43), (.4, height - .16, -.355), .028, 2)
    if s.near:
        def seat(p):
            x, y, z = p
            rise = .015 * (1 - math.exp(-((x / .208) ** 2 + ((z - .005) / .16) ** 2)))
            p.y += rise * (y / .08 + 1) / 2
            return p

        def back(p):
            x, y, z = p
            p.z -= .028 * (y + .04) ** 2 / .09 + .008 * (x / .396) ** 4
            p.z -= .008 * math.exp(-((y + .075) / .038) ** 2) * math.cos(x * 18) ** 6
            return p

        cushion(s, "cushion", (0, .36, .095), (.395, .08, .235), .05, seat, 1)
        cushion(s, "back", (0, (height + .375) / 2, -.255), (.396, (height - .375) / 2, .115), .07, back, 2)
    else:
        rbox(s, "cushion", (-.395, .28, -.14), (.395, .44, .33))
        rbox(s, "back", (-.396, .375, -.38), (.396, height, -.14))
    return sheet((.8, height, .86), {"seat": [0, .44, .1], "stand": [0, 0, .7], "front": [0, .44, .33],
                                    "backrest": [0, .62, -.14], "backTop": [0, height, -.255]},
                 stretchTo=.44, smooth=True, seatDepth=.47, colors={"welt": "#a06551"})


def sofa_arm(s, x=0):
    rbox(s, "upholstery", (x - .08, .105, -.43), (x + .08, .548, .354), .044, 4)
    if s.near:
        cushion(s, "cushion", (x, .58, -.036), (.079, .05, .394), .031, lambda p: p, 1)
    else:
        rbox(s, "cushion", (x - .079, .53, -.43), (x + .079, .63, .358))
    for z in (-.34, .27):
        lathe(s, "wood-dark", [(.031, 0), (.045, .117)], 12 if s.near else 5, (x, 0, z))
        if s.near:
            lathe(s, "brass", [(.032, 0), (.034, .018)], 12, (x, 0, z))
    return sheet((.16, .63, .86), {"armrest": [0, .63, 0]}, smooth=True, colors={"welt": "#a06551"})


def armchair(s):
    if s.near:
        rbox(s, "upholstery", (-.4, .105, -.43), (.4, .287, .312), .03, 2)
        rbox(s, "cushion", (-.395, .28, -.14), (.395, .44, .33), .06, 4)
        rbox(s, "back", (-.396, .275, -.43), (.396, .84, -.14), .08, 4)
    else:
        sofa_seat(s, .84)
    for x in (-.48, .48):
        rbox(s, "upholstery", (x - .08, .105, -.43), (x + .08, .63, .354), .06, 4)
        for z in (-.34, .27):
            lathe(s, "wood-dark", [(.031, 0), (.045, .117)], 8 if s.near else 4, (x, 0, z))
    return sheet((1.12, .84, .86), {"seat": [0, .44, .1], "armrest": [.48, .63, 0], "stand": [0, 0, .75]}, smooth=True)
