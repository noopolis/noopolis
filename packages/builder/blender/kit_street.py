import math

from kit_mesh import box, cylinder, lathe, rbox, tube
from kit_wet import seg, sheet
from kit_rooms import plant


def lamp(shape, city):
    berlin = city == "berlin"
    gate = 2.12 if berlin else 2.46
    metal = "#566854" if berlin else "#243530"
    if city == "almagro":
        lathe(shape, "steel", [(.09, 0), (.064, .24), (.035, 2.19)], seg(shape, 9, 4))
        tube(shape, "steel", [(0, 2.18, 0), (0, 2.33, 0), (.16, 2.5, 0), (.58, 2.62, 0)], .034, seg(shape, 7, 4))
        rbox(shape, "dark", (.45, 2.56, -.109), (.91, 2.66, .109), .045)
        rbox(shape, "lampshade", (.485, 2.515, -.09), (.876, 2.57, .09), .022)
        return sheet((1.82, 2.66, .22), {}, False)
    lathe(shape, "iron", [(.12, 0), (.116, .085), (.082, .32), (.05, .39), (.036, gate)], seg(shape, 10, 5))
    lathe(shape, "lampshade", [(.102, gate), (.155, gate + .265), (.153, gate + .32)], 6)
    lathe(shape, "iron", [(.224 if berlin else .187, gate + .32), (.19, gate + .36),
                           (.05, gate + .441), (.021, gate + .503)], seg(shape, 12, 6))
    if shape.near:
        for index in range(6):
            angle = index * math.pi / 3
            tube(shape, "iron", [(math.cos(angle) * radius, gate + rise, math.sin(angle) * radius)
                                 for radius, rise in ((.04, -.055), (.108, 0), (.16, .262), (.158, .32))], .009, 5)
        for level, radius in ((.078, .119), (.304, .089), (.402, .062), (gate - .08, .065), (gate, .11)):
            cylinder(shape, "iron", (0, level, 0), radius, .022, 10)
    return sheet((.45, gate + .503, .45), {}, False, colors={"iron": metal, "lampshade": "#ffd98a" if berlin else "#ffdf9a"})


def bollard(shape, city):
    amsterdam = city == "amsterdam"
    radius = .072 if amsterdam else .084
    if not shape.near:
        lathe(shape, "iron", [(radius, 0), (.047, .84)], seg(shape, 8, 4))
    elif amsterdam:
        # The Amsterdammertje: a round cast-iron post, a little slimmer toward its collar, under a domed head, with
        # Amsterdam's three St Andrew's crosses raised one over another on its street side and its walk side.
        lathe(shape, "iron", [(radius, 0), (.07, .05), (.062, .5), (.056, .7), (.064, .715), (.064, .745), (.054, .76),
                              (.05, .79), (.04, .82), (.024, .838), (0, .845)], 12)
        for level in (.42, .5, .58):
            for face in (-1, 1):
                for sign in (-1, 1):
                    tube(shape, "cross", [(-.024, level - sign * .024, face * .062), (.024, level + sign * .024, face * .062)], .007, 4)
    else:
        lathe(shape, "iron", [(radius, 0), (radius * .72, .77), (.048, .84)], seg(shape, 8, 4))
        lathe(shape, "iron", [(.055, .777), (.059, .801), (.056, .823)], 8)
        cylinder(shape, "paper", (0, .66, 0), .062, .046, 8)
    iron = {"amsterdam": "#682923", "berlin": "#354942", "almagro": "#666860"}[city]
    return sheet((.17, .84, .17), {}, False, colors={"iron": iron, **({"cross": "#7a352c"} if amsterdam else {})})


def bench(shape, city):
    for side in (-1, 1):
        centre = .648 * side
        for offset in (-.185, .185):
            box(shape, "iron", (centre - .037, 0, offset - .03), (centre + .037, .428, offset + .03))
        box(shape, "iron", (centre - .035, .36, -.23), (centre + .035, .42, .23))
        box(shape, "iron", (centre - .028, .4, -.236), (centre + .028, .861, -.202))
        if shape.near:
            tube(shape, "iron", [(centre, .64, -.21), (centre, .635, .133), (centre, .57, .189), (centre, .41, .189)], .019)
    count = 5 if shape.near else 1
    for index in range(count):
        start = -.195 + index * .435 / count
        rbox(shape, "wood", (-.9, .42, start), (.9, .47, start + .424 / count), .006, 1)
    for index in range(3 if shape.near else 1):
        level = .539 + .11 * index
        rbox(shape, "wood", (-.9, level, -.205), (.9, level + (.096 if shape.near else .313), -.163), .008, 1)
    return sheet((1.8, .87, .48), {"seat": [0, .47, 0]}, False,
                 colors={"wood": {"amsterdam": "#976b47", "berlin": "#637360", "almagro": "#b18d61"}[city]})


