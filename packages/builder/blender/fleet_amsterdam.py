"""Street variants in metres, with the same saddles and steering axes as the transport package."""
from math import cos, sin, pi
from fleet_mesh import Model, black, steel, rubber, glass
from fleet_street import bike


def two_wheeler(name, saddle, near):
    cargo = name in ("bakfiets-family", "bakfiets-freight")
    motor = name == "motorcycle"
    if motor:
        m = Model(near)
        for x in (-.68, .68):
            m.wheel(x, .31, 0, .31, .155)
        m.box(black, (saddle[0]+.055, saddle[1]-.06, 0), (.65,.12,.34), .055)
        m.box("ink", (.144,.835,0), (.51,.34,.395), .16)
        m.box(black, (.026,.504,0), (.52,.41,.32), .09)
        m.box("ink", (-.556,.78,0), (.36,.18,.33), .07)
        m.box("brake", (-.75,.79,0), (.034,.063,.22))
        m.box("head", (.574,.91,0), (.12,.18,.2), .055)
        m.tube(steel, (.39,1.08,-.32), (.39,1.08,.32), .022)
        for s in (-1,1):
            m.tube(steel, (.68,.31,.096*s), (.408,1.08,.096*s), .036)
            m.tube(black, (-.68,.31,.099*s), (0,.43,.099*s), .043)
            m.tube("ink", (-.5,.795,.12*s), (.333,.455,.12*s), .034)
            if near:
                m.tube(steel, (.14,.39,.172*s), (-.68,.48,.175*s), .055)
                for j in range(6):
                    m.box(steel, (.05,.43+.033*j,.164*s), (.255,.015,.029))
    else:
        m = bike("cargo-bike" if cargo else name, saddle, near)
    if cargo:
        if name == "bakfiets-family":
            m.box("#30434a", (.419,.628,0), (.256,.072,.584), .025)
            m.box("#30434a", (.301,.775,0), (.048,.28,.579), .02)
            for s in (-1,1):
                m.tube(steel, (.76,.834,s*.299), (.76,.95,s*.299), .016)
            m.tube(black, (.76,.95,-.299), (.76,.95,.299), .019)
        else:
            for x,h in ((.398,.64),(.815,.467)):
                m.box("#c1935b", (x,.495+h/2,0), (.397,h,.548), .009)
                m.box("#eed29f", (x,.498+h,0), (.067,.009,.54))
                if near:
                    m.box("#f5f0e2", (x+.105,.5+h,0), (.103,.01,.163))
                    for s in (-1,1):
                        m.box("#80613d", (x,.69+h/2,s*.278), (.066,h-.38,.009))
    if near:
        head = .105 if cargo else .42
        for s in (-1,1):
            if motor or name in ("moped","e-moped"):
                m.tube(steel,(head,1.08,.227*s),(head+.06,1.276,.33*s),.01)
                m.box(black,(head+.06,1.283,.33*s),(.035,.081,.127),.016)
                m.box(steel,(head+.041,1.283,.33*s),(.006,.061,.099))
                m.box("#f7a743",(head+.105,.932,.23*s),(.078,.06,.06),.02)
            elif name == "omafiets":
                m.box("#684732",(-.57,.552,s*.172),(.354,.315,.142),.04)
                m.box("#a4774d",(-.57,.705,s*.172),(.37,.042,.163),.013)
            elif name == "e-bike":
                m.tube(black,(-.025,.38,.04*s),(.284,.698,.04*s),.047)
        if name in ("omafiets","e-bike","moped","e-moped","motorcycle"):
            for x,r,_,_,width,*rest in m.wheels:
                def arch(a):
                    return (x+(r+.043)*cos(a),r+(r+.043)*sin(a),0)
                for j in range(10):
                    m.tube("ink",arch(pi*(.17+.073*j)),arch(pi*(.243+.073*j)),.027 if width<.1 else .043)
    return m


def touring(near):
    # Touring profile, rescaled to a 4.55 m street car. Keep moving wheels and real seats.
    m = Model(near)
    def panel(paint, points, width):
        m.skin(paint, [[(x*3,y*3,z) for x,y in points] for z in (-width/2,width/2)])
    panel("ink",[(-.734,.153),(-.726,.281),(-.54,.339),(-.347,.35),(.36,.333),(.653,.29),(.745,.244),(.732,.143)],1.767)
    panel(glass,[(-.581,.322),(-.298,.469),(.109,.466),(.385,.329)],1.581)
    m.box("ink",(-.276,1.404,0),(1.347,.087,1.599),.037)
    m.box(black,(0,.307,0),(4.235,.123,1.84),.041)
    m.box(black,(2.21,.474,0),(.081,.219,1.272),.03)
    for s in (-1,1):
        for x in (-1.476,1.476):
            m.wheel(x,.363,.821*s,.363,.232)
        m.box("head",(2.196,.687,s*.585),(.096,.108,.462),.023)
        m.box("brake",(-2.191,.663,s*.624),(.069,.159,.466),.023)
        m.box("ink",(.594,1.044,s*.894),(.27,.123,.219),.046)
        if near:
            for x in (-.8,.287):
                m.seat(x,.59,s*.399,"#3a3430",.437,1.36,.282)
            for x,u in ((-1.715,-.887),(-.222,-.222),(1.144,.329)):
                m.tube(black,(x,.987,.786*s),(u,1.396,.786*s),.038)
            for x in (-.912,.024):
                m.box(steel,(x,.921,.891*s),(.192,.033,.039))
    if near:
        m.box("#f2c335",(2.256,.48,0),(.018,.11,.5))
        m.box("#f2c335",(-2.21,.59,0),(.018,.11,.5))
    return m
