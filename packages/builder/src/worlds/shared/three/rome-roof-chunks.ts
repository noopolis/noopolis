// The tiled roofs of Rome in the Detailed look: flat tiles with raised rims under round cover tiles, laid in rows that lie
// as the vertex colour says (roof-cover-chunks.ts), so they stand still under a moving camera. Tones are measured on
// rebuilt Roman roofs (docs/cities/ancient-materials.md): each tile another ochre, red or brown, 46 by 60 cm, with
// lichen, dirt under every overlap and patches of newer tiles. Every other city and look draws as before.
export const romeRoofChunk = `
// Weathered clay by its lightness: the palette is far redder than any old roof.
vec3 romeTile(float light,float pick,float warm){
  vec3 c=mix(vec3(1.29,.92,.70),vec3(1.50,.86,.57),smoothstep(.45,.95,warm));
  c=mix(c,vec3(1.30,.97,.62),smoothstep(.62,.9,pick));
  return light*mix(c,vec3(1.12,.97,.83),smoothstep(.34,.08,pick));
}
// What shows from any distance: whole roofs and parts of them in other tones, streaks down the slope, lichen.
vec3 romeRoofTone(vec3 base,vec3 p,vec2 up,float fp){
  float light=dot(base,vec3(.299,.587,.114)),s=dot(p.xz,up),t=dot(p.xz,vec2(-up.y,up.x));
  float house=texture(ancientTile,p.xz*.021).g,part=texture(ancientTile,p.xz*.09+.3).g,run=texture(ancientTile,vec2(t*.55,s*.045)).g;
  light=mix(light,.45,.45)*(.80+.40*house)*(.86+.28*part);
  vec3 c=romeTile(light,.46+.9*(part-.5),.42+1.2*(house-.5));
  float lichen=smoothstep(.52,.74,texture(ancientTile,p.xz*.31).g*.6+part*.4);
  c=mix(c,vec3(.55,.53,.43)*(.8+.4*part),lichen*.42);
  return c*(1.-.20*smoothstep(.50,.72,run));
}
vec3 romeTiles(vec3 base,vec3 p,vec2 lay){
  float tilt=length(lay);
  vec2 up=tilt>.01?lay/tilt:vec2(0.,1.),across=vec2(-up.y,up.x);
  float s=-dot(p.xz,up)*sqrt(1.+tilt*tilt),t=dot(p.xz,across),fs=fwidth(s)+1e-5,ft=fwidth(t)+1e-5;
  vec3 far=romeRoofTone(base,p,up,max(fs,ft));
  float near=1.-smoothstep(.30,.85,max(ft/.19,fs/.25));
  if(near<=0.)return far;
  float cols=t/.19,rows=s/.25,u=fract(cols),v=fract(rows),row=floor(rows);
  // Cover tiles sit on the seams and are laid by hand: a little out of line.
  float slip=(roofHash(vec2(floor(cols+.5)+53.,row))-.5)*.05,q=(u>.5?u-1.:u)+slip,cover=1.-smoothstep(.17,.17+ft/.19,abs(q));
  vec2 id=cover>.5?vec2(floor(cols+.5)+53.,row+11.):vec2(floor(cols),row);
  float pick=roofHash(id),warm=roofHash(id+vec2(17.,31.)),tone=roofHash(id+vec2(5.,47.));
  float light=dot(far,vec3(.299,.587,.114));
  // Newer tiles where a roof was mended, a few rows at a time.
  float mend=step(.965,roofHash(floor(vec2(cols/5.,rows/3.))+7.));
  vec3 c=mix(far,romeTile(light,pick,mix(warm,.9,mend)),.72)*(.74+.46*tone);
  float grit=texture(ancientTile,p.xz*1.7).r-.5,spot=smoothstep(.60,.78,texture(ancientTile,p.xz*1.1+.4).g+.2*grit);
  c=mix(c,vec3(.58,.56,.45),spot*.38*(1.-mend));
  // Round covers turn to the sun or away from it, and shade the flat tile beside them; each row steps down on the next.
  float side=clamp(q/.17,-1.,1.),toSun=dot(across,sunDir.xz)*(1.-clamp(nightGlow,0.,1.));
  float relief=mix(1.,1.04+.42*side*toSun-.30*side*side,cover);
  float lee=(1.-smoothstep(.17,.36,q*sign(toSun+1e-4)<0.?abs(q):1.))*(1.-cover);
  relief*=1.-lee*(.18+.5*abs(toSun));
  relief*=mix(.52,1.,smoothstep(0.,.16,v))*(1.+.10*smoothstep(.86,.97,v));
  return mix(far,c*relief*1.10*(1.+.16*grit),near);
}
vec3 romeRoof(vec3 base,vec3 p){return romeTiles(base,p,roofLay);}
// A clay top without rows of its own: the plain blocks seen from far away, and from near a terrace of lime and crushed tile.
vec3 romeTop(vec3 base,vec3 p,vec3 N,float fp){
  if(N.y>.6&&N.y<.992){
    // The roofs of the great buildings: the way they fall, in whole steps, so it does not shake.
    float way=floor(atan(-N.z,-N.x)*20.3718+.5)/20.3718;
    return romeTiles(base,p,floor(length(N.xz)/N.y*32.+.5)/32.*vec2(cos(way),sin(way)));
  }
  vec3 far=romeRoofTone(base,p,vec2(.2588,.9659),fp);
  float terrace=smoothstep(.985,.992,N.y)*(1.-smoothstep(.35,.62,fp));
  if(terrace<=0.)return far;
  float a=texture(ancientTile,p.xz*.17).g,b=texture(ancientTile,p.xz*.9).r;
  vec3 floorTone=vec3(.60,.49,.40)*(.74+.42*a+.16*b)*(1.-.22*smoothstep(.55,.72,texture(ancientTile,p.xz*.06).g));
  return mix(far,floorTone,terrace);
}
`;
