from fleet_fronts import front, stepped_floor
from fleet_mesh import Model, black, glass, rim, rubber, steel, white
from fleet_nyc_bus import nyc_cab, nyc_rear, nyc_roof_and_sides


def pantograph(spec, up, near):
    frame = Model(near)
    height = spec["height"]
    contact = spec.get("contact", 5.5) if up else height+.29
    rise = contact-height
    if not near:
        frame.tube(black,(.65,height,0),(-.65,height+rise*.53,0),.06,3)
        frame.tube(black,(-.65,height+rise*.53,0),(.32,contact-.07,0),.05,3)
        frame.box(black,(.32,contact-.035,0),(.11,.07,1.56))
        return frame
    for side in (-1, 1):
        across = side*.34
        for along in (-.72,.72):
            frame.box("#844339", (along,height+.07,across), (.13,.14,.13))
        frame.box(steel, (0,height+.13,across), (1.62,.08,.08))
        knee = (-.65,height+rise*.53,across)
        frame.tube(black, (.65,height+.16,across), knee, .047)
        frame.tube(steel, knee, (.32,contact-.07,across), .033)
        frame.tube(steel, (-.41,height+rise*.51,across), (.51,contact-.07,across), .021)
    for along in (.28,.54):
        frame.box(black, (along,contact-.032,0), (.07,.064,1.56))
    return frame


def door(spec, near):
    leaf = Model(near)
    if spec.get("steps"):  # The leaf reaches down over the steps
        leaf.box(spec["livery"]["door"], (0,-.17,0), (spec["doorWidth"]/2-.012,.34,.036))
    width, height = spec["doorWidth"]/2, spec["doorHeight"]
    if near:
        paint = spec["livery"]["door"]
        leaf.box(paint, (0,height*.16,0), (width-.012,height*.32,.036))
        leaf.box(paint, (0,height*.97,0), (width-.012,height*.06,.036))
        for side in (-1,1):
            leaf.box(paint,(side*width*.465,height*.63,0),(width*.07-.012,height*.62,.036))
            leaf.box(black,(side*width*.4025,height*.63,0),(width*.055,height*.62,.044))
            leaf.box(black,(0,height*(.63+side*.295),0),(width*.75,height*.03,.044))
        leaf.side(glass,0,height*.63,0,width*.75,height*.56,2)
    else:
        leaf.side(spec["livery"]["door"],0,height/2,0,width-.012,height)
        leaf.side("#304656",0,height*.63,.026,width*.75,height*.56)
    if near:
        leaf.side(rubber,0,.06,.025,width-.012,.096)
        leaf.side("#f5b634",0,.125,.024,width-.012,.025)
        leaf.side(rim,width*.35,.49,.024,.047,.18)
        leaf.side("#a3da64",width*.35,.53,.026,.037,.045)
        leaf.side(white,0,height*.78,.029,.21,.068,7)
    return leaf


