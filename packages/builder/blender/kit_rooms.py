# The dry rooms of the interior kit: living room, bedroom, office, cafe, stair parts and the cities' own pieces (a
# Berlin tiled stove, a Buenos Aires water heater), in kit_mesh.py's frame. Same sheets as kit_wet.py.
import math

from kit_mesh import bar_handle, box, cylinder, knob, lathe, panel, rbox, tube
from kit_wet import seg, sheet


def _legs(s, part, w, d, h, t=.04, inset=.05, taper=False):
    for sx in (-1, 1):
        for sz in (-1, 1):
            x, z = sx * (w / 2 - inset), sz * (d / 2 - inset)
            if taper and s.near:
                lathe(s, part, [(t * .45, 0), (t * .7, h)], 6, (x, 0, z))
            else:
                box(s, part, (x - t / 2, 0, z - t / 2), (x + t / 2, h, z + t / 2))


def sofa_seat(s):
    # One sitter's width of sofa (.8 m, stretched to the sofa's lanes): the frame, the seat cushion and the back cushion.
    box(s, "upholstery", (-.4, .1, -.43), (.4, .3, .4))
    rbox(s, "cushion", (-.395, .3, -.2), (.395, .44, .41), .05, 3)
    rbox(s, "upholstery", (-.4, .3, -.43), (.4, .5, -.25), .02)
    rbox(s, "back", (-.39, .4, -.42), (.39, .84, -.18), .07, 3)
    if s.near:
        for side in (-1, 1):
            tube(s, "upholstery", [(side * .394, .37, -.19), (side * .394, .37, .35),
                                   (side * .34, .37, .41), (0, .37, .41)], .004, 5)
            for level in (.55, .696):
                cylinder(s, "upholstery", (side * .165, level, -.183), .014, .009, 8, "z")
        for x in (-.34, .34):
            lathe(s, "wood", [(.022, 0), (.016, .1)], 6, (x, 0, .32))
            lathe(s, "wood", [(.022, 0), (.016, .1)], 6, (x, 0, -.36))
    return sheet((.8, .84, .86), {"seat": [0, .44, .1], "stand": [0, 0, .7]})


def sofa_arm(s):
    rbox(s, "upholstery", (-.08, .1, -.43), (.08, .62, .42), .06, 3)
    if s.near:
        rbox(s, "cushion", (-.07, .6, -.38), (.07, .64, .38), .03, 2)
    return sheet((.16, .64, .86), {"armrest": [0, .63, 0]})


def armchair(s):
    sofa_seat(s)
    for x in (-.48, .48):
        rbox(s, "upholstery", (x - .08, .1, -.43), (x + .08, .62, .42), .06, 3)
    return sheet((1.12, .84, .86), {"seat": [0, .44, .1], "armrest": [.48, .63, 0], "stand": [0, 0, .75]})


def coffee_table(s):
    rbox(s, "wood", (-.45, .38, -.25), (.45, .42, .25), .01, 2)
    _legs(s, "wood-dark", .86, .46, .38, .04)
    box(s, "wood", (-.4, .1, -.2), (.4, .12, .2))
    if s.near:
        box(s, "paper", (-.3, .42, -.08), (-.08, .432, .12))
        box(s, "book-b", (.1, .42, -.1), (.3, .45, .06))
    return sheet((.9, .45, .5), {}, wall=False)


def tv_unit(s):
    rbox(s, "carcass", (-.7, .08, -.2), (.7, .45, .2), .008)
    for x0 in (-.69, -.23, .23):
        panel(s, "door", (x0, .1, .2), (x0 + .455, .43, .215))
    box(s, "wood-dark", (-.66, 0, -.16), (.66, .08, .16))
    rbox(s, "dark", (-.56, .58, -.06), (.56, 1.22, -.02), .01)
    box(s, "screen", (-.54, .6, -.02), (.54, 1.2, -.018))
    box(s, "dark", (-.08, .45, -.1), (.08, .47, .02))
    box(s, "dark", (-.02, .47, -.05), (.02, .6, -.03))
    return sheet((1.4, 1.22, .4), {"screen": [0, .9, -.01]})


BOOKS = ("book-a", "book-b", "book-c", "book-d")


