from kit_mesh import bar_handle, box, cylinder, lathe, panel, rbox, tube
from kit_wet import seg, sheet


def counter(shape):
    box(shape, "wood-dark", (-.93, 0, -.33), (.93, .12, .33))
    rbox(shape, "wood", (-.96, .1, -.36), (.96, .92, .36), .018)
    rbox(shape, "marble", (-1, .92, -.41), (1, 1, .41), .016)
    if shape.near:
        for index in range(24):
            left = -.948 + index * .079
            rbox(shape, "wood", (left, .12, .36), (left + .073, .9, .38), .005, 1)
        for level in (.12, .87):
            box(shape, "brass", (-.955, level, .38), (.955, level + .018, .387))
        for index in range(4):
            left = -.945 + index * .475
            box(shape, "wood-dark", (left, .14, -.37), (left + .46, .88, -.36))
            box(shape, "brass", (left + .17, .77, -.39), (left + .29, .79, -.37))
    return sheet((2, 1, .82), {}, False)


def cup(shape):
    lathe(shape, "porcelain", [(.031, 0), (.035, .012), (.045, .088), (.04, .09), (.036, .064)],
          seg(shape, 12, 5), cap_top=False)
    if shape.near:
        tube(shape, "porcelain", [(.037, .025, 0), (.061, .031, 0), (.067, .055, 0), (.059, .071, 0), (.04, .07, 0)], .006)
        cylinder(shape, "wood-dark", (0, .062, 0), .036, .002, 10)
    return sheet((.15, .09, .09), {}, False)


def espresso(shape):
    rbox(shape, "dark", (-.42, 0, -.24), (.42, .075, .245), .022)
    rbox(shape, "steel", (-.425, .06, -.25), (.425, .48, -.04), .032)
    rbox(shape, "enamel", (-.43, .315, -.23), (.43, .49, .19), .034, 3)
    rbox(shape, "metal-dark", (-.406, .49, -.21), (.406, .51, .16), .008)
    for side in (-1, 1):
        centre = .18 * side
        cylinder(shape, "chrome", (centre, .24, .085), .062, .08, seg(shape, 10, 4))
        if shape.near:
            cylinder(shape, "dark", (centre, .231, .085), .056, .016, 10)
            cylinder(shape, "chrome", (centre, .205, .085), .014, .03, 8)
            tube(shape, "dark", [(centre, .26, .12), (centre + .05 * side, .27, .267)], .016, 8)
            tube(shape, "chrome", [(.37 * side, .325, .095), (.39 * side, .25, .1), (.39 * side, .101, .19)], .009)
            for index in range(4):
                cylinder(shape, "metal-dark", (centre + (index - 1.5) * .045, .405, .186), .017, .012, 8, "z")
            for offset in (-.06, .06):
                lathe(shape, "porcelain", [(.05, .51), (.043, .575), (.03, .585)], 10, (centre + offset, 0, 0))
    if shape.near:
        cylinder(shape, "brass", (0, .403, .186), .055, .013, 16, "z")
        cylinder(shape, "porcelain", (0, .403, .198), .045, .004, 16, "z")
        tube(shape, "dark", [(0, .403, .204), (.023, .428, .204)], .003)
        for index in range(21):
            centre = (index - 10) * .037
            box(shape, "chrome", (centre - .011, .075, -.04), (centre + .011, .082, .22))
    return sheet((.86, .585, .56), {}, False, colors={"enamel": "#ad3930"})


def grinder(shape):
    rbox(shape, "dark", (-.11, 0, -.11), (.11, .04, .11), .017)
    lathe(shape, "metal-dark", [(.09, .04), (.065, .18), (.098, .23), (.098, .32)], seg(shape, 14, 6))
    lathe(shape, "wood-dark", [(.045, .32), (.105, .39), (.105, .5)], seg(shape, 14, 6))
    cylinder(shape, "dark", (0, .5, 0), .108, .02, seg(shape, 14, 6))
    if shape.near:
        cylinder(shape, "chrome", (0, .25, .07), .035, .045, 10, "z")
        cylinder(shape, "brass", (0, .32, 0), .085, .014, 12)
    return sheet((.22, .52, .23), {}, False)


