// The light of single street lamps on walls and paving at night, Detailed look only. The baked night light
// (light-chunks.ts) says how bright the ground under a point is, not where its lamp stands, so a wall takes no light
// from it by height or side. This field, a directional light map, keeps for each spot of the map the way to the lamps
// near it and the share of their light that no house blocks. A surface works out its own light from that, so a pool
// stays round and soft on a coarse grid.
import type { Texture } from "three";
import type { Point2 } from "../layout/index.ts";
import type { LampField, LampSource, LightMap } from "./light-map.ts";

const glsl = (n: number): string => n.toFixed(5);

/** A lamp's reach over the ground and the height of its light, and how wide its pool spreads, in units of 2.4 m. */
export const FIELD_REACH = 7, FIELD_HEIGHT = 1.5;
// The oil lamps and torches of an old city on hills.
export const OLD_REACH = 4.6;
export const SPREAD = 2.4;
// The grid, and how far past the reach the way to a lamp is still kept, so the grid never blends into spots without one.
export const FIELD_TEXEL = 1.4;
export const SPAN = FIELD_REACH + 2 * FIELD_TEXEL;
const OLD_SPAN = OLD_REACH + 2 * FIELD_TEXEL;
// Light goes on this far behind the first wall it meets: spots just inside a house hold the light of its front, and
// the grid blends them into the street. No house is as thin.
const SKIN = 1.7, SKIN_FADE = 0.8;
// A wall reads the field this far in front of itself.
export const FRONT = 0.7;
const SHARE = 2; // The most lamps' worth of light a spot can hold.

export type { LampField, LampSource };
/** A lit shop front: the two ends of its wall, the street to the right of the way, and how brightly it shines on the pavement
 * before it, 0 to 1. */
export type LitFront = readonly [a: Point2, b: Point2, light: number];
// How far the light of a shop front spreads over the pavement, in units of 2.4 m, and where it ends.
const FRONT_SPREAD = 1.5, FRONT_REACH = 3.6;
// The last byte of a spot in a flat city: 0 under a station's roof, OPEN under the sky, and more before a lit shop.
const OPEN = 64;
// Rows of a field worked out at a time: the sums of a large city in one piece take 46 MB.
const BAND = 96;

// A map's baked night light: the texture and the ground it spans (left, near, width, depth), the ground's height and
// how high over it the lights the water mirrors shine (map-tiles.ts LightMap), with the field of its lamps.
export interface LightTexture {
  texture: Texture; frame: readonly [number, number, number, number]; floor: number; sources: readonly [number, number];
  accent?: readonly [number, number, number]; lamp?: LightMap["lamp"]; rise?: number;
  lamps?: { readonly texture: Texture; readonly frame: LampField["frame"]; readonly rise?: number } | undefined;
}

type Wall = readonly [Point2, Point2];

// How the light thins out with the way it goes. Its end at the reach is laid into the field itself: halfway between two
// lamps the grid blends two opposite ways into none, and there must be no light left to be placed wrongly.
const spread = (distance: number): number => (1 + (distance / SPREAD) ** 2) ** -1.5;

/** A lamp's light on level ground at a distance, 1 at its foot. */
export const lampFall = (distance: number, reach = FIELD_REACH): number => Math.max(0, 1 - (distance / reach) ** 2) ** 2 * spread(distance);

/** How far along the way from a to b, 0 to 1, a wall crosses it, or undefined. */
function crossing(a: Point2, b: Point2, [p, q]: Wall): number | undefined {
  const dx = b[0] - a[0], dz = b[1] - a[1], ex = q[0] - p[0], ez = q[1] - p[1], den = dx * ez - dz * ex;
  if (Math.abs(den) < 1e-9) return undefined;
  const t = ((p[0] - a[0]) * ez - (p[1] - a[1]) * ex) / den, s = ((p[0] - a[0]) * dz - (p[1] - a[1]) * dx) / den;
  return t > 0 && t < 1 && s >= 0 && s <= 1 ? t : undefined;
}

