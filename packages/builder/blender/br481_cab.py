"""Formed cab surround, dark smoked windscreen, lamp pods, Scharfenberg coupler and bogies of class 481."""
from math import cos, sin, tau

from fleet_mesh import Model, black, rubber, steel

GASKET = "#11191e"
CAST = "#434340"
EDGE = "#706d65"
GRIME = "#34302d"
DIRT_RED = "#5f181f"
SEAM = "#6c5222"
RUBY = "#5e151a"
CAB_GLASS = "cabglass"
CAB_WALL = "#4d5357"
CAB_CEIL = "#686f73"
DESK = "#24292e"
FASCIA = "#3a4249"
CONSOLE_SCREEN = "#546b75"
SEAT_FABRIC = "#273b4c"
NUMBER_CARD = "#d2d5cf"


def windscreen(body, end):
    # The inverted scallop below the wiper pivot belongs to the seal and the glass.
    # Loft each strip to keep the highlights on the rolled corners of the moulding.
    def outline(t, bottom, top, radius, notch=0):
        edge = max(0,(abs(t)-.88)/.12)
        return bottom+.058*t*t+radius*edge+notch*max(0,1-abs(t)*6),top-radius*edge

    def point(t, y, width, offset):
        z = t*width
        return (end-.28-.16*(y-1.62)-.042*z*z+offset,y,z)

    def profile(width, low, top, r, offset, notch=0):
        return [(point(t,b,width,offset),point(t,a,width,offset)) for t in ts
                for b,a in [outline(t,low,top,r,notch)]]
    ts = [-1,-.971,-.90,-.82,-.5,-.17,-.1,-.055,0,.055,.1,.17,.5,.82,.9,.971,1]
    outer = profile(1.46,1.393,3.575,.107,-.045)
    lip = profile(1.418,1.426,3.551,.104,.026)
    bead = profile(1.31,1.614,3.424,.082,.036,.153)
    gasket = profile(1.277,1.656,3.391,.079,.045,.147)
    pane = profile(1.249,1.689,3.357,.066,.026,.139)
    def loop(rows):
        return [v[0] for v in rows]+[v[1] for v in reversed(rows)]
    body.skin(body.yellow,[loop(outer),loop(lip),loop(bead)],False)
    body.skin(rubber,[loop(bead),loop(gasket)],False)
    body.skin(GASKET,[loop(gasket),loop(pane)],False)
    for left,right in zip(pane,pane[1:]):
        body.face(CAB_GLASS,[left[0],right[0],right[1],left[1]])
    for lower,higher in zip(outer,outer[1:]):
        a,b = lower[1],higher[1]
        body.face(body.yellow,[a,b,(end-.83,3.575,b[2]*.91),(end-.83,3.575,a[2]*.91)])
    # The display and dual-link pantograph wiper follow the screen rake.
    def screen(y, z, offset):
        return (end-.28-.16*(y-1.62)+offset,y,z)
    body.face(GASKET,[screen(y,z,.045) for y,z in
                       [(2.955,-1.19),(2.955,1.19),(3.317,1.19),(3.317,-1.19)]])
    body.displays.append(dict(at=screen(3.14,0,.056),right=[0,0,-1],width=2.12,rake=.16))
    # Dual-link pantograph wiper arms, heavy pivot boss, and parked blade.
    body.tube(black,screen(1.594,0,.082),screen(2.414,.77,.102),.021,5)
    body.tube(GASKET,screen(1.615,.085,.076),screen(2.405,.825,.096),.012,4)
    body.tube(steel,screen(1.61,.024,.095),screen(2.403,.802,.115),.008,4)
    body.tube(GASKET,screen(1.94,.792,.116),screen(2.90,.744,.116),.024,5)
    body.tube(black,screen(1.62,0,.018),screen(1.62,0,.108),.066,8)
    # Recessed twin headlight + red tail-lamp pods at lower windscreen corners.
    for hand in (-1,1):
        # Dark recessed oval lamp housing pod + bright halogen lens + inner red tail lens.
        body.face(GASKET,[screen(1.872+.152*cos(a*tau/10),hand*1.025+.215*sin(a*tau/10),.012) for a in range(10)])
        body.face(CAST,[screen(1.872+.128*cos(a*tau/10),hand*1.025+.185*sin(a*tau/10),.020) for a in range(10)])
        for paint,r,offset in [(steel,.102,.028),("railhead",.080,.036)]:
            body.face(paint,[screen(1.872+r*cos(a*tau/10),hand*1.072+r*sin(a*tau/10),offset) for a in range(10)])
        body.face(RUBY,[screen(1.868+.046*cos(a*tau/8),hand*.912+.046*sin(a*tau/8),.028) for a in range(8)])
    # Small white cab number plate behind the lower-right glass (no logos).
    body.face(NUMBER_CARD,[screen(y,z,.010) for y,z in [(1.74,-.82),(1.74,-.66),(1.95,-.66),(1.95,-.82)]])
    # Upper third marker lamp (Dreilicht-Spitzensignal) with dark metallic bezel.
    body.tube(GASKET,screen(3.488,0,.024),screen(3.488,0,.056),.064,8)
    body.tube("railhead",screen(3.488,0,.058),screen(3.488,0,.062),.044,8)


