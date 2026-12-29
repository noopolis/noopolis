// The street fronts of Rome in the Detailed look. The wall is half a metre thick: the eye is followed into every opening
// to its jamb, head, threshold, boards or room, and the sun is followed back out of it. Travertine frames stand proud of
// brick fronts, plastered houses frame their doors in timber. Measures: House of Diana at Ostia and Trajan's Market.
import { ancientFinishId as id } from "../layout/index.ts";

const EDGE = "const float FACE=.025,STEP=.045;";

/** What stands in an opening: planks slid into the groove of the threshold, a door of two leaves, a shutter or a room. */
export const romeHoleChunk = `
#ifndef MODERN_ONLY
${EDGE}
vec2 romeSpot;
float romeIn(vec2 p,float w,float lo,float hi,bool arch){
  float side=arch&&p.y>hi-w?w-length(vec2(p.x,p.y-hi+w)):min(w-abs(p.x),hi-p.y);
  return min(side,p.y-lo);
}
vec3 romeLit(vec3 paint,float ndl,float vis,float open,vec3 spill){
  vec3 c=sunShadeWith(paint,ndl,vis)*open;
#ifdef NIGHT_LAMPS
  return nightKnee(nightWall(c,paint)+(paint+NIGHT_SHEEN)*spill*open);
#else
  return c+paint*spill*open;
#endif
}
vec3 romeTravertine(vec2 p,float seed){
  float bed=texture(ancientTile,vec2(p.x*.55+seed*.13,p.y*2.1)).g,soot=texture(ancientTile,p*.7+seed*.21).g;
  float pit=smoothstep(.58,.78,texture(ancientTile,vec2(p.x*1.9,p.y*6.1)+seed*.07).g);
  return vec3(.78,.70,.575)*(.80+.36*bed)*(1.-.16*pit)*(1.-.22*smoothstep(.48,.70,soot));
}
vec3 romeWood(float seed){
  float stain=rand(seed,15.,5.);
  return stain<.45?vec3(.36,.305,.245):stain<.82?vec3(.31,.225,.16):stain<.93?vec3(.36,.18,.13):vec3(.27,.30,.265);
}
vec3 romeGrain(vec3 c,vec2 p,float id){
  float fibre=texture(ancientTile,vec2(p.x*3.7+id*.37,p.y*.23+id*.61)).g,knot=texture(ancientTile,vec2(p.x*.9+id*.19,p.y*.5)).g;
  return c*(.56+.86*fibre)*(.86+.28*knot);
}
// Upright planks a foot wide; the last one towards the right is the door they leave free.
vec3 romePlanks(vec2 p,float w,float lo,float hi,float right,float seed,float col,float fp){
  float u=p.x*right+w,gate=2.*w-.35,n=max(floor(gate/.105+.5),1.),wide=gate/n;
  bool leaf=u>gate;
  float cell=leaf?(u-gate)/.117:u/wide,id=floor(cell)+(leaf?31.:0.),e=min(fract(cell),1.-fract(cell))*(leaf?.117:wide);
  vec3 c=romeGrain(romeWood(seed),p,id+col*7.)*(.76+.42*rand(seed,id+col*5.,41.));
  // Each plank laps over the next, so one edge is bright and the other in shade.
  c*=1.-.70*(1.-smoothstep(.0015,.005+fp,e));
  c*=1.+.16*(smoothstep(.014+fp,.004,fract(cell)*(leaf?.117:wide))-.5)*(1.-smoothstep(.01,.03,fp));
  if(leaf){
    float bar=min(abs(p.y-mix(lo,hi,.22)),abs(p.y-mix(lo,hi,.74)))-.030;
    c*=1.-.45*smoothstep(.012+fp,.0,abs(bar-.006));
    if(bar<0.)c=romeGrain(romeWood(seed)*1.06,p.yx,col+3.);
    vec2 nail=vec2((fract(cell)-.5)*.117,abs(bar+.030));
    c=mix(c,vec3(.10,.085,.075),1.-smoothstep(.006,.010+fp,length(nail)));
    c=mix(c,vec3(.085,.075,.07),1.-smoothstep(.0,.008+fp,abs(length(vec2(u-gate-.055,p.y-mix(lo,hi,.46)))-.024)));
    c*=1.-.75*smoothstep(.007+fp,.002,u-gate);
  }
  // Rain has greyed the foot of the boards.
  return mix(c,dot(c,vec3(.36))*vec3(1.05,1.,.92),.55*smoothstep(.34,.0,p.y-lo));
}
// Two leaves with framed panels and bronze studs, the door of a house.
vec3 romeLeaves(vec2 p,float w,float lo,float hi,float seed,float col,float fp){
  float u=abs(p.x)/w,v=(p.y-lo)/(hi-lo),rows=3.,cell=v<.34?v/.34:v<.80?(v-.34)/.46:(v-.80)/.20,tall=(hi-lo)*(v<.34?.34:v<.80?.46:.20);
  vec3 c=romeGrain(romeWood(seed+3.)*vec3(.82,.76,.72),p,step(0.,p.x)+col);
  vec2 e=vec2(min(u,1.-u)*w,min(cell,1.-cell)*tall)-vec2(.034,.030);
  float in_=min(e.x,e.y);
  c*=in_>0.?.86:1.05;
  c*=1.-.55*smoothstep(.007+fp,.0,abs(in_))*(e.y<e.x&&cell<.5?.35:1.);
  c*=1.-.8*smoothstep(.004+fp,.0,u*w);
  vec2 stud=vec2(abs(u-.5)*w-w*.30,min(cell,1.-cell)*tall-.014);
  return mix(c,vec3(.40,.30,.15),(1.-smoothstep(.008,.012+fp,length(stud)))*.8);
}
// Goods on the shelves of a shop: jars, folded cloth or baskets, by its trade.
vec4 romeGoods(vec2 p,float trade,float seed){
  vec2 cell=vec2(p.x/.115,p.y/.27),f=fract(cell);float id=rand(seed,floor(cell.x)+40.,floor(cell.y)+3.);
  if(f.y>.93)return vec4(.40,.30,.21,1.);
  if(id<.2)return vec4(0.);
  float y=f.y*.27,r=trade<.55?mix(.018,.044,smoothstep(.0,.07,y))*(1.-.68*smoothstep(.10,.16,y)):.047;
  float top=trade<.55?.135+.07*id:trade<.8?.05+.12*id:.085;
  vec3 c=trade<.55?mix(vec3(.55,.29,.18),vec3(.67,.52,.37),id):trade<.8?mix(vec3(.62,.52,.36),vec3(.40,.16,.13),step(.6,fract(id*7.+floor(y/.022)*.37))):vec3(.44,.32,.19);
  float d=abs(f.x-.5)*.115;
  return vec4(c*(1.-.5*smoothstep(.0,r,d))*(trade>.55&&trade<.8?.72+.28*step(.25,fract(y/.022)):1.),step(d,r)*step(y,top));
}
// The room behind an open door or window. Daylight comes through the opening alone and falls off towards the back.
vec3 romeRoom(vec3 ro,vec3 rd,vec3 sun,float w,float lo,float hi,bool arch,float deep,float hx,float h,bool shop,float right,float seed,float col,float k,bool lit,vec3 warm,float vis){
  rd.x=abs(rd.x)<1e-4?1e-4:rd.x;rd.y=abs(rd.y)<1e-4?1e-4:rd.y;
  float D=shop?2.05:1.5,base=shop?lo-.02:0.,trade=rand(seed,col,97.);
  float tx=(sign(rd.x)*hx-ro.x)/rd.x,ty=((rd.y>0.?h:base)-ro.y)/rd.y,tz=(-deep-D-ro.z)/rd.z,t=min(tx,min(ty,tz));
  vec3 p=ro+rd*t,n=t==tx?vec3(-sign(rd.x),0.,0.):t==ty?vec3(0.,-sign(rd.y),0.):vec3(0.,0.,1.),c;
  vec2 q=t==tx?vec2(p.z,p.y):vec2(p.x,p.y);
  float cloud=texture(ancientTile,(t==ty?p.xz:q)*.42+seed*.17).g,fine_=texture(ancientTile,(t==ty?p.xz:q)*1.7).g;
  if(t==ty)c=rd.y>0.?vec3(.42,.32,.23)*(abs(fract(p.x/.23)-.5)<.17?1.2:.95):vec3(.44,.365,.285);
  else{
    c=rand(seed,col,71.)<.4?vec3(.55,.39,.29):vec3(.66,.58,.455);
    float dado=base+.42;
    c=mix(c,vec3(.37,.225,.18),smoothstep(.01,-.01,p.y-dado)*step(.45,rand(seed,col,72.)));
    if(shop&&t==tz){
      vec4 stock=romeGoods(vec2(p.x+hx,p.y-base-.44),trade,seed+col);
      float held=step(base+.44,p.y)*step(p.y,base+1.24)*step(p.x*right,hx*.42);
      c=mix(c*(1.-.2*held),stock.rgb,stock.a*held);
      // A back door leads on into the house.
      float gate=step(abs(p.x*right-hx*.72),.15)*step(p.y,base+.86);
      c=mix(c,vec3(.05,.042,.035),gate);
    }
    if(shop&&t==tx&&p.x*right>0.){
      // The ladder to the loft where the shopkeeper sleeps.
      float run=-p.z-deep-.42,rise=(p.y-base)*.62-run,rung=abs(fract((p.y-base)/.12)-.5)*.12;
      if(abs(rise)<.10&&run>0.)c=mix(c*.6,vec3(.40,.28,.18),max(step(.082,abs(rise)),step(rung,.012)));
    }
  }
  c*=(.80+.40*cloud)*(.92+.16*fine_);
  if(shop&&trade<.8){
    vec3 bn;float far=hx*.98,gate=w-.36;
    vec3 a=vec3(-far,base,-deep-.36),b=vec3(gate,base+.36,-deep-.08);
    if(right<0.){a.x=-gate;b.x=far;}
    float hit=roomBox(ro,rd,a,b,bn);
    if(hit<t){
      t=hit;p=ro+rd*t;n=bn;
      // Scraps of marble laid on masonry, some with a jar let into the top.
      vec2 m=n.y>.5?p.xz*vec2(5.3,8.3):vec2(p.x+p.z,p.y)*vec2(5.7,8.6);m.x+=.37*floor(m.y)+.3*sin(m.y*.9+seed);
      vec2 mf=min(fract(m),1.-fract(m));float pick=rand(seed+col,floor(m.x)+30.,floor(m.y)+30.);
      vec3 scrap=pick<.5?vec3(.60,.55,.46):pick<.75?vec3(.53,.49,.42):pick<.9?vec3(.56,.48,.37):vec3(.45,.35,.29);
      c=(n.y>.5||trade<.2?scrap*(1.-.22*(1.-smoothstep(.01,.06,min(mf.x,mf.y)))):mix(vec3(.60,.51,.39),vec3(.34,.215,.17),step(.6,rand(seed,col,73.))))*(.74+.5*cloud);
      if(n.y>.5&&trade<.45){
        float r=length(vec2((fract((p.x-a.x)/.27)-.5)*.27,p.z+deep+.22));
        c=mix(c,vec3(.50,.25,.15),1.-smoothstep(.082,.088,r));c*=1.-.88*(1.-smoothstep(.060,.070,r));
      }
      if(n.z>.5)c*=.75+.25*smoothstep(.0,.10,p.y-base);
    }
  }
  float depth=-p.z;vec3 o=vec3(p.x,p.y-(lo+hi)*.5,depth);
  float sky=(hi-lo)*w*1.5/((hi-lo)*w*1.5+dot(o,o))*(n.y>.5?1.1:n.z>.5?.92:n.y<-.5?.5:.66);
  // The corners of the room lie in their own shade.
  vec4 gap=vec4(hx-abs(p.x),p.y-base,h-p.y,D+deep-depth);
  if(abs(n.x)>.5)gap.x=1.;else if(n.y>.5)gap.y=1.;else if(n.y<-.5)gap.z=1.;else gap.w=1.;
  gap=smoothstep(vec4(-.02),vec4(.30),gap);sky*=(.7+.3*gap.x)*(.66+.34*gap.y)*(.7+.3*gap.z)*(.7+.3*gap.w);
  vec2 way=p.xy+sun.xy/max(sun.z,1e-3)*depth;
  float sunny=sun.z>.02?smoothstep(-.02,.02,romeIn(way,w,lo,hi,arch))*vis:0.;
  vec3 day=sunShadeWith(c,0.,0.)*(.33+.85*sky);
  if(sunny>0.)day=mix(day,sunShadeWith(c,max(dot(n,sun),0.),1.),sunny);
  vec3 lamp=p-vec3(0.,h*.7,-deep-.5);
  vec3 night=lit?c*warm*(.36+1./(1.+dot(lamp,lamp))):c*.10+vec3(.025,.025,.04);
  return mix(day,night,nightGlow);
}
// kind: 0 a room, 1 planks, 2 the leaves of a house door, 3 a window's shutter. reveal: the paint of the jamb.
vec3 romeHole(vec2 q,vec3 eye,vec3 sun,float w,float lo,float hi,bool arch,float deep,float kind,vec3 reveal,float brick,float grille,float hx,float h,bool shop,float right,float seed,float col,float k,bool lit,vec3 warm,float vis,vec3 spill,float fp){
  vec2 s=-eye.xy/eye.z;s=vec2(abs(s.x)<1e-4?1e-4:s.x,abs(s.y)<1e-4?1e-4:s.y);
  float tx=((s.x>0.?w:-w)-q.x)/s.x,ty=((s.y>0.?hi:lo)-q.y)/s.y,t=min(tx,ty);
  vec3 n=tx<ty?vec3(-sign(s.x),0.,0.):vec3(0.,-sign(s.y),0.);
  if(arch&&q.y+s.y*t>hi-w){
    vec2 c=vec2(q.x,q.y-hi+w);float a=dot(s,s),b=dot(c,s);
    t=(-b+sqrt(max(b*b-a*(dot(c,c)-w*w),0.)))/a;n=vec3(-normalize(c+s*t),0.);
  }
  float d=clamp(t,0.,deep);vec2 e=q+s*d;romeSpot=e;
  // The sun reaches a place in the opening if the way back to it leaves through the front.
  float sunny=sun.z>.02?smoothstep(-.004,.006,romeIn(e+sun.xy/sun.z*d,w,lo-.02,hi,arch))*vis:0.;
  if(grille>.5&&d>=.045){
    vec2 g=q+s*.045,bar=abs(fract(vec2(g.x/.062+.5,(g.y-lo)/.072))-.5)*vec2(.062,.072);
    if(min(bar.x,bar.y)<.0085)return romeLit(vec3(.25,.20,.155)*(.8+.4*rand(seed,floor(g.x/.031)+40.,floor(g.y/.036))),max(sun.z,0.),vis*step(0.,romeIn(g+sun.xy/max(sun.z,.02)*.045,w,lo,hi,arch)),.8,spill);
  }
  if(t<deep){
    vec3 c;float bay_=d+floor(e.x*9.)*.37;
    if(n.y>.5){
      // The threshold: a worn block, the long groove of the planks and the hole the door turns in.
      c=reveal*vec3(1.02,1.,.98)*(.95+.16*smoothstep(.5,0.,abs(e.x)/w));
      if(shop){
        float groove=smoothstep(.012+fp,.006,abs(d-deep+.03))*step(e.x*right,w-.36),pivot=1.-smoothstep(.012,.016+fp,length(vec2(e.x*right-w+.035,d-deep+.05)));
        c*=1.-.75*max(groove,pivot);
      }
    }else c=brick>.5?romeBrick(vec3(.62,.42,.31),vec2(bay_,e.y),seed,fp):reveal*(.80+.36*texture(ancientTile,vec2(bay_,e.y)*.8).g);
    if(d>.135&&n.y<.5&&brick<.5&&shop)c=mix(c,vec3(.55,.48,.38)*(.7+.6*texture(ancientTile,vec2(bay_,e.y)*.5).g),.8);
    float open=(n.y>.5?1.:n.y<-.5?.46:.82)*mix(1.,.62,d/max(deep,.01));
    return romeLit(c,max(dot(n,sun),0.),sunny,open,spill);
  }
  if(kind<.5){
    return romeRoom(vec3(e,-deep),-eye,sun,w,lo,hi,arch,deep,hx,h,shop,right,seed,col,k,lit,warm,vis);
  }
  vec3 c=kind<1.5?romePlanks(e,w,lo,hi,right,seed,col,fp):romeLeaves(e,w,lo,hi,seed,col,fp);
  if(kind>2.5){
    float cell=(e.x+w)/.062,rail=min(abs(e.y-mix(lo,hi,.2)),abs(e.y-mix(lo,hi,.8)));
    c=romeGrain(romeWood(seed+1.)*1.08,e,floor(cell)+col)*(1.-.6*(1.-smoothstep(.002,.006+fp,min(min(fract(cell),1.-fract(cell))*.062,abs(e.x)))));
    c*=1.-.4*smoothstep(.006+fp,.0,abs(rail-.024));
  }
  float rim=romeIn(e,w,lo-1.,hi,arch);
  return romeLit(c,max(sun.z,0.),sunny,(.50+.42*smoothstep(.0,.11,rim))*(.80+.20*smoothstep(.0,.05,e.y-lo)),spill);
}
#endif
`;

