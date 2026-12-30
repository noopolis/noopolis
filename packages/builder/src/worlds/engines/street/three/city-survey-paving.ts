// The paving of surveyed streets at its true size, added to the detailed ground shader (ground-shader.ts) only where a
// city draws its survey: asphalt with trench repairs, sealed cracks and wheel wear, mosaic, small and large setts,
// concrete slabs laid corner to corner, granite slabs, kerb stones, cast iron and worn paint. Sizes are in metres.
import { settChunk, SettRoad } from "./berlin-setts.ts";
import { squareChunk } from "./berlin-square-paving.ts";

/** Surface codes past the shader's own (Surface in ground-shader.ts). */
export const SurveySurface = {
  asphalt: 24, concrete: 25, mosaic: 26, smallSett: 27, largeSett: 28, slabs: 29, stoneSlabs: 30, pavers: 31, kerb: 32, iron: 33, grate: 34, paint: 35, rail: 36,
} as const;

const chunk = settChunk + squareChunk + `
// A stone's rounded shoulder: how far it falls away at a point l (-.5 to .5) of a cell this big, rounded over r metres.
vec2 shoulder(vec2 l,vec2 size,float r){
  vec2 e=(.5-abs(l))*size;
  return -sign(l)*(1.-smoothstep(vec2(0.),vec2(r),e));
}
vec3 surveyPaving(vec3 c,vec2 u,vec2 p,float px,vec2 along,out vec3 N,out float rough){
  vec2 m=u*2.4,g=p*2.4,tilt=vec2(0.);
  float w=px*2.4,seen=1.-smoothstep(.004,.03,w),grit=mix(.5,hash(floor(g*260.)),1.-smoothstep(.002,.008,w));
  float broad=noise(g*.11)*.6+noise(g*.43)*.4,soil=noise(g*1.7),fine=mix(.5,noise(g*14.),1.-smoothstep(.03,.12,w));
  rough=.9;
  vec2 square=onSquare(p);
  if(((code>24.9&&code<32.)||code>36.5)&&inSquare(square)){
    c=squarePaving(square,w,grit,seen,broad,soil,tilt,rough);
    along=vec2(squareTurn.x,-squareTurn.y);
  }else if(code<24.5){
    // Rolled asphalt: worn stone chips, wheel tracks, repairs with ragged edges and a few cracks, some sealed.
    float dust=smoothstep(.018,.055,c.r-c.b),lane=noise(vec2(m.x*.05,m.y*.9)),stain=noise(g*.55+17.);
    c*=.90+.16*broad+.05*(soil-.5)+.10*(lane-.5)+.04*(fine-.5);
    c*=1.-.10*smoothstep(.62,.86,stain);
    // The stones in the tar: fine grains, and here and there a pale or a dark chip of a centimetre.
    float chip=hash(floor(g*92.)),chips=1.-smoothstep(.006,.024,w);
    c*=1.+(.62*grit-.31)*seen+(.26*step(.94,chip)-.24*step(chip,.12))*chips;
    // The seam where two paver runs meet, sealed with tar.
    float run=abs(fract(m.y/3.3+.06*noise(vec2(m.x*.35,floor(m.y/3.3)*7.))+.31)-.5)*3.3;
    c*=1.-.30*(1.-smoothstep(.012,.020+w,run))*min(1.,.05/max(w,.004))*smoothstep(.30,.55,noise(vec2(m.x*.08,floor(m.y/3.3)+3.)));
    vec2 cell=vec2(17.,3.1),ragged=m+(vec2(noise(g*1.1),noise(g*1.1+21.))-.5)*.55+(vec2(noise(g*5.),noise(g*5.+9.))-.5)*.14;
    vec2 id=floor(m/cell);
    float h=hash(id+3.);
    if(h>.66){
      vec2 low=vec2(hash(id+11.),hash(id+17.))*.35+.08,size=vec2(.10+.38*hash(id+23.),.22+.34*hash(id+29.)),half_=size*cell*.5;
      vec2 q=abs(ragged-(id+low+size*.5)*cell)-half_+.35;
      float d=.35-length(max(q,0.))-min(max(q.x,q.y),0.);
      float in1=smoothstep(-.03-w,.05+w,d),tone=h>.88?1.10:.86+.08*hash(id+31.);
      c*=mix(1.,tone+.06*(fine-.5),in1);
      c*=1.-.16*(1.-smoothstep(.01,.03+w,abs(d)))*smoothstep(.35,.65,noise(g*2.3+4.));
    }
    float tired=smoothstep(.58,.74,noise(g*.13+31.));
    if(tired>.01&&w<.07){
      vec2 q=g+vec2(noise(g*1.3),noise(g*1.3+9.))*1.1+vec2(noise(g*6.),noise(g*6.+9.))*.10;
      vec3 b=basoli(q,2.9);
      float crack=joint(b.z,.0035,max(w,.004)),sealed=step(.8,hash(floor(b.xy)+5.)),thin=.0035/max(w,.0035);
      c*=1.-.45*crack*tired*(1.-sealed)*thin;
      c*=1.-.26*joint(b.z,.016,max(w,.008))*tired*sealed*min(1.,.02/max(w,.004));
      vec3 net=basoli(g+.3*noise(g*3.),.34);
      c*=1.-.24*joint(net.z,.0025,max(w,.003))*smoothstep(.70,.84,noise(g*.21+7.))*(1.-smoothstep(.006,.02,w));
    }
    if(dust>.01){
      // Blown together at the kerb: fine dust and the last brown leaves.
      c*=1.-.22*dust*smoothstep(.35,.7,noise(g*3.3+2.));
      vec2 at=g/.085,li=floor(at),lf=fract(at)-.5-.36*(vec2(hash(li+3.),hash(li+7.))-.5);
      float turn=hash(li+13.)*6.283,cs=cos(turn),sn=sin(turn);
      lf=vec2(cs*lf.x-sn*lf.y,(sn*lf.x+cs*lf.y)*1.9);
      float leaf=(1.-smoothstep(.24,.30+w*4.,length(lf)))*step(1.-.62*dust*smoothstep(.38,.7,noise(g*.8+40.)),hash(li+19.));
      c=mix(c,mix(vec3(.36,.25,.13),vec3(.52,.40,.20),hash(li+29.)),leaf*.8*sharp(.09,w));
    }
    tilt=(vec2(hash(floor(g*170.)),hash(floor(g*170.)+7.))-.5)*.28*seen;
  }else if(code<25.5){
    vec2 q=m/5.;
    float d=(.5-abs(fract(q.x)-.5))*5.;
    c*=.92+.12*broad+.07*(soil-.5)+.08*(fine-.5)+(.12*grit-.06)*seen;
    c*=1.-.4*joint(d,.008,max(w,.006))*sharp(.12,w);
  }else if(code<26.5||(code==29.&&operaMosaic(p))){
    // Broken stones of five to six centimetres, dark ones among pale, with sand between.
    float near=sharp(.075,w);
    vec3 b=basoli(g+.02*noise(g*4.),.066);
    float tone=hash(floor(b.xy)+2.),dark=step(.72,hash(floor(b.xy)*1.3+41.));
    float body=mix(.985,(.78+.44*tone)*mix(1.,.72,dark),near);
    c*=mix(vec3(1.),mix(vec3(.93,.97,1.05),vec3(1.05,1.,.93),hash(floor(b.xy)+8.)),near*.8);
    c*=body*(.90+.14*broad+.10*(soil-.5));
    float gap=joint(b.z,.006,max(w,.004))*near;
    c=mix(c,vec3(.27,.25,.21)*(.7+.4*soil),gap*.72);
    vec2 to=vec2(hash(floor(b.xy)+61.),hash(floor(b.xy)+67.))-.5;
    tilt=to*.34*near;
  }else if(code<28.5||code>36.5){
    // Row directions relative to a line across the street. The two steep diagonals run in opposite directions.
    bool across=code==28.||code==${SettRoad.across}.||code>=${SettRoad.short}.,arch=code==${SettRoad.arch}.,cube=code==${SettRoad.cube}.;
    vec2 size=code==28.?vec2(.172,.205):across?vec2(.235,.29):cube?vec2(.205,.228):arch?vec2(.105,.117):vec2(.105,.113);
    // The median of the five measured runs is 29 cm. Other streets vary slightly with their bearing.
    if(code==${SettRoad.short}.)size=vec2(.146,.179);
    else if(code==${SettRoad.long}.)size=vec2(.289,.397);
    else if(code==${SettRoad.across}.)size*=1.+.06*(along.x*along.x-.75);
    vec2 axis=across?vec2(1.,0.):arch?vec2(.891007,.453990):cube?vec2(.601815,.798636):vec2(.70710678);
    c=settCourses(c,m,size,axis,code>36.5,w,soil,fine,grit,tilt,rough);
    // Fine pale dust fills the joints of the sheltered passage, thinning where the track is polished.
    if(arch){
      float dust=.67+.16*soil-.09*max(0.,.68-rough);
      c=mix(c,vec3(.359,.351,.342)*(.91+.12*broad+.06*fine),dust);
      tilt*=1.-dust*.86;
    }
  }else if(code<29.5){
    // Concrete slabs of 35 cm laid corner to corner.
    vec2 q=vec2(m.x+m.y,m.y-m.x)*.70710678/.35,id=floor(q),l=fract(q)-.5;
    float near=sharp(.3,w),tone=hash(id+5.),d=(.5-max(abs(l.x),abs(l.y)))*.35;
    c*=mix(1.,.90+.19*tone,near)*(.90+.13*broad+.09*(soil-.5)+.05*(fine-.5));
    c*=mix(vec3(1.),mix(vec3(.96,.98,1.02),vec3(1.03,1.,.95),hash(id+19.)),near);
    c*=1.+(.15*grit-.075)*seen;
    c*=1.-.46*joint(d,.0035,max(w,.004))*sharp(.13,w);
    // Trodden spots of gum and the odd cracked slab.
    vec2 s=g*2.6,si=floor(s);
    float spot=length(fract(s)-.5-.3*(vec2(hash(si+71.),hash(si+73.))-.5));
    c*=1.-.22*(1.-smoothstep(.045,.06,spot))*step(.6,hash(si+79.))*(1.-smoothstep(.015,.05,w));
    if(hash(id+83.)>.94)c*=1.-.4*joint(abs(l.x*.6+l.y+.12*sin(l.x*9.))*.35,.002,max(w,.003))*sharp(.05,w);
    vec2 t=shoulder(l,vec2(.35),.012);
    tilt=(vec2(t.x-t.y,t.x+t.y)*.70710678*.3+(vec2(hash(id+91.),hash(id+97.))-.5)*.035)*near;
  }else if(code<30.5){
    // Granite slabs about a metre each way, uneven and worn.
    float row=floor(m.y/1.02),jog=hash(vec2(row,7.)),x=m.x/1.16+jog,col=floor(x);
    float cut=.5+.22*(hash(vec2(col,row)+1.)-.5),f=fract(x);
    vec2 id=vec2(col*2.+step(cut,f),row);
    float dx=min(abs(f-cut),min(f,1.-f))*1.16,dy=(.5-abs(fract(m.y/1.02)-.5))*1.02;
    dx=min(f,1.-f)*1.16;id.x=col;
    float near=sharp(.7,w),tone=hash(id+5.),d=min(dx,dy);
    c*=mix(1.,.87+.25*tone,near)*(.88+.16*broad+.13*(soil-.5)+.08*(fine-.5));
    c*=mix(vec3(1.),mix(vec3(.95,.98,1.03),vec3(1.06,1.,.93),hash(id+23.)),near);
    c*=1.+(.30*grit-.15)*seen;
    c*=1.-.55*joint(d,.007,max(w,.005))*sharp(.25,w);
    tilt=((vec2(noise(g*5.),noise(g*5.+3.))-.5)*.22+(vec2(hash(id+91.),hash(id+97.))-.5)*.05)*near;
    rough=.78;
  }else if(code<31.5){
    vec3 b=bond(m,.10,2.);
    float near=sharp(.1,w);
    c*=mix(1.,.88+.24*hash(b.xy+5.),near)*(.90+.14*broad+.08*(soil-.5));
    c*=1.-.42*joint(b.z,.003,max(w,.003))*sharp(.07,w);
  }else if(code<32.5){
    // Granite kerb stones a metre and more long.
    float x=m.x/1.15,k=floor(x),d=(.5-abs(fract(x)-.5))*1.15;
    c*=.88+.20*hash(vec2(k,3.))+.12*(broad-.5)+.10*(soil-.5)+.08*(fine-.5);
    c*=1.+(.34*grit-.17)*seen;
    c*=1.-.5*joint(d,.006,max(w,.004))*sharp(.2,w);
    c*=1.+.16*smoothstep(.55,.8,noise(vec2(m.x*3.,m.x*.7+m.y*9.)))-.14*smoothstep(.6,.85,noise(g*3.1+27.));
    tilt=(vec2(noise(g*6.),noise(g*6.+3.))-.5)*.2*seen;
    rough=.72;
  }else if(code<33.5){
    // Cast iron with raised studs.
    vec2 l=fract(m/.05)-.5;
    float stud=1.-smoothstep(.22,.34,max(abs(l.x),abs(l.y)));
    c*=mix(.92,.72+.5*stud,sharp(.06,w))*(.85+.3*soil);
    tilt=shoulder(l,vec2(.05),.014)*.5*sharp(.05,w);
    rough=.5;
  }else if(code<34.5){
    float bar=abs(fract(m.x/.042)-.5);
    c*=mix(.6,smoothstep(.14,.24,bar)*1.1+.08,sharp(.05,w));
    rough=.55;
  }else if(code<35.5){
    // White lines wear through on the stones that stand proud. A coloured coat only pales a little: soft and broad, never in spots.
    float coat=smoothstep(.05,.12,max(c.r,max(c.g,c.b))-min(c.r,min(c.g,c.b)));
    float worn=smoothstep(.50,.78,noise(g*2.1)*.55+noise(g*13.)*.45+.12*(grit-.5))*(.5*(1.-smoothstep(.05,.2,w))+.14*smoothstep(.05,.2,w));
    c=mix(c*mix(.90+.12*soil,.93+.08*broad+.05*(fine-.5)+(.10*grit-.05)*seen,coat),vec3(.36,.35,.34),mix(worn,.05+.05*broad,coat));
  }else{
    // Tram rails: near the eye the steel shows its own grey, further off it mirrors the sky.
    float low=viewEye.w>.5?atan(viewEye.y-world.y,max(length(p-viewEye.xz),1e-3)):viewTilt,steel=smoothstep(.22,.38,c.r);
    c*=mix(1.,.84+.18*soil+.08*fine,steel);
    c=mix(c,vec3(.78,.78,.77),steel*(1.-smoothstep(.03,.30,low))*.85);
    rough=.42;
  }
  tilt=vec2(tilt.x*along.x-tilt.y*along.y,tilt.x*along.y+tilt.y*along.x);
  N=normalize(vec3(-tilt.x,1.,-tilt.y));

  return c;
}
`;

