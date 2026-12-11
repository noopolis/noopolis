// How each body look moves, as a model-space deformation of its points by the walk phase `s` (the sine of the gait
// phase, 0 standing still, or a full cycle from animal-stride.ts). The robot keeps its own walk exactly; every other look is authored in the normalised frame
// of its gait kind (below) and sized by its instance scale, so one shader serves a cat and a horse. The same function
// runs on the GPU (bodyGaitShader) and in the software painter (gaitPoint). Looks only.
import { walkArmSwing, walkFootLift, walkLegSwing, walkStepBob } from "./walk-gait.ts";
import { baristaGaitShader, baristaPoint } from "./barista-gait.ts";
import { animalPoint, animalStrideShader } from "./animal-stride.ts";
import type { Point } from "./scene-camera.ts";

// A look's gait: its kind and one tuning value (tail wag for four legs, stiffness for two).
export type BodyGait = readonly [kind: number, tune: number];

export const gaitKinds = Object.freeze({
  // Today's robot walk: legs below 0.44, arms at |z| >= 0.228.
  robot: 0,
  // Two legs below 0.44 at |z| < 0.1 and arms at |z| >= 0.15: people, androids, tin robots (tune 1 rocks stiffly).
  biped: 1,
  // Four legs below their own height (the model's idle frame, else 0.3), body over x in [-0.42, 0.42], head ahead,
  // tail behind: a diagonal trot (tune wags the tail). Short legs take short steps.
  trot: 2,
  // A floating body that bobs; rotors above 0.95 shimmer.
  hover: 3,
  // Wheels or a gliding base: a gentle side to side sway; arms at |z| >= 0.2 above 0.5 swing a little.
  glide: 4,
  // A bird walking: head (x > 0.1, y > 0.26) jerks forward and back, legs below 0.12 step, body hops.
  hop: 5,
  // A duck: rolls side to side over its feet while its legs step.
  waddle: 6,
  // Six legs below 0.2 at |z| >= 0.15 in two tripods (front and back pairs against the middle).
  hexapod: 7,
  // A person: legs below the hips (0.44), arms (and what they hold) at |z| >= tune, so every build walks in one frame.
  person: 8,
  // A body fixed at a counter: never walks; its arms work at the task its tune names (barista-gait.ts).
  barista: 9,
});

export const robotGait: BodyGait = [0, 0];

const clamp = (v: number, lo = 0, hi = 1): number => Math.min(hi, Math.max(lo, v));

// How tall a four-legged model's legs stand: its idle frame's leg height (body-idle-pose.ts), else the frame's 0.3.
const legHeight = (legH: number | undefined): number => legH && legH > 0 ? legH : .3;

/** A model point moved by a look's gait at phase sine `s` (JavaScript twin of bodyGaitShader); `legH` is the leg height
 * of a four-legged model's idle frame. */