def cab_interior(body, spec, start, end):
    """Dark, realistically shadowed BR 481 cab behind smoked laminated windscreen."""
    floor = spec["floor"]
    front = end - .44
    body.face(CAB_CEIL, [(start,3.34,-1.28),(end-.84,3.34,-1.22),(end-.84,3.34,1.22),(start,3.34,1.28)])
    body.face(GRIME, [(start,floor,-1.35),(front,floor,-1.3),(front,floor,1.3),(start,floor,1.35)])
    bx = start + .03
    body.end(CAB_WALL, bx, (floor+1.68)/2, 0, 2.74, 1.68-floor)
    body.end(CAB_WALL, bx, (2.72+3.36)/2, 0, 2.66, 3.36-2.72)
    for side in (-1, 1):
        body.end(CAB_WALL, bx, 2.2, side*.94, .84, 1.04)
        body.side(CAB_WALL, (start+front)/2, (floor+1.52)/2, side*1.37, front-start, 1.52-floor)
    # Dark smoked bulkhead door glazing keeps the cab interior shadowy rather than seeing bright daylight through it.
    body.end(CAB_GLASS, bx + .01, 2.2, 0, 1.04, 1.04)
    # Sloped dark driver's control desk (Fahrpult), instrument fascia, monitors and traction lever.
    body.box(DESK, (end-.66, 1.52, 0), (.56, .42, 2.38))
    body.face(FASCIA, [(end-.92,1.74,-1.14),(end-.42,1.86,-1.14),(end-.42,1.86,1.14),(end-.92,1.74,1.14)])
    for z in (-.32, .22):
        body.face(CONSOLE_SCREEN, [(end-.78,1.80,z-.18),(end-.54,1.87,z-.18),
                                   (end-.54,1.87,z+.18),(end-.78,1.80,z+.18)])
    body.tube(black, (end-.82,1.76,-.58), (end-.88,1.98,-.58), .018, 4)
    sx = start + .54
    body.box(SEAT_FABRIC, (sx, floor+.56, 0), (.46, .12, .50))
    body.box(SEAT_FABRIC, (sx-.21, floor+.98, 0), (.10, .76, .48))
    body.box(DESK, (sx-.21, floor+1.44, 0), (.076, .22, .26))
    body.end(DESK, end-.62, 3.13, 0, 2.32, .38)


