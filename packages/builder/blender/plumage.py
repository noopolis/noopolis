from creature_mesh import Part
from body_mesh import refined

BAR = "#303745"
TINT = "enamel"
NECK = "#387975"
CROWN = "#485668"
PRIMARIES = "#222831"
SILVER = "#a9b5c3"
WHITE = "#f4f3eb"
BILL = "#dfac39"
CORAL = "#b95951"


def head(part, origin, gull, peck):
    xpos, height, _ = origin
    size = 1.65 if gull else 1
    def at(ahead, up, side=0):
        return xpos+ahead*size, height+up*size, side*size
    def ring(ahead, up, width, depth):
        return (*at(ahead, up), width*size, depth*size)
    shape = [ring(-.036, -.004, .02, .021), ring(0, 0, .031, .031), ring(.033, -.003, .017, .017)]
    if part.near:
        shape = [ring(-.039, -.005, .012, .013), ring(-.032, -.003, .024, .026),
                 ring(-.015, 0, .031, .034), ring(.003, 0, .032, .034),
                 ring(.021, -.003, .027, .028), ring(.033, -.006, .016, .016)]
    part.shell(WHITE if gull else CROWN, list(refined(shape)) if part.near else shape, 22 if part.near else 5, 1)
    tip = .071 if gull else .062
    drop = -.032 if peck else -.014
    bill = [ring(.024, -.007, .012, .011), ring(tip, drop, .002, .003)]
    if part.near:
        bill.insert(1, ring(tip-.009, drop+.005, .006, .007))
    part.shell(BILL if gull else PRIMARIES, bill, 8 if part.near else 4, .75)
    if not part.near:
        return
    if not gull:
        part.shell("#d5d4ce", [ring(.026, .002, .01, .006), ring(.041, -.002, .007, .004)], 8, 1)
    for side in (-1, 1):
        for start, end, radius, paint in [(.024, .029, .008, "#322b30"), (.029, .03, .0063, "#e29c43"),
                                           (.03, .031, .004, "#13111a")]:
            part.pin(paint, at(.012, .003, side*start), at(.012, .003, side*end), radius*size, 10)
        part.pin("#fcf8de", at(.013, .005, side*.031), at(.013, .005, side*.032), .0015*size, 6)
        if gull:
            part.pin(CORAL, at(.059, -.013, side*.005), at(.059, -.013, side*.006), .003*size, 6)


def feet(part, gull):
    for side in (-1, 1):
        lateral = side*.023
        joint = (-.011, .022, lateral)
        toe = (.003, .004, lateral)
        paint = "#cb907a" if gull else CORAL
        if not part.near:
            part.pin(paint, toe, (.005, .08, lateral), .005)
            continue
        part.pin(paint, joint, (.008, .076, lateral), .0045, 7)
        part.pin(paint, toe, joint, .004, 7)
        for finger in (-1, 0, 1):
            end = (.033-.007*abs(finger), .002, lateral+finger*.014)
            part.pin(paint, toe, end, .002, 5)
            if gull and finger:
                part.add(paint, [toe, end, (.033, .002, lateral)])
        part.pin(paint, toe, (-.014, .002, lateral), .002, 5)


def mantle(part, side, gull):
    paint = SILVER if gull else TINT
    span = 1.44 if gull else 1
    def section(ahead, height, width, depth):
        return (ahead*span, height, side*(.062 if gull else .049), width, depth)
    if not part.near:
        part.shell(paint, [section(-.119, .117, .01, .012), section(.049, .123, .02, .039)], 4)
        return
    part.shell(paint, list(refined([section(-.148, .112, .004, .006), section(-.09, .12, .012, .022),
                       section(-.025, .121, .021, .042), section(.021, .12, .019, .042),
                       section(.059, .118, .009, .019)])), 16, 1)
    for index in range(7):
        ypos = .096+index*.007
        lateral = side*(.063+(.012 if gull else 0)-abs(index-3)*.0015)
        part.shell((BAR if index < 3 else "#586575") if not gull else PRIMARIES,
                   [(-(.13+.005*index)*span, .113+index*.002, lateral*.68, .002, .003),
                    (-.065*span, ypos, lateral, .004, .006)], 6, 1)
    if not gull:
        for index in range(2):
            offset = -.019*index
            part.pin(BAR, (-.068+offset, .137, side*.063), (-.034+offset, .089, side*.065), .0047, 6)


