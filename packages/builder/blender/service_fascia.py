"""Pressed front panels, bumper returns and recessed optics for the two cabs."""
from service_parts import (edge, white, black, steel, aluminium, seal, chrome, amber,
                           pad, coal, plate, shell)


def inset(m, paint, x, y, z, w, h, r, depth):
    """Rounded perimeter with a rolled edge on the forward face."""
    rings = [[(x+a,y+v,z+u) for u,v in edge(w-2*b,h-2*b,r-b,3)]
             for a,b in [(-depth,0),(0,0),(.008,.009)]]
    m.skin(paint, rings)


def headlight(m, x, y, z, side, tow):
    w, h = (.444,.255) if tow else (.399,.294)
    inset(m, black, x,y,z,w,h,.052,.086)
    inset(m, aluminium,x+.011,y,z,w-.027,h-.02,.044,.011)
    inset(m, coal,x+.02,y,z,w-.043,h-.046,.036,.01)
    if not m.near:
        m.end("head",x+.032,y,z,w-.086,h-.102)
        return
    for i in (-1,1):
        cy,cz,r = y+.014,z+i*w*.19,.074 if i!=side else .066
        for paint,advance,ratio in ((steel,.032,1),(chrome,.036,.89),(black,.04,.68),
                                    ("head",.044,.57),(white,.047,.31)):
            m.tube(paint,(x+.028,cy,cz),(x+advance,cy,cz),r*ratio,20)
    m.end("head",x+.045,y-h*.33,z,w-.091,.013)
    m.end(amber,x+.047,y,z+side*w*.402,.027,h*.61)
    if m.detail==3:
        for i in range(-2,3):
            m.end("#ffd27a",x+.05,y+i*.024,z+side*w*.402,.023,.009)


def grille(m, x, y, width, height, tow):
    inset(m, steel if tow else chrome,x,y,0,width,height,.092,.103)
    inset(m, seal,x+.01,y,0,width-.068,height-.054,.074,.013)
    if not m.near:
        for i in (-1,0,1):
            m.end(steel,x+.025,y+i*height*.24,0,width-.146,.028)
        return
    for j in range(-10,11):
        u=j*(width-.16)/20
        m.box("#384047",(x+.022,y,u),(.01,height-.116,.009))
    for j in range(-3,4):
        h=y+j*(height-.149)/6
        m.box(coal,(x+.027,h,0),(.025,.037,width-.154),.008)
        m.end(steel,x+.043,h+.013,0,width-.153,.009)
    for i in [-1,1]:
        h=y+i*height*.23
        inset(m,steel if tow else aluminium,x+.053,h,0,width-.086,.046,.017,.024)
        m.end(chrome,x+.063,h+.011,0,width-.119,.009)


def nose(m, end, lower, belt, half, paint, tow):
    top=belt-.022 if tow else belt-.066
    # The shoulder narrows on the return to each wing. The bumper projects
    # ahead of the grille and curves back into the side of the wheel arch.
    shell(m,paint,[(end-.279,lower+.066,top,2*half-.012),
                   (end-.13,lower+.026,top-.009,2*half+.004),
                   (end-.064,lower+.026,top-.032,2*half-.052),
                   (end-.021,lower+.04,top-.052,2*half-.161)],.095,5)
    y=belt-(.47 if tow else .443)
    if tow:
        inset(m,white,end+.001,belt-.204,0,1.98,.319,.082,.054)
        inset(m,"#374049",end+.014,belt-.147,0,1.671,.106,.045,.02)
        m.end(steel,end+.024,belt-.154,0,1.526,.015)
    else:
        inset(m,paint,end+.005,belt-.205,0,1.789,.121,.046,.046)
        pad(m,seal,(end-.074,belt-.127,0),(.105,.026,1.871),.041)
    grille(m,end+.002,y,1.196 if tow else 1.174,.522 if tow else .493,tow)
    edge_height = lower+.136
    pad(m,coal,(end-.096,edge_height-.05,0),(.412,.242,half*1.987),.161,5)
    pad(m,steel if tow else aluminium,(end-.075,edge_height+.058,0),
        (.386,.172,half*2.016),.165,5)
    inset(m,seal,end+.122,edge_height,0,1.147,.165,.032,.027)
    m.end(plate,end+.135,edge_height,0,.52 if tow else .372,.119 if tow else .144)
    for hand in (-1,1):
        headlight(m,end+.009,y+.021,hand*(.822 if tow else .792),hand,tow)
        if not m.near:
            continue
        z=.758*hand
        inset(m,black,end+.121,edge_height+.013,z,.264,.122,.051,.035)
        inset(m,steel,end+.133,edge_height+.009,z,.218,.088,.035,.017)
        m.end("head",end+.143,edge_height+.012,z,.155,.037)
        for k in range(3):
            m.end(steel,end+.135,edge_height-.038+k*.036,.415*hand,.287,.012)
        for k in (-1,1):
            m.end(steel,end+.137,edge_height+.037,k*.166,.008,.008)
        m.end(black,end+.035,y-.171,z,.252,.012)
