"""Formed cab surround, windscreen, interior, coupling and running gear of the Berlin class 481."""
from math import cos, sin, tau

from fleet_mesh import Model, black, rubber, steel

GASKET = "#11191e"
CAST = "#4b4a47"
EDGE = "#77746b"
CAB_GLASS = "cabglass"
CAB_WALL = "#d4d8d2"
CAB_CEIL = "#eceee6"
DESK = "#4b545b"
FASCIA = "#727e86"
CONSOLE_SCREEN = "#96b2be"
SEAT_FABRIC = "#426480"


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
    # The display and wiper follow the screen rake. Carry their real bases into the GLB.
    def screen(y, z, offset):
        return (end-.28-.16*(y-1.62)+offset,y,z)
    body.face(GASKET,[screen(y,z,.045) for y,z in
                       [(2.955,-1.19),(2.955,1.19),(3.317,1.19),(3.317,-1.19)]])
    body.displays.append(dict(at=screen(3.14,0,.056),right=[0,0,-1],width=2.12,rake=.16))
    body.tube(black,screen(1.594,0,.08),screen(2.414,.77,.1),.023)
    body.tube(steel,screen(1.61,.024,.094),screen(2.403,.802,.114),.009,4)
    body.tube(GASKET,screen(1.956,.792,.116),screen(2.892,.744,.116),.022)
    body.tube(black,screen(1.62,0,.021),screen(1.62,0,.104),.062,9)
    for hand in (-1,1):
        for paint,r,offset in [(GASKET,.145,.013),(steel,.103,.024),("railhead",.082,.033)]:
            body.face(paint,[screen(1.872+r*cos(a*tau/12),hand*1.065+r*sin(a*tau/12),offset)
                             for a in range(12)])
    body.tube(black,screen(3.488,0,.028),screen(3.488,0,.053),.057,10)
    body.tube("railhead",screen(3.488,0,.055),screen(3.488,0,.058),.044,10)


def cab_interior(body, spec, start, end):
    """Light-lined driver's cabin behind translucent windscreen and side windows."""
    floor = spec["floor"]
    front = end - .44
    # Pale ceiling, floor and bulkhead with a glazed window into the passenger saloon.
    body.face(CAB_CEIL, [(start,3.34,-1.28),(end-.84,3.34,-1.22),(end-.84,3.34,1.22),(start,3.34,1.28)])
    body.face("#6f7372", [(start,floor,-1.35),(front,floor,-1.3),(front,floor,1.3),(start,floor,1.35)])
    # Rear bulkhead framing a central window (y=1.68..2.72, z=-0.52..0.52) so saloon light passes through.
    bx = start + .03
    body.end(CAB_WALL, bx, (floor+1.68)/2, 0, 2.74, 1.68-floor)
    body.end(CAB_WALL, bx, (2.72+3.36)/2, 0, 2.66, 3.36-2.72)
    for side in (-1, 1):
        body.end(CAB_WALL, bx, 2.2, side*.94, .84, 1.04)
        body.side(CAB_WALL, (start+front)/2, (floor+1.52)/2, side*1.37, front-start, 1.52-floor)
    # Sloped driver's control desk (Fahrpult), instrument fascia, monitors and traction lever.
    body.box(DESK, (end-.66, 1.52, 0), (.56, .42, 2.38))
    body.face(FASCIA, [(end-.92,1.74,-1.14),(end-.42,1.86,-1.14),(end-.42,1.86,1.14),(end-.92,1.74,1.14)])
    for z in (-.32, .22):
        body.face(CONSOLE_SCREEN, [(end-.78,1.80,z-.18),(end-.54,1.87,z-.18),
                                   (end-.54,1.87,z+.18),(end-.78,1.80,z+.18)])
    body.tube(black, (end-.82,1.76,-.58), (end-.88,1.98,-.58), .018, 4)
    # Driver's seat centred behind the desk.
    sx = start + .54
    body.box(SEAT_FABRIC, (sx, floor+.56, 0), (.48, .12, .52))
    body.box(SEAT_FABRIC, (sx-.22, floor+.98, 0), (.11, .78, .50))
    body.box(DESK, (sx-.22, floor+1.45, 0), (.09, .22, .28))
    body.box(steel, (sx, floor+.26, 0), (.16, .52, .16))
    # Rear backing behind the upper destination box so light does not bleed through its back.
    body.end(DESK, end-.62, 3.13, 0, 2.32, .38)