/** A lit shop front's light on the pavement at a distance from its wall, 1 at its foot. */
export const frontFall = (distance: number): number => distance >= FRONT_REACH ? 0 : Math.exp(-((distance / FRONT_SPREAD) ** 2));

/** The share of a lamp's light that reaches a spot past the walls between them. */
export function lampShare(lamp: Point2, spot: Point2, walls: readonly Wall[]): number {
  const length = Math.hypot(spot[0] - lamp[0], spot[1] - lamp[1]);
  let first = 1;
  for (const wall of walls) first = Math.min(first, crossing(lamp, spot, wall) ?? 1);
  return Math.max(0, Math.min(1, 1 - ((1 - first) * length - SKIN) / SKIN_FADE));
}

/** The spots of a map's field round some lamps: every one that takes their light. */
export function boundsRound([l, , n]: readonly [number, number, number, number], lamps: readonly Point2[]): [number, number, number, number] {
  const low = (v: number, edge: number): number => edge + Math.floor((v - SPAN - edge) / FIELD_TEXEL) * FIELD_TEXEL;
  const high = (v: number, edge: number): number => edge + Math.ceil((v + SPAN - edge) / FIELD_TEXEL) * FIELD_TEXEL;
  const xs = lamps.map(([x]) => x), zs = lamps.map(([, z]) => z);
  return [low(Math.min(...xs), l), high(Math.max(...xs), l), low(Math.min(...zs), n), high(Math.max(...zs), n)];
}

/** Lays a part of a field over the whole. Gives the rows it changed: where each starts and how many bytes it has. */
export function layPart(whole: LampField, part: LampField): (readonly [start: number, count: number])[] {
  const left = Math.round((part.frame[0] - whole.frame[0]) / FIELD_TEXEL), top = Math.round((part.frame[1] - whole.frame[1]) / FIELD_TEXEL);
  const from = Math.max(0, -left), to = Math.min(part.width, whole.width - left), rows: [number, number][] = [];
  if (to <= from) return rows;
  for (let j = Math.max(0, -top); j < Math.min(part.height, whole.height - top); j++) {
    const start = ((j + top) * whole.width + left + from) * 4;
    whole.data.set(part.data.subarray((j * part.width + from) * 4, (j * part.width + to) * 4), start);
    rows.push([start, (to - from) * 4]);
  }
  return rows;
}

/** The ground a field knows besides its lamps: on `hills` its height over the lowest, at most `rise`, where the lamps are
 * the weak flames of an `old` city or street lamps, and the spots under a station's roof. */
export interface FieldGround {
  readonly hills?: { readonly rise: number; readonly at: (x: number, z: number) => number; readonly old?: boolean };
  readonly roofed?: (x: number, z: number) => boolean;
}

