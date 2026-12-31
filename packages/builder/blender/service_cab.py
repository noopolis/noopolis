"""Adapt finished street vehicles. Cab stations, like the wheel rig, are in metres."""
import math
import json
from pathlib import Path
import subprocess

from service_parts import (steel, red, seal, coal, black, white, chrome, aluminium,
                           amber, orange, rubber, plate, pad, lightbar)

trim = "#222427"
paints = {
    "gap":seal, "trim":trim, "rubber":rubber, "interior":coal, "lining":"#6a6b68", "plastic":coal,
    "steel":steel, "chrome":aluminium, "suede":"#454748", "welt":trim, "webbing":black,
    "dash":"#36383a", "mirror":"#969d9e", "taillight":"brake", "headlight":"head",
    "plate_yellow":plate, "red":red, "reverse":white, "amber":amber, "lens":"glass",
    "carpet":black, "screen":"#415e65", "bowl":"head", "bulb":"head", "bowl_amber":amber,
    "window":"cabglass", "glass":"cabglass", "bowl_dark":trim, "piping":coal, "print":white,
    "needle":red, "dial":black,
}


def split(poly, axis, position):
    """Split the metal itself at a stripe. Two coplanar sheets would flicker."""
    if not poly:
        return [], []
    left, right = [], []
    a = poly[-1]
    for b in poly:
        low, high = a[axis]-position, b[axis]-position
        if low*high < 0:
            t = low/(low-high)
            cut = tuple(x+(y-x)*t for x,y in zip(a,b))
            left.append(cut)
            right.append(cut)
        if high <= 0:
            left.append(b)
        if high >= 0:
            right.append(b)
        a = b
    return left,right


def donor(m, scratch, level, vehicle):
    script=Path(__file__).parent.parent/"src/worlds/shared/three/service-shell.ts"
    data=scratch/(vehicle+"-"+level+".json")
    if not data.exists():
        subprocess.run(["node",str(script),level,str(data),vehicle],check=True)
    for name,part in json.loads(data.read_text()).items():
        points=list(zip(*[iter(part["p"])]*3))
        colour=paints.get(name,name if name=="paint" else trim)
        if not m.near and colour=="cabglass":
            colour="#28333c"
        for i,j,k in zip(*[iter(part["i"])]*3):
            yield colour,[points[i],points[j],points[k]]


def livery(m, poly, tow):
    bands = ((.925,white),(1.051,orange),(1.074,white),(1.094,orange),(3,white)) if tow else (
        (1.021,red),(1.056,"#efbb53"),(1.116,white),(1.173,"#efbb53"),(1.456,red),(3,white))
    for height,paint in bands:
        stripe,poly=split(poly,1,height)
        if len(stripe)>2:
            m.face(paint,stripe)
        if len(poly)<3:
            return


def cab(m, scratch, level, tow):
    # Keep the whole front of the delivery van through its B pillars. The box
    # or the headboard sits behind the cut, with a closed back to the cab.
    axle,scale,cut=(3.27,1.10,2.018) if tow else (2.054,1.08,.765)
    def along(x):
        return axle+(x-1.748)*scale
    for paint,triangle in donor(m,scratch,level,"van"):
        _,poly=split([(along(x),y*scale,z*scale) for x,y,z in triangle],0,cut)
        if len(poly)<3:
            continue
        if paint=="paint":
            livery(m,poly,tow)
        else:
            m.face(paint,poly)
        # Close the cross section with the donor's own contour.
        if paint=="paint" or paint==trim:
            edge=[p for p in poly if abs(p[0]-cut)<.00001]
            if len(edge)==2:
                m.face(white if tow else coal,[*edge,(cut,1.24,0)])
                if tow and m.near:
                    m.face(coal,[(cut+.004,y,z) for _,y,z in edge]+[(cut+.004,1.24,0)])
    if m.near:
        m.seats=[[along(1.039),1.037*scale,hand*.444*scale,2.044*scale,.507*scale] for hand in (-1,1)]
    # The roof drops 12 cm under each foot. Follow that slope, with a
    # horizontal top to the mounts and clearance under the rear of the bar.
    roof=2.313 if m.detail else 2.253
    for side in (-1,1):
        rings=[]
        for x,lower in ((.695,2.303),(.784,2.278),(.859,2.247),(.919,2.196)):
            rings.append([(along(x),h*scale,side*.459+z) for h,z in (
                (lower+roof-2.313,-.064),(lower+roof-2.313,.064),(roof+.041,.064),(roof+.041,-.064))])
        m.skin(coal,rings)
    lightbar(m,along(.807),roof*scale,1.48,coal if tow else steel)
    if tow:
        # The recovery bar projects beyond the bumper. Both eyes carry a hook.
        for hand in (-1,1):
            m.box(steel,(4.205,.422,hand*.572),(.446,.135,.11),.014)
            m.tube(orange,(4.327,.426,hand*.576),(4.492,.426,hand*.576),.049,12)
        pad(m,coal,(4.355,.48,0),(.171,.164,1.864),.044)
        m.end(plate,4.445,.479,0,.52,.123)


def arch(m, x, z, r, bottom, belt, paint):
    """The painted wing stops at the tyre, including the dark inner return."""
    side=1 if z>0 else -1
    n=[8,12,20,36][m.detail]
    start=math.asin(max(-1,min(1,(bottom-r)/(.085+r))))
    curves=[]
    for offset,depth in [(0,-.196),(.001,0),(.027,.009),(.049,0)]:
        curves.append([(x+(r+.055+offset)*math.cos(start+(math.pi-2*start)*i/n),
                        r+(r+.055+offset)*math.sin(start+(math.pi-2*start)*i/n),z+side*depth) for i in range(n+1)])
    curves.append([(u, belt,z) for u,_,_ in curves[-1]])
    for j in range(4):
        for i in range(n):
            m.face(paint if j>0 else seal, [curves[j][i],curves[j][i+1],curves[j+1][i+1],curves[j+1][i]])
    m.face(black,curves[0])
    return curves[-1][-1][0],curves[-1][0][0]
