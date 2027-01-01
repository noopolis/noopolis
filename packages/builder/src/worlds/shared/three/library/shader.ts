// Draws library people of every size with one light, so nobody changes when a body size does. The far sizes have no
// vertex attributes: corners and bones are read from two whole-number textures by the number of the corner.
import { EVENING_SHADE } from "../../layout/index.ts";
import { eyeDepth, eyeDepthUniform } from "../eye-depth.ts";
import { lightChunk } from "../light-chunks.ts";
import { personLightChunk } from "../person-light-chunks.ts";
import { skyFragmentChunk, skyVertexChunk } from "../shader-chunks.ts";
import { sunFragmentChunk, sunVertexChunk } from "../sun-chunks.ts";
import { ROMAN_SEAT } from "./frame.ts";
import { metalChunk, nearChunk, nearFragmentChunk, nearShadowChunk } from "./near-shader.ts";
import { FRAMES_ACROSS, MOTION_WIDTH, SHAPE_WIDTH } from "./pack.ts";

const poseChunk = `precision highp float; precision highp int;
uniform highp isampler2D motionMap;
in vec4 personAt;    // place, world units a metre
in vec4 personTurn;  // the way ahead on the ground, four times the room and the lean to the right, size against life
in vec4 personNow;   // two frames, the way between, how much of the frames before is left
in vec4 personThen;  // two frames, the way between, the bone a thing hangs on
in vec3 personPart;  // the first corner or minus the first texel of a seated size (pack.ts), how many, the size of a thing or how much too low a seat is
void bone(float frame,int j,out vec4 q,out vec3 t){
  int f=int(frame);
  ivec2 p=ivec2((f%${FRAMES_ACROSS})*${MOTION_WIDTH / FRAMES_ACROSS}+j*2,f/${FRAMES_ACROSS});
  q=vec4(texelFetch(motionMap,p,0))/32767.; t=vec3(texelFetch(motionMap,p+ivec2(1,0),0).xyz)*${(4 / 32767).toExponential(9)};
}
void mixed(vec3 frames,int j,out vec4 q,out vec3 t){
  bone(frames.x,j,q,t);
  if(frames.x==frames.y) return;
  vec4 r; vec3 s; bone(frames.y,j,r,s);
  q=mix(q,dot(q,r)<0. ? -r : r,frames.z); t=mix(t,s,frames.z);
}
uniform float screw; // one: a change of motion turns every bone along a screw, so raised hands keep their size
vec4 twist(vec3 t,vec4 q){ return vec4(q.w*t+cross(t,q.xyz),-dot(t,q.xyz)); }
vec3 turned(vec4 q,vec3 v){ return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v); }
void posed(int j,vec3 p,vec3 n,out vec3 P,out vec3 N){
  vec4 q; vec3 t;
  mixed(personNow.xyz,j,q,t);
  if(personNow.w>0.){
    vec4 r; vec3 s; mixed(personThen.xyz,j,r,s);
    if(dot(q,r)<0.) r=-r;
    if(screw>0.){
      q=normalize(q); r=normalize(r);
      vec4 d=mix(twist(t,q),twist(s,r),personNow.w); q=mix(q,r,personNow.w);
      t=(q.w*d.xyz-d.w*q.xyz-cross(d.xyz,q.xyz))/dot(q,q);
    } else { q=mix(q,r,personNow.w); t=mix(t,s,personNow.w); }
  }
  q=normalize(q); P=turned(q,p)+t; N=turned(q,n);
}
// Their own frame (Z ahead, X to their left) in the world, metres to world units.
float roomOf(){ return floor(personTurn.z/4.+.5); }
vec3 placed(vec3 p){
  float lean=personTurn.z-4.*roomOf(); if(lean!=0.) p.xy=vec2(p.x*cos(lean)-p.y*sin(lean),p.x*sin(lean)+p.y*cos(lean));
  return vec3(p.x*personTurn.y+p.z*personTurn.x,p.y,-p.x*personTurn.x+p.z*personTurn.y);
}
// On a step lower than a seat the shins reach ahead, until the soles stand on the step below.
void stretched(inout vec3 p){
  float under=${ROMAN_SEAT}-p.y,low=personThen.w>0. ? 0. : personPart.z/${ROMAN_SEAT}; if(low<=0.||under<=0.) return;
  p.y+=under*low; p.z+=under*min(.5,sqrt(low*(2.-low)));
}
void body(vec3 p,vec3 n,ivec4 joints,vec4 weights,out vec3 P,out vec3 N){
  vec3 a,b; P=N=vec3(0.);
  for(int i=0;i<4;i++) if(weights[i]>0.){ posed(joints[i],p,n,a,b); P+=a*weights[i]; N+=b*weights[i]; }
  stretched(P);
  P=personAt.xyz+placed(P)*personAt.w*personTurn.w; N=normalize(placed(N));
}`;

