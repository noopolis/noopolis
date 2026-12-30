// The painted sign boards and lit shop panes of the backdrop (city-backdrop-neon.ts) after dusk, Detailed look only: each
// is one plain face along a whole front, so the shader parts it into shops. A board carries one sign a shop, warm white for
// most, with dark wall between; a pane shows a room with shelves. Heights are in units of 2.4 m over the ground at .3.
/** Tops of the faces told apart: panes under the boards, blade signs and banners over them. */
const PANE_TOP = 1.56, BOARD_TOP = 2.2;

export const signNightChunk = `
#ifdef NIGHT_LAMPS
vec3 signNight(vec3 ink,float top,vec3 N){
  bool pane=top<${PANE_TOP}&&min(ink.r,min(ink.g,ink.b))>.6;
  if(!pane&&(top<${PANE_TOP}||top>${BOARD_TOP}))return ink*1.05;
  // Along the wall by the map's own axis: steady from any distance, where a normal from derivatives trembles.
  bool side=abs(N.x)>abs(N.z);
  float s=(side?point.z:point.x)+4096.,pixel=fwidth(s)+1e-4;
  if(!pane){
    float n=floor(s/1.9),x=s-n*1.9,wide=1.05+.6*rand(n,1.,401.),lo=.95-.5*wide,v=(top-point.y)/.46;
    vec3 paint=rand(n,2.,401.)<.64?vec3(1.,.90,.72):ink;
    // Letters of three by five dots, a gap after each and one between the words.
    vec2 dot_=vec2(x/.032,(v-.24)/.104);float letter=floor(dot_.x/4.),of=n-floor(n/512.)*512.;
    float words=step(.2,rand(letter,of,402.))*step(0.,dot_.y)*step(dot_.y,5.)*step(lo+.16,x)*step(x,lo+wide-.16);
    float word=words*step(mod(dot_.x,4.),3.)*step(.36,rand(letter*4.+floor(mod(dot_.x,4.)),of,405.+floor(dot_.y)));
    word=mix(word,words*.42,smoothstep(.012,.03,pixel));
    // A light box with dark words, or lit words on a dark board.
    vec3 box=rand(n,3.,401.)<.68?paint*mix(.56,.10,word):paint*mix(.07,.9,word);
    return mix(vec3(.075,.071,.065),box,span(x,lo,lo+wide,pixel));
  }
  vec3 V=viewEye.w>.5?normalize(viewEye.xyz-point):normalize(vec3(-viewAway.x*cos(viewTilt),sin(viewTilt),-viewAway.y*cos(viewTilt)));
  float away=max(dot(V,N),.16),y=point.y-V.y*1.5/away-.3;
  float reach=y<0.?(point.y-.3)/V.y:y>1.4?(point.y-1.7)/V.y:1.5/away;
  vec3 at=point-V*reach,room;
  float a=(side?at.z:at.x)+4096.,shop=floor(s/2.4);
  if(y<0.)room=vec3(.40,.36,.30);
  else if(y>1.4)room=mix(vec3(.62,.61,.58),vec3(1.5),step(.72,fract(a*.9)));
  else{
    // Shelves of goods along the back wall, a plain wall over them.
    float row=y/.2,run=a*8.,stock=rand(floor(run),floor(row),403.);
    vec3 goods=mix(mix(vec3(.62,.26,.20),vec3(.24,.40,.52),step(.3,stock)),mix(vec3(.80,.64,.30),vec3(.42,.54,.32),step(.8,stock)),step(.55,stock));
    goods=mix(vec3(.52,.45,.37),mix(vec3(.80,.75,.66),goods,.42),step(.12,stock)*step(fract(row),.5+.35*fract(stock*7.))*step(.1,fract(run)));
    // Half the shops are shelves, the others a plain wall with a picture or two.
    float shelves=step(rand(floor(a/2.4),1.,406.),.5)*step(y,1.);
    room=mix(vec3(.86,.82,.74)*(1.-.45*step(.62,y)*step(y,1.05)*step(.55,fract(a*.8))),mix(goods,vec3(.66,.59,.50),smoothstep(.2,.6,fwidth(run)+fwidth(row))),shelves);
  }
  // A counter or a table stands before them in every other shop.
  float near=point.y-V.y*.6/away-.3,b=(side?point.z-V.z*.6/away:point.x-V.x*.6/away)+4096.;
  if(near>0.&&near<.4&&fract(b/2.4)>.3&&fract(b/2.4)<.8&&rand(shop,1.,404.)<.6)room=near>.36?vec3(.86,.80,.70):vec3(.34,.25,.18);
  room*=ink*(1.15-.2*min(reach*away,1.5));
  room=room*1.5/(1.+.5*room);
  return mix(room,vec3(.05,.047,.043),span(fract(s/1.2)*1.2,0.,.06,pixel));
}
#endif
`;

/** In place of the one glowing colour, once the night programs draw. */
export const signLitChunk = `
#ifdef NIGHT_LAMPS
    if(red)outColor=mix(mix(vec3(dot(color,vec3(.3,.59,.11))),color,.45),signNight(albedo,roof,N),nightGlow);
#endif`;
