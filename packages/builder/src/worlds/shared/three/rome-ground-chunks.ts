// The streets and open ground of Rome in the Detailed look: basalt paving, travertine kerbs and walks, trodden earth.
// Sizes and tones are measured on photographs of the Via Appia, the Via Sacra and the streets of Ostia (docs/cities/
// ancient-materials.md): blocks of 45 to 65 cm, slightly domed and worn smooth, joints of 2 to 3 cm filled with dust,
// dark grey in the sun, almost black in the shade, joints darker than the stone. Every other city and look draws as before.
export const romeGroundState = `
// Whether this pixel was drawn here, the slope of its surface and how rough it is.
bool romePaved=false;vec3 romeN=vec3(0.,1.,0.);float romeRough=.9;`;

export const romeGroundChunk = `
// Hand-fitted polygonal blocks: the block's id, the distance to its true edge and the way to that edge.
vec2 romeSeat(vec2 cell){return .5+.36*(vec2(hash(cell*1.37+4.1),hash(cell*2.23+9.7))*2.-1.);}
vec2 romeBlocks(vec2 p,float s,out vec2 id,out float edge){
  vec2 q=(p+(vec2(noise(p*2.1),noise(p*2.1+37.))-.5)*s*.55+(vec2(noise(p*11.),noise(p*11.+19.))-.5)*s*.09)/s,g=floor(q),f=q-g,best=vec2(0.),way=vec2(0.);
  float near=8.;
  float sum=0.;
  id=g;
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
    vec2 cell=vec2(float(i),float(j)),r=cell+romeSeat(g+cell)-f;
    float d=dot(r,r);
    if(d<near){near=d;best=r;id=g+cell;}
  }
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
    vec2 r=vec2(float(i),float(j));r+=romeSeat(g+r)-f;
    vec2 apart=r-best;
    if(dot(apart,apart)<1e-4)continue;
    // A soft least distance, so corners are worn round and no crease runs over a block.
    vec2 to=normalize(apart);
    float w=exp(-22.*dot(.5*(best+r),to));
    sum+=w;way+=w*to;
  }
  edge=-log(sum)/22.*s;
  return way/sum;
}
vec3 romeGround(vec3 c,float code,vec2 u,vec2 p,float px,vec3 up){
  bool stone=code==18.,walk=code==11.||code==14.,earth=code<.5||code==5.;
  if(!stone&&!walk&&!earth)return c;
  romePaved=true;
  vec4 near=texture(ancientTile,p*.95),mid=texture(ancientTile,p*.24),broad=texture(ancientTile,p*.065);
  float grit=(near.r-.5)*sharp(.2,px),mottle=(mid.g-.5)*.65+(broad.g-.5)*.35;
  float grey=dot(c,vec3(.299,.587,.114));
  // Dust blown and trodden over everything, thicker in some places than in others.
  float dust=smoothstep(.40,.78,broad.g*.6+mid.r*.4);
  if(stone){
    vec2 id;float edge;
    vec2 way=romeBlocks(p,.225,id,edge);
    float seen=sharp(.24,px),lines=sharp(.12,px),tone=hash(id+13.),warm=hash(id*1.9+31.);
    // Leucitite: grey, some blocks paler from wear, a few dark ones.
    vec3 block=.43*grey*mix(vec3(1.),mix(vec3(.96,.99,1.02),vec3(1.05,1.,.93),warm),.8*seen)*vec3(1.01,1.,.975);
    block*=mix(.93,.74+.38*tone,seen)+.17*mottle+.17*grit;
    float dome=smoothstep(0.,.07,edge),worn=1.-smoothstep(.004,.06,edge);
    block*=mix(1.,.86+.17*dome,seen);
    // Small gas holes of the lava.
    block*=1.-.16*smoothstep(.62,.8,near.g+.3*grit)*sharp(.1,px)*dome;
    // Two bands polished by wheels, a cart's gauge apart, run with the street.
    float track=abs(fract(u.y/1.45+.06*broad.r)-.5)*1.45,rut=exp(-pow((track-.3)/.07,2.))*sharp(.3,px);
    block*=1.-.11*rut;
    float seam=joint(edge,.0012+.0036*noise(p*7.),px)*lines,shoulder=joint(edge,.011,px)*lines;
    vec3 fill=vec3(.185,.165,.135)*(.80+.36*near.g),sand=vec3(.44,.395,.32)*(.80+.36*near.g);
    c=mix(block*(1.-.20*(shoulder-seam)),fill,seam*.9);
    // Seen from afar the joints and their dust only warm the grey.
    c=mix(c,mix(c,sand,.05),1.-lines);
    c=mix(c,sand*.9,dust*(.05+.16*worn*lines)*(1.-.5*rut));
    romeN=normalize(vec3(way.x*worn*.34*lines+(tone-.5)*.09*seen,1.,way.y*worn*.34*lines+(warm-.5)*.09*seen));
    romeRough=mix(.66,.88,dust)-.10*rut;
    return c;
  }
  if(walk){
    bool kerb=code==11.;
    vec3 b=kerb?vec3(floor(u.x/.38),0.,min(fract(u.x/.38),1.-fract(u.x/.38))*.38):bond(u,.27,1.5);
    float seen=sharp(.3,px),tone=hash(b.xy+5.),seam=joint(b.z,.0052,px)*seen,lip=joint(b.z,.017,px)*seen-seam;
    float bed=texture(ancientTile,vec2(u.x*.32+tone,u.y*1.45)).g-.5;
    c*=vec3(.86,.845,.82)*(.86+.17*mix(.5,tone,seen)+.16*bed*sharp(.12,px)+.18*mottle+.13*grit);
    c*=1.-.10*lip;
    c=mix(c,vec3(.45,.40,.32),seam*.72);
    c=mix(c,vec3(.61,.54,.43),dust*.34);
    romeN=normalize(vec3((tone-.5)*.05*seen,1.,(hash(b.yx+9.)-.5)*.05*seen));
    romeRough=.8;
    return c;
  }
  // Trodden earth: pale where people walk, darker and stony beside it, dry grass where nobody does.
  float slope=clamp(1.-up.y,0.,1.),close=sharp(.16,px);
  // Paths and yards are the same soil, only trodden paler.
  c*=mix(1.,.57/max(grey,.57),.8);
  float a=noise(p*.085)+.35*noise(p*.31),trail=1.-smoothstep(.035,.10,abs(a-.68)),wide=noise(p*.043+7.);
  vec3 soil=c*mix(vec3(.73,.70,.655),vec3(.93,.91,.88),smoothstep(.28,.74,wide+.4*mottle));
  soil*=1.+.24*mottle+.26*grit;
  soil=mix(soil,c*vec3(.97,.945,.91)*(1.+.14*grit),trail*.7);
  float pebble=smoothstep(.66,.80,texture(ancientTile,p*2.3).r)*close*(1.-.7*trail);
  soil=mix(soil,vec3(.66,.62,.55),pebble*.45);
  float tuft=noise(p*2.1)*.55+noise(p*6.3)*.45,meadow=smoothstep(.50,.72,noise(p*.13+3.)+.25*(wide-.5)-.45*trail);
  float grass=meadow*mix(.55,smoothstep(.40,.62,tuft),sharp(.5,px))*(code<.5?1.:.6)*(1.-smoothstep(.16,.36,slope));
  float blade=texture(ancientTile,p*vec2(3.1,2.6)).g;
  vec3 green=mix(vec3(.40,.415,.215),vec3(.56,.52,.31),noise(p*.6))*(.72+.55*mix(.5,blade,close));
  c=mix(soil,green,grass*.82);
  romeN=normalize(vec3((near.r-.5)*.34*close,1.,(near.g-.5)*.34*close));
  romeRough=.95;
  return c;
}
`;
