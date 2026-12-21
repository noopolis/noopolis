import math

from kit_mesh import box, cylinder, lathe, rbox, tube
from kit_wet import sheet


def gauge(s, x, direction):
    face = .196 if direction > 0 else -.249
    y = .4
    for part, radius, depth, offset in [("metal-dark", .055, .013, 0), ("brass", .049, .008, .012),
                                        ("porcelain", .042, .004, .019)]:
        cylinder(s, part, (x, y, face + direction * offset - (depth if direction < 0 else 0)), radius, depth, 12, "z")
    z = face + direction * .024
    for i in range(7):
        a = i * math.pi / 5 - math.pi / 10
        dx, dy = math.cos(a), math.sin(a)
        s.add("stop" if i == 0 else "dark", [(x + dx * .028, y + dy * .028, z),
              (x + dx * .037 - dy * .004, y + dy * .037 + dx * .004, z),
              (x + dx * .037 + dy * .004, y + dy * .037 - dx * .004, z)])
    s.add("dark", [(x - .004, y - .005, z), (x + .004, y - .005, z), (x + (.02 if x < 0 else -.017), y + .028, z)])


def group(s, side):
    x = .178 * side
    if not s.near:
        box(s, "chrome", (x - .064, .213, .041), (x + .064, .31, .173))
        box(s, "dark", (x - .017, .227, .164), (x + .017, .26, .278))
        box(s, "chrome", (side * .377 - .012, .108, .153), (side * .377 + .012, .339, .178))
        return
    lathe(s, "chrome", [(.041, .203), (.067, .224), (.067, .249), (.057, .256), (.072, .299), (.072, .314)], 10, (x, 0, .107))
    cylinder(s, "metal-dark", (x, .251, .107), .068, .012, 10)
    tube(s, "chrome", [(x, .237, .155), (x + side * .025, .24, .209)], .012, 6)
    tube(s, "dark", [(x + side * .014, .24, .186), (x + side * .06, .25, .261)], .021, 8)
    cylinder(s, "chrome", (x - .026, .199, .114), .01, .052, 6, "x")
    for dx in (-.021, .021):
        cylinder(s, "chrome", (x + dx, .17, .114), .008, .029, 6)
    cylinder(s, "metal-dark", (side * .358, .39, .186), .038, .054, 10, "z")
    cylinder(s, "chrome", (side * .358, .39, .24), .023, .004, 10, "z")
    tube(s, "chrome", [(side * .355, .328, .134), (side * .393, .271, .176),
                       (side * .393, .199, .217), (side * .36, .116, .217)], .011, 7)
    tube(s, "dark", [(side * .393, .268, .178), (side * .393, .217, .208)], .015, 6)
    for i in range(4):
        button = side * .208 + (i - 1.5) * .039
        cylinder(s, "go" if i == 1 else "dark", (button, .406, .193), .014, .011, 7, "z")


def espresso(s):
    rbox(s, "metal-dark", (-.41, 0, -.233), (.41, .058, .253), .015, 1)
    rbox(s, "enamel", (-.428, .048, -.249), (.428, .48, -.046), .042, 3)
    rbox(s, "enamel", (-.43, .306, -.235), (.43, .49, .19), .046, 3)
    rbox(s, "chrome", (-.399, .344, .184), (.399, .463, .196), .006, 1)
    if s.near:
        box(s, "steel", (-.396, .053, -.048), (.396, .307, -.041))
    box(s, "chrome", (-.416, .058, -.23), (.416, .081, .255))
    box(s, "metal-dark", (-.378, .49, -.201), (.378, .502, .156))
    for side in (-1, 1):
        group(s, side)
        if s.near:
            gauge(s, side * .06, 1)
            x = side * .344
            tube(s, "chrome", [(x, .49, -.17), (x, .551, -.17), (x, .551, .13), (x, .49, .13)], .007, 5)
        else:
            box(s, "porcelain", (.19 * side - .081, .502, -.099), (.19 * side + .081, .584, .002))
    if s.near:
        for i in range(19):
            x = (i - 9) * .041
            s.add("metal-dark", [(x - .009, .083, -.018), (x + .009, .083, -.018),
                                 (x + .009, .083, .231), (x - .009, .083, .231)])
        for i in range(5):
            x = (i - 2) * .124
            lathe(s, "porcelain", [(.049, .502), (.04, .56), (.029, .585)], 8, (x, 0, -.057))
            tube(s, "porcelain", [(x + .039, .512, -.057), (x + .062, .519, -.057),
                                  (x + .058, .548, -.057), (x + .035, .554, -.057)], .006, 4)
        for level in (.107, .293, .455):
            box(s, "chrome", (-.4, level, -.254), (.4, level + .014, -.249))
        for side in (-1, 1):
            for i in range(8):
                x = side * (.107 + .032 * i)
                s.add("metal-dark", [(x - .007, .163, -.252), (x + .007, .163, -.252),
                                     (x + .007, .246, -.252), (x - .007, .246, -.252)])
        gauge(s, 0, -1)
    else:
        box(s, "chrome", (-.4, .265, -.254), (.4, .294, -.249))
    return sheet((.86, .585, .56), {"left": [-.178, .17, .114], "right": [.178, .17, .114]}, False,
                 colors={"enamel": "#ba372c", "chrome": "#e0e6ea", "metal-dark": "#30353a"}, smooth=True)


def grinder(s):
    n = 16 if s.near else 5
    rbox(s, "dark", (-.108, 0, -.103), (.108, .035, .114), .015, 2)
    lathe(s, "enamel", [(.09, .035), (.064, .136), (.093, .219), (.093, .294)], n, (0, 0, -.011))
    lathe(s, "chrome", [(.093, .294), (.093, .32)], n)
    lathe(s, "beans", [(.042, .32), (.099, .395), (.099, .499)], n)
    cylinder(s, "dark", (0, .499, 0), .106, .021, n)
    if s.near:
        cylinder(s, "metal-dark", (0, .252, .06), .035, .051, 12, "z")
        tube(s, "chrome", [(0, .246, .095), (0, .194, .098)], .017, 8)
        for side in (-1, 1):
            tube(s, "chrome", [(side * .022, .14, .028), (side * .042, .14, .106)], .006, 8)
        for i in range(20):
            a = math.tau * i / 20
            x, z = math.cos(a), math.sin(a)
            cylinder(s, "metal-dark", (x * .092, .296, z * .092), .004, .018, 5)
            for row in range(3):
                edge = a + .1 * (row % 2)
                lathe(s, "wood-dark" if (i + row) % 3 else "grain", [(.009, 0), (.014, .014), (.008, .025)], 5,
                      (.093 * math.cos(edge), .402 + row * .03, .093 * math.sin(edge)))
        for i in (-1, 1):
            tube(s, "glass", [(.051 * i, .381, .069), (.064 * i, .497, .078)], .003, 5)
    return sheet((.22, .52, .23), {}, False, colors={"beans": "#422417", "grain": "#653920",
                                                   "wood-dark": "#512e1a", "enamel": "#bc3b2b"})
