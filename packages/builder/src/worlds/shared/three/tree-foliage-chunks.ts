// The Detailed look's grown trees (engines/street/three/city-grown-trees.ts): twigs with scanned leaves and scanned bark
// from trees/grown/foliage.ktx2. In a leaf picture red and green say which way each leaf faces, blue its lightness and
// alpha its cover; in a bark picture they are the relief and the lightness. Plain strings: no three.js import.

export const foliageVertexChunk = `
// What a corner of a grown tree wears: true if the corner is one.
bool foliageVertex(inout vec4 mask,inout vec2 uv,inout vec3 paint){
  if(color.b<511.) return false;
  bool wood=color.b>1023.;
  float unit=wood ? 64. : 2., v=wood ? color.b-1024. : mod(color.b,256.), picture=floor(v/unit);
  mask.x=wood ? 4. : 3.;
  mask.y=picture;
  uv=vec2(color.g,v-unit*picture);
  bark=unpackInk(itemPaletteA.y);
  bool petals=!wood && color.b>767.;
  paint=petals ? unpackInk(itemPaletteA.z) : wood || mask.z<.5 ? unpackInk(itemPaletteA.x) : itemInk;
  return true;
}
// Leaves: the sunlight left at the twig, its share of the sky and a chance of its own. Bark: the normal of its round limb.
void foliageLight(vec2 turn){
  if(color.b>1023.){
    float v=color.r-1.;
    vec2 p=vec2(floor(v/4096.),mod(v,4096.))/4095.*2.-1.;
    vec3 n=vec3(p.x,1.-abs(p.x)-abs(p.y),p.y);
    if(n.y<0.) n.xz=(1.-abs(n.zx))*vec2(n.x<0. ? -1. : 1.,n.z<0. ? -1. : 1.);
    crown=vec3(turn.x*n.x-turn.y*n.z,n.y,turn.y*n.x+turn.x*n.z);
    return;
  }
  vec3 q=crownPlace, sun=sunDir/crownSpan.xyx;
  float r=length(q);
  if(r>1.) q/=r;
  float a=dot(sun,sun), b=dot(q,sun), c=min(0.,dot(q,q)-1.);
  farAt=vec4(crownPlace+vec3(0.,.35,0.),0.);
  crown=vec3(exp(-.11*(-b+sqrt(max(0.,b*b-a*c)))/a*crownSpan.z),-color.r,fract(-color.r*913.7+dot(itemAtScale.xz,vec2(3.7,9.1))));
}
// A far tree is a picture of itself: a sheet of 4 by 4 holds four sides and the view from above of each variant. The
// other four sides are the same outlines mirrored. xy: this side's place in the sheet, zw: the one from above.
vec4 farCells(vec2 toEye,vec3 flat_,vec2 turn){
  vec2 e=vec2(turn.x*toEye.x+turn.y*toEye.y,turn.x*toEye.y-turn.y*toEye.x);
  float side=mod(floor(atan(e.y,e.x)/.7853982+.5)+8.,8.), first=itemPaletteB.w*5.;
  vec2 at=vec2(side>3.5 ? .5-position.x : .5+position.x,1.-position.y);
  vec2 above=vec2(turn.x*flat_.x+turn.y*flat_.z,turn.x*flat_.z-turn.y*flat_.x)+.5;
  float a=first+mod(side,4.), b=first+4.;
  return vec4(vec2(mod(a,4.),floor(a/4.))+clamp(at,.012,.988),vec2(mod(b,4.),floor(b/4.))+clamp(above,.012,.988))/4.;
}`;

