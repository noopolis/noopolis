import { GLSL3, RawShaderMaterial, Vector3, Vector4 } from "three";
import { lodFadeChunk } from "./shader-chunks.ts";
import { linenFrame, type PlacedBed } from "../layout/index.ts";
import { headShade, headShadeChunk } from "./head-shade.ts";

// Work in the room's own coordinates. Derivatives fade the grain and threads before they alias.
// Both variants keep the city's room lamps, window light, depth and dusk.
const relief = `
uniform vec3 flatOrigin,flatSide,flatLength;
uniform vec4 flatEye;
float weave(vec2 p){
  vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float fibre(vec2 p){
  vec2 i=floor(p),u=fract(p);u=u*u*(3.-2.*u);
  return mix(mix(weave(i),weave(i+vec2(1.,0.)),u.x),mix(weave(i+vec2(0.,1.)),weave(i+vec2(1.)),u.x),u.y)-.5;
}
void flatFinish(inout vec3 ink,inout vec3 normal){
  vec3 d=lightPoint-flatOrigin;
  vec3 p=vec3(dot(d,flatSide),d.y*length(flatSide),dot(d,flatLength));
  vec3 n=abs(vec3(dot(normal,normalize(flatSide)),normal.y,dot(normal,normalize(flatLength))));
  vec2 uv=n.y>max(n.x,n.z)?p.xz:vec2(n.x>n.z?p.z:p.x,p.y);
  float footprint=length(fwidth(uv));
#ifdef BED_COTTON
#ifdef HOME_INTERIOR
  float a=1.-smoothstep(.00045,.0019,footprint);
  float nap=fibre(uv*116.)*.022*(1.-smoothstep(.002,.009,footprint))+fibre(uv*36.)*.018;
  float thread=sin(uv.x*1320.+nap*32.)*.55+sin(uv.y*1170.)*.45;
  ink*=1.+nap+a*thread*.025;
  normal=normalize(normal+vec3(nap*.4,0.,thread*.013*a));
#else
  float a=1.-smoothstep(.001,.006,footprint);
  float nap=fibre(uv*210.)*.059 + fibre(uv*53.)*.024;
  float thread=sin(uv.x*1280.)*sin(uv.y*1190.);
  ink*=1.+nap+a*thread*.045;
  normal=normalize(normal+vec3(nap,0.,thread*.024*a));
#endif
#else
  float scale=1.-smoothstep(.012,.065,footprint);
  float noise=fibre(uv*115.);
#ifdef ROOM_WOOD
    float grain=fibre(uv*vec2(3.1,43.));
    float warp=.024*grain+.008*sin(12.*uv.x+uv.y);
    float ring=fibre(vec2(uv.x*6.,(uv.y+warp)*161.));
    float vary=fibre(vec2(floor(uv.x*.82),floor(uv.y*6.)));
    ink*=1.+.105*grain+.051*vary+scale*(.116*ring+.028*noise);
#else
    ink*=1.+scale*(.042*noise+.017*fibre(uv*33.));
#endif
  float enamel=smoothstep(.57,.84,ink.g)*(1.-smoothstep(.03,.16,abs(ink.r-ink.b)));
  float cool=smoothstep(.011,.09,ink.b-ink.r);
  float polished=max(cool,enamel*.32);
  if(polished>.05 && flatEye.w>.5){
    vec3 V=normalize(flatEye.xyz-lightPoint);
    float edge=pow(1.-clamp(dot(normal,V),0.,1.),4.);
#ifdef ROOM_TRIM
    // Polished chrome reflects a dark counter, pale ceiling and a narrow strip of window.
    if(inkBase.b-inkBase.r>.058 && inkBase.b-inkBase.r<.17 && inkBase.r>.55 && inkBase.g>.65){
      vec3 R=reflect(-V,normal);
      float window=1.-smoothstep(.032,.19,abs(dot(R,normalize(flatSide))-.48));
      float sky=smoothstep(-.14,.28,R.y);
      float stripe=1.-smoothstep(.013,.066,abs(dot(R,normalize(flatLength))+.8));
      ink=ink*(.76+.35*sky)+(.53*window+.4*stripe+.21*edge)*vec3(.91,.97,1.);
    }
#endif
    vec3 reflection=vec3(0.);
    for(int i=0;i<4;i++){
      if(i>=roomCount) break;
      vec4 source=roomLights[i];
      vec3 reach=source.xyz-lightPoint;
      float gleam=max(0.,dot(normal,normalize(V+normalize(reach))));
      vec3 light=source.w<0. ? outdoorLight() : vec3(.92,.73,.53);
      reflection+=light*pow(gleam,mix(18.,76.,cool))/(1.+dot(reach,reach));
    }
    ink+=polished*(.36*reflection+edge*vec3(.09,.11,.14));
  }
#endif
}`;

