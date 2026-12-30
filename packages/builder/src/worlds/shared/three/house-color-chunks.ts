// GLSL3 chunks for per-house measured wall and trim colours in the Detailed look (house-colors.ts).
// Plain strings only: no three.js import.

export const houseColorUniforms = `uniform sampler2D houseWallMap;
uniform sampler2D houseTrimMap;
uniform vec4 houseColorFrame;
uniform float houseColorOn;
// A square map holds the colours themselves, one with more rows their numbers (house-ink.ts).
vec4 houseInkAt(sampler2D mapTex,vec2 uv){
  ivec2 size=textureSize(mapTex,0);
  if(size.x==size.y)return texture(mapTex,uv);
  ivec2 parts=ivec2(texelFetch(mapTex,ivec2(uv*float(size.x)),0).rg*255.+.5);
  int ink=(parts.x+parts.y*256)*2;
  if(ink==0)return vec4(0.);
  ivec2 at=ivec2(ink%size.x,size.x+ink/size.x);
  return vec4(texelFetch(mapTex,at,0).rg,texelFetch(mapTex,at+ivec2(1,0),0).r,1.);
}
vec4 sampleHouseMap(sampler2D mapTex,vec3 N,vec3 p,float inward){
  vec2 uv=(p.xz-N.xz*inward-houseColorFrame.xy)*houseColorFrame.zw;
  if(uv.x<=.0005||uv.x>=.9995||uv.y<=.0005||uv.y>=.9995)return vec4(0.);
  vec4 s=houseInkAt(mapTex,uv);
  if(s.a>.5)return s;
  vec2 uv2=(p.xz-N.xz*(inward*.32)-houseColorFrame.xy)*houseColorFrame.zw;
  if(uv2.x<=.0005||uv2.x>=.9995||uv2.y<=.0005||uv2.y>=.9995)return vec4(0.);
  return houseInkAt(mapTex,uv2);
}`;

/** The red bricks of the palette as our photos of Amsterdam walls have them: in the sun red is at most half as much again as
 *  green, and nearer to it in the shade. */
const dutchRed = `vec3 dutchRed(vec3 ink){
  float red=smoothstep(1.25,1.6,ink.r/max(ink.g,.001));
  return mix(ink,mix(vec3(dot(ink,vec3(.299,.587,.114))),ink,.4)*vec3(1.,1.,.93),red);
}`;

/** `fronts`: the wall also knows the fronts a photo has shown (front-kind-chunks.ts). */
const facadeColours = (fronts: boolean): string => `${houseColorUniforms}
${dutchRed}
vec3 houseWallSeen=vec3(.8);
vec3 applyHouseWall(vec3 base,vec3 N,vec3 p,float style){
  // Berlin's table (2) holds churches, works and glass fronts too; elsewhere they keep the colour of the look.
  if(houseColorOn<.5||(style>3.5&&houseColorOn<1.5${fronts ? "&&!frontKnown" : ""}))return base;
  vec4 hw=sampleHouseMap(houseWallMap,N,p,.55);
${fronts ? `  // Berlin's table holds every house: a corner too thin for the map is still of the plaster beside it.
  houseWallKnown=hw.a>.5||frontKnown||houseColorOn>1.5;
` : ""}  houseWallSeen=hw.a>.5?hw.rgb:houseColorOn<1.5?dutchRed(base):base;
  return houseWallSeen;
}
vec3 applyHouseTrim(vec3 base,vec3 N,vec3 p,float style){
  if(houseColorOn<.5||style<.5||style>3.5)return base;
  if(houseColorOn>1.5)return min(houseWallSeen*1.08,vec3(1.)); // Berlin's frames are plaster as the wall is, a little lighter.
  vec4 ht=sampleHouseMap(houseTrimMap,N,p,.55);
  return ht.a>.5?ht.rgb:base;
}`;
export const houseColorFacadeChunk = facadeColours(true);

