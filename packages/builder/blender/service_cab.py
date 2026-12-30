"""Rounded commercial cabs with open glazing and the fleet seat contacts."""
import math
from service_parts import (white, coal, seal, rubber, steel, aluminium, chrome, black, amber,
                           pad, mirror, step, round_lamp, plate, shell)


def seat(m, x, y, z, floor, ceiling):
    m.seats.append([x, y, z, ceiling, floor])
    pad(m, coal, (x,y-.074,z), (.48,.139,.454),.065)
    pad(m, "#414952", (x+.014,y-.012,z), (.404,.024,.313),.043)
    pad(m, coal, (x-.211,y+.204,z), (.117,.542,.444),.056)
    pad(m, "#434953", (x-.153,y+.206,z), (.027,.399,.3),.012)
    for sign in (-1, 1):
        m.tube(steel, (x-.217,y+.46,z+sign*.077), (x-.217,y+.57,z+sign*.077),.009)
        pad(m, seal,(x-.118,y+.034,z+.239*sign),(.053,.102,.034),.012)
    pad(m, coal, (x-.215,y+.579,z), (.14,.163,.284),.055)
    m.box(black, (x,y-.20,z), (.34,.147,.374),.026)


def dash(m, x, floor, belt, half, driver):
    pad(m, coal, (x,belt-.19,0),(.436,.37,half*1.83),.09)
    pad(m, "#414850", (x-.036,belt-.01,0),(.48,.079,half*1.89),.092)
    pad(m, black,(x-.211,belt-.001,driver),(.208,.122,.469),.082)
    if m.detail==3:
        m.end(seal,x-.225,belt-.15,0,.374,.222)
        m.end("#426273",x-.232,belt-.13,0,.268,.122)
        for y in (-.053,-.235):
            for i in range(-3,4):
                m.end(steel,x-.232,belt+y,i*.041,.03,.008)
        for z in (-.127,.127):
            m.tube(steel,(x-.32,belt-.018,driver+z),(x-.326,belt-.018,driver+z),.058,16)
            m.tube(black,(x-.327,belt-.018,driver+z),(x-.335,belt-.018,driver+z),.05,16)
        for z in (-.73,.73):
            for j in range(5):
                m.end(black,x-.28,belt-.025+j*.012,z,.134,.006)
    wheel = (x-.42,belt-.074,driver)
    m.tube(black,(x-.17,belt-.268,driver),wheel,.058,12)
    path=[(wheel[0]+.077*math.cos(i*.25*math.pi/3),wheel[1]+.161*math.cos(i*.25*math.pi/3),
           driver+.175*math.sin(i*.25*math.pi/3)) for i in range(24)]
    for i,pt in enumerate(path):
        m.tube(black,path[i-1],pt,.018,8)
        if i in (6,12,18):
            m.tube(coal,pt,wheel,.023)
    pad(m, black, wheel,(.089,.091,.171),.033)
    m.box(rubber,(x-.341,floor+.008,driver),(.45,.016,.423))


def arch(m, x, z, r, bottom, belt, paint):
    """The painted wing stops at the tyre, including the dark inner return."""
    side=1 if z>0 else -1
    n=[8,12,20,36][m.detail]
    start=math.asin(max(-1,min(1,(bottom-r)/(.085+r))))
    curves=[]
    for offset,depth in [(0,-.196),(.001,0),(.027,.009),(.049,0)]:
        curves.append([(x+(r+.055+offset)*math.cos(start+(math.pi-2*start)*i/n),
                        r+(r+.055+offset)*math.sin(start+(math.pi-2*start)*i/n),z+side*depth) for i in range(n+1)])
    curves.append([(u, belt,z) for u,_,_ in curves[-1]])
    for j in range(4):
        for i in range(n):
            m.face(paint if j>0 else seal, [curves[j][i],curves[j][i+1],curves[j+1][i+1],curves[j+1][i]])
    m.face(black,curves[0])
    return curves[-1][-1][0],curves[-1][0][0]


