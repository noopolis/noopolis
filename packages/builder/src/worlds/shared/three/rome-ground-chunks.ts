// The streets and open ground of Rome in the Detailed look: basalt paving, travertine kerbs and walks, trodden earth.
// Sizes and tones are measured on photographs of the Via Appia, the Via Sacra and the streets of Ostia (docs/cities/
// ancient-materials.md): blocks of 45 to 65 cm, slightly domed and worn smooth, joints of 2 to 3 cm filled with dust,
// dark grey in the sun, almost black in the shade, joints darker than the stone. Every other city and look draws as before.
export const romeGroundState = `
// Whether this pixel was drawn here, the slope of its surface, how rough it is, and how much of the sky it gets where the sun does not reach.
bool romePaved=false;float romeSky=1.;vec3 romeN=vec3(0.,1.,0.);float romeRough=.9;`;

/** Middle and half axes of the outer edge of the travertine round the Colosseum, and the way of the long one. A street of basalt runs round outside it. */
export const COLOSSEUM_ROUND = [238.45, 106.45, 46.28, 39.71] as const, COLOSSEUM_AXIS = [.95854, .28495] as const;
/** The box of the marble square of Trajan's Forum: x from and to, z from and to. */
export const TRAJAN_SQUARE = [-24, 37.5, -140, -82] as const;
/** The corners of the ground where the squares of the old Forum and of the emperors lay side by side, all of it paved. */
export const FORA = [[-60, -165], [15, -145], [66, -82], [70, 20], [45, 40], [-36, 4], [-62, -110]] as const;
/** Numbers as a vector of the shader. */
export const vec = (of: readonly number[]): string => `vec${of.length}(${of.map((v) => v.toFixed(5)).join(",")})`;
const PLACES = `const vec4 ROUND=${vec(COLOSSEUM_ROUND)},TRAJAN=${vec(TRAJAN_SQUARE)};const vec2 AXIS=${vec(COLOSSEUM_AXIS)};
const vec2 FORA[${FORA.length}]=vec2[${FORA.length}](${FORA.map(vec).join(",")});`;

