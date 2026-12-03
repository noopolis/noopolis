// GLSL and constants of the scene shader, shared with the software painter's lamps and weather so robots
// move, lamps glow and weather blends the same way in both. Plain strings: no three.js import.

import { lamplight, solidAlpha } from "../layout/scene-light.ts";
import { walkArmSwing, walkFootLift, walkLegSwing, walkStepBob } from "../layout/walk-gait.ts";

// Model-space breathing, wrist and sleep motion of a robot body (robotMotionPoint in canvas2d, on the GPU).
export const robotMotionShader = `
vec3 robotMotionPoint(vec3 p, vec3 motion) {
  if (motion.x == 0. && motion.y == 0.) return p;
  if (motion.z > .5) {
    float ribs = clamp(1. - abs(p.x + .025) / .30, 0., 1.) * clamp(p.y / .23, 0., 1.);
    p.y += motion.x * ribs;
    return p;
  }
  float ribs = clamp((p.y - .48) / .23, 0., 1.);
  float hand = clamp((p.x - .22) / .21, 0., 1.) * clamp((abs(p.z) - .08) / .06, 0., 1.)
    * clamp((p.y - .45) / .14, 0., 1.);
  float lift = motion.x * ribs * (1. - .8 * hand);
  float stroke = motion.y * hand * sign(p.z);
  p.xy += vec2(lift * .28 + .35 * stroke, lift + stroke);
  return p;
}`;

// Per-instance attributes of a moving body (13 floats) and the transform from its model to the world.
// The identity transforms are also used for the street and building assets.
export const trafficInstanceFloats = 13;
export const trafficAttributes = `
attribute vec4 itemAtScale;
attribute vec3 itemTurnStep;
attribute vec3 itemInk;
attribute vec3 itemDeformation;
uniform bool trafficPass;
${robotMotionShader}
vec3 worldPoint(vec3 p) {
  p=robotMotionPoint(p,itemDeformation);
  float s=itemTurnStep.z;
  float armMask=step(.228,abs(p.z))*step(.36,p.y);
  float legs=clamp((.44-p.y)/.36,0.,1.)*(1.-armMask);
  float arms=armMask*clamp((.78-p.y)/.34,0.,1.);
  float legSwing=legs*sign(p.z)*s;
  float armSwing=-arms*sign(p.z)*s;
  float bob=clamp((p.y-.32)/.14,0.,1.)*${walkStepBob}*abs(s);
  p.xy+=vec2(${walkLegSwing}*legSwing+${walkArmSwing}*armSwing,${walkFootLift}*max(0.,legSwing)+bob);
  vec2 t=itemTurnStep.xy;
  return itemAtScale.xyz+itemAtScale.w*vec3(t.x*p.x-t.y*p.z,p.y,t.y*p.x+t.x*p.z);
}`;

// A vertex colour: a negative red asks for the body's paint, a negative blue marks a lamp.
export const sceneInkShader = `
uniform vec3 daylightGain;
uniform float nightGlow;
varying vec3 ink;
void sceneInk(vec3 color) {
  vec3 base=trafficPass && color.r<0.?itemInk*(-color.r):vec3(color.rg,color.b<0.?-1.-color.b:color.b);
  ink=mix(base*daylightGain,vec3(${lamplight.map((x) => x.toFixed(3)).join(",")}),color.b<0.?nightGlow:0.);
}`;

// Pass 0 draws models at an opacity, pass 1 the solid weather and pass 2 its blended particles.
export const sceneFragmentShader = `precision mediump float;
varying vec3 ink;
uniform float opacity;
uniform int atmospherePass;
varying float coverage;
void main(){
  if(atmospherePass==1 && coverage<${solidAlpha}) discard;
  if(atmospherePass==2 && (coverage<=0. || coverage>=${solidAlpha})) discard;
  gl_FragColor=vec4(ink,atmospherePass==2 ? coverage : opacity);
}`;