def bin_model(shape, city):
    lathe(shape, "iron", [(.166, 0), (.207, .1), (.228, .738)], seg(shape, 12, 6))
    lathe(shape, "metal-dark", [(.231, .738), (.235, .789), (.167, .837)], seg(shape, 12, 6))
    if shape.near:
        cylinder(shape, "dark", (0, .837, 0), .125, .003, 12)
        for index in range(12):
            angle = index * math.pi / 6
            tube(shape, "iron", [(radius * math.cos(angle), level, radius * math.sin(angle))
                                 for radius, level in ((.21, .11), (.225, .71))], .009, 5)
    return sheet((.47, .84, .47), {}, False, colors={"iron": {"amsterdam": "#34493c", "berlin": "#e85d1a", "almagro": "#476551"}[city]})


def rack(shape):
    path = [(0, 0, -.38), (0, .67, -.38), (0, .75, -.35), (0, .78, -.27), (0, .78, .27), (0, .75, .35), (0, .67, .38), (0, 0, .38)]
    tube(shape, "steel", path if shape.near else [path[index] for index in (0, 2, 5, 7)], .025, seg(shape, 8, 4))
    if shape.near:
        for side in (-1, 1):
            cylinder(shape, "steel", (0, 0, side * .38), .06, .016, 10)
    return sheet((.12, .805, .88), {}, False)


def signal(shape, red):
    cylinder(shape, "iron", (0, 0, 0), .048, 3.42, seg(shape, 8, 4))
    rbox(shape, "dark", (-.137, 2.76, 0), (.137, 3.576, .207), .042)
    for index, part in enumerate(("go" if not red else "muted", "muted", "stop" if red else "muted")):
        level = 2.91 + index * .25
        cylinder(shape, part, (0, level, .206), .092, .019, seg(shape, 12, 5), "z")
        if shape.near:
            for step in range(6):
                def visor(angle, depth):
                    return (.11 * math.cos(angle), level + .11 * math.sin(angle), depth)
                start, end = step * math.pi / 6, (step + 1) * math.pi / 6
                shape.add("dark", [visor(start, .207), visor(end, .207), visor(end, .335), visor(start, .335)])
    return sheet((.274, 3.576, .67), {}, False)


def cantilever(shape, phase):
    cylinder(shape, "iron", (0, 0, 0), .053, 2.45, seg(shape, 9, 4))
    cylinder(shape, "iron", (0, 2.422, -.42), .044, .44, seg(shape, 9, 4), "z")
    rbox(shape, "dark", (-.11, 2.02, -.54), (.11, 2.7, -.3), .034)
    if shape.near:
        lathe(shape, "iron", [(.091, 0), (.081, .1), (.061, .31)], 9)
        cylinder(shape, "steel", (0, 2.45, 0), .057, .013, 8)
    for sign in (-1, 1):
        for index, name in enumerate(("go", "amber", "stop")):
            level = 2.2 + index * .18
            start = .11 if sign == 1 else -.135
            cylinder(shape, name if name == phase else "muted", (start, level, -.42), .068, .025, seg(shape, 12, 4), "x")
            if shape.near:
                for step in range(6):
                    def rim(angle, depth):
                        return (sign * depth, level + .081 * math.sin(angle), -.42 + .081 * math.cos(angle))
                    a, b = step * math.pi / 6, (step + 1) * math.pi / 6
                    shape.add("dark", [rim(a, .11), rim(b, .11), rim(b, .177), rim(a, .177)])
    return sheet((.354, 2.7, 1.08), {}, False)


