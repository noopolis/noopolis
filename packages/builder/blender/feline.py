"""A short-haired house cat, in the same gait frame as the other quadrupeds."""
import math
from body_mesh import refined


def cat(skin):
    # The chest and rump share one surface with all four standing limbs.
    if skin.low:
        resting(skin)
    else:
        standing(skin)
    skull(skin)
    tail(skin)


def standing(skin):
    # Rear leg socket spans rings 1..5, front 8..12. The scapula rises
    # above the ribcage, with the narrow neck reaching forward from it.
    sections = [
        (-.392,.286,.36,.045), (-.369,.24,.407,.079), (-.328,.215,.435,.102),
        (-.27,.203,.452,.109), (-.197,.215,.453,.098), (-.129,.231,.45,.09),
        (-.064,.224,.442,.093), (.002,.21,.436,.1), (.076,.204,.433,.104),
        (.134,.199,.438,.102), (.189,.198,.449,.099), (.239,.204,.462,.095,0,-.013),
        (.284,.232,.473,.084,0,-.019), (.311,.274,.491,.079,0,-.026),
        (.343,.325,.508,.075,0,-.03), (.372,.369,.517,.067,0,-.021),
        (.389,.402,.493,.057)]
    skin.trunk(sections,1,8)
    # Height, fore/aft centre, two radii. Round upper thighs narrow into
    # an angled hock, while the forearm drops almost straight to the carpus.
    fore = [(.222,.198,.071,.04),(.197,.195,.055,.036),(.167,.202,.043,.032),
            (.124,.214,.035,.027),(.072,.221,.029,.026),
            (.047,.222,.027,.025),(.023,.233,.025,.026)]
    hind = [(.23,-.261,.107,.049),(.204,-.249,.092,.043),(.179,-.238,.074,.038),
            (.151,-.256,.055,.033),(.113,-.297,.036,.027),(.094,-.309,.031,.024),
            (.066,-.298,.025,.022),(.028,-.288,.024,.024)]
    for side in (-1,1):
        for front,rows,w in [(True,fore,.057),(False,hind,.065)]:
            skin.limb(side,front,[(y,x-rx,x+rx,rz,side*w) for y,x,rx,rz in rows])
    if skin.near:
        skin.subdivide()
    for side in (-1,1):
        paw(skin,.233,.057*side)
        paw(skin,-.288,.065*side)


def resting(skin):
    # The breast rests between the folded forelegs. In sleep the chin
    # rests against the paws, shortening the neck and rounding the back.
    trunk = [(-.382,.069,.178,.068),(-.343,.028,.226,.103),(-.276,.004,.25,.123),
             (-.164,.002,.259,.12),(-.06,.002,.247,.111),(.065,.002,.238,.115),
             (.164,.006,.224,.108),(.24,.018,.222,.101)]
    if skin.sleeping:
        trunk += [(.29,.034,.21,.091),(.33,.041,.19,.084),(.372,.063,.17,.071)]
    else:
        trunk += [(.303,.048,.253,.091,0,-.04),(.33,.107,.301,.083,0,-.041),
                  (.357,.172,.34,.076,0,-.036),(.385,.22,.33,.06)]
    skin.loft("body",trunk,18)
    for s in (-1,1):
        skin.loft("leg", [(-.354,.04,.144,.041,s*.072),(-.298,.014,.196,.059,s*.081),
                          (-.222,.002,.182,.06,s*.09),(-.137,.003,.119,.047,s*.098),
                          (-.103,.012,.07,.031,s*.095)],14)
        skin.path("leg",[(.166,.156,s*.041,.043),(.179,.081,s*.061,.042),
                         (.221,.04,s*.064,.04),(.32,.031,s*.069,.03),
                         (.408,.024,s*.054,.024)],9)
        paw(skin,.409,s*.054)
        paw(skin,-.083,s*.095)


def paw(skin,x,z):
    # A single padded paw. Indent its front edge between the four toes.
    sections = [(-.032,.013,.032,.011),(-.025,.004,.046,.023),
                (-.009,0,.052,.029),(.009,0,.05,.031),(.027,0,.043,.033),
                (.041,.001,.035,.03),(.052,.006,.026,.023),(.056,.012,.021,.012),(.057,.015,.018,.004)]
    def toes(px,py,pz):
        groove = (1+math.cos(math.pi*(pz-z)/.008))*.5
        w = max(0,1-abs(px-x-.038)/.023)
        return px-.002*w*groove, py-.002*w*groove*min(1,py/.017), pz
    skin.loft("foot",[(x+dx,lo,hi,r,z) for dx,lo,hi,r in sections],20 if skin.fine else 14,
              smooth=False,map_point=toes)