def bookcase(s):
    w, h, d = .8, 1.8, .32
    for x0 in (-w / 2, w / 2 - .02):
        box(s, "wood", (x0, 0, -d / 2), (x0 + .02, h, d / 2))
    box(s, "wood-dark", (-w / 2, 0, -d / 2), (w / 2, h, -d / 2 + .01))
    for i in range(6):
        y = .06 + i * (h - .08) / 5
        box(s, "wood", (-w / 2 + .02, y - .02, -d / 2), (w / 2 - .02, y, d / 2))
    if s.near:
        for i in range(5):
            y = .06 + i * (h - .08) / 5
            x = -w / 2 + .03
            k = i * 7
            while x < w / 2 - .06:
                t = .02 + (k * 37 % 5) * .006
                hh = .19 + (k * 53 % 7) * .012
                lean = (k % 11 == 5)
                if not lean:
                    box(s, BOOKS[k % 4], (x, y, -d / 2 + .03 + (k % 3) * .01), (x + t, y + hh, d / 2 - .05))
                x += t + .002 + (.05 if k % 9 == 8 else 0)
                k += 1
    else:
        for i in range(5):
            y = .06 + i * (h - .08) / 5
            box(s, BOOKS[i % 4], (-w / 2 + .03, y, -d / 2 + .04), (w / 2 - .03, y + .22, d / 2 - .06))
    return sheet((w, h, d), {})


def floor_lamp(s):
    lathe(s, "metal-dark", [(.14, 0), (.14, .02), (.03, .03)], seg(s, 14, 6))
    cylinder(s, "metal-dark", (0, .02, 0), .012, 1.36, seg(s, 6, 4))
    lathe(s, "lampshade", [(.2, 1.3), (.13, 1.58)], seg(s, 16, 6), cap_bottom=False, cap_top=False)
    return sheet((.4, 1.58, .4), {"switch": [0, 1.2, 0]}, wall=False)


def table_lamp(s):
    lathe(s, "ceramic", [(.06, 0), (.08, .06), (.07, .2), (.02, .24)], seg(s, 12, 5))
    lathe(s, "lampshade", [(.13, .22), (.09, .4)], seg(s, 14, 6), cap_bottom=False, cap_top=False)
    return sheet((.26, .4, .26), {}, wall=False)


def plant(s):
    lathe(s, "pot", [(.12, 0), (.16, .3), (.17, .32), (.16, .33), (.147, .33)], seg(s, 14, 6), cap_top=False)
    lathe(s, "soil", [(.155, .3)], seg(s, 12, 5), cap_top=False)
    leaves = 22 if s.near else 4
    for i in range(leaves):
        a = 2 * math.pi * i / leaves + (i % 3) * .3
        lean, length = .32 + (i % 4) * .078, .5 + (i * 13 % 5) * .07
        base = (0, .3, 0)
        mid = (math.cos(a) * length * .45 * lean, .3 + length * .94, math.sin(a) * length * .45 * lean)
        tip = (math.cos(a) * length * .9 * lean, .3 + length * (.85 - .25 * lean), math.sin(a) * length * .9 * lean)
        wx, wz = -math.sin(a) * .07, math.cos(a) * .07
        part = "leaf" if i % 2 else "leaf-light"
        s.add(part, [base, (mid[0] + wx, mid[1], mid[2] + wz), mid])
        s.add(part, [base, mid, (mid[0] - wx, mid[1], mid[2] - wz)])
        s.add(part, [mid, (mid[0] + wx, mid[1], mid[2] + wz), tip])
        s.add(part, [mid, tip, (mid[0] - wx, mid[1], mid[2] - wz)])
    return sheet((.8, 1.1, .8), {}, wall=False)


def bed(s):
    # A double at 1.6 m, stretched to the bed's width: the frame on legs, a padded headboard, the mattress, the duvet
    # turned down at its top and two pillows.
    w, d = 1.6, 2.1
    rbox(s, "bed-frame", (-w / 2 - .04, .12, -d / 2), (w / 2 + .04, .32, d / 2), .015)
    _legs(s, "wood-dark", w + .02, d - .04, .12, .06, .06)
    rbox(s, "headboard", (-w / 2 - .04, .2, -d / 2 - .02), (w / 2 + .04, 1.05, -d / 2 + .08), .04, 2)
    rbox(s, "mattress", (-w / 2 + .01, .32, -d / 2 + .1), (w / 2 - .01, .52, d / 2 - .02), .05, 2)
    rbox(s, "duvet", (-w / 2 - .02, .45, -d / 2 + .62), (w / 2 + .02, .6, d / 2 + .02), .06, 3)
    rbox(s, "sheet", (-w / 2 - .015, .5, -d / 2 + .5), (w / 2 + .015, .61, -d / 2 + .66), .05, 2)
    if s.near:
        for offset in range(-3, 4):
            centre = offset * .205
            tube(s, "sheet", [(centre, .6, -.35), (centre, .6, .99), (centre, .58, 1.046),
                              (centre, .54, 1.068)], .003, 5)
    for x in (-w / 4, w / 4):
        rbox(s, "pillow", (x - w / 4 + .05, .52, -d / 2 + .14), (x + w / 4 - .05, .66, -d / 2 + .5), .06, 3)
    return sheet((w + .08, 1.05, d + .02), {"pillow": [0, .62, -d / 2 + .3], "edge": [w / 2, .52, 0]})


