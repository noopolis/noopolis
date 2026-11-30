"""Rebuild the offline sign outlines with Python 3, HarfBuzz hb-vector/hb-shape
(FreeType face loader) and GLU. Run from any folder after npm install in Noopolis.
The checked-in font dependency, weight and optical size are the only font inputs.
"""
import base64
import ctypes as C
import ctypes.util
import json
import math
from pathlib import Path
import re
import subprocess
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
FONT = ROOT / "node_modules/@fontsource-variable/dm-sans"
OPTIONS = ["--face-loader=ft", "--variations=wght=825,opsz=36", "--features=-liga,-clig"]
CAP, GRID = 700, 128
COORD = C.c_double * 3
PTR = C.c_void_p
GLU = C.CDLL(C.util.find_library("GLU") or "/System/Library/Frameworks/OpenGL.framework/OpenGL")
GLU.gluNewTess.restype = PTR
for name, types in {
    "gluDeleteTess": [PTR], "gluTessProperty": [PTR, C.c_uint, C.c_double],
    "gluTessNormal": [PTR, C.c_double, C.c_double, C.c_double],
    "gluTessCallback": [PTR, C.c_uint, PTR], "gluTessBeginPolygon": [PTR, PTR],
    "gluTessBeginContour": [PTR], "gluTessVertex": [PTR, C.POINTER(C.c_double), PTR],
    "gluTessEndContour": [PTR], "gluTessEndPolygon": [PTR],
}.items():
    getattr(GLU, name).argtypes = types


def tessellate(loops, boundary=False):
    """Resolve overlapping strokes with nonzero winding before triangulating holes."""
    tess, points, memory, groups, errors = GLU.gluNewTess(), [], [], [], []
    begin = C.CFUNCTYPE(None, C.c_uint)(lambda kind: groups.append([]))
    vertex = C.CFUNCTYPE(None, PTR)(lambda index: groups[-1].append(points[index - 1]))
    edge = C.CFUNCTYPE(None, C.c_ubyte)(lambda flag: None)
    error = C.CFUNCTYPE(None, C.c_uint)(errors.append)

    @C.CFUNCTYPE(None, C.POINTER(C.c_double), C.POINTER(PTR), C.POINTER(C.c_float), C.POINTER(PTR))
    def combine(coords, inputs, weights, output):
        points.append((round(coords[0]), round(coords[1])))
        output[0] = len(points)

    for key, callback in [(100100, begin), (100101, vertex), (100103, error), (100104, edge), (100105, combine)]:
        GLU.gluTessCallback(tess, key, C.cast(callback, PTR))
    GLU.gluTessNormal(tess, 0, 0, 1)
    GLU.gluTessProperty(tess, 100140, 100131)  # GLU_TESS_WINDING_NONZERO
    GLU.gluTessProperty(tess, 100141, int(boundary))
    GLU.gluTessBeginPolygon(tess, None)
    for loop in loops:
        GLU.gluTessBeginContour(tess)
        for x, y in loop:
            point = COORD(x, y, 0)
            memory.append(point)
            points.append((x, y))
            GLU.gluTessVertex(tess, point, len(points))
        GLU.gluTessEndContour(tess)
    GLU.gluTessEndPolygon(tess)
    GLU.gluDeleteTess(tess)
    if errors:
        raise ValueError(f"GLU could not tessellate contour: {errors}")
    return groups


def flattened(path):
    chunks = re.findall(r"[A-Za-z][^A-Za-z]*", path)
    loops, points = [], []

    def curve(control):
        a, b = control[0], control[-1]
        dx, dy = b[0] - a[0], b[1] - a[1]
        dist = max((abs(dx * (a[1] - y) - (a[0] - x) * dy) for x, y in control[1:-1]), default=0)
        if dist <= 7 * math.hypot(dx, dy):
            points.append(b)
            return
        layers = [control]
        while len(layers[-1]) > 1:
            row = layers[-1]
            layers.append([((p[0]+q[0])/2, (p[1]+q[1])/2) for p, q in zip(row, row[1:])])
        curve([row[0] for row in layers])
        curve([row[-1] for row in reversed(layers)])

    for chunk in chunks:
        cmd = chunk[0]
        args = [float(n) for n in re.findall(r"-?(?:[0-9]+(?:[.][0-9]*)?|[.][0-9]+)", chunk[1:])]
        coords = list(zip(args[::2], args[1::2]))
        if cmd == "M":
            points = [coords[0]]
        elif cmd == "L":
            points.extend(coords)
        elif cmd in ("Q", "C"):
            curve([points[-1], *coords])
        elif cmd == "Z":
            loops.append([(round(x * GRID / CAP), round(y * GRID / CAP)) for x,y in points])
        else:
            raise ValueError(f"Unknown outline command {cmd}")
    return loops


