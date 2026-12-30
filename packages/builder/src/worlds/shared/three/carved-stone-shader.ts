// The shader of carved stones that near eyes look at (carved-stone.ts): each corner tells what it is cut from, how much open
// sky it sees and a number for its own veins. Veins, pores, crystals and wear are laid in the stone's own metres, so they
// turn with it. It takes the city's own light, as every house does (sun-chunks.ts, light-chunks.ts, lamp-field.ts).
import { JOINT } from "./carved-stone-mesh.ts";
import { eyeDepth, eyeDepthUniform } from "./eye-depth.ts";
import { lampFieldChunk, nightFrontChunk } from "./lamp-field.ts";
import { lightChunk } from "./light-chunks.ts";
import { skyFragmentChunk, skyVertexChunk } from "./shader-chunks.ts";
import { sunFragmentChunk, sunVertexChunk } from "./sun-chunks.ts";

// A place of a stone: where its foot stands and its size in world units a metre; the level way its front looks, how much
// deeper than its model it reaches back, and its seed. `stoneLean` slants it: metres up for each metre back.
const placeChunk = `in vec3 position;
in vec4 stoneAt;
in vec4 stoneTurn;
in float stoneLean;
vec3 stonePoint(){
  vec3 p=position;
  p.y-=p.z*stoneLean;
  if(p.z<0.)p.z*=stoneTurn.z;
  p*=stoneAt.w;
  return stoneAt.xyz+vec3(stoneTurn.y*p.x+stoneTurn.x*p.z,p.y,stoneTurn.y*p.z-stoneTurn.x*p.x);
}`;

export const carvedStoneShadowVertex = `precision highp float;
${placeChunk}
uniform mat4 sunLightMatrix;
void main(){gl_Position=sunLightMatrix*vec4(stonePoint(),1.);}`;

export const carvedStoneVertex = `precision highp float;
${placeChunk}
in vec4 normal;
in vec4 look;
#ifdef CUT_MAP
in vec2 uv;
out vec2 vUv;
#endif
uniform mat4 projectionMatrix;
${eyeDepthUniform}
out vec3 vOwn;
out vec3 vNormal;
out float vOpen;
out float vEdge;
flat out int vKind;
flat out float vSeed;
${skyVertexChunk(true)}
${sunVertexChunk()}
void main(){
  vec3 world=stonePoint(),n=normal.xyz;
  n.z+=n.y*stoneLean;
  vNormal=normalize(vec3(stoneTurn.y*n.x+stoneTurn.x*n.z,n.y,stoneTurn.y*n.z-stoneTurn.x*n.x));
  vOwn=position;
  vOpen=look.y;
  vEdge=look.w;
  vKind=int(look.x*255.+.5);
  vSeed=look.z*17.+stoneTurn.w*61.;
#ifdef CUT_MAP
  vUv=uv;
#endif
  skyVertex(world);
  sunVertex(world+vNormal*.012);
  gl_Position=projectionMatrix*vec4(world,1.);
  ${eyeDepth}
}`;

/** What the light does with a thing that near eyes look at, whatever it is made of. `paint` defines `paintAt`, which gives its colour, sets
 * how rough and how smooth it is and may colour what it mirrors through `glint`; `inputs` are what the paint needs besides. */
