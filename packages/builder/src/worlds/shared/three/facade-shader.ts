// Facades drawn by the shader: storeys, window columns, frames, sills and cornice over a plain wall quad.
// Each vertex has ten floats: position, colour, and facade coordinates (along in bays, height, roof, packed code).
import { lamplight, RED_DOOR, RED_DOOR_HALF } from "../layout/index.ts";
import { ancientFacadeChunk, classicalOpeningsChunk, romeEdgeChunk, romeFrontChunk, romeHoleChunk, romeLookChunk, romeOpeningsChunk, romeTrimChunk, romeWallChunk } from "./ancient-facade-chunks.ts";
import { FINISH_OFFSET } from "./ancient-ink.ts";
import { ancientUniforms } from "./ancient-ground-chunks.ts";
import { blockRoofChunk, blockWindowChunk, facadeDetailChunk, windowFade, windowMean } from "./facade-detail-chunks.ts";
import { facadeInteriorChunkFor, openWindowChunk } from "./facade-interior-chunks.ts";
import { frontArchChunk, frontBarsChunk, frontCutChunk, frontFrameChunk, frontKindChunk, frontKindUniforms, frontStuccoChunk, frontWallChunk, frontWindowChunk } from "./front-kind-chunks.ts";
import { shopAwningChunk, shopBarsChunk, shopBoardChunk, shopFrontChunk, shopLitChunk, shopOpeningChunk, shopPickChunk, shopTrimChunk, shopVertexOut, shopVertexSet } from "./shop-front-chunks.ts";
import { houseColorFacadeChunk, houseColorMirrorChunk } from "./house-color-chunks.ts";
import { facadeMaterialChunk } from "./material-pass-chunks.ts";
import { lightChunk } from "./light-chunks.ts";
import { signLitChunk, signNightChunk } from "./sign-night-chunks.ts";
import { lampFieldChunk, nightBlankChunk, nightFacadeChunk, nightStuccoChunk } from "./lamp-field.ts";
import { cityRoofChunk } from "./roof-cover-chunks.ts";
import { redRoomChunk, redTrimChunk, redTubeChunk } from "./red-door-chunks.ts";
import { eyeDepth, eyeDepthUniform } from "./eye-depth.ts";
import { lodFadeChunk, skyFragmentChunk, skyVertexChunk } from "./shader-chunks.ts";
import { masonryChunk, streetUniforms } from "./street-chunks.ts";
import { sunFragmentChunk, sunVertexChunk } from "./sun-chunks.ts";

export const facadeFloats = 10;
export const facadeLayout = [["position", 3], ["color", 3], ["facade", 4]] as const;

// How a wall's windows are laid out. Blank walls (party walls, ruins) show the plain wall.
export const FacadeStyle = { blank: 0, house: 1, shop: 2, block: 3, church: 4, boat: 5, works: 6, curtain: 7 } as const;
export type FacadeStyleId = (typeof FacadeStyle)[keyof typeof FacadeStyle];

export interface FacadeCode {
  seed: number; // Only the low bits are kept.
  style: FacadeStyleId;
  red: boolean; // Ground-floor red-light window door (layout/red-door.ts).
  bay: number; // Window column width in units.
  shade: number; // Wall and frame light factor, about 0.6 to 1.05.
  ledge?: boolean; // The wall goes on just behind this one's top (a ledge of the roof model): no cornice belongs there.
}

// Bit layout, lowest first: bay width (6), red (1), style (3), shade (4), seed (9), ledge (1): 24 bits, exact in a float.
const BAY_MIN = 0.4, BAY_STEP = 0.04, SHADE_MIN = 0.6, SHADE_STEP = 0.03;
export const LEDGE = 2 ** 23;
const clampInt = (n: number, high: number): number => Math.max(0, Math.min(high, Math.round(n)));

export function packFacade({ seed, style, red, bay, shade, ledge }: FacadeCode): number {
  const b = clampInt((bay - BAY_MIN) / BAY_STEP, 63), s = clampInt((shade - SHADE_MIN) / SHADE_STEP, 15);
  return b + 64 * ((red ? 1 : 0) + 2 * (style + 8 * (s + 16 * (seed & 511)))) + (ledge ? LEDGE : 0);
}