def area(loop):
    return sum(x*v-u*y for (x,y),(u,v) in zip(loop, loop[1:]+loop[:1])) / 2


def clean(loop):
    result = []
    for point in loop:
        if not result or point != result[-1]:
            result.append(point)
    if result and result[-1] == result[0]:
        result.pop()
    while len(result) > 2:
        for i, p in enumerate(result):
            a, b = result[i-1], result[(i+1) % len(result)]
            if (p[0]-a[0])*(b[1]-a[1]) == (p[1]-a[1])*(b[0]-a[0]):
                result.pop(i)
                break
        else:
            break
    return result


def simplify(loop):
    # Preserve true extrema. Between them Douglas-Peucker bounds the outline
    # error to about one percent of cap height even when it merges curve knots.
    if len(loop) < 6:
        return loop
    extrema = sorted({fn(range(len(loop)), key=lambda i: loop[i][axis]) for axis in (0,1) for fn in (min,max)})
    span = min(max(p[k] for p in loop) - min(p[k] for p in loop) for k in (0,1))
    tolerance = min(1.65, span * .055)

    def chain(points):
        if len(points) <= 2:
            return points
        (ax,ay),(bx,by) = points[0],points[-1]
        dx,dy = bx-ax,by-ay
        length = dx*dx + dy*dy
        def distance(p):
            x,y = p[0]-ax,p[1]-ay
            t = min(1,max(0,(x*dx + y*dy)/length)) if length else 0
            return (x-dx*t)**2 + (y-dy*t)**2
        i = max(range(1,len(points)-1), key=lambda j: distance(points[j]))
        if distance(points[i]) <= tolerance**2:
            return [points[0], points[-1]]
        return chain(points[:i+1])[:-1] + chain(points[i:])

    result = []
    for a,b in zip(extrema,extrema[1:]+extrema[:1]):
        path = loop[a:b+1] if b>a else loop[a:]+loop[:b+1]
        result.extend(chain(path)[:-1])
    return result if len(result) >= 3 else loop


def contains(loop, point):
    x, y = point
    inside = False
    for (a,b),(c,d) in zip(loop,loop[1:]+loop[:1]):
        if (b > y) != (d > y) and x < a + (y-b)*(c-a)/(d-b):
            inside = not inside
    return inside


def components(loops):
    rings = [simplify(clean(loop)) for loop in tessellate(loops, boundary=True)]
    outlines = sorted(([r] for r in rings if area(r) > 0), key=lambda group: area(group[0]))
    for hole in (r for r in rings if area(r) < 0):
        next(group for group in outlines if contains(group[0],hole[0])).append(hole)
    for rings in outlines:
        x = min(px for ring in rings for px, _ in ring)
        y = min(py for ring in rings for _, py in ring)
        canonical = []
        for ring in rings:
            points = [(px-x,py-y) for px,py in ring]
            at = points.index(min(points))
            canonical.append(tuple(points[at:]+points[:at]))
        yield (canonical[0], *sorted(canonical[1:])), x, y


def convex_caps(triangles):
    # cityMesh fans convex faces. Merge adjacent triangles without ever
    # bridging a counter; this reduces face objects and repeated projections.
    polygons = [list(t) for t in triangles]
    while True:
        edges, merged = {}, False
        for i, polygon in enumerate(polygons):
            for j, a in enumerate(polygon):
                b = polygon[(j+1) % len(polygon)]
                if (b,a) in edges:
                    k, other_edge = edges[b,a]
                    other = polygons[k]
                    joined = polygon[j+1:]+polygon[:j+1]
                    joined += (other[other_edge+1:]+other[:other_edge+1])[1:-1]
                    turns = [area([joined[n-1],p,joined[(n+1)%len(joined)]]) for n,p in enumerate(joined)]
                    if len(set(joined)) == len(joined) and all(t >= 0 for t in turns):
                        polygons[k] = clean(joined)
                        polygons.pop(i)
                        merged = True
                        break
                edges[a,b] = i,j
            if merged:
                break
        if not merged:
            return polygons


