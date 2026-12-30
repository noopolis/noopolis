// The lawns of the real Doral, added to the detailed ground shader (ground-shader.ts) the way a survey adds its paving:
// standing blades worked out along the look of each pixel, clumps and dry straws, at their true size. Sizes are in metres.

const chunk = `
vec3 courtFinish(vec3 paint,vec2 p){
  vec2 m=(p-vec2(-217.1,66.45))*2.4;
  float footprint=max(length(dFdx(m)),length(dFdy(m)));
  float fine=(noise(m*114.)-.5)*(1.-smoothstep(.004,.016,footprint));
  float sand=(noise(m*31.)-.5)*(1.-smoothstep(.016,.064,footprint));
  float grit=(noise(m*15.)-.5)*(1.-smoothstep(.04,.13,footprint));
  if(paint.r>.47)return paint*.92;
  return paint*(.83+.095*fine+.072*sand+.042*grit);
}
vec3 bunkerFinish(vec3 sand,vec2 m){
  float along=dot(m,vec2(.8,.6))+.17*sin(m.y*.79)+.035*noise(m*.9);
  float rake=cos(along*69.)*(1.-smoothstep(.011,.049,fwidth(along)));
  return sand*(.79+.085*noise(m*.62)+.067*noise(m*43.)+.07*rake);
}
float lawnTop(vec2 m,float near){return mix(noise(m*54.+5.),noise(m*136.)*.78+noise(m*57.+5.)*.22,near);}
float evening(){return max(smoothstep(.08,.45,sunGrade.y),smoothstep(.1,.5,nightGlow));}
vec3 doralLawn(vec3 c,vec2 p){
  vec2 m=p*2.4,dx=dFdx(m),dy=dFdy(m);
  // Upright blades stay sharp across the look long after the flat ground has blurred along it.
  float w=min(length(dx),length(dy)),near=1.-smoothstep(.003,.010,w),seen=1.-smoothstep(.010,.036,w);
  float clump=noise(m*6.8),patchy=noise(m*.41+9.)*.6+noise(m*.12)*.4;
  float swath=dot(m,vec2(.92,.392))*.748;
  float nap=smoothstep(-.44,.44,sin(swath+.09*noise(m*.15)))-.5;
  float stripe=1.+.118*nap*sharp(3.6,max(length(dx),length(dy)));
  float shade=1.;
  vec2 at=m;
  if(seen>.01&&viewEye.w>.5){
    vec3 to=(viewEye.xyz-world)*2.4;
    vec2 run=to.xz/max(to.y,.25);
    run*=min(1.,16./max(length(run),1e-3));
    float jitter=hash(gl_FragCoord.xy),h=0.;
    for(int i=0;i<12;i++){
      h=1.-(float(i)+jitter)/12.;
      at=m+run*(.023*h);
      if(lawnTop(at,near)>.18+.72*h)break;
    }
    float own=hash(floor(at*123.)+3.),straw=step(.978,hash(floor(at*62.)+11.));
    shade=mix(1.,(.69+.56*h)*(.85+.30*own)*1.04,seen);
    c=mix(c,c*vec3(1.75,1.28,1.25),straw*seen*.6);
    c=mix(c,c*vec3(1.10,1.05,.80),own*h*seen);
  }
  shade*=stripe*(1.+.13*(clump-.5)*sharp(.15,w))*(.935+.13*patchy);
  // Sunny grass is a pale yellow green, evening grass a deep one; both drift from patch to patch.
  float eve=evening(),drift=noise(m*.23+31.)*.6+noise(m*.9+4.)*.4;
  return c*mix(vec3(.87,.86,.96),vec3(.52,.55,.62),eve)*mix(vec3(.94,.99,1.03),vec3(1.07,1.01,.94),smoothstep(.25,.75,drift))*shade;
}
`;

const PATCHES: readonly (readonly [find: string, put: string])[] = [
  ["void main(){\n  vec2 p=world.xz,", chunk + "void main(){\n  vec2 p=world.xz,"],
  ["  if(code<.5){\n    c*=.94", "  bool turf=(code>1.5&&code<2.5)||(code>3.5&&code<4.5);\n  bool courtPaint=code==16.&&all(lessThan(abs(p-vec2(-217.1,66.45)),vec2(8.9,16.3)));\n  bool sandBed=code==5.&&world.y>.3105&&albedo.r>albedo.b+.14;\n  if(courtPaint){\n    c=courtFinish(albedo,p);\n  }else if(sandBed){\n    c=bunkerFinish(albedo,p*2.4);\n  }else if(turf){\n    c=doralLawn(albedo,p);\n  }else if(code<.5){\n    c*=.94"],
  ["if(ancientMaterial<2.5)c=sampleGroundSurface(", "if(!turf&&!courtPaint&&!sandBed&&ancientMaterial<2.5)c=sampleGroundSurface("],
  ["if(obs>.001&&!(code>.5&&code<1.5))lit+=groundSheen(", "if(!courtPaint&&obs>.001&&!(code>.5&&code<1.5))lit+=groundSheen("],
  // Grass keeps its green in the gold of the evening and in the blue of the shade, pale paving does not turn pink and the asphalt of a clear noon stays grey.
  ["vec3 lit=sunShade(c,code>.5&&code<1.5?vec3(0.,1.,0.):groundN,true,shadowVis);",
    "vec3 lit=sunShade(c,code>.5&&code<1.5?vec3(0.,1.,0.):groundN,true,shadowVis);\n"
    + "  if(code<.5||code>1.5){vec3 light=lit/max(c,vec3(.002));lit=c*mix(vec3(dot(light,vec3(.3,.6,.1))),light,turf?.3:.55);if(code>7.5&&code<8.5)lit*=mix(.62,1.,evening());if((code>5.5&&code<6.5)||(code>9.5&&code<14.5&&abs(code-13.)>.5))lit=mix(lit,vec3(1.10,.99,.81)*dot(lit,vec3(.3,.6,.1)),sunGrade.y*(1.-nightGlow));}"],
];

/** The detailed ground shader with Doral's lawns in it. */
export function doralLawnGround(source: string): string {
  return PATCHES.reduce((text, [find, put]) => {
    const at = text.indexOf(find);
    if (at < 0 || text.includes(find, at + 1)) throw new Error("The ground shader no longer holds: " + find.slice(0, 40));
    return text.slice(0, at) + put + text.slice(at + find.length);
  }, source);
}
