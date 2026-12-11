# The wet rooms of the interior kit: bathroom and kitchen fixtures in real metres (kit_mesh.py's frame: feet at y = 0,
# the fixture's back against the wall at z = -depth / 2, its front toward +z). Each builder draws into a Shape and
# returns the fixture's sheet: its footprint [width, height, depth], whether it stands against a wall, and its contact
# points (where a person stands to use it, the tap, the handle, the seat) in the same frame.
from kit_mesh import bar_handle, box, cylinder, knob, lathe, panel, rbox, tube


def seg(s, near, far):
    return near if s.near else far


def sheet(size, contacts, wall=True, **extra):
    return {"size": [round(v, 3) for v in size], "wall": wall, "contacts": contacts, **extra}


def toilet(s):
    rbox(s, "porcelain", (-.18, .36, -.35), (.18, .78, -.17), .03)
    lathe(s, "porcelain", [(.11, 0), (.12, .1), (.15, .26), (.19, .38), (.19, .4)], seg(s, 18, 6), (0, 0, .04), scale_xz=(1, 1.32))
    lathe(s, "seat", [(.195, .4), (.2, .42), (.15, .425)], seg(s, 18, 6), (0, 0, .04), cap_bottom=False, scale_xz=(1, 1.3))
    if s.near:
        lathe(s, "water", [(.13, .405)], 14, (0, 0, .05), cap_top=False, cap_bottom=True, scale_xz=(1, 1.25))
        rbox(s, "seat", (-.17, .43, -.17), (.17, .79, -.145), .02)
        cylinder(s, "chrome", (0, .78, -.26), .03, .01, 10)
    return sheet((.4, .79, .7), {"seat": [0, .42, .06], "stand": [0, 0, .62], "use": [0, 0, .62]})


def bidet(s):
    lathe(s, "porcelain", [(.11, 0), (.12, .1), (.16, .3), (.18, .38), (.18, .4)], seg(s, 18, 6), (0, 0, -.02), scale_xz=(1, 1.4))
    if s.near:
        lathe(s, "water", [(.13, .395)], 14, (0, 0, -.02), cap_top=False, scale_xz=(1, 1.3))
        tube(s, "chrome", [(0, .4, -.24), (0, .47, -.24), (0, .47, -.17)], .012, 8)
    return sheet((.38, .48, .56), {"stand": [0, 0, .5], "use": [0, 0, .5]})


def basin(s):
    rbox(s, "carcass", (-.3, .16, -.23), (.3, .8, .2), .01)
    for x0, x1 in ((-.29, -.005), (.005, .29)):
        panel(s, "door", (x0, .18, .2), (x1, .78, .22))
        bar_handle(s, "chrome", ((x0 + x1) / 2 + (.11 if x0 < 0 else -.11), .66, .22), .12, vertical=True)
    box(s, "plinth", (-.28, 0, -.2), (.28, .16, .16))
    rbox(s, "porcelain", (-.31, .8, -.24), (.31, .86, .23), .015)
    lathe(s, "water", [(.18, .861)], seg(s, 16, 5), (0, 0, .0), cap_top=False, scale_xz=(1, .72))
    tube(s, "chrome", [(0, .86, -.19), (0, 1.0, -.19), (0, 1.0, -.08), (0, .96, -.06)], .013, seg(s, 8, 4))
    if s.near:
        knob(s, "chrome", (.07, .9, -.2), .016)
    # The mirror over it, and a glass shelf with a cup.
    rbox(s, "mirror-frame", (-.29, 1.08, -.245), (.29, 1.82, -.225), .008)
    box(s, "mirror", (-.27, 1.1, -.225), (.27, 1.8, -.22))
    if s.near:
        box(s, "glass", (-.22, 1.0, -.24), (.22, 1.012, -.13))
        lathe(s, "cup", [(.025, 1.012), (.03, 1.1)], 8, (.12, 0, -.18), cap_top=False)
    return sheet((.62, 1.82, .48), {"tap": [0, .96, -.06], "stand": [0, 0, .62], "use": [0, 0, .62]})


def basin_water(s):
    cylinder(s, "running-water", (0, .87, -.055), .007, .08, 6)
    return sheet((.02, .1, .02), {}, wall=False, moving=True)