/** `seats`: also reads the largest seated size, whose corners lend everything but their place from the standing ones (pack.ts). */
const farChunk = (seats: boolean): string => `uniform highp usampler2D shapeMap; uniform vec2 shapeSpan;
vec4 bytes(uint v){ return vec4(v&255u,v>>8&255u,v>>16&255u,v>>24); }
vec3 unfold(vec2 e){ vec3 n=vec3(e,1.-abs(e.x)-abs(e.y)); if(n.z<0.) n.xy=(1.-abs(n.yx))*vec2(n.x<0.?-1.:1.,n.y<0.?-1.:1.); return normalize(n); }
uvec4 shapeAt(int i){ return texelFetch(shapeMap,ivec2(i%${SHAPE_WIDTH},i/${SHAPE_WIDTH}),0); }
bool corner(out vec3 p,out vec3 n,out vec2 uv,out ivec4 joints,out vec4 weights,out uvec4 more){
  if(float(gl_VertexID)>=personPart.y) return false;
${seats ? `  int first=int(personPart.x),sat=-first; uvec4 a;
  if(sat>0){ first=int(shapeAt(sat).x); a=shapeAt(sat+1+gl_VertexID/2); if((gl_VertexID&1)>0) a.xy=a.zw; } // as they sit: the place is their own
  uvec4 rest=shapeAt((first+gl_VertexID)*2); more=shapeAt((first+gl_VertexID)*2+1); if(sat>0) rest.xy=a.xy; a=rest;` : `  int i=(int(personPart.x)+gl_VertexID)*2;
  uvec4 a=shapeAt(i); more=shapeAt(i+1);`}
  p=vec3(a.x&65535u,a.x>>16,a.y&65535u)/65535.*shapeSpan.y+shapeSpan.x;
  ivec2 e=ivec2(int(a.y<<8)>>24,int(a.y)>>24); n=unfold(vec2(e)/127.);
  uv=vec2(a.z&65535u,a.z>>16)/65535.; joints=ivec4(bytes(a.w)); weights=bytes(more.x)/255.;
  if(personThen.w>0.){ p*=personPart.z; joints=ivec4(int(personThen.w)); }
  return true;
}
const vec4 AWAY=vec4(2.,2.,2.,1.);`;

export const crowdVertex = (near: boolean, seats = false): string => `${poseChunk}
${near ? nearChunk : farChunk(seats)}
in uvec4 personInks;
uniform mat4 projectionMatrix;
${eyeDepthUniform}
${skyVertexChunk(true)}
${sunVertexChunk()}
out vec2 vUv; out vec3 vNormal; out vec4 vPaint; out vec4 vZones; flat out vec3 vInk[4]; flat out vec3 vHair; flat out vec2 vRoom;
void main(){
  vec3 P,N; vPaint=vZones=vec4(0.);
${near ? `  vec3 p,n; atRest(p,n); ivec4 j=bones(); body(p,n,j,weights,P,N); vUv=uv; nearBody(p,j,P,N);` : `  vec3 p,n; ivec4 joints; vec4 weights; uvec4 more;
  if(!corner(p,n,vUv,joints,weights,more)){ gl_Position=AWAY; return; }
  body(p,n,joints,weights,P,N);
  if(more.w>0u){ vPaint=bytes(more.y)/255.; vZones=bytes(more.z)/255.; }`}
  for(int i=0;i<4;i++){ vec3 r=vec3(personInks[i]&255u,personInks[i]>>8&255u,personInks[i]>>16&255u)/255.; vInk[i]=r*r*4.; }
  vHair=vec3(personInks[0]>>24,personInks[2]>>24,personInks[3]>>24)/255.; vHair*=vHair*4.;
  vNormal=N; vRoom=vec2(roomOf(),smoothstep(1.02,1.6,personTurn.w));
  gl_Position=projectionMatrix*vec4(P,1.);
  ${eyeDepth}
  skyVertex(P); sunVertex(P);
}`;

