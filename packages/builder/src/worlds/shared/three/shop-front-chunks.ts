// GLSL3 chunks for the shop fronts of a city whose shops are known (shop-surface.ts), in the Detailed look: which shop a
// window column of the ground floor belongs to, its frame, sign board and awning, and the shop floor behind its glass.
// The floor is one space over all windows of the shop: a back wall, a ceiling and a floor, a counter, and flat cut-outs
// (tables, dressed figures, plants, lamps) standing at their depth, met by the same view ray as the rooms of
// facade-interior-chunks.ts. Heights and widths are in units of 2.4 m. Plain strings only: no three.js import.
import { AWNING_CLOTHS, AWNING_FALL, AWNING_TOP, SHOP_CELL, SHOP_HOURS, SHOP_KINDS, SHOP_SMALL_HOURS, SHOP_VARIANTS, type ShopKind } from "../layout/index.ts";
import { SIGN_COLUMNS, SIGN_ROWS } from "./shop-signs.ts";
import { SHOP_MIDDLE, SHOP_PAGE } from "./shop-surface.ts";

const kindIs = (...kinds: ShopKind[]): string => kinds.map((kind) => `kind==${SHOP_KINDS.indexOf(kind) + 1}`).join("||");

export const shopFrontChunk = `flat in vec3 wallCorner;
uniform sampler2D shopMap;
uniform sampler2D shopSigns;
uniform vec4 shopFrame;
uniform float shopOn;
float shopRand(float code,float cell,float salt){return rand(code,cell,salt+300.);}
/** The shop behind a point of a wall: its kind from 1 on times ${SHOP_VARIANTS} plus its variant, 0 for none; its sign; the middle of its front. */
vec4 shopFind(vec3 p,vec3 N){
  vec2 cell=(p.xz-N.xz*.55-shopFrame.xy)/${SHOP_CELL.toFixed(2)};
  if(min(cell.x,cell.y)<0.||cell.x>=shopFrame.z||cell.y>=shopFrame.w)return vec4(0.);
  ivec2 at=ivec2(cell),pages=(ivec2(shopFrame.zw)+${SHOP_PAGE - 1})/${SHOP_PAGE};
  int wide=pages.x*${SHOP_PAGE},own=at.y/${SHOP_PAGE}*pages.x+at.x/${SHOP_PAGE};
  vec4 lies=floor(texelFetch(shopMap,ivec2(own%wide,own/wide),0)*255.+.5);
  int page=int(lies.x+lies.y*256.)-1;
  vec4 found=page<0?vec4(0.):floor(texelFetch(shopMap,ivec2(page%pages.x,page/pages.x)*${SHOP_PAGE}+at%${SHOP_PAGE}+ivec2(0,(pages.x*pages.y+wide-1)/wide),0)*255.+.5);
  return vec4(found.xy,shopFrame.xy+floor(cell)*${SHOP_CELL.toFixed(2)}+(found.zw-128.)/${SHOP_MIDDLE.toFixed(1)});
}
float shopAt(vec3 p,vec3 N){return shopFind(p,N).x;}
/** The cloth of a shop's awning; a negative red for none. */
vec3 shopCloth(float code){
  int kind=int(code/${SHOP_VARIANTS}.);
  float share=${kindIs("cafe", "restaurant")}?.72:${kindIs("bar", "grocer")}?.42:${kindIs("office", "gallery", "vacant")}?.0:.24;
  if(shopRand(code,0.,1.)>=share)return vec3(-1.);
  float tone=shopRand(code,0.,2.);
  return ${AWNING_CLOTHS.map(([upTo, ...rgb], i) => (i + 1 < AWNING_CLOTHS.length ? `tone<${upTo}?` : "") + `vec3(${rgb.map((v) => v.toFixed(3)).join(",")})`).join(":")};
}
vec3 shopPaint(float code){
  float tone=shopRand(code,0.,4.);
  return tone<.46?vec3(.085,.09,.095):tone<.62?vec3(.30,.31,.31):tone<.74?vec3(.15,.10,.07):tone<.84?vec3(.07,.12,.11):tone<.90?vec3(.13,.05,.05):vec3(.70,.69,.65);
}
/** How bright a shop is: 1 open, less with only the lamps of its display on. After dusk it keeps its hours (shop-kinds.ts);
 * the program of the day has only the lamps deep in the shop, some on and some not. */
#ifdef NIGHT_LAMPS
uniform float shopClock;
const vec3 SHOP_HOURS[${SHOP_HOURS.length}]=vec3[${SHOP_HOURS.length}](${SHOP_HOURS.map((row) => `vec3(${row.map((v) => v.toFixed(2)).join(",")})`).join(",")});
float shopLight(float code){
  int kind=int(code/${SHOP_VARIANTS}.);
  if(kind<1||kind>${SHOP_HOURS.length})return 0.;
  vec3 hours=SHOP_HOURS[kind-1];
  bool late=shopClock>=hours.x,early=shopClock<hours.y;
  if(hours.x<hours.y?late&&early:late||early)return 1.;
  return hours.z*(shopClock>=${SHOP_SMALL_HOURS[0]}.&&shopClock<${SHOP_SMALL_HOURS[1]}.?.5:1.);
}
#else
float shopLight(float code){
  int kind=int(code/${SHOP_VARIANTS}.);float draw=shopRand(code,0.,5.);
  if(${kindIs("vacant")})return 0.;
  if(${kindIs("cafe", "restaurant", "bar")})return draw<.9?1.:.25;
  if(${kindIs("grocer")})return draw<.75?1.:.3;
  return draw<.12?1.:draw<.68?.42:draw<.8?.16:0.;
}
#endif
vec3 shopTone(float code){
  int kind=int(code/${SHOP_VARIANTS}.);
  return ${kindIs("grocer", "pharmacy", "office")}?vec3(.93,.97,1.):${kindIs("bar")}?vec3(1.,.70,.44):${kindIs("gallery", "salon", "clothes")}?vec3(1.,.94,.84):vec3(1.,.80,.54);
}
float inBox(vec2 p,vec2 at,vec2 half_,float soft){vec2 d=half_-abs(p-at);return clamp(d.x/soft+.5,0.,1.)*clamp(d.y/soft+.5,0.,1.);}
float inDisc(vec2 p,vec2 at,float r,float soft){return clamp((r-length(p-at))/soft+.5,0.,1.);}
vec3 shopStock(float code,float pick){
  // The quiet colours of packed goods, a bright one now and then.
  return pick<.3?vec3(.62,.60,.55):pick<.5?vec3(.30,.27,.24):pick<.66?vec3(.50,.40,.28):pick<.78?vec3(.24,.31,.36):pick<.88?vec3(.32,.38,.27):pick<.95?vec3(.55,.20,.15):vec3(.72,.58,.22);
}

/** What stands at a depth behind the glass, seen flat: colour, and how much of the pixel it covers. */
vec4 shopCutout(int kind,float code,vec2 p,float depth,float soft,out float glow){
  glow=0.;
  float step_=${kindIs("clothes")}?.52:${kindIs("goods", "pharmacy")}?.21:${kindIs("salon")}?.86:.98;
  float id=floor(p.x/step_)+floor(depth*7.)*19.,r=shopRand(code,id,11.),r2=shopRand(code,id,12.);
  vec2 q=vec2((fract(p.x/step_)-.5)*step_,p.y);
  if(${kindIs("cafe", "restaurant", "bar")}){
    if(r<.14)return vec4(0.);
    q.x+=(r2-.5)*.16;
    vec3 wood=mix(vec3(.13,.085,.055),vec3(.34,.22,.13),step(.5,shopRand(code,1.,13.)));
    float tall=${kindIs("bar")}?1.32:1.,a=0.;
    a=max(a,inBox(q,vec2(0.,.31*tall),vec2(.17,.012),soft));
    a=max(a,inBox(q,vec2(0.,.155*tall),vec2(.013,.155*tall),soft));
    a=max(a,inBox(q,vec2(0.,.008),vec2(.09,.01),soft));
    float s=abs(q.x)-.29;
    float chair=max(inBox(vec2(s,q.y),vec2(0.,.19*tall),vec2(.085,.014),soft),inBox(vec2(s,q.y),vec2(.078,.28*tall),vec2(.012,.1),soft));
    chair=max(chair,max(inBox(vec2(s,q.y),vec2(-.07,.095*tall),vec2(.008,.095*tall),soft),inBox(vec2(s,q.y),vec2(.074,.095*tall),vec2(.008,.095*tall),soft)));
    float jar=inBox(q,vec2(.03,.345*tall),vec2(.016,.026),soft);
    glow=jar*step(.5,r);
    return vec4(mix(mix(wood,vec3(.09),chair),vec3(.86,.74,.50),jar),max(max(a,chair),jar));
  }
  if(${kindIs("clothes")}){
    if(r<.3)return vec4(0.);
    // A dressed figure on a stand: head, shoulders to waist, a coat, dress or trousers.
    float w=q.y>.44?mix(.055,.088,smoothstep(.44,.60,q.y))*(1.-smoothstep(.60,.655,q.y)*.62):(r2<.45?mix(.12,.055,smoothstep(.2,.44,q.y)):.062);
    float body=clamp((w-abs(q.x))/soft+.5,0.,1.)*step(r2<.45?.22:.05,q.y)*step(q.y,.655);
    if(r2>=.45)body*=1.-inBox(q,vec2(0.,.17),vec2(.012,.15),soft);
    float head=inDisc(q*vec2(1.25,1.),vec2(0.,.725),.045,soft),foot=max(inBox(q,vec2(0.,.01),vec2(.09,.012),soft),inBox(q,vec2(0.,.12),vec2(.008,.12),soft));
    vec3 cloth=mix(shopStock(code,shopRand(code,id,14.)),vec3(.10,.10,.11),step(.55,shopRand(code,id,15.)));
    if(q.y<.43&&r2>=.45)cloth=vec3(.14,.16,.20);
    return vec4(mix(vec3(.66,.60,.54),cloth,body),max(body,max(head,foot*.9)));
  }
  if(${kindIs("salon")}){
    float a=max(inBox(q,vec2(0.,.24),vec2(.12,.035),soft),inBox(q,vec2(.1,.38),vec2(.025,.13),soft));
    a=max(a,max(inBox(q,vec2(0.,.11),vec2(.02,.11),soft),inBox(q,vec2(0.,.012),vec2(.11,.014),soft)));
    return vec4(vec3(.07),a);
  }
  if(${kindIs("goods", "pharmacy")}){
    // Wares of all heights on a low stage.
    float top=.2+.05+.2*r*r,w=.035+.055*r2;
    float a=r<.2?0.:(r2>.62?max(inDisc(q,vec2(0.,top),w*.9,soft),inBox(q,vec2(0.,top*.5+.1),vec2(w*.35,top*.5-.1),soft)):inBox(q,vec2(0.,(top+.2)*.5),vec2(w,(top-.2)*.5),soft));
    vec3 ware=${kindIs("pharmacy")}?mix(vec3(.80,.84,.82),vec3(.25,.52,.40),step(.7,shopRand(code,id,16.))):shopStock(code,shopRand(code,id,16.))*1.15;
    return vec4(ware,a);
  }
  if(${kindIs("office")}){
    float a=max(inBox(q,vec2(0.,.3),vec2(.30,.014),soft),max(inBox(q,vec2(-.27,.15),vec2(.012,.15),soft),inBox(q,vec2(.27,.15),vec2(.012,.15),soft)));
    float screen=inBox(q,vec2(.06,.42),vec2(.1,.062),soft);glow=screen*step(.6,r)*.5;
    float leaf=r2<.4?max(inDisc(q*vec2(1.,.7),vec2(-.40,.36),.09,soft),inBox(q,vec2(-.40,.08),vec2(.05,.08),soft)):0.;
    return vec4(mix(mix(vec3(.42,.38,.33),vec3(.10,.13,.17),screen),vec3(.12,.19,.10),leaf),max(max(a,screen),leaf));
  }
  if(${kindIs("gallery")}&&r<.4){
    float a=max(inBox(q,vec2(0.,.17),vec2(.08,.17),soft),inDisc(q*vec2(1.3,1.),vec2(.0,.45),.1*(.7+r),soft));
    return vec4(q.y<.34?vec3(.78):vec3(.30,.27,.24),a);
  }
  return vec4(0.);
}

/** The back wall of a shop floor. */
vec3 shopBack(int kind,float code,vec2 p,float soft,float h,out float glow){
  glow=0.;
  float paper=shopRand(code,0.,21.),run=p.x/.075,row=p.y/.21;
  vec3 wall=mix(vec3(.70,.67,.61),vec3(.40,.42,.40),step(.6,paper));
  if(${kindIs("restaurant")})wall=paper<.22?vec3(.25,.15,.115):paper<.45?vec3(.46,.42,.36):paper<.7?vec3(.52,.44,.34):vec3(.15,.19,.18);
  if(${kindIs("goods")})wall=paper<.5?vec3(.42,.36,.29):vec3(.30,.33,.32);
  if(${kindIs("bar")})wall=vec3(.12,.085,.07);
  if(${kindIs("gallery", "salon", "pharmacy", "office", "clothes")})wall=vec3(.80,.79,.76);
  float id=floor(p.x/.8),r=shopRand(code,id,22.),px=(fract(p.x/.8)-.5)*.8;
  if(${kindIs("grocer")}||${kindIs("goods")}||${kindIs("bar")}){
    bool full=${kindIs("grocer")};
    float pick=shopRand(code,floor(run)+floor(row)*61.,23.),tall=.35+.5*shopRand(code,floor(run)+floor(row)*61.,24.);
    float ware=step(fract(row),tall)*step(.1,fract(run))*step(full?.04:.38,pick);
    vec3 shelf=mix(wall*.55,shopStock(code,fract(pick*7.3))*(full?1.2:1.),ware);
    if(${kindIs("bar")}){shelf=mix(vec3(.26,.14,.06),fract(pick*5.)<.5?vec3(.12,.22,.10):vec3(.40,.20,.05),ware*step(.35,fract(run))*step(fract(run),.8));glow=.35*step(.42,p.y);}
    shelf=mix(shelf,full?vec3(.60):vec3(.24,.17,.11),step(.93,fract(row)));
    // Where the wares are under a pixel or two they settle to their mean.
    shelf=mix(shelf,full?vec3(.44,.40,.35):${kindIs("bar")}?vec3(.24,.15,.07):vec3(.34,.29,.24),smoothstep(.35,.9,soft/.075));
    float zone=${kindIs("bar")}?step(.42,p.y)*step(p.y,1.05):full?step(p.y,1.14):step(p.y,1.24)*step(.12,r);
    return mix(wall,shelf,zone);
  }
  if(${kindIs("cafe")}){
    // Boards with the day's list, or a shelf of cups and loaves.
    float board=inBox(vec2(px,p.y),vec2(0.,.86),vec2(.3,.15),soft);
    vec3 ink=mix(vec3(.055,.06,.06),vec3(.55),step(.62,fract(p.y/.05))*step(.25,shopRand(code,floor(p.x/.06)+floor(p.y/.05)*31.,25.))*.6);
    float loaf=step(.42,p.y)*step(p.y,.72)*step(fract((p.y-.42)/.15),.5)*step(.2,fract(p.x/.13));
    return mix(mix(wall,vec3(.46,.29,.14),loaf*step(.3,r)),ink,board*step(r,.7));
  }
  if(${kindIs("clothes")}){
    float hang=step(.30,p.y)*step(p.y,.66-.05*shopRand(code,floor(p.x/.035),26.));
    vec3 cloth=shopStock(code,shopRand(code,floor(p.x/.035),27.))*.9;
    cloth=mix(cloth,vec3(.32,.30,.28),smoothstep(.3,.9,soft/.035));
    return mix(wall,cloth,hang*step(.25,r));
  }
  if(${kindIs("salon")}){
    float mirror=inBox(vec2((fract(p.x/.86)-.5)*.86,p.y),vec2(0.,.62),vec2(.2,.27),soft);
    float edge=mirror-inBox(vec2((fract(p.x/.86)-.5)*.86,p.y),vec2(0.,.62),vec2(.175,.245),soft);
    glow=edge*.8;return mix(mix(wall,vec3(.36,.40,.42),mirror),vec3(.95),edge);
  }
  if(${kindIs("pharmacy")}){
    float seam=max(step(.95,fract(p.x/.3)),step(.93,fract(p.y/.105)));
    float ware=step(.5,p.y)*step(p.y,1.05)*step(fract(row),.6)*step(.15,fract(run));
    return mix(wall*(1.-.25*seam),mix(vec3(.75,.80,.78),shopStock(code,shopRand(code,floor(run)+floor(row)*61.,23.)),.45),ware);
  }
  // Pictures of a gallery, prints of a dining room or an office.
  float wide=${kindIs("gallery")}?.3:.14,high=${kindIs("gallery")}?.24:.1;
  vec2 q=vec2(px+(r-.5)*.1,p.y);float at=${kindIs("gallery")}?.68:.75;
  float frame=inBox(q,vec2(0.,at),vec2(wide*(.6+.4*r),high),soft)*step(.18,r);
  vec2 brush=floor((q+vec2(1.))*vec2(9.,11.)*(.6+r));
  return mix(wall,mix(shopStock(code,shopRand(code,id,28.)),shopStock(code,shopRand(code,brush.x+brush.y*17.+id*5.,29.)),.45)*1.1,frame);
}

/** What a pane of a shop shows. at: along the wall and over the pavement, in units. */
vec3 shopWindow(vec3 wallBase,vec3 dayGlass,vec3 N,mat3 frame,float code,vec2 at,float h,float rise,float shadowVis,float obs){
  int kind=int(code/${SHOP_VARIANTS}.);
  vec3 V=viewEye.w>.5?normalize(viewEye.xyz-point):normalize(vec3(-viewAway.x*cos(viewTilt),sin(viewTilt),-viewAway.y*cos(viewTilt)));
  vec3 rd=-vec3(dot(V,frame[0]),dot(V,frame[1]),max(dot(V,N),.09));
  rd.y=abs(rd.y)<1e-4?1e-4:rd.y;
  float H=h*rise,D=1.7+1.3*shopRand(code,0.,31.),open=shopLight(code),pixel=max(fwidth(at.x),fwidth(at.y))+.002;
  vec3 ro=vec3(at,0.),tone=shopTone(code);
  float tz=D/-rd.z,ty=((rd.y>0.?H:0.)-at.y)/rd.y,t=min(tz,ty),glow=0.,part=0.;
  vec3 hp=ro+rd*t,rc;
  if(tz<ty)rc=shopBack(kind,code,hp.xy,pixel*(1.+t),H,glow);
  else if(rd.y>0.){rc=vec3(.62,.60,.57);part=step(.86,fract(hp.x/.7))*step(.3,fract(hp.z/.5));glow=open>.9?part*(${kindIs("grocer", "office", "pharmacy", "clothes")}?1.:.2):0.;rc*=${kindIs("bar", "restaurant", "goods")}?.4:.8;}
  else rc=(${kindIs("cafe", "restaurant", "bar", "clothes")}?vec3(.27,.18,.11)*(.86+.2*step(.5,fract(hp.z*6.))):vec3(.46,.45,.43)*(.92+.08*step(.5,fract(floor(hp.x*3.)*.5+floor(hp.z*3.)*.5))));
  // The counter runs along the back; a display window has a low stage behind the glass.
  bool stage=${kindIs("goods", "pharmacy", "clothes")};
  float high=stage?(${kindIs("clothes")}?.05:.2):.44,near=stage?.06:D*.62,deep=stage?.5:D*.62+.24;
  if(stage||${kindIs("cafe", "bar", "grocer")}){
    float front=near/-rd.z,yf=at.y+rd.y*front,over=rd.y<0.?(high-at.y)/rd.y:1e4,zo=-rd.z*over;
    float hit=yf<high&&yf>0.?front:(zo>near&&zo<deep&&over>0.?over:1e4);
    if(hit<t){
      t=hit;hp=ro+rd*t;glow=0.;
      vec3 body=stage?mix(vec3(.62,.60,.56),vec3(.17,.14,.12),step(.5,shopRand(code,0.,32.))):mix(vec3(.30,.19,.11),vec3(.66,.65,.62),step(.55,shopRand(code,0.,32.)));
      rc=body*(hit==front?.72:1.);
      if(${kindIs("cafe")}&&hit==front&&hp.y>.2&&hp.y<.41){float cake=shopRand(code,floor(hp.x/.07)+floor(hp.y/.1)*41.,33.);rc=mix(vec3(.66,.54,.38),mix(vec3(.42,.22,.09),vec3(.75,.55,.30),cake),step(.25,fract(hp.x/.07))*step(fract(hp.y/.1),.6));glow=.55;}
    }
  }
  // Two rows of cut-outs, the near one last.
  for(int i=1;i>=0;i--){
    float d=stage?(i==0?.24:.42):(i==0?.38:D*.52),tc=d/-rd.z,shine;
    if(tc>=t||${kindIs("clothes")}&&i==1)continue;
    vec4 thing=shopCutout(kind,code,(ro+rd*tc).xy,d,pixel*(1.+tc),shine);
    if(thing.a>.02){rc=mix(rc,thing.rgb,thing.a);glow=mix(glow,shine,thing.a);if(thing.a>.5){t=tc;hp=ro+rd*t;}}
  }
  float depth=-hp.z;
  // Lamps hang over tables and counters.
  float lamps=0.;
  if(${kindIs("cafe", "restaurant", "bar", "gallery", "salon")}){
    float d=.55+.5*shopRand(code,0.,34.),tl=d/-rd.z;
    if(tl<t+.2){
      vec2 p=(ro+rd*tl).xy;float gap=.42+.4*shopRand(code,0.,35.),drop=H*(.62+.12*shopRand(code,0.,36.));
      vec2 q=vec2((fract(p.x/gap)-.5)*gap,p.y-drop);float soft=pixel*(1.+tl);
      rc=mix(rc,vec3(.05),clamp((.006-abs(q.x))/soft+.5,0.,1.)*step(0.,q.y)*.8);
      lamps=inDisc(q*vec2(1.,1.25),vec2(0.),.045,soft)+.22*exp(-dot(q,q)*70.);
    }
  }
  // By day the floor is lit through its window and falls off fast; lamps that are on still show.
  float corner=.6+.4*smoothstep(0.,.3,min(hp.y,H-hp.y));
  vec3 day=sunShadeWith(vec3(1.),0.,1.);
  vec3 dayRoom=rc*corner*(.13+.55/(1.+1.5*depth))*vec3(.90,.95,1.)*day*1.6+tone*(lamps*.55+glow*rc*.35)*step(.3,open)*day;
  // By night the open shop is bright to its back wall; a closed one keeps the lamps over its display, and an empty one still
  // has the lit street in its glass.
#ifdef NIGHT_LAMPS
  float reach=open>.9?.62+.38/(1.+.35*depth):open*(.65+1.5/(1.+9.*depth*depth));
  vec3 nightRoom=rc*tone*corner*reach*1.25;
  nightRoom=nightRoom/(1.+.5*nightRoom)+tone*(lamps*1.3+glow*rc*1.1)*smoothstep(.1,.9,open)+rc*.012+vec3(.03,.028,.025);
#else
  float reach=open>.9?.62+.38/(1.+.35*depth):open*1.5/(1.+9.*depth*depth);
  vec3 nightRoom=rc*tone*corner*reach*1.25;
  nightRoom=nightRoom/(1.+.5*nightRoom)+tone*(lamps*1.3+glow*rc*1.1)*step(.2,open)+rc*.012+vec3(.008,.011,.018);
#endif
  // Paper on the glass, notices, and the frosted band of an office.
  float cell=floor(at.x/.34),r=shopRand(code,cell,41.);vec2 note=vec2((fract(at.x/.34)-.5)*.34,at.y);
  float paper=0.;vec3 sheet=vec3(.7);
  if(${kindIs("vacant")}){paper=shopRand(code,0.,42.)<.6?.97:0.;sheet=vec3(.55,.50,.42)*(.9+.14*step(.5,fract(at.x/.8)));}
  else if(${kindIs("office")}){paper=shopRand(code,0.,42.)<.6?smoothstep(.36,.38,at.y)*smoothstep(.84,.82,at.y)*.72:0.;sheet=vec3(.62,.66,.68);}
  else if(r<(${kindIs("grocer")}?.46:.05)){
    float tall=.1+.12*shopRand(code,cell,43.),up=${kindIs("grocer")}?.42+.3*shopRand(code,cell,44.):.62;
    paper=inBox(note,vec2(0.,up),vec2(.07+.06*shopRand(code,cell,45.),tall),pixel);
    sheet=mix(vec3(.78,.76,.70),shopStock(code,shopRand(code,cell,46.))*1.1,step(.4,shopRand(code,cell,47.)));
    sheet=mix(sheet,sheet*.55,step(.55,fract(note.y/.034))*inBox(note,vec2(0.,up-tall*.25),vec2(.045,tall*.5),pixel)*.7);
  }
  dayRoom=mix(dayRoom,sheet*day*.62,paper);
  nightRoom=mix(nightRoom,sheet*(.03+.30*open*tone),paper);
  // The dark glass mirrors the street: the fronts across the way, the pavement under them and the sky over them.
  float ndv=clamp(dot(N,V),0.,1.),fresnel=.15+.55*pow(1.-ndv,2.2);
  vec3 R=reflect(-V,N),across=point+R*(6./max(dot(R,N),.05));
  // Old glass is never quite flat, so all of it swims a little.
  across.y+=.05*sin(at.x*5.1+at.y*3.7)+.04*sin(at.y*9.+at.x*2.3);
  float far=dot(across,frame[0])+.06*sin(at.y*4.3+at.x*1.7),plot=floor(far/6.5),house_=rand(plot+400.,3.,8.),pitch=.95+.7*rand(plot+400.,4.,8.);
  float blur=.09+1.4*fwidth(far),rows=fract(across.y/1.32),cols=fract(far/pitch);
  float pane=smoothstep(.27-blur,.27+blur,cols)*smoothstep(.73+blur,.73-blur,cols)*smoothstep(.2-blur,.2+blur,rows)*smoothstep(.82+blur,.82-blur,rows);
  pane=mix(pane,.35,smoothstep(.3,.9,fwidth(far)/pitch));
  vec3 front=sunShadeWith(mix(mix(vec3(.58,.54,.47),vec3(.38,.30,.25),house_),vec3(.16,.18,.20),pane*.62),max(-dot(N,sunDir),0.),1.);
  float cars=.5+.13*sin(far*1.1+house_*9.)+.06*sin(far*2.7),roof_=5.2+3.2*house_;
  vec3 sky=sunSkyTint*1.15+vec3(.14),mirror=across.y<.1?day*vec3(.22,.22,.23):mix(front,sky,smoothstep(roof_-.15,roof_+.15,across.y));
  mirror=mix(mirror,day*mix(vec3(.05),vec3(.26,.27,.29),step(.5,fract(plot*.37+floor(far/1.9)*.61))),smoothstep(cars+.05,cars-.05,across.y)*step(.1,across.y)*.8);
  vec3 dayPane=mix(dayRoom,mirror,fresnel*(1.-.6*paper));
  if(sunShadowParams.x>=-0.5&&shadowVis>.05){vec3 half_=normalize(V+sunDir);dayPane+=sunColor*pow(max(dot(N,half_),0.),40.)*shadowVis*(1.-nightGlow)*.3;}
  vec3 mean=mix(dayGlass*.8,tone*(open>.9?.62:.2*open),nightGlow);
  return mix(mean,mix(dayPane,nightRoom,nightGlow),obs);
}
`;

