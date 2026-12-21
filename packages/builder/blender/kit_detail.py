import math

from kit_mesh import box, cylinder, lathe, rbox, tube
from kit_rooms import BOOKS, _legs
from kit_wet import seg, sheet


def grain(shape, width, depth, level):
    if not shape.near:
        return
    for lane in range(13):
        start = width * (-.47 + .018 * (lane * 7 % 13))
        length = width * (.36 + .041 * (lane * 5 % 11))
        previous = None
        for step in range(8):
            along = start + length * step / 7
            across = depth * ((lane - 6) / 14 + .008 * math.sin(step + lane))
            half = .0025 * math.sin(step * .43)
            pair = [(along, level + .0007, across + sign * half) for sign in (-1, 1)]
            if previous:
                shape.add("grain", previous + pair[::-1])
            previous = pair


def school(shape):
    rbox(shape, "wood", (-.54, .71, -.415), (.54, .75, .415), .012)
    _legs(shape, "metal-dark", 1, .77, .71, .04)
    box(shape, "wood-dark", (-.43, .56, -.32), (.43, .71, .1))
    rbox(shape, "book-d", (-.12, .75, -.13), (.32, .78, .21), .008)
    box(shape, "paper", (-.11, .78, -.12), (.31, .783, .2))
    if shape.near:
        grain(shape, 1.08, .83, .75)
        cylinder(shape, "book-c", (-.38, .758, .05), .008, .22, 6, "x")
        box(shape, "book-b", (.09, .783, -.12), (.1, .785, .2))
        for index in range(10):
            start = -.08 + .025 * index
            box(shape, "keys-light", (-.09, .784, start), (.075, .785, start + .003))
    return sheet((1.08, .785, .83), {"top": [0, .75, 0]}, False)


def stool(shape):
    lathe(shape, "metal-dark", [(.2, 0), (.19, .025), (.042, .055), (.032, .645)], seg(shape, 14, 6))
    lathe(shape, "cushion", [(.18, .64), (.2, .665), (.2, .72), (.177, .74)], seg(shape, 18, 6))
    if shape.near:
        cylinder(shape, "brass", (0, .63, 0), .18, .02, 16)
        tube(shape, "brass", [(.165 * math.cos(angle * math.pi / 8), .25, .165 * math.sin(angle * math.pi / 8))
                              for angle in range(17)], .01, 6, False)
        cylinder(shape, "brass", (-.165, .25, 0), .009, .33, 6, "x")
    return sheet((.4, .74, .4), {"seat": [0, .74, 0]}, False)


def pendant(shape):
    cylinder(shape, "metal-dark", (0, .18, 0), .007, .56, seg(shape, 6, 4))
    lathe(shape, "brass", [(.2, 0), (.19, .07), (.115, .16), (.05, .2), (.045, .24)], seg(shape, 16, 6), cap_bottom=False)
    lathe(shape, "lampshade", [(.1, 0), (.19, .007)], seg(shape, 16, 6))
    return sheet((.4, .74, .4), {}, False)


def books(shape):
    count = 10 if shape.near else 4
    for index in range(count):
        left = -.24 + .48 * index / count
        right = left + .46 / count
        top = .27 - .017 * (index * 7 % 4)
        box(shape, BOOKS[index % 4], (left, 0, -.1), (right, top, .095))
        if shape.near:
            box(shape, "paper", (left + .004, top, -.096), (right - .004, top + .002, .089))
            for level in (.033, top - .04):
                box(shape, "brass", (left + .002, level, .095), (right - .002, level + .006, .098))
    return sheet((.48, .272, .2), {}, False, decor=True)