// Some houses have arched shops, most a straight lintel with a small window over it that lights the loft.
// Long street walls of courtyard houses let their street rooms as shops and have a second door.
export const romeOpeningsChunk = `
    if(ancientMaterial<1.5&&style<3.5){
    if(style<2.5&&k<.5&&taberna&&rand(seed,3.,83.)>.34){arch=false;hi=1.03;romeOver=rand(seed,col,85.)<.8;}
    if(style>2.5){
      if(k<.5&&!door){
        float use=rand(seed,col,91.),trade=.42+.38*rand(seed,3.,77.);
        if(use<trade){taberna=true;lo=0.;hi=1.22;hw=min(.44,.38*bay);shutterClosed=rand(seed,col,31.)<.42;}
        else if(use>.84){lo=.94;hi=1.20;hw=min(.10,.14*bay);}
      }else if(k>.5&&lo>=hi&&rand(seed,col,k+61.)<.42){lo=.46;hi=.86;hw=min(.12,.16*bay);shutterOpen=rand(seed,col,k+63.)<.5;}
    }
    // Brick fronts frame their shops in travertine, or carry them on a timber beam under a flat arch. Plaster keeps timber.
    romeFaced=finishKind==${id.latericium}.||(finishKind<.5&&albedo.r-albedo.g>.17*(dot(albedo,vec3(.299,.587,.114))+.35));
    romeFrame=arch?0.:!romeFaced?1.:rand(seed,14.,3.)<.66?2.:3.;
    if(k>.5||(!door&&!taberna)){romeFrame=0.;romeEdge=.004;}
    else{romeEdge=romeFrame==2.?.075:romeFrame==1.?.03:0.;lo=(romeFrame==2.?.085:.06)-romeEdge;}
    }
`;

