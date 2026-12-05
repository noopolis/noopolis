// The cloud layer's shaders (city-weather-passes.ts). A noise pass caches two evolving fields in one tileable texture
// (cumulus-scale and mesoscale, each at two moments the cloud pass blends between); the cloud pass marches each
// low-resolution pixel's ray through the layer, reading the weather map for how much cover, deck, towers and rain
// each place has; the shadow pass casts the same field on the ground along the sun and carries the wet ground; the
// composite stretches the clouds over the canvas.

export const passVertex = `precision highp float;
attribute vec2 corner;
varying vec2 uv;
void main(){
  uv=corner*.5+.5;
  gl_Position=vec4(corner,0.,1.);
}`;

// Gradient noise on a lattice that wraps every `per` cells in x and y, so the texture tiles; z is time.
export const noiseFragment = `precision highp float;
uniform vec4 noiseShape;
uniform vec2 noiseTime;
varying vec2 uv;
vec3 grad(vec3 c){
  vec3 p=fract(c*vec3(.1031,.1030,.0973));
  p+=dot(p,p.yxz+33.33);
  return normalize(fract((p.xxy+p.yxx)*p.zyx)*2.-1.+1e-4);
}
float corner(vec3 i,vec3 o,vec3 f,float per){
  vec3 c=i+o;
  c.xy=mod(c.xy,per);
  return dot(grad(c),f-o);
}
float noise(vec3 p,float per){
  vec3 i=floor(p),f=fract(p),u=f*f*f*(f*(f*6.-15.)+10.);
  float a=corner(i,vec3(0,0,0),f,per),b=corner(i,vec3(1,0,0),f,per),c=corner(i,vec3(0,1,0),f,per),d=corner(i,vec3(1,1,0),f,per);
  float e=corner(i,vec3(0,0,1),f,per),g=corner(i,vec3(1,0,1),f,per),h=corner(i,vec3(0,1,1),f,per),k=corner(i,vec3(1,1,1),f,per);
  return mix(mix(mix(a,b,u.x),mix(c,d,u.x),u.y),mix(mix(e,g,u.x),mix(h,k,u.x),u.y),u.z);
}
// Finer octaves evolve faster, as small eddies do.
float fbm(vec2 p,float t,float cells,float octaves){
  float s=0.,a=.5,w=0.,per=cells;
  vec3 q=vec3(p*cells,t);
  for(int o=0;o<6;o++){
    if(float(o)>=octaves)break;
    s+=a*noise(q,per);
    w+=a;
    q=vec3(q.xy*2.+vec2(17.,29.),q.z*1.7+3.1);
    per*=2.;
    a*=.5;
  }
  return clamp(.5+1.25*s/w,0.,1.);
}
void main(){
  float meso=noiseShape.y;
  gl_FragColor=vec4(fbm(uv,noiseTime.x,noiseShape.x,noiseShape.z),fbm(uv,noiseTime.y,noiseShape.x,noiseShape.z),
    fbm(uv+.37,noiseTime.x*.6+11.,meso,3.),fbm(uv+.37,noiseTime.y*.6+11.,meso,3.));
}`;

// The cloud over a ground point: x its density, y how high it reaches (a share of the layer's depth), z the rain
// falling from it, w its deck share. Cumulus are where the noise clears a threshold that falls as cover rises, so
// they grow, touch and merge into broken cloud; the deck is a smoother field that closes into a continuous layer
// with thinner and thicker patches; a shower's tower rises through either.
export const cloudColumn = `uniform sampler2D cloudNoise;
uniform sampler2D cloudAir;
uniform vec4 cloudTile;
uniform vec4 cloudDomain;
uniform vec4 cloudLayer;
vec4 cloudAirAt(vec2 xz){
  vec2 a=(xz-cloudDomain.xy)*cloudDomain.zw;
  float inside=step(0.,a.x)*step(a.x,1.)*step(0.,a.y)*step(a.y,1.);
  return texture2D(cloudAir,a)*inside;
}
vec4 cloudColumn(vec2 xz){
  vec4 air=cloudAirAt(xz);
  vec2 q=(xz-cloudTile.xy)*cloudTile.z;
  vec4 n=texture2D(cloudNoise,q);
  float base=mix(n.r,n.g,cloudTile.w),meso=mix(n.b,n.a,cloudTile.w),detail=.5;
  if(cloudLayer.z>0.){
    vec4 d=texture2D(cloudNoise,q*3.+vec2(.31,.57));
    detail=mix(d.r,d.g,cloudTile.w);
  }
  float c=air.r,s=air.b,tower=air.a;
  float f=base*.8+(detail-.5)*.28+(meso-.5)*.3;
  float th=mix(.72,.3,c);
  float cu=smoothstep(th,th+.07,f);
  float dome=smoothstep(th-.02,th+.22,f);
  float g=meso*.62+base*.38+(detail-.5)*.16;
  float dth=1.-c*.95;
  float dk=smoothstep(dth-.06,dth+.1,g)*smoothstep(.02,.2,c);
  float thick=.5+.5*smoothstep(.3,.72,g);
  float density=mix(cu,dk*thick,s);
  float top=mix(.2+.8*dome,.28+.3*smoothstep(.3,.8,g),s);
  float storm=tower*smoothstep(.2,.5,f+.25*tower);
  return vec4(max(density,storm),max(top*step(.001,density),storm*(.75+.25*f)),air.g,s*(1.-storm));
}`;

