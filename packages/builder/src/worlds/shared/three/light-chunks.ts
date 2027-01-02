// The baked night light of a real map, shared by the ground, facade and scene shaders: a texture over the map (the
// light of the street lamps in red, of the red-light windows in green) that each surface samples by its world x and
// z, fading with its height over the ground. Its blue and alpha mark where the lamp heads and red windows stand, at
// the heights lightSources gives, for the water to mirror. With lightOn at zero nothing is sampled. Plain strings:
// no three.js import.

import { lamplight } from "../layout/index.ts";

const glsl = (n: number): string => n.toFixed(3);

// How far up a wall the light of the street below reaches, per unit of height (2.4 m).
const FADE = 0.75;

export function lightChunk(glsl3: boolean): string {
  return `uniform sampler2D lightMap;
uniform highp vec4 lightFrame;
uniform highp float lightOn;
uniform highp float lightFloor;
uniform highp float lightRise;
uniform highp vec2 lightSources;
uniform vec3 lightAccent;
uniform highp vec4 beacons[4];
vec3 barLight(highp vec3 p,highp vec4 b,vec4 tint){
  highp vec3 d=p-b.xyz;
  float r2=dot(d,d)*b.w, f=max(0.,1.-r2);
  if(tint.a>0.){
    // The light bar shields the body below it. Only the paint beside the
    // lenses catches a trace. The street and walls see the outward pulse.
#ifdef AUTHORED_SURFACE
    return tint.rgb*.027*(1.-smoothstep(.0008,.005,r2));
#else
    return tint.rgb*f*f*.105;
#endif
  }
  return tint.rgb*f*f*.66;
}
vec3 responseLight(highp vec3 p){
  if(beacons[0].w==0.)return vec3(0.);
  vec3 spill=barLight(p,beacons[0],beacons[1]);
  if(beacons[2].w>0.)spill+=barLight(p,beacons[2],beacons[3]);
  return spill;
}
const vec3 LIGHT_LAMP=vec3(${lamplight.map(glsl).join(",")});
// The lamp and signature accent light at a point: x, z place it on the map, y over the ground fades it.
vec2 lightAt(highp vec3 p){
  if(lightOn<=0.)return vec2(0.);
  highp vec2 uv=(p.xz-lightFrame.xy)*lightFrame.zw;
  if(uv.x<0.||uv.y<0.||uv.x>1.||uv.y>1.)return vec2(0.);
  highp vec4 s=${glsl3 ? "texture" : "texture2D"}(lightMap,uv);
  return s.rg*exp(-max(p.y-lightFloor-s.a*lightRise,0.)*${glsl(FADE)});
}
// The lamp heads and accent lights standing at a point of the map, each at its own height (lightSources).
vec2 sourcesAt(highp vec2 p){
  highp vec2 uv=(p-lightFrame.xy)*lightFrame.zw;
  if(uv.x<0.||uv.y<0.||uv.x>1.||uv.y>1.)return vec2(0.);
  vec2 s=${glsl3 ? "texture" : "texture2D"}(lightMap,uv).ba;
  return lightRise>0.?vec2(s.x,0.):s;
}
// The light a surface of albedo 1 takes from a sample: the street lamps' and the accent windows' (a red-light window's
// glow on the street).
vec3 accentLight(vec2 l){return lightAccent*l.y*.85;}
vec3 lampLight(vec2 l){return LIGHT_LAMP*l.x*1.3+accentLight(l);}
// In an old city on hills (lightRise) nothing in the street shines in the moonlight: people, statues and ledges keep
// the tone of their own paint, dim, and by a lamp they stay below the brightness of its flame.
vec3 oldNight(vec3 c,vec3 paint,float glow){
  if(lightRise<=0.)return c;
  const vec3 eye=vec3(.299,.587,.114);
  float tone=dot(c,eye);
  vec3 dim=mix(vec3(tone),c,.35)+mix(vec3(dot(paint,eye)),paint,.6)*vec3(1.,.9,.82)*.18+vec3(.015);
  return mix(c,dim/(1.+dot(dim,eye)*2.2),glow);
}
vec3 oldLampKnee(vec3 c,float glow){return lightRise>0.?c/(1.+dot(c,vec3(.299,.587,.114))*.7*glow):c;}`;
}