/** Lays the lamps of a map into a field, one at a step. `wallsNear` gives the house walls round a lamp. */
export function* lampFieldInSteps(bounds: readonly [number, number, number, number], lamps: readonly Point2[],
  wallsNear: (lamp: Point2, reach: number) => readonly Wall[],
  { hills, roofed }: FieldGround = {}, fronts: readonly LitFront[] = []): Generator<void, LampField> {
  const [l, r, n, f] = bounds, lampReach = hills?.old ? OLD_REACH : FIELD_REACH, span = hills?.old ? OLD_SPAN : SPAN;
  const width = Math.ceil((r - l) / FIELD_TEXEL - 1e-6) + 1, height = Math.ceil((f - n) / FIELD_TEXEL - 1e-6) + 1;
  const data = new Uint8Array(width * height * 4), spots = span / FIELD_TEXEL, row = (z: number): number => (z - n) / FIELD_TEXEL;
  // Per spot of a band: weighted way east and south, the weight, and the light.
  const sums = new Float32Array(width * Math.min(BAND, height) * 4);
  yield;
  for (let top = 0; top < height; top += BAND) {
    const end = Math.min(height, top + BAND);
    sums.fill(0);
    for (const lamp of lamps) {
      const cx = (lamp[0] - l) / FIELD_TEXEL, cz = row(lamp[1]);
      if (cz + spots < top || cz - spots >= end) continue;
      const walls = wallsNear(lamp, lampReach);
      for (let j = Math.max(top, Math.ceil(cz - spots)); j <= Math.min(end - 1, Math.floor(cz + spots)); j++)
        for (let i = Math.max(0, Math.ceil(cx - spots)); i <= Math.min(width - 1, Math.floor(cx + spots)); i++) {
          const east = (cx - i) * FIELD_TEXEL, south = (cz - j) * FIELD_TEXEL, distance = Math.hypot(east, south);
          if (distance >= span) continue;
          const at = ((j - top) * width + i) * 4, weight = (1 - (distance / span) ** 2) ** 4 + 1e-6;
          sums[at]! += east * weight; sums[at + 1]! += south * weight; sums[at + 2]! += weight;
          if (distance < lampReach) sums[at + 3]! += lampFall(distance, lampReach) * lampShare(lamp, [l + i * FIELD_TEXEL, n + j * FIELD_TEXEL], walls);
        }
      yield;
    }
    for (let j = top; j < end; j++) {
      if (j % 8 === 0) yield;
      for (let i = 0; i < width; i++) {
        const from = ((j - top) * width + i) * 4, at = (j * width + i) * 4, weight = sums[from + 2]!, x = l + i * FIELD_TEXEL, z = n + j * FIELD_TEXEL;
        data[at + 3] = !hills ? roofed?.(x, z) ? 0 : OPEN : weight ? Math.round(255 / hills.rise * hills.at(x, z)) : 0;
        // Far from any lamp the way points past the reach, where a lamp gives nothing.
        if (!weight) { data[at] = data[at + 1] = 255; continue; }
        const east = sums[from]! / weight, south = sums[from + 1]! / weight;
        data[at] = Math.round(127.5 + 127.5 * east / span);
        data[at + 1] = Math.round(127.5 + 127.5 * south / span);
        data[at + 2] = Math.min(255, Math.round(255 / SHARE * sums[from + 3]! / spread(Math.hypot(east, south))));
      }
    }
  }
  let laid = 0;
  for (const [a, b, light] of hills ? [] : fronts) {
    const dx = b[0] - a[0], dz = b[1] - a[1], length2 = dx * dx + dz * dz || 1;
    const cell = (v: number, edge: number, most: number): number => Math.max(0, Math.min(most, Math.round((v - edge) / FIELD_TEXEL)));
    const i1 = cell(Math.max(a[0], b[0]) + FRONT_REACH, l, width - 1), j1 = cell(Math.max(a[1], b[1]) + FRONT_REACH, n, height - 1);
    for (let j = cell(Math.min(a[1], b[1]) - FRONT_REACH, n, height - 1); j <= j1; j++)
      for (let i = cell(Math.min(a[0], b[0]) - FRONT_REACH, l, width - 1); i <= i1; i++) {
        const x = l + i * FIELD_TEXEL - a[0], z = n + j * FIELD_TEXEL - a[1], t = Math.max(0, Math.min(1, (x * dx + z * dz) / length2));
        // Behind the wall only the next spot holds the light, for the grid to blend with, never the back of the house.
        const at = (j * width + i) * 4 + 3, behind = (x * dz - z * dx) / Math.sqrt(length2);
        if (data[at] && behind < FIELD_TEXEL) data[at] = Math.max(data[at]!, Math.round(OPEN + (255 - OPEN) * light * frontFall(Math.hypot(x - dx * t, z - dz * t))));
      }
    if (++laid % 16 === 0) yield;
  }
  const half = FIELD_TEXEL / 2;
  return { width, height, data, frame: [l - half, n - half, width * FIELD_TEXEL, height * FIELD_TEXEL], ...(hills && { rise: hills.old ? hills.rise : -hills.rise }) };
}


