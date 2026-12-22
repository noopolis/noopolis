"""Berlin 481/482, classic bicolour sliding doors. Dimensions in rail metres."""
from math import cos, sin, tau

from fleet_mesh import Model, black, glass, rim, rubber, steel
from br481_cab import bogies, cab

SEAL = "#15191b"
DRIP = "#913135"
BAND = "#781d28"


class Enamel(Model):
    """Use only the brushed strip in atlas cell 1. Keep the speckled area out of the paint."""
    def __init__(self, spec, near, leaf=False):
        super().__init__(near)
        self.yellow = spec["livery"]["body"]
        self.red = spec["livery"]["foot"]
        self.offset = spec["floor"] if leaf else 0
        self.displays = []

    def cushion(self, x, y, z, ceiling, floor):
        # The same reservation, backrest and cushion extents as the shared coach seat.
        self.seats.append([round(v,4) for v in (x,y,z,ceiling,floor)])
        self.box("#365975",(x,y-.055,z),(.42,.11,.43))
        self.box("#35546d",(x-.198,y+.245,z),(.09,.52,.43))
        for hand in (-1,1):
            self.side(steel,x,y-.245,z+hand*.0375,.075,.326)

    def export(self, name):
        _, parts = super().export(name)
        if self.near:
            for i, (label, points, fields, triangles) in enumerate(parts):
                if label in (self.yellow+"|0", self.red+"|0", DRIP+"|0", BAND+"|0"):
                    # Baked, car-local gradients: satin enamel above the sill, dustier below.
                    def finish(x, y, z):
                        level = y+self.offset
                        clean = min(1, max(0, (level-.5)/1.28))
                        return (.095+.038*sin(1.7*x), .13+.72*clean, .60-.16*clean, .08)
                    parts[i] = (label[:-1]+"1", points, [finish(*p) for p in points], triangles)
                elif label in ("glass|0", "cabglass|0"):
                    # Uniform atlas region (no horizontal step bands) and smooth sky reflection.
                    rough, metal = (.48, .04) if label == "cabglass|0" else (.40, .06)
                    uv = [(.25, .5, rough, metal) for _ in points]
                    parts[i] = (label, points, uv, triangles)
                elif label in ("#11191e|0", "#15191b|0"):
                    # Matte window gaskets avoid sharp specular flicker on rolled cab bevels.
                    parts[i] = (label, points, [(.25, .5, .82, .03) for _ in points], triangles)
                elif label in ("#d4d8d2|0", "#eceee6|0", "#4b545b|0", "#727e86|0", "#96b2be|0", "#426480|0"):
                    # Matte cabin interior surfaces keep cab brightness even across viewing angles.
                    parts[i] = (label, points, [(.25, .5, .78, .03) for _ in points], triangles)
        return name, parts


def window(body, x, z, hand, panel, opening, width, radius=.115):
    """Solid reveal around a single transparent pane. No backing plate behind the glass."""
    low, high, panel_width = panel
    bottom, top = opening
    def loop(w, b, t, r, depth):
        points = []
        for side, y, up in ((1,t,1),(-1,t,1),(-1,b,-1),(1,b,-1)):
            arc = [(0,r),(.293*r,.293*r),(r,0)] if side==up else [(r,0),(.293*r,.293*r),(0,r)]
            for dx, dy in arc:
                points.append((x+side*(w/2-dx), y-up*dy, z+hand*depth))
        return points
    border = loop(width, bottom, top, radius, .008)
    # Use one corner per outside corner, with a fan to the seal's quarter arc.
    corners = [(x+sign*panel_width/2,y,z) for sign,y in ((1,high),(-1,high),(-1,low),(1,low))]
    for i, corner in enumerate(corners):
        for k in (3*i,3*i+1):
            body.face(body.yellow, [corner, border[k], border[k+1]])
        other = corners[(i+1)%4]
        body.face(body.yellow, [corner, other, border[(3*i+3)%12], border[3*i+2]])
    bead = loop(width-.052,bottom+.026,top-.026,radius-.026,.019)
    pane = loop(width-.104,bottom+.052,top-.052,radius-.052,-.009)
    body.skin(rubber,[border,bead],False)
    body.skin(SEAL,[bead,pane],False)
    body.face(glass,pane)


def disc(body, paint, x, y, z, r):
    body.face(paint,[(x+r*cos(a*tau/8),y+r*sin(a*tau/8),z) for a in range(8)])


