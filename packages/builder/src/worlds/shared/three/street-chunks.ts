// Material coordinates are in city units (2.4 metres). Sample continuous coordinates so the
// mip level follows the surface even across a mortar joint or the repeat of the tile.
export const streetUniforms = `
uniform bool streetFinish;
uniform bool dutchBrick;
uniform sampler2D streetTile;
`;

export const masonryChunk = `
vec3 masonry(vec3 paint,vec2 p,vec2 footprint,float seed,bool stucco){
  float nearWall=1.-smoothstep(.05,.2,max(footprint.x,footprint.y));
  vec2 origin=fract(seed*vec2(.31,.53));
  vec4 surface=texture(streetTile,p/vec2(.80,.96)+vec2(origin.x,0.));
  float stain=texture(streetTile,p*vec2(.48,.16)+origin).g;
  float damp=1.-smoothstep(0.,.16+.68*stain,p.y);
  float weather=1.+.21*(stain-.5)-.28*damp;
  // Only Dutch brick includes black paint. Elsewhere pick out fired reds, leaving
  // stucco fronts and pale stone with just dirt and fine grain.
  float redClay=smoothstep(.10,.18,paint.r-paint.g)*(1.-smoothstep(.50,.62,paint.g));
  float brick=stucco?0.:dutchBrick?1.-smoothstep(.245,.31,paint.g):redClay;
  float bond=1.-smoothstep(.012,.049,max(footprint.y,footprint.x*.4));
  vec3 clay=paint*(1.+(surface.b-.5)*vec3(.69,.58,.52));
  vec3 lime=paint*.75+vec3(.26,.23,.19)*shade;
  vec3 face=mix(clay,lime,surface.a);
  vec3 worn=mix(paint,face,bond*brick)*(weather+.14*(surface.r-.5));
  return mix(paint,worn,nearWall);
}`;

export const pavingChunk = (detailed = false): string => `
vec3 paving(vec3 paint,vec2 u,vec2 p,float px,float n){
  vec4 grit=texture(streetTile,p*.56);
  float aggregate=grit.r-.5;
  float wear=texture(streetTile,p*.163).g;
  float mottling=.21*(grit.g-.5)+.19*(wear-.5)+.24*aggregate;
  float close=sharp(.16,px);
  if(code>7.5&&(code<8.5||(!dutchBrick&&code<9.5))){
    // Worn tar with rough-edged repairs and an exposed aggregate underneath.
    float repair=smoothstep(.57,.62,wear+.13*(n-.5)+.09*(grit.g-.5));
    return paint*(1.+close*(mottling+.22*aggregate-.22*repair+.045));
  }
  if(code>16.5){
    float polish=.5+.5*abs(dot(grain,viewAway));
    return paint*mix(1.,.72+.43*polish+.08*mottling,close);
  }
  bool cycle=code>8.5&&code<9.5,clinker=code>6.5&&code<7.5;
  bool ams=${detailed ? "dutchBrick" : "false"};
  float width=cycle?(ams?.0417:.058):clinker?(ams?.0417:.075):(ams?.055:.11);
  vec3 block=cycle?bond(u,width,2.):clinker?herring(vec2(u.x+u.y,u.y-u.x)*.7071,width):bond(u,width,1.25);
  if(code>9.5){
    width=code<10.5?(ams?.125:.15):code<12.5?.40:.25;
    vec2 grid=u/width,edge=abs(fract(grid)-.5);
    bool kerb=code>10.5&&code<12.5;
    block=vec3(floor(grid.x),kerb?0.:floor(grid.y),(.5-(kerb?edge.x:max(edge.x,edge.y)))*width);
  }
  float visible=sharp(width*.81,px);
  float firing=textureLod(streetTile,(floor(block.xy*2.)+.5)/256.,0.).r-.5;
  float d=block.z+(ams?.0012:.002)*(grit.g-.5)+(ams?.001:.0015)*aggregate;
  // Preserve the joint at a shallow viewing angle, before the whole pattern fades.
  float gap=ams?clamp(.055*width,.0016,.0045):clamp(.068*width,.004,.007);
  float seam=joint(d,gap,px),lip=joint(d,gap+(ams?.002:.003),px)-seam;
  vec3 variation=(clinker||cycle)?(ams?vec3(.24,.30,.34):vec3(.34,.44,.49)):(ams?vec3(.14):vec3(.16));
  vec3 stone=paint*((ams?.92:.9)+visible*variation*firing+(ams?.36:.44)*close*mottling);
  return stone*(1.-visible*((ams?.34:.56)*seam-(ams?.07:.09)*lip));
}`;
