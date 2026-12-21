from kit_mesh import box, cylinder, lathe, panel, rbox, tube
from kit_wet import sheet


def tv_unit(s):
    rbox(s, "wood", (-.7, .093, -.2), (.7, .43, .2), .016, 3)
    rbox(s, "wood-dark", (-.7, .43, -.2), (.7, .45, .2), .006)
    for x in (-.69, .26):
        panel(s, "door", (x, .11, .185), (x + .43, .41, .201))
        if s.near:
            for i in range(12):
                xx = x + .012 + .034 * i
                box(s, "grain", (xx, .121, .201), (xx + .012, .398, .21))
    for x in (-.61, .61):
        for z in (-.13, .13):
            lathe(s, "wood-dark", [(.021, 0), (.033, .1)], 8 if s.near else 4, (x, 0, z))
    box(s, "dark", (-.24, .12, .2), (.24, .397, .202))
    if s.near:
        box(s, "wood-dark", (-.24, .247, .201), (.24, .266, .212))
        box(s, "metal-dark", (-.2, .14, .202), (.2, .2, .214))
        for x in (-.14, -.11, -.08):
            cylinder(s, "chrome", (x, .17, .214), .008, .004, 10, "z")
    rbox(s, "dark", (-.56, .576, -.06), (.56, 1.22, -.02), .012, 3)
    box(s, "screen", (-.544, .594, -.02), (.544, 1.206, -.018))
    for x in (-.36, .36):
        tube(s, "metal-dark", [(x, .457, -.141), (x, .59, -.04), (x, .457, .102)], .009, 8 if s.near else 4)
    if s.near:
        box(s, "chrome", (-.53, .577, -.02), (.53, .582, -.018))
        cylinder(s, "go", (.49, .587, -.02), .002, .003, 8, "z")
    return sheet((1.4, 1.22, .4), {"screen": [0, .9, -.01], "shelf": [0, .45, .025]},
                 display=[1.088, .612, -.018], colors={"door": "#bc8e65"})


def game_console(s):
    rbox(s, "dark", (-.145, .004, -.1), (.145, .03, .1), .007, 3)
    rbox(s, "fabric", (-.14, .03, -.097), (.14, .038, .097), .003)
    rbox(s, "metal-dark", (-.145, .038, -.1), (.145, .065, .1), .008, 3)
    box(s, "keys", (-.121, .047, .1), (.008, .051, .101))
    if s.near:
        for i in range(22):
            x = .019 + i * .005
            box(s, "dark", (x, .065, -.062), (x + .0025, .0655, .062))
        for x in (-.115, .115):
            for z in (-.07, .07):
                cylinder(s, "keys", (x, 0, z), .012, .005, 8)
        for x in (.064, .088):
            box(s, "keys", (x, .013, .1), (x + .016, .02, .101))
        cylinder(s, "go", (.123, .05, .1), .004, .002, 12, "z")
    return sheet((.29, .066, .204), {"power": [.123, .05, .102]}, wall=False)


def controller(s):
    rbox(s, "enamel", (-.065, .035, -.016), (.065, .088, .013), .013, 4)
    for side in (-1, 1):
        x = side * .049
        tube(s, "enamel", [(x * 1.23, .008, -.005), (x * 1.15, .034, 0), (x, .067, 0)],
             .018, 14 if s.near else 5)
        if s.near:
            rbox(s, "keys", (x - .013, .084, -.015), (x + .013, .093, .001), .004)
            cylinder(s, "fabric", (x * .52, .043, .012), .011, .004, 14, "z")
            cylinder(s, "dark", (x * .52, .043, .015), .008, .007, 14, "z")
    if s.near:
        for dx, dy, part in [(0, .009, "accent"), (.009, 0, "book-a"), (-.009, 0, "book-d"), (0, -.009, "book-c")]:
            cylinder(s, part, (.048 + dx, .065 + dy, .016), .004, .005, 12, "z")
        for w, h in [(.012, .004), (.004, .012)]:
            box(s, "keys", (-.048 - w, .065 - h, .016), (-.048 + w, .065 + h, .021))
        rbox(s, "metal-dark", (-.017, .059, .013), (.017, .08, .015), .001)
    return sheet((.16, .093, .048), {"left": [-.056, .031, 0], "right": [.056, .031, 0]}, wall=False)


def phone(s):
    rbox(s, "steel", (-.037, 0, -.004), (.037, .151, .004), .004, 4)
    rbox(s, "dark", (-.036, .001, .003), (.036, .15, .005), .001, 3)
    box(s, "screen", (-.033, .009, .005), (.033, .141, .0055))
    if s.near:
        rbox(s, "keys", (-.031, .118, -.006), (-.013, .145, -.004), .001)
        for y in (.125, .138):
            cylinder(s, "screen", (-.022, y, -.007), .0055, .001, 14, "z")
            cylinder(s, "glass", (-.023, y + .001, -.0075), .0014, .0005, 10, "z")
        box(s, "chrome", (-.008, .144, .005), (.008, .145, .0055))
        box(s, "dark", (.037, .079, -.002), (.038, .1, .002))
    return sheet((.076, .151, .015), {"grip": [0, .053, 0], "screen": [0, .075, .0055]},
                 display=[.066, .132, .0055], wall=False)


BUILDERS = {"tv-unit": tv_unit, "game-console": game_console, "game-controller": controller, "phone": phone}