// Boards that weathered grey, brown or stained red, for what is too far off to look into.
export const romeTrimChunk = `
#ifndef MODERN_ONLY
  if(classical&&ancientMaterial<1.5&&style<3.5){
    vec3 made=romeFrame==2.?vec3(.72,.65,.54):romeWood(seed)*.9;
    trim=sunShadeWith(made*shade,sunFace,shadowVis);
    wood=sunShadeWith(romeWood(seed)*(.80+.3*texture(ancientTile,vec2(x*3.1+seed,up*.22)).g)*shade,sunFace,shadowVis);
    if(door)glass=wood*.8;
  }
#endif
`;

/** The frame lies partly beside the opening: this is how much of the opening's own width it takes. */
export const romeEdgeChunk = `
#ifndef MODERN_ONLY
  if(classical&&ancientMaterial<1.5&&style<3.5)f=romeEdge;
#endif
`;

/** Looks into the opening. The chunk ends in an else: other fronts go on to the room of their own look. */
export const romeLookChunk = `
#ifndef MODERN_ONLY
  bool romeDeep=classical&&ancientMaterial<1.5&&style<3.5;
  vec3 romeEye=vec3(0.,0.,1.),romeSun=romeEye;float romeRight=1.;
  if(romeDeep){
    // The wall's direction from its corner to here: the slope of a pixel shivers, and half a metre into the wall that shows.
    vec2 way=point.xz-wallCorner.xz;
    vec3 face_=N,V=viewEye.w>.5?normalize(viewEye.xyz-point):normalize(vec3(-viewAway.x*cos(viewTilt),sin(viewTilt),-viewAway.y*cos(viewTilt)));
    if(dot(way,way)>.04&&abs(N.y)<.1){face_=normalize(vec3(-way.y,0.,way.x));face_*=sign(dot(face_,N));}
    vec3 rise=normalize(vec3(0.,1.,0.)-face_*face_.y),run=normalize(cross(rise,face_));
    romeRight=dot(run,wFrame[0])<0.?-1.:1.;run*=romeRight;
    romeEye=vec3(dot(V,run),dot(V,rise),max(dot(V,face_),.12));romeSun=vec3(dot(sunDir,run),dot(sunDir,rise),dot(sunDir,face_));
  }
  if(romeDeep){
    if(obs>.01&&shows&&pane>.01){
      bool shop=k<.5&&taberna;
      float kind=door?2.:shutterClosed?(k<.5?1.:3.):0.,deep=k<.5?(romeFrame==2.?.20:.17):shutterClosed?.06:.12;
      vec3 jamb=romeFrame==2.?romeTravertine(vec2(x,y),seed):romeFrame==1.?romeWood(seed):vec3(.70,.61,.47)*(.62+.5*dot(albedo,vec3(.4)));
      float bars=!shop&&!door&&!shutterClosed&&!shutterOpen&&rand(seed,col,k+87.)<.6?1.:0.;
      glass=mix(glass,romeHole(vec2(x,y),romeEye,romeSun,hw-f,lo+f,hi-f,arch,deep,kind,jamb,romeFaced&&romeFrame!=2.&&romeFrame!=1.&&romeBare>.5?1.:0.,bars,max(bay*.48,hw+.04),h-.04,shop,romeRight,seed,col,k,lit,warm,shadowVis,spill,max(wx,wy)),obs);
    }
  }else
#endif
`;

