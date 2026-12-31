// Closed eyes of a library body. The open eye and its lashes are painted in the picture of the face, so a shut lid is
// the body's own skin from above the upper lashes, drawn down over the eye to the lower edge, as a real lid does it.
import { BufferAttribute, type BufferGeometry } from "three";
import { piecesOf, type FaceMesh } from "./flat-pieces.ts";
import { overNeck } from "./flat-collar.ts";
import { looseJewels } from "./flat-night.ts";
import type { ResidentMetrics } from "./library/near.ts";

/** The eyeball in bind space and how far the lids stand open around it, in radii of the ball. */
export interface EyeOpening {
  readonly x: number; readonly y: number; readonly z: number; readonly r: number;
  readonly mid: number; readonly half: number; readonly top: number; readonly low: number;
  /** Where the picture shows the bare cheek under the left and the right eye, and how wide half a radius is there. */
  readonly cheek: readonly [number, number, number, number]; readonly wide: number;
}

/** Painted lashes past the opening (up, down, to the sides) and the band of clean skin beyond them, in radii. */
const LASHES = { up: .14, down: .17, side: .2 }, SKIN = { up: .2, down: .25 };
/** Where the lashes of the shut lid lie: this far over the lower edge of the opening, and how high the corners are. */
const EDGE = .01, CORNER = .12;
/** The bare cheek, this far under the opening: past the lashes, the make-up and the bag under the eye. */
const CHEEK = .87;

type Face = (x: number, y: number) => { readonly eye: boolean; readonly uv: readonly [number, number] } | undefined;

/** What is in front at a place of the face, seen straight from the front. */
function frontOf({ places, uv, index, kind }: FaceMesh, m: ResidentMetrics): Face {
  const reach = m.eyeRx * 1.6, near: { a: number; b: number; c: number; x0: number; x1: number; y0: number; y1: number; eye: boolean }[] = [];
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t]!, b = index[t + 1]!, c = index[t + 2]!, ax = places[a * 3]!, ay = places[a * 3 + 1]!;
    if (Math.abs(Math.abs(ax) - m.eyeX) > reach || Math.abs(ay - m.eyeY) > reach || places[a * 3 + 2]! < m.eyeZ - .06) continue;
    const k = kind(a), bx = places[b * 3]!, by = places[b * 3 + 1]!, cx = places[c * 3]!, cy = places[c * 3 + 1]!;
    if (k === 0 || k === 4) near.push({ a, b, c, eye: k === 4, x0: Math.min(ax, bx, cx), x1: Math.max(ax, bx, cx), y0: Math.min(ay, by, cy), y1: Math.max(ay, by, cy) });
  }
  return (x, y) => {
    let best = -9, hit: ReturnType<Face>;
    for (const { a, b, c, eye, x0, x1, y0, y1 } of near) {
      if (x < x0 || x > x1 || y < y0 || y > y1) continue;
      const ax = places[a * 3]!, ay = places[a * 3 + 1]!, bx = places[b * 3]! - ax, by = places[b * 3 + 1]! - ay, cx = places[c * 3]! - ax, cy = places[c * 3 + 1]! - ay;
      const area = bx * cy - cx * by;
      if (!area) continue;
      const v = ((x - ax) * cy - cx * (y - ay)) / area, w = (bx * (y - ay) - (x - ax) * by) / area, u = 1 - v - w;
      if (u < 0 || v < 0 || w < 0) continue;
      const z = places[a * 3 + 2]! * u + places[b * 3 + 2]! * v + places[c * 3 + 2]! * w;
      if (z > best) { best = z; hit = { eye, uv: [uv.getX(a) * u + uv.getX(b) * v + uv.getX(c) * w, uv.getY(a) * u + uv.getY(b) * v + uv.getY(c) * w] }; }
    }
    return hit;
  };
}

