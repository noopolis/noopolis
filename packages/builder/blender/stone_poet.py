"""One standing reader of a manuscript and the four arts at his feet. Use the same articulated hands as the crowd."""
import math
import numpy as np
from stone_drapery import drape

# Targets at elbow, wrist, fingertips in the people's forward, up, right frame.
POET = {
    "poet": [((.074, .584, -.169), (.153, .68, -.086), (.159, .731, -.012)),
             ((.076, .572, .17), (.169, .611, .066), (.159, .621, -.025))],
    "lyre": [((.139, .627, -.158), (.268, .562, -.151), (.333, .502, -.151)),
             ((.143, .622, .095), (.246, .527, .039), (.285, .467, -.012))],
    "drama": [((.08, .61, -.11), (.193, .526, -.112), (.249, .499, -.074)),
              ((.018, .578, .171), (.134, .472, .185), (.216, .443, .195))],
    "tablet": [((.10, .621, -.146), (.239, .648, -.103), (.291, .611, -.075)),
               ((.133, .693, .171), (.273, .644, .138), (.302, .588, .091))],
    "scroll": [((.061, .585, -.155), (.209, .572, -.14), (.24, .527, -.082)),
               ((.094, .597, .147), (.234, .595, .101), (.267, .548, .051))]
}
ARTS = set(POET) - {"poet"}


def bearing(kind):
    # Twist from the hip. The two nearest women look away from one another.
    return {"poet": (.03, .04, -.04), "lyre": (-.14, -.18, .19), "drama": (.09, -.38, .08),
            "tablet": (-.23, .36, .51), "scroll": (.06, -.19, .45)}[kind]


def rod(add, a, b, r, end=None, sides=16):
    """Turn a shaft about its own axis, with a lip at each end."""
    a, b = np.array(a), np.array(b)
    normal = (b - a) / np.linalg.norm(b - a)
    u = np.cross(normal, [0, 0, 1] if abs(normal[2]) < .9 else [1, 0, 0])
    u /= np.linalg.norm(u)
    v = np.cross(normal, u)
    t = np.arange(sides) * math.tau / sides
    ring = np.outer(np.cos(t), u) + np.outer(np.sin(t), v)
    drape(add, [(1 - h) * a + h * b + ring * ((1 - h) * r + h * (r if end is None else end)) * scale
                for h, scale in [(0, .86), (.04, 1.1), (.085, 1.), (.915, 1.), (.96, 1.1), (1., .86)]])


def sheet(add, a, b, wide, thick):
    rim = np.array([[-1., -1], [1, -1], [1, 1], [-1, 1]])
    xz = np.column_stack((rim[:, 0] * thick, np.zeros(4), rim[:, 1] * wide))
    drape(add, [a + xz, b + xz])


def attributes(add, kind, paths):
    left, right = [np.array(p[2]) * .57 + np.array(p[3]) * .43 for p in paths]
    if kind == "poet":
        rod(add, left + [.012, -.095, -.071], left + [.006, .030, .015], .022)
        rod(add, left + [.012, -.100, -.074], left + [.006, .035, .018], .012)
    elif kind == "lyre":
        # The yoke hangs from the fingers. The sound box rests on the same step as the hem.
        x, y, z = left + [.015, -.024, .058]
        rod(add, (x, y, z - .112), (x, y, z + .112), .014)
        for side in (-1, 1):
            last = (x, y, z + side * .086)
            for dx, dy, dz, r in [(.008, -.058, .073, .018), (.018, -.143, .095, .022),
                                  (.006, -.24, .087, .026), (-.014, -.275, .051, .031), (-.023, -.296, 0., .035)]:
                nxt = (x + dx, y + dy, z + side * dz)
                rod(add, last, nxt, r * .88, r)
                last = nxt
        for dz in np.linspace(-.053, .053, 6):
            rod(add, (x, y, z + dz), (x - .018, y - .279, z + dz), .0045, sides=8)
    elif kind == "drama":
        rod(add, right + [.065, .011, -.055], right + [-.082, -.019, .064], .015)
        rod(add, right + [.046, -.024, -.088], right + [.079, .044, -.012], .012)
    elif kind == "scroll":
        for p in (left, right):
            rod(add, p + [.042, -.107, 0], p + [-.064, .135, 0], .021)
        a = (left + right) * .5
        sheet(add, a + [.043, -.1, 0], a + [-.064, .125, 0], abs(left[2] - right[2]) * .51, .008)
    elif kind == "tablet":
        sheet(add, left + [.039, -.125, .094], left + [-.025, .049, .094], .129, .023)
        rod(add, right + [.028, -.096, -.025], right + [-.009, .039, .017], .01)
