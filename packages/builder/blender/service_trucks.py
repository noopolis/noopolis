"""The medical module and sliding deck share the commercial cab fittings."""
import math
from fleet_rescue import label
from service_cab import arch, cab
from fleet_mesh import rubber
from service_parts import (coal, steel, aluminium, black, chrome, amber, seal, red, orange,
                           navy, white, plate, pad, shell, round_lamp, step, lightbar, add_wheels)


def rear_label(m, text, x, y, width, height):
    from fleet_rescue import letters
    if m.near:
        for tri in letters(text):
            m.face(navy, [(x, y+v*height, u*width) for u, v in tri])


def side_compartment(m, hand, x, y, length, height, glazed=False):
    z=hand*1.148
    m.side(seal,x,y,z,length+.014,height+.014)
    bottom, top = y-height/2, y+height/2
    for a,b,paint in ((bottom,min(top,1.455),red),(max(1.455,bottom),top,white)):
        if b>a:
            m.side(paint,x,(a+b)/2,z+hand*.002,length,b-a)
    if glazed:
        m.side(seal,x,1.966,z+hand*.006,length*.7,.434)
        m.side("#284050",x,1.966,z+hand*.008,length*.65,.394)
    if m.near:
        for h in [-.379,.379]:
            m.side(steel,x-length*.5,y+height*h,z+hand*.007,.017,.089)
        m.side(black,x+length*.33,y-.061,z+hand*.006,.092,.063)
        m.side(aluminium,x+length*.33,y-.055,z+hand*.009,.074,.026)


def ambulance(m):
    cab(m,False,red)
    m.box(coal,(-.233,.398,0),(5.15,.202,1.315))
    # A 144 inch module, 90 inches across the sides. The bottom rail and
    # locker doors form the skirt around the rear wheel rather than hiding it.
    shell(m, white, [(-2.919,.904,2.673,2.175),(-2.845,.831,2.749,2.286),
                     (.667,.831,2.749,2.286),(.739,.904,2.673,2.175)],.088,4)
    bands = [(1.152,.043,"#efbb53"),(1.094,.045,white),(1.038,.035,"#efbb53")]
    for hand, lens in [(-1,"port"),(1,"starboard")]:
        z=hand*1.143
        m.side(red,-1.09,1.142,z+hand*.003,3.514,.626)
        lo,hi=arch(m,-1.985,z,.37,.398,.874,red)
        for a,b in [(-2.866,lo),(hi,.67)]:
            m.box(red,((a+b)/2,.627,z*.934),(b-a,.465,.156),.018)
            m.box(steel,((a+b)/2,.421,z),(b-a,.074,.022))
        m.box(black,(-2.42,.37,z*.86),(.033,.368,.284))
        for x in (-2.835,.657):
            m.tube(aluminium,(x,.863,z),(x,2.676,z),.019,10)
        m.side(steel,-1.089,2.673,z+hand*.004,3.456,.032)
        if m.detail:
            side_compartment(m,hand,-2.636,1.302,.316,1.59)
            side_compartment(m,hand,-1.085,.875,.692,.756)
            side_compartment(m,hand,-.365,.877,.668,.753)
            side_compartment(m,hand,.318,1.386,.606,1.786,hand==1)
            if hand==1:
                step(m,.32,.372,hand*1.083,.643,.224)
                for x in (.035,.608):
                    m.tube(steel,(x,.969,z+.027),(x,1.588,z+.027),.015,10)
        for h,w,paint in bands:
            m.side(paint,-1.09,h,z+hand*.014,3.495,w)
        if m.near:
            label(m,red,"AMBULANCE",-1.226,1.893,z+hand*.013,2.126,.238)
            label(m,navy,"911",-1.22,1.599,z+hand*.015,.416,.146)
            for x in [-2.594,-1.667,-.552,.395]:
                m.side(coal,x,2.488,z+hand*.007,.292,.169)
                m.side(lens if x< -2 or x>0 else "!fff4de",x,2.488,z+hand*.011,.26,.132)
                for q in (-.08,.08):
                    m.side(chrome,x+q,2.52,z+hand*.014,.041,.016)
            for x in [-2.606,-1.37,.418]:
                m.side(amber,x,.569,z+hand*.016,.096,.043)
        for x,face in [(.743,1),(-2.923,-1)]:
            for span in (.454,.861):
                round_lamp(m,lens,x,2.522,span*hand,.298,.137,face)
            m.end(red,x,2.348,hand*.537,1.066,.062)
            if m.near:
                for span in (.25,.98):
                    m.end(amber,x+face*.004,2.635,span*hand,.088,.032)
        x=-2.931
        m.end(seal,x,1.541,hand*.348,.692,1.762)
        m.end(white,x-.004,1.932,hand*.348,.671,.954)
        m.end(red,x-.004,1.064,hand*.348,.671,.782)
        m.end(seal,x-.009,1.923,hand*.349,.511,.611)
        m.end("#273f4b",x-.013,1.923,hand*.349,.459,.551)
        for h,w,paint in bands:
            m.end(paint,x-.016,h,hand*.51,1.001,w)
        if m.detail:
            for k in range(3):
                m.end(steel,x-.018,.856+k*.667,hand*.70,.06,.122)
            m.tube(chrome,(x-.043,1.032,hand*.146),(x-.043,1.505,hand*.146),.019,10)
            for h,colour in [(2.186,lens),(1.982,"!fff4e7"),(1.791,lens),(.913,"brake"),(.737,amber)]:
                round_lamp(m,colour,x-.012,h,hand*.909,.23,.115,-1)
            for y in (1.557,1.597):
                m.end(chrome,x-.016,y,hand*.91,.184,.023)
    m.end(plate,-2.962,.752,0,.397,.158)
    m.end(seal,-2.952,1.55,0,.014,1.742)
    rear_label(m,"AMBULANCE",-2.958,1.49,1.196,.128)
    step(m,-2.962,.483,0,.213,2.151)
    m.box(aluminium,(-2.779,.607,0),(.265,.193,2.131),.026)
    lightbar(m,1.218,2.217,1.744)
    if m.near:
        for x in [-2.273,-.266]:
            pad(m,aluminium,(x,2.779,0),(.604,.084,.646),.063)
            for i in range(-4,5):
                m.box(steel,(x+.051*i,2.824,0),(.021,.012,.518))
    return add_wheels(m,[(-1.985,.37,1.008,.255),(2.054,.37,.916,.221)])


