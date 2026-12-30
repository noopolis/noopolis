// GLSL3 chunk for every look's windows near the eye: the room behind each pane by interior mapping. The ray from the eye
// (per pixel, so the parallax holds from any angle) enters the glass and meets the room's box (floor, ceiling, side
// walls, back wall) and one or two furniture boxes, all by slab tests with no texture reads. The room's kind is picked
// as layout/window-room-kinds.ts picks it; its paper, floor and light follow the skin (facadeMode). By day the room is
// dim behind the glass's sky reflection; by night a lit room glows under its lamp without blowing out, and a dark one
// shows faintly. Curtains, blinds or nets hang in some. Plain strings: no three.js import.
import { ROOM_SALT, ROOM_SHARE, STAIR } from "../layout/index.ts";

const f = (n: number): string => n.toFixed(3);

export function facadeInteriorChunkFor(detailed: boolean): string {
  return `
uniform vec4 viewEye;
uniform vec2 viewAway;
uniform float viewTilt;${detailed ? "\nuniform float amsterdamWater;" : ""}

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
  if(k<.5&&style>1.5)return rand(seed,col,${f(ROOM_SALT.shop)})<${f(ROOM_SHARE.shop)}?5.:4.;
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

// Pompeian street openings. Follow the same view ray into the recess, before any modern furniture is picked.
vec3 pompeianInterior(vec3 ro, vec3 rd, float hx, float h, bool shop, bool lit, vec3 warm) {
  float side = (sign(rd.x)*hx-ro.x)/rd.x;
  float floorHit = ((rd.y>0.?h:0.)-ro.y)/rd.y;
  float back = -1.72/rd.z;
  float hit = min(side,min(floorHit,back));
  vec3 p = ro + hit * rd;
  vec3 rc = mix(vec3(.54,.23,.15), vec3(.79,.68,.52), step(.45,p.y));
  if (hit == floorHit) rc = rd.y>0. ? vec3(.29,.17,.10) : vec3(.53,.36,.25);
  if (hit == side) rc *= .68;
  if (shop) {
    // A waist-high masonry counter and a pair of earthenware dolia let into its top.
    vec3 n;
    float counter = roomBox(ro,rd,vec3(-hx,0.,-.66),vec3(hx*.50,.42,-.22),n);
    if (counter < hit) {
      p = ro + counter * rd;
      rc = vec3(.76,.64,.48) * faceLight(n);
      if (n.y > .5) {
        float r = length(vec2(abs(p.x+hx*.25)-hx*.36,p.z+.44));
        rc = mix(vec3(.57,.25,.13),rc,smoothstep(.096,.105,r));
        rc *= .29+.71*smoothstep(.064,.074,r);
      } else {
        rc *= .70 + .30 * step(.10,p.y);
      }
    }
  }
  float grain = texture(ancientTile, vec2(p.x+p.z,p.y)).r;
  rc *= (.83+.34*grain) * (.52+.48*smoothstep(0.,.26,hx-abs(p.x)));
  float lamp = 1./(1.+dot(p-vec3(0.,.72,-.65),p-vec3(0.,.72,-.65)));
  vec3 night = lit ? rc * warm * (.36+lamp) : rc*.10+vec3(.025,.025,.04);
  // Rome's shops stand open to the street: more of the day reaches their back wall.
  float day = ancientMaterial < 1.5 ? .34+.44/(1.-1.2*p.z) : .18+.34/(1.-2.*p.z);
  return mix(rc * day, night, nightGlow);
}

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
  ${detailed ? `bool rome=classical&&ancientMaterial<1.5;
  float recess=rome?.21:classical?.14:(style>6.5?.025:.095);` : `float recess=classical?.14:(style>6.5?.025:.095);`}
  vec2 pin=q-(vt.xy/vt.z)*recess;
  // The jamb, sill and lintel of the reveal.
  ${detailed ? `if(abs(pin.x)>hf.x||abs(pin.y)>hf.y)return (rome?dayGlass*vec3(4.8,5.3,5.5)*(.86+.28*texture(ancientTile,vec2(pin.x+pin.y*.3,y)*.9).g):wallBase)*(rome?(pin.y<-hf.y?.92:pin.y>hf.y?.42:pin.x*dot(sunDir,frame[0])>0.?.52:.76):pin.y<-hf.y?1.06:(pin.y>hf.y?.54:.72));` : `if(abs(pin.x)>hf.x||abs(pin.y)>hf.y)return wallBase*(pin.y<-hf.y?1.06:(pin.y>hf.y?.54:.72));`}
  if (ancientMaterial > 2.5${detailed ? " || (ancientMaterial > .5 && ancientMaterial < 1.5)" : ""}) {
    vec3 rd = -vt;
    rd.x = abs(rd.x)<1e-4 ? 1e-4 : rd.x;
    rd.y = abs(rd.y)<1e-4 ? 1e-4 : rd.y;
    bool shop = k<.5 && style>1.5 && style<2.5;
    return pompeianInterior(vec3(pin.x,pin.y+(hi+lo)*.5,0.),rd,max(bay*.48,hf.x+.04),h,shop,lit,warm)${detailed ? "*(rome?mix(.86,1.,nightGlow):1.)" : ""};
  }
  float h2=rand(seed,col,k+19.),h3=rand(seed,col,k+43.),h4=rand(seed,col,k+67.);
  float kind=redLit?0.:roomKind(seed,col,k,style);
  bool berlin=facadeMode>1.5&&facadeMode<2.5,porteno=facadeMode>2.5,office=kind>3.5&&kind<4.5,shop=kind>4.5;
  float D=kind>3.5?2.4:(k<.5?1.85:1.4),hx=max(bay*.48,hf.x+.04);
  vec3 ro=vec3(pin.x,y,0.),rd=-vt;
  rd.z=min(rd.z,-.06);
  rd.x=abs(rd.x)<1e-4?1e-4:rd.x;
  rd.y=abs(rd.y)<1e-4?1e-4:rd.y;
  // The room's own box, from inside: the nearest of the side, the floor or ceiling, and the back.
  float tx=(sign(rd.x)*hx-ro.x)/rd.x,ty=((rd.y>0.?h:0.)-ro.y)/rd.y,tz=D/(-rd.z);
  float th=min(min(tx,ty),tz);
  vec3 hp=ro+rd*th;
  if(facadeMode<-.5){
    // The curtain hangs behind the reveal. Its folds slide across the back wall as the eye moves.
    vec2 clothAt=pin+rd.xy*(.083/-rd.z);
    float width=abs(clothAt.x)/hf.x;
    float fold=.81+.12*cos(63.*clothAt.x)+.05*cos(106.*clothAt.x+.7);
    float draw=smoothstep(.03+.69*h2,.11+.69*h2,width);
    float blind=step(.73,h4)*smoothstep(hf.y*(.18-h3),hf.y*(.25-h3),clothAt.y);
    float slat=.82+.12*sin(119.*clothAt.y);
    float lamp=length((hp-vec3((h3-.5)*hx,.47*h,-D))*vec3(1.,1.4,1.));
    float pool=lit?exp(-lamp*lamp*8.):0.;
    vec3 back=vec3(.074,.067,.057)*(.65+.3*h2)*(.72+.28*hp.y/h);
    vec3 cotton=vec3(.37,.329,.261)*fold;
    vec3 room=mix(mix(back,cotton,draw),vec3(.295,.263,.223)*slat,blind);
    room*=mix(vec3(.86),lit?vec3(.87,.64,.41):vec3(.054,.064,.08),nightGlow);
    room+=warm*pool*(1.-max(draw,blind))*(.21+1.25*nightGlow);
    float edge=pow(1.-clamp(vt.z,0.,1.),3.);
    return mix(room,dayGlass,.14+.39*edge);
  }

  // Paper and floor by the skin: Amsterdam's papers and dark planks, Berlin's white walls and pale parquet, Buenos
  // Aires' limewash and tiles.
  vec3 paper=mix(mix(vec3(.68,.56,.44),vec3(.42,.52,.50),step(.58,h3)),vec3(.76,.68,.55),step(.82,h2*1.2));
  vec3 floorC=vec3(.28,.17,.10)*(.85+.25*step(.5,fract(hp.x*5.5)));
  if(berlin){paper=mix(vec3(.86,.85,.82),vec3(.74,.78,.80),step(.7,h3));floorC=vec3(.56,.40,.24)*(.85+.2*step(.5,fract((hp.x+hp.z)*4.)));}
  if(porteno){paper=mix(vec3(.84,.66,.42),vec3(.78,.52,.40),step(.55,h3));floorC=mix(vec3(.16),vec3(.82,.80,.74),step(.5,fract(floor(hp.x*4.)*.5+floor(hp.z*4.)*.5)));}
  if(office){
    // Pale panels with a dark skirting and a picture rail; a pinboard or a print on some.
    float seam=abs(hp.x+hp.z)*1.6;
    paper=vec3(.70,.71,.69)*(1.-.1*(1.-step(.04,fract(seam)))*(1.-smoothstep(.02,.08,fwidth(seam))));
    paper=mix(paper,vec3(.30,.31,.33),step(hp.y,.07)+step(abs(hp.y-h*.7),.012));
    paper=mix(paper,mix(vec3(.62,.48,.34),vec3(.28,.40,.52),step(.5,h4)),step(abs(abs(hp.x+hp.z)-.9*h3-.3),.2)*step(abs(hp.y-h*.5),.13));
    floorC=vec3(.26,.27,.29)*(.9+.1*step(.5,fract(hp.z*3.)));
  }
  if(shop){paper=mix(vec3(.80,.77,.70),vec3(.56,.62,.60),step(.6,h3));floorC=vec3(.62,.60,.56)*(.86+.14*step(.5,fract(floor(hp.x*3.)*.5+floor(hp.z*3.)*.5)));}
  ${detailed ? `bool calmShop=(shop||office)&&amsterdamWater>.5;
  if(calmShop){paper=mix(vec3(.34,.30,.26),vec3(.27,.28,.26),step(.5,h3));floorC=vec3(.20,.17,.14)*(.9+.1*step(.5,fract(hp.x*4.)));}` : "const bool calmShop=false;"}
  // A shop's walls are shelves of goods: a dark board every fifth of a unit, the stock on it in short runs of colour.
  vec3 goods=vec3(0.);float shelved=0.;
  if(shop&&!calmShop){
    float row=hp.y/.2,run=abs(hp.x+hp.z)*11.;
    float stock=rand(seed,floor(run)+floor(row)*13.,h3*50.);
    goods=mix(mix(vec3(.66,.30,.24),vec3(.30,.40,.54),step(.3,stock)),mix(vec3(.80,.70,.42),vec3(.86,.84,.78),step(.78,stock)),step(.52,stock));
    goods*=(.7+.3*step(.12,fract(run)))*(.75+.25*smoothstep(.0,.6,fract(row)));
    goods=mix(goods,vec3(.22,.16,.12),step(.86,fract(row)));
    // Where a run of stock is under a pixel or two, it settles to the shelves' mean instead of shimmering.
    goods=mix(goods,vec3(.50,.42,.36),smoothstep(.15,.5,fwidth(run)+fwidth(row)));
    shelved=step(.06,hp.y)*step(hp.y,h*.84)*step(.2,stock+.3);
  }
  vec3 rc;
  if(th==tz){
    rc=paper*(.92+.08*step(.5,fract(hp.x*4.5)));
    if(shop)rc=mix(rc,goods,shelved);
    float pic=step(abs(hp.x+(h2-.5)*hx),.16)*step(abs(hp.y-h*.62),.14);
    if(kind<.5)rc=mix(rc,vec3(.82,.72,.52),pic);
    if(kind>.5&&kind<1.5)rc=mix(rc,vec3(.86,.84,.78)*(.8+.2*h4),step(.6,hp.y/h)*step(hp.y/h,.86)*step(.12,fract(hp.x*2.6)));
    if(kind>1.5&&kind<2.5)rc=mix(rc,vec3(.30,.20,.16),step(abs(hp.x-(h3-.5)*hx*.6),.34)*step(hp.y,.62)*step(.36,hp.y));
  }else if(th==ty){
    rc=rd.y>0.?(calmShop?vec3(.30,.28,.25):vec3(.78,.74,.66)):floorC;
    if(kind>3.5&&!calmShop&&rd.y>0.)rc=mix(rc,vec3(1.4),step(.82,fract(hp.z*1.2))*step(abs(hp.x),hx*.5));
  }else{
    rc=paper*.7;
    if(shop)rc=mix(rc,goods*.8,shelved);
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
  }else if(office&&!calmShop){
    t0=roomBox(ro,rd,vec3(-.42,0.,-D*.5-.22),vec3(.42,.3,-D*.5+.22),n0);c0=vec3(.46,.44,.42);
    t1=roomBox(ro,rd,vec3(-.14,.3,-D*.5-.04),vec3(.14,.5,-D*.5),n1);c1=vec3(.12,.14,.18);
  }else if(shop&&!calmShop){
    // The counter to one side and a display table down the middle.
    t0=roomBox(ro,rd,vec3(s*hx*.55-.3,0.,-D*.62),vec3(s*hx*.55+.3,.42,-D*.62+.26),n0);c0=mix(vec3(.40,.27,.18),vec3(.82,.80,.76),step(.5,h2));
    t1=roomBox(ro,rd,vec3(-s*hx*.2-.24,0.,-D*.34-.2),vec3(-s*hx*.2+.24,.3,-D*.34+.2),n1);c1=mix(vec3(.72,.22,.16),vec3(.20,.36,.58),step(.5,h4));
  }else if(calmShop){
    // True-scale low dark timber counter and quiet back shelf inside a dim shop room (about 85 cm high).
    t0=roomBox(ro,rd,vec3(-hx*.58,0.,-D*.58),vec3(hx*.58,.34,-D*.58+.22),n0);c0=mix(vec3(.28,.21,.16),vec3(.24,.23,.21),step(.5,h2));
  }
  float tf=min(t0,t1);
  bool onWall=tf>=th;
  if(tf<th){
    th=tf;hp=ro+rd*th;
    rc=t0<=t1?c0*faceLight(n0):c1*faceLight(n1);
    if(office&&t1<t0&&n1.z>.5)rc=vec3(.42,.58,.72);
  }

  // The lamp: a pool under the ceiling, offices lit evenly from their strips.
  vec3 lampPos=vec3((h2-.5)*hx*.6,h*.78,-D*.48);
  vec3 dl=hp-lampPos;
  float lamp=kind>3.5?.32+.18*step(.5,fract(hp.x*1.5+.25)):1./(1.+dot(dl,dl)*1.35);
  vec3 tone=office||(berlin&&h4<.25)?vec3(.82,.9,1.):(shop?vec3(1.,.94,.84):warm);
  vec3 roomTint=redLit?vec3(1.,.10,.22)*tint:tone;
  float depth=max(-hp.z,0.);
  // The room's corners and its floor's edges darken, so the box reads as a space and slides as the eye moves.
  if(onWall){
    vec4 gap=vec4(hx-abs(hp.x),hp.y,h-hp.y,D-depth);
    if(th==tx)gap.x=1.;else if(th==tz)gap.w=1.;else if(rd.y>0.)gap.z=1.;else gap.y=1.;
    vec4 near=smoothstep(vec4(0.),vec4(.34),gap);
    rc*=(.55+.45*near.x)*(.55+.45*near.y)*(.7+.3*near.z)*(.55+.45*near.w);
  }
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

  // By day the room takes the light through its window, brightest near the glass, darker than the street outside.
  // Over it the glass mirrors what the eye's reflected ray meets: the fronts across the way about four units off, their
  // windows sliding past as the eye moves, the paving below them and the sky above, a share that grows toward grazing
  // angles. Classical openings stay unglazed and shadowed.
  vec3 dayRoom=rc*(classical?(.09+.22/(1.+.9*depth)):(.12+.4/(1.+.7*depth)))*vec3(.86,.9,.94);
  vec3 dayPane=dayRoom;
  if(!classical){
    float ndv=clamp(dot(N,V),0.,1.);
    float fresnel=calmShop?(.26+.54*pow(1.-ndv,2.8)):(.2+.55*pow(1.-ndv,2.5));
    vec3 R=reflect(-V,N);
    float rn=max(dot(R,N),.05);
    vec3 across=point+R*(4./rn);
    float far=dot(across,frame[0]);
    float pane=step(.28,fract(far*.9))*step(.35,fract(across.y/1.3));
    vec3 front=mix(mix(wallBase*1.2,vec3(.40,.26,.21),.6),dayGlass*.8,pane);
    vec3 sky=sunSkyTint*1.05+vec3(.12);
    vec3 mirror=across.y<.3?vec3(.2,.2,.21):mix(front,sky,smoothstep(3.6,4.6,across.y));
    // A soft sheen sweeps the pane as the reflected ray turns; calm shop glass stays dark and quiet.
    if(calmShop){
      vec3 darkGlass=dayRoom*.58+vec3(.028,.032,.030);
      vec3 softSky=sky*.55+vec3(.07,.09,.11);
      vec3 softRefl=mix(vec3(.11,.11,.10),softSky,smoothstep(1.2,4.2,across.y));
      float paneGrad=clamp((y-lo)/max(hi-lo,.01),0.,1.);
      softRefl=mix(softRefl*.78,softSky*.92,paneGrad*.42);
      dayPane=mix(darkGlass,softRefl,clamp(fresnel*.68,.20,.64));
    }else{
      float sweep=fract(dot(R,frame[0])*1.4+R.y*.8+pin.x*.6+pin.y*.4);
      mirror+=sky*(smoothstep(0.,.05,sweep)*smoothstep(.24,.16,sweep)*.55+smoothstep(.32,.35,sweep)*smoothstep(.4,.37,sweep)*.35);
      dayPane=mix(dayRoom,mirror,fresnel);
    }
    if(sunShadowParams.x>=-0.5&&shadowVis>.05){
      vec3 H=normalize(V+sunDir);
      dayPane+=sunColor*pow(max(dot(N,H),0.),28.)*shadowVis*(1.-nightGlow)*(calmShop?.16:.45);
    }
  }
  vec3 paneCol=mix(dayPane,nightRoom,(lit||redLit)?nightGlow:nightGlow*.65);
  return mix(mix(dayGlass,lit||redLit?roomTint*.8:dayGlass,nightGlow),paneCol,obs);
}
`;
}

export const facadeInteriorChunk = facadeInteriorChunkFor(false);

/** Cuts the pane of an opened window out of its wall. */
export const openWindowChunk = `  // A window someone has opened, its leaves drawn swung out: the lit room drawn behind it shows through, bars and all.
  if(openArea.w>0.&&k>.5&&k<32.5&&clear>.6){
    vec2 g=(point.xz-openArea.xy)/openArea.z;
    if(min(g.x,g.y)>=0.&&max(g.x,g.y)<openArea.w){
      vec4 b=floor(texelFetch(openGrid,ivec2(g),0)*255.+.5);
      float s=k-1.,c=floor(s/8.),v=c<.5?b.x:c<1.5?b.y:c<2.5?b.z:b.w;
      if(mod(floor(v/exp2(mod(s,8.))),2.)>.5) discard;
    }
  }
`;
