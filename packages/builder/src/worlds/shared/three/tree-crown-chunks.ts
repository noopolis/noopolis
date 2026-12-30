// The Detailed look's crowns. A leaf plane carries a spray of small leaves, never smaller than a few points of the picture,
// and the light in a crown falls with the way it takes through the leaves. Near trees and cards share both.
// The levels come from photos of elms, limes, planes and ashes in summer sun: the shaded side of a crown is a fifth to an
// eighth as bright as the leaves in the sun. Plain strings: no three.js import.

// A bush or a hedge is one bough (no tree is below 2.35 m); overhead Amsterdam cards blend fine-leaf grain and calm bough.
const light = `float crownBough(vec3 p){
  p=p*4.03+1.3*sin(p.zxy*1.82);
  return smoothstep(-.55,.5,sin(p.x)*sin(p.y+1.)+sin(p.y*.8)*sin(p.z+2.)*.8);
}
vec2 crownLight(vec3 q,vec3 at,vec3 span,float grain,float fine){
  vec3 sun=sunDir/span.xyx;
  float r=length(q);
  if(r>1.) q/=r;
  float a=dot(sun,sun), b=dot(q,sun), c=min(0.,dot(q,q)-1.);
  float through=(-b+sqrt(max(0.,b*b-a*c)))/a*span.z;
  float bough=crownBough(at);
  if(span.z<2.35) bough=.2+.5*bough;
  float fb=.32*bough+.68*grain;
  return vec2(exp(-.12*through)*mix(mix(.2,1.7,bough),mix(.44,1.1,fb),fine),
    mix(mix(.55,1.05,bough),mix(.66,1.02,fb),fine)*mix(.52,1.,exp(-.55*max(0.,1.-r)*span.x*span.z))*(.8+.2*q.y));
}`;

export const crownVertexChunk = `uniform bool detailed;
uniform vec3 sunDir;
out vec3 crown;
flat out vec3 crownSpan;
vec3 crownPlace;
${light}
// A point of the tree (in its height, turned and leaning) on a sphere of radius 1 that stands for the crown. The planes of a
// near tree carry the light at their corners instead: a bough is larger than a plane, and one leaf never stands out of it.
void crownVertex(vec3 p,vec2 lean,vec3 at,bool card){
  float low=itemDeformation.z*itemDeformation.y;
  vec3 span=vec3(.5*itemTurnStep.z*itemIdle.x,.5*(1.-low),itemAtScale.w*2.4);
  crown=(p-vec3(lean.x*p.y,.5*(1.+low),lean.y*p.y))/span.xyx;
  crownSpan=span;
  crownPlace=crown;
  if(!card) crown=vec3(crownLight(crown,at,span,0.,0.),0.);
}`;

export const crownFragmentChunk = `uniform bool detailed;
in vec3 crown;
flat in vec3 crownSpan;
float crownHash(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
// The spray on a leaf plane: x is its cover, y the lightness of the leaf. The plane's coordinates run over n leaves a side
// (n in the sixteens of v), and start at another sixteen for each plane.
#ifdef TREE_DEPTH
#define SPRAYS 1
#define SPRAY_LEFT .97
#define SPRAY_SIZE .95
#else
#define SPRAYS 2
#define SPRAY_LEFT .86
#define SPRAY_SIZE 1.12
#endif
vec2 crownSpray(vec2 at,float layer){
  float n=floor(at.y/16.);
  vec2 local=vec2(mod(at.x,16.),at.y-16.*n), grown=max(abs(dFdx(at)),abs(dFdy(at)));
  float step_=min(exp2(ceil(max(0.,log2(3.*max(grown.x,grown.y))))),n), seed=floor(at.x/16.);
  float blur=min(3.,max(0.,log2(64.*max(grown.x,grown.y)/step_)));
  // The shadow pass takes one layer of somewhat larger leaves.
  for(int i=0;i<SPRAYS;i++){
    vec2 g=local/step_+(i==0 ? vec2(0.) : vec2(.5,.37));
    if(seed<0.){
      g+=.3*sin(g.yx*vec2(1.9,2.3)+seed*1.7);
      g.x+=crownHash(vec2(floor(g.y),seed));
    }
    vec2 cell=floor(g), id=cell+vec2(seed*7.,seed*3.+float(i)*31.);
    vec2 mid=(cell+.5-(i==0 ? vec2(0.) : vec2(.5,.37)))*step_/n-.5;
    float r=crownHash(id), a=6.2832*crownHash(id+3.7);
    if(step_<n && length(mid)>.2+.36*r || r>SPRAY_LEFT) continue;
    vec2 p=g-cell-.5;
    p=vec2(p.x*cos(a)-p.y*sin(a),p.x*sin(a)+p.y*cos(a))*SPRAY_SIZE+.5;
    if(p.x<0.||p.y<0.||p.x>1.||p.y>1.) continue;
    vec2 leaf=textureLod(crowns,vec3(p*.5,layer),blur).rg;
    // The leaves behind lie in the shade of the first ones, and each leaf turns its own way to the light.
    if(leaf.r>.38) return vec2(leaf.r,(i==0 ? 1. : .9)*(.88+.24*crownHash(id+9.1))*(.85+.3*leaf.g));
  }
  return vec2(0.);
}
// Summer leaves are less pure than their paint; yellow and red ones keep theirs.
vec3 crownInk(vec3 ink){
  float green=clamp((ink.g-max(.95*ink.r,ink.b))*10.,0.,1.);
  ink.r=mix(ink.r,min(ink.r,.74*ink.g),green);
  float grey=dot(ink,vec3(.299,.587,.114));
  return mix(ink,mix(vec3(grey)*vec3(.96,1.,.9),ink,.66)*1.1,green);
}`;

/** The light in the crown, after the chunks of the sun and the sky. World-locked fine leaf grain (~0.35 m and ~0.18 m sprigs). */
export const crownLightChunk = `uniform vec2 viewAway;
uniform float viewTilt;
uniform float amsterdamWater;
${light}
float crownGrain(vec2 g){
  vec2 i=floor(g),f=fract(g);f*=f*(3.-2.*f);
  return mix(mix(mix(crownHash(i),crownHash(i+vec2(1.,0.)),f.x),mix(crownHash(i+vec2(0.,1.)),crownHash(i+1.),f.x),f.y),.5,smoothstep(.8,2.4,length(fwidth(g))));
}
vec2 crownReach(bool card,float fine){
  if(!card) return crown.xy;
  vec3 q=crown+vec3(-viewAway.x*cos(viewTilt),sin(viewTilt),-viewAway.y*cos(viewTilt))*sqrt(max(0.,1.-dot(crown,crown)))*.9;
  vec2 p=world.xz+world.y*vec2(.61,-.47);
  return crownLight(q,world,crownSpan,fine>0.?.6*crownGrain(p*6.5)+.4*crownGrain(p*13.5+vec2(4.1,7.3)):0.,fine);
}`;
