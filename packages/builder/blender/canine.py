"""Anatomical profiles in the common trot frame, fitted separately for each breed."""
from coat_detail import portrait, tail

# loin tuck, slope to croup, chest, shoulder width, neck thickness, neck carriage, head position
BUILDS = {
    "retriever": (.24,.04,1.04,.92,.99,.38,.422),
    "shepherd": (.25,.29,1,.91,1,.38,.449),
    "husky": (.19,.07,1.06,1.01,1.16,.41,.405),
    "poodle": (.41,.03,.92,.83,.72,.72,.38),
    "dachshund": (.28,.02,1.06,.81,.76,.35,.457),
    "corgi": (.12,.02,1.02,1,1.14,.42,.412),
    "beagle": (.19,.04,1.05,.95,.94,.46,.401),
    "frenchie": (.19,-.06,1.04,1.06,1.14,.26,.383),
    "terrier": (.33,.03,.98,.89,.86,.46,.409),
    "dalmatian": (.34,.04,1,.84,.83,.52,.414),
    "spaniel": (.2,.08,1,.94,1,.41,.405),
    "cat": (.23,.02,.94,.93,.84,.32,.412),
}


def pet(skin):
    fit = skin.fit
    tuck, slope, brisket, muscle, ruff, rise, hx = BUILDS[skin.name]
    leg, depth, width = fit["leg"], fit["depth"], fit["width"]*.47
    low = fit["paw"]*1.07 if skin.low else leg
    top = low+depth
    hy = top+fit["skull"]*(rise-.14 if skin.low else rise)
    if skin.sleeping:
        hy = fit["paw"]*1.65+fit["skull"]*.49
        hx += .043
    # Longitudinal loops trace the topline and underline independently.
    profile = [
        (-.396,.38,.61,.32), (-.375,.235,.79,.64), (-.318,.16,.936,.905),
        (-.251,.17,1,.98), (-.197,.205,.987,.922), (-.14,tuck,.982,.82),
        (-.081,tuck*.84,.98,.814), (.002,tuck*.42,.97,.94), (.083,.015,.98,1),
        (.152,1-brisket,1,.976), (.211,1-brisket*.995,1,.935),
        (.266,.035,.919,.863), (.314,.155,.789,.695),
        (.342,.302,.61,.46), (.349,.4,.52,.23)
    ]
    trunk = [(x,low+depth*bottom,low+depth*(high-slope*max(0,(.14-x)/.54)),width*girth)
             for x,bottom,high,girth in profile]
    # Inclination at the nape is independent of head length and chest depth.
    root = .215
    base = low+depth*.55
    throat = fit["skull"]*.612
    sections = []
    for fraction, spread, neck_width, slant in [(0,.45,.91,-.054), (.23,.42,.86,-.05),
                                                (.45,.36,.78,-.04), (.72,.33,.68,-.022),
                                                (.88,.31,.64,-.009), (1,.26,.53,0)]:
        x = root+(hx-root)*fraction
        y = base+(hy-base)*fraction
        height = depth*spread*ruff*(1-fraction)+throat*fraction
        sections.append((x,y-height,y+height,width*neck_width*ruff,0,slant if not skin.sleeping else .015))
    if skin.low:
        skin.loft("body",trunk,20)
        skin.loft("neck",sections,18)
        for side in (-1,1):
            for fore in (True,False):
                legs(skin,side,fore,low,depth,width,muscle)
    else:
        # A continuous sweep from the croup to the poll. The breast rises into
        # the throat while the nape inclines forward from the withers.
        nape = [(.251,low+depth*.032,top+.018,width*.96,0,-.038),
                (.287,low+depth*.161,top+(hy-top)*.52+.036,width*.856*ruff,0,-.054),
                (.315,low+depth*.424,hy+throat*.51,width*.795*ruff,0,-.049),
                (.342,hy-throat*1.188,hy+throat*.702,width*.708*ruff,0,-.04),
                (hx-.041,hy-throat*.924,hy+throat*.75,width*.613*ruff,0,-.022),
                (hx,hy-throat*.634,hy+throat*.51,width*.469*ruff)]
        skin.trunk(trunk[:10]+nape,1,7)
        paws = [legs(skin,side,fore,low,depth,width,muscle) for side in (-1,1) for fore in (True,False)]
        if skin.near:
            skin.subdivide()
        for paw in paws:
            paw_shape(skin,*paw)
    if skin.near and skin.name != "cat":
        section = sections[3] if skin.low else nape[3]
        x, y, high, radius, _, shear = section
        if not skin.low:
            x, y, high, radius, shear = .322, hy-throat*1.56, hy+throat*.58, radius*1.136, -.045
        skin.loft("collar", [(x+dx,y-.003+dx*.84,high+.005+dx*.84,radius+.005-dx*.27,0,shear)
                             for dx in (-.013,-.009,.003,.007)], 24, False)
    portrait(skin, hx, hy)
    tail(skin, low+depth*(.816-slope))


