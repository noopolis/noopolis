"""Breed-specific skull profiles, ear leather, muzzle, lids, tail set and carriage."""
import math
from mathutils import Vector
from mathutils.bvhtree import BVHTree

# forehead height, stop depth, lip drop, eye spread, ear style, ear length
FACES = {
    "retriever": (.58,.18,.245,.37,"drop",.74),
    "shepherd": (.52,.085,.183,.36,"up",1.01),
    "husky": (.584,.13,.195,.37,"up",.73),
    "poodle": (.68,.14,.164,.361,"plume",1.12),
    "dachshund": (.49,.061,.161,.374,"drop",.89),
    "corgi": (.552,.15,.22,.38,"round",.855),
    "beagle": (.601,.166,.251,.38,"drop",.968),
    "frenchie": (.58,.26,.24,.36,"round",.81),
    "terrier": (.537,.167,.193,.363,"fold",.587),
    "dalmatian": (.549,.111,.187,.369,"drop",.796),
    "spaniel": (.633,.208,.28,.351,"plume",1.283),
    "cat": (.55,.205,.211,.317,"up",.68),
}


def collar(skin, section):
    """Fit the band to the subdivided neck, including the underside of the throat."""
    surface = BVHTree.FromPolygons(skin.points, skin.quads)
    x, bottom, top, radius, _, shear = section
    up = Vector((shear, (top-bottom)/2, 0)).normalized()
    along = Vector((up.y,-up.x,0))
    rings = []
    for advance, lift in [(-.015,.001),(-.012,.006),(.008,.006),(.011,.001)]:
        centre = Vector((x,(bottom+top)*.5,0)) + advance*along
        ring = []
        for i in range(32):
            angle = i*math.tau/32
            ray = math.cos(angle)*up + Vector((0,0,math.sin(angle)))
            hit = surface.ray_cast(centre,ray)[0]
            ring.append(tuple((hit if hit else centre+radius*ray) + lift*ray))
        rings.append(ring)
    skin.sweep("collar", rings)


def portrait(skin, x, y):
    fit = skin.fit
    name = skin.name
    feline = name == "cat"
    dome, stop, drop, spread, style, length = FACES[name]
    skull, half = fit["skull"]*(1.286 if feline else 1.237), fit["headW"]*.672
    if name == "frenchie":
        half *= .87
    if name in ("retriever","husky","shepherd"):
        skull *= 1.095
        half *= 1.078
    muzzle = fit["muzzleW"]*.68
    nose = x+.412*skull+fit["muzzle"]*(.64 if name == "retriever" else .799)
    top = .212-stop*.475
    drop *= 1.28
    # Brow to nasal bridge to the upper lip. The lower contour includes the jaw.
    sections = [(-.59,-.163,.23,.54),(-.443,-.324,dome*.867,.856),(-.195,-.423,dome,1),
                (.03,-.456,dome*.969,1.016),(.166,-.441,dome*.84,.936),
                (.28,-.415,dome*.665,.811),(.369,-.357,top+.036,.731)]
    skin.loft("head", [(x+dx*skull,y+bot*skull,y+high*skull,half*w) for dx,bot,high,w in sections]+[
        (x+.448*skull,y-.31*skull,y+top*skull,muzzle*1.103),
        (x+.448*skull+(nose-x-.448*skull)*.34,y-(drop+.045)*skull,y+(top-.025)*skull,muzzle*.959),
        (nose-min(.09*skull,fit["muzzle"]*.21),y-drop*skull,y+(top-.031)*skull,muzzle*.956),
        (nose+.035*skull,y-(drop-.051)*skull,y+(top-.073)*skull,muzzle*.728)
    ], 20, power=.895)
    nose_y = y+(top-.172)*skull
    skin.oval("nose", (nose+.026*skull,nose_y,0), (.112*skull,.105*skull,.735*muzzle), 14, 7)
    for side in (-1, 1):
        ear(skin, side, x, y, skull, half, style, length)
        eye(skin, side, x, y, skull, half, spread, feline)
        if not skin.near:
            continue
        skin.oval("nostril", (nose+.114*skull,nose_y+.008*skull,side*.333*muzzle),
                  (.024*skull,.033*skull,.15*muzzle), 8, 5, turn=side*.49)
        if name == "frenchie":
            skin.oval("head", (nose-.125*skull,y-.141*skull,side*muzzle*.569),
                      (.192*skull,.2*skull,.625*muzzle))
            continue
        skin.path("lip", [(x+.305*skull,y-.202*skull,side*half*.646,.005*skull),
                          (x+.478*skull,y-.162*skull,side*muzzle*1.01,.021*skull),
                          (nose-.082*skull,y-(drop-.082)*skull,side*muzzle*.872,.019*skull),
                          (nose+.049*skull,y-(drop-.099)*skull,side*muzzle*.562,.01*skull)], 6)
        if feline:
            for index in range(5):
                skin.path("whisker", [(nose-.125*skull,y-(.08+.029*index)*skull,side*.73*muzzle,.0009),
                                      (nose+.013*skull,y-(.049+.046*index)*skull,side*.476*skull,.00065),
                                      (nose+(.21-.058*index)*skull,y-(.012+.113*index)*skull,side*.986*skull,.00014)], 4)
    if name == "poodle":
        skin.oval("head", (x-.101*skull,y+.465*skull,0), (.561*skull,.395*skull,half*1.092), 16, 10)