// Everything here stands behind NIGHT_LAMPS, a define only the night programs of the Detailed look carry
// (scene-material.ts): by day and in the other looks the shaders compile exactly as they do without it.
export const lampFieldChunk = `#if defined(NIGHT_LAMPS)||defined(STREET_BODIES)
uniform sampler2D lampField;
uniform highp vec4 lampFrame;
uniform highp float lampRise;
uniform vec3 nightLamp;
// The way to the lamps from a point of the map, their unblocked share, and how high the ground lies there.
vec4 lampsNear(highp vec2 p){
  highp vec2 uv=(p-lampFrame.xy)*lampFrame.zw;
  float span=lampRise>0.?${glsl(OLD_SPAN)}:${glsl(SPAN)};
  if(uv.x<0.||uv.y<0.||uv.x>1.||uv.y>1.)return vec4(span,span,0.,0.);
  highp vec4 s=texture(lampField,uv);
  return vec4((s.rg*2.-1.)*span,s.b*${glsl(SHARE)},s.a*abs(lampRise));
}
// An oil lamp or a torch of an old city (lampRise) is weak: its light is gone after a few steps.
float lampFall(float d2){return pow(1.+d2*(lampRise>0.?${glsl(2.6 / SPREAD ** 2)}:${glsl(1 / SPREAD ** 2)}),-1.5);}
float groundLamp(highp vec2 p){vec4 s=lampsNear(p);return s.z*lampFall(dot(s.xy,s.xy));}
// The height of the ground is below 0 in lampRise where street lamps stand on hills.
// What the lit shop windows of a flat city throw on the pavement before them.
const vec3 SHOP_SPILL=vec3(1.,.84,.62);
float groundShop(highp vec2 p){
  highp vec2 uv=(p-lampFrame.xy)*lampFrame.zw;
  return lampRise!=0.||uv.x<0.||uv.y<0.||uv.x>1.||uv.y>1.?0.:max(0.,texture(lampField,uv).a*${glsl(255 / (255 - OPEN))}-${glsl(OPEN / (255 - OPEN))});
}
// Under a station's roof hang lamps of its own, and the glow of the street stays out.
float nightRoof(highp vec2 p){
  highp vec2 uv=(p-lampFrame.xy)*lampFrame.zw;
  return lampRise!=0.||uv.x<0.||uv.y<0.||uv.x>1.||uv.y>1.?0.:1.-smoothstep(.02,.22,texture(lampField,uv).a);
}
// The lamps' light on a wall: strongest at the height of the light, turned by the wall's side to it, and held back
// above it, where a lantern's hood shades it.
float wallLamp(highp vec3 p,vec3 N){
  highp vec2 before=p.xz+N.xz*${glsl(FRONT)};
  vec4 s=lampsNear(before);
  s.z*=1.-nightRoof(before);
  vec2 way=s.xy+N.xz*${glsl(FRONT)};
  float rise=p.y-lightFloor-s.w-${glsl(FIELD_HEIGHT)},d2=dot(way,way);
  float front=clamp(dot(N.xz,way)/sqrt(d2+rise*rise+.04)*.8+.2,0.,1.);
  float over=max(rise,0.);
  return s.z*inversesqrt(1.+d2*${glsl(1 / SPREAD ** 2)})*front/(1.+(d2+rise*rise)*(lampRise>0.?${glsl(2 / SPREAD ** 2)}:${glsl(1 / SPREAD ** 2)}))*exp(-over*over*.35);
}
float nightLuma(vec3 c){return dot(c,vec3(.299,.587,.114));}
// At night the eye sees tone, hardly hue. Under the pure blue moon light red brick would swallow everything, so a wall
// keeps the tone of its own paint in the city's dim glow.
vec3 nightWall(vec3 c,vec3 paint,float roofed){
  float tone=nightLuma(paint);
  return mix(c,mix(vec3(nightLuma(c)),c,.35)+mix(vec3(tone),paint,.6)*vec3(1.,.9,.82)*(lampRise>0.?.18:mix(.3,.18,roofed))+vec3(.015),nightGlow);
}
vec3 nightWall(vec3 c,vec3 paint){return nightWall(c,paint,0.);}
// Pale plaster shows far less over dark brick at night than by day: the eye, like a camera, has set itself to the lamps.
vec3 nightKnee(vec3 c,float roofed){return c/(1.+nightLuma(c)*(lampRise>0.?4.2:mix(2.4,4.2,roofed))*nightGlow);}
vec3 nightKnee(vec3 c){return nightKnee(c,0.);}
// The lamps of an old city are weak: what is built there as a model shows a little brighter than a plain wall.
float nightModelGain(){return lampRise>0.?1.5:1.;}
// The glow of the city sky and of all the lamps together on the paving between them: one can still walk there.
const vec3 NIGHT_GROUND=vec3(.05,.048,.046);
// Pale grit in dark asphalt answers a lamp nearly as well as a light slab: at night the root of a paving's colour counts,
// which keeps its joints and its white lines. All the lamps of a lit street together keep the ground between two of them
// out of the black: in photos it has a half to an eighth of the light under one.
const float NIGHT_STREET=.31,NIGHT_ROOT=.22,NIGHT_PIVOT=.75;
// The picture curve presses bright paint together by day and pulls it apart in the dark. This flatter power
// keeps a lane or a stripe as far above the paving beside it at night as by day.
// The eye loses colour in the dark: a red or green lane is a dull brown between two lamps and gets its colour back under one.
const vec2 NIGHT_HUE=vec2(.3,.42);
// Blades and crumbs shade each other: under the same lamp a lawn, a bed or bare soil gives a third to half the light of the paving.
const float NIGHT_SOFT=.66;
bool softGround(float code){return code<1.||(code>1.5&&code<5.5)||code==15.;}
vec3 nightPaint(vec3 c,float hue){return mix(vec3(nightLuma(c)),c,hue);}
const vec3 DOOR_PAINT=vec3(.16,.2,.15);
// Even the darkest brick has pale joints and a worn face that answer a lamp close by.
const float NIGHT_SHEEN=.15;
// White frames take the light their wall takes, at most this much brighter than it.
vec3 nightTrim(vec3 trim,vec3 wall,vec3 spill){
  float tone=nightLuma(trim),lamps=nightLuma(spill);
  vec3 lit=mix(vec3(tone),trim,.35)+vec3(.8,.78,.72)*spill;
  float most=1.5*nightLuma(wall)+.004;
  return mix(trim,lit*min(1.,most/max(nightLuma(lit),1e-4)),nightGlow);
}
// Paving shines a little toward the lamp or the shop window behind it, most where the eye looks along it.
vec3 nightSheen(highp vec3 p,vec3 N,float gloss){
  vec4 s=lampsNear(p.xz);
  vec3 V=skyEye.w>.5?normalize(skyEye.xyz-p):skyFront,L=normalize(vec3(s.x,${glsl(FIELD_HEIGHT)},s.y));
  float graze=pow(1.-clamp(V.y,0.,1.),4.),streak=pow(max(dot(N,normalize(V+L)),0.),mix(24.,70.,gloss));
  return nightLamp*s.z*streak*(.08+.5*graze)/(1.+dot(s.xy,s.xy)*.08)+SHOP_SPILL*groundShop(p.xz)*graze*.35;
}
vec3 nightSpill(highp vec3 p,vec3 N){return (nightLamp*wallLamp(p,N)*(lampRise>0.?4.4:5.)+accentLight(lightAt(p))+responseLight(p))*nightGlow;}
#endif`;

