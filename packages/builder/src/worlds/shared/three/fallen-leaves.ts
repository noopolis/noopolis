// The leaves that lie under the trees of the Detailed look in autumn: on the paving, in the tree pits and on the edge of
// the water. A small map around the eye says how many lie at a place and in what colour; the ground shader
// (ground-shader.ts) draws them one by one near the eye and as their mean colour farther away. In the other months the map
// tells where the grass is thin: in the shade beside the trunks.
import { DataTexture, LinearFilter, RGBAFormat, UnsignedByteType } from "three";
import type { TreeFrame } from "./tree-field.ts";

const SIDE = 256, CELL = .5, WIDE = SIDE * CELL, MOVE = 16;
// Their share over the days of the year: the first in October, all down by mid November, swept and rotten by February.
const YEAR = [[0, .18], [40, 0], [274, 0], [288, .3], [305, .8], [322, 1], [345, .5], [366, .18]] as const;
const HEIGHT = 3, WIDTH = 6, LEAF = 7, STAGE = 26;
const BROWN = [.36, .25, .13] as const;

/** The share of a year's leaves that lies on the ground on a day (1 to 366). */
export function fallenShare(day: number): number {
  const next = YEAR.findIndex(([d]) => d >= day), [d1, s1] = YEAR[next]!, [d0, s0] = YEAR[Math.max(0, next - 1)]!;
  return d1 === d0 ? s1 : s0 + (s1 - s0) * (day - d0) / (d1 - d0);
}

/** What lies around the eye: red, green, blue and how much, a byte each, `SIDE` cells a side. Without leaves: the shade. */
export function fallenMap({ source, instances, day }: Pick<TreeFrame, "source" | "instances" | "day">, west: number, north: number): Uint8Array {
  const leaves = fallenShare(day), share = leaves || 1;
  const sum = new Float32Array(SIDE * SIDE * 4);
  for (const { box: [l, r, n, f], own, trees } of source.cells) {
    if (own || r < west || l > west + WIDE || f < north || n > north + WIDE) continue;
    for (const tree of trees) {
      const at = tree * source.stride, red = instances[at + LEAF]!, green = instances[at + LEAF + 1]!, bare = instances[at + STAGE] === 0;
      // An evergreen and a tree that is still green have dropped nothing.
      if (leaves && !bare && red < green * .9) continue;
      const x = (instances[at]! - west) / CELL, z = (instances[at + 2]! - north) / CELL, reach = Math.max(2, .68 * instances[at + HEIGHT]! * instances[at + WIDTH]! / CELL);
      for (let j = Math.max(0, Math.ceil(z - reach)); j <= Math.min(SIDE - 1, z + reach); j++) for (let i = Math.max(0, Math.ceil(x - reach)); i <= Math.min(SIDE - 1, x + reach); i++) {
        const away = Math.hypot(i - x, j - z) / reach;
        if (away >= 1) continue;
        const much = 1 - away * away * (3 - 2 * away), to = (j * SIDE + i) * 4;
        for (let a = 0; a < 3; a++) sum[to + a]! += much * (bare ? BROWN[a]! : .5 * instances[at + LEAF + a]! + .5 * BROWN[a]!);
        sum[to + 3]! += much;
      }
    }
  }
  const out = new Uint8Array(sum.length);
  for (let i = 0; i < sum.length; i += 4) {
    const much = sum[i + 3]!, edge = Math.min(1, Math.min(i / 4 % SIDE, SIDE - 1 - i / 4 % SIDE, Math.floor(i / 4 / SIDE), SIDE - 1 - Math.floor(i / 4 / SIDE)) / 24);
    if (!much) continue;
    for (let a = 0; a < 3; a++) out[i + a] = Math.round(255 * sum[i + a]! / much);
    out[i + 3] = Math.round(255 * share * edge * Math.min(1, much));
  }
  return out;
}

export class FallenLeaves {
  readonly uniforms = { fallenMap: { value: null as DataTexture | null }, fallenAt: { value: [0, 0, 1 / WIDE, 0] } };
  private drawn: Float32Array | null = null;