def rug(shape):
    def field(left, right, depth, level):
        return [(left, level, -depth), (left, level, depth), (right, level, depth), (right, level, -depth)]

    def band(part, outer, inner):
        for i in range(4):
            shape.add(part, [outer[i - 1], outer[i], inner[i], inner[i - 1]])

    outer = field(-1, 1, .75, .005)
    for width, depth, level, part in [(.975, .725, .007, "wood-dark"), (.955, .705, .009, "cup"),
                                       (.85, .6, .011, "fabric"), (.83, .58, .013, "cup")]:
        inner = field(-width, width, depth, level)
        band(part, outer, inner)
        outer = inner
    for left, centre, right in [(-.83, -.53, -.265), (-.265, 0, .265), (.265, .53, .83)]:
        corners = field(left, right, .58, .013)
        edge = [(left, .013, 0), (centre, .013, .58), (right, .013, 0), (centre, .013, -.58)]
        for i in range(4):
            shape.add("fabric", [edge[i - 1], corners[i], edge[i]])
        outer = edge
        for index, part in enumerate(("fabric", "cup", "wood-dark", "fabric")):
            radius, level = .24 - index * .065, .015 + .0013 * index
            inner = [(centre + east * radius, level, south * radius * 1.65) for east, south in [(-1,0),(0,1),(1,0),(0,-1)]]
            band(part, outer, inner)
            outer = inner
        shape.add("paper", outer)
    if shape.near:
        for side in (-1, 1):
            for index in range(32):
                centre = (index - 15.5) * .044
                shape.add("paper", [(side, .005, centre - .013), (side * 1.032, .004, centre), (side, .005, centre + .013)])
            for index in range(21):
                centre = (index - 10) * .085
                shape.add("cup", [(centre + east * .025, .014, side * .65 + south * .03)
                                  for east, south in [(-1,0),(0,1),(1,0),(0,-1)]])
    return sheet((2, .019, 1.5), {}, False, decor=True)


def picture(shape):
    rbox(shape, "wood-dark", (-.5, 0, -.022), (.5, .7, .009), .006)
    box(shape, "paper", (-.47, .03, .009), (.47, .67, .012))
    box(shape, "sky", (-.4, .1, .012), (.4, .6, .014))
    if shape.near:
        cylinder(shape, "sun", (.186, .443, .014), .091, .002, 20, "z")
    for layer, part in enumerate(("hills", "forest", "water")):
        edge = .017 + layer * .002
        def ridge(index):
            return .34 - layer * .076 + .025 * (3 - layer) * math.sin(index * .68 + layer * 3)
        for index in range(12):
            left = -.4 + index / 15
            right = left + 1 / 15
            shape.add(part, [(left, .1, edge), (right, .1, edge), (right, ridge(index+1), edge), (left, ridge(index), edge)])
    return sheet((1, .7, .044), {}, decor=True)


def curtains(shape):
    cylinder(shape, "brass", (-.8, 1.6, 0), .014, 1.6, seg(shape, 8, 4), "x")
    for side in (-1, 1):
        for fold in range(10):
            def corner(index, height):
                return (side * (.76 - index * (.019 + .014 * height)), height * 1.592, .043 * (-1)**index)
            shape.add("sheet", [corner(fold, 0), corner(fold+1, 0), corner(fold+1, 1), corner(fold, 1)])
            if shape.near:
                cylinder(shape, "brass", (side * (.76 - .033 * fold), 1.56, 0), .012, .054, 6)
    return sheet((1.6, 1.62, .09), {}, decor=True)


def board(shape, kind):
    screen = kind == "wire-screen"
    menu = kind == "menu"
    rbox(shape, "wood-dark" if menu else "dark", (-.5, 0, -.03), (.5, .7, .016), .012)
    box(shape, "screen" if menu or screen else "paper", (-.475, .026, .016), (.475, .674, .019))
    if shape.near:
        for column in range(3):
            start = -.43 + column * .3
            if not menu:
                box(shape, BOOKS[column], (start, .38, .02), (start + .26, .535, .021))
            for row in range(8 if menu else 5):
                level = .102 + row * .056
                width = .245 - .025 * ((column + row * 3) % 4)
                box(shape, "paper" if menu or screen else "keys", (start, level, .021), (start + width, level + .014, .023))
        box(shape, "brass" if menu else "book-a", (-.43, .576, .02), (.38, .62, .023))
    return sheet((1, .7, .06), {}, colors={"screen": "#243b39" if menu else "#39798a"})


