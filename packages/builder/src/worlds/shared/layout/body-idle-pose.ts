// How an idle body look's signals (body-idle.ts) bend its model: nine channels packed into the three floats of the
// instance's deformation, and the model-space bend they make, in JavaScript (idlePoint) and in GLSL (bodyIdleShader)
// for the scene and shadow shaders. The bend runs before the walk (body-gait.ts) in the model's own frame: `frame`
// (scale, dx, dy, leg height) undoes how a seated or resting model was fitted to its furniture, so one bend serves a
// person standing in the street and seated in a café. Looks only.
import type { BodyGait } from "./body-gait.ts";
import type { Point } from "./scene-camera.ts";

// The channels, each in [-1, 1]. A person: breath, head yaw and pitch, weight shift, a hand to the face (its sign the
// side), a stretch, asleep. Four legs: breath, head yaw and pitch, a sway, the tail, lying down, a hind leg scratching,
// a front paw raised. A machine: a hum, its servo and its status lights (channel 8, also lit for every look).
export const idleChannels = Object.freeze({ breath: 0, yaw: 1, pitch: 2, shift: 3, tail: 4, sip: 4, lie: 5, stretch: 5, scratch: 6, asleep: 6, paw: 7, light: 8 });
export type IdleSignals = readonly number[];

// Eight bits a channel, 128 for zero, so a still body unpacks to exactly zero.
const level = (c: number): number => Math.round(Math.max(-1, Math.min(1, c || 0)) * 127) + 128;

/** Nine channels as three negative floats (eight bits each), so a deformation below -0.5 is an idle look's. */
export function packIdle(signals: IdleSignals): [number, number, number] {
  const pack = (i: number): number => -(1 + level(signals[i] ?? 0) * 65536 + level(signals[i + 1] ?? 0) * 256 + level(signals[i + 2] ?? 0));
  return [pack(0), pack(3), pack(6)];
}

/** The nine channels of a packed deformation. */
export function unpackIdle(deformation: readonly number[]): number[] {
  return deformation.slice(0, 3).flatMap((d) => {
    const v = -d - 1, a = Math.floor(v / 65536), b = Math.floor((v - a * 65536) / 256), c = v - a * 65536 - b * 256;
    return [a, b, c].map((q) => (q - 128) / 127);
  });
}

export const isIdlePacked = (deformation: readonly number[] | null | undefined): boolean => (deformation?.[0] ?? 0) < -.5;

const clamp = (v: number, lo = 0, hi = 1): number => Math.min(hi, Math.max(lo, v));
const ease = (v: number): number => { const x = clamp(v); return x * x * (3 - 2 * x); };
// Turns (a, b) about (pa, pb) by `angle`, counterclockwise from a toward b.
function turn(a: number, b: number, pa: number, pb: number, angle: number): [number, number] {
  const c = Math.cos(angle), s = Math.sin(angle), da = a - pa, db = b - pb;
  return [pa + da * c - db * s, pb + da * s + db * c];
}

