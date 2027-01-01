// What only the near bodies have: corners as vertex attributes, folds of the cloth, cards with a cut edge and hair of
// single strands. A strand is a line on the head; it is widened here across the view, never thinner than a pixel.

export const nearChunk = `uniform vec2 nearSpan; uniform vec2 seatSpan; uniform float strandPixel; uniform vec4 viewEye; uniform vec2 viewAway; uniform float viewTilt;
in vec4 position; in vec4 normal; in vec2 uv; in uvec4 joints; in vec4 weights; in vec4 strand; in vec4 seat;
flat out int vKind; out vec4 vStrand; out vec4 vWide;
vec3 unfold(vec2 e){ vec3 n=vec3(e,1.-abs(e.x)-abs(e.y)); if(n.z<0.) n.xy=(1.-abs(n.yx))*vec2(n.x<0.?-1.:1.,n.y<0.?-1.:1.); return normalize(n); }
// A corner at rest. Who sits has their clothes as they fell over the lap; on the way up they run into the standing ones.
void atRest(out vec3 p,out vec3 n){
  p=position.xyz*nearSpan.y+nearSpan.x; n=unfold(normal.xy);
  float sits=seatSpan.y>0. ? personPart.x : 0.; if(sits<=0.) return;
  float e=floor(seat.w*65535.+.5),low=mod(e,256.);
  p=mix(p,seat.xyz*seatSpan.y+seatSpan.x,sits); n=normalize(mix(n,unfold((vec2(low,(e-low)/256.)-128.)/127.),sits)+vec3(0.,1e-5,0.));
}
ivec4 bones(){ return ivec4(joints&uvec4(127u)); }
// 0 a solid body, 1 lashes, 2 a card of hair, 3 a strand, 4 an eye.
int kind(){ return int(joints.x>>7)+(joints.y>127u ? joints.x>127u ? 1 : 3 : 0); }
// Metres of half a strand, with the side it is on.
float halfWide(){ float v=(strand.x*255.-128.)/127.; return sign(v)*v*v*.006; }
vec3 wayToEye(vec3 P){ return viewEye.w>.5 ? viewEye.xyz-P : vec3(-viewAway.x*cos(viewTilt),sin(viewTilt),-viewAway.y*cos(viewTilt)); }
void nearBody(vec3 p,ivec4 j,inout vec3 P,vec3 N){
  vKind=position.w>.5 ? 4 : kind(); vStrand=vec4(0.); vWide=vec4(0.);
  if(vKind!=3) return;
  vec3 Q,T,to=wayToEye(P); body(p,unfold(normal.zw),j,weights,Q,T);
  float w=halfWide(),half_=abs(w)*personAt.w*personTurn.w,pixel=strandPixel*(viewEye.w>.5 ? length(to) : 1.),ratio=half_/max(pixel,1e-9);
  float wide=max(half_,.62*pixel),flat_=smoothstep(.0014,.0019,abs(w)),calm=1.-smoothstep(.45,1.3,ratio);
  vec3 look=normalize(to),side=cross(look,T),on=cross(N,T);
  side=length(side)>1e-5 ? normalize(side) : vec3(1.,0.,0.); on=length(on)>1e-4 ? normalize(on) : side; if(dot(on,side)<0.) on=-on;
  side=normalize(mix(side,normalize(mix(on,side,.28)),flat_));
  float across=w==0. ? 0. : sign(w);
  P+=side*across*wide;
  vStrand=vec4(across,strand.y,mix(strand.z,clamp(strand.z,.60,.78),calm*.9),mix(strand.w,.5,calm*.9));
  vWide=vec4(w==0. ? 1. : clamp(half_/wide,abs(w)<.0006 ? .06 : .18,1.),w==0. ? 1. : 1.-smoothstep(.07,.40,ratio),flat_,abs(w)<.0006 ? 1. : 0.);
}`;

export const nearShadowChunk = `vec3 strandShade(vec3 p,ivec4 j,vec3 P,mat4 light){
  if(kind()!=3) return P;
  vec3 Q,T; body(p,unfold(normal.zw),j,weights,Q,T);
  vec3 side=cross(vec3(light[0].z,light[1].z,light[2].z),T);
  return P+side/max(1e-6,length(side))*halfWide()*personAt.w*personTurn.w;
}`;