// The canal's mirror draws every wall with the plain facade program. HOUSE_MIRROR gives it the houses' measured colours;
// without it the program stays as it is.
export const houseColorMirrorChunk = `
#ifdef HOUSE_MIRROR
${facadeColours(false)}
#define HOUSE_WALL(c) applyHouseWall(c,N,point,style)
#define HOUSE_TRIM(c) applyHouseTrim(c,N,point,style)
#else
#define HOUSE_WALL(c) c
#define HOUSE_TRIM(c) c
#endif
`;

// Needs roofHash and roofNoise (roof-cover-chunks.ts).
export const houseColorGableChunk = `${houseColorUniforms}
// A plain upright face of brick (a house wall over its neighbour, a tram ramp, a parapet): courses near the eye, and at
// any distance the stains and the damp foot that keep it from being one flat colour.
vec3 plainBrick(vec3 ink,vec3 N,vec3 p,float footprint){
  // Along the wall by the axis it lies closest to: a normal from derivatives trembles too much to turn p with.
  vec2 q=vec2(abs(N.x)>abs(N.z)*1.07?p.z:p.x,p.y),cell=vec2(q.x/.082,q.y/.031);
  float row=floor(cell.y);
  cell.x+=.5*mod(row,2.);
  vec2 f=fract(cell);
  float near=1.-smoothstep(.35,.95,footprint/.031);
  float joint=smoothstep(0.,.08,f.x)*(1.-smoothstep(.92,1.,f.x))*smoothstep(0.,.16,f.y)*(1.-smoothstep(.84,1.,f.y));
  vec3 fired=ink*mix(vec3(.80,.78,.77),vec3(1.20,1.15,1.12),roofHash(vec2(floor(cell.x),row)));
  vec3 wall=mix(ink,mix(mix(ink*.82,vec3(.47,.45,.41),.4),fired,joint),near);
  float stain=roofNoise(q*vec2(.16,.5)+9.2)*.35+roofNoise(q*vec2(.55,.9)+3.7)*.4+roofNoise(q*vec2(2.1,.7))*.25;
  return wall*(.74+.52*stain)*mix(.78,1.,smoothstep(-.02,.24+.3*stain,p.y));
}
vec3 applyHouseGableWall(vec3 ink,vec3 N,vec3 p,float cover,float traffic,float lamp,float indoor){
  float footprint=length(fwidth(p));
  if(houseColorOn<.5||cover>.5||traffic>.5||lamp>.5||indoor>.5||abs(N.y)>.28)return ink;
  // Fired red paint of a model: less red than it was mixed, as the brick in our street photos. Amsterdam only (1), not Berlin (2).
  bool dutch=houseColorOn<1.5,fired=dutch&&ink.r>.34&&ink.r-ink.g>.06&&ink.g>ink.r*.38&&ink.g<ink.r*.70&&ink.b>ink.g*.74;
  vec3 plain=fired?plainBrick(mix(vec3(dot(ink,vec3(.3,.59,.11))),ink,.45)*.88,N,p,footprint):ink;
  if(!dutch&&abs(N.y)>.08)return ink; // Berlin's churches are in the table: their steep spires and domes are roofs, no walls.
  if(p.y<1.8)return plain;
  if(min(ink.r,min(ink.g,ink.b))>.56||max(ink.r,max(ink.g,ink.b))<.15)return plain;
  if(!dutch&&ink.g>ink.r&&ink.g>ink.b&&ink.g<.34&&ink.g-ink.r<.04)return ink; // An iron balcony rail.
  if(!dutch&&ink.r>.4&&ink.g<ink.r*.42&&ink.b<ink.g)return ink; // A red parapet.
  vec4 hw=sampleHouseMap(houseWallMap,N,p,.50);
  if(!dutch&&hw.a<.5)hw=sampleHouseMap(houseWallMap,N,p,.95); // A balcony that swings far out.
  if(hw.a<.5)return plain;
  return dutch?plainBrick(hw.rgb,N,p,footprint):hw.rgb;
}`;