def tail(skin):
    if skin.low:
        rows = [(-.296,.167,0,.039),(-.381,.135,0,.038),(-.423,.072,-.036,.036),
                (-.409,.038,-.112,.035),(-.323,.035,-.166,.034),(-.209,.033,-.179,.032),
                (-.087,.031,-.167,.031),(.019,.028,-.16,.026),(.043,.028,-.153,.017),
                (.053,.028,-.149,.006)]
    else:
        # Gradually taper the brush, then curl the last third to one side.
        rows = [(-.309,.371,0,.039),(-.369,.397,-.002,.038),(-.413,.442,-.001,.036),
                (-.447,.514,.006,.034),(-.463,.598,.018,.032),(-.47,.688,.039,.029),
                (-.489,.755,.071,.026),(-.523,.803,.105,.023),(-.562,.818,.136,.02),
                (-.59,.809,.155,.016),(-.605,.795,.165,.011),(-.61,.787,.17,.004)]
    skin.path("tail",rows,12 if skin.fine else 9 if skin.near else 6)


# Horizontal skull sections, top down. The cheeks are widest below the
# eyes, narrowing quickly to a short chin. All face details follow this
# same surface, including the closed lids.
HEAD = [(.086,-.043,.003,.025),(.077,-.067,.038,.058),(.06,-.082,.064,.08),
        (.036,-.089,.079,.092),(.012,-.087,.08,.096),(-.01,-.081,.084,.098),
        (-.028,-.072,.089,.094),(-.045,-.055,.09,.079),(-.06,-.026,.091,.06),
        (-.071,.009,.087,.043),(-.077,.04,.078,.028),(-.078,.053,.065,.016)]


def skull(skin):
    x,y = (.385,.133) if skin.sleeping else (.358,.297) if skin.low else (.391,.478)
    skin.face_origin = x,y
    start = len(skin.points)
    rows = list(refined(HEAD)) if skin.near else HEAD
    def shape(px,py,pz):
        if px <= .008:
            return px
        # The nasal bridge projects forward between recessed orbits.
        bridge = .016*math.exp(-((py+.018)/.029)**2-(pz/.019)**2)
        orbit = .005*math.exp(-((py-.009)/.018)**2-((abs(pz)-.039)/.023)**2)
        pads = .02*math.exp(-((py+.043)/.018)**2-((abs(pz)-.02)/.022)**2)
        return px + (bridge-orbit+pads)*min(1,(px-.008)/.042)
    def surface(h,z):
        for first,last in zip(rows,rows[1:]):
            if first[0]>=h>=last[0]:
                f=(first[0]-h)/(first[0]-last[0])
                back,front,width = [a+(b-a)*f for a,b in zip(first[1:],last[1:])]
                return shape((back+front+(front-back)*math.sqrt(max(0,1-(z/width)**2)))/2,h,z)
        raise ValueError("Facial detail outside head")
    # Extra stations around the face resolve the paired whisker pads.
    segments = 42 if skin.fine else 36 if skin.near else 12
    def ring(h,back,front,w):
        points=[]
        for i in range(segments):
            angle=math.tau*i/segments
            phi=angle-.49*math.sin(angle)
            z=w*math.sin(phi)
            px=(back+front+(front-back)*math.cos(phi))/2
            points.append((x+shape(px,h,z),y+h,z))
        return points
    skin.sweep("head",[ring(*row) for row in rows])
    for side in (-1,1):
        ear(skin,x,y,side)
        eye(skin,x,y,side,surface)
    muzzle(skin,x,y,surface)
    # Fit the skull including the short coat over the cheeks.
    size = 1.07
    for i in range(start,len(skin.points)):
        px,py,pz=skin.points[i]
        skin.points[i]=(x+(px-x)*size,y+(py-y)*size,pz*size)


def ear(skin,x,y,side):
    # The bowl opens forward and slightly out. Trace the rim from root
    # to tip, then inset the warm inner surface between the folds.
    levels = [(.012,-.004,.055,.036,.034),(.044,-.006,.061,.041,.032),
              (.071,-.011,.072,.036,.026),(.093,-.015,.082,.026,.02),
              (.113,-.018,.092,.014,.013),(.123,-.02,.096,.008,.008),
              (.128,-.021,.097,.003,.003)]
    rings = []
    count = 20 if skin.near else 8
    for h,dx,z,w,d in levels:
        ring=[]
        for i in range(count):
            angle=side*math.tau*i/count
            u,v=math.sin(angle),math.cos(angle)
            bowl = d*(v-1.08*max(v,0)**3)
            ring.append((x+dx+bowl-w*u*.55,y+h,side*(z+w*u)))
        rings.append(ring)
    first = len(skin.tags)+1
    skin.sweep("ear",rings)
    if skin.near:
        for i,span in enumerate([0,2,3,3,2,0]):
            for j in range(-span,span):
                skin.tags[first+i*count+j%count]="earin"


