from creature_mesh import Part
from machines import ALLOY, BRASS, GLASS, ICE, PAINT, SEAL, SOFT, STEEL, housing, pivot

IVORY = "#e6e5dc"
AMBER = "!ffb15a"


def lens(part, xpos, height, lateral, radius, colour=ICE):
    if part.near:
        part.pin(SEAL, (xpos-.01, height, lateral), (xpos+.005, height, lateral), radius, 14)
        part.pin(ALLOY, (xpos+.005, height, lateral), (xpos+.01, height, lateral), radius*.84, 14)
        part.pin(GLASS, (xpos+.01, height, lateral), (xpos+.013, height, lateral), radius*.72, 12)
    part.pin(colour, (xpos, height, lateral), (xpos+.015, height, lateral), radius*.46, 10)


def dial(part, xpos, height):
    part.pin(BRASS, (xpos-.01, height, 0), (xpos+.007, height, 0), .057, 20)
    part.pin(IVORY, (xpos+.007, height, 0), (xpos+.01, height, 0), .049, 20)
    part.pin("#ad4032", (xpos+.012, height, 0), (xpos+.012, height+.031, .018), .004, 6)


def humanoid(lod, tin, seated):
    part = Part(lod)
    seat = .36 if tin else .37
    for side in (-1, 1):
        lateral = side*.066
        knee = (.213, seat+.044, lateral) if seated else (.007, .256, lateral)
        ankle = (.211 if seated else 0, .06, lateral)
        hip = (0, seat+.044, lateral)
        part.block(SEAL, (ankle[0]+.03, .028, lateral), (.16, .056, .089), .021, 2)
        arm = side*.194
        elbow, wrist = (0, .559, arm), (.123 if seated else .01, .475 if seated else .41, arm)
        for start, end in [(hip, knee), (knee, ankle), ((0, .714, arm), elbow), (elbow, wrist)]:
            if part.near:
                housing(part, start, end, .04)
                pivot(part, start, .042, .036)
            else:
                part.pin(STEEL, start, end, .044)
        part.block(SOFT, wrist, (.056, .067, .055), .016)
        if part.near:
            for digit in (-1, 0, 1):
                part.block(ALLOY, (wrist[0]+.012, wrist[1]-.041, arm+digit*.017), (.034, .04, .013), .005)
    part.block(SOFT, (0, seat+.07, 0), (.126, .12, .212), .03)
    part.block(STEEL, (0, .711, 0), (.08, .069, .39), .021)
    part.block(SEAL, (0, .675, 0), (.096, .384, .128), .032)
    if tin:
        part.block(PAINT, (0, .623, 0), (.215, .35, .276), .025, 2)
        part.block(PAINT, (0, .937, 0), (.237, .202, .238), .025, 2)
        part.block(SEAL, (.118, .903, 0), (.01, .017, .103))
        part.pin(BRASS, (0, 1.03, 0), (0, 1.16, 0), .009)
        part.block(AMBER, (0, 1.16, 0), (.032, .036, .032), .01)
        for side in (-1, 1):
            lens(part, .12, .964, side*.05, .035, AMBER)
            if part.near:
                for height in (.484, .768):
                    part.pin(BRASS, (.107, height, side*.104), (.112, height, side*.104), .008, 6)
        if part.near:
            dial(part, .108, .622)
        part.pin(STEEL, (-.1, .6, 0), (-.152, .6, 0), .016)
        part.block(BRASS, (-.156, .6, 0), (.02, .065, .134), .009)
    else:
        part.block(PAINT, (0, .673, 0), (.17, .219, .269), .058, 3)
        part.block(GLASS, (.081, .674, 0), (.016, .085, .111), .007)
        lens(part, .089, .674, 0, .027)
        part.shell(IVORY, [(-.095, .94, 0, .066, .091), (0, .94, 0, .103, .119),
                           (.088, .939, 0, .069, .078)], 18 if part.near else 6, .75)
        part.block(GLASS, (.082, .945, 0), (.043, .092, .166), .021, 2)
        part.block(ICE, (.105, .946, 0), (.005, .012, .104))
        if part.near:
            for height in (.512, .536, .56):
                part.pin(ALLOY, (0, height, 0), (0, height+.014, 0), .074, 16)
    return part


def crawler(lod, dog, rest=False):
    part = Part(lod)
    high = .11 if rest else .385 if dog else .209
    length = .8 if dog else .433
    part.block(PAINT, (0, high, 0), (length, .156, .27), .049, 3)
    part.block(SOFT, (0, high+.07, 0), (length*.8, .048, .228), .015)
    part.block(GLASS, (length*.52, high, 0), (.078, .116, .183), .024)
    for side in (-1, 1):
        lens(part, length*.52+.039, high, side*.047, .032)
        for ahead in (-.302, .302) if dog else (-.174, 0, .174):
            lateral = side*(.162 if dog else .266)
            hip = (ahead, high, side*.122)
            knee = (ahead+(.111 if rest else -.065 if dog else 0), .054 if rest else .183, lateral)
            toe = (ahead+(.177 if rest else .024), .019, lateral)
            part.pin(STEEL, hip, knee, .032)
            part.pin(SOFT, knee, toe, .022)
            part.block(SEAL, toe, (.067, .038, .054), .014)
            if part.near:
                pivot(part, knee, .035, .031)
                pivot(part, hip, .049, .046)
                part.block(ALLOY, (ahead, high+.01, side*.137), (.085, .055, .006))
    return part