/** What the lamps change in the facade shader once its wall colour is known. */
export const nightFacadeChunk = `
#ifdef NIGHT_LAMPS
  spill=nightSpill(point,N);
  base=nightKnee(nightWall(color,wallAlbedo)*facadeContactFactor(up,roof,style,seed)+(wallAlbedo+NIGHT_SHEEN)*spill);
  trim=nightTrim(trim,base,spill);
  if(door)glass=nightKnee(nightWall(glass,DOOR_PAINT)+DOOR_PAINT*spill);
#endif`;

/** A wall without windows (a party wall, a gable end) takes the same night as the fronts beside it. */
export const nightBlankChunk = `
#ifdef NIGHT_LAMPS
    if(!red)outColor=nightKnee(nightWall(color,wallAlbedo)+(wallAlbedo+NIGHT_SHEEN)*nightSpill(point,N));
#endif`;

/** The plaster frames of a stucco front, lit as its window frames are. */
export const nightStuccoChunk = `
#ifdef NIGHT_LAMPS
    orn=nightTrim(orn,base,spill);
#endif`;

/** The ground's own light from the field, in place of the baked pool. */
export const groundLampChunk = `
#ifdef NIGHT_LAMPS
  lamp.x=groundLamp(world.xz)*.62;
  float roofed=nightRoof(world.xz);
  if(code!=1.)lit=oldNight(lit,c,nightGlow);
#endif`;