def wardrobe(s):
    w, h, d = 1.0, 2.0, .6
    box(s, "plinth", (-w / 2 + .02, 0, -d / 2), (w / 2 - .02, .08, d / 2 - .03))
    rbox(s, "carcass", (-w / 2, .08, -d / 2), (w / 2, h - .06, d / 2 - .02), .006)
    rbox(s, "carcass", (-w / 2 - .02, h - .06, -d / 2), (w / 2 + .02, h, d / 2 + .01), .008)
    for x0, x1 in ((-w / 2 + .005, -.003), (.003, w / 2 - .005)):
        panel(s, "door", (x0, .1, d / 2 - .02), (x1, h - .08, d / 2))
    for x in (-.04, .04):
        bar_handle(s, "handle", (x, 1.05, d / 2), .3, vertical=True)
    return sheet((w + .04, h, d + .01), {"handle": [-.04, 1.05, d / 2 + .03], "stand": [0, 0, d / 2 + .5]})


def nightstand(s):
    rbox(s, "carcass", (-.22, .1, -.2), (.22, .52, .2), .008)
    panel(s, "door", (-.21, .34, .2), (.21, .5, .215))
    knob(s, "handle", (0, .42, .215))
    _legs(s, "wood-dark", .42, .36, .1, .03)
    return sheet((.44, .52, .42), {})


def desk(s):
    w, d, h = 1.6, .8, .75
    rbox(s, "top", (-w / 2, h - .03, -d / 2), (w / 2, h, d / 2), .008)
    for x in (-w / 2 + .05, w / 2 - .05):
        box(s, "metal-dark", (x - .025, 0, -d / 2 + .05), (x + .025, h - .03, -d / 2 + .1))
        box(s, "metal-dark", (x - .025, 0, d / 2 - .1), (x + .025, h - .03, d / 2 - .05))
        box(s, "metal-dark", (x - .025, 0, -d / 2 + .05), (x + .025, .03, d / 2 - .05))
        box(s, "metal-dark", (x - .025, h - .07, -d / 2 + .05), (x + .025, h - .03, d / 2 - .05))
    box(s, "panel", (-w / 2 + .08, .35, -d / 2 + .06), (w / 2 - .08, h - .05, -d / 2 + .08))
    return sheet((w, h, d), {"stand": [0, 0, d / 2 + .45]})


def monitor(s):
    rbox(s, "dark", (-.3, .1, -.03), (.3, .46, 0), .008)
    box(s, "screen", (-.285, .115, 0), (.285, .445, .002))
    box(s, "dark", (-.02, 0, -.06), (.02, .14, -.03))
    box(s, "dark", (-.1, 0, -.12), (.1, .012, .02))
    rbox(s, "keys", (-.22, 0, .18), (.22, .02, .32), .005)
    if s.near:
        lathe(s, "keys", [(.03, 0), (.025, .025)], 8, (.33, 0, .25), scale_xz=(.7, 1.1))
        for row in range(5):
            for column in range(13):
                left, back = -.205 + .031 * column, .19 + .024 * row
                box(s, "metal-dark", (left, .02, back), (left + .026, .024, back + .019))
        for column in range(2):
            left = -.25 + .267 * column
            box(s, "paper", (left, .14, .002), (left + .226, .42, .003))
            for row in range(7):
                level = .169 + row * .031
                box(s, "book-b", (left + .02, level, .003), (left + .2 - .016 * (row % 4), level + .009, .004))
        box(s, "book-c", (-.5, 0, .05), (-.3, .015, .3))
    return sheet((.66, .46, .5), {"screen": [0, .28, .01], "keys": [0, .02, .25]}, wall=False, colors={"screen": "#9ec6bd"})