def wing(part, side, gull, raised):
    colour = SILVER if gull else TINT
    span = (.684 if gull else .312)
    leading = .162 if gull else .084
    rise = .26 if gull and raised else .038 if gull else .198 if raised else -.158
    def point(chord, across, camber=0):
        return (leading*chord, .14+rise*across+camber, side*span*across)
    profile = [(.1, -.98, .83, 0), (.44, -.87, .97, .035), (.66, -.66, .64, .019), (1, -.59, -.43, 0)]
    for index, (first, last) in enumerate(zip(profile, profile[1:])):
        start, back, front, arch = first
        end, trailing, edge, tip = last
        paint = PRIMARIES if index == 2 else colour
        part.add(paint, [point(back, start, arch), point(front, start, arch), point(edge, end, tip), point(trailing, end, tip)])
        if part.near:
            part.add(paint, [point(front, start, arch), point(front-.07, start, arch-.013),
                             point(edge-.07, end, tip-.006), point(edge, end, tip)])
    if not part.near:
        return
    for index in range(10):
        ratio = index/9
        back = -.86+.68*ratio
        reach = .65+.35*ratio
        tip = -.96+.49*ratio
        part.add(PRIMARIES if index % 2 else BAR, [point(back, .48, .034), point(back+.13, .48, .034),
                 point(tip+.065, reach, .005), point(tip, reach+.009, .004), point(tip-.04, reach-.028, .003)])
    if gull:
        for index in range(4):
            part.pin(WHITE, point(-.54-index*.052, .96-index*.037, .009),
                     point(-.51-index*.052, .963-index*.037, .009), .006, 5)


def bird(lod, pose, gull):
    part = Part(lod)
    flying = pose in ("up", "down", "glide", "flap")
    peck = pose == "peck"
    shade = WHITE if gull else TINT
    length, width = (1.72, .076) if gull else (1, .061)
    rings = [(-.126, .119, .38, .025), (-.037, .11, 1, .059), (.045, .111, .96, .063), (.104, .12, .44, .03)]
    if part.near:
        rings.insert(1, (-.084, .115, .75, .043))
        rings.insert(3, (.006, .11, 1.04, .065))
        rings.insert(-1, (.082, .114, .77, .05))
        rings = list(refined(rings))
    part.shell(shade, [(ahead*length, height, 0, radius*width, depth) for ahead, height, radius, depth in rings], 24 if part.near else 6, 1)
    centre = (.246, .166, 0) if gull else (.139, .037, 0) if peck else (.131, .165, 0) if flying else (.091, .203, 0)
    if pose == "rest":
        centre = (.199, .16, 0) if gull else (.094, .157, 0)
    root = (.123 if gull else .058, .123, 0)
    neck = .045 if gull else .034
    part.pin(WHITE if gull else NECK, root, centre, neck, 14)
    if part.near and not gull:
        for ratio, paint in [(.41, "#605074"), (.53, "#3b7c77"), (.65, "#43536b")]:
            start, end = [tuple(first+(last-first)*factor for first, last in zip(root, centre)) for factor in (ratio, ratio+.12)]
            part.pin(paint, start, end, neck+.0006, 14)
    head(part, centre, gull, peck)
    part.shell(WHITE if gull else BAR, [(-.194*length, .134, 0, .055 if flying else .04, .007),
                                     (-.071*length, .12, 0, .046, .012)], 8 if part.near else 4)
    if not flying and pose != "rest":
        feet(part, gull)
    if pose == "rest":
        part.shell(shade, [(-.077, .081, 0, .036, .037), (-.027, .079, 0, .052, .042),
                           (.045, .081, 0, .043, .035)], 12 if part.near else 8, .83)
    for side in (-1, 1):
        if flying:
            wing(part, side, gull, pose in ("up", "flap"))
        else:
            mantle(part, side, gull)
    if (gull and flying) or pose == "rest":
        base = min(point[1] for _, corners in part.faces for point in corners)
        part.faces = [(paint, [(ahead, height-base, lateral) for ahead, height, lateral in corners]) for paint, corners in part.faces]
    return part


def models(lod):
    for species, poses in (("pigeon", ("stand", "rest", "peck", "up", "down")), ("gull", ("stand", "rest", "glide", "flap"))):
        for pose in poses:
            yield species+"/"+pose, bird(lod, pose, species == "gull")
