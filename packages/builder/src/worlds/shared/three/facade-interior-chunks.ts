// GLSL3 chunk for every look's windows near the eye: the room behind each pane by interior mapping. The ray from the eye
// (per pixel, so the parallax holds from any angle) enters the glass and meets the room's box (floor, ceiling, side
// walls, back wall) and one or two furniture boxes, all by slab tests with no texture reads. The room's kind is picked
// as layout/window-room-kinds.ts picks it; its paper, floor and light follow the skin (facadeMode). By day the room is
// dim behind the glass's sky reflection; by night a lit room glows under its lamp without blowing out, and a dark one
// shows faintly. Curtains, blinds or nets hang in some. Plain strings: no three.js import.
import { ROOM_SALT, ROOM_SHARE, STAIR } from "../layout/index.ts";

const f = (n: number): string => n.toFixed(3);

export const facadeInteriorChunk = `
uniform vec4 viewEye;
uniform vec2 viewAway;
uniform float viewTilt;

// Tangent frame aligned with +along (T) and +up (B) on a vertical or gabled wall.
mat3 wallFrame(vec3 N, vec3 p, float along) {
  vec3 upAxis = abs(N.y) < 0.96 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  vec3 B = normalize(upAxis - N * dot(upAxis, N));
  vec3 T = normalize(cross(B, N));
  vec3 gAlong = dFdx(p) * dFdx(along) + dFdy(p) * dFdy(along);
  if (dot(T, gAlong) < 0.0) T = -T;
  return mat3(T, B, N);
}

float roomKind(float seed,float col,float k,float style){
  if(k<.5&&style>1.5)return 4.;
  if(style>.5&&style<3.5&&k>.5&&rand(seed,${f(ROOM_SALT.stairPick[0])},${f(ROOM_SALT.stairPick[1])})<${f(STAIR.share)}
    &&col==floor(rand(seed,${f(ROOM_SALT.stairColumn[0])},${f(ROOM_SALT.stairColumn[1])})*${f(STAIR.columns)}))return 3.;
  float r=rand(seed,col,k+${f(ROOM_SALT.room)});
  return r<${f(ROOM_SHARE.living)}?0.:(r<${f(ROOM_SHARE.kitchen)}?1.:2.);
}

// Where a ray first enters a box (1e4 if it misses), and the face it enters by.
float roomBox(vec3 ro,vec3 rd,vec3 lo,vec3 hi,out vec3 n){
  vec3 t0=(lo-ro)/rd,t1=(hi-ro)/rd,a=min(t0,t1),b=max(t0,t1);
  float enter=max(max(a.x,a.y),a.z),leave=min(min(b.x,b.y),b.z);
  n=enter==a.x?vec3(-sign(rd.x),0.,0.):(enter==a.y?vec3(0.,-sign(rd.y),0.):vec3(0.,0.,-sign(rd.z)));
  return enter<leave&&enter>0.?enter:1e4;
}

// A face lit by the room: tops brightest, fronts less, sides least.
float faceLight(vec3 n){return n.y>.5?1.:(abs(n.z)>.5?.78:.6);}

vec3 interiorWindow(
  vec3 wallBase, vec3 dayGlass, vec3 warm, vec3 N, mat3 frame,
  float seed, float col, float k, float bay, float h, float style,
  float x, float y, float lo, float hi, float hw, float f,
  bool lit, bool redLit, bool classical, vec3 tint, float shadowVis, float obs
) {
  vec3 V=viewEye.w>.5?normalize(viewEye.xyz-point):normalize(vec3(-viewAway.x*cos(viewTilt),sin(viewTilt),-viewAway.y*cos(viewTilt)));
  vec2 q=vec2(x,y-(lo+hi)*.5);
  vec2 hf=max(vec2(hw-f,(hi-lo)*.5-f),vec2(.03));
  vec3 vt=vec3(dot(V,frame[0]),dot(V,frame[1]),max(dot(V,N),.12));
  float recess=classical?.14:(style>6.5?.025:.095);
  vec2 pin=q-(vt.xy/vt.z)*recess;
  // The jamb, sill and lintel of the reveal.
  if(abs(pin.x)>hf.x||abs(pin.y)>hf.y)return wallBase*(pin.y<-hf.y?1.06:(pin.y>hf.y?.54:.72));
  float h2=rand(seed,col,k+19.),h3=rand(seed,col,k+43.),h4=rand(seed,col,k+67.);
  float kind=redLit?0.:roomKind(seed,col,k,style);
  bool berlin=facadeMode>1.5&&facadeMode<2.5,porteno=facadeMode>2.5;
  float D=kind>3.5?2.4:(k<.5?1.85:1.4),hx=max(bay*.48,hf.x+.04);
  vec3 ro=vec3(pin.x,y,0.),rd=-vt;
  rd.z=min(rd.z,-.06);
  rd.x=abs(rd.x)<1e-4?1e-4:rd.x;
  rd.y=abs(rd.y)<1e-4?1e-4:rd.y;
  // The room's own box, from inside: the nearest of the side, the floor or ceiling, and the back.
  float tx=(sign(rd.x)*hx-ro.x)/rd.x,ty=((rd.y>0.?h:0.)-ro.y)/rd.y,tz=D/(-rd.z);
  float th=min(min(tx,ty),tz);
  vec3 hp=ro+rd*th;

  // Paper and floor by the skin: Amsterdam's papers and dark planks, Berlin's white walls and pale parquet, Buenos
  // Aires' limewash and tiles.
  vec3 paper=mix(mix(vec3(.68,.56,.44),vec3(.42,.52,.50),step(.58,h3)),vec3(.76,.68,.55),step(.82,h2*1.2));
  vec3 floorC=vec3(.28,.17,.10)*(.85+.25*step(.5,fract(hp.x*5.5)));
  if(berlin){paper=mix(vec3(.86,.85,.82),vec3(.74,.78,.80),step(.7,h3));floorC=vec3(.56,.40,.24)*(.85+.2*step(.5,fract((hp.x+hp.z)*4.)));}
  if(porteno){paper=mix(vec3(.84,.66,.42),vec3(.78,.52,.40),step(.55,h3));floorC=mix(vec3(.16),vec3(.82,.80,.74),step(.5,fract(floor(hp.x*4.)*.5+floor(hp.z*4.)*.5)));}
  if(kind>3.5){paper=vec3(.62,.64,.64);floorC=vec3(.26,.27,.29);}
  vec3 rc;
  if(th==tz){
    rc=paper*(.92+.08*step(.5,fract(hp.x*4.5)));
    float pic=step(abs(hp.x+(h2-.5)*hx),.16)*step(abs(hp.y-h*.62),.14);
    if(kind<.5)rc=mix(rc,vec3(.82,.72,.52),pic);
    if(kind>.5&&kind<1.5)rc=mix(rc,vec3(.86,.84,.78)*(.8+.2*h4),step(.6,hp.y/h)*step(hp.y/h,.86)*step(.12,fract(hp.x*2.6)));
    if(kind>1.5&&kind<2.5)rc=mix(rc,vec3(.30,.20,.16),step(abs(hp.x-(h3-.5)*hx*.6),.34)*step(hp.y,.62)*step(.36,hp.y));
  }else if(th==ty){
    rc=rd.y>0.?vec3(.78,.74,.66):floorC;
    if(kind>3.5&&rd.y>0.)rc=mix(rc,vec3(1.4),step(.82,fract(hp.z*1.2))*step(abs(hp.x),hx*.5));
  }else{
    rc=paper*.7;
    if(kind>2.5&&kind<3.5){
      // The stair rising along the side wall, its banister above it.
      float rise=hp.y-(-hp.z/D)*h*.8;
      rc=mix(rc,vec3(.36,.26,.18)*(.8+.2*step(.5,fract(hp.z*8.))),step(rise,.1)*step(-.4,rise));
      rc=mix(rc,vec3(.16,.11,.08),step(abs(rise-.5),.03));
    }
  }
  // Furniture: a sofa, a counter, a bed and a wardrobe, or desks.
  vec3 n0,n1;
  float c=(h3-.5)*hx*.6,s=h4<.5?-1.:1.;
  float t0=1e4,t1=1e4;
  vec3 c0=vec3(.24,.18,.14),c1=vec3(.5,.38,.26);
  if(kind<.5){t0=roomBox(ro,rd,vec3(c-.34,0.,-D),vec3(c+.34,.34,-D+.34),n0);c0=mix(vec3(.36,.22,.16),vec3(.2,.27,.32),step(.5,h2));}
  else if(kind<1.5){t0=roomBox(ro,rd,vec3(-hx,0.,-D),vec3(hx,.38,-D+.26),n0);c0=vec3(.62,.58,.52);}
  else if(kind<2.5){
    t0=roomBox(ro,rd,vec3(c-.3,0.,-D),vec3(c+.3,.22,-D+.85),n0);c0=mix(vec3(.82,.80,.76),vec3(.56,.62,.70),step(.6,h2));
    t1=roomBox(ro,rd,vec3(s*hx-.26,0.,-D),vec3(s*hx+.26,.95,-D+.24),n1);
  }else if(kind>3.5){
    t0=roomBox(ro,rd,vec3(-.42,0.,-D*.5-.22),vec3(.42,.3,-D*.5+.22),n0);c0=vec3(.46,.44,.42);
    t1=roomBox(ro,rd,vec3(-.14,.3,-D*.5-.04),vec3(.14,.5,-D*.5),n1);c1=vec3(.12,.14,.18);
  }
  float tf=min(t0,t1);
  if(tf<th){
    th=tf;hp=ro+rd*th;
    rc=t0<=t1?c0*faceLight(n0):c1*faceLight(n1);
    if(kind>3.5&&t1<t0&&n1.z>.5)rc=vec3(.42,.58,.72);
  }

  // The lamp: a pool under the ceiling, offices lit evenly from their strips.
  vec3 lampPos=vec3((h2-.5)*hx*.6,h*.78,-D*.48);
  vec3 dl=hp-lampPos;
  float lamp=kind>3.5?.32+.18*step(.5,fract(hp.x*1.5+.25)):1./(1.+dot(dl,dl)*1.35);
  vec3 tone=kind>3.5||(berlin&&h4<.25)?vec3(.82,.9,1.):warm;
  vec3 roomTint=redLit?vec3(1.,.10,.22)*tint:tone;
  float depth=max(-hp.z,0.);
  // Lit rooms stay readable: the light is shaped, then rolled off before it reaches white.
  vec3 litRoom=rc*roomTint*(.38+1.05*lamp)*(k<.5?1.1:1.);
  litRoom=litRoom/(1.+.55*litRoom);
  vec3 nightRoom=(lit||redLit)?litRoom*(kind>3.5?.9:1.3):rc*(.04+.12/(1.+.8*depth))+vec3(.01,.014,.024);

  // What hangs in the window: side curtains, a blind part way down, or a net over the lower half.
  if(!classical&&kind<3.5){
    vec3 cc=mix(vec3(.64,.18,.14),vec3(.86,.78,.62),step(.22,h3));
    if(berlin)cc=vec3(.9,.9,.88);
    if(porteno)cc=mix(vec3(.82,.6,.3),vec3(.88,.84,.76),step(.4,h3));
    vec3 curtainLight=(lit||redLit)?roomTint*.72:vec3(.08+.18*(1.-nightGlow));
    float u=pin.x/hf.x,v=(pin.y+hf.y)/(2.*hf.y);
    if(h4<.3){
      float cur=smoothstep(.52,.62,abs(u)+.05*sin(pin.x*42.));
      nightRoom=mix(nightRoom,cc*curtainLight*(.85+.15*sin(pin.x*42.)),cur);
      rc=mix(rc,cc*.6,cur);
    }else if(h4<.48){
      float blind=step(1.-(.2+.6*h2),v)*(.75+.25*step(.3,fract(v*22.)));
      nightRoom=mix(nightRoom,vec3(.86,.84,.8)*curtainLight*.8,blind);
      rc=mix(rc,vec3(.7,.68,.64),blind);
    }else if(h4<.6){
      float net=step(v,.58)*.55;
      nightRoom=mix(nightRoom,vec3(.95,.94,.9)*curtainLight,net);
      rc=mix(rc,vec3(.85),net);
    }
  }

  // By day the room is dim behind the glass and the glass reflects the sky (classical openings stay unglazed).
  vec3 dayRoom=rc*(classical?(.09+.22/(1.+.9*depth)):(.1+.24/(1.+.75*depth)));
  vec3 dayPane=dayRoom;
  if(!classical){
    float ndv=clamp(dot(N,V),0.,1.);
    float fresnel=.12+.4*pow(1.-ndv,3.);
    vec3 skyRefl=mix(dayGlass,sunSkyTint*.95+vec3(.08),.55);
    dayPane=mix(dayRoom,skyRefl,fresnel);
    if(sunShadowParams.x>=-0.5&&shadowVis>.05){
      vec3 H=normalize(V+sunDir);
      dayPane+=sunColor*pow(max(dot(N,H),0.),28.)*shadowVis*(1.-nightGlow)*.45;
    }
  }
  vec3 paneCol=mix(dayPane,nightRoom,(lit||redLit)?nightGlow:nightGlow*.65);
  return mix(mix(dayGlass,lit||redLit?roomTint*.8:dayGlass,nightGlow),paneCol,obs);
}
`;