def service(lod, counter):
    part = Part(lod)
    if counter:
        part.block(SOFT, (0, .271, 0), (.292, .542, .297), .047, 2)
        part.block(ALLOY, (0, .551, 0), (.336, .037, .317), .017)
        part.block(PAINT, (0, .701, 0), (.32, .274, .30), .032, 2)
        part.block(SEAL, (0, .854, 0), (.113, .064, .099), .017)
        part.block(IVORY, (0, .941, 0), (.207, .147, .24), .055, 3)
        part.block(GLASS, (.102, .947, 0), (.025, .078, .176), .012)
        for side in (-1, 1):
            lateral = side*.24
            lens(part, .113, .947, side*.043, .031)
            part.pin(STEEL, (0, .799, side*.135), (0, .799, lateral), .042)
            part.pin(PAINT, (0, .799, lateral), (.181, .795, lateral), .043)
            part.pin(PAINT, (.19, .788, lateral), (.397, .781, lateral), .038)
            if part.near:
                pivot(part, (.189, .789, lateral), .047, .045)
                for finger in (-1, 1):
                    part.block(SEAL, (.418, .762, lateral+finger*.033), (.065, .024, .012), .005)
        part.pin(ALLOY, (.42, .658, .24), (.42, .751, .24), .038, 14)
        part.pin(ALLOY, (.42, .727, -.24), (.42, .754, -.24), .038, 14)
        part.block("#483731", (.42, .739, -.306), (.026, .022, .093), .008)
        if part.near:
            dial(part, .162, .697)
    else:
        part.block(SOFT, (0, .042, 0), (.44, .084, .39), .026)
        part.block(PAINT, (-.05, .411, 0), (.282, .653, .337), .05, 2)
        part.block(GLASS, (.102, .611, 0), (.172, .233, .327), .039, 2)
        for side in (-1, 1):
            lens(part, .188, .619, side*.069, .038)
        part.pin("#573d2c", (0, .72, 0), (0, .896, 0), .093, 16)
        part.pin(ALLOY, (0, .896, 0), (0, .915, 0), .101, 16)
        part.block(STEEL, (.145, .168, 0), (.197, .037, .289), .012)
        part.pin(IVORY, (.166, .184, 0), (.166, .277, 0), .056, 14)
        part.pin(BRASS, (.142, .423, 0), (.142, .518, 0), .034)
        if part.near:
            dial(part, .092, .355)
    return part


def mobile(lod, name):
    part = Part(lod)
    if name == "drone":
        part.block(PAINT, (0, .873, 0), (.298, .112, .246), .04, 2)
        part.block(GLASS, (.088, .78, 0), (.123, .104, .12), .032)
        lens(part, .149, .78, 0, .039)
        for ahead in (-.244, .244):
            for lateral in (-.244, .244):
                part.pin(SEAL, (0, .855, 0), (ahead, .855, lateral), .026)
                part.pin(STEEL, (ahead, .834, lateral), (ahead, .944, lateral), .039)
                for length in (.308, .028):
                    part.block(SOFT, (ahead, .953, lateral), (length, .014, .336-length), .006)
                part.block(AMBER, (ahead, .835, lateral), (.064, .019, .064), .007)
    elif name == "delivery-bot":
        part.block(PAINT, (0, .272, 0), (.56, .336, .362), .051, 3)
        part.block(IVORY, (0, .463, 0), (.571, .054, .374), .023)
        part.block(GLASS, (.271, .314, 0), (.045, .13, .279), .021, 2)
        for side in (-1, 1):
            lens(part, .295, .314, side*.069, .039)
            for ahead in (-.199, 0, .199):
                part.pin(SEAL, (ahead, .074, side*.14), (ahead, .074, side*.216), .074, 16)
                if part.near:
                    part.pin(ALLOY, (ahead, .074, side*.216), (ahead, .074, side*.22), .04, 12)
        part.pin(STEEL, (-.22, .466, .137), (-.22, .956, .137), .01)
        part.block(AMBER, (-.181, .929, .137), (.101, .064, .021), .008)
    elif name == "patrol-bot":
        for low, high, radius, paint in [(0, .116, .196, SEAL), (.116, .621, .24, PAINT), (.621, .746, .221, GLASS),
                                         (.746, .856, .215, IVORY), (.856, .893, .2, "!83c1ff"), (.893, .995, .173, IVORY)]:
            part.pin(paint, (0, low, 0), (0, high, 0), radius, 24)
        for side in (-1, 1):
            lens(part, .21, .684, side*.065, .042)
    else:
        for low, high, radius, paint in [(0, .036, .181, SEAL), (.036, .083, .2, PAINT), (.083, .094, .197, STEEL),
                                         (.094, .126, .051, GLASS), (.126, .135, .053, IVORY)]:
            part.pin(paint, (0, low, 0), (0, high, 0), radius, 24)
        part.block(ICE, (.053, .11, 0), (.008, .01, .033))
        for side in (-1, 1):
            for length in (.122, .018):
                part.block(SOFT, (.139, .009, side*.147), (length, .013, .14-length))
    return part


def models(lod):
    for seated in (True, False):
        suffix = "/rest" if seated else ""
        yield "tin-bot"+suffix, humanoid(lod, True, seated)
        yield "android"+suffix, humanoid(lod, False, seated)
        yield "robot-dog"+suffix, crawler(lod, True, seated)
    yield "hexapod", crawler(lod, False)
    yield "coffee-bot", service(lod, False)
    yield "counter-bot", service(lod, True)
    for name in ("vacuum-bot", "delivery-bot", "drone", "patrol-bot"):
        yield name, mobile(lod, name)