function person(x: number, y: number, z: number, ch: readonly number[], tune: number): [number, number, number] {
  const [breath = 0, yaw = 0, pitch = 0, shift = 0, sip = 0, stretch = 0, asleep = 0] = ch;
  if (asleep > .5) {
    // Under the blanket the chest rises and falls.
    y += breath * .012 * clamp(y / .12) * clamp((.16 - x) / .1) * clamp((x + .56) / .1);
    return [x, y, z];
  }
  const side = z < 0 ? -1 : 1, arm = Math.abs(z) >= tune ? clamp((.8 - y) / .04) : 0;
  if (arm > 0) {
    // A hand to the face: the forearm bends up at the elbow and the arm lifts a little at the shoulder.
    const lift = (sip < 0 ? -1 : 1) === side ? Math.abs(sip) * arm : 0;
    if (lift > 0) {
      const fore = ease((.63 - y) / .05);
      [x, y] = turn(x, y, .01, .6, lift * 2.2 * fore);
      [x, y] = turn(x, y, 0, .75, lift * .45);
    }
    // A stretch: both arms rise out to the sides and up.
    if (stretch > 0) {
      const [u, v] = turn(Math.abs(z) - tune, y, 0, .75, stretch * 2.4 * arm);
      z = side * (tune + u); y = v;
    }
  }
  // The hips settle over one foot, the shoulders lean back over them; the other knee bends a little.
  z += shift * (.022 * clamp(y / .45) - .012 * clamp((y - .45) / .4));
  if (!arm && y < .44 && side === -Math.sign(shift)) {
    const knee = Math.abs(shift) * clamp(1 - Math.abs(y - .27) / .14);
    x += .022 * knee;
  }
  // Breath swells the chest and lifts the shoulders and head with it.
  const chest = ease((y - .52) / .16) * (1 - ease((y - .8) / .08));
  x *= 1 + breath * .03 * chest; z *= 1 + breath * .02 * chest;
  y += breath * .004 * clamp((y - .6) / .15);
  // The head nods and turns on the neck.
  const head = ease((y - .8) / .06);
  if (head > 0) {
    [x, y] = turn(x, y, .01, .82, -pitch * .32 * head);
    [x, z] = turn(x, z, .01, 0, yaw * .6 * head);
  }
  return [x, y, z];
}

function fourLegs(x: number, y: number, z: number, ch: readonly number[], legs: number): [number, number, number] {
  const [breath = 0, yaw = 0, pitch = 0, shift = 0, tail = 0, lie = 0, scratch = 0, paw = 0] = ch;
  const L = Math.max(legs, .02), cy = L + .12, above = clamp((y - L) / .04);
  // A hind leg swings forward and up to scratch; a front paw rises toward the mouth.
  const limb = ease((L + .06 - y) / .08) * ease((z - .02) / .03);
  if (scratch > 0) [x, y] = turn(x, y, -.3, L + .06, scratch * 1.2 * limb * ease((-x - .1) / .06));
  if (paw > 0) [x, y] = turn(x, y, .3, L + .06, paw * 1.75 * limb * ease((x - .1) / .06));
  // Lying down: the legs fold under, forelegs ahead, and the body sinks to the ground.
  if (lie > 0) {
    if (y >= L) y -= lie * (L - .02);
    else {
      const fold = L - y;
      x += lie * fold * (x > 0 ? .9 : .4);
      z *= 1 + (x < 0 ? lie * .35 : 0);
      y = y * (1 - lie) + lie * y * .02 / L;
    }
  }
  const body = above * clamp((.45 - x) / .1) * clamp((x + .45) / .1);
  z *= 1 + breath * .05 * body;
  y += breath * .008 * body;
  z += shift * .02 * clamp((y - L) / .2);
  // The tail swings about its root; lying down, it drops to the ground and curls around the body.
  const root = ease((-x - .4) / .08);
  if (root > 0 && lie > 0) {
    [x, y] = turn(x, y, -.42, L + .08 - lie * (L - .02), lie * 1.2 * root);
    y = Math.max(y, .015);
  }
  if (root > 0) [x, z] = turn(x, z, -.42, 0, (tail * .7 + Math.max(0, lie) * 1.1) * root);
  // The head turns and nods on the neck, above the forelegs.
  const sunk = lie * (L - .02), head = ease((x - .34) / .08) * ease((y - (cy - .04 - sunk)) / .04);
  if (head > 0) {
    [x, y] = turn(x, y, .36, cy + .05 - sunk, -pitch * .7 * head);
    [x, z] = turn(x, z, .36, 0, yaw * .7 * head);
  }
  return [x, y, z];
}

function bird(x: number, y: number, z: number, ch: readonly number[]): [number, number, number] {
  const head = ease((x - .08) / .05) * ease((y - .24) / .05), [, yaw = 0, pitch = 0] = ch;
  if (head > 0) {
    [x, y] = turn(x, y, .1, .26, -pitch * .9 * head);
    [x, z] = turn(x, z, .1, 0, yaw * .8 * head);
  }
  return [x, y, z];
}