def winch(m):
    """Cable drum behind a four-roller fairlead on the headboard."""
    m.box(coal,(1.714,1.014,0),(.422,.104,.896),.016)
    for hand in [-1,1]:
        m.box(steel,(1.726,1.145,.283*hand),(.279,.241,.043),.016)
        m.tube(coal,(1.718,1.183,.196*hand),(1.718,1.183,.233*hand),.141,20)
        m.tube(aluminium,(1.498,1.043,.193*hand),(1.498,1.233,.193*hand),.029,12)
    m.tube(steel,(1.718,1.183,-.209),(1.718,1.183,.21),.106,24)
    m.tube(orange,(1.718,1.183,-.312),(1.718,1.183,-.482),.097,16)
    for y in (1.088,1.183):
        m.tube(chrome,(1.491,y,-.149),(1.491,y,.149),.027,12)
    if m.detail==3:
        for i in range(20):
            z=-.181+i*.018
            m.tube("#626b73",(1.718,1.183,z),(1.718,1.183,z+.013),.112,24)
        m.tube(coal,(1.726,1.078,0),(1.331,1.034,0),.009,10)
        hook=[(1.294+.056*math.cos(i*.37),1.032,.056*math.sin(i*.37)) for i in range(14)]
        for a,b in zip(hook,hook[1:]):
            m.tube(amber,a,b,.012)


