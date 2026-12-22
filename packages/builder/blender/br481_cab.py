"""Formed cab surround, windscreen, coupling and running gear of the Berlin class 481."""
from math import cos, sin, tau

from fleet_mesh import Model, black, rubber, steel

GASKET = "#11191e"
CAST = "#4b4a47"
EDGE = "#77746b"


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
        body.face("#99b6c4",[left[0],right[0],right[1],left[1]])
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


def cab(body,spec,start,end):
    width, h = spec["width"]/2, spec["height"]
    base = spec["underside"]
    if body.near:
        windscreen(body,end)
    else:
        # Distant cab meets the same two shoulders as the close screen.
        edge = end-.325-.042*1.46**2
        body.face("#26384b",[(edge-.16*(y-1.62),y,z) for y,z in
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
        for low,high,paint in [(1.505,3.043,body.yellow),(3.043,3.071,GASKET),
                               (3.071,3.257,body.red),(3.257,3.285,GASKET),(3.285,3.468,body.yellow)]:
            body.face(paint,[(start,low,z),corner(low),corner(high),(start,high,z)])
        shoulder = (end-.83,3.575,side*1.46*.91)
        shoulders.append(shoulder)
        body.face(body.yellow,[(start,3.468,z),corner(3.468),shoulder,(start,h,z-side*.182)])
        if body.near:
            # Driving door, drop light, quarter glass, service hatch and recessed grab.
            for x in (start+.03,start+.706):
                body.side(GASKET,x,1.928,z+side*.006,.017,2.218)
            def port(paint,x,y,w,height,depth,r=.061):
                body.face(paint,[(x+dx,y+dy,z+side*depth) for dx,dy in
                    [(-w/2,-height/2+r),(-w/2+r,-height/2),(w/2-r,-height/2),(w/2,-height/2+r),
                     (w/2,height/2-r),(w/2-r,height/2),(-w/2+r,height/2),(-w/2,height/2-r)]])
            port(GASKET,start+.354,2.177,.524,1.413,.003)
            port("#405968",start+.354,2.179,.431,1.314,.011)
            body.side(rubber,start+.354,2.413,z+side*.019,.461,.043)
            body.side(GASKET,start+.703,1.419,z+side*.01,.092,.936)
            body.tube("#d1a342",(start+.703,.988,z+side*.045),(start+.703,1.833,z+side*.045),.018)
            body.side(black,start+.354,.87,z+side*.012,.57,.046)
            body.side("#7c2d2b",start+.117,1.199,z+side*.015,.154,.055)
            body.side(steel,start+.117,1.209,z+side*.02,.117,.023)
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
