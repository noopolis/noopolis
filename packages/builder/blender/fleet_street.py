import math

from fleet_mesh import Model, black, glass, rim, rubber, steel, white


def car(kind, size, near):
    body = Model(near)
    half, side, top = size["length"]/2,size["width"]/2,size["height"]
    taxi = kind in ("taxi","tall-taxi")
    van = kind in ("van","cab-over")
    saloon = kind=="sedan" or taxi
    short = kind=="kei" or kind=="cab-over"
    radius = .37 if van else .274 if short else .324
    belt = 1.14 if van else .94 if short else .889
    rear = -half+(.92 if saloon else .1)
    rear_cap = rear+(.42 if saloon else .14)
    base = half-(.19 if short else .64 if van else .99)
    front_cap = base-(.23 if short else .52 if van else .64)
    def ring(level, inset, trim):
        edge, end = side-inset, half-trim
        return [(-end+.12,level,-edge),(end-.17,level,-edge),(end,level,-edge+.17),
                (end,level,edge-.17),(end-.17,level,edge),(-end+.12,level,edge),
                (-end,level,edge-.12),(-end,level,-edge+.12)]
    body.skin("ink",[ring(.2,.07,.07),ring(.34,0,0),ring(belt-.11,0,0),ring(belt,.036,.065)],False)
    body.face(rubber,ring(.2,.07,.07))
    for sign, start, stop in [(-1,-half+.06,rear),(1,base,half-.06)]:
        body.box("ink",((start+stop)/2,belt-.055,0),(stop-start,.11,(side-.065)*2),.04)
        body.end("head" if sign>0 else "brake",sign*(half+.003),belt-.234,0,side*1.52,.04)
        body.end(black,sign*(half+.005),.44,0,side*1.31,.17,3 if near else 0)
        if near:
            body.end("#f3cc63",sign*(half+.01),.455,0,.49,.108,6)
    body.box("sign" if taxi else "ink",((front_cap+rear_cap)/2,top-.052,0),
             (front_cap-rear_cap+.04,.104,side*1.63),.046)
    for lower, upper in [(base,front_cap),(rear,rear_cap)]:
        body.face("ink" if van and lower==rear else glass,[(lower,belt,-side+.035),(lower,belt,side-.035),
                  (upper,top-.061,side*.811),(upper,top-.061,-side*.811)],2)
    if taxi:
        body.box(black,(-.064,top+.02,0),(.27,.04,.48))
        body.box("sign",(-.064,top+.105,0),(.24,.13,.43),.026)
        body.end("#fff4b1",.059,top+.103,0,.36,.1,5)
    split = front_cap-(.83 if van else .56)
    for hand in (-1,1):
        edge = hand*side
        low, high = edge-hand*.035, edge*.811
        body.face("ink" if van else glass,[(rear,belt,low),(split,belt,low),(split,top-.06,high),(rear_cap,top-.06,high)],2)
        body.face(glass,[(split,belt,low),(base,belt,low),(front_cap,top-.06,high),(split,top-.06,high)],2)
        for foot, cap in [(base,front_cap),(split,split),(rear,rear_cap)]:
            body.tube(black if cap==split else "ink",(foot,belt-.02,low),(cap,top-.06,high),.056,5)
        for sign in (-1,1):
            body.end("head" if sign>0 else "brake",sign*(half+.01),belt-.192,hand*side*.62,.29,.118)
            body.end("left" if hand<0 else "right",sign*(half+.012),belt-.28,hand*side*.71,.127,.057)
        for axle in (-half+(.98 if van else half*.37),half-(.94 if van else half*.39)):
            body.wheel(axle,radius,hand*(side-.08),radius,.225)
            if near:
                for index in range(10):
                    def arch(step):
                        return (axle+math.cos(step*math.pi/10)*(radius+.048),
                                radius+math.sin(step*math.pi/10)*(radius+.048),edge+hand*.018)
                    body.tube(rubber,arch(index),arch(index+1),.027,4)
        if near:
            body.side(rubber,0,.28,edge,.96*half,.092)
            body.side("stripe" if van or taxi else steel,0,belt-.14,edge+hand*.004,
                      half*1.81,.118 if van or taxi else .024)
            for along in [split,base-.12,rear+.12]:
                body.side(black,along,belt-.315,edge+hand*.006,.015,.47)
                body.side(rim,along+.134,belt-.237,edge+hand*.008,.136,.029)
            body.box("ink",(base-.14,belt+.095,edge+hand*.052),(.21,.117,.19),.04)
            body.end(steel,base-.248,belt+.095,edge+hand*.052,.154,.075)
            body.seat(split+.278,.69 if van else .522,hand*side*.51,"#5c5b52")
            if not van:
                body.seat(split-.55,.53,hand*side*.51,"#5c5b52")
    if near:
        body.box(black,(base-.09,belt-.08,0),(.28,.158,1.26),.023)
        if van:
            body.box("ink",(split-.04,(top+belt)/2,0),(.08,top-belt,side*1.61))
    return body


