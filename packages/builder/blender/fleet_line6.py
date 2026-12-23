"""Paris Line 6 rolling stock on rubber tyres, dark bodied with a jade band. Rail metres, levels read from photographs."""
from fleet_mesh import Model, black, rim, rubber, steel

DARK = "#302f2f"
PIT = "#161617"
JADE = "#2e8a78"
CREAM = "#dcdcd8"
WHITE = "#e9e9e4"
# `!` parts keep their own colour lit after dusk, `*` parts turn to lamplight.
WALL = "!d3cfbf"
CEILING = "!f3efe2"
FLOOR = "!6a6c70"
TUBE = "!fff7e4"
SEAT = "!41606a"
FAR_GLASS = "*28333c"

SILL, CREST, BAND, SHOULDER = 0.72, 1.36, 1.54, 3.08
WINDOW = (1.66, 2.90)
# Roof side above the band: level and how far in from the wall.
ROOF = [(3.21, 0.0), (3.32, 0.03), (3.42, 0.12), (3.48, 0.34)]


def levels(body, x0, x1, z, low=SILL, high=SHOULDER):
    """The livery between x0 and x1 on one side, from `low` to `high`."""
    for paint, a, b in ((CREAM, SILL, CREST), (JADE, CREST, BAND), (DARK, BAND, SHOULDER)):
        a, b = max(a, low), min(b, high)
        if b > a and x1 > x0:
            body.side(paint, (x0+x1)/2, (a+b)/2, z, x1-x0, b-a)


def door(spec, near):
    leaf = Model(near)
    w, h, floor = spec["doorWidth"]/2, spec["doorHeight"], spec["floor"]
    crest, band = CREST-floor, BAND-floor
    low, high = WINDOW[0]-.06-floor, h-.10
    leaf.box(CREAM, (0, crest/2, 0), (w-.012, crest, .036))
    leaf.box(JADE, (0, (crest+band)/2, 0), (w-.012, band-crest, .036))
    if not near:
        leaf.side(DARK, 0, (band+h)/2, .018, w-.012, h-band)
        leaf.side(FAR_GLASS, 0, (low+high)/2, .026, w-.17, high-low)
        return leaf
    leaf.box(DARK, (0, (band+low)/2, 0), (w-.012, low-band, .036))
    leaf.box(DARK, (0, (high+h)/2, 0), (w-.012, h-high, .036))
    for hand in (-1, 1):
        leaf.box(DARK, (hand*(w/2-.045), (low+high)/2, 0), (.078, high-low, .036))
        leaf.box(rubber, (hand*(w/2-.012), h/2, 0), (.022, h, .046))
    for y in (low, high):
        leaf.box(black, (0, y, 0), (w-.17, .03, .044))
    leaf.side("glass", 0, (low+high)/2, 0, w-.17, high-low, 2)
    leaf.side(steel, 0, .05, .024, w-.03, .08)
    leaf.side("#d9b13c", w*.30, 1.02-floor*.1, .026, .035, .10)
    return leaf


def bay(body, x0, x1, hand, half, windows):
    """A stretch of side wall with `windows` panes."""
    z = hand*half
    if x1-x0 < .05:
        return
    low, high = WINDOW
    if not windows:
        levels(body, x0, x1, z)
        return
    levels(body, x0, x1, z, high=low)
    levels(body, x0, x1, z, low=high)
    step = (x1-x0)/windows
    for k in range(windows):
        mid, wide = x0+(k+.5)*step, step-.13
        if not body.near:
            body.side(DARK, mid, (low+high)/2, z, step, high-low)
            body.side(FAR_GLASS, mid, (low+high)/2, z+hand*.012, wide, high-low-.08)
            continue
        for sign in (-1, 1):
            body.box(DARK, (mid+sign*(step/2-.0325), (low+high)/2, z-hand*.03), (.065, high-low, .06))
        body.side("glass", mid, (low+high)/2, z-hand*.012, wide, high-low, 2)
        # The fall-light above a slim bar, and the seal around the pane.
        for y, size in ((low+.015, .03), (high-.015, .03), (high-.36, .045)):
            body.side(black, mid, y, z+hand*.006, wide, size)
        for sign in (-1, 1):
            body.side(black, mid+sign*wide/2, (low+high)/2, z+hand*.006, .03, high-low)