def rail(shape, fence):
    height = 1.2 if fence else .96
    for level in (.23, height - .058):
        cylinder(shape, "iron", (-.5, level, 0), .026, 1, seg(shape, 7, 4), "x")
    count = (6 if fence else 4) if shape.near else 1
    for index in range(count):
        centre = (index + .5) / count - .5
        cylinder(shape, "iron", (centre, 0 if index == 0 else .22, 0), .032 if index == 0 else .012,
                 height if index == 0 else height - .26, seg(shape, 6, 4))
        if shape.near and fence:
            lathe(shape, "iron", [(.015, height - .06), (.031, height - .04), (.004, height)], 5, (centre, 0, 0))
    return sheet((1, height, .064), {}, False)


def shelter(shape):
    for side in (-1, 1):
        centre = side * .845
        box(shape, "iron", (centre - .022, 0, -.363), (centre + .022, 1.59, -.311))
        if shape.near:
            tube(shape, "iron", [(centre, 1.25, -.337), (centre, 1.55, .28), (centre, 1.595, .32)], .024)
            box(shape, "iron", (centre - .055, 0, -.39), (centre + .055, .049, -.29))
    box(shape, "glass", (-.823, .115, -.35), (.823, 1.54, -.337))
    rbox(shape, "iron", (-1, 1.555, -.46), (1, 1.615, .5), .017)
    for side in (-1, 1):
        shape.add("accent", [(-1, 1.615, .48 * side + .02), (1, 1.615, .48 * side + .02),
                             (1, 1.75, -.12), (-1, 1.75, -.12)])
        cylinder(shape, "iron", (side * .46, 0, -.2), .02, .25, seg(shape, 8, 4))
        box(shape, "iron", (side * .55 - .015, 1.65, -.135), (side * .55 + .015, 1.9, -.105))
    box(shape, "wood", (-.646, .245, -.325), (.646, .287, -.074))
    box(shape, "wood", (-.646, .39, -.323), (.646, .475, -.302))
    box(shape, "dark", (-.74, 1.852, -.152), (.74, 2.132, -.088))
    if shape.near:
        box(shape, "accent", (-1, 1.544, .466), (1, 1.657, .5))
        box(shape, "lampshade", (-.68, 1.546, .12), (.68, 1.555, .174))
        for level in (.85, .89, 1.35):
            box(shape, "paper", (-.815, level, -.336), (.815, level + .012, -.331))
        box(shape, "accent", (-.81, 0, -.285), (-.68, .74, -.12))
        box(shape, "screen", (-.799, .49, -.12), (-.69, .65, -.111))
    return sheet((2, 2.132, 1), {}, False)


def kiosk(shape):
    rbox(shape, "iron", (-1.5, 0, -.775), (1.5, .92, .775), .017)
    rbox(shape, "stone", (-1.55, .92, -.825), (1.55, 1, .825), .017)
    box(shape, "glass", (-1.35, 1, -.675), (1.35, 1.52, .675))
    for centre in (-1.34, -.52, .52, 1.34):
        box(shape, "iron", (centre - .025, 1, .656), (centre + .025, 1.52, .692))
    rbox(shape, "accent", (-1.575, 1.52, -.85), (1.575, 1.76, .85), .04)
    box(shape, "lampshade", (-1.05, 1.57, .85), (1.05, 1.69, .89))
    return sheet((3.15, 1.76, 1.78), {}, False)


def planter(shape):
    plant(shape)
    rbox(shape, "stone", (-.34, 0, -.34), (.34, .32, .34), .035)
    box(shape, "soil", (-.296, .32, -.296), (.296, .33, .296))
    return sheet((.8, 1.1, .8), {}, False)


BUILDERS = {"bike-rack": rack, "red-signal": lambda shape: signal(shape, True), "green-signal": lambda shape: signal(shape, False),
            "fence": lambda shape: rail(shape, True), "railing": lambda shape: rail(shape, False),
            "shelter": shelter, "kiosk": kiosk, "planter": planter}
for color, phase in (("red", "stop"), ("amber", "amber"), ("green", "go")):
    BUILDERS["signal-" + color] = lambda shape, phase=phase: cantilever(shape, phase)
for city in ("amsterdam", "berlin", "almagro"):
    for name, builder in (("lamp", lamp), ("bin", bin_model), ("bollard", bollard), ("bench", bench)):
        BUILDERS[city + "-" + name] = lambda shape, builder=builder, city=city: builder(shape, city)
