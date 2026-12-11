from mathutils import Vector

from creature_mesh import Part

PAINT = "enamel"
SEAL = "#182429"
ALLOY = "#a5b2b5"
STEEL = "#65737b"
SOFT = "#303b42"
BRASS = "#c6995b"
GLASS = "#132b37"
ICE = "!a0f4e3"
TRIM = {"scout": .84, "standard": 1, "armoured": 1.13}
WIDTH = [.241, .259, .241]


def pivot(part, centre, radius, half):
    xpos, height, lateral = centre
    side = 1 if lateral > 0 else -1
    for start, end, scale, paint in [(-half, half, 1, SEAL), (half, half+.009, .83, ALLOY),
                                     (half+.009, half+.013, .63, STEEL), (half+.013, half+.016, .29, SEAL)]:
        part.pin(paint, (xpos, height, lateral + side*start), (xpos, height, lateral + side*end), radius*scale, 12)


def housing(part, start, end, radius):
    origin, axis = Vector(start), Vector(end) - Vector(start)
    for lower, upper, scale, paint in [(0, 1, .65, STEEL), (.17, .81, 1, PAINT), (.81, .87, .92, SEAL), (.87, .91, .9, ALLOY)]:
        part.pin(paint, origin + axis*lower, origin + axis*upper, radius*scale, 12)


def legs(lod, bent):
    part = Part(lod)
    for side in (-1, 1):
        lateral = side*.134
        toe = .22 if bent else 0
        knee = (.211, .36, lateral) if bent else (.014, .26, lateral)
        ankle, hip = (toe, .085, lateral), (-.018, .427, lateral)
        part.block(SOFT, (toe+.039, .026, lateral), (.254, .052, .155), .018)
        if not part.near:
            part.pin(PAINT, ankle, knee, .073)
            part.pin(STEEL, knee, hip, .061)
            continue
        part.block(PAINT, (toe+.027, .067, lateral), (.217, .063, .142), .027, 2)
        part.block(STEEL, (toe+.13, .057, lateral), (.043, .046, .142), .014)
        for offset in (-.03, 0, .03):
            part.block(SEAL, (toe+.151, .054, lateral+offset), (.004, .022, .009))
        part.pin(SEAL, hip, knee, .048, 10)
        housing(part, knee, ankle, .062)
        pivot(part, knee, .058, .059)
        part.block(PAINT, (knee[0]+.043, knee[1], lateral), (.047, .093, .107), .022, 2)
        part.block(ALLOY, (knee[0]+.066, knee[1]+.017, lateral), (.004, .006, .043))
    return part


def arms(lod, pose):
    part = Part(lod)
    for side in (-1, 1):
        lateral = side*.292
        shoulder = (-.01, .692, lateral)
        riding = pose == "riding"
        if pose == "standing":
            elbow, palm = (.02, .588, lateral), (.04, .424, lateral)
        else:
            elbow = (.134, .493 if riding else .625, lateral*.94)
            palm = (.416, .509 if riding else .776, side*.179)
        if not part.near:
            part.pin(STEEL, shoulder, elbow, .067)
            part.pin(PAINT, elbow, palm, .076)
            continue
        part.pin(SEAL, (0, .683, side*.136), shoulder, .047)
        part.pin(STEEL, shoulder, elbow, .043)
        pivot(part, shoulder, .075, .064)
        part.block(PAINT, (-.01, .732, lateral), (.178, .083, .135), .036, 2)
        pivot(part, elbow, .049, .05)
        housing(part, elbow, palm, .056)
        part.block(SOFT, palm, (.072, .057, .082), .018)
        for offset in (-.027, 0, .027):
            if pose == "standing":
                centre, size = (.053, .391, lateral+offset), (.044, .049, .021)
            else:
                centre, size = (.463, palm[1]-.006, palm[2]+offset), (.055, .036, .021)
            part.block(ALLOY, centre, size, .008)
    return part


def chassis(lod, kind):
    part = Part(lod)
    width = TRIM[kind]
    part.block(SOFT, (-.016, .417, 0), (.204, .102, .328*width), .034, 2)
    if not part.near:
        part.block(PAINT, (0, .6, 0), (.3, .32, .39*width))
        return part
    part.block(SEAL, (-.012, .591, 0), (.267, .272, .346*width), .045, 2)
    part.block(PAINT, (-.092, .595, 0), (.142, .25, .374*width), .037, 3)
    part.block(PAINT, (.061, .624, 0), (.17, .207, .383*width), .035, 3)
    part.block(PAINT, (.046, .487, 0), (.163, .055, .306*width), .019)
    for height in (.729, .748, .767):
        part.pin(ALLOY, (0, height, 0), (0, height+.016, 0), .086, 16)
        part.pin(SEAL, (0, height+.016, 0), (0, height+.019, 0), .08, 16)
    part.block(SOFT, (.147, .621, 0), (.02, .134, .225*width), .008)
    for index in range(5):
        height = .583+index*.019
        part.block(SEAL, (.158, height, .028), (.004, .014, .095))
        part.block(STEEL, (.16, height+.006, .028), (.005, .004, .094))
    for index in range(4):
        part.block(ICE if index < 3 else SEAL, (.159, .587+index*.023, -.056), (.004, .014, .026))
    for side in (-1, 1):
        for height in (.562, .676):
            part.pin(ALLOY, (.145, height, side*.14*width), (.149, height, side*.14*width), .009, 8)
            part.pin(SEAL, (.149, height, side*.14*width), (.15, height, side*.14*width), .005, 6)
        for index in range(4):
            part.block(SEAL, (-.162, .556+.025*index, side*.076), (.002, .012, .085))
        if kind == "armoured":
            part.block(STEEL, (.061, .67, side*.203), (.159, .11, .049), .023)
            part.block(BRASS, (.136, .665, side*.206), (.012, .049, .019))
    for index in range(5):
        part.block(ALLOY, (.128+.003*index, .515+.0008*index, -.071+.009*index), (.003, .002, .013))
    return part


