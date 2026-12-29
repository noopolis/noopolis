import { Vector4, type RawShaderMaterial } from "three";
import { homeLight, type FlatLight } from "./flat-light.ts";
import type { Plan } from "./flat-plan.ts";

export const boardWidth = .104, tileWidth = .18;

// Replace the distant floor's broad strokes in the close material, including the raised joint strips.
// Distances here are in metres, independent of the width and direction of the bed.
const surfaces = `
uniform vec4 tiledRooms[4];
uniform int baths;
uniform sampler2D homeShade;
float joint(vec2 q,vec2 size,float width){
  vec2 edge=abs(fract(q/size+.5)-.5)*size;
  vec2 pixel=max(fwidth(q),vec2(.0001));
  vec2 a=clamp((width+pixel*.5-edge)/pixel,0.,1.)*min(vec2(1.),2.*width/pixel);
  return max(a.x,a.y);
}
vec3 parquet(vec2 uv){
  float row=floor(uv.y/${boardWidth});
  uv.x+=.394*mod(row,3.);
  vec2 size=vec2(1.182,${boardWidth});
  float r=weave(floor(uv/size));
  float drift=fibre(uv*vec2(1.1,14.));
  float line=uv.y+r+.008*drift+.002*sin(uv.x*9.+r*34.);
  float grain=fibre(vec2(uv.x*3.,line*86.));
  float fine=fibre(vec2(uv.x*7.,line*325.))*(1.-smoothstep(.002,.012,fwidth(uv.y)));
  vec3 oak=mix(vec3(.55,.36,.225),vec3(.792,.589,.395),.22+.61*r);
  return oak*(1.+.097*grain+.119*fine+.058*drift-.32*joint(uv,size,.00085));
}
vec3 ceramic(vec2 q,vec3 normal,bool floorTile){
  vec2 size=vec2(${tileWidth});
  float seed=weave(floor(q/size));
  vec3 tile=floorTile?vec3(.803,.777,.71):vec3(.84,.868,.826);
  float edge=joint(q,size,.0012);
  vec3 V=normalize(flatEye.xyz-lightPoint);
  vec3 R=reflect(-V,normal);
  float flash=pow(max(0.,dot(R,normalize(vec3(.25,.68,.67)))),16.);
  float glaze=pow(1.-clamp(dot(V,normal),0.,1.),4.);
  return tile*(.97+.052*seed-.26*edge)+(.134*flash+.118*glaze)*(1.-edge)*flatEye.w;
}
void roomSurface(inout vec3 ink,vec3 N){
  vec3 p=homePoint(lightPoint);
  bool floorTile=p.y>-.047 && p.y<-.002 && N.y>.77;
  if(floorTile){
    bool wet=false;
    for(int i=0;i<4;i++){
      vec4 b=tiledRooms[i];
      if(p.x>b.x && p.x<b.y && p.z>b.z && p.z<b.w) wet=true;
    }
    ink=wet?ceramic(p.xz,N,true):parquet(p.xz);
    ink*=texture(homeShade,(p.xz-homeBounds.xy)*homeBounds.zw).r;
    return;
  }
  if(distance(inkBase,vec3(.784,.843,.808))<.007){
    vec2 side=abs(homeXZ(N.xz));
    ink=ceramic(vec2(side.x>side.y?p.z:p.x,p.y-.9),N,false);
    return;
  }
  if(abs(N.y)<.2 && distance(inkBase,vec3(.941,.906,.839))<.009){
    vec2 side=homeXZ(N.xz);
    vec2 uv=vec2(dot(vec2(-side.y,side.x),p.xz),p.y);
    ink=inkBase*(1.+.033*fibre(uv*66.)+.032*fibre(uv*3.));
    for(int i=0;i<4;i++){
      if(i>=baths) break;
      vec4 b=tiledRooms[i];
      if(p.x>b.x-.10 && p.x<b.y+.10 && p.z>b.z-.10 && p.z<b.w+.10 && p.y<1.98){
        ink=ceramic(uv,N,false);
        if(p.y>1.79) ink*=vec3(.60,.76,.76);
      }
    }
    ink*=.77+.23*smoothstep(0.,.39,p.y);
  }
}`;

export function finishRoom(material: RawShaderMaterial, plan: Plan, light: FlatLight, floor: boolean): void {
  Object.assign(material.uniforms, light.uniforms);
  const baths = plan.zones.filter(z => z.wet);
  const wet = [...baths, ...plan.zones.filter(z => z.kitchen && !z.wet)];
  material.uniforms["baths"] = { value: baths.length };
  material.uniforms["tiledRooms"] = {
    value: Array.from({ length: 4 }, (_, i) => wet[i] ? new Vector4().fromArray(wet[i]!.box) : new Vector4()),
  };
  material.fragmentShader = material.fragmentShader
    .replace("void main(){", homeLight + (floor ? surfaces : "") + "\nvoid main(){")
    .replace("  bool room=indoorLit>0.5 && sunReceive>0.5 && roomCount>0;",
      (floor ? "  roomSurface(ink,N);\n" : "") + "  bool room=indoorLit>0.5 && sunReceive>0.5;")
    .replace("ink*roomLight(lightPoint,N)", "ink*homeLightAt(lightPoint,N)")
    .replace("roomLight(lightPoint,V)*.22", "vec3(.09,.084,.076)");
}

export function lightResident(material: RawShaderMaterial): void {
  if (!material.uniforms["homeField"]) return;
  material.fragmentShader = material.fragmentShader.replace("vec3 cityLight(vec3 ink,vec3 N,vec2 room){", homeLight + `
vec3 cityLight(vec3 ink,vec3 N,vec2 room){
  if(room.x>.5){
    vec3 fill=homeLightAt(skyWorld,N);
    float face=max(0.,dot(N,normalize(towardEye(skyWorld))));
    float day=1.-clamp(nightGlow,0.,1.);
    vec3 bounce=vec3(.23,.222,.21)*(.45+.55*face)*day;
    return skyTint(ink*(fill+bounce)+ink*.033*pow(1.-face,3.));
  }`);
}
