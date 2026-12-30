// The shader of a stone landmark (blender/build_gendarmenmarkt.py): one mesh without a single picture. Each corner tells
// its finish, the open sky it sees and a seed; the shader lays the blocks, drums, joints and rain marks by the building's
// own metres. It takes the city's own light (sun-chunks.ts, light-chunks.ts, lamp-field.ts), so that it stands in the
// street as every other house does. Floodlights light its porches after dusk.
import { BufferGeometry, FrontSide, GLSL3, Mesh, NoBlending, RawShaderMaterial, type Object3D, type Texture } from "three";
import type { LandmarkDressing } from "./landmark-hbf.ts";
import { landmarkShadow } from "./landmark-shadow.ts";
import type { CityUniforms } from "./person-glb-light.ts";
import { ornamentChunk, ornamentSlot } from "./landmark-ornament.ts";
import { portraitMaps, portraitSample } from "./landmark-portraits.ts";
import { porticoChunk } from "./landmark-portico.ts";
import { nearbyCarvings } from "./landmark-carvings.ts";
import { eyeDepth, eyeDepthUniform } from "./eye-depth.ts";
import { lampFieldChunk, nightFrontChunk } from "./lamp-field.ts";
import { roundFloodChunk, roundLitChunk, roundNightChunk } from "./landmark-round-night.ts";
import { lightChunk } from "./light-chunks.ts";
import { skyFragmentChunk, skyVertexChunk } from "./shader-chunks.ts";
import { sunFragmentChunk, sunVertexChunk } from "./sun-chunks.ts";

/** The paint of each finish as the screen shows it in plain light, in the order of masonry_mesh.py. */
export const STONE_FINISHES: readonly (readonly [name: string, r: number, g: number, b: number])[] = [
  ["stone", 0.80, 0.735, 0.62], ["column", 0.785, 0.727, 0.625], ["plaster", 0.835, 0.795, 0.705], ["statue", 0.36, 0.34, 0.31],
  ["copper", 0.145, 0.19, 0.175], ["gold", 0.84, 0.56, 0.15], ["roof", 0.31, 0.325, 0.335], ["glass", 0.10, 0.12, 0.14],
  ["dark", 0.05, 0.05, 0.05], ["step", 0.585, 0.555, 0.505], ["bronze", 0.14, 0.15, 0.14], ["door", 0.17, 0.12, 0.085],
  ["rib", 0.31, 0.40, 0.365], ["relief", 0.79, 0.70, 0.56], ["verdigris", .447, .475, .456],
  ["marble", 0.86, 0.85, 0.82], ["grille", 0.135, 0.145, 0.165], ["mask", 0.83, 0.82, 0.80],
  ["tablet", 0.84, 0.83, 0.80], ["veined", 0.78, 0.78, 0.76],
  ["flute", .785, .727, .625], ["frieze", .82, .76, .64], ["granite", .289, .27, .253],
  ["coping", .415, .395, .34], ["sash", .16, .17, .18],
];
/** Bands lit by floodlights: foot, top, strength and how fast the light thins out upwards, in the building's metres. */
type FloodBands = readonly (readonly [foot: number, top: number, strength: number, fall: number])[];

/** Most bands of a building that floodlights reach. */
export const FLOOD_BANDS = 4;

const paints = STONE_FINISHES.map(([, ...rgb]) => `vec3(${rgb.map((c) => c.toFixed(3)).join(",")})`).join(",");
const names = STONE_FINISHES.map(([name], i) => `const int ${name.toUpperCase()}=${i};`).join("");

export const stoneVertexShader = `precision highp float;
in vec3 position;
in vec3 normal;
in vec4 color;
in vec2 uv;
in vec4 tangent;
out vec2 vCastUV;
out vec4 vCastTangent;
uniform mat4 projectionMatrix;
uniform vec4 viewEye;
${names}
uniform mat4 modelMatrix; uniform vec4 castShift;
${eyeDepthUniform}
out vec3 vOwn;
out vec3 vOwnNormal;
out vec3 vNormal;
out float vOpen;
flat out ivec3 vKind;
${skyVertexChunk(true)}
${sunVertexChunk()}
void main(){
  vKind=ivec3(color.rba*255.+.5); if(castShift.w>=0.)vKind.y=int(castShift.w);
  vec3 p=position+castShift.xyz;
  if(vKind.x==FLUTE&&viewEye.w>.5){
    vec3 eye=viewEye.xyz-(modelMatrix*vec4(p,1.)).xyz;
    float metres=length(eye)/length(modelMatrix[0].xyz);
    float hollow=float(vKind.y%2)*(1.-smoothstep(22.,25.,metres));
    p-=normal*.032*hollow;
  }
  vec4 world4=modelMatrix*vec4(p,1.);
  vCastUV=vKind.x==SASH?vec2(vKind.y%2,(vKind.y/2)%2):uv;
  vCastTangent=abs(color.a*255.-254.)<.5?tangent:vec4(0.);
  vOwn=p;
  vOwnNormal=normal;
  vNormal=mat3(modelMatrix)*normal;
  vOpen=color.g;
  skyVertex(world4.xyz);
  // The shadow is looked up a hand before the wall, so that a wall the sun grazes does not shade itself in stripes.
  sunVertex(world4.xyz+vNormal*.06);
  gl_Position=projectionMatrix*world4;
  ${eyeDepth}
}`;

