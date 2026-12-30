"""Use the road SUV's actual panels and seating for the local patrol."""
import json
from pathlib import Path
import subprocess
from collections import defaultdict

from fleet_rescue import letters
from service_parts import (add_wheels, white, red, blue, seal, steel, coal, black, lightbar,
                           chrome, amber, aluminium, rubber, plate)

silver = "#bdc3c6"
trim = "#222427"
paints = {
    "trim":trim, "rubber":rubber, "interior":coal, "lining":"#6a6b68", "plastic":coal,
    "steel":steel, "chrome":aluminium, "suede":"#454748", "welt":trim, "webbing":black,
    "dash":"#36383a", "mirror":"#969d9e", "taillight":"brake", "headlight":"head",
    "plate_yellow":plate, "red":red, "reverse":white, "amber":amber, "lens":"glass",
    "carpet":black, "screen":"#415e65", "bowl":chrome, "bulb":"head", "bowl_amber":amber,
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


def stripe(m, poly):
    # The silver rectangles break the edge of the continuous blue band.
    for y,paint in ((.602,silver),(1.01,blue),(3,silver)):
        band,poly=split(poly,1,y)
        if len(band)>2:
            m.face(paint,band)
        if len(poly)<3:
            return


def panels(m, triangle):
    if min(p[0] for p in triangle) > .86 and min(p[1] for p in triangle) > .798:
        outside,inside = split(triangle,0,1.076)
        for axis,limit,keep_left in [(1,.882,False),(2,-.704,False),(2,.704,True)]:
            if len(outside)>2:
                stripe(m,outside)
            a,b = split(inside,axis,limit)
            inside,outside = (a,b) if keep_left else (b,a)
        if len(outside)>2:
            stripe(m,outside)
        if len(inside)>2:
            m.face(blue,inside)
        return
    outer = abs(sum(p[2] for p in triangle)) > 2.22
    if not outer or not m.near:
        stripe(m, triangle)
        return
    rest=triangle
    for edge in (-1.053,-.123,.914):
        before,rest=split(rest,0,edge-.003)
        if len(before)>2:
            stripe(m,before)
        gap,rest=split(rest,0,edge+.003)
        if len(gap)>2:
            m.face(seal,gap)
        if len(rest)<3:
            break
    if len(rest)>2:
        stripe(m,rest)


class Surface:
    """Outer hit on the paint at a glyph corner, indexed in 10 cm cells."""
    def __init__(self):
        self.grid = defaultdict(list)

    def add(self, tri):
        a,b,c = tri
        det = (b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1])
        if abs(det)<1e-8:
            return
        def cells(axis):
            keys=[int(p[axis]*10) for p in tri]
            return range(min(keys),max(keys)+1)
        for i in cells(0):
            for j in cells(1):
                self.grid[i,j].append((a,b,c,det))

    def depth(self,x,y,side):
        best=0
        for a,b,c,det in self.grid[int(x*10),int(y*10)]:
            u=((x-a[0])*(c[1]-a[1])-(y-a[1])*(c[0]-a[0]))/det
            v=((y-a[1])*(b[0]-a[0])-(x-a[0])*(b[1]-a[1]))/det
            if min(u,v,1-u-v)>=-.0001:
                best=max(best,side*((1-u-v)*a[2]+u*b[2]+v*c[2]))
        return best


def patrol(m, scratch, level):
    script=Path(__file__).parent.parent/"scripts/service-shell.ts"
    data=scratch/"patrol.json"
    subprocess.run(["node",str(script),level,str(data)],check=True)
    skin,hood=Surface(),Surface()
    for name,part in json.loads(data.read_text()).items():
        points=list(zip(*[iter(part["p"])]*3))
        for i,j,k in zip(*[iter(part["i"])]*3):
            tri=[points[i],points[j],points[k]]
            if name=="paint":
                panels(m,tri)
                if m.near:
                    skin.add(tri)
                    if min(p[0] for p in tri)>.91:
                        hood.add([(z,x,y) for x,y,z in tri])
            else:
                colour=paints.get(name,trim)
                if not m.near and colour=="cabglass":
                    colour="#28333c"
                m.face(colour,tri)
    if m.near:
        m.seats=[[.034,.676,hand*.406,1.549,.27] for hand in (-1,1)]
        m.seats.extend([[-.973,.698,hand*.43,1.537,.27] for hand in (-1,1)])
        for tri in letters("POLIZEI"):
            for hand in (-1,1):
                pts=[(.392+hand*u*.87,.804+v*.162) for u,v in tri]
                vertices=[(x,y,hand*(skin.depth(x,y,hand)+.005)) for x,y in pts]
                if min(abs(p[2]) for p in vertices)>.71:
                    m.face(white,vertices)
            pts=[(-u*1.061,1.713-v*.236) for u,v in tri]
            top=[(x,hood.depth(z,x,1)+.006,z) for z,x in pts]
            if min(p[1] for p in top)>.82:
                m.face(white,top)
        for hand in (-1,1):
            for i in range(-16,17):
                for y in (.621,.991):
                    pts = [(i*.129 + du,y+dv) for du,dv in ((-.055,-.017),(.055,-.017),(.055,.017),(-.055,.017))]
                    strip = [(x,h,hand*(skin.depth(x,h,hand)+.0035)) for x,h in pts]
                    if min(abs(p[2]) for p in strip)>.844 and max(abs(p[2]) for p in strip)<.992:
                        m.face(silver,strip)
            for x in (-.81,.086):
                z=hand*skin.depth(x,1.025,hand)
                m.box(black,(x,1.025,z),(.177,.037,.023),.01)
                m.box(chrome,(x,1.031,z+.014*hand),(.158,.024,.021),.009)
        if m.detail==3:
            m.tube(black,(-.867,1.662,0),(-.926,1.949,0),.005,8)
    lightbar(m,.036,1.664,1.276)
    return add_wheels(m,[(1.434,.383,.809,.238),(-1.328,.383,.813,.238)],False)
