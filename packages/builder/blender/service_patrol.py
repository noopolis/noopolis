"""The local patrol retains the road car panels, doors and windows."""
from collections import defaultdict

from fleet_rescue import letters
from service_cab import split, donor
from service_parts import add_wheels, white, blue, seal, black, lightbar, chrome

silver = "#bdc3c6"


def stripe(m, poly):
    # Cut a single reflective line into the paint. It follows the door curvature.
    for y,paint in ((.602,silver),(.978,blue),(.993,white),(3,silver)):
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
    skin,hood=Surface(),Surface()
    for paint,tri in donor(m,scratch,level,"patrol"):
        if paint!="paint":
            m.face(paint,tri)
            continue
        panels(m,tri)
        if m.near:
            skin.add(tri)
            if min(p[0] for p in tri)>.91:
                hood.add([(z,x,y) for x,y,z in tri])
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
            for x in (-.81,.086):
                z=hand*skin.depth(x,1.025,hand)
                m.box(black,(x,1.025,z),(.177,.037,.023),.01)
                m.box(chrome,(x,1.031,z+.014*hand),(.158,.024,.021),.009)
        if m.detail==3:
            m.tube(black,(-.867,1.662,0),(-.926,1.949,0),.005,8)
    lightbar(m,.036,1.664,1.276)
    return add_wheels(m,[(1.434,.383,.809,.238),(-1.328,.383,.813,.238)],False)
