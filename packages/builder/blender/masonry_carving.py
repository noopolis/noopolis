"""Sandstone carving on the east porch. Local height is one, with the face toward +u."""
import math
import numpy as np


def likeness(mesh, reader: bool, finish: str) -> None:
    """Profile of the chin, lips, cheekbones, hollow eyes, brow and crown. The reader looks down."""
    # Height, half width, depth in front of the ear, bridge of the nose, hollow either side.
    profile = [
        (831, 7, 37, 0, 0), (850, 23, 55, 0, 0), (870, 34, 60, 0, 0),
        (878, 37, 62, 1, 0), (881, 39, 59, 0, 0), (885, 41, 64, 0, 0),
        (891, 43, 61, 0, 1), (897, 44, 60, 18, 1), (902, 45, 59, 21, 0),
        (913, 46, 60, 15, 5), (920, 47, 59, 11, 12), (925, 47, 61, 8, 8),
        (931, 48, 65, 3, 0), (938, 49, 61, 0, 1), (953, 52, 59, 0, 0),
        (960, 56, 64, 0, 0), (975, 50, 53, 0, 0), (988, 35, 38, 0, 0), (995, 8, 9, 0, 0),
    ]
    points, faces = [], []
    angles = [0, .13, .23, .42, .61, .82, 1.15, 1.52, 2.0, 2.56, math.pi]
    angles += [-a for a in angles[-2:0:-1]]
    for z, width, deep, nose, hollow in profile:
        start = len(points)
        for k, a in enumerate(angles):
            c, s = math.cos(a), math.sin(a)
            x = deep * c + nose * max(0, 1 - abs(s) * 4.1) - hollow * math.exp(-((abs(a) - .42) * 5) ** 2)
            y = width * s
            if width > 10 and (z > 954 or c < .44 or z < 875):
                x += 4 * math.cos(a * 12 + z * .07)
                y += 3 * math.sin(a * 11 + z * .04)
            h = z - 915
            if reader:
                x, h = x * .91 + h * .41 + 22, h * .91 - x * .41
            points.append(((x + 8) * .001, y * .001, .915 + h * .001))
            if start:
                i, j = start + k, start + (k + 1) % len(angles)
                faces.extend(((i - len(angles), j - len(angles), j), (i - len(angles), j, i)))
    # Join the crown and chin at their centres. A fan from a rim vertex loses narrow faces when packed.
    for rim in (0, start):
        centre = len(points)
        points.append(np.mean(points[rim:rim + len(angles)], axis=0))
        for k in range(len(angles)):
            i, j = rim + k, rim + (k + 1) % len(angles)
            faces.append((centre, i, j) if rim else (centre, j, i))
    vertices, triangles = np.array(points), np.array(faces)
    p, q, r = vertices[triangles].transpose(1, 0, 2)
    normals = np.zeros_like(vertices)
    for indices in triangles.T:
        np.add.at(normals, indices, np.cross(q - p, r - p))
    mesh.add(vertices, triangles, normals, finish)