def room(body, spec, start, end, doorways):
    """The lit saloon: lining, ceiling lamps, poles and seats."""
    half, floor = spec["width"]/2, spec["floor"]
    middle, length = (start+end)/2, end-start
    body.box(FLOOR, (middle, floor-.05, 0), (length, .10, 2*half-.05))
    body.box(CEILING, (middle, 3.12, 0), (length, .05, 2*half-.10))
    for hand in (-1, 1):
        body.side(TUBE, middle, 3.02, hand*.50, length-.4, .03)
        body.face(TUBE, [(middle+a*(length/2-.2), 3.085, hand*.50+b*.07) for a, b in ((-1,-1),(1,-1),(1,1),(-1,1))])
        z = hand*(half-.06)
        cursor = start
        for at in [*doorways, None]:
            stop = end if at is None else at-spec["doorWidth"]/2
            if stop > cursor+.05:
                mid, wide = (cursor+stop)/2, stop-cursor
                body.side(WALL, mid, (floor+WINDOW[0])/2, z, wide, WINDOW[0]-floor)
                body.side(WALL, mid, (WINDOW[1]+3.10)/2, z, wide, 3.10-WINDOW[1])
            cursor = 0 if at is None else at+spec["doorWidth"]/2
        for at in doorways:
            body.tube("!c9ccce", (at, floor, hand*.40), (at, 3.10, hand*.40), .019, 6)
    for x in (start, end):
        body.end(WALL, x, (floor+3.10)/2, 0, 2*half-.10, 3.10-floor)
    edges = [start, *(e for at in doorways for e in (at-spec["doorWidth"]/2, at+spec["doorWidth"]/2)), end]
    for a, b in zip(edges[::2], edges[1::2]):
        count = int((b-a-.25)/.86)
        for k in range(count):
            x = a+(b-a)*(k+.5)/count
            for hand in (-1, 1):
                body.seat(x, floor+.46, hand*(half-.431), SEAT, ceiling=3.09, floor=floor-.094)


def roof(body, start, end, half):
    for hand in (-1, 1):
        z = hand*half
        body.side(JADE, (start+end)/2, (SHOULDER+ROOF[0][0])/2, z+hand*.012, end-start, ROOF[0][0]-SHOULDER)
        for (low, a), (high, b) in zip(ROOF, ROOF[1:]):
            body.face(WHITE, [(x, y, z-hand*d) for x, y, d in ((start,low,a),(end,low,a),(end,high,b),(start,high,b))])
    top, wide = ROOF[-1][0], half-ROOF[-1][1]
    body.face(WHITE, [(start,top,-wide),(start,top,wide),(end,top,wide),(end,top,-wide)])
    if body.near:
        for z in (-.55, 0, .55):
            body.box("#c9cac6", ((start+end)/2, top+.008, z), (end-start-.3, .022, .05))
        for x in (start+(end-start)*.28, start+(end-start)*.72):
            body.box("#b9bbb8", (x, top+.05, 0), (1.5, .09, .9), .03)


# Front profile: level, distance behind the tip and half the width of the face.
FACE = [(.52, .46, .92), (.76, .10, 1.02), (1.10, 0, 1.06), (1.15, .10, 1.07), (CREST, .10, 1.08), (BAND, .10, 1.08), (1.74, .13, 1.08),
        (3.00, .60, 1.04), (SHOULDER, .62, 1.03), (3.21, .66, 1.02), (3.32, .74, .99), (3.42, .92, .92), (3.48, 1.30, .84)]