def eye(skin, side, x, y, skull, width, spread, feline):
    x += .265*skull
    y += .136*skull
    z = width*spread*2.114
    size = skull*(.127 if feline else .083)
    turn = side*(.53 if feline else .85)
    def lens(paint, distance, radius, height, up=0, across=0):
        skin.oval(paint, (x+size*(math.cos(turn)*distance-math.sin(turn)*across),
                          y+size*up, side*z+size*(math.sin(turn)*distance+math.cos(turn)*across)),
                  (size*.278,size*height,size*radius), 12, 6, turn)
    if skin.sleeping:
        lens("pupil",.106,1.15,.151)
        return
    lens("lid",0,1.24,1.011)
    if not skin.near:
        return
    lens("eye",.122,1,.902)
    lens("pupil",.221,.342 if feline else .669,.8 if feline else .674)
    lens("glint",.403,.205,.177,.34,-side*.107)


def ear(skin, side, x, y, skull, width, style, length):
    upright = style in ("up","round")
    if upright:
        tip = .133 if style == "round" else .019
        length *= .773
        sections = [(1,-.289,tip,1.057,.032),(.881,-.261,.182,.998,.084),
                    (.63,-.211,.274,.829,.127),(.29,-.153,.325,.69,.179),
                    (0,-.116,.311,.581,.181)]
        for inner in (False,True) if skin.near else (False,):
            def point(height, dx, radius, offset, thick):
                cx = x+skull*(dx+(thick*.95 if inner else 0))
                rx = skull*thick*(.297 if inner else 1)
                return (y+skull*(.24+length*height*(.924 if inner else 1)),
                        cx-rx,cx+rx,skull*radius*(.691 if inner else 1),side*offset*width)
            skin.loft("earin" if inner else "ear",[point(*row) for row in sections],10,vertical=True)
    else:
        plumage = style == "plume"
        rows = [(.0,-.175,.135,.611,.135),(.097,-.139,.262,.786,.179),
                (.244,-.137,.308,1,.111),(.574,-.168,.321,1.085,.106),
                (.854,-.203,.239,1.079,.092),(.989,-.238,.119,1.032,.053),
                (1,-.258,.044,1.019,.021)]
        for index in range(4 if plumage and skin.near else 1):
            sections = []
            for fraction, dx, radius, offset, thickness in rows:
                cx = x+skull*(dx+(.47*fraction if style == "fold" else 0)+index*.097)
                rx = skull*radius*(.432 if index else 1)
                height = y+skull*(.394-length*fraction*(1-.032*index))
                cx -= skull*.099*fraction
                rx *= 1.061-.35*fraction
                sections.append((height,cx-rx,cx+rx,skull*thickness*(1.55 if plumage else 1),side*width*(offset+.029*index)))
            skin.loft("ear",sections,10,vertical=True)


def tail(skin, height):
    fit = skin.fit
    kind = fit["tail"]
    radius, length = fit["tailR"], fit["tailLen"]
    rows = [(-.278,height-.053,0,radius*.84), (-.338,height-.016,0,radius*1.11)]
    if skin.low:
        rows.extend([(-.41,height*.75,0,radius),(-.472,radius*1.25,.04,radius),
                     (-.427,radius,.1,radius*.861),(-.365+length*.365,radius,.154,.004)])
    elif kind == "stub":
        rows += [(-.39,height-.014,0,radius),(-.389-length*.68,height-.05,0,.007)]
    elif kind == "cat":
        rows += [(-.442,height+.038,0,radius),(-.51,height+.16,.018,radius*.884),
                 (-.506,height+length*.743,.043,radius*.842),(-.466,height+length*.964,.062,radius*.787),
                 (-.402,height+length,.067,radius*.711),(-.38,height+length-.028,.059,.009)]
    elif kind == "curl":
        rows += [(-.417,height+.04,0,radius*1.136),(-.454,height+.114,0,radius*1.312),
                 (-.443,height+.203,.016,radius*1.39),(-.391,height+.257,.026,radius*1.481),
                 (-.32,height+.281,.047,radius*1.54),(-.247,height+.262,.067,radius*1.339),
                 (-.19,height+.23,.071,radius*.997),(-.146,height+.186,.062,.007)]
    elif kind in ("up","pompon"):
        rows += [(-.411,height+length*.26,0,radius),(-.44,height+length*.772,0,radius*.67),
                 (-.416,height+length,0,.006)]
        if kind == "pompon":
            skin.oval("tail", rows[-2][:3], (radius*2.731,)*3, 14, 8)
    else:
        slope = .685 if kind == "bushy" else .405 if kind == "otter" else .431
        thickness = 1.381 if kind == "bushy" else .987 if kind == "otter" else .781
        for fraction, depth, width in [(.21,.165,.98),(.46,.51,.981),(.69,.902,.762),(.877,1,.492),(1,.89,.059)]:
            rows.append((-.334-length*fraction*(1-slope*.269), height-length*slope*depth,
                         .061*fraction, radius*width*thickness))
    skin.path("tail",rows,12 if skin.near else 6)