def pew(shape):
    rbox(shape, "wood", (-1, .38, -.2), (1, .44, .23), .015, 1)
    rbox(shape, "wood-dark", (-1, .39, -.24), (1, .87, -.18), .012, 1)
    for side in (-1, 1):
        centre = .95 * side
        box(shape, "wood", (centre - .05, 0, -.23), (centre + .05, .65, .21))
        if shape.near:
            rbox(shape, "wood-dark", (centre - .05, .65, -.23), (centre + .05, .68, .21), .012)
    if shape.near:
        grain(shape, 1.8, .38, .44)
        rbox(shape, "wood", (-1, .87, -.24), (1, .92, -.16), .016)
    return sheet((2, .92, .48), {"seat": [0, .44, 0]}, False)


def organ(shape):
    rbox(shape, "wood", (-.5, 0, -.4), (.5, 1.94, .08), .02)
    for level in (0, .38, 1.94):
        box(shape, "brass", (-.5, level, -.4), (.5, level + .06, .4))
    for index in (range(-3, 4) if shape.near else range(-3, 4, 2)):
        centre = index * .131
        height = 1.86 - abs(index) * .18
        lathe(shape, "steel", [(.022, .44), (.057, .61), (.057, height)], seg(shape, 10, 4), (centre, 0, .19))
        if shape.near:
            box(shape, "dark", (centre - .032, .65, .238), (centre + .032, .674, .249))
            cylinder(shape, "brass", (centre, height - .046, .19), .061, .041, 10)
    return sheet((1, 2, .8), {})


def lift(shape):
    sides = 20
    step = math.tau / sides
    for index in range(sides):
        if index in (0, 9, 10, 19):
            continue
        def point(angle, height, radius=1.55):
            return (radius * math.cos(angle), height, radius * math.sin(angle))
        start = index * step
        shape.add("wood" if index % 2 else "wood-dark", [point(start, 0), point(start+step, 0),
                                                          point(start+step, 2.3), point(start, 2.3)])
        if shape.near:
            cylinder(shape, "steel", point(start, 0), .013, 2.3, 6)
    lathe(shape, "metal-dark", [(1.55, 2.3)], sides, cap_bottom=False)
    for side in (-1, 1):
        centre = side * 1.461
        box(shape, "dark", (centre - .015, 0, -.48), (centre + .015, 2.3, .48))
        for door in (-1, 1):
            offset = door * .191
            rbox(shape, "steel", (centre - .028, 0, offset - .186), (centre + .028, 2.04, offset + .186), .008)
            if shape.near:
                box(shape, "chrome", (centre - .044, 0, door * .403 - .02), (centre + .044, 2.08, door * .403 + .02))
        box(shape, "glow", (centre - .02, 2.12, -.125), (centre + .02, 2.2, .125))
        box(shape, "dark", (side * .68 - .44, 2.3, -.55), (side * .68 + .44, 2.304, .55))
        if shape.near:
            cylinder(shape, "glow", (centre - .029, 1.14, side * .445), .024, .058, 10, "x")
    return sheet((3.1, 2.304, 3.1), {}, False, colors={"wood": "#76513e", "wood-dark": "#593629", "glow": "#ffcd76"})


BUILDERS = {"school-desk": school, "stool": stool, "pendant": pendant, "books": books, "rug": rug,
            "picture": picture, "curtains": curtains, "pew": pew, "organ": organ, "lift-core": lift,
            **{name: lambda shape, name=name: board(shape, name) for name in ("menu", "wire-screen", "proof")}}
