"""Fit the standing cat and the spread wings of the city birds to the bronze groups."""
import json
from pathlib import Path
import struct
import numpy as np

from stone_poet import rod

BODIES = Path(__file__).resolve().parent.parent / "src/worlds/shared/three/bodies"
BEASTS = ("lion", "panther", "griffin")
MUSICIANS = ("rider", "harp")


def body(file, name):
    raw = (BODIES / (file + ".glb")).read_bytes()
    end = 20 + struct.unpack_from("<I", raw, 12)[0]
    doc = json.loads(raw[20:end])
    mesh = next(m for m in doc["meshes"] if m["name"] == name)
    node = next(n for n in doc["nodes"] if n["name"] == name)
    part = mesh["primitives"][0]

    def read(index, dtype):
        a = doc["accessors"][index]
        view = doc["bufferViews"][a["bufferView"]]
        count = view["byteLength"] // np.dtype(dtype).itemsize
        data = np.frombuffer(raw, dtype, count, end + 8 + view.get("byteOffset", 0))
        return data.reshape(a["count"], -1)

    attrs = part["attributes"]
    pos = read(attrs["POSITION"], "<i2")[:, :3] * np.array(node["scale"]) / 32767.
    tags = np.array(mesh["extras"]["parts"])[read(attrs["_PART"], "u1")[:, 0]]
    return pos, read(part["indices"], "<u2").reshape(-1, 3).astype(int), tags


def wings(add, large=False):
    """Sweep both wings back from the shoulders. The breast lies inside the supporting torso."""
    p, f, _ = body("birds", "gull/flap")
    x, y, z = p.T.copy()
    span = np.abs(z)
    if large:
        p[:, 0] = .20 + .98 * x - .77 * span
        p[:, 1] = .51 + .93 * (y - .115) + .27 * span - .58 * x
        p[:, 2] *= .44
    else:
        p[:, 0] = -.005 + .62 * x - .58 * span
        p[:, 1] = .70 + .52 * (y - .115) - .36 * span + .52 * x + .082 * np.sin(span * 5)
        p[:, 2] *= .42
    # In flight the vanes are two-sided sheets. Cast them with a solid edge.
    for tri in f[span[f].max(axis=1) > .25]:
        a, b, c = p[tri]
        n = np.cross(b - a, c - a)
        if np.linalg.norm(n) < .000001:
            continue
        n *= (.014 if large else .011) / np.linalg.norm(n)
        rim = p[tri]
        add(np.vstack((rim - n, rim + n)), [(2, 1, 0), (3, 4, 5), (0, 1, 4), (0, 4, 3),
                                         (1, 2, 5), (1, 5, 4), (2, 0, 3), (2, 3, 5)])


def animal(kind, kit):
    p, f, tags = body("cat", "standing/near")
    points, faces = [], []

    def add(vertices, triangles):
        faces.extend(np.asarray(triangles).reshape(-1, 3) + len(points))
        points.extend(vertices)

    x, y, z = p.T.copy()
    # The outer paw steps forward. The tail turns down behind the haunch.
    paw = np.isin(tags, ["body", "leg", "foot"])
    p[:, 0] += paw * np.sign(x) * np.sign(z) * .092 * np.clip(1 - y / .3, 0, 1)
    p[:, 2] *= 1.22
    tail = tags == "tail"
    p[tail, 1] = .37 - (y[tail] - .36) * .66
    p[tail, 0] += (y[tail] - .36) * .25
    ear = np.isin(tags, ["ear", "earin"])
    p[ear, 1] = .49 + (p[ear, 1] - .49) * .67
    keep = tags != "whisker"
    if kind == "lion":
        # The ringlets are the same locks as on the standing figures, fitted around the neck and shoulders.
        locks = kit["curly"]
        hair = np.asarray(locks["points"]) - [.005, .925, 0]
        for x0, y0, span in ((.287, .445, 1.66), (.233, .378, 1.55), (.306, .349, 1.35)):
            add(hair * [1.32, 1.26, span] + [x0, y0, 0], locks["faces"])
    if kind == "griffin":
        keep = np.isin(tags, ["body", "tail", "foot", "leg"])
        # The team rears on its hind legs. Fold the forelegs up from the shoulder.
        fore = paw & (x > .10) & (y < .26)
        p[fore, 0] += .23 * np.clip(1 - y[fore] / .26, 0, 1)
        p[fore, 1] = .26 + .69 * (.26 - y[fore])
        p[fore, 2] *= 1.48
        p[:, 1] += .19 * np.clip((p[:, 0] + .24) / .64, 0, 1)
        bird, tris, _ = body("birds", "gull/flap")
        head = (bird[tris, 0].mean(axis=1) > .06) & (np.abs(bird[tris, 2]).max(axis=1) < .16)
        add((bird - [.205, .118, 0]) * [1.57, 2., 1.63] + [.363, .667, 0], tris[head])
        wings(add, True)
    add(p, f[keep[f].all(axis=1)])
    return np.array(points)[:, [0, 2, 1]] * [1., -1., 1.], np.asarray(faces)


def instrument(add, kind, paths):
    if kind in MUSICIANS:
        wings(add)
    left, right = [np.array(p[2]) * .60 + np.array(p[3]) * .40 for p in paths]
    if kind == "rider":
        # A long transverse flute through both hands.
        rod(add, left + (left - right) * .28, right + (right - left) * .75, .012)
    else:
        centre = left + [.01, -.048, .008] if kind == "apollo" else (left + right) / 2
        for sign in (-1, 1):
            a = centre + [.015, -.112, 0.]
            for point in ([.017, -.087, .083 * sign], [.007, .01, .072 * sign], [-.022, .129, .099 * sign]):
                b = centre + point
                rod(add, a, b, .017)
                a = b
        rod(add, centre + [-.016, .096, -.106], centre + [-.016, .096, .106], .009)
        for z in np.linspace(-.056, .056, 6):
            rod(add, centre + [.016, -.095, z], centre + [-.016, .096, z], .004, sides=8)
