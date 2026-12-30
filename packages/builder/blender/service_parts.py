"""Street-fleet fittings. Metres along the road, up and to the right."""
import math
from fleet_mesh import Model, black, rubber

white = "#eef0ef"
red = "#b91322"
amber = "#ffae25"
orange = "#dc4a12"
navy = "#143459"
coal = "#252c30"
seal = "#10171b"
steel = "#81807e"
rim = "#a19f9c"
aluminium = "#bcbab6"
chrome = "#e2e8eb"
blue = "#0755a3"
plate = "#f3cc63"


def edge(w, h, r, count):
    """Round rectangle in the local cross-section of a pressing."""
    r = min(w / 2, h / 2, r)
    for i, (sx, sy) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))):
        for j in range(count + 1):
            a = (i + j / count) * math.pi / 2
            yield sx * (w / 2 - r) + r * math.cos(a), sy * (h / 2 - r) + r * math.sin(a)


def shell(m, paint, stations, radius, count=3, ends=True):
    """Rings along the vehicle. Each station is at x, bottom, top, width."""
    rings = [[(x, (bottom+top)/2+y, z) for z, y in edge(width, top-bottom, radius, count)]
             for x, bottom, top, width in stations]
    m.skin(paint, rings, ends)


def pad(m, paint, centre, size, radius=.025, count=2):
    """A stamped cover with a bevel round its top and bottom."""
    x, y, z = centre
    w, h, d = size
    r = min(w*.47, d*.47, radius)
    b = min(r*.52, h*.29)
    rings = [[(x+u, y+v, z+t) for u, t in edge(w-2*cut, d-2*cut, r-cut, count)]
             for v, cut in ((-h/2, b), (-h/2+b, 0), (h/2-b, 0), (h/2, b))]
    m.skin(paint, rings)


def round_lamp(m, colour, x, y, z, width, height, face):
    """Recess, bright moulding, lens and raised centre on the given end."""
    def lens(paint, at, w, h):
        m.face(paint, [(x+face*at, y+v, z+u) for u,v in edge(w, h, .028, 3)])
    lens(seal, 0, width+.024, height+.024)
    lens(rim, .004, width+.012, height+.012)
    lens(colour, .008, width, height)
    if m.detail == 3:
        for i in (-1, 0, 1):
            m.end(colour if colour in ("port", "starboard") else chrome,
                  x+.011*face, y+.01, z+i*width*.26, width*.13, height*.28)


def lightbar(m, x, roof, span, idle=steel):
    for side in (-1, 1):
        m.box(black, (x, roof+.025, side*span*.31), (.245, .068, .117), .01)
    pad(m, seal, (x, roof+.065, 0), (.315, .041, span), .108)
    pad(m, idle, (x, roof+.117, 0), (.274, .096, span-.014), .101)
    for sign, paint in ((-1, "port"), (1, "starboard")):
        pad(m, paint, (x, roof+.119, sign*span*.34), (.306, .092, span*.319), .10)
        if m.detail >= 2:
            for i in range(6):
                at = sign*span*(.21+i*.043)
                m.box(steel, (x, roof+.118, at), (.308, .084, .008))
                for face in [-1, 1]:
                    m.end(paint, x+face*.156, roof+.115, at+sign*.026, .038, .054)
    pad(m, aluminium, (x, roof+.175, 0), (.297, .025, span), .105)
    for face in [-1, 1]:
        m.end(black, x+face*.143, roof+.118, 0, span*.34, .074)


def wheel(radius, width, detail, truck):
    m = Model(True)
    sides = [14, 24, 36, 56][detail]
    def ring(r, depth):
        return [(radius*r*math.cos(i*math.tau/sides), radius*r*math.sin(i*math.tau/sides), depth*width)
                for i in range(sides)]
    def turn(paint, profile):
        m.skin(paint, [ring(r,z) for r,z in profile], False)
    profile = [(.62, -.46), (.78, -.505), (.91, -.47), (.975, -.396), (1, -.33)]
    if detail >= 2:
        for z in (-.24, -.08, .08, .24):
            profile.extend(((1, z-.025), (.971, z-.018), (.971, z+.018), (1, z+.025)))
    profile.extend(((1, .33), (.975, .396), (.91, .47), (.78, .505), (.62, .46)))
    turn(rubber, profile)
    for sign in (-1,1):
        def at(v):
            return v*width*sign
        turn(steel, [(.655, .44*sign), (.668, .488*sign), (.625, .502*sign), (.581, .394*sign)])
        m.face(seal, ring(.585, sign*.393))
        m.face(aluminium, ring(.48 if truck else .245, sign*.403))
        if detail == 0:
            continue
        def spoke(a, r, s, h):
            return (radius*(r*math.cos(a)-s*math.sin(a)),radius*(r*math.sin(a)+s*math.cos(a)),at(h))
        for i in range(10):
            a = i*math.tau/10
            if truck:
                x,y,z = spoke(a, .385, 0, .412)
                m.face(coal, [(x+radius*.066*math.cos(k*math.pi/5),y+radius*.066*math.sin(k*math.pi/5),z) for k in range(10)])
            else:
                m.face(rim, [spoke(a,r,s,h) for r,s,h in ((.196,-.052,.45),(.61,-.086,.47),(.61,.025,.47),(.196,.09,.45))])
            if detail == 3:
                m.tube(chrome, spoke(a,.189,0,.427), spoke(a,.189,0,.512), radius*.027, 6)
        turn(rim, [(.25,.404*sign),(.241,.46*sign),(.219,.476*sign)])
        m.face(steel, ring(.22, .477*sign))
        m.face(black, ring(.126, .481*sign))
        m.face(aluminium, ring(.097, .485*sign))
        if detail >= 2:
            turn("#303436", [(.84, .492*sign),(.86, .49*sign)])
            for j in range(sides):
                a=j*math.tau/sides
                m.face(coal,[spoke(a,.992,-.024,.36),spoke(a,1.001,-.012,.284),
                             spoke(a,1.001,.013,.284),spoke(a,.992,.005,.36)])
    return m


def add_wheels(body, axles, truck=True):
    """Near wheels keep the existing rig. Distant wheels are part of the one body."""
    parts = {}
    for x, radius, track, depth in axles:
        key = (radius, depth)
        if key not in parts:
            parts[key] = wheel(radius, depth, body.detail, truck)
        for hand in (-1,1):
            z = hand*track
            if body.near:
                body.wheels.append([x, radius, z, radius, depth, False, list(parts).index(key)])
            else:
                for ink, faces in parts[key].faces.items():
                    body.faces[ink].extend([[(u+x,v+radius,w+z) for u,v,w in face] for face in faces])
    return {"wheel"+str(i):p for i,p in enumerate(parts.values())} if body.near else {}


def step(m, x, level, z, length, width):
    m.box(black, (x,level-.025,z), (length+.02,.075,width+.018), .016)
    m.box(aluminium, (x,level+.016,z), (length,.029,width), .009)
    if m.detail == 3:
        for j in range(4):
            m.box(steel, (x,level+.033,z+width*(j-1.5)/5), (length-.005,.009,.012))


def mirror(m, x, y, hand, width):
    z = hand*(width+.117)
    m.tube(black,(x-.1,y-.14,hand*(width-.05)),(x,y-.087,z),.023,10)
    pad(m, black,(x,y,z),(.145,.26,.139),.046)
    m.end(steel,x-.074,y+.021,z,.113,.171)
    m.end("#9daab4",x-.074,y-.081,z,.11,.027)
    m.side(amber,x,y-.027,z+.072*hand,.079,.023)