export const stoneFragmentShader = `precision highp float;
uniform sampler2D castNormal,${portraitMaps.join(",")};
uniform vec3 castEye;
uniform mat4 modelMatrix;
in vec2 vCastUV;
in vec4 vCastTangent;
in vec3 vOwn;
in vec3 vOwnNormal;
in vec3 vNormal;
in float vOpen;
flat in ivec3 vKind;
uniform vec3 daylightGain;
uniform float nightGlow;
uniform vec4 viewEye;
uniform vec2 viewAway;
uniform float viewTilt;
uniform vec4 floodBands[${FLOOD_BANDS}];
uniform vec3 stoneTint;
out vec4 fragColor;
${skyFragmentChunk(true)}
${lightChunk(true)}
${lampFieldChunk}
${nightFrontChunk}
${sunFragmentChunk()}
${names}${roundNightChunk}
const vec3 PAINT[${STONE_FINISHES.length}]=vec3[](${paints});
const vec3 FLOODLIGHT=vec3(1.,.855,.64);

float hash(vec2 p){
  vec3 q=fract(vec3(p.xyx)*.1031);
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float noise(vec2 p){
  vec2 i=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
}
// A joint at every whole number, as wide as it is or as the picture can still show, and as faint then.
float joint(float at,float wide){
  float soft=fwidth(at),d=abs(fract(at+.5)-.5);
  return (1.-smoothstep(wide,wide+max(soft,.004),d))*min(1.,wide*2./max(soft,1e-4));
}
vec3 towardEye(vec3 p){
  return normalize(viewEye.w>.5?viewEye.xyz-p:vec3(-viewAway.x*cos(viewTilt),sin(viewTilt),-viewAway.y*cos(viewTilt)));
}
// Sandstone weathers grey and brown: in soft clouds, in runs of rain down a wall, and most on what lies level.
vec3 weathered(vec3 c,vec2 wall,vec3 n,float much){
  float cloud=noise(wall*.45)*.6+noise(wall*1.7)*.4;
  float run=noise(vec2(wall.x*2.6,wall.y*.16));
  float stain=noise(vec2(wall.x*7.4,wall.y*.46)+cloud);
  c*=mix(1.,.78+.37*cloud,much);
  c*=1.-much*.22*smoothstep(.35,.8,run)*smoothstep(.38,.85,stain)*(1.-abs(n.y));
  c=mix(c,c*vec3(.70,.68,.66),much*smoothstep(.56,.95,run)*.6*(1.-abs(n.y)));
  c=mix(c,c*vec3(.52,.52,.51),much*smoothstep(.55,.95,n.y));
  return mix(c,c*vec3(.72,.66,.58),(1.-smoothstep(.12,.55,vOpen))*.30*much);
}
${ornamentChunk}
${porticoChunk}
vec3 paintAt(int kind,float seed,vec3 n,out float shine){
  bool hall=floodBands[1].x<25.;
  if(kind==FLUTE){kind=COLUMN;seed=floor(seed*.5)*2.;}
  vec3 c=PAINT[kind];
  shine=0.;
  if(kind==STONE||kind==COLUMN||kind==PLASTER||kind==RELIEF)c*=stoneTint;
  bool level=abs(n.y)>.7;
  vec2 along=normalize(vec2(-n.z,n.x)+vec2(1e-5,0.));
  vec2 wall=level?vOwn.xz:vec2(dot(vOwn.xz,along),vOwn.y);
  if(kind==GRANITE)return granite();
  if(kind==COPING)return weathered(c,vec2(vOwn.x,vOwn.z+vOwn.y),n,.48);
  if(kind==FRIEZE)return c*stoneTint*letters()*(1.-.15*joint(vOwn.z/1.53,.004));
  if(kind==STONE||kind==STEP){
    const float COURSE=.62;
    float row=floor(wall.y/COURSE),at=wall.x/1.32+.5*mod(row,2.);
    vec2 block=vec2(floor(at)+seed*3.,row);
    float tone=hash(block);
    c*=.96+.08*tone;
    c=mix(c,c*vec3(1.02,.96,.88),smoothstep(.62,1.,hash(block+7.7))*.8);
    // Light catches the worn lip above the recessed joint. Both fade with the pixel footprint.
    float across=wall.y/COURSE;
    float chip=noise(wall*9.5),width=.005+.005*chip;
    float cut=max(joint(at,width),joint(across,width*2.));
    float lip=joint(across-.031,.015)*(1.-smoothstep(.02,.12,fwidth(across)));
    c*=1.+lip*(.06+.12*chip)-(kind==STEP?.21:.35)*cut;
    c=weathered(c,wall,n,kind==STEP?.5:(hall?.47:.8));
  }else if(kind==COLUMN){
    // The drums of a shaft come from different beds: some honey, some pale, some patched along a half.
    if(!level)wall.x=atan(n.z,n.x)*.6+seed;
    float drum=floor(vOwn.y/1.24+seed*.37),half_=step(0.,dot(n.xz,vec2(cos(drum*2.4+seed),sin(drum*2.4+seed))));
    vec2 block=vec2(drum+seed*5.,half_*step(.55,hash(vec2(drum,seed))));
    float tone=hash(block+3.1);
    c=mix(c*vec3(1.02,1.03,1.06),c*vec3(1.,.97,.915),smoothstep(.15,.95,tone));
    c*=.97+.05*hash(block+11.);
    c*=1.-.22*joint(vOwn.y/1.24+seed*.37,.006);
    c=weathered(c,wall,n,.45);
    if(hall)c*=vec3(.895,.914,.932);
  }else if(kind==VEINED){
    // Slabs cut across a bed of grey marble. Its hairline veins turn over the tread.
    vec2 p=vOwn.xz-vec2(54.5,.6);
    float course=floor((vOwn.y-.117)/.159);
    float bed=hash(vec2(course,4.));
    float sweep=p.y+p.x*(bed-.5)-vOwn.y*(.55+bed*1.65);
    vec2 q=vec2(sweep+course*3.,vOwn.y*.52+p.x*.45);
    float warp=noise(q*4.)*.23+noise(q*12.)*.035;
    vec2 stria=vec2(q.x+warp,q.y);
    float vein=noise(stria*vec2(6.5,1.1));
    float threads=noise(stria*vec2(40.,4.));
    float graphite=smoothstep(.44,.9,vein*.79+threads*.36);
    float dust=1.-smoothstep(.007,.055,fwidth(sweep));
    c*=1.-.32*graphite-.18*threads*graphite*dust-.08*noise(q*27.)*dust;
    c*=1.-.36*joint((vOwn.y-.12)/.159,.022)*(1.-abs(n.y));
    shine=.028;
  }else if(kind==MARBLE||kind==MASK||kind==TABLET){
    // Rain follows the stone in the vertical direction, even as the folds turn.
    vec2 face=vec2(dot(vOwn.xz,vec2(.73,.68)),vOwn.y);
    float runs=noise(face*vec2(16.,1.4)+noise(face*3.)*.63);
    float trickle=noise(face*vec2(41.,2.1)+noise(face*7.)*.6);
    float dirt=smoothstep(.43,.88,runs*.72+trickle*.36)*(1.-max(n.y,0.));
    float seam=vKind.z==255?max(joint((vOwn.y-2.05)/.63,.011),joint((vOwn.y-1.65)/1.26,.006)):0.;
    float recess=1.-smoothstep(.12,.75,vOpen);
    c*=1.-(.20+.12*recess)*dirt-.35*seam-.19*recess;
    c=mix(c,vec3(dot(c,vec3(.30,.57,.13))),dirt);
  }else if(kind==PLASTER||kind==RELIEF){
    bool gf=kind==RELIEF&&vKind.y==(hall?255:248),hf=hall&&kind==PLASTER&&vKind.y==255;
    if(gf||hf)c=(hall?vec3(.88,.81,.69)*(hf?.92:1.):vec3(.82,.75,.63))*stoneTint;
    c=weathered(c,kind==RELIEF?vec2(vOwn.x+vOwn.z,vOwn.y):wall,n,gf||hf?.12:.4);
  }else if(kind==STATUE){
    float moss=noise(vOwn.xz*3.+vOwn.y*2.3+seed);
    c=mix(c*.72,c*vec3(1.42,1.38,1.3),smoothstep(.35,.9,moss)*(.45+.55*clamp(n.y+.4,0.,1.)));
  }else if(kind==COPPER||kind==RIB){
    float turn=atan(vOwn.z,vOwn.x),run=noise(vec2(turn*24.,vOwn.y*.22)),patch_=noise(vec2(turn*7.,vOwn.y*.7)+4.);
    c=kind==RIB?c*(.82+.3*run):mix(c*.62,mix(c*1.25,PAINT[RIB],.45),smoothstep(.45,1.,run*.65+patch_*.45));
    shine=.12;
  }else if(kind==VERDIGRIS){
    // A continuous mineral skin, worn along the high ridges. Only the undersides stay dark.
    vec2 p=vec2(dot(vOwn.xz,vec2(.73,.68)),vOwn.y);
    float grain=noise(p*19.),spot=noise(p*5.6);
    float under=1.-smoothstep(-.86,-.12,n.y);
    float shelter=1.-smoothstep(.06,.46,vOpen);
    float weather=.89+.12*grain+.10*spot;
    c*=weather*(1.-.38*under-.15*shelter);
    c*=1.-.23*smoothstep(.35,.99,n.y);
    if(vKind.z==255&&vOwn.y<5.5)c*=.85;
    shine=.046;
  }else if(kind==ROOF){
    c*=.92+.12*noise(wall*1.3);
    c*=1.-.2*joint(wall.x/.62,.02);
    shine=.1;
  }else if(kind==GOLD)shine=1.;
  else if(kind==GLASS)shine=.6;
  else if(kind==BRONZE||kind==DOOR)shine=.08;
  return c;
}
// How strongly floodlights reach a height of the building: each band tells its foot, its top, its strength and how fast
// the light thins out upwards.
float floodAt(float h){
  float light=0.;
  for(int i=0;i<${FLOOD_BANDS};i++){
    vec4 b=floodBands[i];
    if(b.z<=0.)continue;
    float start=b.x==0.?.62+.38*smoothstep(0.,3.5,h):smoothstep(b.x-3.6,b.x+3.6,h);
    float end=1.-smoothstep(b.y-3.6,b.y+3.6,h);
    light+=b.z*start*end*exp(-max(h-b.x,0.)*b.w);
  }
  return light;
}
void main(){
  if(vKind.z<255){
    float farPart=smoothstep(26.,30.,length(castEye-vOwn));
    float sampleAt=fract(52.982*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))));
    if((vKind.z==254)==(sampleAt<farPart))discard;
  }
  int kind=vKind.x;
  float seed=float(vKind.y);
  vec3 N=normalize(vNormal),own=normalize(vOwnNormal),V=towardEye(skyWorld);
  if(abs(vCastTangent.w)>.5){
    vec3 rawT=vCastTangent.xyz-own*dot(own,vCastTangent.xyz);
    float tl=dot(rawT,rawT);
    if(tl>1e-5){
      vec3 T=rawT*inversesqrt(tl),B=cross(own,T)*sign(vCastTangent.w);
      vec3 relief=(${portraitSample}texture(castNormal,vCastUV)).rgb*2.-1.;
      own=normalize(mat3(T,B,own)*relief);
      N=normalize(mat3(modelMatrix)*own);
    }}
  float reliefLight=1.;
  if(kind==FLUTE){
    own=fluteNormal(own,reliefLight);
    N=normalize(mat3(modelMatrix)*own);
  }
  if(kind==GRILLE||kind==MASK||kind==TABLET){
    reliefLight=cutStone(own,kind);
    N=normalize(mat3(modelMatrix)*own);
  }
  float shine,shadowVis=1.;
  sunBiasScale=1.8;
  vec3 ink=paintAt(kind,seed,own,shine)*reliefLight;
  bool hall=floodBands[1].x<25.,hf=hall&&kind==PLASTER&&vKind.y==255,gf=kind==RELIEF&&vKind.y==(hall?255:248),gable=gf||hf;
  bool niche=(kind==PLASTER||kind==RELIEF)&&vOwn.x>16.45&&vOwn.x<17.75&&abs(abs(vOwn.z)-9.25)<.78&&vOwn.y<6.35;
  if(gf){float ao=abs(vCastTangent.w)>.5?clamp(abs(vCastTangent.w)-1.,.25,1.):clamp(vOpen,.25,1.);ink*=mix(.28,1.,smoothstep(.25,.95,ao));}else if(vKind.z==254&&abs(vCastTangent.w)>.5)ink*=clamp(abs(vCastTangent.w)-1.,.26,1.);
  if(niche&&kind==PLASTER)ink*=vec3(1.,.94,.85); if(!niche&&!gable&&kind==RELIEF)ink*=.88;
  vec3 lit=sunShade(ink,N,false,shadowVis);
  float direct=sunShadowParams.x<-.5?0.:clamp(max(dot(N,sunDir),0.)*2.2,0.,1.)*shadowVis*sunGrade.x*(1.-nightGlow);
  float open=mix(.085,1.,smoothstep(.025,.75,vOpen));
  if(hall&&(kind==STONE||kind==FRIEZE||kind==FLUTE||kind==GRANITE||(kind==RELIEF&&vOwn.x>29.5)))open=.24+.76*open;
  if(gable)open=.88;else if(kind==RELIEF&&!niche&&!hall)open=.55+.45*open; // A carved front sees the sky of its wall, not of the gap behind it.
  if(niche)open=kind==PLASTER?.415+.42*open:.265+.35*open;
  float fill=mix(open,1.,direct*.93);
  lit*=mix(vec3(1.05,.97,.88),vec3(1.),fill)*fill;
  if(gable)lit+=ink*vec3(.19,.18,.165)*daylightGain*(1.-direct)*(1.-nightGlow);
  if(kind==VERDIGRIS&&vKind.z!=255&&vOwn.y<9.)lit+=ink*vec3(.21,.195,.16)*daylightGain*(1.-direct)*(1.-nightGlow);
  float facing=clamp(dot(N,V),0.,1.),rim=pow(1.-facing,3.);
  vec3 way=reflect(-V,N);
  vec3 mirror=mix(vec3(.30,.27,.23)*daylightGain,sunSkyTint*.95+vec3(.05,.06,.07),smoothstep(-.1,.3,way.y))*mix(1.,.05,nightGlow);
  float room=0.;
  if(kind==SASH){
    vec3 pane=sash(V,way,skyAir.z>0.?skyLookup(way):mirror,own,rim,room);
    lit=mix(lit,pane,.95*(1.-nightGlow));
  }else if(kind==GLASS){
    // Reflected elevation moves over the panes as the eye moves. The skyline breaks up the reflected sky.
    float azimuth=atan(way.z,way.x);
    float skyline=.09+.14*noise(vec2(azimuth*8.,2.));
    float sky=smoothstep(skyline-.04,skyline+.04,way.y);
    vec3 reflection=skyAir.z>0.?skyLookup(way):mirror;
    vec3 street=mix(vec3(.12,.11,.105)*daylightGain,reflection,sky);
    lit=mix(lit,street*sqrt(open)*(.44+.42*rim),.72*(1.-nightGlow));
  }
  else if(kind==GOLD)lit=lit*.62+PAINT[GOLD]*mirror*.75;
  else if(shine>0.)lit+=mirror*shine*(.25+.75*rim)*open;
  if(shine>0.&&sunShadowParams.x>=-.5){
    vec3 H=normalize(V+sunDir);
    lit+=sunColor*(kind==GOLD?PAINT[GOLD]*1.6:vec3(.5))*pow(max(dot(N,H),0.),kind==GOLD?18.:34.)*shine*shadowVis*(1.-nightGlow);
  }
  vec3 c=nightFront(lit,ink*open,frontSpill(skyWorld,N)*open,.6);${roundLitChunk}
  if(nightGlow>0.){
    float h=vOwn.y;
    bool tower=floodBands[1].x>25.;
    float along=abs(own.x)>.7?vOwn.z:vOwn.x;
    float spacing=tower?4.72:5.08;
    float bay=abs(fract((along-(tower?0.:.6))/spacing)-.5)*spacing;
    float beam=1.-smoothstep(.22,1.15+h*.07,bay);
    // Uplights at the bases of the columns, then a brighter ring round the drum. Keep copper in silhouette.
    float up=.83-.44*own.y,near=.42+.58*sqrt(open);
    float porch=smoothstep(-12.,-8.,vOwn.x);
    float pool=(kind==COLUMN||kind==FLUTE)?1.26:mix(.52,.46+.67*beam,porch);
    if(tower&&h>21.){
      float ring=.40+.105*cos(12.*atan(vOwn.z,vOwn.x));
      pool=mix(pool,ring,smoothstep(21.,26.,h));
    }
    float power=floodAt(h)*up*near*pool;
    if(kind==STEP||kind==GRANITE||kind==COPING)power=.15+.22*beam;
    if(kind==MARBLE||kind==MASK||kind==TABLET||kind==VEINED){
      float side=max(0.,dot(own,vec3(.69,-.38,.615)));
      power=(.075+.46*side)*(.23+.77*open);
    }${roundFloodChunk}
    vec3 flood=FLOODLIGHT*power*nightGlow;
    if(kind==SASH)c+=vec3(1.,.79,.49)*room*nightGlow;
    else if(kind==GLASS){
      float glow=.34+.66*smoothstep(.31,.67,hash(floor(vec2(along*.33,h*.19))));
      c+=vec3(1.,.87,.64)*glow*nightGlow*(tower?.255:.82);
    }else c+=ink*flood/(1.+power*.19);
  }
  fragColor=vec4(skyTint(c),1.);
}`;