def cab(body, spec, start, tip):
    half = spec["width"]/2
    # The sides close in towards the tip on one plane, and every corner turns onto the face at the same angle: strips
    # of flat faces, so no edge shows across them in low light.
    taper, turn = (half-1.155)/(tip-.36-start), .24/.175
    def ring(y, back, w, inset=0):
        x = tip-back
        depth = turn*(half-inset-taper*(x-start)-w+.10)/(1-turn*taper)
        bend = x-depth
        side = half-inset-taper*(bend-start)
        return [(start,y,half-inset), (bend,y,side), (x,y,w-.10), (x,y,.10-w), (bend,y,-side), (start,y,inset-half)]
    insets = {level: depth for level, depth in ROOF}
    rings = [ring(y, back, w, insets.get(y, 0)) for y, back, w in FACE]
    # Side, corner and face paints of each strip, from the skirt to the roof.
    paints = [(PIT,PIT,PIT), (CREAM,PIT,PIT), (CREAM,PIT,PIT), (CREAM,PIT,PIT), (JADE,JADE,PIT), (DARK,DARK,DARK), (DARK,DARK,None),
              (DARK,DARK,DARK), (JADE,WHITE,WHITE), (WHITE,)*3, (WHITE,)*3, (WHITE,)*3]
    for low, high, (side, corner, face) in zip(rings, rings[1:], paints):
        for k, paint in enumerate((side, corner, face, corner, side)):
            if paint:
                body.face(paint, [low[k], low[k+1], high[k+1], high[k]])
    body.face(WHITE, rings[-1])
    body.face(PIT, rings[0])
    def at(y, u, out=0.0):
        """A point of the raked face: `u` across it, -1 to 1."""
        for (a, back, w), (b, further, v) in zip(FACE, FACE[1:]):
            if y <= b:
                f = (y-a)/(b-a)
                return (tip-back-(further-back)*f+out, y, u*(w+(v-w)*f-.10))
    def patch(paint, y0, y1, u0, u1, out, tile=0):
        body.face(paint, [at(y0,u1,out), at(y0,u0,out), at(y1,u0,out), at(y1,u1,out)], tile)
    for hand in (-1, 1):
        # The jade runs round the corner onto the face, with the lamps between.
        patch(JADE, CREST+.01, BAND-.01, *sorted((hand*.62, hand)), .012)
        patch("head", 1.40, 1.50, *sorted((hand*.22, hand*.36)), .014)
        patch("#8a2322", 1.40, 1.50, *sorted((hand*.42, hand*.55)), .014)
    if not body.near:
        patch("#1d252b", 1.74, 3.00, -1, 1, 0)
        return
    for a, b in (((1.74, 1.80), (-1, 1)), ((2.95, 3.00), (-1, 1)), ((1.80, 2.95), (-1, -.95)), ((1.80, 2.95), (.95, 1))):
        patch(black, *a, *b, 0)
    patch("cabglass", 1.80, 2.95, -.95, .95, 0)
    # Behind the screen: bulkhead, floor, desk with its dials, and the driver's chair.
    floor, front = spec["floor"], tip-.75
    body.end("#3c4144", start+.02, (floor+3.0)/2, 0, 2*half-.12, 3.0-floor)
    body.face("#26282a", [(start,floor,-half+.05),(front,floor,-half+.12),(front,floor,half-.12),(start,floor,half-.05)])
    body.face("#43484a", [(start,3.02,-half+.05),(front,3.02,-half+.16),(front,3.02,half-.16),(start,3.02,half-.05)])
    body.box("#5b6f7c", (tip-.52,1.62,0), (.50,.30,1.90), .05)
    body.face("#7fa0b3", [(tip-.70,1.80,-.55),(tip-.44,1.79,-.55),(tip-.44,1.79,.55),(tip-.70,1.80,.55)])
    body.box("#2c3236", (start+.45,floor+.55,.35), (.42,.12,.46), .03)
    body.box("#2c3236", (start+.25,floor+.95,.35), (.10,.70,.44), .03)
    # Run number, bumper lip, wiper and coupler.
    patch("#f2f2ee", 1.39, 1.52, .035, .055, .016)
    patch("#f2f2ee", 1.495, 1.52, -.075, .0, .016)
    body.face("#f2f2ee", [at(1.39,-.020,.016), at(1.39,-.045,.016), at(1.50,-.075,.016), at(1.50,-.050,.016)])
    body.box(PIT, (tip-.03,.95,0), (.12,.24,1.72), .04)
    body.tube(black, at(1.77,.42,.05), at(1.98,-.42,.05), .016, 5)
    body.tube(black, at(1.77,.42,.03), at(1.77,.42,.09), .04, 6)
    body.box("#202224", (tip-.10,.52,0), (.34,.34,.40), .05)
    body.tube(steel, (tip+.02,.55,.08), (tip+.12,.55,.08), .06, 8)
    for hand in (-1, 1):
        def wall(x, y, out):
            return (x, y, hand*(half-taper*max(0,x-start)+out))
        def panel(paint, x0, x1, y0, y1, out, tile=0):
            points = [wall(x0,y0,out), wall(x1,y0,out), wall(x1,y1,out), wall(x0,y1,out)]
            body.face(paint, points if hand > 0 else points[::-1], tile)
        x0, x1 = start+.38, start+.90
        for a, b in ((x0-.02,x0), (x1,x1+.02)):
            panel(black, a, b, SILL+.05, 2.98, .008)
        panel(black, x0, x1, 2.96, 2.98, .008)
        panel(black, x0+.10, x1-.10, 1.78, 2.86, .010)
        panel("cabglass", x0+.13, x1-.13, 1.82, 2.82, .014)
        for x in (x0-.07, x1+.07):
            body.tube(rim, wall(x,1.0,.045), wall(x,2.05,.045), .014, 5)
            for y in (1.0, 2.05):
                body.tube(rim, wall(x,y,0), wall(x,y,.045), .014, 5)