def bathtub(s):
    w, d, h = 1.7, .75, .56
    rbox(s, "panel", (-w / 2, 0, -d / 2), (w / 2, h - .04, d / 2), .01)
    for lo, hi in (((-w / 2, h - .04, -d / 2), (w / 2, h, -d / 2 + .07)), ((-w / 2, h - .04, d / 2 - .07), (w / 2, h, d / 2)),
                   ((-w / 2, h - .04, -d / 2), (-w / 2 + .1, h, d / 2)), ((w / 2 - .1, h - .04, -d / 2), (w / 2, h, d / 2))):
        rbox(s, "porcelain", lo, hi, .02)
    rbox(s, "inner", (-w / 2 + .1, .2, -d / 2 + .07), (w / 2 - .1, h - .039, d / 2 - .07), .06, skip=("top",))
    if s.near:
        tube(s, "chrome", [(-.78, h, -.25), (-.78, h + .16, -.25), (-.68, h + .16, -.25), (-.66, h + .12, -.25)], .013, 8)
        for dx in (-.83, -.73):
            knob(s, "chrome", (dx, h + .1, -.3), .02)
        # The hand shower on its rail, and the hose down to the mixer.
        tube(s, "chrome", [(-.8, 1.0, -.37), (-.8, 1.85, -.37)], .01, 6)
        tube(s, "chrome", [(-.8, 1.6, -.36), (-.8, 1.6, -.3), (-.8, 1.68, -.26)], .016, 8)
    # The glass screen at the shower end, hinged to the wall: a chrome frame round a pale pane.
    x0, x1, z = -w / 2 + .02, -w / 2 + .72, d / 2 - .04
    for lo, hi in (((x0, h, z - .012), (x1, h + .02, z + .012)), ((x0, h, z - .012), (x0 + .02, h + 1.38, z + .012)), ((x1 - .015, h, z - .012), (x1, h + 1.38, z + .012)),
                   ((x0, h + 1.36, z - .012), (x1, h + 1.38, z + .012))):
        box(s, "chrome", lo, hi)
    return sheet((w, 1.95, d), {"tap": [-.66, h + .12, -.25], "stand": [0, 0, d / 2 + .45], "use": [-.3, 0, d / 2 + .4]})


def bath_water(s):
    cylinder(s, "running-water", (-.66, .3, -.25), .01, .37, 6)
    return sheet((.02, .4, .02), {}, wall=False, moving=True)


def shower(s):
    w = .9
    rbox(s, "porcelain", (-w / 2, 0, -w / 2), (w / 2, .07, w / 2), .02)
    if s.near:
        lathe(s, "chrome", [(.04, .071)], 10, (0, 0, 0), cap_top=False)
        tube(s, "chrome", [(.2, 1.0, -w / 2 + .02), (.2, 2.05, -w / 2 + .02), (.2, 2.05, -w / 2 + .24)], .012, 6)
        lathe(s, "chrome", [(.002, 2.0), (.1, 2.02), (.1, 2.035)], 12, (.2, 0, -w / 2 + .26))
        knob(s, "chrome", (.2, 1.1, -w / 2), .025)
    for lo, hi in (((-w / 2, .07, w / 2 - .012), (w / 2, .1, w / 2)), ((w / 2 - .012, .07, -w / 2), (w / 2, .1, w / 2))):
        box(s, "chrome", lo, hi)
    for lo, hi in (((-w / 2, 1.98, w / 2 - .015), (w / 2, 2.0, w / 2 + .005)), ((w / 2 - .015, 1.98, -w / 2), (w / 2 + .005, 2.0, w / 2)),
                   ((w / 2 - .02, .07, w / 2 - .02), (w / 2 + .005, 2.0, w / 2 + .005))):
        box(s, "chrome", lo, hi)
    return sheet((w, 2.06, w), {"tap": [.2, 1.1, -w / 2 + .03], "stand": [0, 0, 0], "use": [-.15, 0, w / 2 + .35]})


def towel_rail(s):
    for x in (-.24, .24):
        tube(s, "rail", [(x, .3, -.02), (x, 1.4, -.02)], .015, seg(s, 8, 4))
    for i in range(seg(s, 9, 3)):
        y = .36 + i * (1.0 / (seg(s, 9, 3) - 1))
        tube(s, "rail", [(-.24, y, -.02), (.24, y, -.02)], .009, seg(s, 6, 4), closed_ends=False)
    rbox(s, "towel", (-.2, .92, -.06), (.2, 1.32, .02), .02)
    return sheet((.5, 1.42, .1), {"towel": [0, 1.3, .02]})


def _base_carcass(s, w, doors=1, drawer=True):
    box(s, "plinth", (-w / 2 + .01, 0, -.29), (w / 2 - .01, .1, .23))
    rbox(s, "carcass", (-w / 2 + .002, .1, -.3), (w / 2 - .002, .86, .27), .004, 1)
    top = .7 if drawer else .84
    step = (w - .006) / doors
    for i in range(doors):
        x0 = -w / 2 + .003 + i * step
        panel(s, "door", (x0, .11, .27), (x0 + step - .004, top, .29))
        hx = x0 + step - .06 if (i % 2 == 0 and doors > 1) or doors == 1 else x0 + .06
        if doors > 1 and i == 1:
            hx = x0 + .06
        bar_handle(s, "handle", (hx, top - .1, .29), .14, vertical=True)
    if drawer:
        panel(s, "door", (-w / 2 + .003, .715, .27), (w / 2 - .003, .845, .29))
        bar_handle(s, "handle", (0, .78, .29), .22)