def hydraulics(m,side):
    z=.629*side
    m.tube(coal,(-2.811,.396,z),(-.894,.651,z),.101,14)
    m.tube(chrome,(-.895,.651,z),(-.278,.734,z),.06,14)
    for x,y in [(-2.811,.396),(-.278,.734)]:
        m.tube(steel,(x,y,z-.128),(x,y,z+.128),.076,14)
    for y in (.525,.59):
        path=[(-.54,y,z),(-.231,y+.035,z),(-.096,y-.02,z),(-.032,y-.16,z),(.216,y-.182,z)]
        for a,b in zip(path,path[1:]):
            m.tube(black,a,b,.018,8)
    pad(m,steel,(.617,.458,.895*side),(.664,.437,.352),.083)
    for x in (.415,.816):
        m.box(black,(x,.458,.895*side),(.023,.445,.362))
    m.box(coal,(1.416,.432,.858*side),(.741,.427,.416),.028)
    m.side(aluminium,1.416,.44,1.07*side,.681,.345)
    m.side(black,1.416,.514,1.074*side,.164,.065)


def flatbed(m):
    cab(m,True,orange)
    for s in (-1,1):
        m.box(coal,(-.061,.521,.479*s),(8.252,.243,.132),.012)
        m.box(steel,(-1.222,.696,.582*s),(6.423,.186,.134),.018)
        if m.detail:
            hydraulics(m,s)
    for x in (-3.45,-2.43,3.27):
        m.tube(coal,(x,.39,-.996),(x,.39,.996),.083,12)
    # A 6.48 m slidebed. The rolled edge and wheel channels finish at the
    # existing carrier height, so the load and its approach stay aligned.
    pad(m,"#788187",(-1.25,.857,0),(6.48,.169,2.26),.046)
    for s in (-1,1):
        z=1.13*s
        m.box(aluminium,(-1.25,.857,z),(6.477,.178,.043),.008)
        for at in (.489,.923):
            m.box(steel,(-1.25,.951,at*s),(6.454,.018,.062))
        for j in range(16):
            x=-4.277+j*.403
            m.side(orange if j%2==0 else white,x,.87,z+s*.023,.383,.082)
            if m.near:
                m.box(coal,(x,.947,1.057*s),(.107,.014,.047))
                if j%4==0:
                    m.side(amber,x,.792,z+s*.025,.085,.029)
        m.box(coal,(-2.921,.731,.974*s),(1.997,.066,.328),.023)
        m.box(rubber,(-3.89,.43,.979*s),(.045,.569,.325))
        if m.detail:
            # Paired stowed extension ramps slide out below the deck.
            m.box(seal,(-3.813,.713,.566*s),(1.304,.159,.557))
            for u in (-.214,.214):
                m.box(aluminium,(-3.85,.702,.566*s+u),(1.24,.104,.063))
            m.end(steel,-4.478,.716,.566*s,.487,.094)
            m.end(black,-4.486,.716,.566*s,.163,.046)
            for i in range(10):
                m.box(steel,(-4.378+i*.122,.683,.566*s),(.067,.041,.383))

        if m.detail==3:
            for j in range(72):
                x=-4.417+j*.082
                m.box("#8d9496",(x,.944,s*.713),(.023,.009,.319))
                m.box(coal,(x,.948,s*.306),(.046,.015,.056))
        for i,colour in enumerate(("brake",amber,"!ffede0")):
            round_lamp(m,colour,-4.484,.526,s*(.971-.137*i),.111,.104,-1)
    m.box(black,(-4.414,.495,0),(.141,.212,2.149),.028)
    m.end(plate,-4.495,.507,0,.52,.123)
    m.box(steel,(-4.314,.323,0),(.169,.117,2.136),.019)
    if m.detail:
        for x in (-4.037,-1.955,-.53,1.328):
            m.box(steel,(x,.732,0),(.095,.12,2.126))
    for z in (-1.038,1.038):
        m.box(orange,(1.951,1.698,z),(.098,1.562,.122),.024)
    for i in range(11):
        m.box(steel,(1.952,1.81,(i-5)*.177),(.055,1.116,.047),.012)
    for y in (1.112,1.395,2.413):
        m.box(coal,(1.951,y,0),(.103,.078,2.152),.011)
    if m.detail:
        winch(m)
    lightbar(m,2.663,2.668,1.754,coal)
    return add_wheels(m,[(-3.45,.39,.981,.301),(-2.43,.39,.981,.301),(3.27,.39,.951,.233)])