const STONE = "Stone_";
/** What a file says of itself in the extras of its first group: its floodlights and the tone of its stone. */
function toldBy(scene: Object3D, limit: number): { flood: FloodBands; tint: readonly number[] } {
  const told = scene.children.find(({ name }) => name.startsWith(STONE))?.userData ?? {}, bands: unknown = told["flood"], tint: unknown = told["tint"];
  return { flood: Array.isArray(bands) ? (bands as FloodBands).slice(0, limit) : [], tint: Array.isArray(tint) ? (tint as number[]) : [1, 1, 1] };
}

export function dressBlocks(scene: Object3D, city: CityUniforms): LandmarkDressing {
  const flood = new Float32Array(FLOOD_BANDS * 4), told = toldBy(scene, FLOOD_BANDS);
  told.flood.forEach((band, i) => flood.set(band, i * 4));
  const monument = scene.getObjectByName("Stone_konzerthaus"), textures: Texture[] = [];
  const decor = monument && typeof document !== "undefined" ? ornamentSlot(textures) : undefined;
  const make = (night: boolean): RawShaderMaterial => new RawShaderMaterial({
    name: night ? "StoneNight" : "Stone", vertexShader: stoneVertexShader, fragmentShader: stoneFragmentShader, glslVersion: GLSL3,
    ...(night && { defines: { NIGHT_LAMPS: 1 } }), uniforms: { ...city, floodBands: { value: flood }, stoneTint: { value: told.tint },
      ornament: { value: decor?.texture ?? null }, castNormal: { value: null }, castShift: { value: [0, 0, 0, -1] },
      ...Object.fromEntries(portraitMaps.map(key => [key, { value: null }])), castEye: { value: [0, -1000, 0] } }, side: FrontSide, blending: NoBlending,
  });
  const day = make(false), night = make(true), meshes: Mesh[] = [];
  scene.traverse((node) => { if (node instanceof Mesh) meshes.push(node); });
  for (const mesh of meshes) {
    for (const material of [mesh.material].flat()) material.dispose();
    mesh.material = day;
    mesh.frustumCulled = false;
  }
  // Both programs link before the model first stands, so dusk does not stop the picture.
  const probe = new Mesh(new BufferGeometry(), night);
  probe.visible = false;
  scene.add(probe);
  const shadow = landmarkShadow(scene, meshes);
  // The pierced panels admit light. Only their rails and posts cast solid shadows.
  if (monument instanceof Mesh && shadow && meshes.length === 1) {
    const index = shadow.proxy.geometry.index!, color = monument.geometry.getAttribute("color");
    const iron = STONE_FINISHES.findIndex(([finish]) => finish === "grille");
    let count = 0;
    for (let k = 0; k < index.count; k += 3) {
      if (Math.round(color.getX(index.getX(k)) * 255) === iron) continue;
      for (let j = 0; j < 3; j++) index.setX(count++, index.getX(k + j));
    }
    shadow.proxy.geometry.setDrawRange(0, count);
  }
  const near = meshes[0] && nearbyCarvings(meshes[0], city, [day, night], textures);
  return {
    textures, materials: [day, night], shadows: shadow ? [shadow] : [], ownLight: true,
    sync: () => {
      decor?.ensure(day, night);
      for (const mesh of meshes) mesh.material = city["lampField"]?.value ? night : day;
      near?.();
    },
    away: () => { near?.release(); decor?.release(day, night); },
  };
}