export const romeGroundChunk = `${PLACES}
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
// Slabs of stone on a square, large and close fitted, worn soft by feet and grey where many of them pass.
vec3 romeSlabs(vec3 c,vec2 u,vec2 p,float px,vec2 size,float rough){
  vec3 b=bond(u,size.x,size.y);
  float seen=sharp(size.x,px),tone=hash(b.xy+29.),warm=hash(b.xy*1.7+11.),vein=texture(ancientTile,vec2(u.x*.33+tone*3.,u.y*1.3+tone*5.)).g;
  float worn=texture(ancientTile,p*.071).g*.55+texture(ancientTile,p*.27).g*.45,pit=texture(ancientTile,p*2.1).r;
  romePaved=true;
  // No two slabs are alike, a few are much greyer or were laid anew, and whole rows differ a little: so it reads as stone from the air too.
  float row=hash(vec2(b.y,3.)),odd=smoothstep(.80,.84,warm)-smoothstep(.10,.06,warm);
  c*=(.80+.26*mix(.5,tone,seen)+.10*mix(.5,row,sharp(size.x*2.,px))-.13*odd*seen*(1.-.5*smoothstep(.02,.07,px)))*mix(vec3(1.),mix(vec3(.985,1.,1.02),vec3(1.02,1.,.965),warm),seen)*(1.-.17*smoothstep(.50,.68,vein)*sharp(.2,px))*(.86+.30*worn)*(1.-.10*smoothstep(.58,.75,pit)*sharp(.1,px));
  // Dust gathers in low corners between the slabs.
  float lie=smoothstep(.58,.82,noise(p*.55+3.)*.7+noise(p*2.1)*.3+.25*(pit-.5));
  c=mix(c,vec3(.40,.365,.305),.24*lie);
  float seam=joint(b.z,.0075,px)*seen*min(1.,.030/max(px,.001)+.25);
  c=mix(c,vec3(.33,.295,.24),seam*.8);
  romeSky=1.-.35*seam;
  romeN=normalize(vec3((tone-.5)*.014*seen,1.,(warm-.5)*.014*seen));romeRough=rough;
  return c;
}
// How far inside the paved ground of the old Forum and the fora of the emperors a place lies; below zero outside.
float romeFora(vec2 p){
  if(p.x<-64.||p.x>72.||p.y<-168.||p.y>42.)return -9.;
  float deep=99.;
  for(int i=0;i<${FORA.length};i++){vec2 a=FORA[i],e=FORA[(i+1)%${FORA.length}]-a,d=p-a;deep=min(deep,(e.x*d.y-e.y*d.x)/length(e));}
  return deep;
}
vec3 romeGround(vec3 c,float code,vec2 u,vec2 p,float px,vec3 up){
  if(code==2.||code==4.){
    // Lawns and beds at the end of summer: dark, dry in patches.
    vec4 a=texture(ancientTile,p*.24),b=texture(ancientTile,p*2.7);
    float dry=smoothstep(.44,.70,texture(ancientTile,p*.065).g+.3*(a.g-.5));
    return mix(vec3(.225,.29,.12),vec3(.40,.38,.215),dry*.75)*(.62+.45*a.g+.32*b.g*sharp(.2,px)+.16*(1.-sharp(.2,px)));
  }
  bool stone=code==18.,walk=code==11.||code==14.,earth=code<.5||code==5.;
  if(earth){
    // Outside the boundary stones of the Colosseum a street of large basalt blocks runs round it; five stones and a piece of it still lie there.
    vec2 away=p-ROUND.xy;away=vec2(dot(away,AXIS),dot(away,vec2(-AXIS.y,AXIS.x)));
    float ring=(length(away/ROUND.zw)-1.)*43.+.30*(noise(p*1.1)-.5);
    float square=earth?romeFora(p)+3.*(noise(p*.21)-.5):0.;
    if(square>0.&&up.y>.978)return romeSlabs(vec3(.615,.582,.527),vec2(p.x*.857+p.y*.515,p.y*.857-p.x*.515),p,px,vec2(.56,1.7),.8);
    if(ring>0.&&ring<4.6){stone=true;earth=false;c=vec3(.485);u=vec2(atan(away.y,away.x)*46.,ring-2.3);}
  }
  // Open squares of travertine are no whiter than the buildings of it.
  if(code==12.)c*=vec3(.74,.715,.69);
  if(code==19.){
    if(p.x>TRAJAN.x&&p.x<TRAJAN.y&&p.y>TRAJAN.z&&p.y<TRAJAN.w)return romeSlabs(vec3(.735,.715,.67),u,p,px,vec2(.76,1.8),.55);
    return romeSlabs(c*vec3(.70,.70,.715),u,p,px,vec2(.56,1.7),.8);
  }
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
    vec3 block=.43*grey*mix(vec3(1.),mix(vec3(.96,.99,1.02),vec3(1.05,1.,.93),warm),.8*seen)*vec3(1.035,1.,.95);
    block*=mix(.97,.80+.34*tone,seen)+.26*mottle+.20*grit;
    float dome=smoothstep(0.,.07,edge),worn=1.-smoothstep(.004,.06,edge);
    block*=mix(1.,.86+.17*dome,seen);
    // Small gas holes of the lava.
    block*=1.-.16*smoothstep(.62,.8,near.g+.3*grit)*sharp(.1,px)*dome;
    // Two bands polished by wheels, a cart's gauge apart, run with the street.
    float track=abs(fract(u.y/1.45+.06*broad.r)-.5)*1.45,rut=exp(-pow((track-.3)/.07,2.))*sharp(.3,px);
    block*=1.-.16*rut;
    float seam=joint(edge,.0012+.0036*noise(p*7.),px)*lines,shoulder=joint(edge,.011,px)*lines;
    vec3 fill=vec3(.195,.17,.137)*(.80+.60*near.g),sand=vec3(.345,.322,.285)*(.76+.44*near.g);
    c=mix(block*(1.-.20*(shoulder-seam)),fill,seam*.55);
    // Seen from afar the joints and their dust only warm the grey.
    c=mix(c,mix(c,sand,.24),1.-lines);
    c=mix(c,sand*.9,dust*(.10+.30*worn*lines)*(1.-.5*rut));
    // The streets are swept: earth lies thick in few places and hides whole joints there; a little moss grows where nothing rolls.
    float lie=noise(p*.42+11.)*.65+noise(p*1.7+3.)*.35+.10*(texture(ancientTile,p*2.9).r-.5)-.14*rut;
    // It fills the joints first, then the low stones, and the high ones stand out of it.
    float buried=smoothstep(0.,.10,lie*1.45-.88-.34*dome*(.55+.45*tone))*seen;
    c=mix(c,sand*.92*(.86+.5*(texture(ancientTile,p*2.1).g-.3)),buried*.86);
    c=mix(c,vec3(.185,.205,.125)*(.7+.6*near.g),smoothstep(.58,.78,noise(p*.9+31.))*max(seam,shoulder*.6)*.6*(1.-rut));
    // In the shade of a street the darkest blocks still show their grain. There the sky alone models the stones:
    // each keeps its own tone, its crown is bright, its shoulder and the joint lie dark.
    c=max(c,vec3(.186,.180,.168)*(.9+.3*near.g));
    float open=1.-buried*.8;
    romeSky=mix(1.,(.84+.42*tone)*(.86+.22*smoothstep(0.,.085,edge)),seen*open)*(1.-(.13*(shoulder-seam)+.27*seam)*open);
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