export function unpackFacade(code: number): FacadeCode {
  const bay = BAY_MIN + BAY_STEP * (code % 64);
  let rest = Math.floor(code / 64);
  const red = rest % 2 === 1; rest = Math.floor(rest / 2);
  const style = (rest % 8) as FacadeStyleId; rest = Math.floor(rest / 8);
  return { seed: Math.floor(rest / 16) & 511, style, red, bay, shade: SHADE_MIN + SHADE_STEP * (rest % 16), ...(code >= LEDGE && { ledge: true }) };
}
const glsl = (n: number): string => n.toFixed(3);
const villa = (on: string, off: string): string => `\n#ifdef VILLA_WINDOW\n${on}\n#else\n${off}\n#endif\n`;

const vertexShader = (detailed: boolean): string => `precision highp float;
in vec3 position;
in vec3 color;
in vec4 facade;
uniform mat4 projectionMatrix;
${eyeDepthUniform}
uniform mat4 modelMatrix;
uniform vec3 daylightGain;
out vec3 wall, albedo, point, face;
flat out vec4 kind;
flat out float shade;
flat out float finishKind;
${detailed ? shopVertexOut : ""}${skyVertexChunk(true)}
${sunVertexChunk()}
void main(){
  float ledge=step(${LEDGE}.,facade.w),code=facade.w-ledge*${LEDGE}.;
  float bay=${glsl(BAY_MIN)}+${glsl(BAY_STEP)}*mod(code,64.);code=floor(code/64.);
  float red=mod(code,2.);code=floor(code/2.);
  float style=mod(code,8.);code=floor(code/8.);
  shade=${glsl(SHADE_MIN)}+${glsl(SHADE_STEP)}*mod(code,16.);
#ifdef BLOCK_ROOFS
  if(facade.w<0.) style=-1.;
#endif
  kind=vec4(floor(code/16.),style,red,bay);
  float tag=floor(color.r*.5);
  finishKind=max(0.,tag-${FINISH_OFFSET}.);
  albedo=vec3(color.r-2.*tag,color.gb);
  wall=albedo*daylightGain;
  point=position;
${detailed ? shopVertexSet : ""}  face=facade.xyz;${detailed ? "face.z+=ledge*.2;" : ""} // Lifts the cornice off a ledge; every window still ends under it.
  skyVertex(position);
  sunVertex(position);
  gl_Position=projectionMatrix*modelMatrix*vec4(position,1.); ${eyeDepth}
}`;
export const facadeVertexShader = vertexShader(false), facadeDetailedVertexShader = vertexShader(true);