/** A corner of the wall's triangle, to read the wall's direction from without the noise of screen derivatives. */
export const shopVertexOut = "flat out vec3 wallCorner;\n", shopVertexSet = "  wallCorner=position;\n";

/** Which shop the column belongs to. A shop front nobody has listed is an office or stands empty. */
export const shopPickChunk = `
  vec3 shopN=N;mat3 shopWall=wFrame;
  if(shopOn>.5){
    vec2 way=point.xz-wallCorner.xz;
    if(dot(way,way)>.04&&abs(N.y)<.1){
      shopN=normalize(vec3(-way.y,0.,way.x));if(dot(shopN,N)<0.)shopN=-shopN;
      vec3 T=vec3(shopN.z,0.,-shopN.x);shopWall=mat3(dot(T,wFrame[0])<0.?-T:T,vec3(0.,1.,0.),shopN);
    }
  }
  float shopCode=0.;vec4 shopHere=vec4(0.);
  if(shopOn>.5&&k<.5&&(style<3.5||curtain)){
    shopHere=shopFind(point+shopWall[0]*((col+.5-along)*bay),shopN);shopCode=shopHere.x;
    if(shopCode<.5&&(style>1.5&&style<2.5||frontShops))shopCode=${SHOP_VARIANTS}.*(rand(seed,floor(col/3.),140.)<.7?${SHOP_KINDS.indexOf("office") + 1}.:${SHOP_KINDS.indexOf("vacant") + 1}.)+floor(rand(seed,floor(col/3.),141.)*${SHOP_VARIANTS}.);
  }
  // The door of a house stays where a shop takes the windows beside it; only the board runs on over it.
  bool shopBoard=shopCode>.5,shopFront=shopBoard&&!(style<1.5&&!frontShops&&rand(seed,col,91.)<.28),shopDoor=shopFront&&mod(col+floor(shopRand(shopCode,0.,6.)*3.),3.)<.5;`;

