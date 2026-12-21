import math

from fleet_mesh import Model, black, glass, rim, rubber, steel, white


def car(kind, size, near, service=False):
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
            if not service:
                body.side("stripe" if van or taxi else steel,0,belt-.14,edge+hand*.004,
                      half*1.81,.118 if van or taxi else .024)
            for along in [split,base-.12,rear+.12]:
                body.side(black,along,belt-.315,edge+hand*.006,.015,.47)
                body.side(rim,along+.134,belt-.237,edge+hand*.008,.136,.029)
            body.box("ink",(base-.14,belt+.095,edge+hand*.052),(.21,.117,.19),.04)
            body.end(steel,base-.248,belt+.095,edge+hand*.052,.154,.075)
            body.seat(split+.278,.69 if van else .522,hand*side*.47,"#5c5b52",ceiling=top-.104,floor=.14)
            if not van:
                body.seat(split-.55,.53,hand*side*.47,"#5c5b52",ceiling=top-.104,floor=.14)
    if near:
        body.box(rubber,(0,.168,0),(2*half-.42,.068,side*1.72))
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
    half, side = (18,5.52) if ferry else (10.2,2.07) if tour else (3.25,1.12)
    paint = "#296255" if "green" in kind else "#985b38" if "wood" in kind or sail else white if kind=="sloep" else "#1e4471"
    def ring(level, multiplier):
        if ferry:
            return [(hand*along*multiplier,level,hand*across*multiplier)
                    for hand in (1,-1) for along,across in [(half-2,-side),(half,-side+2),(half,side-2),(half-2,side)]]
        return [(along*half*multiplier,level,across*side*multiplier) for along,across in
                [(-1,-.61),(-.91,-1),(.72,-1),(.93,-.62),(1,0),(.93,.62),(.72,1),(-.91,1),(-1,.61)]]
    body.skin(paint,[ring(-.32,.82),ring(.21,1),ring(.36,1)],not tour)
    body.skin(white,[ring(.36,1),ring(.437,1)],False)
    body.face("#747e81" if ferry else "#bc8d58",ring(.014 if tour else .442,.985))
    if sail:
        body.tube("#845035",(0,.4,0),(0,4.5,0),.066)
        body.face("#e9d8b8",[(-1.6,1,0),(1.2,1,.4),(.02,4.45,0),(-1.8,3.8,0)])
    if ferry:
        # Two rain shelters leave the centre clear for bikes and pedestrians.
        for hand in (-1,1):
            edge = hand*(side-.27)
            body.box(white,(0,3.04,edge*.76),(25,.19,2.95),.08)
            body.side(glass,0,1.96,edge,24,1.96,2)
            body.box(white,(0,.77,edge),(24,.64,.12))
            for step in (range(-6,7) if near else (-6,0,6)):
                body.box(steel,(step*2,1.72,edge),(.083,2.61,.083))
                body.seat(step*2,.93,edge*.86)
            for end in (-1,1):
                body.box(white,(hand*14,.986,end*(side-.11)),(4,.096,.088))
                body.box(steel,(hand*16,.714,end*(side-.11)),(.12,.596,.12))
            body.box("#e4ad27",(hand*(half-.24),.83,0),(.11,.78,side*1.22))
            body.box(steel,(0,2.681,hand*3.99),(3.1,4.52,.62))
        body.box(white,(0,4.91,0),(5.4,.51,9.23),.21)
        body.box("#315067",(0,5.91,0),(4.13,1.51,6.17),.16)
        body.box(white,(0,6.73,0),(4.7,.16,6.85),.077)
        if near:
            for along in (-2.09,2.09):
                body.end("#ffcb68",along,5.65,0,2.89,.52,8)
                for across in (-2.1,-.7,.7,2.1):
                    body.box(white,(along,5.88,across),(.085,1.56,.078))
            body.tube(steel,(0,6.76,0),(0,8.17,0),.059)
            body.box(rim,(0,8.15,0),(.31,.22,1.45))
    if tour:
        roof = 1.31
        centre = -half*.08
        body.box(white,(centre,roof+.106,0),(half*1.52,.051,.23))
        body.box(white,(-half*.89,.41,0),(half*.14,.06,side*1.67))
        body.face(white,[(half*.66,.44,-side*.98),(half*.66,.44,side*.98),*ring(.44,1)[5:2:-1]])
        for hand in (-1,1):
            edge = hand*side*.78
            body.face(glass,[(centre+half*.74*x,roof+rise,across) for x,rise,across in
                             [(-1,0,edge),(1,0,edge),(1,.106,0),(-1,.106,0)]],2)
            body.box("#695848",(centre,.413,hand*side*.88),(half*1.49,.045,side*.23))
            body.box(white,(centre,roof,edge),(half*1.52,.087,.11))
            body.side(glass,centre,(roof+.47)/2,edge,half*1.48,roof-.47,2)
            body.end(glass,centre+hand*half*.74,(roof+.47)/2,0,side*1.56,roof-.47,2)
            body.box(paint,(centre,.51,edge),(half*1.48,.154,.082))
            for index in range(11 if near else 3):
                along = centre+half*1.48*(index/(10 if near else 2)-.5)
                body.box(rim,(along,(roof+.45)/2,edge),(.073,roof-.45,.083))
                if near:
                    if index<10:
                        body.seat(along+.62,.405,edge*.75,ceiling=roof+.024,floor=-.22)
                    body.tube(rim,(along,roof,edge),(along,roof+.106,0),.029,5)
            if near:
                body.side(white,centre,.267,hand*(side+.008),2.1,.14,6)
                body.box("#fa7550" if hand<0 else "#35c69a",(half*.68,.55,edge),(.18,.16,.13))
        if near:
            for index in range(12):
                def point(step):
                    angle = step*math.tau/12
                    return (-9.12,.773+.264*math.cos(angle),.264*math.sin(angle))
                body.tube(white if index%3==0 else "#f3571c",point(index),point(index+1),.065,6)
            body.seats.sort(key=lambda seat: (seat[0],seat[2]))
    elif not sail and not ferry:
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