def cab(body,spec,start,end):
    width, h = spec["width"]/2, spec["height"]
    base = spec["underside"]
    if body.near:
        windscreen(body,end)
        cab_interior(body,spec,start,end)
    else:
        edge = end-.325-.042*1.46**2
        body.face("#1c2731",[(edge-.16*(y-1.62),y,z) for y,z in
                             [(1.505,-1.46),(1.505,1.46),(3.468,1.46),(3.468,-1.46)]])
        body.face(body.yellow,[(edge-.16*(3.468-1.62),3.468,side*1.46) for side in (-1,1)]
                  + [(end-.83,3.575,side*1.46*.91) for side in (1,-1)])
    # Cast red nose, darkened weathered lower grime skirt, and chamfered plough below.
    def nose(y,reach,w):
        return [(start,y,-width),(reach-.128,y,-w),(reach,y,-w+.164),
                (reach,y,w-.164),(reach-.128,y,w),(start,y,width)]
    bottom = nose(base,end-.37,1.442)
    grime_top = nose(base+.24,end-.358,1.45)
    top = nose(1.505,end-.32,1.46)
    if body.near:
        body.skin(DIRT_RED,[bottom,grime_top],False)
        body.skin(body.red,[grime_top,top],False)
    else:
        body.skin(body.red,[bottom,top],False)
    body.skin(GRIME,[nose(.182,end-.465,1.125),bottom],False)
    body.face(black,bottom)
    body.face(rubber,top)
    shoulders = []
    for side in (-1,1):
        z = side*width
        def corner(y):
            return (end-.325-.16*(y-1.62)-.042*1.46**2,y,side*1.46)
        if body.near:
            # Cut a real smoked-glass opening for the driver's door drop-light window.
            w0, w1, wy0, wy1 = start+.11, start+.59, 1.56, 2.83
            body.face(body.yellow,[(start,1.505,z),corner(1.505),corner(wy0),(start,wy0,z)])
            body.face(body.yellow,[(start,wy1,z),corner(wy1),corner(3.043),(start,3.043,z)])
            body.face(body.yellow,[(start,wy0,z),(w0,wy0,z),(w0,wy1,z),(start,wy1,z)])
            body.face(body.yellow,[(w1,wy0,z),corner(wy0),corner(wy1),(w1,wy1,z)])
            body.side(CAB_GLASS,(w0+w1)/2,(wy0+wy1)/2,z-side*.012,w1-w0,wy1-wy0)
            for low,high,paint in [(3.043,3.071,GASKET),(3.071,3.257,body.red),
                                   (3.257,3.285,GASKET),(3.285,3.468,body.yellow)]:
                body.face(paint,[(start,low,z),corner(low),corner(high),(start,high,z)])
            # Door seams, front mask join seam, recessed grab handles and latch (>= 7 mm clear of tapered cab shell).
            for x in (start+.03,start+.706):
                body.side(GASKET,x,1.98,z+side*.016,.017,2.08)
            body.side(SEAM,start+.85,2.28,z+side*.016,.014,1.50)
            for wx,wy,ww,wh in [((w0+w1)/2,wy0,w1-w0+.06,.04),((w0+w1)/2,wy1,w1-w0+.06,.04),
                                (w0,(wy0+wy1)/2,.04,wy1-wy0-.04),(w1,(wy0+wy1)/2,.04,wy1-wy0-.04)]:
                body.side(GASKET,wx,wy,z+side*.010,ww,wh)
            body.side(rubber,(w0+w1)/2,2.413,z+side*.018,w1-w0-.05,.038)
            body.side(GASKET,start+.703,1.419,z+side*.023,.092,.936)
            body.tube("#d1a342",(start+.703,.988,z+side*.045),(start+.703,1.833,z+side*.045),.018,4)
            body.tube(steel,(start+.07,1.02,z+side*.035),(start+.07,1.65,z+side*.035),.015,4)
            body.side(black,start+.354,.87,z+side*.018,.57,.046)
            body.side("#7c2d2b",start+.16,1.199,z+side*.018,.14,.055)
            body.side(steel,start+.16,1.209,z+side*.026,.11,.023)
        else:
            for low,high,paint in [(1.505,3.043,body.yellow),(3.043,3.071,GASKET),
                                   (3.071,3.257,body.red),(3.257,3.285,GASKET),(3.285,3.468,body.yellow)]:
                body.face(paint,[(start,low,z),corner(low),corner(high),(start,high,z)])
        shoulder = (end-.83,3.575,side*1.46*.91)
        shoulders.append(shoulder)
        body.face(body.yellow,[(start,3.468,z),corner(3.468),shoulder,(start,h,z-side*.182)])
    body.face("#676a6c",[(start,h,width-.182),(start,h,.182-width),*shoulders])
    if not body.near:
        return
    # Rooftop radio antenna stub above cab.
    body.box(black,(start+.42,h+.11,0),(.18,.22,.04))
    for side in (-1,1):
        # Paired anti-climbers, recessed grille ribs, and under-bumper shunter grab irons.
        body.box(rubber,(end-.292,.786,side*1.031),(.184,.293,.51),.056)
        for n in range(5):
            body.end(EDGE,end-.194,.686+.05*n,side*1.031,.454,.022)
        body.tube(steel,(end-.36,.44,side*.98),(end-.36,.44,side*1.26),.016,4)
    # Detailed Scharfenberg automatic coupler (Schaku): pocket, cast head, guide cone,
    # funnel socket, central locking bar, ribbed lower E-Kupplung box, and pneumatic hoses.
    body.end(black,end-.295,.776,0,1.12,.77)
    body.box(CAST,(end-.21,.84,0),(.36,.36,.74))
    body.box(EDGE,(end-.09,.88,0),(.16,.24,.44))
    body.tube(steel,(end-.015,.89,.13),(end+.055,.89,.13),.044,6)
    body.tube(black,(end-.015,.89,-.13),(end-.005,.89,-.13),.055,6)
    body.box(steel,(end+.005,.89,0),(.05,.09,.12))
    body.box(CAST,(end-.06,.66,0),(.24,.15,.42))
    body.end(EDGE,end+.062,.66,0,.36,.024)
    body.tube(steel,(end-.05,.62,.14),(end+.05,.52,.22),.016,4)
    for hand in (-1,1):
        body.tube(black,(end-.16,.66,.29*hand),(end-.34,.39,.48*hand),.038,5)
        body.end("#d4a442",end-.017,.885,.315*hand,.052,.11)


