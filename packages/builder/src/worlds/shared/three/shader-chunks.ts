// GLSL3 chunks for the scene shader, shared with the software painter's lamps and weather. Plain strings, no three.js import.
import { bodyGaitShader, bodyIdleShader, bodySkinShader, lamplight, SKY_COLS, SKY_ROWS, solidAlpha, vehicleRigShader, ancientFinishId } from "../layout/index.ts";
import { FINISH_OFFSET } from "./ancient-ink.ts";
import { ancientFinishChunk } from "./ancient-finish-chunks.ts"; import { cabinInkChunk, cabinLightChunk } from "./cabin-light.ts";
import { ancientUniforms } from "./ancient-ground-chunks.ts";
import { ancientSurfaceChunk, GARDEN_TAG, romeModelChunk } from "./ancient-surface-chunks.ts";
import { pompeiiModelChunk } from "./pompeii-chunks.ts";
import { lightChunk } from "./light-chunks.ts";
import { lampFieldChunk, leafNightChunk, nightModelChunk, nightModelLitChunk, streetNightChunk, streetNightLitChunk, streetNightUniform } from "./lamp-field.ts";
import { personLightChunk } from "./person-light-chunks.ts";
import { sunFragmentChunk } from "./sun-chunks.ts";
import { roomLightChunk } from "./room-light-chunks.ts";
import { roofCoverChunk, roofCoverInk } from "./roof-cover-chunks.ts";
import { houseColorGableChunk } from "./house-color-chunks.ts";
import { roofMaterialChunk } from "./material-pass-chunks.ts";
// Model-space breathing, wrist and sleep motion of a robot body (robotMotionPoint in canvas2d, on the GPU).
export const robotMotionShader = `
vec3 robotMotionPoint(vec3 p, vec3 motion) {
  if (motion.x == 0. && motion.y == 0. && motion.z >= 0.) return p;
  if (motion.z < 0.) {
    float ribs = clamp((p.y - .48) / .23, 0., 1.);
    float arm = step(.228, abs(p.z)) * step(.36, p.y) * clamp((.6 - p.y) / .05, 0., 1.);
    if (arm == 0.) return vec3(p.x + motion.x * ribs * .28, p.y + motion.x * ribs, p.z);
    float angle = arm * 1.2 * (p.z > 0. ? -motion.z : motion.y);
    vec2 d = p.xy - vec2(.02, .6);
    float c = cos(angle), s = sin(angle);
    return vec3(.02 + d.x * c - d.y * s, .6 + d.x * s + d.y * c, p.z);
  }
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
// Model-space motion of any body (idle look signals or robot breath/gestures) before its walk.
export const bodyMotionShader = `${robotMotionShader}
${bodyIdleShader}
vec3 bodyMotionPoint(vec3 p, vec3 d, vec2 g, vec4 f){ return d.x<-.5 ? bodyIdlePoint(p,d,g,f) : robotMotionPoint(p,d); }`;
// A tree (itemRoom 8): unit-tall model widened by d.x, trunk stretched by d.y from fork d.z, leaning by gait.
export const treePointShader = `uniform float treeClock;
vec3 treePoint(vec3 p,vec3 d,vec2 lean){
  float ty=d.z*d.y;
  p.y=p.y<d.z ? p.y*d.y : ty+(p.y-d.z)*(1.-ty)/max(1.-d.z,.001);
  float crown=smoothstep(ty*.8,ty+.18,p.y);
  p.xz*=d.x*mix(1.,itemIdle.x,crown);
  p.xz+=lean*p.y;
  float phase=dot(itemAtScale.xz,vec2(.21,.17));
  float wave=.008*sin(treeClock*1.52+phase)+.003*sin(treeClock*3.1+phase+p.x*6.);
  vec2 turn=itemTurnStep.xy;
  p.xz+=vec2(turn.x+.38*turn.y,.38*turn.x-turn.y)*wave*p.y*p.y;
  return p;
}`;
// Transform from an item's model space to world space, shared by scene and sun shadow passes.
export const trafficWorldPointShader = `${bodyMotionShader}
#ifndef UNSKINNED
${bodySkinShader}
#endif
${bodyGaitShader}
${treePointShader}
${vehicleRigShader}
vec3 worldPoint(vec3 p) {
  if(itemRoom>31.5){
    p.x*=itemDeformation.x; p.z*=itemDeformation.z;
    float ph=dot(itemAtScale.xz,vec2(.37,.29));
    p.y+=.014*sin(treeClock*1.35+ph)+.005*sin(treeClock*2.4+ph*1.7)+p.z*.016*sin(treeClock*1.1+ph*.8);
  } else if(itemRoom>23.5){
    p*=itemDeformation;
    float rl=itemGait.x;
    if(abs(rl)>.001){ float cr=cos(rl),sr=sin(rl); p.yz=vec2(p.y*cr-p.z*sr,p.y*sr+p.z*cr); }
  } else if(itemRoom>15.5){ p.x*=itemDeformation.x; p.y=p.y*itemGait.x+dot(p.xz,itemDeformation.yz); }
  else if(itemRoom>7.5) p=treePoint(p,itemDeformation,itemGait);
  else if(isRig(itemDeformation)) p=vehiclePoint(p,itemDeformation,itemGait);
#ifndef UNSKINNED
  else if(itemPose!=0.) p=bodySkinPoint(p);
#endif
  else { p=bodyMotionPoint(p,itemDeformation,itemGait,itemIdle); p=bodyGaitPoint(p,itemTurnStep.z,itemGait,itemIdle.w); }
  vec2 t=itemTurnStep.xy;
  return itemAtScale.xyz+itemAtScale.w*vec3(t.x*p.x-t.y*p.z,p.y,t.y*p.x+t.x*p.z);
}`;
// Per-instance attributes (28 floats): place/scale, heading/stride, ink, room, deformation, gait, palette, idle frame.
export const trafficInstanceFloats = 28;
export const trafficAttributes = `in vec4 itemAtScale; in vec3 itemTurnStep; in vec3 itemInk; in float itemRoom;
in vec3 itemDeformation; in vec2 itemGait; in vec4 itemPaletteA; in vec4 itemPaletteB; in vec4 itemIdle;
#ifdef STATIC_EXTERIOR
const bool trafficPass=false;
#else
uniform bool trafficPass;
#endif
${trafficWorldPointShader}`;
// A vertex colour: a negative red asks for the body's paint, a negative green for one of its palette colours (red is the
// slot, 1 to 8), a negative blue marks a lamp (below -2.5 glows in its own colour). On a model a negative green is a
// view out through glazing (city-solids.ts outlook), lit by the sky outside (lamp flag 3).
// Passes the unlit base albedo and lamp flag to the fragment shader for directional sun and night lighting.
export const sceneInkShader = `
out vec3 inkBase;
out vec4 leafPoint;
flat out float lampFlag; flat out float cabin;
flat out vec3 roomLampDir;
${roofCoverInk}
vec3 paletteRgb(float slot) {
  float k=floor(slot+.5);
  float v=k<4.5?(k<2.5?(k<1.5?itemPaletteA.x:itemPaletteA.y):(k<3.5?itemPaletteA.z:itemPaletteA.w))
    :(k<6.5?(k<5.5?itemPaletteB.x:itemPaletteB.y):(k<7.5?itemPaletteB.z:itemPaletteB.w));
  return vec3(floor(v/65536.),mod(floor(v/256.),256.),mod(v,256.))/255.;
}
void sceneInk(vec3 color) {${cabinInkChunk}
  roofCover=roofInk(color);
  bool glass=color.b<-6.5, coat=!glass && color.b<-4.5, ownGlow=!glass && !coat && color.b<-2.5;
  float blue=glass?-7.-color.b:coat?-5.-color.b:ownGlow?-3.-color.b:(color.b<0.?-1.-color.b:color.b);
  bool view=!trafficPass && color.g<0.;
  vec3 base=trafficPass && color.r<0.?itemInk*(-color.r):trafficPass && color.g<0.?paletteRgb(color.r)*(-color.g)
    :vec3(color.r,view?-1.-color.g:color.g,blue);
  if(trafficPass && ownGlow && itemDeformation.x<-.5) base*=bodyIdleLight(itemDeformation);
  inkBase=base;
  bool leaf=trafficPass && itemRoom>7.5 && itemRoom<15.5 && color.b>.5;
  leafPoint=leaf ? vec4(position*itemAtScale.w,itemIdle.x) : vec4(0.);
  lampFlag=leaf?-1.:view?3.:glass?5.:coat?4.:ownGlow?2.:(color.b<0.?1.:0.);
  roomLampDir=trafficPass && mod(itemRoom,2.)>0.5?normalize(vec3(itemTurnStep.x,0.55,itemTurnStep.y)):vec3(0.);
}`;
// The first s of each 4x4 block fade in, the last (1-s) fade out (map-tiles-fade.ts).
export const lodFadeChunk = `uniform float lodFade; uniform vec2 lodOrigin;
const float LOD_ORDER[16]=float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
float lodOrder(){
  ivec2 p=(ivec2(gl_FragCoord.xy)-ivec2(lodOrigin))&3;
  return (LOD_ORDER[p.y*4+p.x]+.5)/16.;
}
bool lodHidden(float share){
  if(share>=1.) return false;
  return share>=0. ? lodOrder()>=share : lodOrder()<1.+share;
}
bool lodHidden(){return lodHidden(lodFade);}`;
// Indoors (an opened floor, a body in a room): the daylight through the windows, soft, warm and even from wall to wall,
// a little stronger on what faces the sun's side; after dusk the room's lamps. Never the sky's cold shadow, which the
// storeys above would cast over the whole room. Needs the sun and daylight uniforms.
export const indoorChunk = `vec3 indoorLight(vec3 N,bool ancient){
  vec3 outdoor=sunShadowParams.x<-0.5 ? daylightGain : sunAmbient+sunColor*clamp(sunDir.y*2.5,0.,1.)*.6;
  float day=clamp(dot(outdoor,vec3(.3,.59,.11))*1.3,0.,1.);
  vec3 window=normalize(vec3(sunDir.x,0.,sunDir.z)+vec3(0.,.45,0.));
  float facing=.74+.26*clamp(dot(N,window)*.5+.5,0.,1.), sky=.9+.1*N.y;
  vec3 daylight=vec3(1.05,.98,.89)*(.4+.66*day)*facing*sky;
  vec3 lamps=ancient ? vec3(.42,.33,.26)*(.58+.18*clamp(N.y,0.,1.)) : vec3(1.,.8,.6)*(.62+.18*clamp(N.y,0.,1.));
  return mix(daylight,lamps,clamp(nightGlow,0.,1.));
}`;

// Pass 0 draws models at an opacity, lit by directional sun with cast shadows and after dusk by baked lamps;
// pass 1 draws solid weather and pass 2 its blended particles.
export const sceneFragmentShader = `precision highp float;
in vec3 inkBase;
flat in float lampFlag;
in vec3 lightPoint;
#ifdef STATIC_EXTERIOR
// Solid tiles have no body transforms, room lights, leaf motion or weather coverage.
const vec3 roomLampDir=vec3(0.),smoothNormal=vec3(0.); const float smoothLit=0.,indoorLit=0.,isTraffic=0.,coverage=1.; const int atmospherePass=0;
#else
in vec4 leafPoint;
flat in vec3 roomLampDir;
in vec3 smoothNormal;
flat in float smoothLit;
flat in float indoorLit; flat in float cabin;
flat in float isTraffic;
uniform int atmospherePass;
in float coverage;
#endif
uniform vec2 viewAway;
uniform float viewTilt;
uniform float cutHeight;
uniform vec3 daylightGain;
uniform float nightGlow;
uniform float sunReceive;
${skyFragmentChunk(true)}
${lightChunk(true)}
${streetNightUniform + leafNightChunk + "\n" + lampFieldChunk}
${sunFragmentChunk()}
uniform float opacity;
out vec4 fragColor;
const vec3 LAMP_EMIT=vec3(${lamplight.map((x) => x.toFixed(3)).join(",")});
${indoorChunk}${personLightChunk}${roomLightChunk}
${lodFadeChunk}
#ifndef AUTHORED_SURFACE
${roofCoverChunk}${roofMaterialChunk}${houseColorGableChunk}
#ifndef MODERN_ONLY
${ancientUniforms}
${ancientSurfaceChunk}
float hash(vec2 p){return roofHash(p);}
${ancientFinishChunk}${romeModelChunk}${pompeiiModelChunk}
#endif
#endif
void main(){
  if (lightPoint.y > cutHeight) discard;
#ifdef INSTANCE_FADE
  if(lodHidden(coverage)) discard;
#else
  if(lodHidden()) discard;
#endif
  if(atmospherePass==1 && coverage<${solidAlpha}) discard;
  if(atmospherePass==2 && (coverage<=0. || coverage>=${solidAlpha})) discard;
  if(atmospherePass!=0){
    fragColor=vec4(skyTint(inkBase),atmospherePass==2 ? coverage : opacity);
    return;
  }
  vec3 rawN=cross(dFdx(lightPoint)*512.,dFdy(lightPoint)*512.);
  vec3 nearN=cross(dFdx(smoothNormal)*512.,dFdy(smoothNormal)*512.); float lenN=length(rawN=smoothLit<-.5 ? nearN : rawN);
  vec3 N=lenN>1e-6 ? rawN/lenN : vec3(0.,1.,0.);
  // A smooth normal turns to the side the face shows, whatever way its model winds.
  if(smoothLit>0.5 && length(smoothNormal)>1e-6){
    vec3 s=normalize(smoothNormal);
    N=dot(s,N)<0. ? -s : s;
  }
  float shadowVis=1.;
  if(smoothLit>0.5){ sunBiasScale=4.; sunShadowSoft=.6; }
#ifndef AUTHORED_SURFACE
  float garden=roofCover-${GARDEN_TAG}.,cover=garden<-.5?roofCover:0.,finish=cover-${FINISH_OFFSET}.; // A garden wall is plain paint but for Rome close up.
#ifdef ROOF_TILES
  vec3 ink=cover>.5 && cover<1.5 ? inkBase : (cover>.5 && finish<.5 ? roofSurface(inkBase,lightPoint,cover,N.y) : applyHouseGableWall(inkBase,N,lightPoint,cover,isTraffic,lampFlag,indoorLit));
  if(finish<.5&&isTraffic<.5&&lampFlag<.5&&indoorLit<.5&&inkBase.r>1.45*inkBase.g&&inkBase.g>1.24*inkBase.b&&cover>.5&&cover<1.5) ROOF_TILES
#else
  vec3 ink=cover>.5 && finish<.5 ? roofSurface(inkBase,lightPoint,cover,N.y) : applyHouseGableWall(inkBase,N,lightPoint,cover,isTraffic,lampFlag,indoorLit);
#endif
#ifndef MODERN_ONLY
  if(cover>6.5 && finish<.5) ink=romeRoof(inkBase,lightPoint); // Rome in the Detailed look (rome-roofs.ts).
  if(ancientMaterial>.5 && finish>.5) {
    vec3 n=abs(N);
    vec2 uv=n.y>max(n.x,n.z)?lightPoint.xz:vec2(n.x>n.z?lightPoint.z:lightPoint.x,lightPoint.y);
    if(dot(roofLay,roofLay)>0.){ vec2 way=normalize(roofLay); uv=vec2(n.y>max(n.x,n.z)?dot(lightPoint.xz,vec2(-way.y,way.x)):lightPoint.y,dot(lightPoint.xz,way)); } ink=faceFinish(ink,finish,uv,length(fwidth(uv))); if(closeLook>.5 && ancientMaterial<1.5 && indoorLit<.5 && finish==${ancientFinishId.latericium}.) ink=romeBrick(inkBase,uv,3.,length(fwidth(uv))); if(closeLook>.5 && ancientMaterial<1.5 && indoorLit<.5) ink=romeRound(romeStone(ink,inkBase,finish,clamp(nightGlow,0.,1.)),lightPoint,N);
    if(finish==${ancientFinishId.terracotta}.) ink=ancientRoofTiles(ink,lightPoint,N);
    if(finish==${ancientFinishId.terracotta}. && closeLook>.5 && ancientMaterial<1.5 && indoorLit<.5 && N.y>.3) ink=romeGreen(inkBase) ? romeLawn(lightPoint) : romeTop(inkBase,lightPoint,N,length(fwidth(lightPoint)));
  }
  if(ancientMaterial>.5 && isTraffic<.5 && lampFlag<.5 && indoorLit<.5 && cover<.5) ink=closeLook<.5||ancientMaterial>1.5 ? ancientModelSurface(ink,lightPoint,N) : garden>-.5 ? romeGarden(ink,lightPoint,N,garden) : romeModel(ink,lightPoint,N);
  if(closeLook>.5 && pompeiiDetailed() && isTraffic<.5 && lampFlag<.5 && indoorLit<.5 && (cover<.5 || finish>.5)) { vec3 n=abs(N); ink=pompeiiFace(ink,inkBase,cover<.5?0.:finish,n.y>max(n.x,n.z)?lightPoint.xz:vec2(n.x>n.z?lightPoint.z:lightPoint.x,lightPoint.y),lightPoint,N); }
#endif
#else
  vec3 ink=inkBase;
#endif
#if !defined(AUTHORED_SURFACE) && !defined(MODERN_ONLY)
  bool ancientIndoor=ancientMaterial>.5;
#else
  bool ancientIndoor=false;
#endif
  bool room=indoorLit>0.5 && sunReceive>0.5 && roomCount>0;
  vec3 shaded=lampFlag>2.5&&lampFlag<3.5 ? ink*outlookLight() : room ? ink*roomLight(lightPoint,N)
    : indoorLit>0.5 && sunReceive>0.5 ? ink*indoorLight(N,ancientIndoor) : sunReceive>0.5 ? sunShade(ink,N,false,shadowVis) : ink*daylightGain;
#ifdef RESORT_GROUNDS
  if(isTraffic<.5&&indoorLit<.5&&lampFlag<.5&&sunReceive>.5){float loC=min(inkBase.r,min(inkBase.g,inkBase.b)),hiC=max(inkBase.r,max(inkBase.g,inkBase.b));if(loC>.42&&hiC-loC<.26)shaded=mix(shaded,vec3(1.10,.99,.81)*dot(shaded,vec3(.3,.6,.1)),sunGrade.y*(1.-nightGlow));}
#endif
#ifndef AUTHORED_SURFACE
  if(materialPass>0.&&indoorLit<.5&&isTraffic<.5&&lampFlag<.5&&sunReceive>.5) shaded=roofPhotoShade(shaded,roofMaterialResponse(shaded,ink,lightPoint,N,cover,shadowVis),ink,lightPoint,N.y,cover,shadowVis);
#endif
  vec3 emit=lampFlag>1.5 ? min(vec3(1.),inkBase*1.15) : LAMP_EMIT;
  if(lampFlag>1.5 && lampFlag<2.5 && isTraffic>1.5){
    // Houseboat recessed window: dark sky-reflecting interior by day, full warm recessed room gradient at night.
    vec3 Vw=skyEye.w>.5 ? normalize(skyEye.xyz-lightPoint) : normalize(-skyFront);
    vec3 Rw=reflect(-Vw,N);
    shaded=mix(shaded*.18,skyLookup(vec3(Rw.x,max(Rw.y,.06),Rw.z))*.62,.34+.38*pow(1.-clamp(dot(N,Vw),0.,1.),3.));
  }
  vec3 c=mix(shaded,emit,step(0.5,lampFlag)*step(lampFlag,2.5)*(room ? max(nightGlow,.55) : nightGlow));
  if(lampFlag>3.5){
    // Glossy car clearcoat (4) and dark sky-reflecting glass (5): real Fresnel sky mirror + sun specular.
    vec3 V=skyEye.w>.5 ? normalize(skyEye.xyz-lightPoint) : normalize(-skyFront);
    vec3 R=reflect(-V,N), skyR=skyLookup(vec3(R.x,max(R.y,.05),R.z));
    float fr=pow(1.-clamp(dot(N,V),0.,1.),4.), gl=step(4.5,lampFlag);
    float sp=pow(max(dot(N,normalize(V+sunDir)),0.),mix(64.,108.,gl))*shadowVis*(1.-nightGlow);
    c=mix(c,skyR*mix(.92,.85,gl),mix(.08+.46*fr,.26+.58*fr,gl)*(1.-.65*nightGlow))+sunColor*sp*mix(.60,.90,gl);
  }
  if(indoorLit<-0.5 && lampFlag<0.5) c*=mix(vec3(1.),vec3(.48,.42,.36),clamp(nightGlow,0.,1.));${nightModelChunk}${streetNightChunk}
  // Plants by night, as the crowns of the trees: no green, and white blossom takes little of the sky.
  if(isTraffic>1.1 && isTraffic<1.5) c=mix(c,leafNight(c)*(1.-.7*smoothstep(.1,.5,dot(ink,vec3(.2126,.7152,.0722)))),nightGlow);
#ifndef STATIC_EXTERIOR
  bool oldStreet=lightRise>0.&&nightGlow>0.&&abs(lampFlag)<.5&&abs(indoorLit)<.5;
  if(oldStreet)c=oldNight(c,ink,nightGlow);
#endif
#ifdef RESORT_GROUNDS
  if(lampFlag<0.5 || lampFlag>3.5) c*=mix(vec3(1.),vec3(.24,.21,.17),smoothstep(.2,1.,nightGlow));
#endif
  if((lampFlag<0.5 || lampFlag>3.5) && indoorLit<0.5 && nightGlow>0.)
    c+=ink*(lampLight(lightAt(lightPoint))+responseLight(lightPoint))*nightGlow;${nightModelLitChunk}${streetNightLitChunk}
#ifndef STATIC_EXTERIOR
  if(oldStreet)c=oldLampKnee(c,nightGlow);
#endif
  // A white hull lies low on dark water, out of the lamps' cones: it stays dim after dark.
  if(isTraffic>1.5 && (lampFlag<.5 || lampFlag>3.5)) c/=1.+1.6*clamp(nightGlow,0.,1.)*smoothstep(.35,.8,dot(ink,vec3(.2126,.7152,.0722)));
  if(lampFlag<0.5 && roomLampDir.y>0.1 && indoorLit>0.5){
    // A figure in a red-light window (lamp-lit and inside): the soft warm light of the room's lamp from above, wrapped
    // round her so skin reads as skin, and the red neon of the frame in front, rising toward the glass.
    vec3 lamp=normalize(roomLampDir+vec3(0.,.9,0.)),neon=normalize(vec3(roomLampDir.x,-.15,roomLampDir.z));
    float key=clamp(dot(N,lamp)*.5+.5,0.,1.),front=clamp(dot(N,neon)*.5+.5,0.,1.);
    c=ink*(vec3(.68,.45,.39)*(.18+.6*key*key)+vec3(.5,.08,.11)*front*front*.45+vec3(.04,.02,.05));
  }else if(lampFlag<0.5 && roomLampDir.y>0.1){
    // A close-up body wraps the room's light round its curves, so a chin or a cheek turned from the lamp stays skin.
    float facing=dot(N,roomLampDir), ndl=smoothLit>0.5 ? clamp(facing*.5+.5,0.,1.) : clamp(facing,0.,1.);
    vec3 warm=mix(vec3(.62,.34,.38),vec3(1.45,.62,.55),ndl);
    c=shaded*warm+vec3(.28,.05,.06)*ndl;
  }else if(lampFlag>1.5 && lampFlag<2.5 && roomLampDir.y>0.1 && indoorLit>0.5){
    // White and neon fabric under the window's black light glows its own colour, its folds still showing.
    c=mix(shaded,emit*(.62+.38*clamp(dot(N,normalize(roomLampDir+vec3(0.,.5,0.)))*.5+.5,0.,1.)),nightGlow);
  }
  // A close-up body takes a soft fill from the viewer's side, in the scene's own ambient, so a face in shade still reads.
  // A window figure has the neon in front instead.
  if(smoothLit>0.5 && lampFlag<0.5 && !(roomLampDir.y>0.1 && indoorLit>0.5)){
    vec3 V=normalize(vec3(-viewAway.x*cos(viewTilt),sin(viewTilt),-viewAway.y*cos(viewTilt)));
    vec3 ambient=room ? roomLight(lightPoint,V)*.22 : indoorLit>0.5 ? indoorLight(V,ancientIndoor)*.22
      : sunShadowParams.x<-0.5 ? daylightGain*.3 : sunAmbient*mix(1.,.18,clamp(nightGlow,0.,1.));
    vec3 filled=c+ink*ambient*(roomLampDir.y>0.1 ? 1.1 : .95)*max(dot(N,V),0.);
    c=smoothLit>1.5 && indoorLit<.5 && sunShadowParams.x>=-.5 ? mix(personLight(c,ink,sunAmbient,max(dot(N,V),0.),shadowVis*sunGrade.x*clamp(dot(N,sunDir)*1.5,0.,1.)),filled,clamp(nightGlow,0.,1.)) : filled;
  }
#ifndef STATIC_EXTERIOR
  if(lampFlag<-.5){
    // Break the near sprays into leaf-sized flecks in the model's frame.
    // Fade before they become subpixel to keep a moving canopy stable.
    vec3 q=leafPoint.xyz*vec3(16.,22.,16.);
    float detail=1.-smoothstep(.24,1.05,length(fwidth(q)));
    vec3 h=fract(floor(q)*vec3(.1031,.1030,.0973));
    h+=dot(h,h.yzx+33.33);
    float noise=fract((h.x+h.y)*h.z);
    if(noise<(1.18-leafPoint.w)*detail) discard;
    c*=1.+detail*(noise-.51)*.65;
  }
#endif
#ifdef AUTHORED_SURFACE
  vec3 direction=vec3(-viewAway.x*cos(viewTilt),sin(viewTilt),-viewAway.y*cos(viewTilt));
  c=surfaceColour(c,N,lightPoint,direction,nightGlow);
#endif${cabinLightChunk}
  fragColor=vec4(skyTint(c),opacity);
}`;

// Sky over a lit surface: cloud shadows (red), wet darkening (green), and horizon air or haze.
// With skyAir.z > 0 it fades toward the sky table and low deck; by night (skyShade.z) it only lightens.
export function skyVertexChunk(glsl3: boolean): string {
  return `uniform vec4 skyShadowFrame; uniform vec3 skyShadowSlope; uniform vec4 skyHazeAxis;