/** The cut of a leaf picture, for the colour and the shadow pass. */
export const foliageCutChunk = `uniform highp sampler2DArray foliage;
uniform bool grown;
// Petals are the only paint with more blue than green.
float petal(vec3 paint){ return step(paint.g+.004,paint.b); }
vec4 farPictureAt(){
  if(!grown) discard;
  vec4 picture=texture(foliage,vec3(farAt.xy,farPicture-1.));
  return top>0. ? mix(picture,texture(foliage,vec3(farAt.zw,farPicture-1.)),top) : picture;
}
vec4 foliageAt(vec2 at,vec4 mask){
  if(!grown){ if(mask.x<3.5) discard; return vec4(.5,.5,.5,1.); }
  vec4 picture=texture(foliage,vec3(at,mask.y));
  if(mask.x<3.5){
    // Bare twigs are thinner than a point of the picture from a few metres on: they stay whole lines there, not dots.
    vec2 right=512.*dFdx(at), up=512.*dFdy(at);
    float most=max(dot(right,right),dot(up,up)), level=.5*log2(max(1.,most));
    // A twig seen along its flat side would draw its leaves out into strokes: it thins out instead.
    float turned=abs(right.x*up.y-right.y*up.x)/max(most,1.e-6);
    float cut=.5+.5*smoothstep(.55,.2,turned);
#ifndef TREE_DEPTH
    // Farther away the leaves of the picture melt into one patch: there each point or two is a leaf again, or a gap.
    float small=.5*log2(max(1.,min(dot(right,right),dot(up,up)))), far=smoothstep(1.,2.6,small), fine=exp2(floor(small)+1.);
    if(mask.z>.5 && far>0.){
      float a=crownHash(floor(at*512./fine)+mask.y), b=crownHash(floor(at*256./fine)+mask.y+7.), leaf_=mix(a,b,fract(small));
      cut+=far*.62*(leaf_-.5);
      picture.b*=1.+far*.8*(fract(leaf_*7.31)-.5);
    }
#endif
    if(picture.a<(mask.z<.5 ? max(.14,.36-.09*level) : cut)) discard;
  }
  return picture;
}`;