  /** `eye` stands on x and z; without one, or without trees, nothing lies there. */
  update(frame: TreeFrame | null | undefined, eye: readonly number[] | undefined): void {
    const at = this.uniforms.fallenAt;
    if (!frame || !eye) { at.value = [0, 0, 1 / WIDE, 0]; this.drawn = null; return; }
    const snap = (v: number): number => Math.round(v / MOVE) * MOVE - WIDE / 2, west = snap(eye[0]!), north = snap(eye[2]!);
    if (this.drawn === frame.instances && at.value[0] === west && at.value[1] === north) return;
    this.drawn = frame.instances;
    const map = fallenMap(frame, west, north);
    at.value = [west, north, 1 / WIDE, fallenShare(frame.day) ? 1 : 2];
    const texture = this.uniforms.fallenMap.value ??= Object.assign(new DataTexture(null, SIDE, SIDE, RGBAFormat, UnsignedByteType), { minFilter: LinearFilter, magFilter: LinearFilter });
    texture.image = { data: map, width: SIDE, height: SIDE };
    texture.needsUpdate = true;
  }

  dispose(): void { this.uniforms.fallenMap.value?.dispose(); this.uniforms.fallenMap.value = null; this.drawn = null; }
}

export const fallenLeavesChunk = `uniform sampler2D fallenMap;
uniform vec4 fallenAt;
// The fallen leaves at p: their colour and their cover.
vec4 fallenLeaves(vec2 p,float px,float code){
  vec2 at=(p-fallenAt.xy)*fallenAt.z;
  if(abs(fallenAt.w-1.)>.5||max(abs(at.x-.5),abs(at.y-.5))>.499) return vec4(0.);
  vec4 lies=textureLod(fallenMap,at,0.);
  if(lies.a<.01) return vec4(0.);
  vec2 g=p*2.4;
  float w=px*2.4,much=lies.a*(.16+.84*smoothstep(.34,.70,noise(g*.55+9.)*.55+noise(g*1.9)*.45));
  // Wheels and feet clear the carriageway.
  if(abs(code-8.)<.5||abs(code-24.)<.5||code>26.5&&code<28.5||code>36.5) much*=.5;
  if(code>.5&&code<1.5) much*=.6*smoothstep(.35,.6,noise(g*vec2(.8,.31)+3.));
  vec4 far=vec4(mix(lies.rgb,vec3(.30,.21,.12),.35)*.86,1.-pow(1.-much*.36,3.));
  float near=1.-smoothstep(.03,.075,w);
  if(near<=0.) return far;
  vec4 seen=vec4(0.);
  for(int i=0;i<3&&seen.a<.5;i++){
    vec2 q=g/.105+float(i)*vec2(17.37,5.61),id=floor(q)+float(i)*vec2(71.,13.);
    float own=hash(id+3.);
    if(own>much) continue;
    float turn=hash(id+13.)*6.283,cs=cos(turn),sn=sin(turn);
    vec2 l=fract(q)-.5-.26*(vec2(hash(id+5.),hash(id+7.))-.5);
    l=vec2(cs*l.x-sn*l.y,sn*l.x+cs*l.y)/(.36*(.75+.45*hash(id+31.)));
    // Broad at the stalk, pointed at the tip, and curled up on one side.
    float across=abs(l.y)/max(.05,.62*(1.-l.x*l.x)*(1.-.35*l.x)),blur=w*4.;
    if(abs(l.x)>1.) continue;
    float cover=1.-smoothstep(1.-blur,1.+blur,across);
    if(cover<.3) continue;
    float kind=hash(id+29.);
    vec3 ink=mix(lies.rgb*1.05,vec3(.33,.22,.12),smoothstep(.35,.95,kind));
    ink*=(.72+.5*hash(id+37.))*(1.+.22*l.y)*(1.-.25*(1.-smoothstep(.03,.03+blur,abs(l.y))));
    seen=vec4(ink*(i==0 ? 1. : .86),cover);
  }
  return mix(far,seen,near);
}
`;

/** The earth of a tree pit or under the trees of a yard: crumbs and small stones, moss, and tufts of grass and weeds that nobody pulls. */
export const pitEarthChunk = `vec3 pitEarth(vec3 c,vec2 p,float px){
  vec2 g=p*2.4;
  float w=px*2.4,near=1.-smoothstep(.025,.1,w),clod=noise(g*9.)*.6+noise(g*27.)*.4;
  c*=.62+.7*clod+(.5*hash(floor(g*110.))-.25)*near;
  float stone=hash(floor(g*34.)+5.);
  c=mix(c,vec3(.42,.40,.36)*(.7+.5*hash(floor(g*34.)+9.)),step(.93,stone)*near*.8);
  float grows=smoothstep(.56,.74,noise(g*1.35+31.)*.5+noise(g*5.3)*.5);
  if(grows>.01){
    float blade=.5;
    if(near>0.){
      float way=noise(g*2.2)*6.3;
      vec2 q=vec2(cos(way)*g.x-sin(way)*g.y,sin(way)*g.x+cos(way)*g.y);
      blade=mix(.5,noise(q*vec2(26.,120.))*.6+noise(q.yx*vec2(31.,105.)+7.)*.4,near);
    }
    vec3 green=mix(vec3(.07,.11,.05),vec3(.18,.25,.11),smoothstep(.3,.75,blade));
    green=mix(dot(green,vec3(.3,.59,.11))*vec3(1.15,1.02,.72),green,.45+.55*seasonGreen);
    c=mix(c,green,grows*mix(.5,smoothstep(.3,.5,blade+.3*grows-.12),near));
  }
  return c;
}
`;