${glsl3 ? "out" : "varying"} vec4 skyCoord; ${glsl3 ? "out" : "varying"} vec3 skyWorld;
void skyVertex(vec3 p){
  vec2 q=p.xz-skyShadowSlope.xy*(p.y-skyShadowSlope.z);
  skyCoord=vec4((q-skyShadowFrame.xy)*skyShadowFrame.zw,dot(skyHazeAxis.xyz,p)+skyHazeAxis.w,p.y-skyShadowSlope.z);
  skyWorld=p;
}`;
}
// The sky's colour along a direction, from its table: bearing from the sun across, elevation (as its square root) up.
export function skyLookupChunk(glsl3: boolean): string {
  return `uniform sampler2D skyTable; uniform vec4 skySun;
vec3 skyLookup(vec3 d){
  float v=sqrt(asin(clamp(d.y,0.,1.))/1.5707963);
  vec2 h=d.xz/max(length(d.xz),1e-5),s=skySun.xz/max(length(skySun.xz),1e-5);
  float u=acos(clamp(dot(h,s),-1.,1.))/3.1415927;
  return ${glsl3 ? "texture" : "texture2D"}(skyTable,vec2((u*${SKY_COLS - 1}.+.5)/${SKY_COLS}.,(v*${SKY_ROWS - 1}.+.5)/${SKY_ROWS}.)).rgb;
}`;
}
export function skyDeckChunk(): string {
  return `uniform vec4 skyDeck; uniform vec4 skyDeckBelow; uniform vec4 skyDeckAbove;
