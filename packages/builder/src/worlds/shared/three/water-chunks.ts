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
uniform highp sampler2D mirrorDepth;
uniform highp mat4 mirrorInverse;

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
