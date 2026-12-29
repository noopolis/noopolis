import { lamplight } from "../layout/index.ts";
import { eyeDepth, eyeDepthUniform } from "./eye-depth.ts";
import { lodFadeChunk, skyFragmentChunk, skyVertexChunk, trafficAttributes } from "./shader-chunks.ts";
import { sunFragmentChunk, sunVertexChunk } from "./sun-chunks.ts";
import { lightChunk } from "./light-chunks.ts";
import { LANDMARK_STEPS, STEPS } from "./impostor-view.ts";

const oct = `
uniform vec2 singleView;
#define stepsOct (singleView.x>=0.?${LANDMARK_STEPS}.:${STEPS}.)
uniform vec4 sphere;
vec2 encodeView(vec3 v){
  return round((.5+.5*vec2(v.x+v.z,v.x-v.z)/dot(abs(v),vec3(1.)))*stepsOct);
}
mat3 axes(vec2 cell){
  vec2 p=cell*2./stepsOct-1.;
  vec3 v=normalize(vec3((p.x+p.y)*.5,1.-max(abs(p.x),abs(p.y)),(p.x-p.y)*.5));
  vec3 r=normalize(cross(abs(v.y)>.99 ? vec3(0.,0.,-1.) : vec3(0.,1.,0.),v));
  return mat3(r,cross(v,r),v);
}`;

// One instanced draw bakes all directions into disjoint squares. Colour stays
// unlit. Keep palette references so one atlas serves every paint and season.
export const bakeVertex = `precision highp float;
in vec3 position;
in vec3 color;
out vec3 local;
out vec3 paint;
${oct}
void main(){
  float i=float(gl_InstanceID), size=stepsOct+1.;
  vec2 cell=vec2(mod(i,size),floor(i/size));
  bool single=singleView.x>=0.;
  local=(position-sphere.xyz)/sphere.w;
  vec3 p=local*axes(single?singleView:cell);
  // The channels of a tagged paint also carry its finish or its roof cover (roof-cover-chunks.ts). A card keeps the colour.
  paint=color.r<1.5?color:color-2.*floor(color*.5);
  gl_Position=vec4(single?p.xy:(2.*cell+1.+p.xy)/size-1.,-p.z,1.);
}`;

export const bakeFragment = `precision highp float;
in vec3 paint;
in vec3 local;
layout(location=0) out vec4 pigment;
layout(location=1) out vec4 relief;
void main(){
  vec3 n=normalize(cross(dFdx(local),dFdy(local)));
  // Tags: 0 empty, 1 plain, 2 lamp, 3 coloured lamp, 4 ink, 5..12 palette.
  float tag=paint.b<-2.5?3.:paint.b<0.?2.:1.;
  vec3 c=vec3(paint.rg,paint.b<0.?-paint.b-(tag==3.?3.:1.):paint.b);
  if(paint.r<0.){tag=4.; c=vec3(-paint.r);}
  else if(paint.g<0.){tag=4.+round(paint.r); c=vec3(-paint.g);}
  pigment=vec4(c*.5,tag/255.);
  relief=vec4(n*.5+.5,gl_FragCoord.z);
}`;

export const cardVertex = `precision highp float;
in vec3 position;
in float particleAlpha;
uniform mat4 projectionMatrix;
${eyeDepthUniform}
uniform vec4 eyeOrFront;
out vec2 uvAtlas;
flat out vec2 heading;
flat out vec4 paletteA;
flat out vec4 paletteB;
flat out vec3 tint;
flat out float share;
out vec3 world;
flat out vec3 depthAxis;
${oct}
${trafficAttributes}
${skyVertexChunk(true)}
${sunVertexChunk()}
void main(){
  vec3 centre=worldPoint(sphere.xyz);
  heading=itemTurnStep.xy;
  vec3 ray=eyeOrFront.xyz-centre*eyeOrFront.w;
  vec3 d=normalize(vec3(dot(ray.xz,heading),ray.y,dot(ray.xz,vec2(-heading.y,heading.x))));
  bool single=singleView.x>=0.;
  vec2 cell=single?singleView:encodeView(d);
  mat3 basis=axes(cell);
  // Project the sampled right vector onto the actual camera plane.
  vec3 up=normalize(cross(d,basis[0])),right=cross(up,d);
  vec3 q=sphere.w*(right*position.x+up*position.y);
  world=worldPoint(sphere.xyz+q);
  depthAxis=worldPoint(sphere.xyz+d*sphere.w)-centre;
  uvAtlas=(position.xy*.5+.5+ (single?vec2(0.):cell))/(single?1.:stepsOct+1.);
  paletteA=itemPaletteA; paletteB=itemPaletteB; tint=itemInk; share=particleAlpha;
  sunVertex(world);
  skyVertex(world);
  gl_Position=projectionMatrix*vec4(world,1.);
  ${eyeDepth}
}`;

export const cardFragment = `precision highp float;
uniform mat4 projectionMatrix;
${eyeDepthUniform}
uniform sampler2D pigmentMap;
uniform sampler2D reliefMap;
uniform vec3 daylightGain;
uniform float nightGlow;
uniform float opacity;
in vec2 uvAtlas;
flat in vec2 heading;
flat in vec4 paletteA;
flat in vec4 paletteB;
flat in vec3 tint;
flat in float share;
in vec3 world;
flat in vec3 depthAxis;
out vec4 fragColor;
${skyFragmentChunk(true)}
${lightChunk(true)}
${sunFragmentChunk()}
${lodFadeChunk}
void main(){
  if(lodHidden(share)) discard;
  vec4 paint=texture(pigmentMap,uvAtlas);
  int tag=int(round(paint.a*255.));
  if(tag==0) discard;
  vec4 shape=texture(reliefMap,uvAtlas);
  vec3 p=world+depthAxis*(1.-2.*shape.a);
  vec4 clip=projectionMatrix*vec4(p,1.);
  gl_FragDepth=.5+.5*dot(vec3(clip.zw,1.),eyeDepth)/clip.w;
  vec3 n=shape.rgb*2.-1.;
  n.xz=mat2(heading,vec2(-heading.y,heading.x))*n.xz;
  vec3 ink=2.*paint.rgb;
  if(tag==4)ink*=tint;
  if(tag>=5){
    float v=tag<9?paletteA[tag-5]:paletteB[tag-9];
    ink*=vec3(floor(v/65536.),mod(floor(v/256.),256.),mod(v,256.))/255.;
  }
  float vis=1.;
  vec3 c=sunShade(ink,normalize(n),false,vis);
  if(tag==2||tag==3)c=mix(c,tag==3?min(vec3(1.),ink*1.15):vec3(${lamplight.join(",")}),nightGlow);
  else if(nightGlow>0.)c=oldLampKnee(oldNight(c,ink,nightGlow)+ink*(lampLight(lightAt(p))+responseLight(p))*nightGlow,nightGlow);
  fragColor=vec4(skyTint(c),opacity);
}`;