def robed(way: int) -> list:
    """The reader bows over his book. The other figure holds his mantle open."""
    forms = [
        ((0, 0, 0.015), (0, 0, 0.032), 0.142, 0.142),
        ((-0.017, 0, 0.15), (0, 0, 0.52), 0.113, 0.088),
        ((0, 0, 0.52), (-0.018, 0, 0.71), 0.09, 0.103),
        ((-0.016, -0.084, 0.754), (-0.016, 0.084, 0.754), 0.057, 0.057),
        ((-0.018, 0, 0.769), (0, 0, 0.867), 0.048, 0.036),
    ]
    for s in (-1, 1):
        lead = 0.029 if s == way else 0
        forms.extend([
            ((0.027, s * 0.063, 0.066), (0.127 + lead, s * 0.074, 0.061), 0.04, 0.028),
            ((lead, s * 0.061, 0.114), (0.049 + lead, s * 0.059, 0.308), 0.062, 0.058),
            ((0.049 + lead, s * 0.059, 0.308), (0, s * 0.056, 0.512), 0.058, 0.073),
            ((-0.062, s * 0.088, 0.131), (-0.053, s * 0.093, 0.724), 0.071, 0.05),
        ])
    if way < 0:
        forms.extend([
            ((0, 0.112, 0.75), (0.065, 0.141, 0.607), 0.049, 0.04),
            ((0.065, 0.141, 0.607), (0.164, 0.038, 0.625), 0.037, 0.029),
            ((0, -0.111, 0.753), (0.055, -0.149, 0.594), 0.05, 0.045),
            ((0.055, -0.149, 0.594), (0.162, -0.113, 0.655), 0.04, 0.025),
        ])
    else:
        forms.extend([
            ((0, -0.115, 0.76), (0.049, -0.159, 0.609), 0.05, 0.045),
            ((0.049, -0.159, 0.609), (0.134, -0.113, 0.698), 0.045, 0.031),
            ((0.134, -0.113, 0.698), (0.134, -0.092, 0.749), 0.03, 0.017),
            ((0, 0.094, 0.759), (0.039, 0.147, 0.579), 0.051, 0.053),
            ((0.039, 0.147, 0.579), (0.087, 0.139, 0.43), 0.045, 0.024),
            ((0.014, 0.162, 0.606), (-0.039, 0.164, 0.292), 0.034, 0.047),
        ])
    return forms


def reclining(way: int) -> list:
    """Low figures turning toward the centre of the tympanum."""
    body = [
        ((0, -0.15, 0.15), (0, 0.11, 0.53), 0.14, 0.127),
        ((0, 0.07, 0.53), (0, 0.235, 0.832), 0.13, 0.052),
        ((0, 0.26, 0.87), (0, 0.217, 0.92), 0.089, 0.091),
        ((0, -0.15, 0.157), (0, -0.51, 0.333), 0.14, 0.099),
        ((0, -0.51, 0.333), (0, -0.935, 0.063), 0.099, 0.057),
        ((0.122, -0.15, 0.12), (0.121, -0.56, 0.141), 0.108, 0.082),
        ((0.121, -0.56, 0.141), (0.08, -1.14, 0.068), 0.082, 0.044),
        ((0, 0.215, 0.632), (0, 0.437, 0.42), 0.087, 0.07),
        ((0, 0.437, 0.42), (0, 0.541, 0.06), 0.07, 0.047),
        ((0.07, 0.04, 0.619), (0.13, -0.203, 0.441), 0.08, 0.059),
        ((0.13, -0.203, 0.441), (0.14, 0.149, 0.32), 0.059, 0.055),
    ]
    return [((x, way * y, z), (a, way * b, c), r, t) for (x, y, z), (a, b, c), r, t in body]


def east_scene(figures, side, base: float) -> None:
    """The standing figure, kneeling pair and two low groups either side, all bonded into the field."""
    mid = side.length / 2
    for at, kind, height, count, turn, width in (
        (0.42, "mantle", 3.14, 1090, -0.16, 0.98),
        (2.05, "seated", 2.22, 645, -0.11, 1.0),
        (-1.88, "reaching", 1.84, 450, 0, 1.13),
        (-4.65, "seated", 1.77, 590, 0.14, 1.2),
        (4.38, "resting", 1.73, 440, 0, 1.08),
        (-6.77, "reaching", 1.16, 300, 0, 1.08),
        (6.98, "resting", 1.04, 300, 0, 1.16),
    ):
        # The seated shoulder leans back. Bring it out of the field but leave the plinth embedded.
        u, v, _ = side.point(mid + at, 0, 0.195 if kind == "seated" else 0.076)
        foot = figures.body(kind, count)[0][:, 2].min()
        figures.put(kind, u, v, base - height * foot, turn, height, "relief", count, width, 0.53)