def door(spec, near):
    leaf = Enamel(spec,near,True)
    h, w = spec["doorHeight"], spec["doorWidth"]/2
    joint = 1.49-spec["floor"]
    if not near:
        leaf.side(leaf.red,0,joint/2,0,w,joint)
        leaf.side(leaf.yellow,0,(joint+h)/2,0,w,h-joint)
        leaf.side("#263746",0,1.16,.024,w-.18,1.07)
        return leaf
    # The leaf's origin follows the moving foot. The fixed sill stays on the car.
    leaf.box(leaf.red,(0,joint/2,0),(w-.028,joint,.034))
    window(leaf,0,.017,1,(joint,h,w-.028),(.575,h-.083),w-.119,.087)
    leaf.side(SEAL,0,joint,.024,w-.023,.033)
    for sign in (-1,1):
        leaf.box(rubber,(sign*(w/2-.009),h/2,0),(.018,h,.05))
        leaf.side("#efc56f",sign*(w/2-.023),1.145,.023,.009,1.215)
    leaf.side(black,0,.032,.024,w-.024,.064)
    leaf.side(steel,0,.082,.022,w-.04,.027)
    leaf.side(BAND,0,.116,.021,w-.04,.032)
    leaf.side(rubber,0,h-.021,.022,w-.018,.042)
    # Recessed illuminated request button, stainless bezel and two arrow heads.
    for paint, r, z in [(SEAL,.077,.025),(steel,.063,.029),("#94d349",.049,.033),(black,.034,.036)]:
        disc(leaf,paint,0,.368,z,r)
    for sign in (-1,1):
        leaf.face(rim,[(sign*x,y,.039) for x,y in ((.024,.368),(.005,.384),(.005,.352))])
    return leaf


def lower(body, x, length, z, base, access):
    hand = 1 if z>0 else -1
    def panel(paint, low, high, depth=0):
        body.side(paint,x,(low+high)/2,z+hand*depth,length,high-low)
    panel(body.red,base+.14,1.47)
    panel(SEAL,1.47,1.505)
    panel(BAND,base,base+.14)
    if not body.near:
        return
    panel(rubber,base,base+.045,.009)
    panel(DRIP,base+.085,base+.156,.006)
    panel("#9b2932",1.45,1.47,.007)
    # Water runs from the bottom corners of each reveal and tapers on the sill.
    for side in (-1,1):
        stream = x+side*(length/2-.182)
        for i in range(2):
            u = stream+.031*i
            depth = z+hand*.005
            end = 1.325-.27*(.5+.5*sin(u*13+i*5))
            body.face("#af2931",[(u,1.446,depth),(u+.022+.012*i,1.446,depth),(u+.027,end,depth)])
    if access and length>1.3:
        # Inspection cover with recessed lower edge and quarter-turn latch.
        mid = x-length*.24
        body.side(BAND,mid,1.253,z+hand*.006,.395,.32)
        body.side(body.red,mid,1.258,z+hand*.011,.372,.295)
        body.side(steel,mid+.138,1.259,z+hand*.016,.024,.027)


def side_bays(body, spec, start, end, hand):
    span = end-start
    count = max(1,round(span/spec["pitch"]))
    step, z = span/count, hand*spec["width"]/2
    if not body.near:
        x = (start+end)/2
        lower(body,x,span,z,spec["underside"],False)
        body.side(body.yellow,x,2.2275,z,span,1.445)
        for bay in range(count):
            body.side("#23313b",start+(bay+.5)*step,2.135,z+hand*.015,step-.23,1.08)
        return
    for bay in range(count):
        x = start+(bay+.5)*step
        lower(body,x,step,z,spec["underside"],bay==0)
        width = step-spec["pillar"]
        window(body,x,z,hand,(1.505,2.95,step),(1.547,2.77),width)
        # Top ventilator rail, with a bright lip only on its upper edge.
        body.side(black,x,2.49,z+hand*.006,width-.09,.048)
        body.side(steel,x,2.516,z+hand*.009,width-.1,.01)
        if bay:
            body.side("#a9783b",x-step/2,2.227,z+hand*.005,.011,1.437)
            body.side(BAND,x-step/2,1.04,z+hand*.005,.011,.85)
        # Seat positions and order match the fleet's reservation sheet.
        floor, seat, cross = spec["floor"],spec["floor"]+.46, hand*(spec["width"]/2-.431)
        for dx in ([0,.61] if step>1.64 else [0]):
            body.cushion(x+dx,seat,cross,spec["height"]-.174,floor-.094)
        if bay%2==0:
            along = x-step*.38
            body.tube("#d1a739",(along,floor,z*.49),(along,3.04,z*.49),.021,5)


