"""Rounded driver's cabs and stepped doorways for the trains that stop in the detailed Berlin Hauptbahnhof."""
from bisect import bisect

from fleet_mesh import black, rim, rubber, steel, white

# Per front: roundness in plan, and from the bottom up (level, how far the front lies behind the tip, half width factor).
BLUFF = (3.0, ((0.0, .16, .93), (.16, .03, .98), (.42, 0, 1), (.62, 0, 1), (.86, .01, 1), (.98, .02, 1), (1.14, .05, 1), (1.26, .09, 1), (1.95, .36, 1), (2.62, .62, 1),
               (2.74, .67, 1), (3.12, .84, .995), (3.55, 1.06, .985), (3.86, 1.34, .965), (4.02, 1.72, .93), (4.09, 2.12, .88)))
BULLET = (2.15, ((0.0, .78, .86), (.13, .30, .95), (.32, .06, .99), (.56, 0, 1), (.78, .05, 1), (.98, .19, 1), (1.2, .48, 1), (1.42, .92, 1),
                 (1.62, 1.42, 1), (1.98, 2.36, 1), (2.36, 3.36, .995), (2.58, 3.92, .99), (2.86, 4.62, .97), (3.1, 5.2, .945), (3.3, 5.7, .91), (3.44, 6.1, .87)))
# Cells across half the front, from the middle to the side
ACROSS = (0, .2, .4, .56, .68, .8, .9, .97, 1)


def _paint(pointed, livery, level, across):
    """What covers the front at a height over the underside and a place from the middle (0) to the side (1)."""
    if pointed:
        if 1.42 < level < 2.86 and across < .56:
            return "cabglass" if 1.62 < level < 2.58 else black
        if .78 < level < .98:
            return livery["stripe"]["color"]
        if .56 < level < .78 and .56 < across < .8:
            return "head"
        return livery["nose"] if level > .13 else "#9da3a8"
    if 1.14 < level < 3.12 and across < .97:
        if 1.26 < level < 2.62 and across < .9:
            return "cabglass"
        return black
    if .62 < level < .86 and .56 < across < .9:
        return "head" if across < .8 else black
    if level < .16:
        return black
    return livery["nose"] if level < 1.14 else livery["body"]


def front(body, spec, start, end):
    pointed = spec["form"] == "pointed"
    livery, half, base = spec["livery"], spec["width"]/2, spec["underside"]
    power, levels = BULLET if pointed else BLUFF
    stretch = (spec["height"]-base)/levels[-1][0]
    if not body.near:
        levels = levels[::2] + (levels[-1:] if len(levels) % 2 == 0 else ())
    across = ACROSS if body.near else ACROSS[::2]
    marks = [-u for u in across[:0:-1]] + list(across)

    def ring(level, back, wide):
        reach = max(end-back-start, .04)
        return [(start+reach*(1-abs(u)**power)**(1/power), base+level*stretch, u*half*wide) for u in marks]

    rings = [ring(*level) for level in levels]
    for (low, high), (first, last) in zip(zip(levels, levels[1:]), zip(rings, rings[1:])):
        for index in range(len(marks)-1):
            paint = _paint(pointed, livery, (low[0]+high[0])/2, abs(marks[index]+marks[index+1])/2)
            body.face(paint, [first[index], last[index], last[index+1], first[index+1]][::-1])
    body.face(livery["roof"], rings[-1][::-1])
    body.face(black, rings[0])
    if not body.near:
        return

    def at(level, side, out=.012):
        """Point on the front at a height over the underside."""
        k = min(max(bisect([entry[0] for entry in levels], level), 1), len(levels)-1)
        (l0, b0, w0), (l1, b1, w1) = levels[k-1], levels[k]
        f = (level-l0)/(l1-l0)
        reach = end-(b0+(b1-b0)*f)-start
        return (start+reach*(1-abs(side)**power)**(1/power)+out, base+level*stretch, side*half*(w0+(w1-w0)*f))

    wiper = (1.45, 2.4) if pointed else (1.2, 2.3)
    for hand in ((1,) if pointed else (-1, 1)):
        body.tube(rubber, at(wiper[0], hand*.12, .03), at(wiper[1], hand*.34, .03), .016)
    if not pointed:
        # Destination over the window, and the coupler below
        low, high = 2.72, 3.04
        for right, left in zip(marks, marks[1:]):
            if max(abs(left), abs(right)) <= .4:
                body.face("#ffca66", [at(low, left), at(low, right), at(high, right), at(high, left)], 12)
        body.box(black, (end-.02, base+.2, 0), (.3, .26, .5), .06)
        body.box(steel, (end+.1, base+.2, 0), (.16, .18, .3), .04)
        for hand in (-1, 1):
            body.box(rubber, (start+.3, base+1.95, hand*(half+.07)), (.2, .5, .12), .05)
        body.side(white, start-.02, 1.2, half+.004, .02, .02)
    else:
        body.box(black, (end-1.3, base+.02, 0), (.5, .1, half*1.1))
        body.tube(rim, at(.99, -.5, .004), at(.99, .5, .004), .006)


def stepped_floor(body, spec, start, end, doorways):
    """Floor with two inner steps at each door, down towards the platform."""
    floor, half, wide = spec["floor"], spec["width"]/2, spec["doorWidth"]
    rise, tread, count = .17, .27, 2
    inner = half-tread*count
    body.box("#49494a", ((start+end)/2, floor-.052, 0), (end-start, .104, 2*inner))
    cursor = start
    for doorway in [*doorways, None]:
        stop = end if doorway is None else doorway-wide/2
        if stop > cursor:
            for hand in (-1, 1):
                body.box("#49494a", ((cursor+stop)/2, floor-.052, hand*(inner+half-.028)/2), (stop-cursor, .104, half-.028-inner))
        if doorway is None:
            break
        for hand in (-1, 1):
            for step in range(count):
                top, out = floor-rise*(step+1), inner+tread*(step+.5)
                body.box("#575c5a", (doorway, (top+spec["underside"])/2, hand*out), (wide, top-spec["underside"], tread))
                if body.near:
                    body.box("#f5b634", (doorway, top+.004, hand*(out+tread/2-.03)), (wide-.04, .01, .04))
        cursor = doorway+wide/2