def packed(form):
    vertices = [p for ring in form for p in ring]
    indices = {p: i for i, p in enumerate(vertices)}
    result = [len(form), *(len(loop) for loop in form)]
    result.extend(v for point in vertices for v in point)
    triangles = []
    for group in tessellate(form):
        if len(group) % 3:
            raise ValueError("Expected independent triangles")
        for i in range(0,len(group),3):
            tri = group[i:i+3]
            if area(tri):
                triangles.append(tri)
    caps = convex_caps(triangles)
    # With integer contours the signed area is exact in half-grid units.
    if sum(area(p) for p in caps) != sum(area(ring) for ring in form):
        raise ValueError("Tessellated face does not cover the outline and its holes")
    for polygon in caps:
        result.append(len(polygon))
        result.extend(indices[p] for p in polygon)
    return encoded(result)


def encoded(values):
    return base64.b64encode(bytes(values)).decode("ascii")


def shape(font, entries):
    text = "\n".join(entries) + "\n"
    cmd = ["hb-shape", *OPTIONS, "--output-format=json", str(font)]
    return [json.loads(row) for row in subprocess.check_output(cmd, input=text, text=True).splitlines()]


def main():
    letters = sorted(set(chr(i) for i in [*range(32,127), *range(160,384), 0x1e9e, 0x20ac, 0x2116,
        *range(0x2010,0x201f), 0x2022, 0x2026, 0x2122, 0x2191, 0x2193, 0x2212] if i != 173))
    sources = [FONT / f"files/dm-sans-{part}-standard-normal.woff2" for part in ("latin","latin-ext")]
    maps = [dict(zip(letters,shape(font,letters))) for font in sources]
    forms, glyphs, advances = {}, {}, {}
    for ch in letters:
        # Use a native precomposed shape where possible. The companion Latin-ext
        # font adds accented lettering from the very same optical instance.
        choice = next(((font,m[ch]) for font,m in zip(sources,maps) if len(m[ch]) == 1 and m[ch][0]["g"] != ".notdef"), None)
        if not choice:
            continue
        font, glyph = choice
        cmd = ["hb-vector", *OPTIONS, "--background=none", "--output-format=svg", str(font), "--", ch]
        svg = ET.fromstring(subprocess.check_output(cmd))
        loops = [loop for path in svg.iter("{http://www.w3.org/2000/svg}path") for loop in flattened(path.get("d"))]
        advances[ch] = glyph[0]["ax"]
        record = [round(advances[ch]*GRID/CAP)]
        for group, x, y in components(loops) if loops else []:
            record.extend([forms.setdefault(group, len(forms)), x, y])
        if len(record) > 1 or ch.isspace():
            glyphs[ch] = record
    alphabet = "".join(ch for ch in letters if ord(ch)<127 and ch in glyphs)
    pairs = [a+b for a in alphabet for b in alphabet]
    kerning = []
    for pair, shaped in zip(pairs,shape(sources[0],pairs)):
        delta = round((sum(g["ax"] for g in shaped) - advances[pair[0]] - advances[pair[1]]) * GRID/CAP)
        if delta:
            kerning.extend([alphabet.index(pair[0]), alphabet.index(pair[1]), delta+128])
    dumps = lambda obj: json.dumps(obj,ensure_ascii=True,separators=(",",":"))
    license_text = (FONT/"LICENSE").read_text().replace("*/","* /").strip()
    lines = ["/*!", license_text, "*/", "// Generated by scripts/build-city-sign-font.py.",
             "// Each component contains contour sizes, local XY coordinates and convex cap polygons.",
             f"export const capUnits = {GRID};", "export const shapes: readonly string[] = ["]
    def grouped(entries, size):
        return ["  "+",".join(entries[i:i+size])+"," for i in range(0, len(entries), size)]
    lines.extend(grouped([dumps(packed(form)) for form in forms], 3))
    lines += ["];", "// Glyph advance followed by (component, X, Y) triples.", "export const glyphs: Readonly<Record<string, readonly number[]>> = {"]
    lines.extend(grouped([dumps(ch)+":"+dumps(record) for ch,record in glyphs.items()], 4))
    lines += ["};", "export const kernAlphabet = "+dumps(alphabet)+";", "export const kernPairs = "+dumps(encoded(kerning))+";"]
    (ROOT/"src/worlds/shared/layout/city-sign-font.ts").write_text("\n".join(lines)+"\n")
    print(f"{len(glyphs)} glyphs, {len(forms)} distinct components, {len(kerning)//3} kerned pairs")


if __name__ == "__main__":
    main()