export const shadowVertex = (near: boolean, seats = false): string => `${poseChunk}
${near ? nearChunk : farChunk(seats)}
${near ? nearShadowChunk : ""}
uniform highp mat4 sunLightMatrix;
void main(){
  vec3 P,N;
${near ? `  vec3 p,n; atRest(p,n); ivec4 j=bones(); body(p,n,j,weights,P,N); P=strandShade(p,j,P,sunLightMatrix);` : `  vec3 p,n; vec2 uv; ivec4 joints; vec4 weights; uvec4 more;
  if(!corner(p,n,uv,joints,weights,more)){ gl_Position=AWAY; return; }
  body(p,n,joints,weights,P,N);`}
  gl_Position=sunLightMatrix*vec4(P,1.);
}`;

/** The city's light on a person (person-glb-light.ts), with the sky from above and the street from below. `room`: in a
 *  lit room, and how much larger than life. */
export const cityChunk = `precision highp float;
uniform vec3 daylightGain; uniform float nightGlow,fewLamps,deepShade; // fewLamps: 1 in a city of oil lamps; deepShade: 1 where no walls of a street throw light into the shade
uniform highp vec4 viewEye; uniform vec2 viewAway; uniform float viewTilt;
${skyFragmentChunk(true)}
${lightChunk(true)}
${sunFragmentChunk()}
${personLightChunk}
vec3 toLinear(vec3 c){ return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(.04045,c)); }
vec3 toScreen(vec3 c){ return mix(c*12.92,1.055*pow(max(c,vec3(1e-5)),vec3(1./2.4))-.055,step(.0031308,c)); }
vec3 towardEye(vec3 p){ return viewEye.w>.5 ? viewEye.xyz-p : vec3(-viewAway.x*cos(viewTilt),sin(viewTilt),-viewAway.y*cos(viewTilt)); }
vec3 cityLight(vec3 ink,vec3 N,vec2 room,float skin,float hair){
  float vis=1.,night=clamp(nightGlow,0.,1.); sunBiasScale=4.; sunShadowSoft=.3-.18*deepShade;
  vec3 c=sunShade(ink,N,false,vis),V=normalize(towardEye(skyWorld));
  float lit=vis*sunGrade.x*clamp(dot(N,sunDir)*1.5,0.,1.),face=max(dot(N,V),0.),up=N.y*.5+.5,fill=1.-.65*deepShade;
  c=mix(personLight(c,ink,sunAmbient*fill,face,lit),c,night);
  c*=mix(.80-.14*deepShade*(1.-lit)*(1.-night),1.06,up);
  c+=ink*dot(sunAmbient,vec3(.3,.59,.11))*.30*fill*(1.-up*.6)*(1.-lit)*(1.-night)*vec3(1.03,1.,.95);
  // The face in direct light needs one exposure. Use the original texture here, before the final
  // tone curve. Even the side of a nose facing away from the sun can be on a sunlit street.
  float mask=clamp(skin+hair,0.,1.);
  if(mask>0. && sunGrade.x>0. && night<1.){
    float ndl=max(dot(N,sunDir),0.);
    float reach=ndl>.001 ? vis : sunShadowAt(0.);
    float sun=smoothstep(sunShadowSoft,1.,reach)*sunGrade.x*(1.-night);
    float h=max(dot(normalize(sunDir+V),N),0.);
    vec3 shine=mix(vec3(.065)*pow(h,32.),vec3(.11,.12,.135)*pow(h,13.),hair);
    // Keep the sky and bounced light on both sides of the shadow edge. Swapping to a
    // different tone curve in shade can make the face darker as it comes into sunlight.
    vec3 diffuse=ink*(sunAmbient*(.89+.16*up)+sunColor*(.37*ndl));
    diffuse-=ink*sunAmbient*(.24*(1.-up)*(1.-ndl)*deepShade); // what looks down or away from the sun has less of the sky
    if(sunEvening.w>0.)diffuse+=ink*sunAmbient*(sunEvening.xyz-1.)*(sun*(.89+.16*up));
    vec3 shade=diffuse-ink*sunColor*(.20*ndl);
    shade-=ink*sunColor*(.10*ndl*deepShade);
    c=mix(c,shade,mask*sunGrade.x*(1.-night));
    c=mix(c,diffuse+shine,mask*sun);
  }
  if(nightGlow>0.){
    c=oldNight(c,ink,nightGlow); // in an old city people keep the tone of their own paint, like the street around them
    c+=ink*(lampLight(lightAt(skyWorld))+responseLight(skyWorld))*nightGlow;
    c+=ink*vec3(.44,.355,.24)*(.42+.58*smoothstep(-.5,1.,N.y))*nightGlow*mix(.35-.28*fewLamps,1.,room.x);
    c+=(ink+.05)*vec3(.62,.54,.42)*nightGlow*room.y; // the map's small ones stay to be seen at night
    c=oldLampKnee(c,nightGlow);
  }
  return skyTint(max(c,0.)+pow(1.-face,3.)*.05*ink);
}`;