function openingOf({ places, index, kind }: FaceMesh, front: Face): EyeOpening | undefined {
  let x0 = 9, x1 = -9, y0 = 9, y1 = -9, z = -9;
  for (let i = 0; i < index.length; i++) {
    const a = index[i]!, x = places[a * 3]!;
    if (kind(a) !== 4 || x < 0) continue;
    const y = places[a * 3 + 1]!;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); z = Math.max(z, places[a * 3 + 2]!);
  }
  if (z < -8) return;
  const x = (x0 + x1) / 2, y = (y0 + y1) / 2, r = (y1 - y0) / 2, step = .04;
  let left = 9, right = -9, low = 9, top = -9;
  for (let j = -.6; j < .6; j += step) for (let i = -1.1; i < 1.1; i += step) if (front(x + i * r, y + j * r)?.eye) {
    left = Math.min(left, i); right = Math.max(right, i); low = Math.min(low, j); top = Math.max(top, j);
  }
  if (right < left) return;
  const mid = (left + right) / 2, under = (side: number, more = 0) => front(side * (x + mid * r), y + (low - CHEEK - more) * r)?.uv;
  const one = under(1), two = under(-1), next = under(1, .5);
  if (!one || !two || !next) return;
  return { x, y, z: z - r, r, mid, half: (right - left + step) / 2, top: top + step / 2, low: low - step / 2, cheek: [...one, ...two], wide: Math.hypot(next[0] - one[0], next[1] - one[1]) };
}

/** The curves of a shut eye over a place beside its middle, in radii: the clean skin above, the lashes, the skin below. */
export function lidCurves(o: EyeOpening, x: number): { up: number; clean: number; edge: number; bare: number; down: number } {
  const e = (x - o.mid) / (o.half + LASHES.side), s = Math.sqrt(Math.max(0, 1 - e * e)), at = (v: number) => o.low * CORNER + (v - o.low * CORNER) * s;
  return { up: at(o.top + LASHES.up + SKIN.up), clean: at(o.top + LASHES.up), edge: at(o.low + EDGE), bare: at(o.low - LASHES.down), down: at(o.low - LASHES.down - SKIN.down) };
}

/** For each corner around the eyes the place in the picture that a shut lid shows there: drawn down from above, and up from below. */
export function lidPicture(mesh: FaceMesh, m: ResidentMetrics): { opening: EyeOpening; uv: Float32Array } | undefined {
  const { places, uv } = mesh, front = frontOf(mesh, m), opening = openingOf(mesh, front);
  if (!opening) return;
  const { x: cx, y: cy, r } = opening, out = new Float32Array(uv.count * 4);
  for (let i = 0; i < uv.count; i++) {
    const own = [uv.getX(i), uv.getY(i)] as const;
    out.set(own, i * 4); out.set(own, i * 4 + 2);
    const px = places[i * 3]!, side = Math.sign(px) || 1, x = (Math.abs(px) - cx) / r, y = (places[i * 3 + 1]! - cy) / r, k = mesh.kind(i);
    if (k % 4 || Math.abs(x) > 1.5 || Math.abs(y) > 1.2 || places[i * 3 + 2]! < m.eyeZ - .06) continue;
    const c = lidCurves(opening, x), look = (v: number, at: number) => {
      const hit = front(side * (cx + x * r), cy + v * r);
      if (hit && !hit.eye) out.set(hit.uv, i * 4 + at);
    };
    look(y > c.up ? y : Math.max(c.clean, c.up - (c.up - y) * (c.up - c.clean) / Math.max(1e-6, c.up - c.edge)), 0);
    look(y < c.down ? y : Math.min(c.bare, c.down + (y - c.down) * (c.bare - c.down) / Math.max(1e-6, c.edge - c.down)), 2);
  }
  for (const i of overNeck(mesh, m)) out.fill(0, i * 4 + 2, i * 4 + 4);
  // Marked: goes away with the open lid (lashes), or for the night (jewellery).
  for (const i of [...upperLashes(mesh, opening), ...looseJewels(mesh, m)]) out.fill(1, i * 4, i * 4 + 4);
  return { opening, uv: out };
}