def office_chair(s):
    for i in range(5):
        a = 2 * math.pi * i / 5 + math.pi / 2
        tube(s, "metal-dark", [(0, .08, 0), (math.cos(a) * .3, .06, math.sin(a) * .3)], .018, seg(s, 6, 4))
        if s.near:
            cylinder(s, "dark", (math.cos(a) * .28 - .02, .025, math.sin(a) * .28), .025, .04, 8, axis="x")
    cylinder(s, "metal-dark", (0, .06, 0), .025, .36, seg(s, 8, 4))
    rbox(s, "fabric", (-.24, .4, -.22), (.24, .5, .24), .04, 2)
    rbox(s, "fabric", (-.22, .58, -.3), (.22, 1.08, -.22), .05, 2)
    box(s, "metal-dark", (-.03, .44, -.3), (.03, .6, -.22))
    if s.near:
        cylinder(s, "chrome", (0, .18, 0), .032, .21, 12)
        for level in (.63, .69, .75, .81, .87, .93, .99):
            tube(s, "metal-dark", [(-.175, level, -.299), (.175, level, -.299)], .004, 4)
    for x in (-.27, .27):
        box(s, "metal-dark", (x - .015, .5, -.02), (x + .015, .66, .02))
        rbox(s, "dark", (x - .03, .66, -.14), (x + .03, .69, .14), .01)
    return sheet((.6, 1.08, .6), {"seat": [0, .5, .02], "armrest": [.27, .69, 0], "stand": [0, 0, .5]}, wall=False)


def dining_table(s):
    w, d, h = 1.4, .85, .76
    rbox(s, "wood", (-w / 2, h - .035, -d / 2), (w / 2, h, d / 2), .01, 2)
    box(s, "wood-dark", (-w / 2 + .06, h - .12, -d / 2 + .06), (w / 2 - .06, h - .035, d / 2 - .06))
    _legs(s, "wood-dark", w, d, h - .035, .055, .08, taper=True)
    return sheet((w, h, d), {}, wall=False)


def dining_chair(s):
    rbox(s, "cushion", (-.21, .44, -.2), (.21, .5, .21), .02, 2)
    _legs(s, "wood", .4, .4, .44, .032, .03)
    for x in (-.19, .19):
        box(s, "wood", (x - .016, .44, -.21), (x + .016, .96, -.18))
    for y in (.62, .74, .86):
        rbox(s, "wood", (-.19, y, -.21), (.19, y + .05, -.185), .008)
    return sheet((.44, .96, .44), {"seat": [0, .5, .02], "stand": [0, 0, .45]}, wall=False)


def cafe_table(s):
    if s.near:
        cylinder(s, "brass", (0, .708, 0), .315, .012, 20)
        lathe(s, "brass", [(.05, .06), (.04, .11), (.028, .14)], 12)
    lathe(s, "marble", [(.32, .72), (.32, .745), (.3, .75)], seg(s, 20, 8))
    cylinder(s, "metal-dark", (0, .05, 0), .025, .67, seg(s, 8, 4))
    lathe(s, "metal-dark", [(.24, 0), (.22, .03), (.05, .06)], seg(s, 14, 6))
    return sheet((.64, .75, .64), {}, wall=False)


def cafe_chair(s):
    lathe(s, "wood", [(.2, .44), (.21, .47), (.19, .48)], seg(s, 16, 6))
    for i in range(4):
        a = math.pi / 4 + i * math.pi / 2
        x, z = math.cos(a) * .17, math.sin(a) * .17
        tube(s, "wood-dark", [(x * 1.2, 0, z * 1.2), (x, .45, z)], .014, seg(s, 6, 4))
    if s.near:
        ring = [(math.cos(2 * math.pi * i / 12) * .16, .2, math.sin(2 * math.pi * i / 12) * .16) for i in range(13)]
        tube(s, "wood-dark", ring, .008, 5, closed_ends=False)
    path = [(-.17, .45, -.14)] + [(math.sin(t) * .18, .62 + .28 * math.cos(t) ** 2 * .4 + .2, -.16 - math.cos(t) * .03)
                                  for t in [i * math.pi / 8 - math.pi / 2 for i in range(1, 8)]] + [(.17, .45, -.14)]
    tube(s, "wood-dark", path, .014, seg(s, 6, 4), closed_ends=False)
    return sheet((.44, .9, .44), {"seat": [0, .48, .02]}, wall=False)


def baluster(s):
    lathe(s, "wood-dark", [(.02, 0), (.022, .06), (.014, .1), (.016, .42), (.024, .5), (.014, .58), (.014, .8), (.02, .84)],
          seg(s, 8, 4))
    return sheet((.05, .84, .05), {}, wall=False)


