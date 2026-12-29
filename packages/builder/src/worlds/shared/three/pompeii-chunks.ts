// The surfaces of Pompeii in the Detailed look, toned like photographs of the town (docs/cities/ancient-materials.md):
// streets of grey Vesuvian lava, kerbs of lava and tuff, walks of beaten lime and crushed tile, weathered clay tiles, and
// lime plaster that sun and rain have worked on. Every other city and look draws as before.
import { ancientFinishId as id } from "../layout/index.ts";
import { CLAY_RED } from "./rome-wall-chunks.ts";

/** Runs after `romeGroundChunk` and shares its blocks and slabs. */
export const pompeiiGroundChunk = `
vec3 pompeiiGround(vec3 c,float code,vec2 u,vec2 p,float px){
  bool stone=code==18.,kerb=code==11.||code==12.,walk=code==14.;
  if(code==19.)return romeSlabs(vec3(.50,.48,.445),u,p,px,vec2(.42,1.7),.8);
  if(!stone&&!kerb&&!walk)return c;
  romePaved=true;
  vec4 near=texture(ancientTile,p*.95),mid=texture(ancientTile,p*.24),broad=texture(ancientTile,p*.065);
  float grit=(near.r-.5)*sharp(.2,px),mottle=(mid.g-.5)*.65+(broad.g-.5)*.35;
  vec3 dust=vec3(.40,.375,.335)*(.80+.40*near.g);
  if(stone){
    // Large blocks of lava, 60 to 90 cm, worn pale and round on top.
    vec2 cell;float edge;
    vec2 way=romeBlocks(p,.275,cell,edge);
    float seen=sharp(.32,px),lines=sharp(.14,px),tone=hash(cell+13.),warm=hash(cell*1.9+31.),worn=1.-smoothstep(.004,.075,edge);
    vec3 block=vec3(.378,.368,.342)*mix(vec3(1.),mix(vec3(.97,1.,1.03),vec3(1.04,1.,.94),warm),seen);
    block*=mix(1.,.82+.32*tone,seen)*(1.+.36*mottle+.42*grit)*mix(1.,.88+.17*smoothstep(0.,.09,edge),seen);
    // The lava is full of small gas holes.
    block*=1.-.20*smoothstep(.60,.78,near.g+.3*grit)*sharp(.1,px);
    // The ruts that carts cut into the blocks.
    float rut=0.;
    if(abs(wheelOffset)<1.){
      // Two grooves 1.35 m apart, a hand wide, darker and smoother than the stone, with a rubbed pale edge.
      float off=abs(abs(wheelOffset)-.5+.05*mottle+.012*(near.g-.5)),deep=.6+.4*smoothstep(.35,.6,mid.r);
      rut=(1.-smoothstep(.035,.085,off))*deep*sharp(.16,px);
      block*=1.-.44*rut+.13*(smoothstep(.075,.10,off)-smoothstep(.11,.17,off))*sharp(.12,px);
    }
    float seam=joint(edge,.0022+.0045*noise(p*7.),px)*lines,shoulder=joint(edge,.015,px)*lines;
    c=mix(block*(1.-.18*(shoulder-seam)),vec3(.185,.170,.145)*(.8+.6*near.g),seam*.62);
    c=mix(c,dust*.9,.12+.14*(1.-lines));
    float lie=noise(p*.42+11.)*.65+noise(p*1.7+3.)*.35+.10*(near.g-.5)-.14*rut;
    c=mix(c,dust*.92,smoothstep(0.,.10,lie*1.45-.92-.34*smoothstep(0.,.08,edge)*(.55+.45*tone))*seen*.8);
    c=mix(c,vec3(.185,.205,.125)*(.7+.6*near.g),smoothstep(.58,.78,noise(p*.9+31.))*max(seam,shoulder*.6)*.6*(1.-rut));
    c=max(c,vec3(.186,.183,.174)*(.9+.3*near.g));
    romeSky=mix(1.,(.86+.36*tone)*(.86+.22*smoothstep(0.,.10,edge)),seen)*(1.-.13*(shoulder-seam)-.27*seam);
    romeN=normalize(vec3(way.x*worn*.24*lines+(tone-.5)*.08*seen,1.,way.y*worn*.24*lines+(warm-.5)*.08*seen));
    romeRough=.74;
    return c;
  }
  if(kerb){
    // Long blocks, some of grey lava and some of brown tuff, with rubbed edges.
    float at=u.x/.42,which=floor(at),tone=hash(vec2(which,5.)),seen=sharp(.4,px),edge=min(fract(at),1.-fract(at))*.42;
    float seam=joint(edge,.0075,px)*seen;
    c=mix(vec3(.475,.465,.440),vec3(.545,.500,.425),step(.62,hash(vec2(which,9.)))*seen+.38*(1.-seen))*(.84+.30*mix(.5,tone,seen)+.42*mottle+.30*grit);
    c*=1.-.16*smoothstep(.60,.78,near.g)*sharp(.1,px);
    c=mix(c,dust*.62,seam*.8);
    romeN=normalize(vec3((tone-.5)*.06*seen,1.,(hash(vec2(which,23.))-.5)*.06*seen));
    romeSky=1.-.2*seam;romeRough=.84;
    return c;
  }
  // Beaten walks: in front of one house lime with grit, in front of the next one crushed tile; feet and rain make them grey.
  float clay=smoothstep(.44,.60,broad.g*.75+.25*mid.g),chip=smoothstep(.70,.88,texture(ancientTile,p*1.7).r)*sharp(.09,px);
  c=mix(vec3(.505,.480,.430),vec3(.505,.415,.355),clay)*(1.+.62*mottle+.30*grit);
  c=mix(c,mix(vec3(.60,.565,.49),vec3(.50,.30,.225),clay),chip*.55);
  c=mix(c,dust,.45*smoothstep(.42,.70,noise(p*.62+5.)*.7+noise(p*2.3)*.3+.3*(near.g-.5)));
  c=romeGravel(c,p,px,.5);
  romeN=normalize(vec3((near.r-.5)*.16*sharp(.1,px),1.,(near.g-.5)*.16*sharp(.1,px)));
  romeRough=.9;
  return c;
}
// Open ground: dry volcanic earth, as dark as on the photographs. Outside the walls the fields of late summer: straw,
// ploughed earth and olive green, paler only toward the hills. Lawns and beds in the town are dark and dry in patches.
vec3 pompeiiEarth(vec3 c,float code,vec2 p){
  if(code!=0.&&code!=2.&&code!=4.&&code!=5.)return c;
  float grey=dot(c,vec3(.299,.587,.114)),away=smoothstep(1.02,1.22,max(abs(p.x)/276.,abs(p.y)/155.));
  // Grass that dried in the sun, with green left in the hollows, and brown soil between.
  float wide=texture(ancientTile,p*.0083+.4).g*.6+texture(ancientTile,p*.031).g*.4,tuft=texture(ancientTile,p*.47).g;
  vec3 meadow=mix(vec3(.43,.375,.27),mix(vec3(.41,.38,.235),vec3(.245,.265,.14),smoothstep(.44,.60,wide)),smoothstep(.34,.50,wide+.35*(tuft-.5)))*(.74+.50*tuft);
  float bare=1.-smoothstep(.015,.05,c.g-max(c.r,c.b)+.03);
  vec3 field=mix(mix(c,grey*vec3(1.02,1.02,.66),.45),meadow,.12+.60*bare)*mix(.74,1.,smoothstep(500.,2600.,length(p)));
  field=mix(field,c,smoothstep(700.,3200.,length(p)));
  vec3 town=mix(c,grey*vec3(1.09,.99,.85),.85)*.74;
  town=mix(town,meadow,.62*smoothstep(.44,.60,wide+.25*(tuft-.5))*float(code==0.));
  if(code==2.||code==4.){
    float a=texture(ancientTile,p*.24).g,dry=smoothstep(.44,.70,texture(ancientTile,p*.065).g+.3*(a-.5));
    town=mix(vec3(.185,.215,.10),vec3(.36,.33,.20),dry*.75)*(.62+.76*a);
  }
  return mix(town,field,away);
}
`;