/** The part of a lamp's pool the ground shader's cool night tint leaves out, so the pool stays warm. */
export const groundWarmChunk = `
#ifdef NIGHT_LAMPS
    // The cool tint belongs to an old city's moonlight: in a lamp-lit one the paving keeps its own colour.
    if(code!=1.){if(lampRise>0.)lit+=c*nightLamp*lamp.x*.9*nightGlow;else lit=mix(lit/mix(vec3(1.),vec3(.56,.68,.82),nightGlow),lit+c*LIGHT_LAMP*lamp.x*.9*nightGlow,roofed);}
#endif`;

/** The glow on the paving between the pools. In a lamp-lit city also the pools in the colour of its own lamps, the light of
 * the shop windows, and a roll-off that keeps pale slabs under a lamp from burning out. */
export const groundGlowChunk = `
#ifdef NIGHT_LAMPS
  if(code!=1.&&lightRise>0.)lit=oldLampKnee(lit,nightGlow);
  else if(code!=1.){
    vec3 hall=lit+mix(vec3(nightLuma(c)),c,.5)*NIGHT_GROUND*nightGlow;
    float shop=groundShop(world.xz),hue=mix(1.,mix(NIGHT_HUE.x,NIGHT_HUE.y,min(1.,lamp.x*1.6+shop)),nightGlow);
    vec3 worn=nightPaint(c,hue)*(NIGHT_PIVOT*pow(max(nightLuma(c),.01),NIGHT_ROOT-1.)),pool=worn*(nightLamp*lamp.x*1.18+SHOP_SPILL*shop*.42);
    lit=nightPaint(lit-c*LIGHT_LAMP*lamp.x*1.3*nightGlow,hue)*mix(1.,.25,nightGlow);
    lit+=(pool+mix(vec3(nightLuma(nightLamp)),nightLamp,.5)*worn*NIGHT_STREET)*nightGlow;
    lit/=1.+max(0.,nightLuma(lit)-.42)*1.1*nightGlow;
    // The land between all mapped ground is soil where it is brown, and concrete where it is grey.
    if(softGround(code))lit*=mix(1.,NIGHT_SOFT,nightGlow*(code<1.?smoothstep(.02,.06,c.r-c.b):1.));
    else lit+=nightSheen(world,normalize(groundN+surfN-vec3(0.,1.,0.)),1.-surfRough)*nightGlow;
    lit=mix(lit,hall,roofed*nightGlow);
  }
#endif`;

/** What is built as a model on a house or in the street (a bay, a balcony, a bollard) keeps the night tone of the walls
 * round it: before the lamps' light, and after. */
export const nightModelChunk = `
#if defined(NIGHT_LAMPS)&&defined(STATIC_EXTERIOR)
  bool nightModel=abs(lampFlag)<.5&&abs(indoorLit)<.5;
  float roofed=nightModel?nightRoof(lightPoint.xz):0.;
  if(nightModel)c=nightWall(c,ink,roofed);
#endif`;
export const nightModelLitChunk = `
#if defined(NIGHT_LAMPS)&&defined(STATIC_EXTERIOR)
  if(nightModel)c=nightKnee(c,roofed)*nightModelGain();
#endif`;

