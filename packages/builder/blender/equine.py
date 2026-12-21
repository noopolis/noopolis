"""A compact riding horse. In these units .72 is 1.60 metres at the withers."""
import math


def horse(skin):
    down = .323 if skin.low else 0
    def lower(x, y, z):
        return x, y-down, z

    # Buttock, point of hip, loin, barrel, withers and the breast between the forearms.
    trunk = [
        (-.401,.517,.564,.033), (-.384,.457,.622,.087), (-.353,.437,.664,.118),
        (-.302,.421,.694,.138), (-.246,.427,.705,.141), (-.188,.439,.69,.129),
        (-.128,.425,.681,.123), (-.064,.394,.682,.14), (.015,.371,.689,.151),
        (.082,.365,.702,.148), (.135,.37,.717,.138), (.17,.375,.72,.127),
        (.207,.386,.704,.123), (.256,.41,.651,.121), (.302,.461,.59,.087),
        (.319,.49,.553,.051), (.322,.514,.541,.026),
    ]
    # Inclined cross-sections from the shoulders through the arch to the poll.
    bend = .55 if skin.sleeping else .16 if skin.low else 0
    def neck(x, y, z):
        amount = max(0, min(1, (x-.17)*2.1+(y-.61)*1.6))
        return x+.038*bend*amount, y-down-bend*amount, z

    crest = [
        (.184,.422,.713,.097,0,-.021), (.229,.446,.738,.11,0,-.032),
        (.27,.506,.793,.103,0,-.043), (.316,.551,.861,.101,0,-.048),
        (.358,.628,.903,.087,0,-.042), (.39,.708,.921,.076,0,-.033),
        (.424,.765,.922,.068,0,-.015), (.468,.81,.901,.051), (.49,.834,.873,.032)
    ]
    if skin.low:
        skin.loft("body", trunk, 24, map_point=lower)
        skin.loft("neck", crest, 20, map_point=neck)
    else:
        sections = trunk[:11]+[(.207,.378,.72,.132,0,-.021),(.246,.415,.747,.124,0,-.043),
                               (.282,.506,.793,.108,0,-.046)]+crest[3:]
        skin.trunk(sections,1,9)
        for side in (-1,1):
            standing(skin,side)
        if skin.near:
            skin.subdivide()
        for side in (-1,1):
            for fore in (True,False):
                hoof(skin,.231 if fore else -.274,side*(.082 if fore else .086))
    def face(x, y, z):
        if skin.sleeping:
            return x+.015, y-down-.49+(.86-y)*.77, z
        return x+.038*bend, y-down-bend, z
    skin.loft("head", [
        (.399,.784,.85,.025), (.416,.753,.885,.055), (.445,.732,.915,.07),
        (.476,.713,.926,.079), (.505,.724,.907,.074), (.532,.731,.871,.066),
        (.555,.71,.84,.06), (.59,.671,.798,.052), (.622,.639,.76,.047),
        (.647,.624,.733,.052), (.669,.626,.707,.054), (.687,.646,.688,.046),
        (.692,.654,.678,.03)
    ], 20, power=.93, map_point=face)
    for side in (-1, 1):
        def place(x, y, z):
            return face(x, y, side*z)
        skin.loft("ear", [
            (.997,.421,.426,.003,side*.074), (.982,.416,.442,.011,side*.07),
            (.958,.413,.46,.017,side*.062), (.929,.422,.465,.019,side*.054),
            (.899,.438,.469,.015,side*.047),
        ], 10, vertical=True, map_point=face)
        if skin.near:
            skin.oval("earin", place(.45,.953,.074), (.009,.033,.005), tilt=.46)
            skin.path("lip", [(*place(.692,.66,.012),.002), (*place(.678,.658,.046),.003),
                              (*place(.65,.665,.054),.0025), (*place(.62,.69,.045),.0008)], 6)
            skin.oval("nose", place(.66,.691,.046), (.021,.015,.006), tilt=-.6)
            skin.oval("nostril", place(.663,.69,.05), (.013,.009,.005), tilt=-.68)
            skin.path("lid", [(*place(.48,.84,.068),.0025), (*place(.501,.852,.075),.005),
                              (*place(.522,.841,.069),.003), (*place(.532,.832,.062),.0006)], 6)
        if skin.sleeping:
            skin.oval("pupil", place(.504,.833,.075), (.021,.002,.003))
        else:
            skin.oval("pupil", place(.505,.833,.071), (.019,.014,.009), turn=-side*.22)
            if skin.near:
                skin.oval("eye", place(.508,.832,.077), (.014,.01,.004), turn=-side*.22)
                skin.oval("glint", place(.513,.838,.081), (.0035,.0029,.002), 6, 4)
        if skin.low:
            folded(skin, side)
    hair(skin, neck, face, down)