def bogies(body,spec,half):
    r, span = spec["wheel"],spec["wheelbase"]/2
    for pivot in [half-spec["pivot"],-half+spec["pivot"]]:
        body.box(rubber,(pivot,r+.178,0),(2*span+.38,.278,1.23))
        for hand in (-1,1):
            if body.near:
                body.box(GRIME,(pivot,.538,hand*.897),(2*span+.43,.213,.183))
                body.box(black,(pivot,.394,hand*1.019),(1.308,.159,.124))
                body.box(EDGE,(pivot,.282,hand*1.121),(.677,.068,.142))
            for axle in (-1,1):
                x = pivot+axle*span
                body.wheel(x,r,hand*.718,r,.14)
                if body.near:
                    body.tube(CAST,(x,r,.781*hand),(x,r,1.01*hand),.145,6)
                    body.side(EDGE,x,r,1.016*hand,.14,.132)
                    body.tube(black,(x-axle*.23,.368,hand*.973),(x-axle*.49,.589,hand*.973),.042,4)


def rail_wheel(radius, width, _spokes):
    wheel = Model(True)
    def ring(r,z):
        return [(radius*r*cos(tau*i/16),radius*r*sin(tau*i/16),width*z) for i in range(16)]
    wheel.skin(steel,[ring(1,-.48),ring(1,.48)],False)
    for sign in (-1,1):
        wheel.skin(CAST,[ring(1,sign*.48),ring(.68,sign*.256)],False)
        wheel.skin(EDGE,[ring(.68,sign*.256),ring(.324,sign*.57)],False)
        wheel.face(CAST,ring(.324,sign*.57))
    return wheel