def bike(kind, saddle, near):
    body = Model(near)
    cargo, motor = kind=="cargo-bike", kind in ("moped","e-moped")
    back, front = (-.86,1.14) if cargo else (-.56,.59)
    radius = .24 if motor else .349
    for axle in (back,front):
        size = .255 if cargo and axle==front else radius
        body.wheel(axle,size,0,size,.106 if motor else .048,not motor)
    along, height = saddle
    head = .105 if cargo else .42
    pedal = (along+.159,.317,0)
    seat = (along,height-.045,0)
    bar = (head,1.1,0)
    for start,end in [((back,radius,0),pedal),((back,radius,0),seat),(pedal,seat),(pedal,(head,.795,0)),
                      ((head,.735,0),bar),((head,.795,0),(front,radius,0))]:
        body.tube("ink",start,end,.042 if motor else .023,6 if near else 4)
    if kind in ("racer-bike","bicycle"):
        body.tube("ink",(along,height-.19,0),(head,.805,0),.023)
    body.box("#653a23",seat,(.338,.09,.19),.044)
    body.tube(steel,(head,1.1,-.28),(head,1.1,.28),.018)
    body.box("head",(head+.051,1,0),(.081,.1,.092))
    body.box("brake",(back-.14,.75,0),(.065,.098,.064))
    body.box(black,(back,.699,0),(.36,.039,.18))
    if kind in ("e-bike","e-moped"):
        body.box(rubber,(back,.754,0),(.36,.091,.18))
    if motor:
        body.box("ink",(-.301,.476,0),(.771,.351,.414),.14)
        body.box(black,(.094,.254,0),(.68,.12,.43),.042)
        body.box("ink",(.428,.657,0),(.202,.663,.38),.08)
    if cargo:
        body.box("#9e653c",(.596,.456,0),(.91,.077,.64))
        for hand in (-1,1):
            body.box("#bf8348",(.596,.658,hand*.32),(.91,.41,.035))
            body.box("#946337",(.596+hand*.437,.658,0),(.035,.41,.62))
            body.side("#795038",.596,.66,hand*.34,.897,.34,4)
            body.box(rubber,(.596,.87,hand*.32),(.91,.034,.044))
    if near:
        for hand in (-1,1):
            body.tube(black,(head,1.1,hand*.25),(head-.127,1.1,hand*.29),.027)
            body.tube(steel,pedal,(pedal[0]+hand*.13,.29,hand*.096),.016)
        body.tube(steel,(back,radius,-.049),(pedal[0],.356,-.049),.021)
    return body


def boat(kind, near):
    body = Model(near)
    tour, ferry, sail = kind.startswith("tour"),kind=="ferry",kind=="sailboat"
    half, side = (18,5.52) if ferry else (10.2,2.2) if tour else (3.5,1.25)
    paint = "#296255" if "green" in kind else "#985b38" if "wood" in kind or sail else white if kind=="sloep" else "#1e4471"
    def ring(level, multiplier):
        return [(along*half*multiplier,level,across*side*multiplier) for along,across in
                [(-1,-.61),(-.91,-1),(.72,-1),(.93,-.62),(1,0),(.93,.62),(.72,1),(-.91,1),(-1,.61)]]
    body.skin(paint,[ring(-.32,.82),ring(.21,1),ring(.36,1)])
    body.skin(white,[ring(.36,1),ring(.437,1)],False)
    body.face("#bc8d58",ring(.442,.985))
    if sail:
        body.tube("#845035",(0,.4,0),(0,4.5,0),.066)
        body.face("#e9d8b8",[(-1.6,1,0),(1.2,1,.4),(.02,4.45,0),(-1.8,3.8,0)])
    if tour or ferry:
        roof = 3.2 if ferry else 1.41
        centre = -half*.08
        body.box(white,(centre,roof,0),(half*1.52,.08,side*1.62),.031)
        for hand in (-1,1):
            edge = hand*side*.78
            body.side(glass,centre,(roof+.47)/2,edge,half*1.48,roof-.47,2)
            body.end(glass,centre+hand*half*.74,(roof+.47)/2,0,side*1.56,roof-.47,2)
            body.box(paint,(centre,.51,edge),(half*1.48,.154,.082))
            for index in range(11 if near else 3):
                along = centre+half*1.48*(index/(10 if near else 2)-.5)
                body.box(rim,(along,(roof+.45)/2,edge),(.073,roof-.45,.083))
                if near:
                    body.seat(along,.39 if tour else .87,edge*.75)
                    body.box(steel,(along,roof+.04,0),(.067,.041,side*1.6))
            if near:
                body.box("#365968",(centre,roof+.042,hand*side*.36),(half*1.47,.012,side*.55))
                body.side(white,centre,.267,hand*(side+.008),2.1,.14,6)
        if ferry:
            body.box(white,(0,roof+.48,0),(5,.96,6))
            body.box("#325266",(0,roof+1.6,0),(5.2,1.3,6.2))
            body.box(white,(0,roof+2.32,0),(5.65,.16,6.6))
    elif not sail:
        for along in (-2.22,-.9,.52,1.58):
            body.box("#b07a4d",(along,.663,0),(.392,.072,1.82))
        if near:
            body.seats = [[-.9,.7,-.49],[.52,.7,.49],[1.58,.7,-.49],[-.9,.7,.49]]
            body.box(black,(-3.41,.46,0),(.32,.68,.39),.104)
            for hand in (-1,1):
                body.box("#754623",(-.34,.476,hand*1.225),(5.16,.093,.092),.03)
                body.tube(steel,(1.93,.44,hand*.98),(2.09,.818,hand*.98),.026)
            body.box(glass,(2.021,.651,0),(.047,.399,1.96))
    if near:
        for hand in (-1,1):
            for along in (-.74,-.35,.35,.68):
                centre = (half*along,.31,hand*(side+.047))
                body.tube(rubber,(centre[0],.093,centre[2]),(centre[0],.548,centre[2]),.095,8)
    return body