export function flatMaterial(base: RawShaderMaterial, bed: PlacedBed, cotton: boolean, trim = false): RawShaderMaterial {
  const { origin, unit, heading } = linenFrame(bed), c = Math.cos(heading) / unit, s = Math.sin(heading) / unit;
  const material = new RawShaderMaterial({
    glslVersion: GLSL3, side: base.side, depthFunc: base.depthFunc, blending: base.blending,
    defines: { ...base.defines, ...(cotton && { BED_COTTON: 1 }), ...(trim && { ROOM_TRIM: 1 }) },
    uniforms: { ...base.uniforms, ...(cotton && headShade), flatEye: base.uniforms["skyEye"] ?? { value: new Vector4(0, 0, 0, 0) },
      flatOrigin: { value: new Vector3(...origin) }, flatSide: { value: new Vector3(-s, 0, c) },
      flatLength: { value: new Vector3(-c, 0, -s) } },
    vertexShader: cotton || trim ? base.vertexShader.replace("coverage=particleAlpha;", "smoothLit=1.; smoothNormal=mat3(modelMatrix)*normal; coverage=particleAlpha;") : base.vertexShader,
    fragmentShader: base.fragmentShader.replace("void main(){", relief + (cotton ? headShadeChunk : "") + "\nvoid main(){")
      .replace("  bool room=indoorLit", `  flatFinish(ink,N);${cotton ? " ink*=headShadow(lightPoint,N);" : ""}\n  bool room=indoorLit`),
  });
  Object.assign(material.defaultAttributeValues, { particleAlpha: [1] });
  return material;
}


// The background remains visible through the falling water. Reflect a thin line of light on
// the rim, without opaque shadows or a second bright cylinder running down the middle.
export function waterMaterial(base: RawShaderMaterial): RawShaderMaterial {
  return new RawShaderMaterial({
    glslVersion: GLSL3, defines: base.defines, uniforms: base.uniforms,
    vertexShader: base.vertexShader, transparent: true, depthWrite: false, depthFunc: base.depthFunc,
    fragmentShader: `precision highp float;
in vec3 lightPoint, smoothNormal;
uniform vec4 flatEye;
out vec4 fragColor;
${lodFadeChunk}
      void main(){
        if(lodHidden()) discard;
  vec3 V=flatEye.w>.5 ? normalize(flatEye.xyz-lightPoint) : normalize(vec3(1.,.55,1.));
  vec3 N=normalize(smoothNormal);
  float edge=pow(1.-clamp(abs(dot(N,V)),0.,1.),1.8);
  vec3 side=normalize(vec3(V.z,0.,-V.x)+vec3(.00001,0.,0.));
  float glint=1.-smoothstep(.015,.21,abs(dot(N,side)-.62));
  float alpha=.075+.61*edge+.51*glint;
  fragColor=vec4(mix(vec3(.79,.91,.96),vec3(1.),glint),clamp(alpha,.075,.82));
}`,
  });
}
