// GLSL3 chunks for directional sunlight, view-fitted shadow maps, elevation-driven colour grading and water sun
// reflections, shared by the scene, facade and ground shaders. Plain strings: no three.js import.
import { EVENING_SHADE } from "../layout/index.ts";

export function sunVertexChunk(): string {
  return `uniform highp mat4 sunLightMatrix;
out highp vec4 sunShadowCoord;
void sunVertex(vec3 worldPos){
  sunShadowCoord=sunLightMatrix*vec4(worldPos,1.0);
}`;
}

// sunShadowParams: x = mode (-1 legacy daylightGain, 0 sun active without shadow map, 1 sun + shadow map),
//                  y = 1 / shadowMapSize, z = pcfMode (0 single tap, 1 4-tap rotated PCF), w = depth bias.
// sunGrade: x = shadowStrength (0..1), y = golden (0..1), z = blueHour (0..1), w = exposure.
export function sunFragmentChunk(): string {
  return `uniform highp sampler2D sunShadowMap;
uniform highp vec4 sunShadowParams;
uniform highp vec3 sunDir;
uniform vec3 sunColor;
uniform vec3 sunAmbient;
uniform vec4 sunGrade;
uniform vec3 sunSkyTint;
uniform vec4 sunCinematic;
uniform vec4 sunEvening;
uniform highp vec3 moonDir;
uniform vec3 moonColor;
uniform float moonShadowStrength;
in highp vec4 sunShadowCoord;

// A shader that lights a curved surface by smooth normals raises the bias, so the surface does not shadow itself in
// bands, and softens what falls on it, so the shadow map's texels do not show as steps on a close-up body.
float sunBiasScale=1.0;
float sunShadowSoft=0.0;
bool sunSmoothGround=false;
float sunShadowAt(float ndl){
  if(sunShadowParams.x<0.5)return 1.0;
  highp vec3 sc=sunShadowCoord.xyz*0.5+0.5;
  if(sc.x<=0.002||sc.x>=0.998||sc.y<=0.002||sc.y>=0.998||sc.z<=0.0||sc.z>=1.0)return 1.0;
  highp float bias=sunShadowParams.w*sunBiasScale*(0.45+1.4*(1.0-clamp(ndl,0.0,1.0)));
  highp float ref=sc.z-bias;
  if(sunShadowParams.z<0.5){
    return mix(ref>texture(sunShadowMap,sc.xy).r?0.0:1.0,1.0,sunShadowSoft);
  }
  if(sunSmoothGround||sunCinematic.x>0.5){
    // Integrate a quadratic tent across three texels per axis. The weights move continuously
    // through the texel centres, instead of moving a hard shadow in steps of a whole texel.
    vec2 uv=sc.xy/sunShadowParams.y;
    ivec2 centre=ivec2(floor(uv));
    ivec2 maxTex=textureSize(sunShadowMap,0)-ivec2(1);
    vec2 f=fract(uv);
    vec2 left=.5*(1.-f)*(1.-f), right=.5*f*f;
    vec3 wx=vec3(left.x,1.-left.x-right.x,right.x);
    vec3 wy=vec3(left.y,1.-left.y-right.y,right.y);
    float sum=0.;
    for(int j=0;j<3;j++)for(int i=0;i<3;i++){
      ivec2 coord=clamp(centre+ivec2(i-1,j-1),ivec2(0),maxTex);
      float depth=texelFetch(sunShadowMap,coord,0).r;
      sum+=wx[i]*wy[j]*step(ref,depth);
    }
    return mix(sum,1.0,sunShadowSoft);
  }
  if(sunCinematic.y>0.){
    // Bilinear PCF keeps live shadow edges continuous at the same four reads.
    // The guard band above leaves at least two texels on every side.
    vec2 uv=sc.xy/sunShadowParams.y-.5, f=fract(uv);
    ivec2 base=ivec2(floor(uv));
    vec4 lit=step(vec4(ref),vec4(texelFetch(sunShadowMap,base,0).r,
      texelFetch(sunShadowMap,base+ivec2(1,0),0).r,texelFetch(sunShadowMap,base+ivec2(0,1),0).r,
      texelFetch(sunShadowMap,base+ivec2(1,1),0).r));
    vec2 rows=mix(lit.xz,lit.yw,f.x);
    return mix(mix(rows.x,rows.y,f.y),1.,sunShadowSoft);
  }
  highp float t=sunShadowParams.y*1.25;
  float vis=0.0;
  vis+=ref>texture(sunShadowMap,sc.xy+vec2(-0.707*t,-0.707*t)).r?0.0:0.25;
  vis+=ref>texture(sunShadowMap,sc.xy+vec2( 0.707*t,-0.354*t)).r?0.0:0.25;
  vis+=ref>texture(sunShadowMap,sc.xy+vec2(-0.354*t, 0.707*t)).r?0.0:0.25;
  vis+=ref>texture(sunShadowMap,sc.xy+vec2( 0.707*t, 0.707*t)).r?0.0:0.25;
  return mix(vis,1.0,sunShadowSoft);
}

vec3 softHighlights(vec3 c){
  // Soft highlight compression above 0.92 keeps sunlit brick and stone rich instead of clipping flat.
  vec3 over=max(c-vec3(0.92),vec3(0.0));
  return min(c,vec3(0.92))+over/(vec3(1.0)+over*1.4);
}

vec3 sunToneGrade(vec3 c){
  // Subtle elevation-driven colour grading: warm golden highlights, cool blue-hour shadows, gentle shoulder rolloff.
  float lum=dot(c,vec3(0.299,0.587,0.114));
  vec3 warm=vec3(1.045,0.995,0.935);
  vec3 cool=vec3(0.93,0.97,1.07);
  c*=mix(vec3(1.0),warm,sunGrade.y*smoothstep(0.18,0.85,lum));
  c*=mix(vec3(1.0),cool,sunGrade.z*(1.0-smoothstep(0.15,0.75,lum)));
  if(sunCinematic.x>0.5){
    // Hue-preserving luminance shoulder: keeps bright sunlit roofs and towers detailed without clipping flat.
    float l=max(dot(c,vec3(0.2126,0.7152,0.0722)),1e-4);
    float knee=sunCinematic.z;
    if(l>knee){
      float over=l-knee;
      float head=max(1.0-knee,0.05);
      float lNew=knee+head*(over/(over+head*1.18));
      c*=lNew/l;
    }
    float mx=max(c.r,max(c.g,c.b));
    if(mx>0.94){
      float l2=dot(c,vec3(0.2126,0.7152,0.0722));
      float d=clamp((mx-0.94)/0.32,0.0,0.45);
      c=mix(c,vec3(min(l2,0.985)),d);
      mx=max(c.r,max(c.g,c.b));
      if(mx>0.988)c*=0.988/mx;
    }
    return c;
  }
  return softHighlights(c);
}

vec3 sunShadeWithN(vec3 base,float ndl,float shadowVis,vec3 N){
  if(sunShadowParams.x<-0.5)return base*daylightGain;
  float litMask=mix(1.0,shadowVis,sunGrade.x);
  float mndl=max(dot(N,moonDir),0.0);
  float moonLit=moonColor.r+moonColor.g+moonColor.b;
  float moonMask=moonLit>0.0001?mix(1.0,0.78, moonShadowStrength*(1.0-mndl)):1.0;
  vec3 amb=sunAmbient;
  if(sunCinematic.w>0.){
    // Detailed daylight camera white balance: visible sky from above, warm street/ground bounce from below.
    float dayShade=sunCinematic.w;
    float hemi=clamp(N.y*0.5+0.5,0.0,1.0);
    float wallMask=1.0-abs(N.y);
    float antiSun=clamp(0.5-0.5*dot(N,sunDir),0.0,1.0);
    vec3 bounceLo=mix(vec3(0.93,0.93,0.93),vec3(0.96,0.93,0.89),sunGrade.x);
    vec3 zenithHi=mix(vec3(1.01,1.01,1.01),vec3(1.02,1.02,1.05),sunGrade.x);
    vec3 skyFill=mix(bounceLo,zenithHi,hemi);
    float sideSculpt=mix(1.0,0.91+0.14*antiSun,wallMask);
    vec3 bounce=mix(vec3(1.0),vec3(1.02,1.00,0.97),wallMask*(1.0-litMask)*sunGrade.x);
    amb*=mix(vec3(1.0),skyFill*sideSculpt*bounce,dayShade);
  }else if(sunCinematic.y>0.){
    // Daytime sky-zenith vs warm ground-bounce hemisphere + subtle cross-axis wall sculpting in shadow.
    float dayMix=sunCinematic.y*sunGrade.x;
    float hemi=clamp(N.y*0.5+0.5,0.0,1.0);
    vec3 skyFill=mix(vec3(0.83,0.78,0.73),vec3(0.96,1.03,1.14),hemi);
    // Live daylight keeps the palette's own sky on level surfaces and only the hue of the bounce on walls, so grey stays grey.
    vec3 liveFill=skyFill/vec3(0.96,1.03,1.14);
    skyFill=mix(liveFill/dot(liveFill,vec3(0.2126,0.7152,0.0722)),skyFill,sunCinematic.x);
    // Perpendicular walls in shadow get gentle sky-wrap separation from the anti-sun sky dome.
    float antiSun=clamp(0.5-0.5*dot(N,sunDir),0.0,1.0);
    float wallMask=1.0-abs(N.y);
    float sideSculpt=mix(1.0,mix(0.95,0.88,sunCinematic.x)+0.18*antiSun,wallMask);
    // Subtle warm ground bounce on sun-facing shadowed walls keeps deep shadows luminous, not muddy.
    vec3 bounce=mix(vec3(1.0),vec3(1.05,1.01,0.95),wallMask*(1.0-antiSun)*(1.0-litMask)*0.45);
    amb*=mix(vec3(1.0),skyFill*sideSculpt*bounce,dayMix);
  }
  if(sunEvening.w>0.){
    // Open shade in the evening: a floor sees the cool sky overhead. The sun's side keeps the sky it had until it sets.
    float open=1.0-smoothstep(0.0,0.35,ndl*litMask)*sunGrade.x;
    amb*=mix(sunEvening.xyz,mix(vec3(1.0),vec3(${EVENING_SHADE.floorTint.join(",")}),clamp(N.y,0.0,1.0)*sunEvening.w),open);
  }
  vec3 light=amb+sunColor*(ndl*litMask)+moonColor*mndl*moonMask;
  return sunToneGrade(base*light*sunGrade.w);
}

vec3 sunShadeWith(vec3 base,float ndl,float shadowVis){
  return sunShadeWithN(base,ndl,shadowVis,vec3(0.,1.,0.));
}

vec3 sunShade(vec3 base,vec3 normal,bool isGround,out float shadowVis){
  shadowVis=1.0;
  if(sunShadowParams.x<-0.5)return base*daylightGain;
  float ndl=isGround?clamp(sunDir.y*2.1+0.30,0.0,1.0):max(dot(normal,sunDir),0.0);
  if(ndl>0.001&&sunGrade.x>0.001){
    shadowVis=sunShadowAt(ndl);
  }else if(ndl<=0.001){
    shadowVis=0.0;
  }
  vec3 N=isGround?vec3(0.,1.,0.):normal;
  return sunShadeWithN(base,ndl,shadowVis,N);
}

vec3 waterSunReflection(vec3 baseLit,float waveDx,float waveDz,vec2 away,float tilt,float shadowVis){
  if(sunShadowParams.x<-0.5)return baseLit;
  vec3 V=normalize(vec3(-away.x*cos(tilt),sin(tilt),-away.y*cos(tilt)));
  vec3 Nw=normalize(vec3(waveDx*0.24,1.0,waveDz*0.24));
  float ndv=max(dot(Nw,V),0.0);
  float fresnel=pow(1.0-ndv,3.0);
  // The sky the water mirrors is laid on by waterMirror (water-chunks.ts); golden and blue hours warm or cool it a little more.
  vec3 reflectedSky=mix(sunSkyTint,sunAmbient,0.35);
  vec3 outCol=mix(baseLit,reflectedSky,fresnel*(0.06+0.18*sunGrade.y+0.14*sunGrade.z));
  // Low-sun specular glitter path across rippled water, masked by building shadows on the water.
  if(sunDir.y>0.005&&sunGrade.x>0.005){
    vec3 H=normalize(V+sunDir);
    float ndh=max(dot(Nw,H),0.0);
    float lowBoost=1.0+1.8*sunGrade.y;
    float sheen=pow(ndh,10.0)*0.42+pow(ndh,42.0)*0.65;
    float litWater=mix(0.14,shadowVis,sunGrade.x);
    outCol+=sunColor*sheen*lowBoost*litWater*(0.52+0.48*fresnel);
  }
  return sunToneGrade(outCol);
}`;
}