// What stands proud of the wall or is laid into it: arches, mouldings, sills, frames, thresholds and hung shutters.
export const romeFrontChunk = `
#ifndef MODERN_ONLY
  if(romeDeep){
    float seen=1.-smoothstep(.05,.16,max(wx,wy)),fp=max(wx,wy);
    vec2 q=vec2(x,y),lean=romeEye.xy/romeEye.z,fall=romeSun.z>.02?romeSun.xy/romeSun.z:vec2(0.);
    // How dark a place of the wall is once something keeps the sun off it.
    vec3 dim=mix(sunShadeWith(vec3(.5),0.,0.)/max(sunShadeWith(vec3(.5),sunFace,shadowVis),vec3(.001)),vec3(1.),nightGlow);
    float w=hw-f,top=hi-f;
    if(shows&&romeFaced&&romeBare>.5||shows&&romeOver&&romeBare>.5){
      // Upright bricks over the opening; over shops the arch that keeps the weight off the lintel and runs round the loft's window.
      bool wide=hw>.24;
      float from=romeFrame==2.?.125:romeFrame==3.?.055:0.,R=arch?w:wide?(romeOver?w+.09:w*1.9):1.,cy=arch?hi-w:wide?(romeOver?1.40-R:top+from+.05-w*1.9*.17):0.,rr=length(vec2(x,y-cy)),a=atan(x,y-cy),deepArc=wide?.125:.105;
      if(wide&&!arch&&!romeOver)cy=top+from+.075-R,rr=length(vec2(x,y-cy)),a=atan(x,y-cy);
      float band=wide?span(rr,R,R+deepArc,wy)*step(arch?hi-w:romeOver?top+from-.02:top+from,y)*(romeOver||arch?1.:step(abs(x),w+.10+(y-top)*.25)):span(y,hi+.004,hi+.11,wy)*span(x,-hw-.02-(y-hi)*.35,hw+.02+(y-hi)*.35,wx);
      float turn=(wide?a*R:x/(1.+(y-hi)*.6))/.0235,edge=min(fract(turn),1.-fract(turn)),joint=1.-smoothstep(.08,.26+fp*14.,edge);
      float pick=rand(seed,floor(turn)+64.,k),part=texture(ancientTile,vec2(x,y)*.5).g;
      vec3 arc=mix(romeClay(vec3(.62,.40,.28)),wallAlbedo,.45)*(.80+.34*pick)*(.72+.56*part);
      arc=mix(arc,vec3(.50,.45,.37)*.72,joint*(1.-smoothstep(.007,.018,wx))*.85);
      arc*=1.-.45*smoothstep(.008+fp,.0,abs(rr-R-deepArc))*float(wide);
      detail=mix(detail,romeLit(arc,sunFace,shadowVis,1.,spill),band*fine*(1.-.35*smoothstep(.02,.06,fp)));
    }
    // A thin brick moulding over the shops of most houses, higher up on some; its own shadow draws it.
    float rise=up-ground,sill2=k>1.5?y:9.,has=step(rand(seed,21.,3.),.72),more=step(rand(seed,22.,3.),.30);
    float drop=.03+.055*clamp(fall.y,0.,2.5),ledge=max(has*span(rise,-.03,.035,wy),more*span(sill2,0.,.045,wy));
    float under=max(has*span(rise,-.03-drop,-.03,wy),more*(k>.5&&up+storey<roof?span(h-y,0.,drop,wy):0.));
    detail*=mix(vec3(1.),dim*.88,under*fine);
    detail=mix(detail,base*(1.02+.22*smoothstep(-.03,.03,rise)),ledge*fine);
    // Eaves throw a band of shade.
    detail*=1.-.26*(1.-smoothstep(.12,.46,roof-up))*seen*(1.-nightGlow);
    if(romeOver&&shows){
      float in_=romeIn(q,.125,1.155,1.335,false);
      detail*=mix(vec3(1.),vec3(.80),smoothstep(.02,.0,-in_)*step(in_,0.)*fine);
      if(in_>-wx)detail=mix(detail,romeHole(q,romeEye,romeSun,.125,1.155,1.335,false,.12,0.,vec3(.62,.54,.42),romeBare,1.,max(bay*.48,.3),h,false,romeRight,seed,col+7.,k,lit,warm,shadowVis,spill,fp),clamp(in_/wx+.5,0.,1.)*fine);
    }
    if(shows&&k>.5&&!arch){
      // A sill of brick or stone with the runs of rain below its ends, and the leaves of the shutters hung on pins.
      float slab=step(rand(seed,23.,3.),.6);
      vec2 sq=q+lean*.02;
      float on=slab*span(sq.x,-hw-.035,hw+.035,wx)*span(sq.y,lo-.042,lo,wy),topOf=slab*span(x,-hw-.035,hw+.035,wx)*span(y,lo-.042,lo,wy)*(1.-on);
      vec2 sc=q+fall*.02;
      detail*=mix(vec3(1.),dim*.9,slab*span(sc.x,-hw-.035,hw+.035,wx)*span(sc.y,lo-.042,lo,wy)*(1.-on)*(1.-topOf)*step(y,lo-.02)*fine);
      detail*=1.-.17*slab*smoothstep(.05,.0,abs(abs(x)-hw-.01))*smoothstep(-.42,.0,y-lo+.04)*step(y,lo-.04)*seen*(.5+texture(ancientTile,vec2(x*3.,.3)).g);
      vec3 slabC=romeFaced?vec3(.62,.44,.33):romeTravertine(q,seed);
      detail=mix(detail,romeLit(slabC,max(sunDir.y,0.),shadowVis,1.05,spill),topOf*fine);
      detail=mix(detail,romeLit(slabC,sunFace,shadowVis,1.,spill),on*fine);
      if(shutterOpen){
        float sw=min(hw*.95,.15),far=hw+.012+sw;
        vec2 lq=q+lean*.022,lc=q+fall*.022;
        #define LEAF(p) (span(abs(p.x),hw+.012,far,wx)*span(p.y,lo+.005,hi-.005,wy))
        float front=LEAF(lq),flank=LEAF(q)*(1.-front),shadow=LEAF(lc)*(1.-front)*(1.-flank);
        detail*=mix(vec3(1.),dim*.92,shadow*fine);
        float cell=(abs(lq.x)-hw-.012)/sw*3.,edge=min(fract(cell),1.-fract(cell))*sw/3.,rail=min(abs(lq.y-mix(lo,hi,.2)),abs(lq.y-mix(lo,hi,.8)));
        vec3 leaf=romeGrain(romeWood(seed+1.)*1.1,lq,floor(cell)+step(0.,x)*3.+col)*(1.-.55*(1.-smoothstep(.002,.005+fp,edge)));
        leaf*=1.+.10*step(rail,.024)-.42*smoothstep(.006+fp,.0,abs(rail-.026));
        detail=mix(detail,romeLit(leaf*.55,0.,0.,1.,spill),flank*fine);
        detail=mix(detail,romeLit(leaf,sunFace,shadowVis,1.,spill),front*fine);
      }
    }
    if(shows&&k<.5&&(taberna||door)){
      // The frame: a travertine surround a foot wide, or posts and a beam of timber.
      float wide=romeFrame==2.?.125:romeFrame==1.?.045:0.,out_=romeFrame==2.?FACE:.010,sill_=lo+f;
      vec2 fq=q+lean*out_,fc=q+fall*out_,tq=q+lean*STEP,tc=q+fall*STEP;
      #define RING(p) (clamp(romeIn(p,w+wide,-1.,top+wide,false)/fp+.5,0.,1.)*(1.-clamp(romeIn(p,w,-1.,top,false)/fp+.5,0.,1.)))
      #define BEAM(p) (span(p.x,-w-.09,w+.09,wx)*span(p.y,top,top+.062,wy))
      #define BLOCK(p) (span(p.x,-w-wide*.9-.02,w+wide*.9+.02,wx)*span(p.y,-.2,sill_,wy))
      float ring=0.,flank=0.,shade_=0.;
      if(wide>0.){ring=RING(fq);flank=RING(q);shade_=RING(fc);}
      if(romeFrame==1.||romeFrame==3.){ring=max(ring,BEAM(fq));flank=max(flank,BEAM(q));shade_=max(shade_,BEAM(fc));}
      float step_=BLOCK(tq),tread=BLOCK(q)*(1.-step_)*step(sill_,tq.y);
      flank*=1.-ring;shade_=max(shade_,BLOCK(tc))*(1.-ring)*(1.-flank)*step(romeIn(q,w,sill_,top,arch),0.);
      detail*=mix(vec3(1.),dim*.9,shade_*fine);
      bool stone=romeFrame==2.;
      bool beam=romeFrame!=2.&&fq.y>top;
      vec3 c=stone?romeTravertine(abs(fq.x)>w?fq:fq.yx+3.,seed+floor(col)*.3):romeGrain(romeWood(seed)*.92,beam?fq.yx*vec2(1.6,1.):fq,col+(fq.x>0.?1.:0.));
      if(stone){
        // Two shallow bands, the joints of the blocks, and an edge that hands and carts wore round.
        float in_=-romeIn(fq,w,-1.,top,false),block=.42+.20*rand(seed,col+3.,fq.x>0.?6.:8.);
        c*=1.-.34*smoothstep(.006+fp,.0,abs(in_-.074))-.42*smoothstep(.004+fp,.0,abs(fq.y-top))*step(w,abs(fq.x))-.40*smoothstep(.004+fp,.0,abs(fq.y-block))*step(w,abs(fq.x));
        c*=.93+.10*step(.074,in_);
        c=mix(c,c*vec3(.74,.71,.66),.55*smoothstep(.34,.0,fq.y));
      }else c*=1.-.5*smoothstep(.005+fp,.0,abs(fq.y-top));
      vec3 cheek=vec3(0.);
      bool across=romeFrame!=2.||RING(vec2(fq.x,q.y))<.5;
      cheek=across?vec3(sign(lean.x),0.,0.):vec3(0.,sign(lean.y),0.);
      detail=mix(detail,romeLit(stone?romeTravertine(q,seed):romeWood(seed)*.8,max(dot(cheek,romeSun),0.),shadowVis,cheek.y<-.5?.55:.85,spill),flank*fine);
      detail=mix(detail,romeLit(c,sunFace,shadowVis,1.,spill),ring*fine);
      vec3 block=romeTravertine(tq*vec2(.7,1.),seed+col)*(1.-.30*smoothstep(.05,.0,tq.y));
      vec3 worn=romeTravertine(vec2(x,y*2.+1.),seed+col)*1.04;
      detail=mix(detail,romeLit(worn,max(sunDir.y,0.),shadowVis,1.02,spill),tread*fine);
      detail=mix(detail,romeLit(block,sunFace,shadowVis,.92,spill),step_*fine);
      pane*=1.-max(max(ring,step_),tread)*fine;window*=1.-max(ring,step_)*fine;
    }
    outer=sill=shutterSide=0.;
  }
#endif
`;
