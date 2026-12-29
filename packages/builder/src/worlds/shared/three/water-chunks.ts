// GLSL3 chunks for the water of a real map (ground-shader.ts): how far its small waves have drifted on the session's own clock, the wake
// behind each boat drawn on it, and what the surface mirrors: the sky high over it and, low over it, the house fronts
// and trees along the far quay, mixed by how steeply the mirrored ray climbs (Schlick's Fresnel). Needs the noise of
// the ground shader and the sun chunk's uniforms. Plain strings: no three.js import.

// Boats whose wakes a frame draws at most (scene-frame.ts WaterFrame).
export const WAKES = 8;

export const waterChunk = `uniform vec4 waterWakes[${WAKES}];
uniform float waterClock;
uniform vec4 viewEye;
uniform float materialPass;
uniform float amsterdamWater;
// How far the small waves have drifted with the wind: a slow walk the water's clock takes, so they move without new noise.
vec2 waterDrift(){return vec2(waterClock*.21,waterClock*.09);}
// The wakes of the boats at p: their slope (x, z) and the foam along their middles. A wake is the V a moving hull
// leaves, its arms some 19 degrees off the boat's line, with a churned trail between them, all fading astern.
vec3 waterWakes3(vec2 p){
  vec3 w=vec3(0.);
  for(int i=0;i<${WAKES};i++){
    vec4 b=waterWakes[i];
    if(b.z==0.&&b.w==0.)continue;
    vec2 d=p-b.xy,ahead=b.zw,side=vec2(-ahead.y,ahead.x);
    float back=-dot(d,ahead)-3.,across=dot(d,side);
    if(back<-1.||back>26.)continue;
    float fade=exp(-max(back,0.)*.11)*smoothstep(-1.,1.,back);
    float arm=abs(abs(across)-.34*back-.5);
    float crest=exp(-arm*arm*3.)*fade;
    float trail=exp(-across*across/(.5+.09*max(back,0.)))*fade;
    float wave=sin(back*4.2-waterClock*2.6);
    w.xy+=side*sign(across)*crest*wave*1.4+ahead*trail*sin(back*2.3+across*3.-waterClock*3.1)*.7;
    w.z+=trail*.32+crest*max(wave,0.)*.14;
  }
  return w;
}
// The water's colour once lit: what it mirrors over its own colour, by the angle the eye meets it at.
vec3 waterMirror(vec3 lit,vec3 world,vec2 slope,vec2 away,float tilt,vec3 facade){
  vec3 V=viewEye.w>.5?normalize(viewEye.xyz-world):normalize(vec3(-away.x*cos(tilt),sin(tilt),-away.y*cos(tilt)));
  // The ripples tilt the mirror less than they tilt the light on the water: a mirror that followed them fully would break
  // the far fronts into stripes.
  vec3 N=normalize(vec3(-slope.x*.1,1.,-slope.y*.1));
  vec3 R=reflect(-V,N);
  float fresnel=.02+.98*pow(1.-max(dot(N,V),0.),5.);
  vec3 sky=mix(sunSkyTint,sunAmbient,.35)*(.9+.3*sunGrade.w);
  // The far quay's fronts and trees fill the low half of what the water mirrors; the sky fills the rest.
  vec3 mirrored=mix(facade,sky,smoothstep(.03,.4,R.y));
  if(materialPass>.5){
    float day=1.-clamp(nightGlow,0.,1.);
    vec3 deepLit=lit*vec3(.68,.79,.82);
    float f2=clamp(.08+.80*pow(1.-max(dot(N,V),0.),3.6),.08,.82)*mix(.22,1.,day);
    return mix(deepLit,mirrored,f2);
  }
  return mix(lit,mirrored,clamp(fresnel,0.,.7));
}`;