def cab(m, tow, stripe):
    lower_paint = white if tow else stripe
    rear, nose, top, belt = (2.095,4.399,2.669,1.565) if tow else (.733,2.933,2.217,1.309)
    lower= .38 if tow else .30
    hood=0 if tow else .516
    back,front=rear+.19,nose-.31-hood
    width=1.073 if tow else 1.005
    roof=width-.073
    floor,contact,driver=(1.017,1.38,3.18) if tow else (.473,.867,1.42)
    axle,r=(3.27,.39) if tow else (2.054,.37)
    shell(m,coal,[(rear,lower,floor,1.467),(nose-.08,lower,floor,1.467)],.055)
    for side in (-1,1):
        pad(m,lower_paint,((nose+rear)/2,belt-.149,side*(width-.054)),(nose-rear,.3,.108),.049)
    pad(m,lower_paint,(nose-.09,belt-.17,0),(.184,.316,2*width),.075)
    pad(m,white,((front+rear)/2,top-.074,0),(front-rear+.169,.149,2*roof+.029),.121,4)
    pad(m,coal,((front+rear)/2,top-.158,0),(front-rear+.125,.027,2*roof),.079)
    m.box(white,(rear+.035,(top+belt)/2,0),(.097,top-belt,2*roof),.038)
    if not tow:
        shell(m,white,[(front-.08,belt-.1,belt+.054,width*1.97),
                       (nose-.137,belt-.209,belt-.042,width*1.947),
                       (nose-.023,belt-.231,belt-.118,width*1.78)],.055)
    glass= "cabglass" if m.near else "#20323c"
    btm=nose-hood-.043
    for side in [-1,1]:
        z=side*width
        m.face(glass,[(rear+.165,belt,z*.98),(btm-.099,belt,z*.98),
                      (front-.087,top-.126,side*roof),(rear+.165,top-.126,side*roof)])
        m.face(white,[(rear,belt-.015,z*.983),(back,belt-.015,z*.983),
                      (back,top-.09,side*roof),(rear,top-.09,side*roof)])
        for paint,t in [(seal,.068),(white,.051)]:
            shift=.026 if paint==white else 0
            m.tube(paint,(btm-.045+shift,belt-.056,z*.95+shift*side),(front-.042+shift,top-.104,side*roof*.96+shift*side),t,12)
        m.tube(black,(back,belt,z*.984),(back,top-.124,side*roof),.017)
        m.tube(black,(back,belt,z*.985),(btm-.068,belt,z*.985),.018)
        if m.detail>0:
            m.tube(black,(btm-.322,belt,z*.981),(front-.123,top-.11,side*roof),.017)
            mirror(m,btm-.259,belt+.236,side,width)
        lo,hi=arch(m,axle,z,r,lower,belt-.224,lower_paint)
        for a,b in [(rear,lo),(hi,nose-.052)]:
            m.box(lower_paint,((a+b)/2,(belt-.224+lower)/2,z*.978),(b-a,belt-.224-lower,.05),.012)
        for u in (rear+.132,btm-.151):
            m.side(seal,u,(belt+r*2+.123)/2,z+side*.007,.008,belt-r*2-.123)
        bands = [(.213,.14,stripe),(.105,.024,stripe)] if tow else [
            (.157,.043,"#efbb53"),(.215,.045,white),(.271,.035,"#efbb53")]
        for y,h,paint in bands:
            m.side(paint,(nose+rear-.09)/2,belt-y,z+side*.009,nose-rear-.147,h)
        if m.detail>=1:
            pad(m,seal,(rear+.314,belt-.287,z+side*.007),(.174,.059,.041),.016)
            m.side(amber,nose-.191,belt-.362,z+side*.013,.10,.045)
            step(m,rear+.285,lower+.123,z,.517,.191)
            if tow:
                step(m,rear+.285,lower+.386,z,.517,.19)
    # The screen bows out between both pillars.
    panes=12 if m.near else 4
    rings=[]
    for i in range(panes+1):
        k=2*i/panes-1
        rings.append([(btm+.044*(1-k*k),belt,width*.936*k),
                      (front+.018*(1-k*k),top-.125,roof*.955*k)])
    for i in range(panes):
        m.face(glass,rings[i]+rings[i+1][::-1])
    if m.near:
        # The lower cab is hollow above the floor.
        for hand in (-1,1):
            seat(m,driver,contact,.48*hand,floor,top-.18)
            x=btm-.02
            m.tube(black,(x+.035,belt+.022,.68*hand),(x+.065,belt+.103,.04*hand),.009)
        dash(m,btm-.119,floor,belt,width,-.48)
    px=nose+.012
    m.box(coal,(nose-.064,(belt-.21+lower)/2,0),(.162,belt-.21-lower,width*1.899),.057)
    m.end(seal,px+.011,belt-.56,0,1.24,.459 if tow else .394)
    for i in range(6 if m.near else 3):
        m.box(steel if tow else aluminium,(px+.034,belt-.737+i*(.07 if m.near else .16),0),(.041,.032,1.236),.012)
    for face in [-1,1]:
        round_lamp(m,"head",px+.034,belt-.543,.805*face,.305,.199,1)
        round_lamp(m,amber,px+.03,belt-.684,.805*face,.291,.051,1)
        m.box(lower_paint,(nose-.016,belt-.336,.824*face),(.108,.177,.391),.036)
    pad(m,steel if tow else chrome,(nose-.012,lower+.143,0),(.218,.265,width*2.045),.068)
    m.end(black,nose+.099,lower+.128,0,.563,.17)
    m.end(plate,nose+.103,lower+.128,0,.521,.119)
    m.end(stripe,nose+.005,belt-.203,0,width*1.82,.123)