export const carvedFragment = (paint: string, inputs = ""): string => `precision highp float;
${inputs}
in vec3 vOwn;
in vec3 vNormal;
in float vOpen;
flat in int vKind;
flat in float vSeed;
#ifdef CUT_MAP
in vec2 vUv;
uniform sampler2D cutMap;
uniform float cutDepth;
#endif
uniform vec3 daylightGain;
uniform float nightGlow;
uniform vec4 viewEye;
uniform vec2 viewAway;
uniform float viewTilt;
out vec4 fragColor;
${skyFragmentChunk(true)}
${lightChunk(true)}
${lampFieldChunk}
${nightFrontChunk}
${sunFragmentChunk()}
vec3 glint=vec3(1.);
float hash3(vec3 p){
  p=fract(p*.1031);
  p+=dot(p,p.zyx+31.32);
  return fract((p.x+p.y)*p.z);
}
// hash3 at the eight corners of a cell, blended: the corners share what depends on one axis alone.
float noise3(vec3 p){
  vec3 i=floor(p),f=fract(p),a=fract(i*.1031),b=fract((i+1.)*.1031);
  f=f*f*(3.-2.*f);
  vec4 x=vec4(a.x,b.x,a.x,b.x),y=vec4(a.y,a.y,b.y,b.y),own=y*(y+31.32)+31.32*x;
  vec4 near=2.*a.z*x+own+31.32*a.z,far=2.*b.z*x+own+31.32*b.z;
  vec4 v=mix(fract((x+y+2.*near)*(a.z+near)),fract((x+y+2.*far)*(b.z+far)),f.z);
  vec2 w=mix(v.xy,v.zw,f.y);
  return mix(w.x,w.y,f.x);
}
// How much of a grain of a size in metres the picture can still show.
float shown(float size,float pixel){return clamp(size/pixel*.5-.5,0.,1.);}
vec3 towardEye(vec3 p){
  return normalize(viewEye.w>.5?viewEye.xyz-p:vec3(-viewAway.x*cos(viewTilt),sin(viewTilt),-viewAway.y*cos(viewTilt)));
}
${paint}void main(){
  vec3 N=normalize(vNormal),dx=dFdx(skyWorld),dy=dFdy(skyWorld),V=towardEye(skyWorld);
  float pixel=max(length(dFdx(vOwn)),length(dFdy(vOwn))),rough,shine,shadowVis=1.,open=vOpen;
  vec3 ink=paintAt(vOwn,pixel,rough,shine);
#ifdef CUT_MAP
  // The map holds the fine cuts as slopes along the two ways of the picture, side by side in grey.
  vec2 half_=vec2(vUv.x*.5,vUv.y),slope=(vec2(texture(cutMap,half_).r,texture(cutMap,half_+vec2(.5,0.)).r)*255.-128.)/127.*cutDepth;
  vec2 du=dFdx(vUv),dv=dFdy(vUv);
  vec3 px=cross(dy,N),py=cross(N,dx),T=px*du.x+py*dv.x,B=px*du.y+py*dv.y;
  float longest=inversesqrt(max(max(dot(T,T),dot(B,B)),1e-20));
  vec3 cut=normalize(N+(T*slope.x+B*slope.y)*longest);
  open*=1.-.35*clamp(length(slope)-.25,0.,1.);
  N=cut;
#endif
  // Tool marks and pores: their height in metres turns the light a little.
  vec2 rise=vec2(dFdx(rough),dFdy(rough))*.4167;
  vec3 r1=cross(dy,N),r2=cross(N,dx);
  float area=dot(dx,r1);
  N=normalize(abs(area)*N-sign(area)*(rise.x*r1+rise.y*r2)+N*1e-12);
  sunBiasScale=1.4;
  vec3 lit=sunShade(ink,N,false,shadowVis);
  float direct=sunShadowParams.x<-.5?0.:clamp(max(dot(N,sunDir),0.)*2.2,0.,1.)*shadowVis*sunGrade.x*(1.-nightGlow);
  // Stone throws a warm light back into its own hollows: by day no shade between two walls is black.
  float sky=mix(.10,1.,smoothstep(0.,.92,open));
  lit*=mix(max(vec3(sky),vec3(.42,.37,.31)*(1.-nightGlow)),vec3(1.),direct*.8);
  float rim=pow(1.-clamp(dot(N,V),0.,1.),4.);
  vec3 way=reflect(-V,N),mirror=mix(vec3(.30,.27,.23)*daylightGain,sunSkyTint*.95+vec3(.05,.06,.07),smoothstep(-.1,.4,way.y))*mix(1.,.05,nightGlow);
  lit=mix(lit,mirror*glint*sky,shine*(.08+.5*rim)*sky);
  if(sunShadowParams.x>=-.5)lit+=sunColor*glint*pow(max(dot(N,normalize(V+sunDir)),0.),30.)*shine*.6*shadowVis*sky*(1.-nightGlow);
  vec3 c=nightFront(lit,ink*sky,frontSpill(skyWorld,N)*sky,.6);
#ifdef NIGHT_LAMPS
  c*=nightModelGain();
#endif
  fragColor=vec4(skyTint(c),1.);
}`;