float deckHidden(vec3 p,vec3 e,bool above){
  float lo=min(p.y,e.y),hi=max(p.y,e.y),dy=hi-lo;
  float inside=max(0.,min(hi,skyDeck.y)-max(lo,skyDeck.x));
  float run=dy>1e-3 ? inside*distance(p,e)/dy : (p.y>skyDeck.x && p.y<skyDeck.y ? distance(p,e) : 0.);
  float hidden=1.-exp(-skyDeck.z*run);
  return above ? min(hidden,mix(skyDeck.w,min(.97,skyDeck.w+.22),smoothstep(skyDeck.x,mix(skyDeck.x,skyDeck.y,.25),p.y))) : hidden;
}`;
}

export function skyFragmentChunk(glsl3: boolean): string {
  return `uniform sampler2D skyShadow; uniform vec4 skyHaze; uniform vec3 skyShade; uniform vec4 skyAir;
uniform vec3 skyMirror; uniform vec4 skyEye; uniform vec3 skyFront;
${glsl3 ? "in" : "varying"} vec4 skyCoord; ${glsl3 ? "in" : "varying"} vec3 skyWorld;
${skyLookupChunk(glsl3)}
${skyDeckChunk()}
vec3 skyTint(vec3 c){
  vec3 own=c;
  if(skyShade.x+skyShade.y>0.){
    vec2 uv=skyCoord.xy;
    float inside=step(0.,uv.x)*step(uv.x,1.)*step(0.,uv.y)*step(uv.y,1.);
    vec2 s=${glsl3 ? "texture" : "texture2D"}(skyShadow,clamp(uv,0.,1.)).rg;
    c*=1.-skyShade.x*inside*s.r;
    float wet=skyShade.y*s.g*(.45+.55*clamp(1.-skyCoord.w*.35,0.,1.));
    c*=1.-wet;
    // Wet ground and walls mirror a little of the sky over them.
    c+=skyAir.w*wet*skyMirror;
  }
  vec3 hazed;
  if(skyAir.z>0.){
    bool eye=skyEye.w>.5;
    vec3 away=eye ? skyWorld-skyEye.xyz : -skyFront;
    float dist=eye ? length(away) : max(skyCoord.z,0.);
    float fade=1.-exp(-skyAir.x*dist);
    hazed=mix(c,skyLookup(vec3(away.x,0.,away.z)),eye ? fade : min(fade,skyAir.y));
    if(skyDeck.z>0.){
      vec3 e=eye ? skyEye.xyz : skyWorld+skyFront*1e4;
      bool above=!eye || e.y>skyDeck.y;
      hazed=mix(hazed,above ? skyDeckAbove.rgb : skyDeckBelow.rgb,deckHidden(skyWorld,e,above));
    }
  } else hazed=mix(c,skyHaze.rgb,skyHaze.a*(1.-exp(-max(skyCoord.z,0.))));
  return mix(hazed,max(own,hazed),skyShade.z);
}`;
}