def cab(body, spec, start, end, lower, upper):
    paint = spec["livery"]
    nose = paint.get("nose",paint["body"])
    half, roof = spec["width"]/2, spec["height"]
    pointed = spec.get("form") == "pointed"
    belt = lower if not pointed else 1.65
    cap = min(upper+.24,roof-.26) if not pointed else roof-.47
    depth = end-start
    tip = half*(.36 if pointed else .89)
    def ring(level, reach, width):
        return [(start,level,-half),(reach-.12,level,-width),(reach,level,-width*.82),
                (reach,level,width*.82),(reach-.12,level,width),(start,level,half)]
    base = spec["underside"]
    body.skin(nose,[ring(base,end-.13,tip*.93), ring(base+.15,end,tip),ring(belt,end-.025,tip)],False)
    crown = end-depth*(.8 if pointed else .25)
    screen = ring(cap,crown,half*.89)
    body.skin(black,[ring(belt,end-.025,tip),screen],False)
    body.skin(paint["body"],[screen,ring(roof-.13,crown-.06,half*.92),ring(roof,crown-.19,half*.82)],False)
    body.face(paint["roof"],ring(roof,crown-.19,half*.82))
    body.end("head",end+.002,base+.24,0,tip*.68,.05)
    if not body.near:
        return
    for hand in (-1,1):
        body.end(black,end+.004,base+.36,hand*tip*.62,tip*.32,.19)
        body.end("head",end+.01,base+.37,hand*tip*.62,tip*.24,.09)
        body.tube(steel,(end-.011,belt+.08,hand*tip*.44),(crown+.11,cap-.12,hand*half*.61),.018)
        body.box(rubber,(start+.24,belt+.34,hand*(half+.07)),(.24,.31,.16),.055)
        body.tube(steel,(start+.2,belt+.36,hand*half*.86),(start+.2,belt+.36,hand*(half+.1)),.03)
    def wind(fraction, width, offset):
        along = end-.025+(crown-end+.025)*fraction+offset
        level = belt+(cap-belt)*fraction
        return [(along, level, half*width*hand) for hand in (1,-1)]
    body.face("#365163",wind(.06,.68,.012)+wind(.79,.62,.012)[::-1],2)
    if spec.get("dynamicDisplay"):
        body.face(black,wind(.82,.56,.014)+wind(.965,.56,.014)[::-1],0)
        mid_f = .8925
        along_m = end-.025+(crown-end+.025)*mid_f+.026
        level_m = belt+(cap-belt)*mid_f
        rake = ((end-.025)-crown)/(cap-belt)
        body.displays.append(dict(at=(round(along_m,4),round(level_m,4),0.0),right=[0,0,-1],
                                  width=round(half*1.04,4),height=round(min(.19,(cap-belt)*.115),4),rake=round(rake,4)))
    else:
        body.face("#ffca66",wind(.82,.53,.014)+wind(.965,.53,.014)[::-1],spec["display"])
    if spec.get("bus") and len(spec["rows"])>1:
        # The upper deck looks out above the destination blind.
        lower, upper = spec["rows"][1]
        def upper_screen(level, width, offset):
            along = crown-.06*(level-cap)/(roof-.13-cap)+offset
            return [(along, level, half*width*hand) for hand in (1,-1)]
        for colour, border, offset in [(black,.065,.009),("#365163",0,.014)]:
            extent = .703+border/2
            body.face(colour,upper_screen(lower-border,extent,offset)+upper_screen(upper+border,extent,offset)[::-1],2)
    body.end(black,end+.012,base+.14,0,.38,.15,6)
    body.box(black,(end-.03,base+.017,0),(.06,.11,half*1.35))


