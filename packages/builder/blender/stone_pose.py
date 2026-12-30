"""Pose the close people kit, in its own frame: forward, height and right. One unit is a standing person's height."""
import math
import numpy as np
from mathutils import Vector, Matrix
from people_mesh import JOINTS
from stone_poet import ARTS, POET, attributes, bearing
from stone_drapery import robe, sleeves, pages

# Elbow, wrist and fingertips, left and right. The reader supports the open leaves with both hands.
READ = [((.040, .58, -.145), (.179, .593, -.091), (.206, .651, -.055)),
        ((.036, .58, .146), (.163, .616, .080), (.188, .669, .049))]
OPEN = [((.023, .568, -.157), (.115, .49, -.152), (.122, .403, -.111)),
        ((.063, .602, .16), (.123, .684, .057), (.113, .736, -.013))]
LIFT = [((.02, .87, -.224), (.058, 1.01, -.193), (.06, 1.09, -.168)),
        ((.05, .61, .184), (.141, .574, .099), (.154, .614, .021))]
REST = [((.055, .60, -.16), (.205, .564, -.095), (.262, .541, -.075)),
        ((.095, .617, .129), (.15, .742, .082), (.11, .802, .056))]
ARMS = {**POET, "reader": READ, "book": READ, "mantle": OPEN, "raised": LIFT, "seated": REST,
        "reaching": [OPEN[0], ((.087, .818, .208), (.139, .83, .351), (.156, .84, .419))],
        "resting": [REST[0], OPEN[1]], "rider": [REST[0], LIFT[1]]}


def turn(angle, axis):
    return Matrix.Rotation(angle, 3, axis)


def joints(kind):
    rest = [None] + [Vector(p) for _, p, _ in JOINTS]
    poses = [(Matrix.Identity(3), Vector()) for _ in rest]

    def set_joint(j, matrix, pivot):
        poses[j] = matrix, pivot - matrix @ rest[j]

    reading = kind in ("reader", "book")
    slouch = .10 if reading else -.05
    seated = kind in ("seated", "rider") or kind in ARTS
    chest = turn(-slouch if not seated else -.16, "Z") @ turn(.085 if reading else -.085, "X")
    if kind in POET:
        twist, look, bow = bearing(kind)
        chest = turn(twist, "Y") @ turn(-.1 if seated else .025, "Z") @ turn(twist * .32, "X")
    set_joint(2, chest, rest[2])
    head = turn(-.41 if reading else -.08, "Z") @ turn(.18 if reading else -.3, "Y") @ turn(.06, "X")
    if kind in POET:
        head = turn(look, "Y") @ turn(-bow, "Z") @ turn(-twist * .42, "X")
    set_joint(3, head, chest @ rest[3] + poses[2][1])
    paths = []
    for side, base in enumerate((4, 7)):
        shoulder = chest @ rest[base] + poses[2][1]
        path = [shoulder]
        for j, goal in enumerate(ARMS[kind][side], base):
            bone = rest[j + 1] - rest[j] if j < base + 2 else Vector((.018, -.087, 0))
            bend = bone.rotation_difference(Vector(goal) - path[-1]).to_matrix()
            set_joint(j, bend, path[-1])
            path.append(path[-1] + bend @ bone)
        paths.append(path)
    for way, j in ((-1, 10), (1, 13)):
        thigh = turn((1.44 if seated else .21 if way < 0 else -.10), "Z")
        shin = turn(-.285 if way < 0 else .03, "Z")
        if kind in ARTS:
            thigh = turn(way * .13 + twist * .45, "Y") @ turn(1.55 + way * .08, "Z")
            shin = turn(-.32 if (way < 0) == (kind in ("lyre", "tablet")) else .11, "Z")
        set_joint(j, thigh, rest[j])
        knee = thigh @ rest[j + 1] + poses[j][1]
        set_joint(j + 1, shin, knee)
        set_joint(j + 2, turn(.17 * way, "Y"), shin @ rest[j + 2] + poses[j + 1][1])
    return np.array([np.column_stack((r, t)) for r, t in poses]), paths