// ETC1S compression breaks very dark cloth into blocks of slightly different hues. Take only the
// chroma from the smaller picture on ETC1S packs; UASTC packs set clothSmooth to 0 and pass fine through.
const fabric = `uniform float clothSmooth;
vec3 clothColour(vec3 fine,float mask){
  float m=mask*clothSmooth;
  if(m<=.01) return fine;
  const vec3 luma=vec3(.2126,.7152,.0722);
  vec3 soft=textureLod(picture,vUv,3.).rgb;
  vec3 clean=soft+dot(fine-soft,luma);
  float grey=1.-smoothstep(.025,.11,max(soft.r,max(soft.g,soft.b))-min(soft.r,min(soft.g,soft.b)));
  clean=mix(clean,vec3(dot(fine,luma)),grey*.8);
  return mix(fine,clamp(clean,0.,1.),m);
}`;

// The folds are only a picture on the body, so none of them shades the next. Where the body turns away from the sun, a fold
// would catch it alone and shine like satin. Linen and wool are dull: a fold is softer, and gets little more sun than the body.
const dullFolds = `vec3 dull(vec3 N,vec3 flatN,float much){
  N=normalize(mix(N,flatN,.4*much));
  float body=dot(flatN,sunDir),over=dot(N,sunDir)-max(body+.08+.5*max(body,0.),0.);
  return over>0. ? normalize(N-sunDir*(over*much)) : N;
}`;
/** `metal`: a near body with bronze on it. */
export const crowdFragment = (near: boolean, metal = false): string => `${cityChunk}
const float PERSON=2.; // tells the last pass who is a person (detailed-post-shaders.ts)
uniform sampler2D picture; uniform sampler2D zones;
in vec2 vUv; in vec3 vNormal; in vec4 vPaint; in vec4 vZones; flat in vec3 vInk[4]; flat in vec3 vHair; flat in vec2 vRoom;
out vec4 fragColor;
${near ? nearFragmentChunk + fabric + dullFolds : ""}${metal ? metalChunk : ""}
void main(){${metal ? "\n  float shines=0.;" : ""}
  vec3 c,w=vec3(0.); float skin=0.,edge=1.; vec3 N=normalize(vNormal);
${near ? `  if(vKind==3){ vec4 s=strandInk(); c=s.rgb; edge=s.a; w=vec3(1.,0.,0.); }
  else {
    vec4 s=texture(picture,vUv);
    if(vKind==0){
      skin=clamp(s.a*2.-1.,0.,1.);${metal ? " shines=clamp(1.-2.*s.a,0.,1.);" : ""} w=texture(zones,vUv).rgb; w.yz=mix(w.yz,woven(w.yz),seam); vec3 flatN=N; N=folded(N,skyWorld,vUv); N=dull(N,flatN,deepShade*(1.-skin));
      c=toLinear(clothColour(s.rgb,max(w.y,w.z)*(1.-skin)));
    } else if(vKind==4){
      // The lids shade the sclera even when the cheek is in direct sun.
      c=toLinear(s.rgb*mix(.59,1.,clamp(nightGlow,0.,1.)));
    } else { c=toLinear(s.rgb); edge=s.a; w.x=vKind==2 ? 1. : 0.; }
  }
  if(edge<(rim>.5 ? .02 : vKind==1 ? .4 : .6)) discard;` : `  if(vPaint.a>.5){ c=toLinear(vPaint.rgb); skin=vZones.x; w=vZones.yzw; }
  else { vec4 s=texture(picture,vUv,-.7); c=toLinear(s.rgb); skin=clamp(s.a*2.-1.,0.,1.); w=texture(zones,vUv,-.7).rgb; } // sharper: cap, hair and skin stay apart from afar`}
  w=clamp((w-.06)*1.12,0.,1.);
  if(vHair.g>0.) c=mix(c,dot(c,vec3(.2126,.7152,.0722))*vHair,w.x);
  c*=mix(vec3(1.),vInk[0],skin)*mix(vec3(1.),vInk[1],w.x)*mix(vec3(1.),vInk[2],w.y)*mix(vec3(1.),vInk[3],w.z);
  ${metal ? "vec3 ink=toScreen(c); fragColor=vec4(metalLight(cityLight(ink,N,vRoom,skin,0.),ink,N,shines)" : "fragColor=vec4(cityLight(toScreen(c),N,vRoom,skin,vHair.g>0.?w.x:0.)"},${near ? "rim>.5 ? edge : PERSON" : "PERSON"});
}`;

// The soft dark spot where somebody touches the ground: one under each foot, or one under all of the smallest (`whole`).
export const spotVertex = (whole: boolean): string => `${poseChunk}
in vec2 corner;
uniform mat4 projectionMatrix; uniform float spotFoot;
uniform highp mat4 sunLightMatrix; uniform highp sampler2D sunShadowMap; uniform highp vec4 sunShadowParams; uniform vec4 sunGrade; uniform vec4 sunEvening;
// In evening shade no cast shadow holds a body to the ground, so its spot grows. The place above the head tells sun from shade.
float shadeOfEvening(){
  if(sunEvening.w<=0.)return 0.;
  vec3 c=(sunLightMatrix*vec4(personAt.xyz+vec3(0.,2.1*personAt.w*personTurn.w,0.),1.)).xyz*.5+.5;
  bool mapped=sunShadowParams.x>.5&&all(greaterThan(c,vec3(.002)))&&all(lessThan(c,vec3(.998)));
  float lit=mapped&&c.z-sunShadowParams.w*2.>textureLod(sunShadowMap,c.xy,0.).r ? 0. : 1.;
  return sunEvening.w*(1.-lit*sunGrade.x);
}
${eyeDepthUniform}
out vec2 vAt; out float vDark;
void main(){
${whole ? `  vec3 foot=vec3(0.,.03,.02); vec2 reach=vec2(.30,.26); vDark=.65;` : `  vec3 L,R,n; posed(61,vec3(.175,.03,.12),vec3(0.,1.,0.),L,n); posed(64,vec3(-.175,.03,.12),vec3(0.,1.,0.),R,n);
  vec3 foot=spotFoot<.5 ? L : R; float far=smoothstep(1.02,1.6,personTurn.w);
  foot=mix(foot,vec3(0.,.03,.02),far);
  vec2 reach=mix(vec2(.13,.21),vec2(.30,.26),far); vDark=(1.-smoothstep(.03,.16,foot.y))*mix(.5,.36+.1*(1.-spotFoot),far);`}
  float shade=shadeOfEvening(); reach*=1.+${EVENING_SHADE.spot[0].toFixed(2)}*shade; vDark=min(.85,vDark*(1.+${EVENING_SHADE.spot[1].toFixed(2)}*shade));
  vec3 at=vec3(foot.x+corner.x*reach.x,0.,foot.z+corner.y*reach.y); stretched(at);
  vec3 P=personAt.xyz+placed(at)*personAt.w*personTurn.w; P.y+=.006;
  vAt=corner;
  gl_Position=projectionMatrix*vec4(P,1.);
  ${eyeDepth}
}`;

export const spotFragment = `precision highp float;
in vec2 vAt; in float vDark; out vec4 fragColor;
void main(){ float r=1.-min(dot(vAt,vAt),1.); fragColor=vec4(0.,0.,0.,vDark*r*r); }`;
