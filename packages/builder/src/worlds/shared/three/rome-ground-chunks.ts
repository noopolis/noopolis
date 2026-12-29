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
// Single stones and sherds in trodden earth, each with its small shade.
vec3 romeGravel(vec3 c,vec2 p,float px,float much){
  for(int i=0;i<2;i++){
    float s=i<1?.115:.31,shown=sharp(s*.30,px);
    if(shown<=0.)continue;
    vec2 q=p/s+float(i)*17.3,g=floor(q);
    float pick=hash(g+3.),size=(.10+.16*hash(g+19.));
    vec2 to=q-g-.5-.44*(vec2(hash(g+7.),hash(g+13.))-.5);
    to*=vec2(1.,1.+.8*hash(g+29.));
    float have=step(pick,(i<1?.34:.17)*much)*shown;
    c*=1.-.34*have*(1.-smoothstep(size*.8,size*1.5,length(to+sunDir.xz*size*.55)));
    c=mix(c,mix(vec3(.40,.375,.335),vec3(.56,.44,.34),step(.8,hash(g+41.)))*(.75+.6*hash(g+53.)),have*(1.-smoothstep(size*.72,size,length(to))));
  }
  return c;
}
vec3 romeGround(vec3 c,float code,vec2 u,vec2 p,float px,vec3 up){
  if(code==2.||code==4.){
    // Lawns and beds at the end of summer: dark, dry in patches.
    vec4 a=texture(ancientTile,p*.24),b=texture(ancientTile,p*2.7);
    float dry=smoothstep(.44,.70,texture(ancientTile,p*.065).g+.3*(a.g-.5));
    return mix(vec3(.225,.29,.12),vec3(.40,.38,.215),dry*.75)*(.62+.45*a.g+.32*b.g*sharp(.2,px)+.16*(1.-sharp(.2,px)));
  }
  bool stone=code==18.,walk=code==11.||code==14.,earth=code<.5||code==5.;
  // Open squares of travertine are no whiter than the buildings of it.
  if(code==19.||code==12.)c*=vec3(.74,.715,.69);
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
    block*=mix(.97,.72+.50*tone,seen)+.26*mottle+.20*grit;
    float dome=smoothstep(0.,.07,edge),worn=1.-smoothstep(.004,.06,edge);
    block*=mix(1.,.86+.17*dome,seen);
    // Small gas holes of the lava.
    block*=1.-.16*smoothstep(.62,.8,near.g+.3*grit)*sharp(.1,px)*dome;
    // Two bands polished by wheels, a cart's gauge apart, run with the street.
    float track=abs(fract(u.y/1.45+.06*broad.r)-.5)*1.45,rut=exp(-pow((track-.3)/.07,2.))*sharp(.3,px);
    block*=1.-.11*rut;
    float seam=joint(edge,.0012+.0036*noise(p*7.),px)*lines,shoulder=joint(edge,.011,px)*lines;
    vec3 fill=vec3(.195,.17,.137)*(.80+.60*near.g),sand=vec3(.345,.322,.285)*(.76+.44*near.g);
    c=mix(block*(1.-.20*(shoulder-seam)),fill,seam*.9);
    // Seen from afar the joints and their dust only warm the grey.
    c=mix(c,mix(c,sand,.24),1.-lines);
    c=mix(c,sand*.9,dust*(.10+.30*worn*lines)*(1.-.5*rut));
    // Earth lies thick in some places and hides whole joints; a little moss grows where nothing rolls.
    float lie=noise(p*.42+11.)*.65+noise(p*1.7+3.)*.35+.10*(texture(ancientTile,p*2.9).r-.5)-.14*rut;
    // It fills the joints first, then the low stones, and the high ones stand out of it.
    float buried=smoothstep(0.,.10,lie*1.45-.74-.34*dome*(.55+.45*tone))*seen;
    c=mix(c,sand*.92*(.86+.5*(texture(ancientTile,p*2.1).g-.3)),buried*.86);
    c=mix(c,vec3(.185,.205,.125)*(.7+.6*near.g),smoothstep(.58,.78,noise(p*.9+31.))*max(seam,shoulder*.6)*.6*(1.-rut));
    romeN=normalize(vec3(way.x*worn*.20*lines+(tone-.5)*.07*seen,1.,way.y*worn*.20*lines+(warm-.5)*.07*seen));
    romeRough=mix(.66,.88,dust)-.10*rut;
    return c;
  }
  if(walk){
    bool kerb=code==11.;
    vec3 b=kerb?vec3(floor(u.x/.38),0.,min(fract(u.x/.38),1.-fract(u.x/.38))*.38):bond(u,.27,1.5);
    float seen=sharp(.3,px),tone=hash(b.xy+5.),seam=joint(b.z,.0052,px)*seen,lip=joint(b.z,.017,px)*seen-seam;
    float bed=texture(ancientTile,vec2(u.x*.32+tone,u.y*1.45)).g-.5;
    // Old travertine under feet: as dark as the basalt beside it, on average, and no two stones alike.
    c*=vec3(.43,.43,.445)*(.83+.30*mix(.5,tone,seen)+.24*bed*sharp(.12,px)+.55*mottle+.22*grit);
    c*=1.-.10*lip;
    c=mix(c,vec3(.235,.205,.165),seam*.85);
    float lie=smoothstep(.40,.74,noise(p*.62+5.)*.7+noise(p*2.3)*.3+.45*(near.g-.5));
    c=mix(c,vec3(.31,.28,.235)*(.76+.44*near.g),lie*(kerb?.40:.66));
    c=mix(c,vec3(.185,.205,.125)*(.7+.6*near.g),smoothstep(.55,.75,noise(p*1.3+17.))*(.75*seam+.35*lip));
    romeN=normalize(vec3((tone-.5)*.05*seen,1.,(hash(b.yx+9.)-.5)*.05*seen));
    romeRough=.8;
    return c;
  }
  // Trodden earth: pale where people walk, darker and stony beside it, dry grass where nobody does.
  float slope=clamp(1.-up.y,0.,1.),close=sharp(.16,px);
  // Paths and yards are the same soil, only trodden paler.
  c=mix(c,vec3(dot(c,vec3(.299,.587,.114)))*vec3(1.055,.995,.925),.80)*mix(1.,.57/max(grey,.57),.8)*.57;
  float a=noise(p*.085)+.35*noise(p*.31),trail=1.-smoothstep(.035,.10,abs(a-.68)),wide=noise(p*.043+7.);
  vec3 soil=c*mix(vec3(.73,.70,.655),vec3(.93,.91,.88),smoothstep(.28,.74,wide+.4*mottle));
  soil*=1.+.24*mottle+.26*grit;
  soil=mix(soil,c*vec3(.97,.945,.91)*(1.+.14*grit),trail*.7);
  float pebble=smoothstep(.66,.80,texture(ancientTile,p*2.3).r)*close*(1.-.7*trail);
  soil=mix(soil,vec3(.46,.435,.39),pebble*.4);
  soil=romeGravel(soil,p,px,1.-.6*trail);
  float tuft=noise(p*2.1)*.55+noise(p*6.3)*.45,meadow=smoothstep(.62,.84,noise(p*.13+3.)+.25*(wide-.5)-.45*trail);
  float grass=meadow*mix(.55,smoothstep(.40,.62,tuft),sharp(.5,px))*(code<.5?1.:.6)*(1.-smoothstep(.16,.36,slope));
  float blade=texture(ancientTile,p*vec2(3.1,2.6)).g;
  vec3 green=mix(vec3(.25,.262,.15),vec3(.37,.345,.235),noise(p*.6))*(.72+.55*mix(.5,blade,close));
  // Stones and grit of the street, single ones from near.
  soil*=1.+.30*(texture(ancientTile,p*3.3).r-.5)*close;
  // As bright in the live light as dry earth on the photographs, from the street and from the air.
  c=mix(soil,green,grass*.82)*1.48;
  romeN=normalize(vec3((near.r-.5)*.34*close,1.,(near.g-.5)*.34*close));
  romeRough=.95;
  return c;
}
`;
