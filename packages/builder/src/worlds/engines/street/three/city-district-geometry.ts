// @ts-nocheck
import { cityMesh, illuminated } from "../../../shared/three/city-mesh.ts";
import { drawNativeSign, measureNativeSign } from "../../../shared/three/city-sign-native.ts";
import { drawSignLine, measureSign } from "../../../shared/three/city-sign-type.ts";

const face = illuminated("#e1ffe8"), side = "#285b53", depth=.21;

// A narrow painted flange behind each enamel cap keeps pale letters readable
// over sunlit paving. It follows the existing cast outline, including holes.
function darkEdge(mesh) {
  const count=mesh.faces.length, rim=.046, lip=depth-.024;
  for (let i=0;i<count;i++) {
    const points=mesh.faces[i].points;
    if (!points.some(p => p[2]===0) || !points.some(p => p[2]===depth)) continue;
    const [a,b]=points.filter(p => p[2]===depth);
    if (!b) continue;
    const dx=b[0]-a[0], dy=b[1]-a[1], length=Math.hypot(dx,dy);
    if (!length) continue;
    const nx=-dy*rim/length, ny=dx*rim/length;
    mesh.face([[a[0]+nx-ny*.4,a[1]+ny+nx*.4,lip],[b[0]+nx+ny*.4,b[1]+ny-nx*.4,lip],
      [b[0]-nx+ny*.4,b[1]-ny-nx*.4,lip],[a[0]-nx-ny*.4,a[1]-ny+nx*.4,lip]],"#29443e");
  }
}

// Cast a name once in local coordinates. Projection, daylight and hover never
// alter its letterforms. Long authored names can use a balanced second line.
export function districtLetters(name) {
  const text = name.trim().replace(/\s+/gu, " ");
  const native = !measureSign(text), measure = native ? measureNativeSign : measureSign;
  const length = measure(text);
  if (!length) return null;
  const draw = native ? drawNativeSign : drawSignLine;
  let lines = [text], longest = length;
  if (length > 11) for (let i = text.indexOf(" "); i >= 0; i = text.indexOf(" ", i+1)) {
    const pair = [text.slice(0,i), text.slice(i+1)], span = Math.max(...pair.map(measure));
    if (span < longest) { lines = pair; longest = span; }
  }
  const mesh = cityMesh();
  mesh.tag(name);
  lines.forEach((line,i) => draw(mesh,line,{ y:(lines.length-1-i)*1.42, height:1, depth, face, side }));
  darkEdge(mesh);
  const box = mesh.owners.get(name);
  if (!box) return null;
  const accent=cityMesh(), width=box.max[0]-box.min[0], x=(box.min[0]+box.max[0])/2, low=box.min[1]-.18;
  accent.box(x,low,depth*.52,width*.73,.087,.11,"#28574e");
  accent.box(x,low+.028,depth*.64,width*.72,.059,.10,illuminated("#acffde"));
  const min=[box.min[0],low,box.min[2]], half = box.max.map((v,i) => (v-min[i])/2);
  return { mesh, accent, half, center: half.map((v,i) => min[i]+v) };
}

// Horizontal slabs tessellate the inside of all rings together. A canal cut,
// courtyard or second island keeps its topology without a convex-hull fill.
function fillArea(mesh, loops, y) {
  const rows = new Set(), edges = [];
  for (const loop of loops) for (let i = 0; i < loop.length; i++) {
    const a = loop[i], b = loop[(i+1)%loop.length];
    rows.add(a[1]);
    if (a[1] !== b[1]) edges.push({ lo:Math.min(a[1],b[1]), hi:Math.max(a[1],b[1]),
      x:z => a[0]+(b[0]-a[0])*(z-a[1])/(b[1]-a[1]) });
  }
  const levels = [...rows].sort((a,b) => a-b);
  for (let i=1; i<levels.length; i++) {
    const lo=levels[i-1], hi=levels[i], mid=(lo+hi)/2;
    const cuts=edges.filter(e => e.lo < mid && e.hi > mid).sort((a,b) => a.x(mid)-b.x(mid));
    for (let j=1; j<cuts.length; j+=2) {
      const a=cuts[j-1], b=cuts[j];
      mesh.face([[a.x(lo),y,lo],[b.x(lo),y,lo],[b.x(hi),y,hi],[a.x(hi),y,hi]], "#4ab39b");
    }
  }
}

// Mitered ribbons keep complete corners around both outer edges and holes.
function outline(mesh, loop, y, halfWidth, color) {
  const normals = loop.map(([x,z],i) => {
    const next=loop[(i+1)%loop.length], dx=next[0]-x, dz=next[1]-z, length=Math.hypot(dx,dz) || 1;
    return [-dz/length, dx/length];
  });
  const sides = loop.map(([x,z],i) => {
    const a=normals[(i+loop.length-1)%loop.length], b=normals[i];
    const offset=halfWidth/Math.max(.3, 1 + a[0]*b[0]+a[1]*b[1]);
    const dx=(a[0]+b[0])*offset, dz=(a[1]+b[1])*offset;
    return [[x-dx,y,z-dz],[x+dx,y,z+dz]];
  });
  for (let i=0; i<sides.length; i++) {
    const a=sides[i], b=sides[(i+1)%sides.length];
    mesh.face([a[0],b[0],b[1],a[1]],color);
  }
}

export function districtBoundary(area) {
  const wash = cityMesh(), line = cityMesh(), [l,r,n,f]=area.bounds;
  const [a,b,c,d] = area.labelBounds || area.bounds;
  const width = Math.max(.03, Math.min(b-a,d-c) * .015), y=area.groundY;
  fillArea(wash,area.loops,y);
  for (const loop of area.loops) {
    outline(line,loop,y+width*.016,width*1.26,"#3f796c");
    outline(line,loop,y+width*.036,width*.69,illuminated("#acffde"));
  }
  return { wash, line, alpha:.26, center:[(l+r)/2,y,(n+f)/2],
    half:[(r-l)/2+width*3,width*.06,(f-n)/2+width*3] };
}