def eye(skin,x,y,side,surface):
    # Map almond-shaped lids onto the brow. The cornea bulges forward
    # while the pupil and catchlight sit just above the iris.
    def lens(part,rx,ry,offset,cz=0,cy=0,steps=18):
        rings=[]
        for scale in (.99,.68,.28):
            ring=[]
            for i in range(steps):
                a=math.tau*i/steps
                u,v=math.cos(a),math.sin(a)
                z=.038+cz+rx*scale*u
                h=.006+cy+ry*scale*v*(1-.22*u*u)+(.19*(z-.038) if part in ("lid","eye") else 0)
                depth=.006*max(0,1-((z-.038)/.024)**2-((h-.006)/.019)**2)
                ring.append((x+surface(h,z)+depth+offset,y+h,side*z))
            rings.append(ring if side>0 else ring[::-1])
        skin.sweep(part,rings)
    if skin.sleeping:
        skin.path("pupil",[(x+surface(h,z)+.0018,y+h,side*z,r)
                           for z,h,r in [(.016,.006,.0007),(.025,.003,.0024),(.042,.003,.0029),
                                         (.056,.007,.0022),(.063,.012,.0006)]],6)
    else:
        lens("lid",.024,.017,.0007)
        if skin.near:
            lens("eye",.0215,.014,.002)
            lens("pupil",.0086,.013,.0033,-.001)
            lens("glint",.0037,.0037,.0048,side*.005-.001,.006,10)


def muzzle(skin,x,y,surface):
    # Inverted triangle at the end of the nose, over two whisker pads.
    skin.loft("nose",[(y+h,x+back,x+front,w) for h,back,front,w in [
        (-.018,.096,.107,.009),(-.022,.094,.113,.015),
        (-.027,.092,.113,.012),(-.035,.094,.109,.003)]],12,False,True)
    if not skin.near:
        return
    for side in (-1,1):
        skin.oval("nostril",(x+.111,y-.025,side*.009),(.002,.002,.0038),8,4,turn=side*.4)
        skin.path("lip",[(x+surface(h,z)+.0018,y+h,side*z,r) for h,z,r in [
            (-.033,0,.0011),(-.047,0,.0013),(-.055,.009,.0014),
            (-.058,.019,.0013),(-.056,.029,.00059)]],5)
        for i in range(5):
            skin.path("whisker",[(x+.099,y-.034-i*.004,side*(.018+i*.002),.00092),
                                 (x+.105,y-.028-i*.007,side*.054,.00076),
                                 (x+.098-i*.007,y-.026-i*.011,side*.108,.00051),
                                 (x+.082-i*.01,y-.027-i*.017,side*(.165-i*.004),.00012)],4,False)


def pigment(skin,part,point,shade,patches):
    """Shared pigment masks for tabby stripes, calico patches and pale bibs."""
    x,y,z = point
    hx,hy = skin.face_origin
    h,w = y-hy,abs(z)
    under,pattern = 0,0
    if part in ("body","leg"):
        belly = .026 if skin.low else .21
        under = max((x-.193)*7+.62-7*w, .8-w*7-(y-belly)*3)
        if part=="leg":
            under = (.084-y)*9+.6 if not skin.low else (abs(x)-.35)*7+.4
        along = x*10.1+.26*math.sin(11*y+3*x)+.12*math.sin(34*x+4*y)
        rings = y*10.4+x*.64
        blend = min(1,max(0,(belly+.032-y)/.082)) if part=="leg" else 0
        pattern = .41+.51*((1-blend)*math.cos(math.tau*along)+blend*math.cos(math.tau*rings))
        if x>.16 and y>belly:
            pattern *= min(1,.52+(y-belly)*2.5)
    elif part=="tail":
        phase = x*8.6 if skin.low else (y-x*.65)*6.7
        pattern = 1 if y>.8 else .5+.5*math.cos(math.tau*phase)
    elif part=="head":
        # Paired arches on the brow, two bars below each eye.
        if h>.021 and x>hx-.025:
            pattern = .38+.55*math.cos(math.tau*(w*28+.15*math.sin(55*h)))
        elif w>.049 and -.046<h<.006 and x>hx-.025:
            pattern = .45+.55*math.cos(math.tau*(h*39-7*w+.25))
        # The Siamese mask and the smaller tuxedo blaze nest inside
        # each other, so they can share the same field at two thresholds.
        if x>hx:
            mask = 1.15-((h+.011)/.068)**2-(w/.08)**2
            blaze = .64+max((-h-.028)*18, (.011-h*.35-w)*39)
            under = max(min(mask,.48), min(blaze,1.3-w*12))
        if h<-.023:
            shade *= 1.16
    elif part=="eye":
        shade = 1.28 if h<.007 else 1.04
    elif part=="foot":
        under = 1
    return shade/1.3, pattern, patches, under
