// Facades drawn by the shader instead of geometry: storeys, window columns, frames, sills and a cornice over a plain
// wall quad, with a deterministic share of windows lit after dusk. A facade vertex has ten floats: position, the
// wall's shaded colour, and the facade coordinates (along the wall in bays, height above the building's floor, the
// roof line's height over that spot, and a packed code). Plain strings and numbers: no three.js import.

import { lamplight } from "../layout/scene-light.ts";
import { skyFragmentChunk, skyVertexChunk } from "./shader-chunks.ts";

export const facadeFloats = 10;
export const facadeLayout = [["position", 3], ["color", 3], ["facade", 4]] as const;

// How a wall's windows are laid out. Blank walls (party walls, ruins) show the plain wall.
export const FacadeStyle = { blank: 0, house: 1, shop: 2, block: 3, church: 4, boat: 5, works: 6 } as const;
export type FacadeStyleId = (typeof FacadeStyle)[keyof typeof FacadeStyle];

export interface FacadeCode {
  // A building's seed, any non-negative integer (only its low bits are kept).
  seed: number;
  style: FacadeStyleId;
  // Ground-floor windows that glow red after dusk.
  red: boolean;
  // Width of one window column in units.
  bay: number;
  // The wall's light factor (about 0.6 to 1.05), so frames shade with their wall.
  shade: number;
}

// Bit layout, lowest first: bay width (6), red (1), style (3), shade (4), seed (9): 23 bits, exact in a float.
const BAY_MIN = 0.4, BAY_STEP = 0.04, SHADE_MIN = 0.6, SHADE_STEP = 0.03;
const clampInt = (n: number, high: number): number => Math.max(0, Math.min(high, Math.round(n)));

export function packFacade({ seed, style, red, bay, shade }: FacadeCode): number {
  const b = clampInt((bay - BAY_MIN) / BAY_STEP, 63), s = clampInt((shade - SHADE_MIN) / SHADE_STEP, 15);
  return b + 64 * ((red ? 1 : 0) + 2 * (style + 8 * (s + 16 * (seed & 511))));
}

export function unpackFacade(code: number): FacadeCode {
  const bay = BAY_MIN + BAY_STEP * (code % 64);
  let rest = Math.floor(code / 64);
  const red = rest % 2 === 1;
  rest = Math.floor(rest / 2);
  const style = (rest % 8) as FacadeStyleId;
  rest = Math.floor(rest / 8);
  const shade = SHADE_MIN + SHADE_STEP * (rest % 16);
  return { seed: Math.floor(rest / 16), style, red, bay, shade };
}

const glsl = (n: number): string => n.toFixed(3);

// The neighbourhood of a building opened in the cutaway, lowered so it shows its floor: within `lowered.z` of
// (lowered.x, lowered.y) nothing stands above height `lowered.w`, and the cap rises again beyond. A zero radius
// lowers nothing.
export const loweredChunk = `uniform vec4 lowered;
float loweredCap(vec2 p){
  if(lowered.z<=0.)return 1e9;
  return lowered.w+max(0.,length(p-lowered.xy)-lowered.z)*1.5;
}`;

export const facadeVertexShader = `precision highp float;
in vec3 position;
in vec3 color;
in vec4 facade;
uniform mat4 projectionMatrix;
uniform mat4 modelMatrix;
uniform vec3 daylightGain;
out vec3 wall;
out vec3 face;
flat out vec4 kind;
flat out float shade;
${loweredChunk}
${skyVertexChunk(true)}
void main(){
  float code=facade.w;
  float bay=${glsl(BAY_MIN)}+${glsl(BAY_STEP)}*mod(code,64.);code=floor(code/64.);
  float red=mod(code,2.);code=floor(code/2.);
  float style=mod(code,8.);code=floor(code/8.);
  shade=${glsl(SHADE_MIN)}+${glsl(SHADE_STEP)}*mod(code,16.);
  kind=vec4(floor(code/16.),style,red,bay);
  wall=color*daylightGain;
  // A lowered wall keeps its storeys from its foot and its roof line at the cap.
  float cap=loweredCap(position.xz),foot=position.y-facade.y,top=min(position.y,cap);
  face=vec3(facade.x,top-foot,min(facade.z,cap-foot));
  skyVertex(vec3(position.x,top,position.z));
  gl_Position=projectionMatrix*modelMatrix*vec4(position.x,top,position.z,1.);
}`;