// The planar pass stores colour with alpha coverage. Uncovered pixels reflect the sky.
// The quay shadow is already a ribbon of darker vertex paint along the mapped bank.
export const canalChunk = `
uniform sampler2D canalMirror;
uniform vec2 mirrorSize;
uniform vec2 mirrorShift;
uniform float mirrorStrength;
uniform bool sunkenCanal;
uniform bool planarWater;
uniform sampler2D waterNormal;
uniform highp sampler2D mirrorDepth;
uniform highp mat4 mirrorProject;
uniform highp mat4 mirrorInverse;

// Detailed-look planar canal water: calm dark brown-green body, two slow wind-stretched mipmapped normal maps
// weakened near the quay wall, Fresnel mix with sky only at flat angles, distance-growing reflection blur,
// and long soft vertical streaks for lit windows and street lamps at dusk and night.
vec3 planarCanalWater(vec3 water,vec2 p,vec2 waves,float px,float shadowVis){
  vec3 eye=viewEye.w>.5?normalize(viewEye.xyz-world):normalize(vec3(-viewAway.x*cos(viewTilt),sin(viewTilt),-viewAway.y*cos(viewTilt)));
  float viewDist=viewEye.w>.5?length(viewEye.xyz-world):25.;
  float day=1.-clamp(nightGlow,0.,1.);
  // Wind-stretched coordinates so ripples align calmly across the canal; fine ripples in the first 15 m.
  vec2 wDir=vec2(.86,.51),wSide=vec2(-.51,.86);
  vec2 wp=vec2(dot(p,wDir),dot(p,wSide));
  vec2 n1=texture(waterNormal,wp*vec2(.28,.82)+vec2(waterClock*.018,waterClock*.008)).rg-.5;
  vec2 n2=texture(waterNormal,wp*vec2(.64,1.76)+vec2(-waterClock*.013,waterClock*.022)+vec2(.37,.71)).rg-.5;
  vec2 n3=texture(waterNormal,wp*vec2(1.28,3.45)+vec2(waterClock*.021,-waterClock*.015)+vec2(.61,.23)).rg-.5;
  float distFade=1.-smoothstep(.04,.32,px);
  float nearFine=(1.-smoothstep(3.5,8.0,viewDist))*distFade;
  vec4 clip=mirrorProject*vec4(world,1.);
  vec2 uv=clip.xy/max(clip.w,1e-4)*.5+.5;
  float activeMirror=mirrorStrength*step(1e-4,clip.w);
  float travel=10.;
  if(activeMirror>0.){
    float depth=texture(mirrorDepth,clamp(uv,vec2(.002),vec2(.998))).r;
    if(depth<1.){
      vec4 hit=mirrorInverse*vec4(vec3(uv,depth)*2.-1.,1.);
      travel=clamp((hit.y/hit.w-world.y)/max(.08,eye.y),0.,12.);
    }
  }
  // Ripples weaken right next to the brick quay wall and moored boat hulls.
  float quayCalm=smoothstep(.05,1.45,travel);
  vec2 rawSlope=(n1*.062+n2*.046*distFade+n3*.034*nearFine)*mix(.22,1.,quayCalm)+waves*.014;
  vec2 slope=wDir*rawSlope.x+wSide*rawSlope.y;
  vec3 normal=normalize(vec3(-slope.x,1.,-slope.y));
  vec3 reflDir=reflect(-eye,normal);
  vec3 sky=skyAir.z>.5?skyLookup(reflDir):sunSkyTint;
  sky=mix(sky,sunAmbient,.22)*mix(vec3(.90,.96,1.04),vec3(.96,.94,.89),day);
  vec3 bankFallback=mix(vec3(.18,.16,.13),sky,smoothstep(.04,.36,reflDir.y))*mix(.35,1.,day);
  vec3 reflection=bankFallback;
  float reflAlpha=0.;
  vec3 nightStreak=vec3(0.);
  if(activeMirror>0.){
    vec2 right=vec2(-viewAway.y,viewAway.x);
    vec2 shift=vec2(-dot(slope,right)*max(.20,eye.y),dot(slope,viewAway));
    vec2 footprint=vec2(length(dFdx(p)),length(dFdy(p))*max(.08,eye.y));
    vec2 ripple=shift*(.19*travel/(1.+travel*.22))/(mirrorSize*max(footprint,vec2(.0001)));
    ripple=clamp(ripple,vec2(-.012,-.020),vec2(.012,.020))*mix(.18,1.,quayCalm);
    vec2 baseUv=clamp(uv+ripple,vec2(.002),vec2(.998));
    // Blur grows smoothly with reflection travel height and camera distance.
    float distBlur=clamp(.0010+.00105*travel+.00014*viewDist,.0010,.015);
    vec2 bx=vec2(distBlur*.45,0.);
    vec2 by=vec2(0.,distBlur*1.35+abs(rawSlope.y)*.012);
    vec4 s0=texture(canalMirror,baseUv);
    vec4 s1=texture(canalMirror,clamp(baseUv+by,vec2(.002),vec2(.998)));
    vec4 s2=texture(canalMirror,clamp(baseUv-by,vec2(.002),vec2(.998)));
    vec4 s3=texture(canalMirror,clamp(baseUv+bx,vec2(.002),vec2(.998)));
    vec4 s4=texture(canalMirror,clamp(baseUv-bx,vec2(.002),vec2(.998)));
    vec3 c0=s0.rgb+sky*(1.-s0.a),c1=s1.rgb+sky*(1.-s1.a),c2=s2.rgb+sky*(1.-s2.a);
    vec3 c3=s3.rgb+sky*(1.-s3.a),c4=s4.rgb+sky*(1.-s4.a);
    vec3 blurred=c0*.36+(c1+c2)*.20+(c3+c4)*.12;
    reflAlpha=s0.a*.36+(s1.a+s2.a)*.20+(s3.a+s4.a)*.12;
    // Mirrored walls near the bank absorb light in water so the waterline stays distinct (25-35% darker than the wall).
    float nearBankAtten=mix(.74,.96,smoothstep(.15,2.4,travel));
    reflection=mix(sky,blurred,activeMirror)*mix(1.,nearBankAtten,day*reflAlpha);
    // At dusk and night, stretch lit windows and lamps vertically into long soft rippled streaks.
    if(nightGlow>.01){
      vec3 acc=vec3(0.);
      float wSum=0.;
      for(int i=-4;i<=4;i++){
        float fi=float(i);
        float dy=fi*(.012+.0028*abs(fi));
        float dx=sin(fi*1.9+wp.y*3.6-waterClock*.65)*(.0018+.0055*abs(rawSlope.x));
        vec4 ns=texture(canalMirror,clamp(baseUv+vec2(dx,dy),vec2(.002),vec2(.998)));
        float lum=max(ns.r,max(ns.g,ns.b));
        // Lamps and lit rooms are warm. A pale wall in cool moonlight is as bright, but it is no light.
        float glow=smoothstep(.22,.78,lum)*smoothstep(.1,.35,(ns.r-ns.b)/max(lum,.001))*ns.a;
        float wt=exp(-fi*fi*.11);
        acc+=ns.rgb*glow*wt;
        wSum+=wt;
      }
      float ripBand=.72+.28*sin(wp.y*7.5+n1.y*5.-waterClock*.9)*distFade;
      nightStreak=(acc/max(wSum,.001))*nightGlow*ripBand*1.45*activeMirror;
    }
  }
  // Deep Amsterdam canal water. An air photo of these canals shows it nearly black with a little of the blue sky; from a
  // quay it is dark brown. After dark it keeps the tone the night was set with.
  vec3 dayScatter=mix(vec3(.84,.88,.82),clamp(sunAmbient*1.08+sunColor*.40,vec3(.82),vec3(1.14)),.55);
  vec3 lightMod=mix(vec3(.24,.28,.33),dayScatter,day);
  vec3 deepBody=mix(vec3(.198,.196,.150),vec3(.112,.116,.114),day)*lightMod*(.96+.08*n1.x);
  // Direct sunlight brightens the turbid water a little; shaded canals stay deep.
  deepBody*=mix(vec3(.95),vec3(1.24,1.20,1.12),shadowVis*day);
  deepBody*=1.+1.3*smoothstep(.5,.95,eye.y)*day; // Straight from above one sees the light the turbid water gives back.
  deepBody+=sky*.13*(1.-day); // After dark the turbid water holds the glow of the whole sky, from every angle.
  float ndv=clamp(dot(normal,eye),0.,1.);
  // Bright sky reflects mainly at flat grazing angles; Fresnel mixes mirrored banks into darker water by view angle.
  float skyFresnel=clamp(mix(.03,.09,day)+mix(.88,.85,day)*pow(1.-ndv,4.6),.03,.86);
  float objFresnel=clamp(.22+.62*pow(1.-ndv,2.5),.22,.82);
  float reflMix=mix(skyFresnel,objFresnel,reflAlpha);
  vec3 result=mix(deepBody,reflection,reflMix)+nightStreak;
  // Thin dark wet line right where the water meets the brick quay wall.
  float wetLine=mix(.56,1.,smoothstep(.0,.22,travel));
  return result*wetLine;
}

// The water below a quay sees the underside of bridges and the trees above
// them. A ripple cannot move the point where a wall meets the water.
vec3 quayWater(vec3 water,vec2 p,vec2 waves,float px,float shadowVis){
  vec3 eye=viewEye.w>.5?normalize(viewEye.xyz-world):vec3(-viewAway.x*cos(viewTilt),sin(viewTilt),-viewAway.y*cos(viewTilt));
  vec2 drift=waterDrift();
  // Filter in world units. The long waves survive the aerial view. Small
  // cross ripples and boat wakes tilt the same normal as the sun glint.
  float crossWave=texture(streetTile,(p+drift*.31)*vec2(.09,.27)).g-.5;
  float alongWave=texture(streetTile,(p.yx-drift*.22)*vec2(.16,.39)).g-.5;
  vec2 chop=vec2(texture(streetTile,(p-drift*.53)*vec2(.24,.91)).g-.5,
                 texture(streetTile,(p.yx+drift)*vec2(.35,.76)).g-.5);
  vec2 slope=.12*vec2(alongWave,crossWave)+.16*chop*sharp(.26,px)+.032*waves;
  vec3 normal=normalize(vec3(-slope.x,1.,-slope.y));
  float grazing=1.-clamp(dot(normal,eye),0.,1.);
  float fresnel=.055+.86*pow(grazing,4.2);
  vec3 sky=skyAir.z>.5?skyLookup(reflect(-eye,normal)):sunSkyTint;
  sky=mix(sky,sunAmbient,.24)*vec3(.97,.94,.89);
  vec3 reflection=sky;
  float contact=0.;
  if(mirrorStrength>0.){
    vec2 uv=gl_FragCoord.xy/mirrorSize;
    uv.y=1.-uv.y;
    uv+=mirrorShift;
    float depth=texture(mirrorDepth,uv).r;
    vec4 hit=mirrorInverse*vec4(vec3(uv,depth)*2.-1.,1.);
    float travel=depth>=1.?12.:clamp((hit.y/hit.w-world.y)/max(.08,eye.y),0.,12.);
    contact=(1.-smoothstep(.0,.85,travel))*mirrorStrength;
    // Project the wave tilt onto the horizontal and vertical screen axes.
    // The pixel footprint converts travel in scene units to a UV offset.
    vec2 right=vec2(-viewAway.y,viewAway.x);
    vec2 shift=vec2(-dot(slope,right)*max(.18,eye.y),dot(slope,viewAway));
    vec2 footprint=vec2(length(dFdx(p)),length(dFdy(p))*max(.08,eye.y));
    // Limit the angular spread of distant silhouettes, even in a boat's wake.
    vec2 ripple=shift*(.6*travel/(1.+travel*.1))/(mirrorSize*max(footprint,vec2(.0001)));
    vec4 reflected=texture(canalMirror,uv+ripple);
    reflection=mix(sky,reflected.rgb+sky*(1.-reflected.a),mirrorStrength);
  }
  // Diffuse skylight penetrates turbid water even behind the trees. Only
  // the direct contribution follows the cast shadow, never the reflection.
  float dutchAir=amsterdamWater>.5?smoothstep(.35,.75,eye.y):0.;
  vec3 scatter=mix(sunShadeWith(albedo,0.,1.),water,.38);
  vec3 body=scatter*mix(vec3(.93,.68,.59),vec3(.86,.76,.90),dutchAir)*(1.+.14*crossWave);
  float reflMix=clamp(mix(fresnel,max(fresnel,.24),dutchAir),0.,.86);
  vec3 result=mix(body,reflection,reflMix);
  if(sunDir.y>.005&&sunGrade.x>.005){
    float gloss=max(dot(normal,normalize(eye+sunDir)),0.);
    result+=sunColor*shadowVis*sunGrade.x*(.12*pow(gloss,38.)+.8*pow(gloss,280.));
  }
  return result*(1.-.24*contact);
}

vec3 canalWater(vec3 water,vec2 p,vec2 waves,float px,float shade,float bank){
  vec3 deep=water*vec3(.62,.86,.89);
  float swell=texture(streetTile,p*.083).g;
  vec3 body=mix(deep,water,.18+.57*swell);
  body*=.88+.24*shade;
  if(materialPass>.5){
    float day=1.-clamp(nightGlow,0.,1.);
    vec3 richDeep=water*vec3(.38,.56,.60);
    vec3 richBody=mix(richDeep,water*vec3(.70,.82,.84),.14+.48*swell)*(.86+.26*shade);
    vec3 eye=viewEye.w>.5?normalize(viewEye.xyz-world):normalize(vec3(-viewAway.x*cos(viewTilt),sin(viewTilt),-viewAway.y*cos(viewTilt)));
    // Filtered two-band wave slope: macro swells stay crisp at aerial LOD; fine chop fades smoothly with px.
    vec2 drift=waterDrift();
    float macroA=texture(streetTile,(p+drift*.35)*vec2(.26,.09)).g-.5;
    float macroB=texture(streetTile,(p.yx-drift*.28)*vec2(.19,.11)).g-.5;
    vec2 flow=p+drift*.48;
    float crest=texture(streetTile,flow*vec2(1.34,.26)).g-.5;
    float chop=texture(streetTile,(p.yx-drift)*vec2(.84,.37)).g-.5;
    float fineScale=sharp(.19,px);
    float tilt=(crest+.58*chop)*fineScale+(macroA+.65*macroB)*.42;
    vec3 Nw=normalize(vec3(-(macroA*.22+waves.x*.08+chop*.14*fineScale),1.,-(macroB*.22+waves.y*.08+crest*.14*fineScale)));
    float ndv=clamp(dot(Nw,eye),0.,1.);
    float fresnel=clamp(.09+.82*pow(1.-ndv,3.4),.09,.84);
    vec3 sky=mix(sunSkyTint,sunAmbient,.22)*(.92+.22*sunGrade.w);
    vec3 reflection=sky;
    if(mirrorStrength>0.){
      vec2 uv=gl_FragCoord.xy/mirrorSize;
      uv.y=1.-uv.y;
      uv+=mirrorShift;
      vec2 ripple=vec2(chop*.016*fineScale+macroB*.006+waves.x*.0015,tilt*.062+waves.y*.004);
      vec2 spread=vec2(.001,.003+.014*abs(tilt));
      vec4 facade=texture(canalMirror,uv+ripple)*.48+
        (texture(canalMirror,uv+ripple+spread)+texture(canalMirror,uv+ripple-spread))*.26;
      vec3 mirrorCol=facade.rgb+sky*(1.-facade.a);
      reflection=mix(sky,mirrorCol,clamp(mirrorStrength,0.,1.));
    }
    float reflShare=clamp(fresnel*mix(.22,1.,day),0.,.82);
    vec3 result=mix(richBody,reflection*vec3(.86,.94,.99),reflShare);
    // Subtle filtered sun shimmer along macro+fine wave slopes without aliasing.
    if(sunDir.y>.01&&day>.01){
      vec3 H=normalize(eye+sunDir);
      float ndh=max(dot(Nw,H),0.);
      float glint=pow(ndh,36.)*.34+pow(ndh,10.)*.10;
      result+=sunColor*glint*day*(.35+.65*fresnel);
    }
    return result*mix(1.,.54,bank);
  }
  if(mirrorStrength<=0.)return body;
  vec3 eye=viewEye.w>.5?normalize(viewEye.xyz-world):vec3(-viewAway.x*cos(viewTilt),sin(viewTilt),-viewAway.y*cos(viewTilt));
  vec2 uv=gl_FragCoord.xy/mirrorSize;
  uv.y=1.-uv.y;
  uv+=mirrorShift;
  // Cross two moving wave trains. Use the filtered noise channel so small crests
  // converge to their mean under foreshortening. Spread the reflection along the waves.
  vec2 flow=p+waterDrift()*.48;
  float crest=texture(streetTile,flow*vec2(1.34,.26)).g-.5;
  float chop=texture(streetTile,(p.yx-waterDrift())*vec2(.84,.37)).g-.5;
  float tilt=(crest+.58*chop)*sharp(.19,px);
  vec2 ripple=vec2(chop*.021+waves.x*.0015,tilt*.084+waves.y*.004);
  vec2 spread=vec2(.001,.004+.018*abs(tilt));
  vec4 facade=texture(canalMirror,uv+ripple)*.48+
    (texture(canalMirror,uv+ripple+spread)+texture(canalMirror,uv+ripple-spread))*.26;
  vec3 sky=mix(sunSkyTint,sunAmbient,.26)*(.88+.19*sunGrade.w);
  vec3 reflection=facade.rgb+sky*(1.-facade.a);
  float grazing=1.-clamp(eye.y+.027*waves.y+.33*tilt,0.,1.);
  float fraction=(.12+.55*grazing*grazing)*mirrorStrength;
  vec3 result=mix(body,reflection*vec3(.84,.94,.98),fraction);
  return result*mix(1.,.68,bank);
}`;