/** Polished bronze: it shows the sky above, the dark stands around and the bright sand below, and the sun as a spot. */
export const metalChunk = `vec3 metalLight(vec3 c,vec3 ink,vec3 N,float metal){
  if(metal<=0.) return c;
  vec3 V=normalize(towardEye(skyWorld)),R=reflect(-V,dot(N,V)<0. ? -N : N);
  float up=R.y,day=1.-clamp(nightGlow,0.,1.),sun=max(dot(R,sunDir),0.);
  float around=up>0. ? mix(.42,1.42,smoothstep(.06,.62,up)) : mix(.42,1.05,smoothstep(.04,.6,-up));
  float reach=sunGrade.x>0.&&day>0. ? smoothstep(sunShadowSoft,1.,sunShadowAt(0.))*sunGrade.x*day : 0.;
  vec3 seen=mix(c,ink*(sunAmbient*.9+sunColor*.3*reach),.45*day)*around;
  seen+=mix(ink,vec3(1.),.4)*sunColor*(.95*pow(sun,60.)+.22*pow(sun,9.))*reach;
  float rim=pow(1.-abs(dot(N,V)),4.);
  return mix(c,seen+ink*sunAmbient*rim*.5*day,metal);
}`;

/** The colour and the edge of a card or a strand, and the folds of cloth and skin. */
export const nearFragmentChunk = `uniform sampler2D folds; uniform float seam; uniform vec3 toneRoot; uniform vec3 toneTip; uniform float toneMix; uniform float rim;
flat in int vKind; in vec4 vStrand; in vec4 vWide;
vec3 folded(vec3 N,vec3 P,vec2 uv){
  vec2 e=vec2(texture(folds,vec2(uv.x*.5,uv.y)).r,texture(folds,vec2(uv.x*.5+.5,uv.y)).r)*2.-1.;
  vec3 q0=dFdx(P),q1=dFdy(P),a=cross(q1,N),b=cross(N,q0); vec2 size=vec2(textureSize(picture,0)),s0=dFdx(uv)*size,s1=dFdy(uv)*size;
  vec3 T=a*s0.x+b*s1.x,B=a*s0.y+b*s1.y; float d=max(dot(T,T),dot(B,B));
  if(d==0.) return N;
  return normalize((T*e.x+B*e.y)*inversesqrt(d)+N*sqrt(max(0.,1.-dot(e,e))));
}
// Two cloths meet in one clean line: where their shares cross, a pixel wide, however coarse the picture is.
vec2 woven(vec2 w){
  float all=w.x+w.y,wide=fwidth(w.y); if(all<.5||wide<=0.) return w;
  float cut=clamp((w.y-.5*all)/max(wide,.04)+.5,0.,1.); return all*vec2(1.-cut,cut);
}
vec4 strandInk(){
  float c=vStrand.x,t=vStrand.y,ao=vStrand.z,mel=vStrand.w,fill=vWide.y,card=vWide.z,cut=1.-c*c;
  vec3 ramp=mix(toneRoot,toneTip,smoothstep(.04,.86,t));
  if(vWide.w>.5){
    float a=mix(pow(clamp(cut,0.,1.),.72),1.,fill)*mix(smoothstep(0.,.14,t),1.,fill)*mix(1.-smoothstep(.56,1.,t),1.,fill)*mix(vWide.x,1.,fill)*clamp(ao,0.,.92);
    return vec4(mix(ramp*exp(toneMix*(2.*mel-1.)),toneRoot,fill)*.94,clamp(a,0.,.86));
  }
  float u=c*.5+.5,sway=sin(t*4.8+mel*17.)*.025,fu=(u+sway)*10.+mel*7.3,at=floor(fu),loc=fract(fu)*2.-1.;
  float h1=fract(sin(at*127.1+mel*311.7)*43758.5453),h2=fract(sin(at*269.5+mel*183.3)*43758.5453),fine=clamp(fwidth(u)*10.,0.,4.);
  float hair=mix(1.-smoothstep(.25,.95,abs(loc)),.62,smoothstep(.35,1.,fine)),thin=mix(.5+.5*sin((u+sway)*52.+mel*23.),.5,smoothstep(.25,.7,fine));
  float tip=mix(.82,.995,h1)*(1.-.10*c*c),end=1.-smoothstep(tip-.032,tip+.008,t);
  float core=(1.-smoothstep(.66,.92,abs(c)))*(1.-smoothstep(.78,.92,t)),edge=clamp(hair*(.84+.16*h2),0.,1.)*(1.-smoothstep(.80,1.,abs(c)));
  float cardA=clamp(max(core,edge)*end*smoothstep(0.,.025,t),0.,1.),groove=.56+.34*hair*(.76+.38*h2)+.12*thin;
  float solid=mix(clamp(vWide.x*mix(1.75,2.35,smoothstep(0.,.06,t)),0.,1.),1.,fill);
  float ribbon=clamp(smoothstep(0.,mix(.30,.14,fill),cut)*(1.-smoothstep(.88,.995,t))*solid,0.,1.);
  float a=mix(ribbon,mix(cardA,clamp((1.-smoothstep(.75,1.,abs(c)))*end,0.,1.),fill),card);
  return vec4(ramp*mix(1.,groove,card)*exp(toneMix*(2.*mix(mel,h2,.35*card)-1.))*mix(.34,1.06,clamp(ao,0.,1.)),a);
}`;