// Storeys are 1.3 units, the ground floor taller. Each style sets a window's half width and its bottom and top in
// the storey; a window shows only where it fits under the roof line with room for the cornice.
export const facadeFragmentShader = `precision highp float;
in vec3 wall;
in vec3 face;
flat in vec4 kind;
flat in float shade;
uniform vec3 daylightGain;
uniform float nightGlow;
out vec4 fragColor;
${skyFragmentChunk(true)}
const vec3 LAMP=vec3(${lamplight.map(glsl).join(",")});
float rand(float a,float b,float c){
  uvec3 q=uvec3(max(vec3(a,b+64.,c+16.),0.));
  uint h=q.x*747796405u+q.y*2891336453u+q.z*277803737u;
  h^=h>>16u;h*=2246822519u;h^=h>>13u;h*=3266489917u;h^=h>>16u;
  return float(h&65535u)/65535.;
}
// How much of a pixel w wide around x the interval [lo, hi] covers.
float span(float x,float lo,float hi,float w){return clamp((min(hi,x+.5*w)-max(lo,x-.5*w))/w,0.,1.);}
void main(){
  float seed=kind.x,style=kind.y,bay=kind.w;
  bool red=kind.z>.5;
  float along=max(face.x,0.),up=face.y,roof=face.z;
  vec3 color=wall;
  if(style<.5){fragColor=vec4(skyTint(color),1.);return;}
  bool house=style<3.5;
  float ground=style>5.5?1.6:1.65,storey=style>5.5?1.6:1.3;
  float k=0.,y0=0.,h=roof;
  if(style<3.5||style>5.5){
    k=up<ground?0.:1.+floor((up-ground)/storey);
    y0=k<.5?0.:ground+(k-1.)*storey;
    h=k<.5?ground:storey;
  }
  float col=floor(along),x=(fract(along)-.5)*bay,y=up-y0;
  float hw=min(.29,.34*bay),lo=.3,hi=1.12;
  bool door=false,arch=false;
  if(style<1.5){
    if(k<.5){lo=.5;hi=1.4;hw=min(.3,.36*bay);door=rand(seed,col,91.)<.28;}
  }else if(style<2.5){
    if(k<.5){lo=.16;hi=1.38;hw=.43*bay;}
  }else if(style<3.5){
    hw=min(.34,.32*bay);lo=k<.5?.4:.32;hi=k<.5?1.3:1.05;
  }else if(style<4.5){
    hw=min(.4,.28*bay);lo=1.;hi=min(roof-1.,8.);arch=true;
  }else if(style<5.5){
    hw=min(.17,.3*bay);lo=roof-.5;hi=roof-.22;
  }else{
    hw=min(.6,.36*bay);lo=.55;hi=1.15;
  }
  if(door){lo=0.;hi=1.3;hw=min(.24,.3*bay);}
  vec2 gu=vec2(dFdx(along),dFdy(along)),gr=vec2(dFdx(roof),dFdy(roof));
  float slope=dot(gu,gu)>1e-12?clamp(dot(gr,gu)/dot(gu,gu),-8.,8.):0.;
  float roofHere=roof+(col+.5-along)*slope-abs(slope)*hw/bay;
  bool shows=hi>lo+.15&&y0+hi+(house?.22:.12)<=roofHere&&(style<5.5||rand(seed,col,k)<.55)&&(style!=5.||roof>.55);
  float wx=fwidth(along)*bay+1e-4,wy=fwidth(up)+1e-4;
  float share=.35+.2*rand(seed,1.,1.)+.3*(rand(seed,k,7.)-.5);
  if(style>1.5&&style<2.5&&k<.5)share=.85;
  if(style>3.5)share=style<4.5?.3:style<5.5?.55:.2;
  bool lit=rand(seed,col,k)<share&&!door;
  bool redLit=red&&k<.5&&house&&!door;
  vec3 warm=mix(vec3(1.,.74,.4),vec3(1.,.9,.72),rand(seed,col,k+31.))*(.82+.18*rand(seed,col,k+57.));
  vec3 day=vec3(.11,.135,.17)+.08*clamp((y-lo)/max(hi-lo,.01),0.,1.);
  if(style>3.5&&style<4.5)day=vec3(.1,.09,.12);
  vec3 glow=lit?warm:vec3(0.);
  if(style>3.5&&style<4.5)glow*=.55;
  if(redLit){day=mix(day,vec3(.55,.05,.1),.5);glow=vec3(1.,.08,.2);}
  vec3 glass=mix(day*daylightGain,glow,lit||redLit?nightGlow:0.);
  vec3 trim=(house?vec3(.86,.84,.78):vec3(.32,.31,.3))*shade*daylightGain;
  if(door)glass=vec3(.16,.2,.15)*shade*daylightGain;
  float f=.055;
  float outer=0.,pane=0.,sill=0.;
  if(shows){
    if(arch){
      float r=length(vec2(x,max(y-(hi-hw),0.)));
      outer=span(y,lo,1e3,wy)*clamp((hw-r)/wx+.5,0.,1.);
      pane=span(y,lo+f,1e3,wy)*clamp((hw-f-r)/wx+.5,0.,1.);
    }else{outer=span(x,-hw,hw,wx)*span(y,lo,hi,wy);pane=span(x,-hw+f,hw-f,wx)*span(y,lo+f,hi-f,wy);}
    if(house&&!door){
      float bars=(1.-span(x,-.022,.022,wx))*(1.-span(y,lo+(hi-lo)*.6-.022,lo+(hi-lo)*.6+.022,wy));
      pane*=k<.5&&style>1.5?1.:bars;
      sill=span(x,-hw-.05,hw+.05,wx)*span(y,lo-.07,lo,wy);
    }
    if(arch)pane*=1.-span(x,-.018,.018,wx);
  }
  // Thin trim fades out first; once a window is under a pixel or two the wall shows its average glass instead.
  // Foreshortened walls keep their windows longer: the box filter averages a storey's height, not its width.
  float fine=(1.-smoothstep(.25,.6,wx))*(1.-smoothstep(.4,.9,wy)),cell=(1.-smoothstep(.4,.8,wx))*(1.-smoothstep(.9,1.4,wy));
  float window=shows?(arch?outer:span(x,-hw,hw,wx)*span(y,lo,hi,wy)):0.;
  vec3 base=wall;
  if(redLit)base+=vec3(.7,.04,.12)*nightGlow*.45*(1.-smoothstep(0.,ground,y));
  vec3 detail=base;
  if(house)detail=mix(detail,trim,span(up,roof-.14,roof+1.,wy)*fine);
  detail=mix(detail,trim,max(sill,outer)*fine);
  detail=mix(detail,glass,mix(window,pane,fine));
  float cover=shows?2.*hw*(hi-lo)/(bay*h):0.;
  vec3 mean=mix(day*daylightGain,redLit?glow:vec3(1.,.8,.5)*share*1.3,nightGlow);
  vec3 far=mix(base,mean,clamp(cover,0.,.6));
  fragColor=vec4(skyTint(mix(far,detail,cell)),1.);
}`;