/** The lawns of parks and yards: blades and tufts near the eye, moss, daisies, and bare earth in the shade of the trees. */
export const lawnChunk = `vec3 lawnGround(vec3 c,vec2 p,float px){
  vec2 g=p*2.4,at=(p-fallenAt.xy)*fallenAt.z;
  float w=px*2.4,near=1.-smoothstep(.012,.06,w),broad=noise(g*.33)*.6+noise(g*1.3+7.)*.4,tuft=noise(g*5.3)*.55+noise(g*14.)*.45;
  c=mix(dot(c,vec3(.3,.59,.11))*vec3(.72,.93,.62),c*vec3(.84,.93,.95),.3);
  c*=mix(vec3(.82,.88,.74),vec3(1.14,1.12,1.),smoothstep(.2,.8,broad))*mix(1.,.62+.76*tuft,1.-smoothstep(.05,.25,w));
  float blade=.5;
  if(near>0.){
    float way=noise(g*1.1)*9.;
    vec2 q=vec2(cos(way)*g.x-sin(way)*g.y,sin(way)*g.x+cos(way)*g.y);
    blade=noise(q*vec2(24.,130.))*.55+noise(q.yx*vec2(28.,110.)+7.)*.45;
  }
  c*=mix(vec3(1.),mix(vec3(.5,.56,.46),vec3(1.5,1.44,1.3),smoothstep(.25,.78,blade)),near);
  // Moss where it is damp, straw where it is dry.
  c=mix(c,c*vec3(.93,.98,.62),.7*smoothstep(.62,.74,noise(g*.8+41.)));
  c=mix(c,dot(c,vec3(.33))*vec3(1.22,1.16,.74),.4*smoothstep(.6,.8,noise(g*2.3+17.)*.6+blade*.4*near));
  // The shade of a tree and its roots leave little of the grass beside the trunk.
  float shade=fallenAt.w>1.5&&max(abs(at.x-.5),abs(at.y-.5))<.499 ? textureLod(fallenMap,at,0.).a : 0.;
  float worn=smoothstep(.62,.86,.62*shade+.3*noise(g*1.7+3.)+.2*tuft)+.7*smoothstep(.76,.84,noise(g*.55+23.)*.8+.2*tuft);
  vec3 earth=vec3(.27,.215,.16)*(.66+.42*tuft+.3*near*(noise(g*55.)-.5));
  c=mix(c,earth,clamp(worn,0.,1.)*mix(.7,1.-.6*smoothstep(.55,.7,blade),near));
  if(near>0.&&seasonGreen>.8&&noise(g*.45+61.)>.5){
    vec2 cell=floor(g/.13),off=fract(g/.13)-.5-.6*(vec2(hash(cell+2.),hash(cell+4.))-.5);
    float far=length(off)*.13;
    if(hash(cell+8.)>.9&&worn<.3) c=mix(c,far<.0035 ? vec3(.75,.58,.12) : vec3(.86,.86,.82),near*(1.-smoothstep(.009,.009+w,far)));
  }
  return c;
}
`;

/** The ground under trees: brown earth in a yard; in a park, whose map paints it green, grass with bare places. */
export const woodsChunk = `vec3 woodsGround(vec3 c,vec3 lawn,vec2 p,float px){
  vec3 earth=pitEarth(mix(c,vec3(.215,.165,.125),.9),p,px);
  float park=smoothstep(1.08,1.25,c.g/max(c.r,.001));
  if(park<.01) return earth;
  float bare=smoothstep(.6,.72,noise(p*.9+11.)*.6+noise(p*4.3)*.4);
  return mix(earth,lawnGround(c*lawn*1.25,p,px),park*(1.-.8*bare));
}
`;
