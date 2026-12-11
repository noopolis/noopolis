import math

from mathutils import Vector
from mathutils.bvhtree import BVHTree

from body_mesh import ellipsoid


def surface_of(points, faces):
    tree = BVHTree.FromPolygons(points, faces, all_triangles=True)

    def skin(origin, direction, distance=.35):
        hit = tree.ray_cast(Vector(origin), Vector(direction), distance)[0]
        if hit is None:
            raise ValueError(f"No skin at {origin} toward {direction}")
        return tuple(hit)
    return skin


def trim(fit, pose, head, nose, skin, add):
    skull, paw, width = fit["skull"], fit["paw"], fit["width"]
    feline, horse = fit["name"] == "cat", fit.get("hooves")
    hx, hy = head
    def oval(paint, at, size, tilt=0, turn=0, rows=4, cols=7):
        points, faces = ellipsoid(at, size, rows, cols, turn, tilt)
        add(paint, points, faces, lambda centre: at)

    for side in (-1, 1):
        for ahead, lateral in ((.2, .306), (-.29, .306)) if pose == "standing" else ((.46, .306), (-.12, .62)):
            if horse:
                oval("hoof", (ahead+.26*paw, .49*paw, side*lateral*width), (paw*1.1, paw*.66, paw), .1)
            else:
                for digit in (-1, 0, 1):
                    at = (ahead+paw*(1.02-.14*abs(digit)), .34*paw, side*lateral*width+digit*paw*.38)
                    oval("foot", at, (paw*.52, paw*.34, paw*.28), -.08, -digit*.12)
        if feline:
            for index in range(4):
                base = (hx+skull*.46, hy-skull*(.15+.045*index), 0)
                root = skin(base, (.12, 0, side))
                tip = (root[0]+skull*(.22-.08*index), root[1]+skull*(.09-.12*index), root[2]+side*skull*.68)
                mid = ((root[0]+tip[0])/2+.008, (root[1]+tip[1])/2+.006, (root[2]+tip[2])/2)
                points = [(start[0], start[1]+sign*spread, start[2])
                          for start, spread in ((root, .00135), (mid, .0009)) for sign in (-1, 1)]
                add("whisker", points+[tip], [(0, 1, 2), (2, 1, 3), (2, 3, 4)], lambda centre: base)
        if horse:
            for index in range(13):
                amount = index/12
                xpos = .19 + (hx-.19-skull*.32)*amount
                crest = skin((xpos, 2, 0), (0, -1, 0), 2)[1]
                oval("mane", (xpos, crest-.039, side*.04), (.023, .093+.01*math.sin(index*3), .021), -.5)
            if pose == "standing":
                for index in range(5):
                    oval("mane", (-.462-.005*index, .398, side*.009*index),
                         (.019, .161+.012*index, .014), -.15+.024*index)

    muzzle = fit["muzzleW"]
    oval("nose", nose, (muzzle*.21, muzzle*.18, muzzle*.28), rows=6, cols=10)
    for side in (-1, 1):
        at = (nose[0]+muzzle*.16, nose[1]+muzzle*.025, side*muzzle*.14)
        oval("nostril", at, (muzzle*.054, muzzle*.065, muzzle*.076))
