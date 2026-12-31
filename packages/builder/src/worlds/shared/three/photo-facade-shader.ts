// GLSL3 shader for real-photo house facades (Detailed look only):
// - mode 0: de-lit single-shot photo atlas (RGBA: true diffuse albedo, A=0 sky cutout, A=255 solid photo)
//           lit once by real directional sun + real cast shadows (sunShadowAt) + close-up brick micro-normal.
// - mode 1: row-matched fallback fronts & side/rear walls tinted from real row neighbours with Dutch sash windows.
// - mode 2: 3D architectural relief (reveals, parapet caps).
// - mode 3: crisp whole-window glass quads seated exact inside each real window frame (including true circular arches):
//           real photo curtains/bars + antique Fresnel sky reflection by day; ~22% lit 3D-depth curtained warm rooms at night.
import { lamplight } from "../layout/index.ts";
import { eyeDepth, eyeDepthUniform } from "./eye-depth.ts";
import { lampFieldChunk, nightFrontChunk } from "./lamp-field.ts";
import { lightChunk } from "./light-chunks.ts";
import { lodFadeChunk, skyFragmentChunk, skyVertexChunk } from "./shader-chunks.ts";
import { sunFragmentChunk, sunVertexChunk } from "./sun-chunks.ts";

export const photoFacadeFloats = 12;
export const photoFacadeLayout = [
  ["position", 3],
  ["normal", 3],
  ["uv", 2],
  ["facadeMeta", 4],
] as const;

const glsl = (n: number): string => n.toFixed(3);
// Balanced against neutral daylight-shade ground bounce so shaded brick is not lifted twice.
export const PHOTO_FACADE_SHADE_LIFT = 0.15;

export const photoFacadeVertexShader = `precision highp float;
in vec3 position;
in vec3 normal;
in vec2 uv;
in vec4 facadeMeta;
uniform mat4 projectionMatrix;
uniform mat4 modelMatrix;
${eyeDepthUniform}
out vec3 vPoint;
out vec3 vNormal;
out vec2 vUv;
out vec4 vMeta;
${skyVertexChunk(true)}
${sunVertexChunk()}
void main(){
  vec4 world4=modelMatrix*vec4(position,1.);
  vPoint=world4.xyz;
  vNormal=normalize(mat3(modelMatrix)*normal);
  vUv=uv;
  vMeta=facadeMeta;
  skyVertex(vPoint);
  sunVertex(vPoint);
  gl_Position=projectionMatrix*world4;
  ${eyeDepth}
}`;