def base_60(s):
    _base_carcass(s, .6)
    box(s, "worktop", (-.3, .86, -.3), (.3, .9, .31))
    return sheet((.6, .9, .62), {"stand": [0, 0, .62]}, module=True)


def sink_60(s):
    _base_carcass(s, .6, doors=2, drawer=False)
    for lo, hi in (((-.3, .86, -.3), (.3, .9, -.2)), ((-.3, .86, .22), (.3, .9, .31)),
                   ((-.3, .86, -.2), (-.24, .9, .22)), ((.24, .86, -.2), (.3, .9, .22))):
        box(s, "worktop", lo, hi)
    rbox(s, "steel", (-.24, .7, -.2), (.24, .9, .22), .03, skip=("top",))
    if s.near:
        for lo, hi in (((-.25, .9, -.21), (.25, .906, -.19)), ((-.25, .9, .21), (.25, .906, .23)),
                       ((-.25, .9, -.21), (-.23, .906, .23)), ((.23, .9, -.21), (.25, .906, .23))):
            box(s, "steel", lo, hi)
        cylinder(s, "dark", (0, .705, .01), .025, .004, 10)
    tube(s, "chrome", [(0, .9, -.24), (0, 1.16, -.24), (0, 1.18, -.18), (0, 1.12, -.08)], .014, seg(s, 8, 4))
    if s.near:
        tube(s, "chrome", [(.06, .9, -.24), (.06, .98, -.24), (.06, .98, -.17)], .01, 6)
    return sheet((.6, 1.18, .62), {"tap": [0, 1.12, -.08], "stand": [0, 0, .62], "use": [0, 0, .62]}, module=True)


def sink_water(s):
    cylinder(s, "running-water", (0, .72, -.08), .008, .39, 6)
    return sheet((.02, .4, .02), {}, wall=False, moving=True)


def cooker_60(s):
    w = .6
    box(s, "plinth", (-w / 2 + .01, 0, -.28), (w / 2 - .01, .08, .24))
    rbox(s, "enamel", (-w / 2 + .002, .08, -.3), (w / 2 - .002, .88, .28), .006, 1)
    rbox(s, "hob", (-w / 2, .88, -.3), (w / 2, .9, .3), .006, 1)
    for dx, dz, r in ((-.14, -.12, .085), (.14, -.12, .065), (-.14, .13, .065), (.14, .13, .085)):
        lathe(s, "burner", [(r, .9005)], seg(s, 18, 6), (dx, 0, dz), cap_top=False)
        if s.near:
            lathe(s, "hob", [(r * .55, .901)], 14, (dx, 0, dz), cap_top=False)
    # The oven door with its window and bar handle, the drawer under it and the knobs over it.
    panel(s, "oven-door", (-w / 2 + .02, .2, .28), (w / 2 - .02, .74, .305), inset=.004)
    box(s, "oven-glass", (-.2, .32, .305), (.2, .62, .309))
    bar_handle(s, "handle", (0, .7, .305), .42)
    panel(s, "enamel", (-w / 2 + .02, .09, .28), (w / 2 - .02, .19, .3))
    box(s, "panel", (-w / 2 + .01, .77, .28), (w / 2 - .01, .87, .29))
    if s.near:
        for i in range(5):
            knob(s, "handle", (-.22 + i * .11, .82, .29), .017)
    return sheet((w, .9, .62), {"stove": [0, .92, 0], "knob": [0, .82, .31], "stand": [0, 0, .62], "use": [0, 0, .62]}, module=True)


def cooker_glow(s):
    for dx, dz, r in ((-.14, -.12, .085), (.14, -.12, .065), (-.14, .13, .065), (.14, .13, .085)):
        lathe(s, "glow", [(r, .9025), (r * .62, .9025)], seg(s, 18, 6), (dx, 0, dz), cap_top=False, cap_bottom=False)
    box(s, "oven-light", (-.2, .32, .309), (.2, .62, .311))
    return sheet((.6, .91, .62), {}, wall=False, moving=True)


def hood_60(s):
    rbox(s, "steel", (-.3, 1.55, -.3), (.3, 1.62, .2), .01)
    for i in range(4):
        y0 = 1.62 + i * .02
        inset = .03 + i * .035
        box(s, "steel", (-.3 + inset, y0, -.3), (.3 - inset, y0 + .02, .2 - inset))
    rbox(s, "steel", (-.13, 1.7, -.3), (.13, 2.3, -.08), .004)
    if s.near:
        box(s, "dark", (-.25, 1.549, -.25), (.25, 1.551, .15))
    return sheet((.6, 2.3, .5), {})