def windows(body, spec, start, end, hand, levels):
    if end-start <= .02:
        return
    width, height, paint = spec["width"],spec["height"],spec["livery"]
    mid, length, cross = (start+end)/2, end-start, hand*width/2
    bottom = spec["underside"]
    def wall(colour, low, high):
        if high>low:
            body.side(colour,mid,(low+high)/2,cross,length,high-low)
    for index,(lower,upper) in enumerate(levels):
        band = paint.get("band",paint["body"])
        if isinstance(band,list):
            band = band[min(index,len(band)-1)]
        wall(paint["body"],bottom,lower-.082)
        wall(band,lower-.082,lower)
        wall(band,upper,upper+.082)
        bottom = upper+.082
        count = max(1,round(length/spec["pitch"]))
        step = length/count
        post = min(step*.3, spec["pillar"])
        if not body.near:
            wall("#20323f",lower,upper)
            continue
        for bay in range(count):
            centre = start+(bay+.5)*step
            level = (lower+upper)/2
            body.side(glass,centre,level,cross,step-post,upper-lower,2)
            for sign in (-1,1):
                body.box(band,(centre+sign*(step/2-post/4),level,cross),(post/2,upper-lower,.068))
                body.side(black,centre+sign*(step/2-post/2),level,cross+hand*.015,.038,upper-lower)
                body.side(steel,centre,level+sign*((upper-lower)/2-.02),cross+hand*.015,step-post,.022)
            body.side(black,centre,upper-.22,cross+hand*.018,step-post,.037)
            floor = spec["floor"] if not index else lower-.55
            ceiling = levels[index+1][0]-.605 if index+1<len(levels) else height-.174
            seat = min(floor+.46,ceiling-.93)
            if step>.63 and seat>.27:
                for seat_along in ((centre, centre+.61) if step>1.64 else (centre,)):
                    if spec.get("nyc"):
                        if hand > 0 and any(door - spec["doorWidth"]/2 - .60 < seat_along < door + spec["doorWidth"]/2 + .24 for door in spec.get("doorways", ())):
                            continue
                        if any(.56 <= axle - seat_along < .90 for axle in spec["axles"]):
                            continue
                    over_wheel = spec.get("bus") and not index and floor < .98 and any(abs(seat_along - axle) < .76 for axle in spec["axles"])
                    seat_y = min(1.13, ceiling-.93) if over_wheel else seat
                    body.seat(seat_along,seat_y,hand*(width/2-.431),spec.get("seat","#386483"),ceiling=ceiling,floor=floor-.094)
            if bay%2==0:
                body.tube("#d1a739",(centre-step*.38,floor,cross*.49),(centre-step*.38,upper+.1,cross*.49),.021,5)
    wall(paint["body"],bottom,height-.13)
    foot = paint.get("foot")
    if foot:
        body.side(foot,mid,spec["underside"]+.115,cross+hand*.004,length,.23)
    stripe = paint.get("stripe")
    if stripe:
        body.side(stripe["color"],mid,stripe["y"]+stripe["h"]/2,cross+hand*.008,length,stripe["h"])
    if body.near and length>1:
        body.side(paint.get("brow",black),mid,height-.22,cross+hand*.008,length,.085)
        body.side(rim,mid,spec["underside"]+.029,cross+hand*.012,length,.029)
        if spec["model"]=="gvb-15g":
            body.side("#2356a9",mid,.718,cross+hand*.014,length,.046)


