import { GLSL3, RawShaderMaterial, Vector3 } from "three";
import { linenFrame, type PlacedBed } from "../layout/index.ts";

// Work in the room's own coordinates. Derivatives fade the grain and threads before they alias.
// Both variants keep the city's room lamps, window light, depth and dusk.
const relief = `
uniform vec3 flatOrigin,flatSide,flatLength;
float fibre(vec2 p){
  vec2 i=floor(p),u=fract(p);u=u*u*(3.-2.*u);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),u.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.)),u.x),u.y)-.5;
}
void flatFinish(inout vec3 ink,inout vec3 normal){
  vec3 d=lightPoint-flatOrigin;
  vec3 p=vec3(dot(d,flatSide),d.y*length(flatSide),dot(d,flatLength));
  vec3 n=abs(vec3(dot(normal,normalize(flatSide)),normal.y,dot(normal,normalize(flatLength))));
  vec2 uv=n.y>max(n.x,n.z)?p.xz:vec2(n.x>n.z?p.z:p.x,p.y);
  float footprint=length(fwidth(uv));
#ifdef BED_COTTON
  float a=1.-smoothstep(.001,.006,footprint);
  float nap=fibre(uv*210.)*.059 + fibre(uv*53.)*.024;
  float thread=sin(uv.x*1280.)*sin(uv.y*1190.);
  ink*=1.+nap+a*thread*.045;
  normal=normalize(normal+vec3(nap,0.,thread*.024*a));
#else
  float scale=1.-smoothstep(.012,.065,footprint);
  float noise=fibre(uv*115.);
  float grain=fibre(uv*vec2(3.1,43.));
  bool timber=ink.r-ink.b>.09&&ink.r-ink.g>.032;
  if(timber){
    float warp=.024*grain+.008*sin(12.*uv.x+uv.y);
    float ring=fibre(vec2(uv.x*6.,(uv.y+warp)*161.));
    float vary=fibre(vec2(floor(uv.x*.82),floor(uv.y*6.)));
    ink*=1.+.105*grain+.051*vary+scale*(.116*ring+.028*noise);
  }else{
    ink*=1.+scale*(.042*noise+.017*fibre(uv*33.));
  }
  float enamel=smoothstep(.57,.84,ink.g)*(1.-smoothstep(.03,.16,abs(ink.r-ink.b)));
  float sheen=pow(max(0.,dot(normal,normalize(vec3(.48,.79,.38)))),18.);
  ink+=enamel*sheen*.047;
#endif
}`;

export function flatMaterial(base: RawShaderMaterial, bed: PlacedBed, cotton: boolean): RawShaderMaterial {
  const { origin, unit, heading } = linenFrame(bed), c = Math.cos(heading) / unit, s = Math.sin(heading) / unit;
  const material = new RawShaderMaterial({
    glslVersion: GLSL3, side: base.side, depthFunc: base.depthFunc, blending: base.blending,
    defines: { ...base.defines, ...(cotton && { BED_COTTON: 1 }) },
    uniforms: { ...base.uniforms, flatOrigin: { value: new Vector3(...origin) }, flatSide: { value: new Vector3(-s, 0, c) },
      flatLength: { value: new Vector3(-c, 0, -s) } },
    vertexShader: cotton ? base.vertexShader.replace("coverage=particleAlpha;", "smoothLit=1.; smoothNormal=mat3(modelMatrix)*normal; coverage=particleAlpha;") : base.vertexShader,
    fragmentShader: base.fragmentShader.replace("void main(){", relief + "\nvoid main(){")
      .replace("  bool room=indoorLit", "  flatFinish(ink,N);\n  bool room=indoorLit"),
  });
  Object.assign(material.defaultAttributeValues, { particleAlpha: [1] });
  return material;
}
