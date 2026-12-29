// The shader of boats that near eyes look at (moving-parts.ts): boards with their seams, joints and pegs, paint that sun and
// oars have worn off, pitch, sheathing, ropes. The light is the one of carved stones, so both stand in the same city.
import { eyeDepth, eyeDepthUniform } from "./eye-depth.ts";
import { carvedFragment } from "./carved-stone-shader.ts";
import { skyVertexChunk } from "./shader-chunks.ts";
import { sunVertexChunk } from "./sun-chunks.ts";

// A part's place: three rows that turn, scale and move it into the world; its colour and seed.
const placeChunk = `in vec3 position;
in vec4 partX;
in vec4 partY;
in vec4 partZ;
vec3 partPoint(){vec4 p=vec4(position,1.);return vec3(dot(partX,p),dot(partY,p),dot(partZ,p));}`;

export const boatShadowVertex = `precision highp float;
${placeChunk}
uniform mat4 sunLightMatrix;
void main(){gl_Position=sunLightMatrix*vec4(partPoint(),1.);}`;

export const boatVertex = `precision highp float;
${placeChunk}
in vec4 normal;
in vec4 look;
in vec4 partTone;
uniform mat4 projectionMatrix;
uniform float waterLine;
${eyeDepthUniform}
out vec3 vOwn;
out vec3 vNormal;
out float vOpen;
out float vAcross;
out float vHigh;
flat out int vKind;
flat out float vSeed;
flat out vec3 vTone;
${skyVertexChunk(true)}
${sunVertexChunk()}
void main(){
  vec3 world=partPoint(),n=normal.xyz;
  vNormal=normalize(vec3(dot(partX.xyz,n),dot(partY.xyz,n),dot(partZ.xyz,n)));
  vOwn=position;
  vOpen=look.y;
  vAcross=look.w;
  vHigh=(world.y-waterLine)*2.4;
  vKind=int(look.x*255.+.5);
  vSeed=look.z*17.+partTone.w*61.;
  vTone=partTone.rgb;
  skyVertex(world);
  sunVertex(world+vNormal*.012);
  gl_Position=projectionMatrix*vec4(world,1.);
  ${eyeDepth}
}`;