def coach(spec, driving, near):
    body = Model(near)
    paint, bus = spec["livery"], spec.get("bus",False)
    half = spec["cab" if driving else "middle"]/2
    height, width, floor = spec["height"],spec["width"],spec["floor"]
    start, end = -half+(.03 if bus else .085), half-(spec["nose"] if driving else .085)
    middle, length = (start+end)/2,end-start
    depth = spec["underside"]
    doorways = spec.get("doorways")
    if doorways is None:
        offset = half-spec["doorInset"]
        doorways = [0] if spec.get("centreDoors") else [-offset,offset] if spec["doors"]>1 else [-offset]
    if driving:
        if spec.get("nyc"):
            nyc_cab(body,spec,end,half,spec["rows"][0][0],spec["rows"][0][1])
        elif spec.get("rounded"):
            front(body,spec,end,half)
        else:
            cab(body,spec,end,half,spec["rows"][0][0],spec["rows"][0][1])
    else:
        body.box(black,(end-.01,(height+depth)/2,0),(.045,height-depth,width-.05))
    body.box(black,(start+.01,(height+depth)/2,0),(.06,height-depth,width-.06))
    body.box(paint["roof"],(middle,height-.087,0),(length,.174,width),.078)
    if spec.get("steps"):
        stepped_floor(body,spec,start,end,[at for at in doorways if start<at-spec["doorWidth"]/2 and at+spec["doorWidth"]/2<end])
    else:
        body.box("#49494a",(middle,floor-.052,0),(length,.104,width-.056))
    if len(spec["rows"])>1:
        body.box("#575c5a",(middle,spec["rows"][1][0]-.56,0),(length,.09,width-.08))
    if bus:
        if spec.get("nyc"):
            nyc_rear(body,spec,half,depth,height,width)
        else:
            body.end(paint["body"],-half-.002,(height+depth)/2,0,width-.05,height-depth)
            body.end(black,-half-.004,height-.8,0,width-.22,1.18,2)
            for hand in (-1,1):
                body.end("brake",-half-.012,.88,hand*width*.42,.18,.27)
                body.end("left" if hand<0 else "right",-half-.012,1.075,hand*width*.42,.18,.07)
    for hand in (-1,1):
        cursor = start
        for doorway in ([] if bus and hand<0 else doorways):
            left,right = doorway-spec["doorWidth"]/2,doorway+spec["doorWidth"]/2
            if left<start or right>end:
                continue
            windows(body,spec,cursor,left,hand,spec["rows"])
            head = floor+spec["doorHeight"]
            if bus and len(spec["rows"])>1:
                # The doors only interrupt the lower deck.
                windows(body,{**spec,"underside":head,"floor":spec["rows"][1][0]-.55,
                        "foot":None,"stripe":None},left,right,hand,spec["rows"][1:])
            else:
                body.side(paint["body"],doorway,(height-.1+head)/2,hand*width/2,spec["doorWidth"],height-.1-head)
            if not spec.get("steps"):
                body.box(rubber,(doorway,floor-.045,hand*(width/2-.08)),(spec["doorWidth"],.09,.17))
            if bus and floor>.65:
                body.box(paint["foot"],(doorway,(floor+depth)/2,hand*(width/2-.32)),
                         (spec["doorWidth"],floor-depth,.63))
                if near:
                    for step in range(3):
                        body.box("#dea542",(doorway,depth+.135+step*.22,hand*(width/2+.011)),
                                 (spec["doorWidth"]-.06,.032,.034))
            if near and driving and doorway==doorways[-1] and head+.39<height and not spec.get("nyc"):
                body.side(black,doorway,head+.185,hand*(width/2+.011),spec["doorWidth"],.34)
                if spec.get("dynamicDisplay"):
                    body.displays.append(dict(at=(round(doorway,4),round(head+.185,4),round(hand*(width/2+.026),4)),
                                              right=[hand,0,0],width=round(spec["doorWidth"]-.12,4),height=.14))
                else:
                    body.side("#ffca66",doorway,head+.185,hand*(width/2+.019),spec["doorWidth"]-.04,.25,spec["display"])
            cursor = right
        windows(body,spec,cursor,end,hand,spec["rows"])
        if near:
            if driving and not spec.get("nyc"):
                mark = start+.61
                body.side(white,mark,spec["rows"][0][0]-.21,hand*(width/2+.018),.52,.146,6)
            for index in range(5):
                body.box("#393d42" if index%2 else black,(start+.03*index,(height+depth)/2,hand*(width/2+.011)),
                         (.031,height-depth-.13,.055))
    if spec.get("nyc"):
        nyc_roof_and_sides(body,spec,start,end,doorways)
    elif near:
        for index in (-1,1):
            centre = middle+index*length*.27
            unit = min(length*.31,2.1)
            body.box(steel,(centre,height+.07,0),(unit,.14,width*.56),.052)
            for hand in (-1,1):
                body.side(black,centre,height+.07,hand*(width*.28+.002),unit*.85,.09,3)
                for slat in range(6):
                    body.box(rubber,(centre+unit*(slat-2.5)*.11,height+.145,hand*width*.14),(.048,.014,width*.2))
            if length>6:
                body.box(black,(centre,depth-.08,0),(unit,.19,width*.62))
        if not bus:
            body.box(black,(start,.52,0),(.17,.18,.45))
    if bus:
        for axle in spec["axles"]:
            for hand in (-1,1):
                body.wheel(axle,.49,hand*(width/2-.084),.49,.25)
                if near and floor < .98:
                    by_door = hand > 0 and any(abs(axle - door_at) < .9 for door_at in doorways)
                    box_w = .26 if by_door else .62
                    box_h = 1.02 - floor
                    body.box("#49494a",(axle,floor+box_h/2,hand*(width/2-.032-box_w/2)),(1.12,box_h,box_w))
    else:
        pivots = [half-spec["pivot"],-half+spec["pivot"]]
        if spec["articulated"]:
            pivots = [half-spec["pivot"]] if driving else [half]
        for pivot in pivots:
            body.box(rubber,(pivot,spec["wheel"],0),(spec["wheelbase"]+.37,.37,1.61))
            for hand in (-1,1):
                for axle in (-1,1):
                    along = pivot+axle*spec["wheelbase"]*.5
                    body.wheel(along,spec["wheel"],hand*.718,spec["wheel"],.14)
                    if near:
                        body.box(steel,(along,spec["wheel"],hand*.867),(.24,.23,.12),.03)
    return body