def pastry(shape):
    rbox(shape, "wood-dark", (-.475, 0, -.26), (.475, .06, .26), .009)
    for side in (-1, 1):
        centre = .46 * side
        tube(shape, "brass", [(centre, .054, -.24), (centre, .35, -.24), (centre, .35, .18),
                              (centre, .29, .24), (centre, .054, .24)], .009, seg(shape, 6, 4))
    box(shape, "glass", (-.47, .346, -.25), (.47, .36, .19))
    for level in (.067, .2):
        box(shape, "steel", (-.45, level, -.23), (.45, level + .01, .235))
        if shape.near:
            for index in range(5):
                centre = (index - 2) * .175
                lathe(shape, "bread", [(.076, .01), (.08, .045), (.064, .075), (.03, .09)], 9,
                      (centre, level, .035), scale_xz=(1, 1.85))
                for offset in (-.04, .03):
                    tube(shape, "cup", [(centre - .035, level + .083, offset), (centre, level + .092, offset + .023),
                                        (centre + .035, level + .084, offset + .05)], .004, 4)
    return sheet((.95, .36, .52), {}, False)


def oven(shape):
    rbox(shape, "steel", (-.55, .1, -.45), (.55, 1.5, .415), .025)
    box(shape, "metal-dark", (-.5, 0, -.4), (.5, .1, .4))
    for level in (.35, .85):
        rbox(shape, "oven-door", (-.52, level, .41), (.385, level + .46, .432), .008)
        box(shape, "oven-light", (-.47, level + .06, .432), (.335, level + .33, .434))
        if shape.near:
            bar_handle(shape, "chrome", (-.07, level + .4, .435), .71)
            for rise in (.11, .22):
                cylinder(shape, "dark", (.46, level + rise, .415), .04, .028, 12, "z")
                box(shape, "steel", (-.47, level + rise, .434), (.335, level + rise + .013, .436))
    return sheet((1.1, 1.5, .93), {})


def shelves(shape):
    for side in (-1, 1):
        centre = side * .73
        box(shape, "wood", (centre - .02, 0, -.21), (centre + .02, 1.75, .21))
    for row in range(5):
        level = .03 + .42 * row
        box(shape, "wood", (-.71, level, -.21), (.71, level + .036, .21))
        if row == 4:
            break
        count = 8 if shape.near else 1
        for index in range(count):
            centre = ((index + .5) / count - .5) * 1.4
            width = .65 / count
            height = .29 + .036 * ((row + index * 3) % 3)
            box(shape, "book-" + "abcd"[(index + row) % 4], (centre - width, level + .036, -.17),
                (centre + width, level + height, .17))
            if shape.near:
                box(shape, "paper", (centre - width * .7, level + .16, .17), (centre + width * .7, level + .22, .173))
    return sheet((1.5, 1.75, .42), {}, False)


def till(shape):
    rbox(shape, "metal-dark", (-.21, 0, -.17), (.21, .1, .17), .015)
    box(shape, "dark", (-.045, .1, -.07), (.045, .34, -.02))
    rbox(shape, "dark", (-.18, .19, -.11), (.18, .42, -.055), .016)
    box(shape, "screen", (-.166, .206, -.112), (.166, .404, -.11))
    if shape.near:
        box(shape, "chrome", (-.19, .02, .17), (.19, .076, .172))
        for row in range(3):
            for index in range(8):
                left = -.14 + .035 * index
                box(shape, "keys", (left, .1, .02 + row * .04), (left + .03, .116, .05 + row * .04))
    return sheet((.42, .42, .34), {}, False)


BUILDERS = {"counter": counter, "cup": cup, "espresso": espresso, "grinder": grinder, "pastry-case": pastry,
            "deck-oven": oven, "stock-shelves": shelves, "till": till}