/** The corners of the lashes on the upper lids: small pieces of hair that lie whole around an eye. */
export function upperLashes(mesh: FaceMesh, o: EyeOpening): number[] {
  const { places, kind } = mesh, hair = (i: number) => kind(i) === 1 || kind(i) === 2;
  const beside = (i: number) => (Math.abs(places[i * 3]!) - o.x) / o.r, over = (i: number) => (places[i * 3 + 1]! - o.y) / o.r;
  return piecesOf(mesh, (a, b, c) => hair(a) && hair(b) && hair(c)).map((list) => [...new Set(list)])
    .filter((list) => list.every((i) => Math.abs(beside(i) - o.mid) < 1.5 && Math.abs(over(i)) < 1 && places[i * 3 + 2]! > o.z)
      && list.reduce((sum, i) => sum + over(i), 0) / list.length > (o.top + o.low) / 2).flat();
}

/** Gives a resident's body the picture of its shut lids. */
export function measureLids(g: BufferGeometry, span: ArrayLike<number>, m: ResidentMetrics): EyeOpening | undefined {
  const p = g.getAttribute("position"), uv = g.getAttribute("uv"), joints = g.getAttribute("joints"), index = g.getIndex();
  if (!p || !uv || !joints || !index) return;
  const places = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) places.set([p.getX(i) * span[1]! + span[0]!, p.getY(i) * span[1]! + span[0]!, p.getZ(i) * span[1]! + span[0]!], i * 3);
  const made = lidPicture({ places, uv, index: index.array, kind: (i) => p.getW(i) > .5 ? 4 : (joints.getX(i) >> 7) + (joints.getY(i) > 127 ? joints.getX(i) > 127 ? 1 : 3 : 0) }, m);
  if (made) g.setAttribute("lid", new BufferAttribute(Uint16Array.from(made.uv, (v) => Math.round(Math.max(0, Math.min(1, v)) * 65535)), 4, true));
  return made?.opening;
}

const num = (v: number): string => v.toFixed(5);
/** `lidAt`: a place of the face beside the middle of its eye, in radii, with the curves over it (lidCurves). */
export const lidDeclare = (o: EyeOpening): string => {
  const base = o.low * CORNER, at = (v: number) => `${num(base)}+${num(v - base)}*s`;
  return `void lidAt(vec3 p,out vec2 e,out float beside,out vec3 k){
    e=vec2(abs(p.x)-${num(o.x)},p.y-${num(o.y)})/${num(o.r)};
    beside=(e.x-${num(o.mid)})/${num(o.half + LASHES.side)};
    float s=sqrt(max(0.,1.-beside*beside));
    k=vec3(${at(o.top + LASHES.up + SKIN.up)},${at(o.low + EDGE)},${at(o.low - LASHES.down - SKIN.down)});
  }`;
};

/** In plain numbers: how far in front a place `x y` (radii beside the ball) of depth `z` lies when the lid is shut. */
export const lidLift = (o: EyeOpening): string => `float inside=1.-smoothstep(.78,1.,length(vec2(beside,(2.*y-up-down)/max(1e-3,up-down))));
  float high=sqrt(max(.1,1.-x*x-y*y));
  float lift=mix(z,max(z,${num(o.z)}+${num(o.r * 1.04)}*high),inside);`;

/** Lays a smooth lid over the ball and its corners, and takes the hairs of the open lid away. */
export const lidVertex = (o: EyeOpening): string => `in vec4 lid; uniform float eyelids;
${lidDeclare(o)}
void shutLid(int bone,inout vec3 p,inout vec3 n){
  if(eyelids<.5 || bone!=54 || p.z<${num(o.z - o.r * 2.5)}) return;
  vec2 e; float beside; vec3 k; lidAt(p,e,beside,k);
  float x=e.x,y=e.y,z=p.z,up=k.x,down=k.z;
  int what=position.w>.5 ? 4 : kind();
  if(what==1 || what==2){
    // The marked hairs go into the head: the shut lid has its line of lashes, and from below they look like a dark gap.
    if(lid.x>.99 && lid.y>.99) p=vec3(0.,${num(o.y)},0.);
    return;
  }
  if(what!=0 && what!=4) return;
  if(abs(beside)>=1.2) return;
  ${lidLift(o)}
  p.z=lift;
  n=normalize(mix(n,vec3(sign(p.x)*e.x,e.y,high),inside));
}
`;