const boatPaint = `const int OAK_X=5,OAK_Y=6,OAK_Z=7,PITCH=8,WHITE=9,FLEET=10,RED=11,BLACK=12,BRONZE=13,ROPE=14;
const float BOARD=.165;
vec3 oak(vec3 g,float pixel,out float relief){
  // Grain runs along x: slow rings, fine fibres and dark cracks where the wood has dried.
  float ring=noise3(g*vec3(.8,19.,19.)),fibre=noise3(g*vec3(5.,150.,150.)),grey=noise3(g*vec3(.7,3.,3.)+7.),near=shown(.007,pixel);
  float crack=smoothstep(.80,.90,noise3(g*vec3(2.2,95.,95.)+3.))*near;
  vec3 c=mix(vec3(.53,.39,.255),vec3(.40,.28,.175),smoothstep(.3,.8,ring));
  c=mix(c,vec3(.50,.465,.41),.25+.45*grey);
  relief=(fibre-.5)*.0007*near-crack*.0012;
  return c*(1.-.16*(fibre-.5)*near)*(1.-.5*crack);
}
vec3 paintAt(vec3 p,float pixel,out float rough,out float shine){
  // Boards along the ship bend with its side: there their grain runs on, however far the side turns in.
  if(vKind!=OAK_Y&&vKind!=OAK_Z&&vKind<BRONZE)p.z*=mix(.05,1.,smoothstep(.5,.8,abs(vNormal.y)));
  vec3 g=(vKind==OAK_Y?p.yxz:vKind==OAK_Z?p.zyx:p)+vSeed*vec3(3.1,5.7,2.3);
  float relief,one=hash3(vec3(vSeed*7.7,vSeed*3.3,1.7)),cloud=noise3(g*vec3(1.1,4.,4.));
  vec3 wood=oak(g,pixel,relief)*(.86+.24*one),c;
  float boards=step(1e-7,abs(dFdx(vAcross))+abs(dFdy(vAcross))),edge=boards>.5?min(vAcross,1.-vAcross)*BOARD:.05;
  // Every strake ends somewhere: its butt lies apart from those above and below.
  float run=(vKind==OAK_Z?p.z:p.x)+vSeed*4.7,butt=boards>.5&&vKind!=OAK_Z?abs(fract(run/3.3)-.5)*3.3:9.;
  butt=butt>1.6?(1.65-butt):9.;
  float line=max(.0016,pixel*.35),seam=(1.-smoothstep(line,line+max(.0035,pixel),min(edge,abs(butt))))*boards*mix(.35,1.,shown(.012,pixel));
  // Pegs lock the tenons on both sides of each seam.
  vec2 peg=vec2((fract(run/.125)-.5)*.125,edge-.032);
  float dot_=boards*(1.-smoothstep(.0055,.0075,length(peg)))*shown(.010,pixel);
  rough=relief;shine=.03;
  if(vKind>=OAK_X&&vKind<=OAK_Z)c=mix(wood,wood*.55,dot_);
  else if(vKind==PITCH){
    // Pitch goes on hot with a brush, and hangs in drops.
    float brush=noise3(g*vec3(3.,42.,42.)),blot=noise3(g*vec3(9.,9.,9.));
    c=mix(vec3(.105,.082,.066),vec3(.185,.145,.115),smoothstep(.45,.85,brush*.6+blot*.4));
    c=mix(c,wood*.6,smoothstep(.70,.80,noise3(g*vec3(2.,14.,14.)+11.)*.7+noise3(g*vec3(9.,50.,50.))*.3)*.6);
    rough=brush*.0016*shown(.02,pixel);shine=.22;
  }else if(vKind==WHITE||vKind==FLEET||vKind==RED||vKind==BLACK){
    // Paint in wax: blotched by the sun, streaked by the rain, gone where oars, ropes and hulls rub.
    vec3 ink=vKind==WHITE?vec3(.80,.745,.635):vKind==FLEET?vTone:vKind==RED?vec3(.40,.118,.080):vec3(.075,.068,.062);
    float streak=noise3(vec3(p.x*24.,p.y*1.6,vSeed)),low=smoothstep(.55,.0,vHigh);
    // Earth colours in wax lose their depth in a summer.
    ink=mix(ink,vec3(dot(ink,vec3(.3,.5,.2)))*1.25,.16);
    c=ink*(.80+.24*cloud)*(.93+.12*one);
    c=mix(c,c*vec3(.66,.60,.53),smoothstep(.52,.86,streak)*(.30+.45*low));
    c=mix(c,c*.35+vec3(.38,.355,.32),(1.-smoothstep(.1,.5,cloud))*.22);
    float worn=noise3(p*vec3(3.2,11.,11.)+vSeed)*.55+noise3(p*vec3(15.,62.,62.)+vSeed)*.45,line_=.77-.16*(1.-smoothstep(.0,.02,edge))*boards-.06*low;
    float gone=smoothstep(line_,line_+.035,worn);
    c=mix(c,wood*.95,gone);
    c=mix(c,c*.72,dot_);
    rough=relief*gone+(gone-1.)*-.0005*shown(.008,pixel);shine=.055*(1.-gone)+.02;
  }else if(vKind==BRONZE){
    // Cast plates: brown skin, green in the hollows, bright where they strike.
    float skin=noise3(g*vec3(7.)),fleck=noise3(g*vec3(46.));
    c=mix(vec3(.46,.315,.15),vec3(.245,.175,.10),smoothstep(.35,.75,skin));
    c=mix(c,vec3(.255,.36,.29),smoothstep(.50,.78,skin*.5+fleck*.5)*.55*smoothstep(1.,.35,vOpen*.7+.1));
    c=mix(c,vec3(.72,.53,.27),smoothstep(6.55,7.05,p.x)*.6);
    rough=(fleck*.0012+skin*.0014)*shown(.02,pixel);shine=.42;glint=vec3(1.05,.80,.48);
  }else if(vKind==ROPE){
    float lay=sin(dot(p,vec3(410.,355.,330.)))*.5+.5,hair=noise3(p*420.);
    c=vec3(.56,.465,.32)*(.72+.38*mix(.5,lay,shown(.012,pixel)))*(.9+.2*hair);
    rough=lay*.0022*shown(.012,pixel);shine=.0;
  }else{
    c=vec3(.215,.135,.085)*(.75+.5*noise3(g*vec3(18.)));rough=noise3(g*70.)*.0010*shown(.02,pixel);shine=.10;
  }
  c*=1.-.78*seam;rough-=.004*seam;
  // What the water has just left is dark and shines; above it lies a pale line of lime.
  float reach=vHigh+(noise3(vec3(p.x*2.2,vSeed,p.z*2.2))-.5)*.10+(noise3(p*17.)-.5)*.03,wet=1.-smoothstep(.05,.13,reach);
  c=mix(c,c*vec3(1.10,1.08,1.),(smoothstep(.10,.15,reach)-smoothstep(.17,.27,reach))*.45);
  c*=1.-.45*wet;shine=mix(shine,max(shine,.34),wet);
  // Hands, feet and lee corners keep their dirt.
  return mix(c,c*vec3(.62,.545,.45),smoothstep(.75,.15,vOpen)*(.30+.35*cloud));
}
`;
export const boatFragment = carvedFragment(boatPaint, `in float vAcross;
in float vHigh;
flat in vec3 vTone;`);