def standing(skin, side):
    # From shoulder blade to elbow, carpus, cannon and fetlock. Each row describes
    # the rear and front edge at that height, and the half width of the limb.
    for fore, sections in [(True, [
        (.67,.156,.211,.033), (.627,.13,.243,.054), (.562,.119,.279,.062),
        (.498,.116,.281,.066), (.448,.116,.259,.062), (.407,.128,.244,.056),
        (.372,.151,.239,.045), (.323,.164,.225,.033), (.257,.178,.225,.024),
        (.235,.175,.229,.026), (.211,.172,.222,.022), (.186,.178,.217,.018),
        (.118,.178,.214,.016), (.092,.17,.22,.022), (.076,.168,.218,.024),
        (.062,.185,.224,.019), (.027,.199,.246,.024)
    ]), (False, [
        (.677,-.326,-.237,.043), (.637,-.366,-.196,.069), (.572,-.38,-.16,.077),
        (.503,-.375,-.149,.074), (.453,-.349,-.142,.068), (.413,-.306,-.153,.06),
        (.375,-.282,-.189,.048), (.326,-.294,-.225,.037), (.274,-.32,-.258,.027),
        (.251,-.343,-.272,.027), (.229,-.34,-.279,.024), (.204,-.323,-.284,.019),
        (.12,-.321,-.283,.017), (.093,-.33,-.28,.022), (.076,-.333,-.28,.024),
        (.057,-.312,-.273,.02), (.028,-.301,-.254,.025)
    ])]:
        lateral = side*(.082 if fore else .086)
        rows = []
        for height,back,front,width in sections:
            bulge = 1.33 if .219 < height < .259 or .073 < height < .098 else 1.04
            half = (front-back)*.5*bulge
            centre = (back+front)*.5
            rows.append((height,centre-half,centre+half,width*bulge,lateral))
        skin.limb(side,fore,rows[4:])


def folded(skin, side):
    for fore in (True, False):
        lateral = side*(.096 if fore else .123)
        root = .193 if fore else -.272
        skin.path("leg", [(root,.248,lateral,.056), (root+.018,.153,lateral,.086),
                          (root+.104,.07,lateral,.051), (root+.149,.049,lateral,.03)])
        skin.path("foot", [(root+.144,.051,lateral,.03), (root+.225,.035,lateral,.022)])
        hoof(skin, root+.239, lateral)


def hoof(skin, centre, lateral):
    skin.loft("hoof", [(height, centre+back, centre+front, width, lateral)
                       for height, back, front, width in [
                           (.049,-.026,.018,.021), (.04,-.032,.024,.029),
                           (.012,-.032,.047,.034), (0,-.034,.05,.035)
                       ]], 12, False, True)


def hair(skin, neck, face, down):
    for index in range(18 if skin.near else 5):
        amount = index/(17 if skin.near else 4)
        angle = amount*math.pi/2
        x = .159+.281*amount
        y = .718+.218*math.sin(angle)**1.43
        spread = .076-.04*amount
        length = .146+.034*math.sin(index*4)-.067*amount
        rows = [(x,y-.018,0,.013), (x-.007,y+.006,.009,.017),
                (x-.019,y-.019,spread*.7,.018), (x-.042,y-length*.66,spread+.02,.014),
                (x-.057,y-length,spread+.034,.002)]
        skin.path("mane" if index%3 else "lock", [(*neck(a,b,c),r if skin.near else .035) for a,b,c,r in rows], 6)
    if skin.near:
        for index in range(5):
            side = (index-2)*.012
            skin.path("mane", [(*face(.442,.912,side),.012), (*face(.49,.924,side),.012),
                               (*face(.52,.9,side+.01),.009), (*face(.536,.87+index*.005,side+.02),.001)], 6)
    for index in range(11 if skin.near else 1):
        offset = (index-5)/5 if skin.near else 0
        width = .022 if skin.near else .043
        length = .51 if not skin.low else .24
        root = .604-down
        rows = [(-.36,root+.016,0,.024), (-.413,root-.014,.012*offset,width*1.35),
                (-.449-.015*math.cos(index),root-length*.28,.025*offset,width*1.32),
                (-.458-.029*math.cos(index),root-length*.58,.039*offset,width),
                (-.492-.038*math.cos(index),root-length*.89,.046*offset,width*.8),
                (-.526-.071*math.cos(index),root-length+.033*math.sin(index*2),.052*offset,.001)]
        skin.path("tail" if index%4 else "lock", rows, 7)