/** Runs after `romeModelChunk` on the walls, roofs and beams of the modelled town. */
export const pompeiiModelChunk = `
vec3 pompeiiTiles(vec3 c,vec3 p,vec3 N){
  float slope=length(N.xz)/N.y,way=floor(atan(-N.z,-N.x)*20.3718+.5)/20.3718;
  if(slope>.075)return romeTiles(c,p,floor(slope*32.+.5)/32.*vec2(cos(way),sin(way)));
  // The map lays one level deck over a whole house. It is drawn as the small roofs that stood there: two slopes 7 m wide
  // each, a ridge of round tiles, a gutter between it and the next one, and every length of it with its own age.
  const vec2 along=vec2(.2588,.9659),aside=vec2(-.9659,.2588);
  vec2 at=vec2(dot(p.xz,along)/6.2,dot(p.xz,aside)/13.);
  at.y+=roofHash(vec2(floor(at.x),7.));
  vec2 part=floor(at),in01=at-part;
  float fp=length(fwidth(p.xz)),age=roofHash(part+3.),clay=roofHash(part+31.),side=in01.x<.5?1.:-1.,ridge=abs(in01.x-.5)*6.2,gutter=3.1-ridge,wall=(.5-abs(in01.y-.5))*13.;
  vec2 lay=along*side*.30;
  vec3 tile=romeTiles(c*(.80+.34*age)*mix(vec3(1.),mix(vec3(.94,1.,1.04),vec3(1.03,.99,.94),clay),.8),p,lay);
  tile*=1.-.62*dot(lay,sunDir.xz)*(1.-clamp(nightGlow,0.,1.));
  float soft=max(fp,.01),cap=1.-smoothstep(.07,.07+soft,ridge),low=1.-smoothstep(.03,.05+soft,gutter),end=1.-smoothstep(.045,.05+soft,wall);
  tile=mix(tile,tile*(1.18-.22*step(.5,fract(dot(p.xz,aside)/.17))*step(fp,.08)),cap*min(1.,.14/soft));
  tile*=1.-.42*low*min(1.,.08/soft)-.30*end*(1.-cap)*min(1.,.09/soft);
  return tile;
}
// A garden seen from the house: box hedges round beds of herbs and roses, with trodden paths between them.
vec3 pompeiiGarden(vec3 p){
  vec2 at=vec2(dot(p.xz,vec2(.2588,.9659)),dot(p.xz,vec2(-.9659,.2588)));
  float fp=length(fwidth(p.xz)),leaf=texture(ancientTile,p.xz*1.9).g,broad=texture(ancientTile,p.xz*.17).g;
  vec2 bed=at/vec2(1.55,1.15)+.10*(broad-.5),in01=abs(fract(bed)-.5);
  float rim=min((.5-in01.x)*1.55,(.5-in01.y)*1.15),soft=max(fp,.02),kind=roofHash(floor(bed)+5.);
  float path=1.-smoothstep(.10,.10+soft,rim),hedge=(1.-smoothstep(.20,.20+soft,rim))*(1.-path);
  vec2 shrub=fract(at/.31+roofHash(floor(bed))*.5)-.5;
  float round=1.-smoothstep(.20,.34+fp,length(shrub)+.35*(leaf-.5));
  vec3 herb=mix(vec3(.26,.235,.165),mix(vec3(.17,.205,.095),vec3(.265,.27,.15),kind),mix(.55,round,1.-smoothstep(.06,.2,fp)));
  herb=mix(herb,vec3(.105,.14,.065),hedge);
  herb=mix(herb,vec3(.40,.365,.295),path);
  return mix(vec3(.225,.23,.135),herb,1.-smoothstep(.25,.7,fp))*(.66+.42*leaf+.26*broad);
}
vec3 pompeiiPlaster(vec3 c,vec3 paint,vec2 p,float fp){
  float light=dot(paint,vec3(.299,.587,.114)),broad=texture(ancientTile,p*.083+.21).g-.5,a=texture(ancientTile,p*.34).g,b=texture(ancientTile,p*1.21).g;
  float run=texture(ancientTile,vec2(p.x*.71,p.y*.031)).g*.65+texture(ancientTile,vec2(p.x*2.6,p.y*.07)).g*.35;
  bool red=paint.r>paint.g*1.9;
  // The earth colours fade: red to a brick tone, ochre to straw, and the lime shows through where shoulders rub.
  vec3 old=red?mix(c,light*vec3(1.72,.80,.60),.62):mix(c,light*vec3(1.09,1.,.86),.46);
  old=mix(old,vec3(.62,.565,.48),red?.10*smoothstep(.50,.72,a):.26*smoothstep(.50,.72,a)+.5*max(broad,0.));
  old*=(red?.80:.88)*(1.+.62*broad+.34*(a-.5)+.14*(b-.5)*(1.-smoothstep(.02,.09,fp)));
  // Grey dirt in clouds, thin rain runs, hair cracks from near.
  old=mix(old,dot(old,vec3(.333))*vec3(1.03,.97,.88)*.84,.42*smoothstep(.47,.68,a*.6+(broad+.5)*.4));
  old*=1.-.11*smoothstep(.50,.68,run);
  old*=1.-.12*(1.-smoothstep(0.,.006+.5*fp,abs(b-.5+.4*(a-.5))))*(1.-smoothstep(.004,.012,fp))*smoothstep(.54,.64,a);
  // Thin dark runs with a clear edge, and chips where the coat broke off: lime first, the brown core where it is deep.
  float thin=texture(ancientTile,vec2(p.x*2.9+.3,p.y*.043)).g,sharpen=.012+fp*.5;
  old*=1.-.13*smoothstep(.655,.655+2.*sharpen,thin+.16*(a-.5)+.10*broad)*(1.-smoothstep(.04,.14,fp));
  float loss=texture(ancientTile,p*.87+.13).g*.52+texture(ancientTile,p*2.6).g*.30+texture(ancientTile,p*.19+.7).g*.18-(red?.622:.668),chip=smoothstep(0.,sharpen*.5,loss)*(1.-smoothstep(.05,.16,fp));
  vec3 under=mix(vec3(.60,.545,.455),vec3(.40,.35,.285),smoothstep(.028,.028+sharpen*.5,loss))*(.84+.32*b)*(.62+.6*light+(red?.30:0.));
  old=mix(old,under*(1.-.30*(1.-smoothstep(0.,.014,loss))),chip);
  return mix(c*.86,old,1.-smoothstep(.20,.40,fp));
}
vec3 pompeiiFace(vec3 c,vec3 paint,float kind,vec2 uv,vec3 p,vec3 N){
  float fp=length(fwidth(uv)),light=dot(paint,vec3(.299,.587,.114));
  if((kind<.5||kind==${id.terracotta}.)&&N.y>.65&&paint.r>paint.g*${CLAY_RED}&&light>.26)return pompeiiTiles(paint,p,N);
  if(N.y>.6&&romeGreen(paint))return pompeiiGarden(p);
  // Edges of tiles and the clay along the eaves.
  if((kind<.5||kind==${id.terracotta}.)&&paint.r>paint.g*1.6&&paint.r<paint.g*2.3&&light>.2)return mix(c,dot(c,vec3(.299,.587,.114))*vec3(1.34,.92,.68),.75);
  // Brick is muted as in Rome; walls that end in the open show the core of their masonry on top.
  if(kind==${id.latericium}.)return N.y>.6?dot(paint,vec3(.299,.587,.114))*vec3(1.18,1.,.83)*(.72+.62*texture(ancientTile,uv*.41).g):romeBrick(paint,uv,3.,fp);
  if(kind==${id.timber}.)return mix(c,dot(c,vec3(.299,.587,.114))*vec3(1.16,1.,.83),.52);
  if(abs(N.y)<.5&&kind==${id.plaster}.)return pompeiiPlaster(c,paint,uv,fp);
  if(kind==${id.greyTuff}.||kind==${id.brownTuff}.||kind==${id.limestone}.||kind==${id.sarno}.){
    // Blocks at the foot of the walls: grey and brown from the street, darker in clouds.
    float a=texture(ancientTile,uv*.13).g,b=texture(ancientTile,uv*.41).g;
    return mix(c,dot(c,vec3(.299,.587,.114))*vec3(1.07,1.,.88),.45)*(.50+.34*a+.20*b);
  }
  // Open floors of marble are walked on: no whiter than the walls round them.
  if(N.y>.9&&(kind==${id.whiteMarble}.||kind==${id.marbledStucco}.))return c*(.62+.16*texture(ancientTile,uv*.13).g);
  return c;
}
`;