// Storeys are 1.3 units, the ground floor taller. Each style sets a window's half width and its bottom and top in
// the storey; a window shows only where it fits under the roof line with room for the cornice.
function buildFacadeFragmentShader(detailed: boolean): string {
  return `precision highp float;
precision highp int;
in vec3 wall;
in vec3 albedo;
in vec3 point;
uniform float cutHeight;
in vec3 face;
flat in vec4 kind;
flat in float shade;
flat in float finishKind;
uniform vec3 daylightGain;
uniform float nightGlow;
uniform float opacity;
uniform float facadeMode;
// Opened windows (scene-frame.ts OpenWindows): origin x and z, cell and size (0 for none), and their storey bits.
uniform vec4 openArea;
uniform sampler2D openGrid;
out vec4 fragColor;
${skyFragmentChunk(true)}
${lightChunk(true)}
${sunFragmentChunk()}
const vec3 LAMP=vec3(${lamplight.map(glsl).join(",")});
float rand(float a,float b,float c){
  uvec3 q=uvec3(max(vec3(a,b+64.,c+16.),0.));
  uint h=q.x*747796405u+q.y*2891336453u+q.z*277803737u;
  h^=h>>16u;h*=2246822519u;h^=h>>13u;h*=3266489917u;h^=h>>16u;
  return float(h&65535u)/65535.;
}
${streetUniforms}${ancientUniforms}
#ifndef ANCIENT_ONLY
${masonryChunk}
#endif
#ifndef MODERN_ONLY
${ancientFacadeChunk}${detailed ? romeWallChunk : ""}
#endif
${detailed ? lampFieldChunk + "\n" : houseColorMirrorChunk}${facadeInteriorChunkFor(detailed)}${facadeMaterialChunk}${detailed ? frontKindUniforms + facadeDetailChunk + houseColorFacadeChunk + shopFrontChunk : ""}
// How much of a pixel w wide around x the interval [lo, hi] covers.
float span(float x,float lo,float hi,float w){return clamp((min(hi,x+.5*w)-max(lo,x-.5*w))/w,0.,1.);}
${detailed ? romeHoleChunk + signNightChunk : ""}${lodFadeChunk}
#ifdef BLOCK_ROOFS
${cityRoofChunk}
#endif
void main(){
  if (point.y > cutHeight) discard;
  if(lodHidden()) discard;
  float seed=kind.x,style=kind.y,bay=kind.w;
  // Gruenderzeit stucco (mode 2): house and shop fronts get tall windows in stucco surrounds, hoods over the upper
  // windows, a string course at each floor, a cornice band over a rusticated ground floor.
  bool localFront=facadeMode>2.5&&style>.5&&style<3.5;
  bool zinc=localFront&&seed>=256.;
  bool stucco=localFront?(seed>=128.&&seed<256.):(facadeMode>1.5&&facadeMode<2.5&&style>.5&&style<2.5);
  bool red=kind.z>.5;${detailed ? frontKindChunk : ""}
  float along=max(face.x,0.),up=face.y,roof=face.z;
  vec3 rawN=cross(dFdx(point)*512.,dFdy(point)*512.);
  float lenN=length(rawN); vec3 N=lenN>1e-6?rawN/lenN:vec3(0.,1.,0.);
  float shadowVis=1.;
${blockRoofChunk}
  // The helper lane across a wall edge can be outside the first bay. Differentiate before clamping.
  float wx=fwidth(face.x)*bay+1e-4,wy=fwidth(up)+1e-4;
  float obs=1.-smoothstep(.16,.48,max(wx,wy));
  mat3 wFrame=wallFrame(N,point,face.x);
  ${detailed ? `vec3 surfN=N;float surfRough=.84,surfCav=1.;
  vec3 baseAlbedo=ancientMaterial>2.5?albedo:applyHouseWall(albedo,N,point,style);
  vec3 wallAlbedo=ancientMaterial>2.5?albedo:sampleWallSurface(baseAlbedo,N,wFrame,style,seed,along,bay,up,obs,surfN,surfRough,surfCav);
#ifndef MODERN_ONLY
  if(ancientMaterial>.5&&ancientMaterial<1.5&&style<6.5){surfN=N;wallAlbedo=romeWall(albedo,vec2(along*bay,up),vec2(wx,wy),seed,style,roof,wFrame,surfN);}else if(ancientMaterial>.5&&style<6.5)wallAlbedo=ancientWallSurface(wallAlbedo,vec2(along*bay,up),vec2(wx,wy),seed,style,up,roof);
#endif
  ${frontCutChunk}vec3 color=sunShade(wallAlbedo,surfN,false,shadowVis);
  if(obs>.001&&sunShadowParams.x>=-0.5&&shadowVis>.05&&style<6.5){
    vec3 H=normalize(viewFront+sunDir);
    float spec=pow(max(dot(surfN,H),0.),mix(6.,24.,clamp(1.-surfRough,0.,1.)));
    color+=sunColor*spec*(.04+.09*(1.-surfRough))*shadowVis*(1.-nightGlow)*obs;
  }` : `
#ifdef ANCIENT_ONLY
  vec3 wallAlbedo=style<6.5?ancientWallSurface(albedo,vec2(along*bay,up),vec2(wx,wy),seed,style,up,roof):albedo;
#elif defined(MODERN_ONLY)
  vec3 wallAlbedo=streetFinish&&style<4.5&&!zinc?masonry(albedo,vec2(along*bay,up),vec2(wx,wy),seed,stucco):albedo;
#else
  vec3 wallAlbedo=ancientMaterial>.5&&style<6.5?ancientWallSurface(albedo,vec2(along*bay,up),vec2(wx,wy),seed,style,up,roof):streetFinish&&style<4.5&&!zinc?masonry(albedo,vec2(along*bay,up),vec2(wx,wy),seed,stucco):albedo;
#endif
  wallAlbedo=HOUSE_WALL(wallAlbedo);vec3 color=sunShade(wallAlbedo,N,false,shadowVis);`}
  if(style<.5){
    vec3 outColor=red?mix(mix(vec3(dot(color,vec3(.3,.59,.11))),color,.45),wallAlbedo*1.45,nightGlow):color+wallAlbedo*(lampLight(lightAt(point))+responseLight(point))*nightGlow;${detailed ? nightBlankChunk + signLitChunk : ""}
    fragColor=vec4(skyTint(outColor),opacity);return;
  }
  bool classical=facadeMode>.5&&facadeMode<1.5;
  bool house=style<3.5;
  bool curtain=style>6.5;
  float ground=classical?1.55:(style>5.5&&!curtain?1.6:1.65),storey=classical?1.18:(style>5.5&&!curtain?1.6:1.3);
  if(zinc){ground=1.09;storey=1.15;}
  float k=0.,y0=0.,h=roof;
  if(style<3.5||style>5.5){
    k=up<ground?0.:1.+floor((up-ground)/storey);
    y0=k<.5?0.:ground+(k-1.)*storey;
    h=k<.5?ground:storey;
  }
  ${detailed ? frontArchChunk : ""}float col=floor(along),x=(fract(along)-.5)*bay,y=up-y0;${detailed ? shopPickChunk : ""}
  float hw=min(.29,.34*bay),lo=.3,hi=1.12;
  bool door=false,arch=false,taberna=false,shutterClosed=false,shutterOpen=false;
#ifndef MODERN_ONLY
${classicalOpeningsChunk}${detailed ? romeOpeningsChunk : ""}  }
#ifndef ANCIENT_ONLY
  else
#endif
#else
  const bool pompeii=false;
#endif
#ifndef ANCIENT_ONLY
  if(style<1.5){if(k<.5){lo=.5;hi=1.4;hw=min(.3,.36*bay);door=rand(seed,col,91.)<.28;}}
  else if(style<2.5){if(k<.5){lo=.16;hi=1.38;hw=.43*bay;}}
  else if(style<3.5){hw=min(.34,.32*bay);lo=k<.5?.4:.32;hi=k<.5?1.3:1.05;}
  else if(style<4.5){hw=min(.4,.28*bay);lo=1.;hi=min(roof-1.,8.);arch=true;}
  else if(style<5.5){hw=min(.17,.3*bay);lo=roof-.5;hi=roof-.22;}
  else if(style<6.5){hw=min(.6,.36*bay);lo=.55;hi=1.15;}
  else{hw=.44*bay;lo=k<.5?.12:.22;hi=k<.5?1.46:1.06;}
  if(stucco&&k>.5){hw=min(.25,.3*bay);lo=localFront?.12:.26;hi=1.1;}${detailed ? frontWindowChunk + shopOpeningChunk : ""}
  if(zinc){door=k<.5&&mod(col+seed,3.)<.5;hw=min(.23,.29*bay);lo=k<.5?.23:.12;hi=.91;}
#endif
  // A red-light window door: a glass door from a step over the pavement, its room drawn behind it as geometry.
  bool redLit=red&&k<.5&&house&&!classical;
  if(redLit){door=false;lo=${glsl(RED_DOOR.sill)};hi=${glsl(RED_DOOR.head)};hw=min(${glsl(RED_DOOR_HALF.most)},${glsl(RED_DOOR_HALF.share)}*bay);}
  if(door&&!classical){lo=0.;hi=zinc?.93:1.3;hw=min(.24,.3*bay);}
  vec2 gu=vec2(dFdx(face.x),dFdy(face.x)),gr=vec2(dFdx(roof),dFdy(roof));
  float slope=dot(gu,gu)>1e-12?clamp(dot(gr,gu)/dot(gu,gu),-8.,8.):0.;
  float roofHere=roof+(col+.5-along)*slope-abs(slope)*hw/bay;
  bool shows=hi>lo+.15&&y0+hi+(zinc?.06:classical?.16:(house?.22:.12))<=roofHere&&(classical||style<5.5||curtain||rand(seed,col,k)<.55)&&(style!=5.||roof>.55);
  float share=.35+.2*rand(seed,1.,1.)+.3*(rand(seed,k,7.)-.5);
  if(style>1.5&&style<2.5&&k<.5)share=.85;
  if(classical)share=taberna?.72:(k>=1.?.32:.15);
  if(style>3.5&&!classical)share=style<4.5?.3:style<5.5?.55:curtain?(k<.5?.72:.42+.2*rand(seed,k,13.)):.2;
  bool lit=rand(seed,col,k)<share&&!door&&!shutterClosed;
  vec3 warm=classical?vec3(.98,.64,.26)*(.8+.2*rand(seed,col,k+57.)):mix(vec3(1.,.74,.4),vec3(1.,.9,.72),rand(seed,col,k+31.))*(.82+.18*rand(seed,col,k+57.));
  vec3 day=classical?(taberna?vec3(.12,.085,.06):vec3(.14,.105,.08)):vec3(.11,.135,.17)+.08*clamp((y-lo)/max(hi-lo,.01),0.,1.);
  if(style>3.5&&style<4.5)day=vec3(.1,.09,.12);
  if(curtain&&!classical)day=vec3(.14,.19,.26)+.09*clamp((y-lo)/max(hi-lo,.01),0.,1.);
${detailed ? shopLitChunk + "\n" : ""}  vec3 glow=lit?warm:vec3(0.);
  if(style>3.5&&style<4.5)glow*=.55;
  // Accent windows keep their signature glow and tint it by the map's accent.
  vec3 tint=lightAccent/vec3(1.,.07,.16);
#ifndef ANCIENT_ONLY
${redRoomChunk}
#endif
  float sunFace=max(dot(N,sunDir),0.);
  vec3 dayGlass=sunShadeWith(day,sunFace,shadowVis);
  if(sunShadowParams.x>=-0.5&&!door&&!classical&&shadowVis>.05){
    dayGlass+=sunColor*(.08+.18*sunGrade.y)*sunFace*shadowVis*(1.-nightGlow);
  }
  if(materialPass>0.&&!door&&!classical)dayGlass=facadeGlassResponse(dayGlass,N,point,style,seed,col,k,up,roof,1.-smoothstep(.4,.8,wx),shadowVis);
${blockWindowChunk}
  vec3 glass=mix(dayGlass,glow,lit||redLit?nightGlow:0.);
  vec3 trim=sunShadeWith((classical?(taberna?vec3(.82,.77,.67):vec3(.78,.71,.60)):house?${detailed ? "applyHouseTrim(vec3(.86,.84,.78),N,point,style)" : "HOUSE_TRIM(vec3(.86,.84,.78))"}:curtain?vec3(.24,.27,.31):vec3(.32,.31,.3))*shade,sunFace,shadowVis);
#ifndef ANCIENT_ONLY
${redTrimChunk}
#endif
${detailed ? frontFrameChunk + shopTrimChunk + "\n" : ""}  vec3 wood=sunShadeWith((taberna?vec3(.38,.24,.15):vec3(.42,.27,.17))*(.88+.2*rand(seed,col,k+73.))*shade,sunFace,shadowVis);
  if(door)glass=sunShadeWith((classical?vec3(.28,.19,.12):vec3(.16,.2,.15))*shade,sunFace,shadowVis);${detailed ? romeTrimChunk : ""}
  if(pompeii){
    // Dark lintel, narrow jambs and boards slid across the opening, without projecting shutter leaves.
    trim = mix(trim, wood, taberna ? step(hi - .065, y) : .90);
    wood *= .96 + .1 * sin(x * 29.) - .28 * span(fract(x * 8.), 0., .045, wx * 8.);
  }
  if(classical&&shutterClosed)glass=mix(wood,glass,taberna?step(hi-hw*.75,y):0.);
  ${villa("float f=facadeMode<-.5?.021:curtain&&!classical?.032:(classical?.048:.055);", "float f=curtain&&!classical?.032:(classical?.048:.055);")}${detailed ? romeEdgeChunk : ""}
  float outer=0.,pane=0.,clear=0.,sill=0.,shutterSide=0.; // clear: the pane without its glazing bars, all of which opens
  if(shows){
    if(arch){
      float r=length(vec2(x,${detailed ? "frontRise*max(y-(hi-hw/frontRise),0.)" : "max(y-(hi-hw),0.)"}));
      outer=span(y,lo,1e3,wy)*clamp((hw-r)/wx+.5,0.,1.);
      pane=span(y,lo+f,1e3,wy)*clamp((hw-f-r)/wx+.5,0.,1.);
    }else{outer=span(x,-hw,hw,wx)*span(y,lo,hi,wy);pane=span(x,-hw+f,hw-f,wx)*span(y,lo+f,hi-f,wy);}
    clear=pane;if(house&&!door&&!classical){
      ${villa("float bar=facadeMode<-.5?.009:.022;float bars=(1.-span(x,-bar,bar,wx))*(1.-span(y,lo+(hi-lo)*.6-bar,lo+(hi-lo)*.6+bar,wy));", "float bars=(1.-span(x,-.022,.022,wx))*(1.-span(y,lo+(hi-lo)*.6-.022,lo+(hi-lo)*.6+.022,wy));")}${detailed ? frontBarsChunk : ""}
      pane*=(k<.5&&style>1.5)||redLit${detailed ? "||shopFront" : ""}?1.:bars;
      sill=span(x,-hw-.05,hw+.05,wx)*span(y,lo-.07,lo,wy);
    }
    if(classical&&!pompeii&&!door&&!taberna){
      // Travertine sill & lintel bar plus flanking hinged timber shutters.
      sill=max(span(x,-hw-.05,hw+.05,wx)*span(y,lo-.06,lo,wy),span(x,-hw-.05,hw+.05,wx)*span(y,hi,hi+.06,wy));
      if(shutterOpen&&!arch){
        float sw=min(hw*.85,.13);
        shutterSide=max(span(x,-hw-sw-.01,-hw-.01,wx),span(x,hw+.01,hw+sw+.01,wx))*span(y,lo+.01,hi-.01,wy);
      }
    }
    if(arch&&!classical${detailed ? "&&frontPanes<.5" : ""})pane*=1.-span(x,-.018,.018,wx);${detailed ? shopBarsChunk : ""}
  }
${windowFade}
  float window=shows?(arch?outer:span(x,-hw,hw,wx)*span(y,lo,hi,wy)):0.;
  vec3 spill=(lampLight(lightAt(point))+responseLight(point))*nightGlow;
  ${villa("if(facadeMode<-.5){float dw=sunGrade.y*(1.-nightGlow);color=mix(color,vec3(1.10,.99,.81)*dot(color,vec3(.3,.6,.1)),dw);trim=mix(trim,vec3(1.06,1.,.88)*dot(trim,vec3(.3,.6,.1)),dw);}\n  float touch=facadeMode<-.5 ? mix(.86,1.,smoothstep(.0,.065,up))*mix(.65,1.,smoothstep(.0,.12,roof-up)) : facadeContactFactor(up,roof,style,seed);\n  vec3 base=color*touch+wallAlbedo*spill;", "vec3 base=color*facadeContactFactor(up,roof,style,seed)+wallAlbedo*spill;")}${detailed ? nightFacadeChunk : ""}
  if(classical&&!pompeii${detailed ? "&&ancientMaterial>1.5" : ""}){
    // Subtle masonry course texture + travertine marcapiano stringcourses and rustic domus plinth.
    float brickBand=sin(up*18.+seed*3.1)*.022;
    base*=1.+brickBand*fine;
    float course=span(up,ground-.06,ground+.06,wy);
    float upperCourse=k>=1.?span(y,0.,0.055,wy)*(mod(k,2.)<.5?.6:.3):0.;
    float plinth=style>2.5&&style<3.5?span(up,0.,.36,wy)*.55:0.;
    base=mix(base,trim,max(max(course*0.8,upperCourse),plinth)*fine);
  }
  if(redLit)base+=vec3(.2,.02,.04)*tint*nightGlow*.08*(1.-smoothstep(0.,ground,y));
  ${detailed ? `if(obs>.001){
    float contact=1.;
    if(shows&&house&&!door&&y<lo-.07&&y>lo-.22&&abs(x)<hw+.05)contact*=mix(.78,1.,smoothstep(lo-.07,lo-.22,y));
    if(house&&roof-up>.14&&roof-up<.44)contact*=mix(.74,1.,smoothstep(.14,.44,roof-up));
    ${villa("if(facadeMode<-.5&&shows)contact*=1.-.24*span(x,-hw-.045,hw+.045,wx)*span(y,hi,hi+.033,wy);", "")}
    base*=mix(1.,contact,obs);
  }` : ""}
  // Near the eye, the room behind the pane (facade-interior-chunks.ts).
${detailed ? romeLookChunk : ""}  if(obs>.01&&shows&&!door&&pane>.01&&!(pompeii&&shutterClosed)${detailed ? "&&!(classical&&ancientMaterial<1.5&&shutterClosed)" : ""}){
    glass=${detailed ? "shopFront?shopWindow(base,dayGlass,shopN,shopWall,shopCode,vec2(along*bay,y*frontRise),h,frontRise,shadowVis,obs):" : ""}interiorWindow(base,dayGlass,warm,N,wFrame,seed,col,k,bay,h,style,x,y,lo,hi,hw,f,lit,redLit,classical,tint,shadowVis,obs);
  }
  vec3 detail=base;
#ifndef ANCIENT_ONLY
  if(streetFinish&&shows&&house&&!redLit&&!zinc&&!stucco){
    float reach=span(x,-hw-.056,hw+.056,wx)*obs;
    float lintel=reach*span(y,hi,hi+.078,wy);
    float under=reach*span(y,lo-.135,lo-.07,wy);
    detail*=1.-.26*under;
    detail=mix(detail,trim*.77,lintel);
    detail*=1.-.31*reach*span(y,hi,hi+.017,wy);
    trim*=1.-.21*span(y,lo-.07,lo-.046,wy)*obs;
  }
  if(localFront){
    float wear=rand(seed,col,8.);
    float width=along*bay;
    float leak=.5+.3*sin(width*12.7+seed)+.2*sin(width*29.+up*2.7);
    float dirt=(.25+.28*wear)*(1.-smoothstep(.03,.24+.53*leak,up));
    float grit=rand(seed,floor(width*27.),floor(up*32.));
    if(zinc){
      bool horizontal=seed>=384.&&rand(seed,12.,1.)<.81;
      float fold=horizontal?up*165.:width*182.;
      // Adjoining rooms can use different paint tins. Keep sheets continuous
      // across floors and vary the length of each run, as on the conventillos.
      float room=floor(col/(1.6+rand(seed,17.,9.)*1.7)+.5);
      float paintChoice=rand(seed,room,32.);
      vec3 panel=paintChoice<.16?vec3(.85,.51,.099):paintChoice<.32?vec3(.31,.69,.65):albedo;
      if(seed<384.)panel=albedo;
      vec3 paint=sunShadeWith(panel*1.29,sunFace,shadowVis)+panel*spill;
      paint+=panel*vec3(.11,.093,.069)*(1.-nightGlow);
      detail=mix(detail,paint,.91);
      detail*=1.+(.19*cos(fold)+.052*sin(fold*2.))*(1.-smoothstep(.006,.036,horizontal?wy:wx));
      detail*=1.-.19*span(mod(width,.4),0.,.007,wx)*fine;
      detail=mix(detail,wood,span(y,0.,.049,wy)*fine);
      float framePaint=rand(seed,6.,10.);
      vec3 enamel=framePaint<.3?vec3(.69,.12,.08):framePaint<.58?vec3(.08,.33,.51):framePaint<.8?vec3(.12,.48,.31):vec3(.89,.73,.47);
      trim=mix(wood,sunShadeWith(enamel*1.14,sunFace,shadowVis)+enamel*spill,.91);
      if(up<.21)detail=mix(detail,wood,.63);
    }else if(stucco){
      detail=mix(detail,sunShadeWith(albedo*1.1,sunFace,shadowVis)+albedo*spill,.68);
    }
    detail*=1.-dirt-.12*exp(-max(roof-up,0.)*4.)+.11*(grit-.5)*fine;
    detail*=1.-.17*leak*(1.-smoothstep(0.,.33,abs(y-lo)))*span(abs(x),hw-.05,hw+.06,wx)*fine;
    if(shows)detail*=1.-.29*span(x,-hw-.06,hw+.04,wx)*span(y,lo-.08,hi+.04,wy)*fine;
    if(shows&&!door){
      bool shop=k<.5&&style>1.5&&style<2.5;
      float draw=rand(seed,col,k+183.);
      float closed=shop?(draw<.18?1.:.05):smoothstep(.21,1.,draw)*.81;
      float roll=span(y,hi-(hi-lo)*closed,hi,wy);
      vec3 slats=shop?mix(trim,wood,.52):mix(trim,wood,.12+.5*wear);
      slats*=.81+.19*cos(y*164.)*(1.-smoothstep(.012,.036,wy));
      glass=mix(glass,slats,roll*fine);
    }
  }
  ${detailed ? frontStuccoChunk : ""}if(stucco){
    vec3 orn=sunShadeWith(mix(wallAlbedo,vec3(.94,.91,.85),.5)*shade,sunFace,shadowVis);${detailed ? nightStuccoChunk : ""}
    float framed=shows&&!door?1.:0.,upper=k>.5?1.:0.;
    float o=framed*span(x,-hw-.075,hw+.075,wx)*span(y,lo-.03,hi+.05,wy);
    o=max(o,framed*upper*span(x,-hw-.11,hw+.11,wx)*span(y,hi+.07,hi+.15,wy));
    o=max(o,upper*.75*span(y,0.,.06,wy));
    o=max(o,span(up,ground-.1,ground+.02,wy));
    o=max(o,span(up,roof-.3,roof+1.,wy));
    detail*=1.-.14*(1.-upper)*span(mod(up,.24),0.,.03,wy)*fine;
    detail=mix(detail,orn,o*fine);
    if(localFront){
      float hood=upper*span(x,-hw-.14,hw+.14,wx);
      float key=upper*span(x,-.048,.048,wx)*span(y,hi-.04,hi+.18,wy);
      detail*=1.-fine*(.36*hood*span(y,hi+.03,hi+.077,wy)+.26*span(y,.96*h,h,wy));
      detail=mix(detail,orn*1.14,fine*max(key,hood*span(y,hi+.125,hi+.157,wy)));
    }
  }
#endif
  ${detailed ? frontWallChunk + shopBoardChunk + romeFrontChunk : ""}
  if(house)detail=mix(detail,pompeii${detailed ? "||classical&&ancientMaterial<1.5" : ""}?wood:trim,span(up,roof-(pompeii?.055:.14),roof+1.,wy)*fine);
  detail=mix(detail,wood,shutterSide*fine);
  detail=mix(detail,trim,max(sill,outer)*fine);
  detail=mix(detail,glass,mix(window,pane,fine));${detailed ? shopAwningChunk : ""}
#ifndef ANCIENT_ONLY
${redTubeChunk}
#endif
${windowMean}
  vec3 colour=mix(far,detail,cell);
#ifndef ANCIENT_ONLY
  // The pane opens onto the red room drawn behind it. The frame and the distant red read stay.
  if(redLit&&nightGlow>.4&&pane>.6&&max(tube,blackLight)*fine<.5) discard;
#endif
${openWindowChunk}  fragColor=vec4(skyTint(colour),opacity);
}`;
}

export const facadeFragmentShader = buildFacadeFragmentShader(false);
export const facadeDetailedFragmentShader = buildFacadeFragmentShader(true);