export function gaitPoint(point: Point, s: number, gait: BodyGait | null | undefined, legH?: number): Point {
  let x = point[0] ?? 0, y = point[1] ?? 0, z = point[2] ?? 0;
  const kind = gait?.[0] ?? 0, tune = gait?.[1] ?? 0;
  if (kind === 0) {
    if (!s) return point;
    const armMask = Math.abs(z) >= .228 && y >= .36 ? 1 : 0;
    const legs = clamp((.44 - y) / .36) * (1 - armMask);
    const arms = armMask ? clamp((.78 - y) / .34) : 0;
    const legSwing = legs * Math.sign(z) * s, armSwing = -arms * Math.sign(z) * s;
    const bob = clamp((y - .32) / .14) * walkStepBob * Math.abs(s);
    return [x + walkLegSwing * legSwing + walkArmSwing * armSwing, y + walkFootLift * Math.max(0, legSwing) + bob, z];
  }
  if (kind === 9) return baristaPoint(point, s, tune);
  if (kind === 8) {
    const arm = Math.abs(z) >= tune ? 1 : 0, legs = clamp((.44 - y) / .36) * (1 - arm), arms = arm * clamp((.8 - y) / .36);
    const swing = legs * Math.sign(z) * s, shin = Math.max(0, Math.sign(z) * s) * (1 - arm) * clamp((.25 - y) / .17);
    // The leg ahead bends at the knee, its foot trailing; the shoulders turn against the hips, the head stays ahead.
    x += walkLegSwing * swing - .19 * arms * Math.sign(z) * s - .06 * shin;
    y += walkFootLift * Math.max(0, swing) + clamp((y - .32) / .14) * walkStepBob * Math.abs(s) + .03 * shin;
    const twist = .09 * s * clamp((y - .5) / .25) * (1 - clamp((y - .82) / .06)), c = Math.cos(twist), n = Math.sin(twist);
    return [x * c - z * n, y, x * n + z * c];
  }
  if (kind === 1) {
    const arm = Math.abs(z) >= .15 && y >= .4 ? 1 : 0;
    const legs = clamp((.44 - y) / .36) * (1 - arm), arms = arm * clamp((.8 - y) / .36);
    const stiff = 1 - .45 * tune, swing = legs * Math.sign(z) * s;
    x += stiff * (walkLegSwing * swing - .19 * arms * Math.sign(z) * s);
    y += walkFootLift * Math.max(0, swing) + clamp((y - .32) / .14) * walkStepBob * Math.abs(s) * (1 + 2 * tune);
    z += tune * .05 * s * clamp(y / .9);
    return [x, y, z];
  }
  if (kind === 2) {
    if (s >= 2) return animalPoint(x, y, z, s - 2, tune, legHeight(legH));
    const L = legHeight(legH), reach = L / .3, trailing = clamp((-x - .38) / .07);
    const leg = clamp((L - y) / (.8 * L)) * (1 - trailing), pair = Math.sign(z) * (x >= 0 ? 1 : -1), swing = leg * pair * s;
    // The paw ahead folds up under the leg; the back rocks over the stride and the head nods at each footfall.
    const body = clamp((y - L + .04) / .1), tail = trailing * clamp((-x - .42) / .2), head = body * clamp((x - .36) / .1);
    const fold = Math.max(0, swing) * clamp((.4 * L - y) / (.27 * L));
    const joint = Math.max(0, pair * s) * leg * (1 - leg) * (x > 0 ? .086 : -.103);
    return [x + (.16 * swing - .04 * fold + joint) * reach, y + (.05 * Math.max(0, swing) + .025 * fold) * reach + body * (.025 * Math.abs(s) + .04 * x * s) - .02 * head * Math.abs(s),
      z + tune * .16 * tail * s];
  }
  if (kind === 3) {
    const rotor = y >= .95 ? 1 : 0;
    return [x + .04 * s * (1 - rotor), y + .05 * s + .02 * rotor * s * Math.sign(x * z), z];
  }
  if (kind === 4) {
    const arm = Math.abs(z) >= .2 && y >= .5 ? 1 : 0;
    return [x - .08 * arm * Math.sign(z) * s, y + .006 * Math.abs(s) * clamp(y / .3), z + .025 * s * clamp(y)];
  }
  if (kind === 5) {
    const head = clamp((x - .1) / .06) * clamp((y - .26) / .06), legs = clamp((.12 - y) / .1);
    return [x + .07 * head * s + .06 * legs * Math.sign(z) * s, y + .03 * Math.abs(s) * (1 - legs), z];
  }
  if (kind === 6) {
    const legs = clamp((.1 - y) / .08), a = .2 * s * (1 - legs), c = Math.cos(a), sn = Math.sin(a);
    return [x + .07 * legs * Math.sign(z) * s, y * c - z * sn + .03 * legs * Math.max(0, Math.sign(z) * s), y * sn + z * c];
  }
  const legs = clamp((.2 - y) / .16) * (Math.abs(z) >= .15 ? 1 : 0), tripod = Math.abs(x) > .12 ? 1 : -1;
  const swing = legs * Math.sign(z) * tripod * s;
  return [x + .09 * swing, y + .05 * Math.max(0, swing) + .015 * Math.abs(s) * (1 - legs), z];
}