def threshold(body,spec,x,hand):
    w, y, z = spec["doorWidth"],spec["floor"],hand*spec["width"]/2
    body.side(body.red,x,(y+spec["underside"])/2,z,w,y-spec["underside"])
    if not body.near:
        return
    body.box(rubber,(x,y-.068,z-hand*.045),(w,.132,.188))
    body.box(steel,(x,y-.019,z-hand*.019),(w,.035,.16))
    body.side("#ebaf43",x,y-.059,z+hand*.052,w-.028,.027)
    body.side(BAND,x,y-.176,z+hand*.009,w,.078)
    for dx in (-1,1):
        body.box(rubber,(x+dx*(w/2+.021),y+.975,z-hand*.026),(.042,1.95,.084))
        body.side(steel,x+dx*(w/2+.05),y+.97,z+hand*.016,.014,1.93)
    body.box(black,(x,y+1.972,z-hand*.016),(w+.072,.044,.114))


def coach(spec, driving, near):
    body = Enamel(spec,near)
    half = spec["cab" if driving else "middle"]/2
    start, end = -half+.085, half-(spec["nose"] if driving else .085)
    height, width, floor = spec["height"],spec["width"],spec["floor"]
    length, middle = end-start,(end+start)/2
    inset = half-spec["doorInset"]
    if driving:
        cab(body,spec,end,half)
    for x in ([start] if driving else [start,end]):
        body.box(rubber,(x,1.954,0),(.1,2.97,width-.035))
        if near:
            for i in (-1,0,1):
                for hand in (-1,1):
                    body.side(black,x+.045*i,1.93,hand*(width/2+.009),.024,2.86)
    body.box("#66625e",(middle,floor-.052,0),(length,.104,width-.056))
    body.box("#676969",(middle,height-.087,0),(length,.174,width-.364))
    for hand in (-1,1):
        z = hand*width/2
        cursor = start
        for doorway in (-inset,inset):
            side_bays(body,spec,cursor,doorway-spec["doorWidth"]/2,hand)
            threshold(body,spec,doorway,hand)
            cursor = doorway+spec["doorWidth"]/2
        side_bays(body,spec,cursor,end,hand)
        # Continuous cantrail and rolled roof shoulder, turning away from the sky.
        bands = [(2.95,0),(3.043,0),(3.071,0),(3.257,0),(3.285,0),(3.37,0),
                 (3.446,.014),(3.513,.057),(height,.182)]
        paints = [body.yellow,SEAL,body.red,SEAL,body.yellow,body.yellow,body.yellow,"#868b88"]
        if not near:
            bands = [bands[k] for k in (0,2,3,5,8)]
            paints = [body.yellow,body.red,body.yellow,"#868b88"]
        for (low,a),(high,b),paint in zip(bands,bands[1:],paints):
            body.face(paint,[(x,y,z-hand*d) for x,y,d in ((start,low,a),(end,low,a),(end,high,b),(start,high,b))])
        if near:
            body.box(rubber,(middle,3.351,z+hand*.013),(length,.035,.028))
            body.side(steel,middle,3.367,z+hand*.03,length,.009)
            if driving:
                body.box(rubber,(inset,3.153,z+hand*.018),(2.106,.371,.065),.016)
                body.side("#080e12",inset,3.153,z+hand*.055,2.056,.322)
                body.displays.append(dict(at=[inset,3.153,z+hand*.064],right=[hand,0,0],width=1.94))
    if near:
        for index in (-1,1):
            x = middle+index*length*.27
            body.box("#6e7477",(x,height+.058,0),(2.32,.128,width*.54),.048)
            for hand in (-1,1):
                body.side(black,x,height+.06,hand*(width*.27+.004),1.93,.079,3)
            for dx in (-.68,0,.68):
                body.face(steel,[(x+dx+u,height+.135,z)
                                 for u,z in ((-.26,-.655),(.26,-.655),(.26,.655),(-.26,.655))])
            body.box("#43484b",(middle+index*2.35,.551,0),(4.1,.62,2.17))
    bogies(body,spec,half)
    return body
