# Nothing in a street car stands inside another thing. Every named part is held against every other; only a part and
# what carries it may meet, as listed here: a knob sits in its panel, a post in its cushion, a lining on the sheet.
import itertools

HOLDS = {
    "door card": "door opener, front pillar, door speaker, window switch, window crank, lock knob, kick panel, middle pillar, body trim, dash, seam, sill, body, window",
    "front pillar": "kick panel, body trim, dash, seam, body, roof lining, demister",
    "middle pillar": "body trim, roof lining, seam, body, side panel, belt",
    "rear pillar": "body, body trim, roof lining, seam, tail lamp, side panel, shelf",
    "side panel": "window, rear speaker, body, body trim, carpet, seam, tail lamp, bench back, bench cushion, shelf, sill, belt",
    "kick panel": "body, body trim, sill, seam, carpet, dash",
    "seat": "seat, head rest, buckle",
    "head rest": "head rest, bench back",
    "shelf": "shelf speaker, bench back, rear belt, body trim",
    "bench back": "body trim, bench cushion, rear buckle",
    "bench cushion": "carpet, rear buckle, body trim",
    "body trim": "body, carpet, console, dash, foot rest, mat, rear mat, roof hatch, seam, sill, tail lamp, window, seat runner, seat leg, wiper, lamp box, lamp glass, plate",
    "body": "lamp box, lamp glass, plate, seam, window, tail lamp, roof lining, roof hatch",
    "seam": "dash, lamp box, plate, roof lining, tail lamp, window, sill, lamp glass",
    "carpet": "console, rear mat, mat, sill, foot rest, seat runner, pedal",
    "mat": "mat, foot rest, seat runner",
    "column cover": "dash, instruments, pocket, hazard switch, lock, stalk, steering wheel",
    "console": "gear boot, gear frame, hand brake, tray, stack",
    "dash": "glove box, instruments, pocket, side vent, stack, demister, dash speaker, window",
    "stack": "ash tray, middle vent, radio, switches, heater, glove box",
    "gear lever": "gear boot",
    "roof lining": "grip, mirror foot, reading light, sun visor",
    "mirror": "mirror foot",
    "lamp box": "lamp bowl, lamp glass",
    "lamp bowl": "lamp glass",
    "tail lamp": "window",
}


def may_meet(a, b):
    short = [n.replace("left ", "").replace("right ", "") for n in (a, b)]
    held = lambda one, other: any(one.startswith(k) and any(other.startswith(p) for p in v.split(", ")) for k, v in HOLDS.items())
    return held(*short) or held(*short[::-1])


def blender_meet(a, b):
    from mathutils.bvhtree import BVHTree
    trees = [BVHTree.FromPolygons(m.v.tolist(), m.f.tolist()) for m in (a, b)]
    return len(trees[0].overlap(trees[1]))


def clashes(named, meet=blender_meet):
    """The pairs of parts that cut into each other with nothing holding one to the other. named: {name: Mesh}."""
    out = []
    for a, b in itertools.combinations(sorted(named), 2):
        one, two = named[a], named[b]
        if may_meet(a, b) or (one.v.min(0) > two.v.max(0)).any() or (one.v.max(0) < two.v.min(0)).any():
            continue
        if meet(one, two):
            out.append((a, b))
    return out
