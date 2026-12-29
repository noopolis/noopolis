// GLSL3 chunks for per-house measured wall and trim colours in the Detailed look (house-colors.ts).
// Plain strings only: no three.js import.

export const houseColorUniforms = `uniform sampler2D houseWallMap;
uniform sampler2D houseTrimMap;
uniform vec4 houseColorFrame;
uniform float houseColorOn;
vec4 sampleHouseMap(sampler2D mapTex,vec3 N,vec3 p,float inward){
  vec2 uv=(p.xz-N.xz*inward-houseColorFrame.xy)*houseColorFrame.zw;
  if(uv.x<=.0005||uv.x>=.9995||uv.y<=.0005||uv.y>=.9995)return vec4(0.);
  vec4 s=texture(mapTex,uv);
  if(s.a>.5)return s;
  vec2 uv2=(p.xz-N.xz*(inward*.32)-houseColorFrame.xy)*houseColorFrame.zw;
  if(uv2.x<=.0005||uv2.x>=.9995||uv2.y<=.0005||uv2.y>=.9995)return vec4(0.);
  return texture(mapTex,uv2);
}`;

export const houseColorFacadeChunk = `${houseColorUniforms}
vec3 applyHouseWall(vec3 base,vec3 N,vec3 p,float style){
  if(houseColorOn<.5||(style>3.5&&!frontKnown))return base;
  vec4 hw=sampleHouseMap(houseWallMap,N,p,.55);
  houseWallKnown=hw.a>.5||frontKnown;
  return hw.a>.5?hw.rgb:base;
}
vec3 applyHouseTrim(vec3 base,vec3 N,vec3 p,float style){
  if(houseColorOn<.5||style<.5||style>3.5)return base;
  vec4 ht=sampleHouseMap(houseTrimMap,N,p,.55);
  return ht.a>.5?ht.rgb:base;
}`;

// The canal's mirror draws every wall with the plain facade program. HOUSE_MIRROR gives it the houses' measured colours;
// without it the program stays as it is.
export const houseColorMirrorChunk = `
#ifdef HOUSE_MIRROR
bool frontKnown=false,houseWallKnown=false; // The wall colour names both, and the plain program has neither.
${houseColorFacadeChunk}
#define HOUSE_WALL(c) applyHouseWall(c,N,point,style)
#define HOUSE_TRIM(c) applyHouseTrim(c,N,point,style)
#else
#define HOUSE_WALL(c) c
#define HOUSE_TRIM(c) c
#endif
`;

export const houseColorGableChunk = `${houseColorUniforms}
vec3 applyHouseGableWall(vec3 ink,vec3 N,vec3 p,float cover,float traffic,float lamp,float indoor){
  if(houseColorOn<.5||cover>.5||traffic>.5||lamp>.5||indoor>.5||abs(N.y)>.28||p.y<1.8)return ink;
  if(min(ink.r,min(ink.g,ink.b))>.56||max(ink.r,max(ink.g,ink.b))<.15)return ink;
  if(houseColorOn>1.5&&ink.g>ink.r&&ink.g>ink.b&&ink.g<.34&&ink.g-ink.r<.04)return ink; // An iron balcony rail.
  vec4 hw=sampleHouseMap(houseWallMap,N,p,.50);
  return hw.a>.5?hw.rgb:ink;
}`;
