// The Detailed look's crowns. A leaf plane carries a spray of small leaves, never smaller than a few points of the picture,
// and the light in a crown falls with the way it takes through the leaves. Near trees and cards share both.
// The levels come from photos of elms, limes, planes and ashes in summer sun: the shaded side of a crown is a fifth to an
// eighth as bright as the leaves in the sun. Plain strings: no three.js import.

export const crownVertexChunk = `uniform bool detailed;
uniform vec3 sunDir;
out vec3 crown;
flat out vec3 crownFront;
flat out vec3 crownSun;
flat out vec2 crownSize;
// A point of the tree (in its height, turned and leaning) on a sphere of radius 1 that stands for the crown.
void crownVertex(vec3 p,vec2 lean,vec3 front){
  float low=itemDeformation.z*itemDeformation.y;
  vec3 half_=vec3(.5*itemTurnStep.z*itemIdle.x,.5*(1.-low),0.).xyx;
  crown=(p-vec3(lean.x*p.y,.5*(1.+low),lean.y*p.y))/half_;
  crownFront=front;
  crownSun=sunDir/half_;
  crownSize=vec2(half_.x,1.)*itemAtScale.w*2.4;
}`;

export const crownFragmentChunk = `uniform bool detailed;
in vec3 crown;
flat in vec3 crownFront;
flat in vec3 crownSun;
flat in vec2 crownSize;
float crownHash(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
// The spray on a leaf plane: x is its cover, y the lightness of the leaf. The plane's coordinates run over n leaves a side
// (n in the sixteens of v), and start at another sixteen for each plane.
vec2 crownSpray(vec2 at,float layer){
  float n=floor(at.y/16.);
  vec2 local=vec2(mod(at.x,16.),at.y-16.*n), grown=max(abs(dFdx(at)),abs(dFdy(at)));
  float step_=min(exp2(ceil(max(0.,log2(3.*max(grown.x,grown.y))))),n), seed=floor(at.x/16.);
  float blur=min(3.,max(0.,log2(64.*max(grown.x,grown.y)/step_)));
  for(int i=0;i<2;i++){
    vec2 g=local/step_+(i==0 ? vec2(0.) : vec2(.5,.37)), cell=floor(g), id=cell+vec2(seed*7.,seed*3.+float(i)*31.);
    vec2 mid=(cell+.5-(i==0 ? vec2(0.) : vec2(.5,.37)))*step_/n-.5;
    float r=crownHash(id), a=6.2832*crownHash(id+3.7);
    if(step_<n && length(mid)>.2+.36*r || r>.86) continue;
    vec2 p=g-cell-.5;
    p=vec2(p.x*cos(a)-p.y*sin(a),p.x*sin(a)+p.y*cos(a))*1.12+.5;
    if(p.x<0.||p.y<0.||p.x>1.||p.y>1.) continue;
    vec2 leaf=textureLod(crowns,vec3(p*.5,layer),blur).rg;
    // The leaves behind lie in the shade of the first ones, and each leaf turns its own way to the light.
    if(leaf.r>.38) return vec2(leaf.r,(i==0 ? 1. : .8)*(.7+.6*crownHash(id+9.1))*(.85+.3*leaf.g));
  }
  return vec2(0.);
}
// Boughs of about a metre and a half stand out of the crown, and the gaps between them are dark.
float crownBough(vec3 p){
  p=p*4.03+1.3*sin(p.zxy*1.82);
  return smoothstep(-.55,.5,sin(p.x)*sin(p.y+1.)+sin(p.y*.8)*sin(p.z+2.)*.8);
}
// x: the sunlight that is left at this point, y: the light of the sky.
vec2 crownLight(vec3 q,vec3 at){
  float r=length(q);
  if(r>1.) q/=r;
  float a=dot(crownSun,crownSun), b=dot(q,crownSun), c=min(0.,dot(q,q)-1.);
  float through=(-b+sqrt(max(0.,b*b-a*c)))/a*crownSize.y;
  float bough=crownBough(at);
  return vec2(exp(-.12*through)*mix(.4,1.6,bough),mix(.8,1.,bough)*mix(.52,1.,exp(-.55*max(0.,1.-r)*crownSize.x))*(.8+.2*q.y));
}
// Summer leaves are less pure than their paint; yellow and red ones keep theirs.
vec3 crownInk(vec3 ink){
  float green=clamp((ink.g-max(.95*ink.r,ink.b))*10.,0.,1.);
  ink.r=mix(ink.r,min(ink.r,.74*ink.g),green);
  float grey=dot(ink,vec3(.299,.587,.114));
  return mix(ink,mix(vec3(grey)*vec3(.96,1.,.9),ink,.66)*1.1,green);
}`;