const stonePaint = `const int MARBLE=0,TRAVERTINE=1,GRANITE=2,CIPOLLINO=3,OAK_X=5,OAK_Y=6,IRON=16;
vec3 paintAt(vec3 p,float pixel,out float rough,out float shine){
  float edge=(1.-vEdge)*${JOINT.rim},wide=max(fwidth(edge),1e-5);
  vec3 q=p+vSeed*vec3(3.1,5.7,2.3);
  float cloud=noise3(q*1.7)*.6+noise3(q*5.3)*.4,grain=shown(.007,pixel),fine=grain>0.?noise3(q*150.)*grain:0.,one=hash3(vec3(vSeed*7.7,vSeed*3.3,1.7));
  float coarse=shown(.03,pixel),small=shown(.01,pixel);
  rough=(coarse>0.?noise3(q*31.)*.0011*coarse:0.)+(small>0.?noise3(q*95.)*.0005*small:0.);
  vec3 c;
  if(vKind==GRANITE){
    // Grey granite: feldspar, quartz and dark mica, a few millimetres each.
    float see=shown(.006,pixel);
    c=vec3(.565,.535,.49)*(.93+.13*cloud);
    if(see>0.){
      c=mix(c,vec3(.75,.70,.65),smoothstep(.60,.72,noise3(q*140.+9.))*.75*see);
      c=mix(c,vec3(.205,.195,.185),smoothstep(.66,.75,noise3(q*210.))*.8*see);
    }
    rough*=.5;shine=.34;
  }else if(vKind==CIPOLLINO){
    // Cipollino: pale green and grey layers with thin dark ones between, folded as those of an onion.
    vec3 w=q*vec3(1.,.26,1.)+vec3(noise3(q*1.2),0.,noise3(q*1.5+4.))*.5;
    float layer=noise3(w*2.2)*24.+noise3(w*7.+7.)*3.4;
    c=mix(vec3(.72,.695,.635),vec3(.56,.595,.52),smoothstep(.34,.60,noise3(vec3(layer*.55,9.5,2.5))));
    c=mix(c,vec3(.32,.37,.325),smoothstep(.50,.76,noise3(vec3(layer*1.5,1.5,8.5)))*.85*shown(.03,pixel));
    c*=.94+.12*noise3(q*vec3(120.,60.,120.))*shown(.012,pixel);
    rough*=.5;shine=.28;
  }else if(vKind==TRAVERTINE){
    // Travertine lies in beds, with long pores where plants once grew.
    float bed=noise3(q*vec3(1.3,26.,1.3)),seen=shown(.009,pixel),hole=0.;
    c=vec3(.80,.755,.675)*(.90+.10*cloud+.08*bed);
    c=mix(c,vec3(.72,.63,.50),smoothstep(.55,.9,bed)*.35);
    if(seen>0.)hole=smoothstep(.64,.80,noise3(q*vec3(74.,230.,74.))*.7+noise3(q*vec3(150.,390.,150.)+5.)*.3)*smoothstep(.35,.65,noise3(q*vec3(2.,8.,2.)+3.))*seen;
    c*=1.-.40*hole;
    rough+=-.002*hole;shine=.03;
  }else if(vKind==MARBLE){
    // White marble of the quarries by the sea of Marmara and Luna: grey veins in one direction, and a warm skin of age.
    vec3 w=q*1.7+vec3(noise3(q*3.4),noise3(q*2.9+5.),noise3(q*3.8+9.))*.5;
    float vein=1.-abs(2.*noise3(w*vec3(1.1,3.4,1.6))-1.),thin=1.-abs(2.*noise3(w*vec3(4.,9.,3.)+3.)-1.);
    c=vec3(.93,.875,.785)*(.955+.07*cloud);
    c=mix(c,vec3(.62,.60,.57),pow(vein,16.)*.22*(.35+one)+pow(thin,18.)*.10);
    c=mix(c,c*vec3(.97,.905,.79),smoothstep(.35,.85,noise3(q*.9+20.))*.55);
    c*=.985+.04*fine;shine=.12;
  }else if(vKind==IRON){
    c=vec3(.17,.155,.145)*(.85+.3*cloud);shine=.2;
  }else if(vKind==OAK_X||vKind==OAK_Y){
    // Old oak: the grain runs up a board and along a crossbar, with dark pores and a face that sun and dust turned grey.
    vec3 g=vKind==OAK_Y?q:q.yxz;
    float year=noise3(g*vec3(38.,1.1,38.)+noise3(g*vec3(5.,.7,5.))*2.);
    c=mix(vec3(.30,.205,.125),vec3(.47,.345,.225),year*.75+cloud*.25);
    c=mix(c,vec3(.45,.40,.335),smoothstep(.45,.8,noise3(g*vec3(9.,.8,9.)+11.))*.35);
    c*=1.-.35*smoothstep(.62,.8,noise3(g*vec3(260.,7.,260.)))*shown(.006,pixel);
    rough+=year*.0009*shown(.02,pixel);shine=.05;
  }else{
    c=vec3(.70,.635,.54)*(.86+.2*cloud);shine=0.;
  }
  c*=.965+.075*one;
  // The dust in the joint with the next block: as much of it as lies in this pixel, so that a thin line never breaks.
  float dust=clamp(min(edge+.5*wide,${JOINT.wide / 2})-max(edge-.5*wide,-${JOINT.wide / 2}),0.,wide)/wide;
  c*=mix(vec3(1.),vec3(${JOINT.dust.join()}),dust);
  // Dust and soot stay where rain and hands do not reach, and darken what is worked deep.
  float kept=smoothstep(.72,.12,vOpen);
  return mix(c,c*vec3(.66,.565,.455),kept*(.26+.36*cloud));
}
`;
export const carvedStoneFragment = carvedFragment(stonePaint, "in float vEdge;");
