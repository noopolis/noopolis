"""Street response fleets. Faces, lettering and light lenses all batch with the shell."""
from functools import lru_cache

import bpy

from fleet_mesh import black, rim, rubber, steel, white
from fleet_street import car

blue = "#0756ad"
navy = "#163663"
lemon = "#ecf547"
red = "#ee3728"
orange = "#ff641d"
jade = "#008570"
sky = "#399fdf"

# Base paint, side band, lettering, service name and dispatch number.
ambulances = {
    "amsterdam": ("#ffe32a", blue, navy, "AMBULANCE", "112"),
    "berlin": (white, "#ff4527", white, "FEUERWEHR", "112"),
    "buenos-aires": (white, red, white, "SAME", "107"),
    "doral": ("#c7e954", white, "#343a32", "FIRE RESCUE", "911"),
    "evian": ("#d92520", lemon, white, "POMPIERS", "18"),
    "florence": (white, orange, blue, "AMBULANZA", "118"),
    "new-york": (white, "#c91b23", navy, "FDNY", "911"),
    "paris": ("#dc2820", lemon, white, "POMPIERS", "18"),
    "tokyo": (white, red, black, "TOKYO FIRE", "119"),
}
patrols = {
    "amsterdam": (white, blue, navy, "POLITIE"),
    "berlin": ("#bfc9d0", "#1158ac", white, "POLIZEI"),
    "buenos-aires": (sky, "#232934", white, "POLICIA"),
    "doral": (white, "#1c55ac", blue, "POLICE"),
    "evian": ("#184a99", white, white, "GENDARMERIE"),
    "florence": ("#4199d4", white, white, "POLIZIA"),
    "new-york": (white, blue, blue, "NYPD"),
    "paris": ("#657888", navy, white, "POLICE"),
    "tokyo": (white, black, white, "POLICE"),
}


@lru_cache(None)
def letters(text):
    font = bpy.data.curves.new("door type", "FONT")
    font.body = text
    font.resolution_u = 2
    font.align_x = "CENTER"
    font.align_y = "CENTER"
    obj = bpy.data.objects.new("legend", font)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.update()
    mesh = obj.to_mesh()
    points = [v.co.xy.copy() for v in mesh.vertices]
    w = max(p.x for p in points) - min(p.x for p in points)
    lo, hi = min(p.y for p in points), max(p.y for p in points)
    coords = [(p.x/w, (p.y-lo)/(hi-lo)-.5) for p in points]
    faces = [[coords[i] for i in tri.vertices] for tri in mesh.loop_triangles]
    obj.to_mesh_clear()
    bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.curves.remove(font)
    return faces


def label(body, paint, text, mid, level, cross, width, height):
    if body.near:
        direction = 1 if cross > 0 else -1
        for tri in letters(text):
            body.face(paint, [(mid+direction*x*width, level+y*height, cross) for x,y in tri])


def slash(body, paint, x, y, z, width, height, rake):
    body.face(paint, [(x+dx*width+dy*rake,y+dy*height,z)
                      for dx,dy in [(-.5,-.5),(.5,-.5),(.5,.5),(-.5,.5)]])


def bar(body, x, roof, span):
    body.box(black, (x,roof+.047,0), (.24,.09,span*.7), .022)
    body.box(steel, (x,roof+.132,0), (.257,.1,span), .025)
    for sign, lens in [(-1,"port"),(1,"starboard")]:
        body.box(lens,(x,roof+.14,sign*span*.327),(.285,.136,span*.35),.033)
        if body.near:
            for i in range(3):
                body.box(rim,(x,roof+.14,sign*span*(.22+i*.099)),(.288,.128,.009))
    if body.near:
        body.tube(black,(x-.54,roof,0),(x-.66,roof+.282,0),.009,4)


def patrol(city, body, size, base, band, ink, title):
    bar(body, .04, size["height"], 1.21)
    for sign in (-1,1):
        z = sign*(size["width"]/2+.012)
        if city == "amsterdam":
            for i in range(6):
                slash(body,blue if i%2 else red,-1.72+i*.239,.575,z,.174,.47,.289)
            label(body,ink,title,.275,.61,z,1.045,.16)
        elif city == "buenos-aires":
            body.side(band,-.13,.575,z,2.38,.47)
            slash(body,band,-1.28,.573,z,.33,.466,.35)
            label(body,ink,title,.34,.655,z*1.003,1.12,.17)
            label(body,ink,"DE LA CIUDAD",.34,.476,z*1.003,1.12,.11)
        elif city in ("berlin","tokyo","paris"):
            body.side(band,0,.574,z,size["length"]-.36,.47 if city=="tokyo" else .335)
            if city == "berlin":
                for y in (.39,.757):
                    body.side(lemon,0,y,z,size["length"]-.4,.047)
            if city == "paris":
                for i,tint in enumerate([blue,white,red]):
                    slash(body,tint,-1.22+i*.187,.571,z*1.003,.18,.42,.29)
            label(body,ink,title,.17,.58,z*1.004,1.41,.2)
        else:
            body.side(band,0,.401,z,size["length"]-.43,.09)
            if city in ("florence","new-york","evian"):
                body.side(band,0,.772,z,size["length"]-.51,.042)
            label(body,ink,title,.05,.611,z*1.002,1.56,.207)
            if city == "evian":
                for i in range(4):
                    slash(body,lemon if i%2 else red,-1.72+i*.2,.591,z,.18,.31,.16)
        if body.near:
            body.end("port" if sign<0 else "starboard",size["length"]/2+.017,.505,sign*.282,.163,.046)