def cab(body,spec,start,end):
    width, h = spec["width"]/2, spec["height"]
    base = spec["underside"]
    if body.near:
        windscreen(body,end)
        cab_interior(body,spec,start,end)
    else:
        # Distant cab meets the same two shoulders as the close screen.
        edge = end-.325-.042*1.46**2
        body.face("#476278",[(edge-.16*(y-1.62),y,z) for y,z in
                             [(1.505,-1.46),(1.505,1.46),(3.468,1.46),(3.468,-1.46)]])
        body.face(body.yellow,[(edge-.16*(3.468-1.62),3.468,side*1.46) for side in (-1,1)]
                  + [(end-.83,3.575,side*1.46*.91) for side in (1,-1)])
    # Cast red nose and a separate chamfered plough below.
    def nose(y,reach,w):
        return [(start,y,-width),(reach-.128,y,-w),(reach,y,-w+.164),
                (reach,y,w-.164),(reach-.128,y,w),(start,y,width)]
    bottom = nose(base,end-.37,1.442)
    top = nose(1.515,end-.32,1.47)
    body.skin(body.red,[bottom,top],False)
    body.skin(CAST,[nose(.182,end-.465,1.125),bottom],False)
    body.face(black,bottom)
    body.face(rubber,top)
    shoulders = []
    for side in (-1,1):
        z = side*width
        def corner(y):
            return (end-.325-.16*(y-1.62)-.042*1.46**2,y,side*1.46)
        if body.near:
            # Cut a real glazed opening for the driver's door drop-light window.
            w0, w1, wy0, wy1 = start+.11, start+.59, 1.56, 2.83
            body.face(body.yellow,[(start,1.505,z),corner(1.505),corner(wy0),(start,wy0,z)])
            body.face(body.yellow,[(start,wy1,z),corner(wy1),corner(3.043),(start,3.043,z)])
            body.face(body.yellow,[(start,wy0,z),(w0,wy0,z),(w0,wy1,z),(start,wy1,z)])
            body.face(body.yellow,[(w1,wy0,z),corner(wy0),corner(wy1),(w1,wy1,z)])
            body.side(CAB_GLASS,(w0+w1)/2,(wy0+wy1)/2,z-side*.012,w1-w0,wy1-wy0)
            for low,high,paint in [(3.043,3.071,GASKET),(3.071,3.257,body.red),
                                   (3.257,3.285,GASKET),(3.285,3.468,body.yellow)]:
                body.face(paint,[(start,low,z),corner(low),corner(high),(start,high,z)])
            for x in (start+.03,start+.706):
                body.side(GASKET,x,1.928,z+side*.006,.017,2.218)
            for wx,wy,ww,wh in [((w0+w1)/2,wy0,w1-w0+.06,.04),((w0+w1)/2,wy1,w1-w0+.06,.04),
                                (w0,(wy0+wy1)/2,.04,wy1-wy0),(w1,(wy0+wy1)/2,.04,wy1-wy0)]:
                body.side(GASKET,wx,wy,z+side*.005,ww,wh)
            body.side(rubber,(w0+w1)/2,2.413,z+side*.012,w1-w0,.038)
            body.side(GASKET,start+.703,1.419,z+side*.01,.092,.936)
            body.tube("#d1a342",(start+.703,.988,z+side*.045),(start+.703,1.833,z+side*.045),.018)
            body.side(black,start+.354,.87,z+side*.012,.57,.046)
            body.side("#7c2d2b",start+.117,1.199,z+side*.015,.154,.055)
            body.side(steel,start+.117,1.209,z+side*.02,.117,.023)
        else:
            for low,high,paint in [(1.505,3.043,body.yellow),(3.043,3.071,GASKET),
                                   (3.071,3.257,body.red),(3.257,3.285,GASKET),(3.285,3.468,body.yellow)]:
                body.face(paint,[(start,low,z),corner(low),corner(high),(start,high,z)])
        shoulder = (end-.83,3.575,side*1.46*.91)
        shoulders.append(shoulder)
        body.face(body.yellow,[(start,3.468,z),corner(3.468),shoulder,(start,h,z-side*.182)])
    body.face("#797b7c",[(start,h,width-.182),(start,h,.182-width),*shoulders])
    if not body.near:
        return
    for side in (-1,1):
        # Paired anti-climbers, recessed grille and ribs.
        body.box(rubber,(end-.292,.786,side*1.031),(.184,.293,.51),.056)
        for n in range(5):
            body.end(EDGE,end-.194,.686+.05*n,side*1.031,.454,.022)
    body.end(black,end-.293,.776,0,1.091,.752)
    body.box(CAST,(end-.194,.85,0),(.341,.38,.779),.037)
    body.box(steel,(end-.103,.865,0),(.18,.339,.461),.039)
    body.tube(rubber,(end-.014,.865,0),(end-.009,.865,0),.127,10)
    for hand in (-1,1):
        body.tube(black,(end-.157,.684,.281*hand),(end-.33,.41,.483*hand),.041)
        body.end("#dfaa46",end-.017,.875,.318*hand,.058,.118)


def bogies(body,spec,half):
    r, span = spec["wheel"],spec["wheelbase"]/2
    for pivot in [half-spec["pivot"],-half+spec["pivot"]]:
        body.box(rubber,(pivot,r+.178,0),(2*span+.38,.278,1.23))
        for hand in (-1,1):
            if body.near:
                body.box(CAST,(pivot,.538,hand*.897),(2*span+.43,.213,.183))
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