def running_gear(body, spec, half):
    r = spec["wheel"]
    for pivot in (half-spec["pivot"], -half+spec["pivot"]):
        body.box(PIT, (pivot,r+.02,0), (spec["wheelbase"]+.55,.30,1.62))
        for hand in (-1, 1):
            if body.near:
                body.box("#2d2f30", (pivot,r+.10,hand*.90), (spec["wheelbase"]+.8,.16,.12))
            for axle in (-1, 1):
                x = pivot+axle*spec["wheelbase"]/2
                body.wheel(x, r, hand*.718, r, .14)
                if body.near:
                    body.tube("#46494b", (x,r,hand*.80), (x,r,hand*.98), .10, 8)


def coach(spec, driving, near):
    body = Model(near)
    half, wide = spec["cab" if driving else "middle"]/2, spec["width"]/2
    offset = half-spec["doorInset"]
    doorways = [-offset, 0, offset]
    start, tip = -half+.085, half-.04
    end = offset+spec["doorWidth"]/2+.12 if driving else half-.085
    floor, head = spec["floor"], spec["floor"]+spec["doorHeight"]
    for hand in (-1, 1):
        cursor, z = start, hand*wide
        for at in doorways:
            left, right = at-spec["doorWidth"]/2, at+spec["doorWidth"]/2
            bay(body, cursor, left, hand, wide, max(1, round((left-cursor)/1.55)))
            body.side(DARK, at, (head+SHOULDER)/2, z, spec["doorWidth"], SHOULDER-head)
            body.side(PIT, at, (SILL+floor)/2, z, spec["doorWidth"], floor-SILL)
            if near:
                body.box(steel, (at,floor-.012,z-hand*.045), (spec["doorWidth"],.024,.13))
                body.side(WHITE, at, SHOULDER-.03, z+hand*.03, spec["doorWidth"]+.1, .05)
            cursor = right
        bay(body, cursor, end, hand, wide, 0 if driving else max(1, round((end-cursor)/1.55)))
        body.side(PIT, (start+end)/2, SILL-.08, z-hand*.05, end-start, .16)
    if near:
        room(body, spec, start, end-(.02 if driving else 0), doorways)
    else:
        body.box("#4a4a4a", ((start+end)/2,floor-.06,0), (end-start,.10,2*wide-.06))
    roof(body, start, end, wide)
    if driving:
        cab(body, spec, end, tip)
    for x in ([start] if driving else [start, end]):
        out = -1 if x < 0 else 1
        body.end(DARK, x+out*.004, (SILL+SHOULDER)/2, 0, 2*wide, SHOULDER-SILL)
        body.end(WHITE, x+out*.004, (SHOULDER+3.44)/2, 0, 2*wide-.34, 3.44-SHOULDER)
        body.box(black, (x+out*.05,2.0,0), (.11,2.2,1.5))
    if near:
        body.box("#232526", (0,.56,0), (4.6,.34,1.9), .04)
    running_gear(body, spec, half)
    return body