def helmet(lod, head):
    part, width = Part(lod), WIDTH[head]
    height, power = [.174, .167, .184][head], [.64, .33, .85][head]
    if not part.near:
        part.shell(PAINT, [(-.191, .933, 0, width*.91, height), (.151, .933, 0, width, height)], 8, power)
        return part
    def band(paint, rings):
        part.shell(paint, [(xpos, .933, 0, width*scale, height*scale) for xpos, scale in rings], 28, power)
    band(PAINT, [(-.191, .67), (-.18, .81), (-.153, .92), (-.113, .974), (-.086, .98)])
    band(SEAL, [(-.086, .967), (-.077, .967)])
    band(PAINT, [(-.077, .99), (-.059, 1), (.075, 1), (.116, .977)])
    band(ALLOY, [(.116, .983), (.122, .983)])
    band(SEAL, [(.122, .959), (.132, .959)])
    band(PAINT, [(.132, .97), (.151, .933), (.167, .833)])
    for index in range(7):
        part.block(SEAL, (-.19, .933, (index-3)*.024), (.002, .085, .011))
    return part


def ears(lod, head, kind):
    part = Part(lod)
    for side in (-1, 1):
        lateral = WIDTH[head]*side
        if not part.near:
            part.block(SEAL, (0, .933, lateral), (.094, .139, .051))
            continue
        pivot(part, (-.014, .933, lateral), .073, .031)
        if kind == 2:
            part.block(PAINT, (-.044, .987, lateral+side*.025), (.044, .127, .043), .016)
        if kind == 1:
            part.block(PAINT, (-.023, .933, lateral+side*.048), (.068, .102, .013), .005)
        else:
            part.pin(PAINT, (-.014, .933, lateral+side*.045), (-.014, .933, lateral+side*.05), .036, 14)
        for index in range(3):
            part.block(SEAL, (-.015, .921+index*.012, lateral+side*.054), (.04, .005, .002))
    return part


def sensor(lod, head, optics):
    part = Part(lod)
    width, power = WIDTH[head]*.86, .36 if head == 1 else .62
    if not part.near:
        part.block(GLASS, (.162, .932, 0), (.037, .215, width*1.94))
        return part
    part.shell(SEAL, [(.145, .933, 0, width, .13), (.177, .933, 0, width, .13), (.185, .933, 0, width*.95, .12)], 28, power)
    part.shell(GLASS, [(.185, .933, 0, width*.92, .113), (.191, .933, 0, width*.9, .108)], 28, power)
    part.add("#3e5968", [(.192, 1.01, -.14), (.192, 1.026, -.098), (.192, 1.026, .06), (.192, 1.013, .025)])
    if optics:
        for side in (-1, 1):
            lateral = side*(.096 if head == 2 else .082)
            radius = .084 if head == 2 else .066
            for start, end, scale, paint in [(.191, .205, 1, SOFT), (.205, .211, .91, STEEL), (.211, .215, .83, ALLOY),
                                             (.215, .22, .76, SEAL), (.22, .225, .69, "#214753")]:
                part.pin(paint, (start, .949, lateral), (end, .949, lateral), radius*scale, 18)
            for offset in (-1, 1):
                part.block(BRASS, (.214, .949, lateral+offset*radius*.86), (.005, .01, .006))
    return part


def models(lod):
    for kind in TRIM:
        yield "body/"+kind, chassis(lod, kind)
    for bent in (True, False):
        yield "legs/"+("seat" if bent else "walk"), legs(lod, bent)
    for pose in ("standing", "working", "riding"):
        yield "arms/"+pose, arms(lod, pose)
    for head in range(3):
        yield f"head/{head}", helmet(lod, head)
        for kind in range(3 if lod == "near" else 1):
            yield f"ears/{head}/{kind}", ears(lod, head, kind)
        yield f"panel/{head}", sensor(lod, head, False)
        if lod == "near":
            yield f"optics/{head}", sensor(lod, head, True)
