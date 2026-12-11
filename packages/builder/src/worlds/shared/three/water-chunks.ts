// GLSL3 chunks for the water of a real map (ground-shader.ts): ripples that drift on the session's own clock, the wake
// behind each boat drawn on it, and what the surface mirrors: the sky high over it and, low over it, the house fronts
// and trees along the far quay, mixed by how steeply the mirrored ray climbs (Schlick's Fresnel). Needs the noise of
// the ground shader and the sun chunk's uniforms. Plain strings: no three.js import.

// Boats whose wakes a frame draws at most (scene-frame.ts WaterFrame).
export const WAKES = 8;

export const waterChunk = `uniform vec4 waterWakes[${WAKES}];
uniform float waterClock;
uniform vec4 viewEye;
// The slope (x, z) of two trains of small waves drifting across each other, fading out as they shrink under a pixel.
vec2 waterRipples(vec2 p,float px){
  float fine=sharp(.9,px);
  if(fine<.01)return vec2(0.);
  vec2 a=p*vec2(.8,1.9)+vec2(waterClock*.23,waterClock*.11);
  vec2 b=vec2(p.x*1.7-p.y*.6,p.y*1.1+p.x*.5)-vec2(waterClock*.17,-waterClock*.19);
  float na=noise(a),nb=noise(b);
  vec2 slope=vec2(noise(a+vec2(.12,0.))-na,noise(a+vec2(0.,.12))-na)*1.6
    +vec2(noise(b+vec2(.12,0.))-nb,noise(b+vec2(0.,.12))-nb)*1.2;
  return slope*fine*3.;
}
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
  return mix(lit,mirrored,clamp(fresnel,0.,.7));
}`;