// What the survey leaves out keeps the map's shapes: bare ground becomes mosaic, and pale paving takes the measured
// tone of the stones beside it. The map's asphalt and red cycle lanes become the road's asphalt.
const unsurveyed = `
  code=given();
  if(code<.5&&distance(albedo,vec3(.553,.549,.533))<.03){code=26.;c=vec3(.427,.416,.396);}
  else if(code==6.){code=27.;c=vec3(.39,.38,.36);}
  else if(code>=8.&&code<10.){code=24.;c=vec3(.251,.247,.239);}
  else if((code>=6.&&code<7.)||(code>=10.&&code<12.)||(code>=14.&&code<15.))c*=mix(1.,.62,smoothstep(.5,.7,dot(c,vec3(.3,.6,.1))));`;

const PATCHES: readonly (readonly [find: string, put: string])[] = [
  ["flat in float code;", "flat in float code;\nfloat given(){return code;}\nfloat laid;\n#define code laid"],
  ["  vec3 c=albedo;", "  vec3 c=albedo;" + unsurveyed],
  // The paving's own function, before the shader's body.
  ["void main(){\n  vec2 p=world.xz,", chunk + "void main(){\n  vec2 p=world.xz,"],
  ["  float px=max(length(fwidth(p)),1e-4);", "  float px=max(length(fwidth(p)),1e-4);\n  squareWide=fwidth(onSquare(p));"],
  ["  fragColor=vec4(skyTint(lit),1.);", `  if(nightGlow>0.&&code!=1.)lit=squareSpill(lit,c,onSquare(p),nightGlow,lamp.x);
  fragColor=vec4(skyTint(lit),1.);`],
  // Surveyed codes skip the older patterns and their normal maps.
  ["  if(code<.5){\n    c*=.94", "  bool surveyed=code>23.5;\n  if(surveyed){\n  }else if(code<.5){\n    c*=.94"],
  ["if(ancientMaterial<2.5)c=sampleGroundSurface(c,code,u,grain,obs,surfN,surfRough);",
    "if(surveyed)c=surveyPaving(c,u,p,px,grain,surfN,surfRough);\n  else if(ancientMaterial<2.5)c=sampleGroundSurface(c,code,u,grain,obs,surfN,surfRough);"],
  // A polished granite crown reflects some sky light at grazing angles, particularly in the wheel paths.
  ["  vec2 lamp=lightAt(world);", `  if(code>36.5&&viewEye.w>.5){
    float glance=1.-smoothstep(.10,.64,normalize(viewEye.xyz-world).y);
    float polish=1.-smoothstep(.48,.82,surfRough);
    vec3 shine=(code==${SettRoad.across}.||code>=${SettRoad.short}.)?vec3(.075):vec3(.11,.18,.27);
    lit+=c*shine*glance*polish*obs*(1.-nightGlow);
  }
  vec2 lamp=lightAt(world);`],
  // The street granite is nearly neutral, including in the shade. Keep the lamp colour on lit stones.
  ["  fragColor=vec4(skyTint(lit),1.);", `  if(code==${SettRoad.across}.||code>=${SettRoad.short}.){
    float value=dot(lit,vec3(.299,.587,.114));
    lit=mix(lit,value*vec3(1.014,1.,.992),.94*(1.-nightGlow));
  }
  fragColor=vec4(skyTint(lit),1.);`],
  ["if((code>22.5||", "if(((code>22.5&&!surveyed)||"],
  ["code==14.||code==17.)){\n    // Keep", "code==14.||code==17.||surveyed)){\n    // Keep"],
];

/** The detailed ground shader with the surveyed paving in it. */
export function surveyGround(source: string): string {
  return PATCHES.reduce((text, [find, put]) => {
    const at = text.indexOf(find);
    if (at < 0 || text.includes(find, at + 1)) throw new Error("The ground shader no longer holds: " + find.slice(0, 40));
    return text.slice(0, at) + put + text.slice(at + find.length);
  }, source);
}