def skin(source, bones):
    p = np.array(source["points"])
    homogeneous = np.column_stack((p, np.ones(len(p))))
    if "skin" not in source:
        return homogeneous @ bones[3].T
    weights = np.array(source["skin"])
    out = np.zeros_like(p)
    for k in (1, 2):
        blend = weights[:, 3:4] / 255.
        posed = np.einsum("ijk,ik->ij", bones[weights[:, k]], homogeneous)
        out += posed * (blend if k == 2 else 1 - blend)
    return out


def carved_face(p):
    # Undercut the brow, lids, nose and lips of the existing face before reducing the mesh.
    x, y, z = p.T
    def mark(h, width, distance, height):
        return np.exp(-((y - h) / height) ** 2 - ((abs(z) - distance) / width) ** 2)
    cut = .006 * mark(.935, .021, .031, .005) - .009 * mark(.919, .017, .032, .007)
    cut += .006 * mark(.923, .016, .03, .002) + .004 * mark(.914, .016, .031, .002)
    cut += .008 * mark(.9, .009, 0, .023) - .006 * mark(.889, .004, .011, .003)
    cut += .004 * mark(.876, .019, 0, .004) - .005 * mark(.872, .017, 0, .002)
    p[:, 0] += cut * np.clip((x - .04) / .025, 0, 1)


def pose(kind, kit):
    bones, paths = joints(kind)
    points, faces = [], []

    def add(vertices, triangles):
        faces.extend(np.asarray(triangles).reshape(-1, 3) + len(points))
        points.extend(vertices)

    reading = kind in ("reader", "book")
    hair = "long" if kind in ARTS or kind in ("mantle", "raised", "resting") else "curly"
    for name in ("figure", "legs", "arms-bare", "head", hair, "beard"):
        if name == "beard" and (hair == "long" or kind in ("rider", "poet")):
            continue
        data = kit[name]
        if name in ("head", "curly", "long", "beard"):
            local = np.array(data["points"])
            if name == "head":
                carved_face(local)
            else:
                x, y, z = local.T
                if name == "beard":
                    local[:, 0] += .017 + .005 * np.cos(z * 320 + y * 58)
                    local[:, 1] -= .032 * np.clip((.87 - y) * 18, 0, 1)
                else:
                    strand = .004 * np.cos(np.arctan2(z, x) * 25 + y * 42)
                    local[:, 0] += strand
                    local[:, 2] += .8 * strand
                # A closed return under the hair and beard joins their cut edges to the head.
                inner = local + (np.array((.01, .913, 0)) - local) * (.56 if name == "beard" else .28)
                n = len(local)
                tris = np.array(data["faces"]).reshape(-1, 3)
                edges = np.vstack((tris[:, [0, 1]], tris[:, [1, 2]], tris[:, [2, 0]]))
                a, b = edges.T
                data = {**data, "faces": np.vstack((tris, tris[:, ::-1] + n,
                        np.column_stack((b, a, a + n)), np.column_stack((b, a + n, b + n))))}
                local = np.vstack((local, inner))
            data = {**data, "points": local}
            high = skin(data, bones)
            pivot = np.array([.005, .785, 0, 1]) @ bones[3].T
            factor = (.78 if kind == "poet" else .815) if kind in POET else .86
            high = pivot + (high - pivot) * factor
        else:
            high = skin(data, bones)
        add(high, data["faces"])
    robe(add, kind, bones)
    if kind not in ARTS:
        sleeves(add, paths)
    if kind in POET:
        attributes(add, kind, paths)
    if reading:
        pages(add, paths)
    vertices = np.array(points)
    if kind in ("resting", "reaching"):
        way = 1 if kind == "reaching" else -1
        # The hip rests on the ledge. The chest and head rise towards the centre of the gable.
        h = vertices[:, 1].copy()
        angle = way * (1.36 - .77 * np.clip((h - .3) * 2, 0, 1))
        vertices[:, 1] = (h - .37) * np.cos(angle) - vertices[:, 2] * np.sin(angle)
        vertices[:, 2] = (h - .5) * np.sin(angle) + vertices[:, 2] * np.cos(angle)
    return vertices[:, [0, 2, 1]] * (1., -1., 1.), np.array(faces)