// The GLSL twin of gaitPoint, for the scene and shadow shaders: `vec3 bodyGaitPoint(vec3 p, float s, vec2 g, float legH)`.
export const bodyGaitShader = `${baristaGaitShader}
float gaitClamp(float v){return clamp(v,0.,1.);}
${animalStrideShader}
vec3 bodyGaitPoint(vec3 p, float s, vec2 g, float legH){
  float k=g.x, tune=g.y;
  if(k>8.5) return baristaPoint(p,s,tune);
  if(k<.5){
    float armMask=step(.228,abs(p.z))*step(.36,p.y);
    float legs=clamp((.44-p.y)/.36,0.,1.)*(1.-armMask);
    float arms=armMask*clamp((.78-p.y)/.34,0.,1.);
    float legSwing=legs*sign(p.z)*s;
    float armSwing=-arms*sign(p.z)*s;
    float bob=clamp((p.y-.32)/.14,0.,1.)*${walkStepBob}*abs(s);
    p.xy+=vec2(${walkLegSwing}*legSwing+${walkArmSwing}*armSwing,${walkFootLift}*max(0.,legSwing)+bob);
    return p;
  }
  if(k>7.5){
    float arm=step(tune,abs(p.z));
    float legs=gaitClamp((.44-p.y)/.36)*(1.-arm), arms=arm*gaitClamp((.8-p.y)/.36), swing=legs*sign(p.z)*s;
    float shin=max(0.,sign(p.z)*s)*(1.-arm)*gaitClamp((.25-p.y)/.17);
    float y=p.y;
    p.x+=${walkLegSwing}*swing-.19*arms*sign(p.z)*s-.06*shin;
    p.y+=${walkFootLift}*max(0.,swing)+gaitClamp((y-.32)/.14)*${walkStepBob}*abs(s)+.03*shin;
    float twist=.09*s*gaitClamp((p.y-.5)/.25)*(1.-gaitClamp((p.y-.82)/.06)), c=cos(twist), n=sin(twist);
    return vec3(p.x*c-p.z*n, p.y, p.x*n+p.z*c);
  }
  if(k<1.5){
    float arm=step(.15,abs(p.z))*step(.4,p.y);
    float legs=gaitClamp((.44-p.y)/.36)*(1.-arm), arms=arm*gaitClamp((.8-p.y)/.36);
    float stiff=1.-.45*tune, swing=legs*sign(p.z)*s;
    float y=p.y;
    p.x+=stiff*(${walkLegSwing}*swing-.19*arms*sign(p.z)*s);
    p.y+=${walkFootLift}*max(0.,swing)+gaitClamp((y-.32)/.14)*${walkStepBob}*abs(s)*(1.+2.*tune);
    p.z+=tune*.05*s*gaitClamp(p.y/.9);
    return p;
  }
  if(k<2.5){
    float L=legH>0.?legH:.3, reach=L/.3;
    if(s>=2.) return animalPoint(p,s-2.,tune,L);
    float trailing=gaitClamp((-p.x-.38)/.07), pair=sign(p.z)*(p.x>=0.?1.:-1.);
    float leg=gaitClamp((L-p.y)/(.8*L))*(1.-trailing), swing=leg*pair*s;
    float body=gaitClamp((p.y-L+.04)/.1), tail=trailing*gaitClamp((-p.x-.42)/.2), head=body*gaitClamp((p.x-.36)/.1);
    float fold=max(0.,swing)*gaitClamp((.4*L-p.y)/(.27*L));
    float joint=max(0.,pair*s)*leg*(1.-leg)*(p.x>0.?.086:-.103);
    return vec3(p.x+(.16*swing-.04*fold+joint)*reach, p.y+(.05*max(0.,swing)+.025*fold)*reach+body*(.025*abs(s)+.04*p.x*s)-.02*head*abs(s), p.z+tune*.16*tail*s);
  }
  if(k<3.5){
    float rotor=step(.95,p.y);
    return vec3(p.x+.04*s*(1.-rotor), p.y+.05*s+.02*rotor*s*sign(p.x*p.z), p.z);
  }
  if(k<4.5){
    float arm=step(.2,abs(p.z))*step(.5,p.y);
    return vec3(p.x-.08*arm*sign(p.z)*s, p.y+.006*abs(s)*gaitClamp(p.y/.3), p.z+.025*s*gaitClamp(p.y));
  }
  if(k<5.5){
    float head=gaitClamp((p.x-.1)/.06)*gaitClamp((p.y-.26)/.06), legs=gaitClamp((.12-p.y)/.1);
    return vec3(p.x+.07*head*s+.06*legs*sign(p.z)*s, p.y+.03*abs(s)*(1.-legs), p.z);
  }
  if(k<6.5){
    float legs=gaitClamp((.1-p.y)/.08), a=.2*s*(1.-legs), c=cos(a), sn=sin(a);
    return vec3(p.x+.07*legs*sign(p.z)*s, p.y*c-p.z*sn+.03*legs*max(0.,sign(p.z)*s), p.y*sn+p.z*c);
  }
  float legs=gaitClamp((.2-p.y)/.16)*step(.15,abs(p.z)), tripod=abs(p.x)>.12?1.:-1.;
  float swing=legs*sign(p.z)*tripod*s;
  return vec3(p.x+.09*swing, p.y+.05*max(0.,swing)+.015*abs(s)*(1.-legs), p.z);
}`;
