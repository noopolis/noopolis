// GLSL and constants of the scene shader, shared with the software painter's lamps and weather so robots
// move, lamps glow and weather blends the same way in both. Plain strings: no three.js import.

import { lamplight, solidAlpha } from "../layout/scene-light.ts";
import { lightChunk } from "./light-chunks.ts";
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

// A vertex colour: a negative red asks for the body's paint, a negative blue marks a lamp. A surface's own colour
// (none for a lamp) goes on for the baked night light.
export const sceneInkShader = `
uniform vec3 daylightGain;
uniform float nightGlow;
varying vec3 ink;
varying vec3 inkBase;
void sceneInk(vec3 color) {
  bool ownGlow=color.b<-2.5;
  float blue=ownGlow?-3.-color.b:(color.b<0.?-1.-color.b:color.b);
  vec3 base=trafficPass && color.r<0.?itemInk*(-color.r):vec3(color.rg,blue);
  vec3 lamp=ownGlow?min(vec3(1.),base*1.15):vec3(${lamplight.map((x) => x.toFixed(3)).join(",")});
  ink=mix(base*daylightGain,lamp,color.b<0.?nightGlow:0.);
  inkBase=color.b<0.?vec3(0.):base;
}`;

// Pass 0 draws models at an opacity, lit at night by the baked lamps around them, pass 1 the solid weather and
// pass 2 its blended particles.
export const sceneFragmentShader = `precision mediump float;
varying vec3 ink;
varying vec3 inkBase;
varying highp vec3 lightPoint;
uniform highp float nightGlow;
${skyFragmentChunk(false)}
${lightChunk(false)}
uniform float opacity;
uniform int atmospherePass;
varying float coverage;
void main(){
  if(atmospherePass==1 && coverage<${solidAlpha}) discard;
  if(atmospherePass==2 && (coverage<=0. || coverage>=${solidAlpha})) discard;
  vec3 c=ink;
  if(atmospherePass==0 && lightOn>0.) c+=inkBase*lampLight(lightAt(lightPoint))*nightGlow;
  gl_FragColor=vec4(skyTint(c),atmospherePass==2 ? coverage : opacity);
}`;

// The sky over a lit surface: moving cloud shadows (red of a texture on the ground, cast along the sun), wet darkening
// near the ground where it is wet (green) and haze that thickens with distance from the camera. `glsl3` picks in/out
// and texture().
// With the uniforms at zero the colour passes through unchanged.
export function skyVertexChunk(glsl3: boolean): string {
  return `uniform vec4 skyShadowFrame;
uniform vec3 skyShadowSlope;
uniform vec4 skyHazeAxis;
${glsl3 ? "out" : "varying"} vec4 skyCoord;
void skyVertex(vec3 p){
  vec2 q=p.xz-skyShadowSlope.xy*(p.y-skyShadowSlope.z);
  skyCoord=vec4((q-skyShadowFrame.xy)*skyShadowFrame.zw,dot(skyHazeAxis.xyz,p)+skyHazeAxis.w,p.y-skyShadowSlope.z);
}`;
}

export function skyFragmentChunk(glsl3: boolean): string {
  return `uniform sampler2D skyShadow;
uniform vec4 skyHaze;
uniform vec2 skyShade;
${glsl3 ? "in" : "varying"} vec4 skyCoord;
vec3 skyTint(vec3 c){
  if(skyShade.x+skyShade.y>0.){
    vec2 uv=skyCoord.xy;
    float inside=step(0.,uv.x)*step(uv.x,1.)*step(0.,uv.y)*step(uv.y,1.);
    vec2 s=${glsl3 ? "texture" : "texture2D"}(skyShadow,clamp(uv,0.,1.)).rg;
    c*=1.-skyShade.x*inside*s.r;
    c*=1.-skyShade.y*s.g*(.45+.55*clamp(1.-skyCoord.w*.35,0.,1.));
  }
  return mix(c,skyHaze.rgb,skyHaze.a*(1.-exp(-max(skyCoord.z,0.))));
}`;
}