def legs(skin, side, fore, leg, depth, width, muscle):
    fit = skin.fit
    paw = fit["paw"]
    girth = width*muscle
    lateral = side*width*(.63 if fore else .615)
    front = .214
    rear = -.298 if skin.name != "shepherd" else -.34
    x = front if fore else rear
    if skin.low:
        end = .471 if fore else -.117
        lateral *= 1 if fore else 1.53
        skin.path("leg", [(x,leg+depth*.55,lateral*.77,girth*.48),
                          (x+.014,leg+depth*.27,lateral*.84,girth*.51),
                          (x+.059,paw*.81,lateral,paw*.66),
                          (end-.023,paw*.69,lateral,paw*.51)])
        paw_shape(skin, end, lateral, paw)
        return
    if fore:
        rows = [(.15,leg+depth*.83,.047,.212), (.18,leg+depth*.681,.09,.392),
                (.203,leg+depth*.49,.099,.46), (.192,leg+depth*.288,.09,.441),
                (.177,leg+depth*.113,.077,.374), (.176,leg*.977,.059,.334),
                (.186,leg*.812,.045,.276), (.198,leg*.57,.034,.218),
                (.2,leg*.402,.03,.193), (.198,leg*.3,.032,.205),
                (.202,paw*1.34,.026,.188), (x,paw*.735,.031,.216)]
    else:
        rows = [(-.287,leg+depth*.839,.058,.26), (-.271,leg+depth*.689,.097,.424),
                (-.26,leg+depth*.48,.115,.49), (-.25,leg+depth*.285,.115,.46),
                (-.22,leg+depth*.082,.096,.406), (-.211,leg*.92,.081,.361),
                (-.226,leg*.756,.062,.27), (rear+.025,leg*.523,.042,.216),
                (rear-.009,leg*.428,.034,.186), (rear-.01,leg*.316,.026,.161),
                (rear-.006,paw*1.31,.023,.174), (x,paw*.7,.028,.204)]
    if skin.name in ("corgi", "dachshund", "frenchie"):
        rows = rows[:7]+rows[-2:]
        if not fore:
            rows = [(xx-.034 if y>leg*.75 else xx,y,radius,spread) for xx,y,radius,spread in rows]
    if skin.name == "shepherd" and not fore:
        rows = [(xx,yy-.069*max(0,(yy-leg)/depth),rx,rz) for xx,yy,rx,rz in rows]
    if skin.name == "poodle":
        rows = [(xx,yy,rx*(1.66 if yy<leg*.43 else 1),rz*(1.86 if yy<leg*.43 else 1)) for xx,yy,rx,rz in rows]
    sections = [(y,xx-rx*muscle,xx+rx*muscle,rz*girth,lateral*(.87 if y>leg+depth*.6 else 1)) for xx,y,rx,rz in rows]
    skin.limb(side,fore,sections[4:])
    return x,lateral,paw


def paw_shape(skin, x, z, paw):
    skin.loft("foot", [(x+dx*paw, bottom*paw, top*paw, spread*paw, z)
                       for dx,bottom,top,spread in [(-.51,.19,.53,.27),(-.32,.074,.814,.53),
                                                    (.06,.047,.972,.712),(.491,.05,.79,.71),
                                                    (.927,.085,.59,.56),(1.127,.124,.38,.31)]], 10)
    if not skin.near:
        return
    skin.oval("pad", (x+.21*paw,.094*paw,z), (.622*paw,.094*paw,.577*paw), 8, 4)
    for digit in (-1.5,-.5,.5,1.5):
        cx = x+paw*(1.011-.139*abs(digit))
        cz = z+digit*paw*.365
        skin.oval("foot", (cx,paw*.331,cz), (paw*.458,paw*.325,paw*.236), 8, 5, turn=digit*.12)
        if skin.fine and skin.name != "cat":
            skin.oval("claw", (cx+paw*.389,paw*.193,cz+digit*paw*.025), (paw*.151,paw*.078,paw*.065), 6, 4, tilt=-.36)