/** `skinTone`: the clean skin of the cheek under the eye on the side of `x`, the same light and colour as the face around it. */
export const toneDeclare = (o: EyeOpening): string => `vec3 skinTone(float x){
    return toLinear(textureLod(picture,x>0. ? vec2(${o.cheek.slice(0, 2).map(num).join()}) : vec2(${o.cheek.slice(2).map(num).join()}),log2(max(1.,${num(o.wide)}*float(textureSize(picture,0).x)))).rgb)*vInk[0];
  }
`;

/** In plain numbers, for a place `y` (radii, with the curves `up` `edge` `down` over it) `beside` the middle of a shut eye:
 *  `clean`, how much a place this `dark` (its light over that of the skin) takes the tone of the skin, since painted make-up and the
 *  shadow of the open lid would stay as a dark rim; and `ink`, what the line of lashes leaves of the light. */
export const lidRule = (o: EyeOpening): string => `
    // The area is a rounded box, so that it reaches the corners of the eye and stays under the brow.
    float wide=beside/1.6,tall=(y-.5*(up+down))/(.5*(up-down)+.32);
    float clean=(1.-smoothstep(.8,1.,sqrt(sqrt(wide*wide*wide*wide+tall*tall*tall*tall))))*(1.-smoothstep(.6,.95,dark));
    float off=abs(y-edge)*${num(o.r * 1000)},thin=max(0.,1.-beside*beside);
    float lash=(1.-smoothstep(.1+.2*thin,.3+.55*thin+blur,off))*(1.-smoothstep(.8,1.,abs(beside)))/(1.+.6*blur);
    float ink=1.-.85*lash;`;

/** The skin of a shut lid in `c`, with one line of lashes at its lower edge and a soft fold above. */
export const lidFragment = (o: EyeOpening): string => `
  vec2 lidX=dFdx(vStrand.xy)*vec2(textureSize(picture,0)),lidY=dFdy(vStrand.xy)*vec2(textureSize(picture,0));
  float lidWide=fwidth(local.y)*1000.;
  if(eyelids>.5 && (vKind==0 || vKind==4) && local.z>${num(o.z - o.r * 2.5)}){
    vec2 e; float beside; vec3 k; lidAt(local,e,beside,k);
    float cover=min(min(1.-smoothstep(k.x-.06,k.x+.02,e.y),smoothstep(k.z-.02,k.z+.06,e.y)),1.-smoothstep(.93,1.,abs(beside)));
    if(vKind==4) cover=1.;
    vec3 tone=skinTone(local.x);
    const vec3 light=vec3(.3,.6,.1);
    float y=e.y,up=k.x,edge=k.y,down=k.z,blur=.5*lidWide,dark=dot(c,light)/max(1e-4,dot(tone,light));${lidRule(o)}
    c=mix(c,tone*.9,clean);
    if(cover>0.){
      float lod=max(1.3,.5*log2(max(1e-6,max(dot(lidX,lidX),dot(lidY,lidY)))));
      vec3 lid=mix(toLinear(textureLod(picture,e.y>=k.y ? vStrand.xy : vStrand.zw,lod).rgb)*vInk[0],tone*.92,.8);
      float fold=(e.y-mix(k.y,k.x,.78))/.06;
      lid*=ink*(1.-.05*exp(-fold*fold)*(1.-smoothstep(.6,1.,abs(beside))));
      N=normalize(mix(N,normalize(vNormal),cover));
      c=mix(c,lid,cover);
      skin=max(skin,cover); // no part of the hair any more
    }
  }`;