export const shopOpeningChunk = `
  if(shopFront&&!frontArches){door=false;if(!curtain){hw=.45*bay;hi=1.34;lo=shopDoor?.02:.08+.16*step(.5,shopRand(shopCode,0.,7.));}}`;

/** The shop's own light at night, before the glass is mixed. */
export const shopLitChunk = `
  if(shopFront){lit=shopLight(shopCode)>.1;warm=shopTone(shopCode)*(shopLight(shopCode)>.9?.85:.3);}`;

export const shopTrimChunk = `
  if(shopFront&&!frontArches)trim=sunShadeWith(shopPaint(shopCode)*1.05,sunFace,shadowVis);`;

/** A bar under the top light, and the leaf of the door. */
export const shopBarsChunk = `
    if(shopFront&&!arch){
      pane*=1.-span(y,1.1,1.128,wy);
      if(shopDoor)pane*=1.-max(max(span(x,-.225,-.2,wx),span(x,.2,.225,wx)),span(y,.02,.1,wy)*span(x,-.2,.2,wx));
      else if(bay>1.2)pane*=1.-span(x,-.012,.012,wx);
    }`;

/** The board over the windows. */
export const shopBoardChunk = `
  vec3 letterGlow=vec3(0.);
  if(shopBoard&&!frontArches){
    float board=span(y,1.38,1.6,wy)*fine;
    vec3 paint=shopPaint(shopCode);
    float sign=mod(shopHere.y,128.);
    if(sign>.5&&board>0.&&abs(dot(point.xz-shopHere.zw,shopN.xz))<.5){
      // Its words stand at the middle of the shop's front, read from the pavement.
      float wide=.88*frontRise,off=dot(point.xz-shopHere.zw,vec2(shopN.z,-shopN.x))/wide+.5;
      if(off>0.&&off<1.){
        vec2 field=vec2(mod(sign-1.,${SIGN_COLUMNS}.),floor((sign-1.)/${SIGN_COLUMNS}.)),size=vec2(${SIGN_COLUMNS}.,${SIGN_ROWS}.);
        float ink=textureLod(shopSigns,(field+vec2(off,clamp((1.6-y)/.22,.02,.98)))/size,log2(max(max(wx/wide*256.,wy/.22*64.),1.))).r;
        float hue=shopRand(shopCode,0.,8.);
        vec3 letters=paint.g>.45?vec3(.09,.10,.11):hue<.4?vec3(.80,.77,.68):hue<.62?vec3(.72,.52,.22):hue<.76?vec3(.85):hue<.88?vec3(.60,.72,.56):vec3(.74,.30,.22);
        letterGlow=letters*shopTone(shopCode)*(shopLight(shopCode)>.9?.85:0.)*ink*nightGlow*board;
        paint=mix(paint,letters,ink);
      }
    }
    detail=mix(detail,sunShadeWith(paint,sunFace,shadowVis)+paint*spill/(1.+4.*spill),board);
    detail*=1.-.4*span(y,1.355,1.38,wy)*fine;
    detail+=letterGlow;
  }`;