export const cloudFragment = `precision highp float;
${cloudColumn}
uniform vec3 viewRight;
uniform vec3 viewDown;
uniform vec3 viewFront;
uniform vec4 viewPlace;
uniform vec2 viewSize;
uniform vec3 skyLit;
uniform vec3 skyShade;
uniform vec3 sunSlope;
uniform vec4 cloudLook;
varying vec2 uv;
float rainAt(vec2 xz){ return cloudAirAt(xz).g; }
void main(){
  vec2 px=vec2(uv.x*viewSize.x,(1.-uv.y)*viewSize.y);
  vec3 o=(px.x-viewPlace.x)*viewPlace.z*viewRight+(px.y-viewPlace.y)*viewPlace.z*viewDown;
  float fy=viewFront.y;
  if(fy<.05){ gl_FragColor=vec4(0.); return; }
  float base=cloudLayer.x,depth=cloudLayer.y;
  float sTop=(base+depth-o.y)/fy,sBase=(base-o.y)/fy,sGround=(viewPlace.w-o.y)/fy;
  float steps=cloudLook.y,jitter=fract(sin(dot(px,vec2(12.9898,78.233)))*43758.5453);
  // Light crosses each step's share of the layer's depth; an oblique ray crosses more of it.
  float along=1./(steps*fy);
  float T=1.;
  vec3 col=vec3(0.);
  for(int i=0;i<10;i++){
    if(float(i)>=steps||T<.02)break;
    vec3 p=o+mix(sTop,sBase,(float(i)+jitter)/steps)*viewFront;
    float h=(p.y-base)/depth;
    vec4 c=cloudColumn(p.xz);
    float occ=c.x*smoothstep(c.y,c.y-.12,h);
    if(occ<.002)continue;
    float a=1.-exp(-occ*(5.+4.*c.z)*along);
    float lift=clamp(h/max(c.y,.08),0.,1.),shade=0.;
    if(cloudLook.w>0.)shade=cloudColumn(p.xz+sunSlope.xy*depth*max(c.y-h,.05)).x*(1.-lift);
    float light=clamp((.18+.82*lift)*(1.-.4*shade)*(1.-.5*c.z)*(1.-.25*c.w*(1.-lift)),0.,1.);
    col+=T*a*mix(skyShade,skyLit,light);
    T*=1.-a;
  }
  // Under the base, rain hangs as a grey veil where it falls.
  if(cloudLook.z>0.){
    vec3 veil=skyShade*.9+.06;
    for(int k=0;k<3;k++){
      vec3 p=o+mix(sBase,sGround,(float(k)+jitter)/3.)*viewFront;
      float a=1.-exp(-rainAt(p.xz)*cloudLook.z/3.);
      col+=T*a*veil;
      T*=1.-a;
    }
  }
  gl_FragColor=vec4(col,1.-T)*cloudLook.x;
}`;

export const shadowFragment = `precision highp float;
${cloudColumn}
uniform sampler2D cloudWet;
uniform vec4 shadowRect;
uniform vec3 shadowLift;
varying vec2 uv;
void main(){
  vec2 q=shadowRect.xy+uv*shadowRect.zw;
  vec4 c=cloudColumn(q+shadowLift.xy*(cloudLayer.x+cloudLayer.y*.3-shadowLift.z));
  float shadow=1.-exp(-c.x*(1.2+3.*c.y)*(1.+c.z));
  vec2 a=(q-cloudDomain.xy)*cloudDomain.zw;
  gl_FragColor=vec4(shadow,texture2D(cloudWet,a).r,0.,1.);
}`;

export const compositeFragment = `precision mediump float;
uniform sampler2D clouds;
varying vec2 uv;
void main(){
  gl_FragColor=texture2D(clouds,uv);
}`;
