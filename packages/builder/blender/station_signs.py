"""Lettering, plain paint and signs of the baked station halls."""
import numpy as np

from station_kit import Kit

# The railway's lettering is narrower than ours.
NARROW = 0.72
NAVY = "15245c"
GLOWING = {"f4f2ea": "signwhite", "f5f7d9": "lamp"}
SWATCHES: list[str] = []


def painted(kit: Kit, paint: str, points, toward=None) -> None:
    """A face of plain paint: its colour lies in one small picture that all paints share."""
    if paint in GLOWING:
        kit[GLOWING[paint]].face(points, toward=toward)
        return
    if paint not in SWATCHES:
        SWATCHES.append(paint)
    kit["paint"].face(points, uv=[((SWATCHES.index(paint) + 0.5) / 32.0, 0.5)] * len(points), toward=toward)


def letters(kit: Kit, text: str, at, height: float, face, key: str = "signwhite", align: float = 0.5) -> None:
    """A line of lettering centred on `at`, read by someone who looks against `face` (a level direction)."""
    polygons = kit.letters[text]
    xs = [p[0] for f in polygons for p in f]
    shift = min(xs) + (max(xs) - min(xs)) * align
    right = (face[1], -face[0])  # Seen from the front, the reader's right hand.
    for f in polygons:
        points = [(at[0] + right[0] * (x - shift) * height * NARROW, at[1] + right[1] * (x - shift) * height * NARROW, at[2] + (y - 0.5) * height) for x, y in f]
        kit[key].face(points, toward=(*face, 0))


def painted_box(kit: Kit, paint: str, u0, u1, v0, v1, h0, h1) -> None:
    c = ((u0 + u1) / 2, (v0 + v1) / 2, (h0 + h1) / 2)
    for axis in range(3):
        for side in (0, 1):
            lo, hi = [u0, v0, h0], [u1, v1, h1]
            lo[axis] = hi[axis] = (hi if side else lo)[axis]
            a, b = [k for k in range(3) if k != axis]
            corner = lambda i, j: tuple((hi if i else lo)[k] if k == a else (hi if j else lo)[k] if k == b else lo[k] for k in range(3))
            quad = [corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1)]
            (kit["signblue"].face if paint == NAVY else lambda *a, **k: painted(kit, paint, *a, **k))(quad, toward=np.subtract(np.mean(quad, axis=0), c))


def sign(kit: Kit, u, v0, v1, h0, h1, lines, thick: float = 0.07) -> None:
    """A blue board across the platform, lettered on both sides; `lines` are (text, part of the way across, part up, height)."""
    painted_box(kit, NAVY, u - thick, u + thick, v0, v1, h0, h1)
    for face in (1, -1):
        for text, across, high, height in lines:
            v = (v1 + (v0 - v1) * across) if face > 0 else (v0 + (v1 - v0) * across)
            letters(kit, text, (u + face * (thick + 0.006), v, h0 + (h1 - h0) * high), height, (face, 0), align=0.0)
        kit["signwhite"].face([(u + face * (thick + 0.004), v0 + 0.04, h1 - 0.035), (u + face * (thick + 0.004), v1 - 0.04, h1 - 0.035),
                               (u + face * (thick + 0.004), v1 - 0.04, h1 - 0.015), (u + face * (thick + 0.004), v0 + 0.04, h1 - 0.015)], toward=(face, 0, 0))


def warning(kit: Kit, u: float, v: float, h: float) -> None:
    """The yellow triangle on a mast that warns of the wire, to both ends of the platform."""
    for face in (-1, 1):
        for key, half, out in (("15181b", 0.21, 0.175), ("e3b21c", 0.165, 0.18)):
            painted(kit, key, [(u + face * out, v - half, h + 0.21 - half * 0.72), (u + face * out, v + half, h + 0.21 - half * 0.72), (u + face * out, v, h + 0.21 + half)], toward=(face, 0, 0))