export const foliageLightChunk = `
// Fresh leaves in spring are nearly as red as green; only autumn is redder.
float leafGreen(vec3 paint){ return clamp(1.5+(paint.g-paint.r)*14.,0.,1.); }
// A leaf that went olive keeps its red, which the paint of a summer crown gives up.
vec3 leafPaint(vec3 paint){ return mix(crownInk(paint),paint*.92,smoothstep(.84,.96,paint.r/max(.01,paint.g))*step(paint.b,paint.g)); }
// Each twig has its own tone. In autumn some are still green and some brown already.
vec3 leafInk(vec3 paint){
  vec3 ink=leafPaint(paint);
  float own=crown.z, turning=(1.-leafGreen(paint))*(1.-petal(paint));
  ink=mix(ink,dot(ink,vec3(.3,.59,.11))*mix(vec3(.93,1.05,.46),vec3(1.14,.92,.55),step(.5,own)),turning*smoothstep(.28,.5,abs(own-.5)));
  // Petals are thin: a cluster is brighter than leaves, and the blue sky does not turn it lilac.
  return ink*mix(vec3(1.02,1.,1.15),vec3(1.22,1.15,1.1),petal(paint))*(1.+vec3(.07,.07,.05)*(own-.5));
}
// One look at the shadow picture is enough for a leaf: nobody sees the edge of a shadow on it.
float leafShadow(vec2 lean){
  if(sunShadowParams.x<.5) return 1.;
  highp vec3 at=sunShadowCoord.xyz*.5+.5;
  // Each leaf looks beside its place: the points of the picture would show as strips across a whole twig.
  float own=crownHash(floor(world.xy*17.)+floor(world.z*17.)*vec2(5.,9.));
  at.xy+=sunShadowParams.y*(2.6*lean+1.3*(vec2(own,fract(own*61.7))*2.-1.));
  if(min(min(at.x,at.y),min(1.-at.x,1.-at.y))<=.002 || at.z<=0. || at.z>=1.) return 1.;
  return step(at.z-sunShadowParams.w*sunBiasScale*.87,texture(sunShadowMap,at.xy).r);
}
// 1 on the pale bark of a birch, a beech or a plane.
float paleBark(vec3 paint){ return smoothstep(.45,.52,dot(paint,vec3(.3,.59,.11))); }
vec3 foliageColour(vec4 picture,vec3 paint,vec3 fresh,vec4 mask,vec3 flat_){
  vec2 lean=picture.rg*2.-1.;
  float tone=picture.b*2.;
  bool wood=mask.x>3.5;
  if(wood) paint=mix(fresh,paint,picture.a);
  // Light reaches the bottom of a furrow from its sides: it is dark, never black.
  if(wood) tone=.5+.5*tone;
  // A crown takes the light as one round body, and its leaves roughen it. A flat twig of one tone would show as a patch.
  vec3 n=wood ? normalize(crown) : normalize(.55*flat_+normalize(farAt.xyz)+.001);
  vec3 side=normalize(cross(wood ? vec3(.02,1.,.01) : vec3(.31,.9,.2),n)), up=cross(n,side);
  n=normalize(n+(wood ? 1. : 1.25)*(lean.x*side+lean.y*up));
  float d=dot(n,sunDir), sky=wood ? .62 : mask.z<.5 ? .8 : (.6+1.4*crown.y*crown.y+.75*crown.y)*(.78+.34*n.y), left=wood ? 1. : crown.x;
  bool twig=mask.z<.5;
  // A tree with white bark still has dark twigs.
  vec3 ink=wood || twig ? mix(dot(paint,vec3(.3,.59,.11))*vec3(.98,1.,.9),paint,.5-.3*paleBark(paint))*(wood ? .95*tone : 1.-.77*paleBark(paint)) : leafInk(paint)*tone;
  if(!wood && !twig) ink*=1.+vec3(.1,.03,-.06)*lean.x+.1*lean.y;
  if(nightGlow>.5) return sunShadeWithN(ink*sky,max(d,0.)*left,1.,n);
  // The sky's light in a crown has passed other leaves: it is green by then.
  vec3 c=sunShadeWithN(ink*sky*(wood || twig || petal(paint)>.5 ? vec3(1.) : mix(vec3(.98,1.,.76),vec3(.97,1.03,.83),leafGreen(paint))),0.,1.,n);
  if(sunShadowParams.x<-.5) return c;
  sunShadowSoft=0.;
  // Deep in the crown next to no sun is left: whether a shadow falls there too does not show.
  float lit=mix(1.,(wood ? sunShadowAt(max(d,0.)) : left<.05 ? 0. : leafShadow(lean)),sunGrade.x)*left;
  // A leaf lit from behind glows yellow-green: the light has passed through it.
  vec3 through=wood || twig ? vec3(0.) : ink*(petal(paint)>.5 ? vec3(1.35) : mix(vec3(1.62,1.3,.8),vec3(1.4,1.5,1.),leafGreen(paint)))*max(-d,0.);
  return c+sunToneGrade(sunColor*sunGrade.w*lit*(ink*max(d,0.)+through));
}
// The light on the picture of a far tree: the mean of what its near leaves send on.
vec3 farColour(bool leaf,float tone,vec3 paint,vec3 bark){
  vec3 up=vec3(0.,1.,0.);
  if(!leaf){
    vec3 ink=mix(vec3(dot(bark,vec3(.3,.59,.11))),bark,.55)*1.1*tone;
    return sunShadeWithN(ink*.7,.45,sunShadowAt(.5),up);
  }
  vec3 ink=leafPaint(paint)*tone;
  if(nightGlow>.5) return sunShadeWithN(ink,.4,1.,up);
  vec3 c=sunShadeWithN(ink,0.,1.,up);
  if(sunShadowParams.x<-.5) return c;
  float lit=mix(1.,sunShadowAt(.7),sunGrade.x)*crownReach(true,0.).x;
  return c+sunToneGrade(sunColor*sunGrade.w*lit*ink*(petal(paint)>.5 ? vec3(.62) : vec3(.62,.66,.33)));
}`;