def wall_60(s):
    rbox(s, "carcass", (-.298, 1.45, -.3), (.298, 2.15, .02), .004, 1)
    panel(s, "door", (-.297, 1.455, .02), (.297, 2.145, .04))
    bar_handle(s, "handle", (0, 1.5, .04), .16)
    return sheet((.6, 2.15, .34), {}, module=True)


def fridge(s):
    w, h = .6, 1.86
    rbox(s, "enamel", (-w / 2, .03, -.33), (w / 2, h, -.29), .01)
    for x0, x1 in ((-w / 2, -w / 2 + .03), (w / 2 - .03, w / 2)):
        rbox(s, "enamel", (x0, .03, -.33), (x1, h, .28), .008)
    rbox(s, "enamel", (-w / 2, h - .03, -.33), (w / 2, h, .28), .008)
    rbox(s, "enamel", (-w / 2, .03, -.33), (w / 2, .64, .28), .008)
    box(s, "plinth", (-w / 2 + .02, 0, -.3), (w / 2 - .02, .03, .25))
    box(s, "inside", (-w / 2 + .03, .64, -.29), (w / 2 - .03, h - .03, -.285))
    if s.near:
        for y in (.95, 1.25, 1.55):
            box(s, "glass", (-w / 2 + .03, y, -.29), (w / 2 - .03, y + .008, .24))
        for x, y, r, hh, part in ((-.16, .65, .035, .26, "bottle"), (-.07, .65, .035, .22, "bottle"), (.1, .959, .05, .16, "carton"),
                                  (-.12, 1.259, .06, .07, "jar"), (.08, 1.259, .05, .12, "jar")):
            lathe(s, part, [(r, y), (r, y + hh * .8), (r * .4, y + hh)], 8, (x, 0, -.05))
    panel(s, "door", (-w / 2, .04, .28), (w / 2, .63, .32), inset=.005)
    bar_handle(s, "handle", (0, .56, .32), .3)
    return sheet((w, h, .66), {"handle": [-.25, 1.1, .36], "stand": [0, 0, .78], "use": [0, 0, .78]},
                 hinge=[w / 2, .64, .28])


def fridge_door(s, angle_open=False):
    # The upper door in its hinge's frame: the hinge at the origin, the door closed along -x.
    w, h = .6, 1.22
    panel(s, "door", (-w, 0, 0), (0, h, .045), inset=.005)
    bar_handle(s, "handle", (-w + .05, .46, .045), .36, vertical=True)
    if s.near:
        rbox(s, "inside", (-w + .03, .04, -.035), (-.03, h - .04, 0), .01)
        for y in (.12, .5, .86):
            box(s, "door-shelf", (-w + .05, y, -.09), (-.05, y + .08, -.035))
        for i, part in enumerate(("bottle", "carton", "bottle")):
            lathe(s, part, [(.03, .2), (.03, .36), (.012, .42)], 8, (-w + .14 + i * .14, 0, -.065))
    return sheet((w, h, .05), {}, wall=False, moving=True)


def kettle(s):
    lathe(s, "steel", [(.075, 0), (.085, .02), (.09, .12), (.07, .19), (.035, .2), (0, .205)], seg(s, 14, 6))
    box(s, "dark", (-.06, -.0, -.06), (.06, .012, .06))
    if s.near:
        tube(s, "dark", [(-.05, .16, 0), (-.13, .2, 0), (-.14, .12, 0), (-.09, .04, 0)], .012, 6)
        tube(s, "steel", [(.08, .07, 0), (.13, .13, 0), (.15, .17, 0)], .012, 6)
    return sheet((.3, .21, .2), {"handle": [-.13, .16, 0]}, wall=False)


def plates(s):
    for i in range(seg(s, 4, 1)):
        y = i * .018
        lathe(s, "plate", [(.06, y), (.1, y + .005), (.125, y + .018)], seg(s, 18, 6), cap_top=True)
    if s.near:
        for dx in (-.19, .19):
            lathe(s, "plate", [(.035, 0), (.042, .09)], 10, (dx, 0, .02), cap_top=False)
    return sheet((.5, .1, .26), {}, wall=False)


BUILDERS = {
    "toilet": toilet, "bidet": bidet, "basin": basin, "basin-water": basin_water, "bathtub": bathtub, "bath-water": bath_water,
    "shower": shower, "towel-rail": towel_rail, "base-60": base_60, "sink-60": sink_60, "sink-water": sink_water,
    "cooker-60": cooker_60, "cooker-glow": cooker_glow, "hood-60": hood_60, "wall-60": wall_60, "fridge": fridge,
    "fridge-door": fridge_door, "kettle": kettle, "plates": plates,
}