/** How near the eye, in units, a front's own model of its awning takes the place of the drawn one. */
const AWNING_NEAR = 28;
/** The awning stands out from the wall: the ray to the eye meets its cloth on the way. */
export const shopAwningChunk = `
  if(shopOn>.5&&up<2.3&&fine>.01&&(style<3.5||curtain)){
    vec3 toEye=viewEye.w>.5?normalize(viewEye.xyz-point):viewFront;
    vec3 way=vec3(dot(toEye,shopWall[0]),toEye.y/frontRise,max(dot(toEye,shopN),.02));
    const float OUT=.5,TOP=${AWNING_TOP},FALL=${AWNING_FALL};
    if(shopBoard&&!frontArches&&shopCloth(shopCode).r>0.)detail*=mix(1.,.62,span(y,.1,TOP,wy)*(1.-nightGlow));
    float reach=OUT/way.z,hem=up+way.y*reach,slope=(TOP-up)/(way.y+FALL*way.z);
    bool skirt=hem<TOP-OUT*FALL&&hem>TOP-OUT*FALL-.1;
    float hit=skirt?reach:(slope>0.&&slope*way.z<OUT?slope:-1.);
    if(hit>0.){
      float there=along+way.x*hit/bay,post=floor(there);
      vec4 shop=shopFind(point+shopWall[0]*((post+.5-along)*bay),shopN);float code=shop.x;
      if(shop.y>127.5&&viewEye.w>.5&&distance(viewEye.xyz,point)<${AWNING_NEAR}.)code=0.;
      vec3 cloth=code>.5?shopCloth(code):vec3(-1.);
      if(cloth.r>0.){
        if(shopRand(code,0.,3.)<.22)cloth=mix(cloth,vec3(.72,.70,.64),step(.5,fract(there*bay/.22)));
        vec3 lie=skirt?shopN:normalize(shopN*FALL+vec3(0.,1.,0.));
        float inside=shopLight(code)>.9?1.:0.;
        vec3 seen=sunShadeWith(cloth,max(dot(lie,sunDir),0.),shadowVis)*(skirt?.86:1.);
        seen+=cloth*(spill/(1.+5.*spill)+shopTone(code)*inside*(skirt?.07:.03)*nightGlow);
        detail=mix(detail,seen,fine);
      }
    }
  }`;