/** A model point bent by an idle look's packed signals in the frame of its gait (JavaScript twin of bodyIdlePoint). */
export function idlePoint(point: Point, deformation: readonly number[], gait: BodyGait | null | undefined,
  frame?: readonly number[] | null): Point {
  const ch = unpackIdle(deformation), kind = gait?.[0] ?? 0, tune = gait?.[1] ?? 0;
  const scale = frame?.[0] || 1, dx = frame?.[1] ?? 0, dy = frame?.[2] ?? 0, legs = frame?.[3] ?? 0;
  let x = ((point[0] ?? 0) - dx) / scale, y = ((point[1] ?? 0) - dy) / scale, z = (point[2] ?? 0) / scale;
  if (kind === 8 || kind === 1) [x, y, z] = person(x, y, z, ch, kind === 8 ? tune : .15);
  else if (kind === 2) [x, y, z] = fourLegs(x, y, z, ch, legs);
  else if (kind === 5 || kind === 6) [x, y, z] = bird(x, y, z, ch);
  else y += (ch[0] ?? 0) * .004 * clamp(y);
  return [x * scale + dx, y * scale + dy, z * scale];
}

/** How bright an idle look's own lights burn, from its light channel: 1 is as drawn. */
export const idleLight = (deformation: readonly number[]): number => .45 + .75 * ((unpackIdle(deformation)[8] ?? 0) * .5 + .5);