/** What stands in the street as a body of its own (a bus, a tram, a car, a bicycle, a cabinet) takes the night of the walls
 * round it once the lamps light them: their glow, their lamps and their knee, by a uniform and not by a program of its own,
 * as one more program would hold the first dusk. Leaves, people, boats and rooms keep their light. */
export const streetNightUniform = `
#ifndef STATIC_EXTERIOR
#define STREET_BODIES
uniform float streetNight;
#else
const float streetNight=0.;
#endif`;
/** Every leaf by night (crowns, grown twigs, pictures of far trees, bushes): the eye sees no green in it. Under the moon it is
 * blue, over a lamp-lit street (`streetNight`) grey, and so is the wood between the leaves. The glow of the
 * city (LEAF_GLOW) keeps the shape of a crown readable before the sky where no lamp reaches it. */
export const leafNightChunk = `
const float LEAF_GLOW=.045;
vec3 leafNight(vec3 c){return dot(c,vec3(.299,.587,.114))*mix(vec3(.56,.65,.76),vec3(.62,.63,.56),streetNight)+LEAF_GLOW*streetNight;}
vec3 woodNight(vec3 c){return mix(c,vec3(dot(c,vec3(.299,.587,.114))),.85*streetNight)*.6+LEAF_GLOW*streetNight;}`;
export const streetNightChunk = `
#ifndef STATIC_EXTERIOR
  bool streetBody=streetNight>0. && nightGlow>0. && isTraffic<1.5 && smoothLit<.5 && abs(indoorLit)<.5 && roomLampDir.y<.1 && (abs(lampFlag)<.5 || lampFlag>3.5);
  float roofed=0.,fallen=0.;
  if(streetBody){
    float moon=nightLuma(c),paint=nightLuma(ink);
    roofed=nightRoof(lightPoint.xz); fallen=moon*1.1;
    vec3 lit=mix(vec3(moon),c,.35)*.62+mix(vec3(paint),ink,.75)*mix(vec3(.34,.314,.292),vec3(.2,.185,.172),roofed)+vec3(.012);
    c=mix(c,lit,streetNight*nightGlow);
  }
#endif`;
export const streetNightLitChunk = `
#ifndef STATIC_EXTERIOR
  if(streetBody){
    vec3 pool=ink*lampLight(lightAt(lightPoint))*nightGlow;
    c+=max(vec3(0.),(ink+NIGHT_SHEEN)*nightSpill(lightPoint,N)-pool)*(1.-roofed);
    c/=1.+nightLuma(c)*2.2*nightGlow;
#ifdef AUTHORED_SURFACE
    // surfaceColour squares a colour and its film curve presses the dark end to black: this gives back what they take.
    c+=.1*(1.-exp(-c*30.))*nightGlow;
#endif
    // Never darker than the light that falls on it: pale paint still shows as pale.
    c*=max(1.,(fallen+nightLuma(pool))*(1.-roofed)*nightGlow/max(nightLuma(c),1e-4));
  }
#endif`;

/** The photo fronts take the night of the walls beside them. Without the field they keep a dimmed moonlight (`dim`). */
export const nightFrontChunk = `#ifdef NIGHT_LAMPS
vec3 frontSpill(vec3 p,vec3 N){return nightSpill(p,N);}
vec3 nightFront(vec3 lit,vec3 paint,vec3 spill,float dim){return nightKnee(nightWall(lit,paint)+(paint+NIGHT_SHEEN)*spill);}
#else
vec3 frontSpill(vec3 p,vec3 N){return (lampLight(lightAt(p))+responseLight(p))*nightGlow;}
vec3 nightFront(vec3 lit,vec3 paint,vec3 spill,float dim){return lit*mix(1.,dim,nightGlow)+paint*spill;}
#endif`;