def newel(s):
    rbox(s, "wood-dark", (-.05, 0, -.05), (.05, 1.0, .05), .008)
    rbox(s, "wood", (-.065, 1.0, -.065), (.065, 1.05, .065), .01)
    lathe(s, "wood", [(.04, 1.05), (.04, 1.07), (.0, 1.11)], seg(s, 10, 4))
    return sheet((.13, 1.11, .13), {}, wall=False)


def tread(s):
    # One tread of a flight, a metre wide and 0.28 deep with its nosing over the riser at +z; stretched to the flight.
    rbox(s, "tread", (-.5, -.035, -.14), (.5, 0, .155), .008, 1)
    box(s, "riser", (-.5, -.2, .12), (.5, -.035, .14))
    return sheet((1.0, .2, .3), {"tread": [0, 0, 0]}, wall=False)


def kachelofen(s):
    # A Berlin tiled stove (Kachelofen): a tall glazed tile stack on a plinth, a cornice, a brass door.
    w, d = .8, .6
    rbox(s, "stone", (-w / 2 - .03, 0, -d / 2), (w / 2 + .03, .12, d / 2 + .03), .01)
    rbox(s, "tile", (-w / 2, .12, -d / 2), (w / 2, 1.9, d / 2), .01)
    rbox(s, "tile", (-w / 2 - .04, 1.9, -d / 2), (w / 2 + .04, 2.05, d / 2 + .04), .02)
    rbox(s, "tile", (-w / 2 + .03, 2.05, -d / 2), (w / 2 - .03, 2.2, d / 2 - .02), .03)
    if s.near:
        for i in range(1, 8):
            y = .12 + i * .22
            box(s, "grout", (-w / 2 - .002, y, -d / 2), (w / 2 + .002, y + .008, d / 2 + .002))
        for x in (-w / 6, w / 6):
            box(s, "grout", (x, .12, d / 2), (x + .008, 1.9, d / 2 + .002))
    rbox(s, "brass", (-.16, .3, d / 2), (.16, .56, d / 2 + .02), .01)
    return sheet((w + .08, 2.2, d + .04), {})


def calefon(s):
    rbox(s, "enamel", (-.18, 1.45, -.16), (.18, 2.1, .12), .03, 2)
    box(s, "dark", (-.04, 1.6, .12), (.04, 1.65, .125))
    if s.near:
        for x in (-.08, .08):
            tube(s, "steel", [(x, 1.45, -.05), (x, 1.2, -.05), (x, 1.2, -.15)], .012, 6)
        knob(s, "dark", (.09, 1.52, .12))
    return sheet((.36, 2.1, .28), {})


def door(s):
    # An interior door: the frame and architrave round a 0.82 m opening, the leaf standing open at a right angle
    # against the wall inside the room, with its handle.
    w, h = .82, 2.02
    for x0, x1 in ((-w / 2 - .08, -w / 2), (w / 2, w / 2 + .08)):
        rbox(s, "door-frame", (x0, 0, -.07), (x1, h + .08, .07), .006)
    rbox(s, "door-frame", (-w / 2 - .08, h, -.07), (w / 2 + .08, h + .1, .07), .006)
    panel(s, "leaf-door", (w / 2 - .045, .01, .07), (w / 2 - .005, h - .01, .07 + w), inset=.01)
    if s.near:
        for z in (.07 + w - .07,):
            tube(s, "brass", [(w / 2 - .05, 1.0, z), (w / 2 - .09, 1.0, z), (w / 2 - .09, 1.0, z - .1)], .009, 6)
    return sheet((w + .16, h + .1, w + .14), {"handle": [w / 2 - .09, 1.0, w - .1]}, wall=False)


BUILDERS = {
    "sofa-seat": sofa_seat, "sofa-arm": sofa_arm, "armchair": armchair, "coffee-table": coffee_table, "tv-unit": tv_unit,
    "bookcase": bookcase, "floor-lamp": floor_lamp, "table-lamp": table_lamp, "plant": plant, "bed": bed,
    "wardrobe": wardrobe, "nightstand": nightstand, "desk": desk, "monitor": monitor, "office-chair": office_chair,
    "dining-table": dining_table, "dining-chair": dining_chair, "cafe-table": cafe_table, "cafe-chair": cafe_chair,
    "baluster": baluster, "newel": newel, "tread": tread, "kachelofen": kachelofen, "calefon": calefon, "door": door,
}
