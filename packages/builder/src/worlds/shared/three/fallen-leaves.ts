// The leaves that lie under the trees of the Detailed look in autumn: on the paving, in the tree pits and on the edge of
// the water. A small map around the eye says how many lie at a place and in what colour; the ground shader
// (ground-shader.ts) draws them one by one near the eye and as their mean colour farther away.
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

/** What lies around `eye`: red, green, blue and how much, a byte each, `SIDE` cells a side; null when nothing does. */
export function fallenMap({ source, instances, day }: Pick<TreeFrame, "source" | "instances" | "day">, west: number, north: number): Uint8Array | null {
  const share = fallenShare(day);
  if (!share) return null;
  const sum = new Float32Array(SIDE * SIDE * 4);
  for (const { box: [l, r, n, f], own, trees } of source.cells) {
    if (own || r < west || l > west + WIDE || f < north || n > north + WIDE) continue;
    for (const tree of trees) {
      const at = tree * source.stride, red = instances[at + LEAF]!, green = instances[at + LEAF + 1]!, bare = instances[at + STAGE] === 0;
      // An evergreen and a tree that is still green have dropped nothing.
      if (!bare && red < green * .9) continue;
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
    if (!frame || !eye || !fallenShare(frame.day)) { at.value = [0, 0, 1 / WIDE, 0]; this.drawn = null; return; }
    const snap = (v: number): number => Math.round(v / MOVE) * MOVE - WIDE / 2, west = snap(eye[0]!), north = snap(eye[2]!);
    if (this.drawn === frame.instances && at.value[0] === west && at.value[1] === north) return;
    this.drawn = frame.instances;
    const map = fallenMap(frame, west, north);
    at.value = [west, north, 1 / WIDE, map ? 1 : 0];
    if (!map) return;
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
  if(fallenAt.w<.5||max(abs(at.x-.5),abs(at.y-.5))>.499) return vec4(0.);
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

/** The earth of a tree pit: crumbs and small stones, moss, and tufts of grass and weeds that nobody pulls. */
export const pitEarthChunk = `vec3 pitEarth(vec3 c,vec2 p,float px){
  vec2 g=p*2.4;
  float w=px*2.4,near=1.-smoothstep(.01,.04,w),clod=noise(g*9.)*.6+noise(g*27.)*.4;
  c*=.62+.7*clod+(.5*hash(floor(g*110.))-.25)*near;
  float stone=hash(floor(g*34.)+5.);
  c=mix(c,vec3(.42,.40,.36)*(.7+.5*hash(floor(g*34.)+9.)),step(.93,stone)*near*.8);
  float grows=smoothstep(.50,.66,noise(g*1.35+31.)*.65+noise(g*4.1)*.35);
  if(grows>.01){
    float way=noise(g*2.2)*6.3;
    vec2 q=vec2(cos(way)*g.x-sin(way)*g.y,sin(way)*g.x+cos(way)*g.y);
    float blade=mix(.5,noise(q*vec2(26.,120.))*.6+noise(q.yx*vec2(31.,105.)+7.)*.4,near);
    vec3 green=mix(vec3(.15,.20,.07),vec3(.36,.42,.17),smoothstep(.3,.75,blade));
    green=mix(dot(green,vec3(.3,.59,.11))*vec3(1.15,1.02,.72),green,.45+.55*seasonGreen);
    c=mix(c,green,grows*mix(.75,smoothstep(.22,.42,blade+.35*grows-.12),near));
  }
  return c;
}
`;
