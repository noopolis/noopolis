// GLSL3 shader for the shared ancient wall and floor painting kit (Four Pompeian Styles, mosaics,
// framed frescoes, painted election notices, and scratched graffiti).
// Uses the same sun, shadow, night lamp, indoor room lighting, lodFade, storey cut, and sky haze
// chunks as sceneFragmentShader so painted surfaces blend seamlessly day and night.
import { lightChunk } from "./light-chunks.ts";
import { roomLightChunk } from "./room-light-chunks.ts";
import { eyeDepth, eyeDepthUniform } from "./eye-depth.ts";
import { lodFadeChunk, skyFragmentChunk, skyVertexChunk } from "./shader-chunks.ts";
import { sunFragmentChunk, sunVertexChunk } from "./sun-chunks.ts";

export const paintingFloats = 12;
export const paintingLayout = [
  ["position", 3],
  ["normal", 3],
  ["uv", 2],
  ["paint", 4],
] as const;

/** Packs painting flags into the `paint.y` float: bit0=indoor, bit1=alphaBlend, bit2=graffito, bit3=tiling. */
export function packPaintingMode(indoor: boolean, alphaBlend: boolean, graffito: boolean, tiling: boolean): number {
  return (indoor ? 1 : 0) + (alphaBlend ? 2 : 0) + (graffito ? 4 : 0) + (tiling ? 8 : 0);
}

export const paintingVertexShader = `precision highp float;
in vec3 position;
in vec3 normal;
in vec2 uv;
in vec4 paint;
uniform mat4 projectionMatrix;
${eyeDepthUniform}
uniform mat4 modelMatrix;
out vec3 vPoint;
out vec3 vNormal;
out vec2 vUv;
flat out vec4 vPaint;
${skyVertexChunk(true)}
${sunVertexChunk()}
void main(){
  vec4 world4=modelMatrix*vec4(position,1.);
  vPoint=world4.xyz;
  vNormal=normalize(mat3(modelMatrix)*normal);
  vUv=uv;
  vPaint=paint;
  skyVertex(vPoint);
  sunVertex(vPoint);
  gl_Position=projectionMatrix*world4;
  ${eyeDepth}
}`;

export const paintingFragmentShader = `precision highp float;
precision highp sampler2DArray;
in vec3 vPoint;
in vec3 vNormal;
in vec2 vUv;
flat in vec4 vPaint;
#ifdef STOREY_CUT
uniform float cutHeight;
#endif
uniform vec3 daylightGain;
uniform float nightGlow;
uniform float opacity;
uniform sampler2DArray paintingArt;
uniform float paintingArtReady;
uniform sampler2D paintingText;
uniform float paintingTextReady;
out vec4 fragColor;
${skyFragmentChunk(true)}
${lightChunk(true)}
${sunFragmentChunk()}
${roomLightChunk}
${lodFadeChunk}
void main(){
#ifdef STOREY_CUT
  if(vPoint.y>cutHeight) discard;
#endif
  if(lodHidden()) discard;
  float layer=vPaint.x, mode=vPaint.y, fadeDist=max(vPaint.z,.1), shade=vPaint.w;
  bool indoor=mod(floor(mode),2.)>.5;
  bool graffito=mod(floor(mode/4.),2.)>.5;
  bool tiling=mod(floor(mode/8.),2.)>.5;
  vec2 duv=fwidth(vUv);
  float fp=max(duv.x,duv.y);
  vec4 sampleCol;
  if(layer>=-0.5){
    if(paintingArtReady>.5){
      vec2 uvS=tiling?fract(vUv):clamp(vUv,vec2(.004),vec2(.996));
      float z=floor(layer+.5);
      vec4 crisp=texture(paintingArt,vec3(uvS,z));
      vec4 broad=textureLod(paintingArt,vec3(uvS,z),3.5);
      float farMix=smoothstep(.04*fadeDist,.18*fadeDist,fp);
      sampleCol=vec4(mix(crisp.rgb,broad.rgb,farMix*.75),1.);
    }else{
      sampleCol=vec4(vec3(.84,.77,.65),1.);
    }
  }else{
    if(paintingTextReady<.5) discard;
    sampleCol=texture(paintingText,vUv);
    if(graffito){
      float gFade=1.-smoothstep(.0035,.014,fp);
      sampleCol.a*=gFade;
    }else{
      float nFade=1.-smoothstep(.014,.052,fp);
      float wallTooth=.5+.5*sin(vPoint.x*34.+vPoint.y*21.)*sin(vPoint.z*31.-vPoint.y*27.);
      sampleCol.rgb*=.92+.14*wallTooth;
      sampleCol.a*=mix(.78,1.,wallTooth)*mix(.68,1.,nFade)*(1.-smoothstep(.05,.12,fp));
    }
    if(sampleCol.a<.03) discard;
  }
  vec3 N=normalize(vNormal);
  vec3 albedo=sampleCol.rgb*shade;
  float shadowVis=1.;
  bool room=indoor && roomCount>0;
  vec3 lit=room ? albedo*roomLight(vPoint,N) : sunShade(albedo,N,false,shadowVis);
  if(indoor && !room && nightGlow>0.) lit*=mix(vec3(1.),vec3(.48,.42,.36),clamp(nightGlow,0.,1.));
  if(!room && nightGlow>0.){
    lit+=albedo*(lampLight(lightAt(vPoint))+responseLight(vPoint))*nightGlow;
    if(roomCount>0 && roomLights[0].w>1.5 && layer>=-0.5 && length(vPoint-roomLights[0].xyz)<14.){
      vec3 nightAmb=vec3(.095,.09,.11)*(.55+.25*clamp(N.y,0.,1.));
      lit=mix(lit,albedo*(nightAmb+oilLampPool(vPoint,N)),clamp(nightGlow,0.,1.));
    }
  }
  fragColor=vec4(skyTint(lit),sampleCol.a*opacity);
}`;