export const photoFacadeFragmentShader = `precision highp float;
precision highp sampler2DArray;
in vec3 vPoint;
in vec3 vNormal;
in vec2 vUv;
in vec4 vMeta;
uniform float cutHeight;
uniform vec3 daylightGain;
uniform float nightGlow;
uniform float opacity;
uniform vec4 viewEye;
uniform vec2 viewAway;
uniform float viewTilt;
uniform vec3 viewFront;
uniform sampler2D photoAtlas;
uniform float detailAmount;
uniform highp sampler2DArray detailAlb;
uniform highp sampler2DArray detailNrm;
out vec4 fragColor;
${skyFragmentChunk(true)}
${lightChunk(true)}
${lampFieldChunk}
${nightFrontChunk}
${sunFragmentChunk()}
${lodFadeChunk}
const vec3 LAMP=vec3(${lamplight.map(glsl).join(",")});
const float SHADE_LIFT=${glsl(PHOTO_FACADE_SHADE_LIFT)};
// White paint in the packed pictures (dayTone, scripts/city-facades-pack.ts).
const float WHITE_PAINT=.80;

// The day's light lifts dark paint more than white, in the shade most. Walls go down by as much here, so that brick
// stands to its white frames as on the photo. White paint and pale stone stay.
vec3 wallPaint(vec3 c,float sun){
  if(sunShadowParams.x<-.5)return c;
  float toWhite=dot(c,vec3(.299,.587,.114))/WHITE_PAINT;
  float lift=mix(.45,.24,smoothstep(0.,.35,sun))*(1.-smoothstep(.5,1.,toWhite))*(1.-nightGlow);
  // Under .125 the light draws plain black: the joints of dark brick stay above it.
  return c*max(pow(clamp(toWhite,.33,1.),lift),min(1.,.125/max(toWhite,.01)));
}

float h21(vec2 p){
  vec3 p3=fract(vec3(p.xyx)*0.1031);
  p3+=dot(p3,p3.yzx+33.33);
  return fract((p3.x+p3.y)*p3.z);
}

vec3 viewDirAt(vec3 p){
  return viewEye.w>.5?normalize(viewEye.xyz-p):normalize(vec3(-viewAway.x*cos(viewTilt),sin(viewTilt),-viewAway.y*cos(viewTilt)));
}

// Whole-window antique glass: crisp real photo bars/curtains + Fresnel by day; ~22% lit 3D-depth curtained warm rooms at night.
vec3 realWindowGlass(vec3 photoRgb, vec3 N, vec3 T, vec3 B, vec3 V, vec2 uWin, float winSeed, float barsX, float barsY, float shadowVis, float paint){
  float wx=sin(uWin.x*11.5+winSeed*6.2)*cos(uWin.y*9.0+winSeed*3.1)*0.015;
  float wy=cos(uWin.x*8.5-winSeed*4.7)*sin(uWin.y*10.5+winSeed*2.5)*0.013;
  vec3 Nw=normalize(N+T*wx+B*wy);
  float ndv=clamp(dot(Nw,V),0.,1.);
  float fresnel=0.14+0.44*pow(1.-ndv,2.6);
  vec3 R=reflect(-V,Nw);
  vec3 skyCol=sunSkyTint*0.95+vec3(.08,.10,.13);
  vec3 oppHouse=mix(vec3(.20,.15,.11),vec3(.13,.15,.12),clamp(-R.y*2.2,0.,1.));
  vec3 mirror=mix(oppHouse,skyCol,smoothstep(-0.08,0.28,R.y));
  mirror*=mix(1.,0.06,nightGlow);

  // Preserve real crisp white/cream photo glazing bars and warm/red shutters: never tint or light non-glass pixels!
  vec3 cleanPhoto=mix(vec3(dot(photoRgb,vec3(.299,.587,.114))),photoRgb,0.88);
  float pLum=dot(cleanPhoto,vec3(.299,.587,.114));
  float pSat=(max(max(cleanPhoto.r,cleanPhoto.g),cleanPhoto.b)-min(min(cleanPhoto.r,cleanPhoto.g),cleanPhoto.b))/max(pLum,0.01);
  float isPhotoBar=smoothstep(0.54,0.66,pLum)*(1.-smoothstep(0.14,0.26,pSat));
  float isShutter=smoothstep(0.06,0.12,photoRgb.r-photoRgb.b)*smoothstep(0.18,0.28,pSat);
  float isNonGlass=clamp(max(max(isPhotoBar,isShutter),paint),0.,1.);
  float gShade=1.0-clamp(max(dot(N,sunDir),0.0)*shadowVis,0.0,1.0);
  vec3 dayWallLit=mix(sunShade(cleanPhoto,N,false,shadowVis)*1.20,cleanPhoto*daylightGain*1.16+vec3(.045,.046,.042),SHADE_LIFT*gShade);
  vec3 dayGlass=mix(cleanPhoto*mix(0.98,1.18,shadowVis)+vec3(.048,.050,.052),mirror*1.08,fresnel*0.42);
  vec3 dayPane=mix(dayGlass,dayWallLit,isNonGlass);
  if(sunShadowParams.x>=-0.5&&shadowVis>.05){
    vec3 H=normalize(V+sunDir);
    dayPane+=sunColor*pow(max(dot(Nw,H),0.),32.)*shadowVis*(1.-nightGlow)*(1.-isNonGlass)*0.22;
  }

  // Night: ~34% lit windows matching neighbouring Amsterdam houses, 3D interior parallax depth, curtains/blinds, varied warm tones
  float lit=step(0.66,winSeed);
  float roomHue=fract(winSeed*7.31);
  vec3 warmAmber=vec3(0.95,0.56,0.22);
  vec3 warmTungsten=vec3(1.00,0.75,0.42);
  vec3 warmIvory=vec3(0.96,0.84,0.62);
  vec3 warmBase=roomHue<0.5?mix(warmAmber,warmTungsten,roomHue*2.):mix(warmTungsten,warmIvory,(roomHue-0.5)*2.);
  float roomBri=0.72+0.32*fract(winSeed*13.73);
  // 3D parallax interior room box behind the glass (recessed back wall, ceiling, side walls, warm pendant/table lamp pool)
  vec2 pShift=vec2(dot(V,T),dot(V,B))/max(ndv,0.28)*0.22;
  vec2 rUv=clamp(uWin-pShift,0.0,1.0);
  float ceilBand=smoothstep(0.76,0.98,rUv.y);
  float wallSide=1.0-0.30*(1.0-smoothstep(0.0,0.16,min(rUv.x,1.-rUv.x)));
  vec2 lampPos=vec2(0.32+0.36*fract(winSeed*19.1),0.56+0.26*fract(winSeed*29.7));
  float lampPool=0.62+0.62*exp(-dot((rUv-lampPos)*vec2(1.4,1.7), (rUv-lampPos)*vec2(1.4,1.7))*2.6);
  // Subtle interior furniture/bookshelf silhouette near the sill
  float furnH=0.14+0.14*fract(winSeed*53.1)*step(0.35,fract(rUv.x*3.0+winSeed*11.0));
  float furn=mix(0.48,1.0,smoothstep(furnH-0.02,furnH+0.02,rUv.y));
  vec3 roomCol=warmBase*roomBri*lampPool*wallSide*furn*mix(1.0,0.82,ceilBand);
  // Curtains & blinds on ~70% of lit rooms (translucent pleated warm drapes or half-drawn linen roller blind)
  float cType=fract(winSeed*23.17);
  float drape=1.0;
  vec3 drapeTint=vec3(1.0);
  if(cType<0.40){
    float dSide=min(uWin.x,1.-uWin.x);
    float cW=0.16+0.13*smoothstep(0.12,0.92,uWin.y)+0.05*fract(winSeed*41.3);
    float fold=0.78+0.22*sin(dSide*72.0+winSeed*12.0);
    float inCurtain=1.0-smoothstep(cW-0.025,cW+0.025,dSide);
    drape=mix(1.0,0.48*fold,inCurtain);
    drapeTint=mix(vec3(1.0),vec3(0.95,0.80,0.64),inCurtain);
  }else if(cType<0.70){
    float drop=0.38+0.30*fract(winSeed*37.9);
    float inBlind=smoothstep(drop-0.02,drop+0.02,uWin.y);
    float slat=0.90+0.10*sin(uWin.y*85.0);
    drape=mix(1.0,0.56*slat,inBlind);
    drapeTint=mix(vec3(1.0),vec3(0.96,0.88,0.74),inBlind);
  }
  // Crisp thin silhouetted glazing bars across the lit glass
  float bx=barsX>1.5?step(abs(fract(uWin.x*barsX+0.5)-0.5),0.020)*step(0.06,uWin.x)*step(uWin.x,0.94):0.0;
  float by=barsY>1.5?step(abs(fract(uWin.y*barsY+0.5)-0.5),0.018)*step(0.06,uWin.y)*step(uWin.y,0.94):0.0;
  float barMask=clamp(max(max(bx,by),isNonGlass),0.,1.);
  vec3 litRoom=roomCol*drape*drapeTint*mix(1.0,0.16,barMask);
  vec3 darkRoom=photoRgb*0.10+vec3(.010,.014,.022);
  vec3 nightPane=lit>.5?mix(mix(litRoom,mirror,fresnel*0.14),darkRoom,isNonGlass):mix(darkRoom,mirror,fresnel*0.24*(1.-isNonGlass));
  return mix(dayPane,nightPane,nightGlow);
}

void main(){
  if(vPoint.y>cutHeight) discard;
  if(lodHidden()) discard;
  vec3 N=normalize(vNormal);
  vec3 upAxis=abs(N.y)<.96?vec3(0.,1.,0.):vec3(1.,0.,0.);
  vec3 B=normalize(upAxis-N*dot(upAxis,N));
  vec3 T=normalize(cross(B,N));
  vec3 V=viewDirAt(vPoint);
  float mode=vMeta.w;
  float ndl=max(dot(N,sunDir),0.0);
  float shadowVis=sunShadowAt(ndl);
  vec3 spill=frontSpill(vPoint,N);

  if(mode>3.5){
    // Mode 4: 10 cm recessed front door panel sampled from restored atlas (A>=0.28) with real lintel/jamb self-shadow
    vec4 tex=texture(photoAtlas,vUv);
    if(tex.a<0.28) discard;
    vec2 uDoor=vMeta.xy;
    float sunX=dot(sunDir,T)/max(dot(sunDir,N),0.18);
    float sunY=dot(sunDir,B)/max(dot(sunDir,N),0.18);
    float shTop=smoothstep(1.0-clamp(sunY*0.08,0.02,0.22),1.0-clamp(sunY*0.08,0.02,0.22)-0.03,uDoor.y);
    float edgeX=sunX>0.0?uDoor.x:1.0-uDoor.x;
    float shSide=smoothstep(clamp(abs(sunX)*0.09,0.01,0.24),clamp(abs(sunX)*0.09,0.01,0.24)+0.03,edgeX);
    float recVis=shadowVis*min(shTop,shSide);
    float dShade=1.0-clamp(ndl*recVis,0.0,1.0);
    vec3 doorAlb=tex.rgb;
    vec3 sunLit=sunShade(doorAlb,N,false,recVis)*1.20;
    vec3 skyBounce=doorAlb*daylightGain*1.12+vec3(0.036,0.038,0.038);
    vec3 litDoor=nightFront(mix(sunLit,skyBounce,SHADE_LIFT*dShade*(1.-nightGlow)),doorAlb,spill,0.48);
    fragColor=vec4(skyTint(litDoor),opacity);
    return;
  }

  float flushPane=0.;
  vec3 paneCol=vec3(0.);
  if(mode>2.5){
    // Mode 3: crisp whole-window glass quad seated 10 cm inside each real window frame (with true circular arch clipping!)
    vec2 uWin=vMeta.xy;
    float packed=vMeta.z;
    float isRecessed=floor(packed/1000.0);
    float rem0=packed-isRecessed*1000.0;
    float barsY=floor(rem0/100.0);
    float rem1=rem0-barsY*100.0;
    float barsX=floor(rem1/10.0);
    float rem2=rem1-barsX*10.0;
    float archCode=floor(rem2);
    float winSeed=fract(rem2);
    if(archCode>0.5){
      float archStart=clamp(0.40+(archCode-1.0)/18.0,0.42,0.84);
      if(uWin.y>archStart){
        vec2 a=vec2(uWin.x*2.0-1.0,(uWin.y-archStart)/max(0.08,1.0-archStart));
        if(dot(a,a)>1.0) discard;
      }
    }
    vec4 tex=texture(photoAtlas,vUv);
    if(tex.a<0.28) discard;
    // Flush night-glow panes use a per-pixel glass mask (A=196 in atlas): discard all wall, shutter, frame (A=255)
    // and recessed cutout (A=128) pixels so non-glass pixels have exact 0 difference by day and 0 glow at night!
    if(isRecessed<0.5 && (tex.a>0.84 || tex.a<0.68)) discard;
    // By day the photo's own glass shows; the pane only fades in with the evening.
    if(isRecessed<0.5 && nightGlow<=0.) discard;
    float recShadow=shadowVis;
    if(isRecessed>0.5){
      float sunX=dot(sunDir,T)/max(dot(sunDir,N),0.20);
      float sunY=dot(sunDir,B)/max(dot(sunDir,N),0.20);
      float topBand=clamp(sunY*0.09,0.03,0.26);
      float sideBand=clamp(abs(sunX)*0.11,0.02,0.28);
      float shTop=smoothstep(1.0-topBand+0.02,1.0-topBand-0.03,uWin.y);
      float edgeX=sunX>0.0?uWin.x:1.0-uWin.x;
      float shSide=smoothstep(sideBand-0.02,sideBand+0.03,edgeX);
      recShadow*=mix(0.35,1.0,min(shTop,shSide));
    }
    // 0.38: bars and painted panels in an opening. Beside them, between their code and the wall's, no light either: filtering
    // passes the code of glass there and would draw a bright line round a dark window.
    float paint=isRecessed*step(tex.a,0.44);
    if(isRecessed>0.5&&nightGlow>0.){
      vec2 px=1.5/vec2(textureSize(photoAtlas,0));
      float low=min(min(texture(photoAtlas,vUv+vec2(px.x,0.)).a,texture(photoAtlas,vUv-vec2(px.x,0.)).a),min(texture(photoAtlas,vUv+vec2(0.,px.y)).a,texture(photoAtlas,vUv-vec2(0.,px.y)).a));
      paint=max(paint,max(step(low,0.44),step(0.60,tex.a)));
    }
    vec3 winCol=realWindowGlass(tex.rgb,N,T,B,V,uWin,winSeed,barsX,barsY,recShadow,paint);
    if(isRecessed>0.5){
      float aoEdge=smoothstep(0.0,0.12,min(min(uWin.x,1.-uWin.x),min(uWin.y,1.-uWin.y)));
      winCol*=mix(mix(0.74,1.0,aoEdge),1.0,nightGlow);
    }
    if(isRecessed>0.5){
      fragColor=vec4(skyTint(winCol),opacity);
      return;
    }
    flushPane=1.;
    paneCol=winCol;
  }

  if(mode>1.5&&mode<2.5){
    // Mode 2: 3D architectural relief (reveals, parapet caps)
    // Apply the same warm-neutral SHADE_LIFT as Mode 0 so shaded reveals keep their frame/wall colour (never sky blue!)
    vec3 colRgb=wallPaint(vec3(vUv.x,vUv.y,vMeta.z),ndl*shadowVis);
    float rShade=1.0-clamp(ndl*shadowVis,0.0,1.0);
    vec3 sunLit=sunShade(colRgb,N,false,shadowVis)*1.18;
    vec3 skyBounce=colRgb*daylightGain*1.14+vec3(0.044,0.043,0.039);
    vec3 lit=nightFront(mix(sunLit,skyBounce,SHADE_LIFT*rShade*(1.-nightGlow)),colRgb,spill,0.52);
    fragColor=vec4(skyTint(lit),opacity);
    return;
  }

  vec2 wallM=vMeta.xy;
  float wx=fwidth(wallM.x)+1e-4, wy=fwidth(wallM.y)+1e-4;
  float obs=detailAmount*(1.-smoothstep(.045,.18,max(wx,wy)));

  if(mode>0.5&&mode<1.5){
    // Mode 1: row-matched fallback fronts & side/rear walls tinted from real row neighbours + Dutch sash windows
    float bInt=floor(vMeta.z);
    float trimLum=fract(vMeta.z);
    if(trimLum<0.05) trimLum=0.78;
    vec3 baseRgb=wallPaint(vec3(vUv.x,vUv.y,bInt/255.0),ndl*shadowVis);
    vec3 surfN=N;
    vec3 alb=baseRgb;
    if(obs>.01){
      vec2 mUv=wallM/2.8;
      vec3 modAlb=texture(detailAlb,vec3(mUv,2.0)).rgb*2.0;
      vec4 nrm=texture(detailNrm,vec3(mUv,2.0));
      vec2 nxy=(nrm.xy*2.-1.)*0.36*obs;
      surfN=normalize(mat3(T,B,N)*vec3(nxy,sqrt(max(1.-dot(nxy,nxy),.12))));
      alb*=mix(vec3(1.),modAlb,0.34*obs)*mix(1.,nrm.w,0.28*obs);
    }
    // Tall Dutch canal-house windows matching real row proportions & row trim tone (never stark white!)
    float bay=2.05, storey=3.15;
    vec2 cell=floor(vec2(wallM.x/bay, max(wallM.y-0.55,0.)/storey));
    vec2 loc=vec2(fract(wallM.x/bay), fract(max(wallM.y-0.55,0.)/storey));
    float showWin=step(1.0,wallM.y)*step(0.24,loc.x)*step(loc.x,0.76)*step(0.20,loc.y)*step(loc.y,0.82);
    float innerPane=step(0.28,loc.x)*step(loc.x,0.72)*step(0.24,loc.y)*step(loc.y,0.78);
    float thinBar=step(abs(loc.x-0.5),0.013)+step(abs(loc.y-0.52),0.011);
    float hasWin=showWin*step(0.18,h21(cell+bInt*0.13));
    // Warm-neutral shade bounce keeps north-facing exposed side walls brick-coloured (never a black vertical slab!)
    float sShade=1.0-clamp(max(dot(surfN,sunDir),0.0)*shadowVis,0.0,1.0);
    vec3 sunSide=sunShade(alb,surfN,false,shadowVis)*1.20;
    vec3 bounceSide=alb*daylightGain*1.16+vec3(0.048,0.047,0.043);
    vec3 wallCol=nightFront(mix(sunSide,bounceSide,SHADE_LIFT*sShade*(1.-nightGlow)),alb,spill,0.52);
    if(hasWin>.5){
      if(innerPane>.5 && thinBar<.5){
        vec2 uWin=vec2((loc.x-0.28)/0.44,(loc.y-0.24)/0.54);
        wallCol=realWindowGlass(vec3(.13,.15,.17),N,T,B,V,uWin,h21(cell+bInt*0.37),2.0,2.0,shadowVis,0.);
      }else{
        vec3 trim=vec3(trimLum,trimLum*0.98,trimLum*0.95);
        vec3 sunT=sunShade(trim,N,false,shadowVis)*1.16;
        vec3 bounceT=trim*daylightGain*1.14+vec3(0.044,0.043,0.040);
        wallCol=nightFront(mix(sunT,bounceT,SHADE_LIFT*sShade*(1.-nightGlow)),trim,spill,0.52);
      }
    }
    fragColor=vec4(skyTint(wallCol),opacity);
    return;
  }

  // Mode 0: Real de-lit photo front wall lit ONCE by real directional sun + cast shadows!
  // A=0 sky cutout, A=128 3D recessed window/door opening cutout, A=255 solid brick/trim.
  vec4 tex=texture(photoAtlas,vUv);
  // A strip beside a photo (seed below 0) has no glass of its own: the opening stays closed there.
  if(tex.a<(vMeta.z<0.?0.28:0.72)&&flushPane<.5) discard;

  vec3 photoRgb=tex.rgb;
  // Keep clean neutral-warm white trim and true brick chroma (no artificial blue tint!)
  float rawL=dot(photoRgb,vec3(.299,.587,.114));
  photoRgb=mix(vec3(rawL),photoRgb,0.88);
  float lum=dot(photoRgb,vec3(.299,.587,.114));
  float maxC=max(max(photoRgb.r,photoRgb.g),photoRgb.b);
  float minC=min(min(photoRgb.r,photoRgb.g),photoRgb.b);
  float sat=(maxC-minC)/max(maxC,0.01);
  // Brick relief ONLY on true midtone warm/brown brick: zero on dark wood/doors/glass, bright white trim, or saturated red shutters!
  float inBrickLum=smoothstep(0.24,0.32,lum)*(1.-smoothstep(0.50,0.58,lum));
  float inBrickSat=smoothstep(0.06,0.12,sat)*(1.-smoothstep(0.32,0.40,sat));
  float notRedPaint=1.-smoothstep(0.11,0.17,photoRgb.r-photoRgb.g);
  float isMasonry=inBrickLum*inBrickSat*notRedPaint*step(photoRgb.b,photoRgb.r+0.02);

  vec3 surfN=N;
  vec3 alb=wallPaint(photoRgb,ndl*shadowVis);
  if(obs>.01 && isMasonry>.05){
    vec2 mUv=wallM/2.6;
    vec4 nrm=texture(detailNrm,vec3(mUv,2.0));
    vec2 nxy=(nrm.xy*2.-1.)*0.09*obs*isMasonry;
    surfN=normalize(mat3(T,B,N)*vec3(nxy,sqrt(max(1.-dot(nxy,nxy),.12))));
  }

  // Calibrated to photo-patches.md (sun with sun, shade with shade): crisp sunlit brick + warm-neutral sky-bounce shade!
  vec3 sunLit=sunShade(alb,surfN,false,shadowVis)*1.22;
  float shadeAmt=1.0-clamp(ndl*shadowVis,0.0,1.0);
  vec3 skyBounce=alb*daylightGain*1.16+vec3(0.048,0.047,0.043);
  vec3 litWall=mix(sunLit,skyBounce,SHADE_LIFT*shadeAmt*(1.-nightGlow));
  // Gentle highlight shoulder above 0.85 keeps cream signs & red "Rode Hoed" lettering crisp without clipping
  vec3 overHi=max(litWall-vec3(0.85),vec3(0.0));
  litWall=min(litWall,vec3(0.85))+overHi/(vec3(1.0)+overHi*2.0);
  if(obs>.01&&sunShadowParams.x>=-0.5&&shadowVis>.05&&isMasonry>.05){
    vec3 H=normalize(viewFront+sunDir);
    float spec=pow(max(dot(surfN,H),0.),18.);
    litWall+=sunColor*spec*0.025*shadowVis*(1.-nightGlow)*obs*isMasonry;
  }
  litWall=nightFront(litWall,alb,spill,0.52);
  fragColor=vec4(skyTint(mix(litWall,paneCol,flushPane*nightGlow)),opacity);
}`;