def ambulance(city, body, size, base, band, ink, title, number):
    # Patient module behind the cab. The rear doors sit above a recessed step.
    half = size["length"]/2
    roof = 2.74 if city in ("berlin","new-york","doral") else 2.59
    side = 1.091 if roof>2.7 else 1.036
    front = half-2.04
    middle, length = (front-half)/2, half+front
    body.box(base,(middle,(roof+.782)/2,0),(length,roof-.782,2*side),.072)
    body.box(rubber,(-half-.026,.285,0),(.16,.103,1.74),.02)
    bar(body,front+.302,size["height"],1.43)
    for sign in (-1,1):
        z = sign*(side+.006)
        lens = "port" if sign<0 else "starboard"
        body.side(band,middle,1.052,z,length-.15,.37 if city!="tokyo" else .105)
        body.side(band,front+1.02,.925,sign*1.021,1.77,.142)
        if city == "amsterdam":
            for i in range(8):
                body.side(base,middle+(i-3.5)*.443,1.052+(.091 if i%2 else -.091),z*1.003,.444,.185)
            for i in range(4):
                slash(body,blue if i%2 else red,front-.257-i*.284,1.49,z,.172,.382,.286)
        elif city == "buenos-aires":
            body.side(jade,middle,1.882,z,length-.15,1.015)
            for i in range(6):
                slash(body,white,middle+(i-2.5)*.584,1.052,z*1.004,.087,.374,.221)
        elif city == "berlin":
            body.side(band,middle,1.889,z,length-.15,.877)
            for level in (1.33,2.403):
                body.side(lemon,middle,level,z,length-.16,.083)
        elif city in ("evian","paris"):
            for i in range(7):
                slash(body,red,middle+(i-3)*.466,1.054,z*1.004,.22,.38,.28)
        elif city == "new-york":
            body.side(band,middle,1.324,z,length-.15,.058)
        label(body,ink,title,middle-.52,1.927,z*1.006,2.023,.302)
        label(body,ink,number,front-.577,1.927,z*1.006,.826,.334)
        body.box(lens,(-half+.16,roof-.168,z),(.202,.142,.051),.02)
        body.end(lens,-half-.019,roof-.174,sign*.78,.276,.161)
        body.end(band,-half-.025,.986,sign*.486,.954,.24)
        if not body.near:
            continue
        body.end(black,-half-.024,1.883,sign*.44,.775,.666)
        body.end("#2a455b",-half-.026,1.883,sign*.44,.707,.598)
        body.end(steel,-half-.027,1.427,sign*.139,.17,.055)
        body.end(black,-half-.029,1.573,0,.016,1.648)
        body.side(steel,front-.991,1.586,z*1.009,.014,1.488)
        body.side(black,front-.877,1.444,z*1.01,.146,.048)
        for x in (front-.35,middle,-half+.455):
            body.side("#ffb027",x,.83,z*1.01,.103,.057)
        body.end(lens,half+.019,.469,sign*.33,.14,.06)
    if body.near:
        body.box(rim,(middle,roof+.072,0),(.894,.174,1.06),.062)
        for i in range(7):
            body.box(steel,(middle+(i-3)*.097,roof+.163,0),(.055,.016,.81))


def fascia(body, size, medical):
    half, side = size["length"]/2, size["width"]/2
    belt = 1.14 if medical else .889
    # Deep bumper, a separate grille with bright horizontal slats and corner lamps.
    body.box(rubber,(half-.097,.282,0),(.216,.136,side*1.83),.038)
    body.end(black,half+.017,belt-.275,0,side*.848,.231)
    for index in range(3):
        body.end(steel,half+.02,belt-.353+index*.077,0,side*.764,.014)
    for hand in (-1,1):
        body.end(black,half+.018,belt-.19,hand*side*.619,side*.365,.158)
        body.end("head",half+.021,belt-.184,hand*side*.619,side*.31,.09)
        body.side("#edaf1a",half-.244,belt-.237,hand*(side+.016),.108,.045)
        # Wing mirror with a dark lower housing, windowsill and door pull.
        x = half-(.787 if medical else 1.127)
        body.box(black,(x,belt+.078,hand*(side+.074)),(.226,.13,.199),.027)
        body.end(steel,x-.116,belt+.09,hand*(side+.074),.153,.076)
        body.side(black,.017 if not medical else half-1.534,belt-.049,hand*(side+.011),
                  size["length"]*.467 if not medical else 1.29,.033)
        body.side(steel,half-1.805 if medical else .032,belt-.116,hand*(side+.018),.159,.032)


def rescue(city, medical, sizes, near):
    kind = "van" if medical else "sedan" if city in ("tokyo","buenos-aires","florence") else "hatchback"
    size = sizes[kind]
    if not medical and city in ("doral","new-york","berlin","evian"):
        size = dict(length=4.94 if city in ("doral","new-york") else 4.65,width=1.914,height=1.712)
    style = (ambulances if medical else patrols)[city]
    body = car(kind,size,near,service=True)
    body.faces[(style[0],0)].extend(body.faces.pop(("ink",0)))
    (ambulance if medical else patrol)(city,body,size,*style)
    if near:
        fascia(body,size,medical)
    return body