// The GLSL twin: `vec3 bodyIdlePoint(vec3 p, vec3 d, vec2 g, vec4 f)` and `float bodyIdleLight(vec3 d)`.
export const bodyIdleShader = `
vec3 idleUnpack(float d){
  float v=-d-1., a=floor(v/65536.), b=floor((v-a*65536.)/256.), c=v-a*65536.-b*256.;
  return (vec3(a,b,c)-128.)/127.;
}
float idleEase(float v){float x=clamp(v,0.,1.);return x*x*(3.-2.*x);}
vec2 idleTurn(vec2 q, vec2 pivot, float angle){
  float c=cos(angle), s=sin(angle); vec2 d=q-pivot;
  return pivot+vec2(d.x*c-d.y*s, d.x*s+d.y*c);
}
vec3 idlePerson(vec3 p, vec3 a, vec3 b, vec3 c, float tune){
  float breath=a.x, yaw=a.y, pitch=a.z, shift=b.x, sip=b.y, stretch=b.z;
  if(c.x>.5){
    p.y+=breath*.012*clamp(p.y/.12,0.,1.)*clamp((.16-p.x)/.1,0.,1.)*clamp((p.x+.56)/.1,0.,1.);
    return p;
  }
  float side=p.z<0.?-1.:1.;
  float arm=abs(p.z)>=tune?clamp((.8-p.y)/.04,0.,1.):0.;
  if(arm>0.){
    float lift=((sip<0.?-1.:1.)==side)?abs(sip)*arm:0.;
    if(lift>0.){
      float fore=idleEase((.63-p.y)/.05);
      p.xy=idleTurn(p.xy,vec2(.01,.6),lift*2.2*fore);
      p.xy=idleTurn(p.xy,vec2(0.,.75),lift*.45);
    }
    if(stretch>0.){
      vec2 uv=idleTurn(vec2(abs(p.z)-tune,p.y),vec2(0.,.75),stretch*2.4*arm);
      p.z=side*(tune+uv.x); p.y=uv.y;
    }
  }
  p.z+=shift*(.022*clamp(p.y/.45,0.,1.)-.012*clamp((p.y-.45)/.4,0.,1.));
  if(arm==0. && p.y<.44 && side==-sign(shift)){
    float knee=abs(shift)*clamp(1.-abs(p.y-.27)/.14,0.,1.);
    p.x+=.022*knee;
  }
  float chest=idleEase((p.y-.52)/.16)*(1.-idleEase((p.y-.8)/.08));
  p.x*=1.+breath*.03*chest; p.z*=1.+breath*.02*chest;
  p.y+=breath*.004*clamp((p.y-.6)/.15,0.,1.);
  float head=idleEase((p.y-.8)/.06);
  if(head>0.){
    p.xy=idleTurn(p.xy,vec2(.01,.82),-pitch*.32*head);
    p.xz=idleTurn(p.xz,vec2(.01,0.),yaw*.6*head);
  }
  return p;
}
vec3 idleFourLegs(vec3 p, vec3 a, vec3 b, vec3 c, float legs){
  float breath=a.x, yaw=a.y, pitch=a.z, shift=b.x, tail=b.y, lie=b.z, scratch=c.x, paw=c.y;
  float L=max(legs,.02), cy=L+.12, above=clamp((p.y-L)/.04,0.,1.);
  float limb=idleEase((L+.06-p.y)/.08)*idleEase((p.z-.02)/.03);
  if(scratch>0.) p.xy=idleTurn(p.xy,vec2(-.3,L+.06),scratch*1.2*limb*idleEase((-p.x-.1)/.06));
  if(paw>0.) p.xy=idleTurn(p.xy,vec2(.3,L+.06),paw*1.75*limb*idleEase((p.x-.1)/.06));
  if(lie>0.){
    if(p.y>=L) p.y-=lie*(L-.02);
    else {
      float fold=L-p.y;
      p.x+=lie*fold*(p.x>0.?.9:.4);
      p.z*=1.+(p.x<0.?lie*.35:0.);
      p.y=p.y*(1.-lie)+lie*p.y*.02/L;
    }
  }
  float body=above*clamp((.45-p.x)/.1,0.,1.)*clamp((p.x+.45)/.1,0.,1.);
  p.z*=1.+breath*.05*body;
  p.y+=breath*.008*body;
  p.z+=shift*.02*clamp((p.y-L)/.2,0.,1.);
  float root=idleEase((-p.x-.4)/.08);
  if(root>0. && lie>0.){
    p.xy=idleTurn(p.xy,vec2(-.42,L+.08-lie*(L-.02)),lie*1.2*root);
    p.y=max(p.y,.015);
  }
  if(root>0.) p.xz=idleTurn(p.xz,vec2(-.42,0.),(tail*.7+max(0.,lie)*1.1)*root);
  float sunk=lie*(L-.02), head=idleEase((p.x-.34)/.08)*idleEase((p.y-(cy-.04-sunk))/.04);
  if(head>0.){
    p.xy=idleTurn(p.xy,vec2(.36,cy+.05-sunk),-pitch*.7*head);
    p.xz=idleTurn(p.xz,vec2(.36,0.),yaw*.7*head);
  }
  return p;
}
vec3 idleBird(vec3 p, vec3 a){
  float head=idleEase((p.x-.08)/.05)*idleEase((p.y-.24)/.05);
  if(head>0.){
    p.xy=idleTurn(p.xy,vec2(.1,.26),-a.z*.9*head);
    p.xz=idleTurn(p.xz,vec2(.1,0.),a.y*.8*head);
  }
  return p;
}
vec3 bodyIdlePoint(vec3 p, vec3 d, vec2 g, vec4 f){
  vec3 a=idleUnpack(d.x), b=idleUnpack(d.y), c=idleUnpack(d.z);
  float scale=f.x==0.?1.:f.x;
  vec3 q=vec3(p.x-f.y,p.y-f.z,p.z)/scale;
  float k=g.x;
  if(abs(k-8.)<.5 || abs(k-1.)<.5) q=idlePerson(q,a,b,c,abs(k-8.)<.5?g.y:.15);
  else if(abs(k-2.)<.5) q=idleFourLegs(q,a,b,c,f.w);
  else if(abs(k-5.)<.5 || abs(k-6.)<.5) q=idleBird(q,a);
  else q.y+=a.x*.004*clamp(q.y,0.,1.);
  return vec3(q.x*scale+f.y,q.y*scale+f.z,q.z*scale);
}
float bodyIdleLight(vec3 d){return .45+.75*(idleUnpack(d.z).z*.5+.5);}`;
