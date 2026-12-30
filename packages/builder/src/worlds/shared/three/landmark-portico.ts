// The unoccupied strip next to the iron in the ornament atlas. Roman capitals have slab serifs,
// a narrow I and a wider space between words. One cell per letter preserves the measured tracking.
const inscription = "KONZERTHAUS BERLIN";

const capitals: Record<string, string> = {
  K: "M5 5H25V8L19 9V31L41 9L35 8V5H53V8L47 9L29 27L49 55L55 56V59H33V56L39 55L23 33L19 37V55L25 56V59H5V56L11 55V9L5 8Z",
  O: "M32 4C63 4 63 60 32 60C1 60 1 4 32 4ZM32 8C13 8 13 56 32 56C51 56 51 8 32 8Z",
  N: "M5 5H20L47 45V9L40 8V5H59V8L52 9V60H49L17 13V55L24 56V59H5V56L12 55V9L5 8Z",
  Z: "M12 5H53V8L21 55H44L50 44H53L51 59H10V56L42 9H19L14 19H11Z",
  E: "M9 5H51L52 18H49L44 9H24V29H39L41 22H44V40H41L39 33H24V55H45L51 45H54L52 59H9V56L16 55V9L9 8Z",
  R: "M7 5H32C57 5 59 29 38 32L52 55L59 56V59H45L30 33H22V55L29 56V59H7V56L14 55V9L7 8ZM22 9V29H31C46 29 46 9 31 9Z",
  T: "M9 5H55L56 20H53L48 9H36V55L44 56V59H20V56L28 55V9H16L11 20H8Z",
  H: "M5 5H26V8L20 9V29H44V9L38 8V5H59V8L52 9V55L59 56V59H38V56L44 55V33H20V55L26 56V59H5V56L12 55V9L5 8Z",
  A: "M30 4H34L54 55L60 56V59H38V56L45 55L40 42H20L15 55L22 56V59H4V56L10 55ZM22 38H38L30 16Z",
  U: "M5 5H27V8L20 9V40Q20 55 33 55Q47 55 47 40V9L40 8V5H59V8L52 9V40Q52 60 32 60Q12 60 12 41V9L5 8Z",
  S: "M47 6L48 20H45C40 1 20 7 20 17C20 29 51 26 51 44C51 57 37 64 19 57L16 59H14L13 43H16C23 65 44 55 44 47C44 34 13 37 13 19C13 6 28 1 42 7L45 5Z",
  B: "M8 5H34C54 5 58 25 40 30C63 34 55 59 34 59H8V56L15 55V9L8 8ZM23 9V28H33C46 28 46 9 33 9ZM23 32V55H34C50 55 50 32 34 32Z",
  L: "M10 5H33V8L25 9V55H44L50 44H53L51 59H10V56L17 55V9L10 8Z",
  I: "M20 5H44V8L36 9V55L44 56V59H20V56L28 55V9L20 8Z",
};

export function porticoAtlas(p: CanvasRenderingContext2D) {
  p.fillStyle = "white";
  for (const [i, letter] of [...inscription].entries()) {
    if (letter === " ") continue;
    p.save();
    p.translate(768 + (i % 4) * 64, 256 + Math.floor(i / 4) * 64);
    p.fill(new Path2D(capitals[letter]!), "evenodd");
    p.restore();
  }
  // Tangential normal and cavity shade across one hollow. Both edges return to the flat fillet.
  for (let k = 0; k < 120; k++) {
    const x = ((k + .5) / 60 - 1) / .82;
    const slope = Math.abs(x) < 1 ? -.78 * x : 0;
    const shade = Math.min(1, x * x);
    p.fillStyle = `rgb(${Math.round(127.5 * (1 + slope))},${Math.round(255 * shade)},0)`;
    p.fillRect(900 + k, 520, 1, 48);
  }
}

export const porticoChunk = `
vec3 fluteNormal(vec3 axis,out float shade){
  float turn=atan(axis.z,axis.x)*3.81971863;
  float width=length(vec2(dFdx(axis.x),dFdx(axis.z)))+length(vec2(dFdy(axis.x),dFdy(axis.z)));
  float strength=1.-smoothstep(.085,.29,width);
  vec2 uv=vec2(900.5+119.*fract(turn+.5),544.)/1024.;
  vec2 profile=textureLod(ornament,uv,0.).rg;
  float slope=(2.*profile.r-1.)*strength;
  shade=1.-.26*(1.-profile.g)*strength;
  return normalize(axis*sqrt(max(0.,1.-slope*slope))+vec3(-axis.z,0.,axis.x)*slope);
}
float letters(){
  vec2 p=vec2((.6-vOwn.z)/.934+9.,(18.23-vOwn.y)/.58+.5);
  float i=floor(p.x);
  vec2 cell=vec2(mod(i,4.),floor(i/4.));
  vec2 q=vec2((fract(p.x)-.5)*1.61+.5,p.y);
  vec2 uv=(vec2(768.,256.)+64.*(cell+clamp(q,0.,1.)))/1024.;
  vec2 dx=dFdx(p)*vec2(.101,.0625),dy=dFdy(p)*vec2(.101,.0625);
  float raised=textureGrad(ornament,uv,dx,dy).r;
  float shadow=textureGrad(ornament,uv-vec2(.002),dx,dy).r;
  if(i<0.||i>=18.||any(greaterThan(abs(q-.5),vec2(.5))))return 1.;
  return 1.-.8*raised-.29*shadow*(1.-raised);
}
vec3 granite(){
  float stepNo=floor((4.706-vOwn.y)/.174074);
  float seam=vOwn.z/2.95+.37*mod(stepNo,3.);
  vec2 p=vec2(vOwn.z,vOwn.x-vOwn.y);
  float grain=noise(p*95.);
  float flecks=(grain-.5)*(1.-smoothstep(.005,.035,fwidth(p.y)));
  float wear=noise(p*vec2(.65,3.8));
  float t=fract((4.7-vOwn.y)/.174074+.002);
  float lip=(1.-smoothstep(.02,.31,t))*(1.-smoothstep(.05,.20,fwidth(vOwn.y)));
  return PAINT[GRANITE]*(.86+.22*wear+.28*flecks+.18*lip-.24*joint(seam,.002));
}
// Intersect the reflected ray with the fronts around the square. Use the same walls for every pane.
vec3 reflectedSquare(vec3 way,vec3 sky){
  vec3 ray=normalize(way*mat3(modelMatrix));
  vec2 edge=mix(vec2(-53.,-155.),vec2(109.,155.),step(vec2(0.),ray.xz));
  vec2 distanceToWall=(edge-vOwn.xz)/(ray.xz+vec2(.00001));
  bool east=distanceToWall.x<distanceToWall.y;
  vec3 hit=vOwn+ray*min(distanceToWall.x,distanceToWall.y);
  float s=east?hit.z:hit.x;
  float block=floor(s/16.);
  float bed=hash(vec2(block,1.3));
  float eave=18.+4.*bed, top=eave+3.+2.*hash(vec2(block,5.));
  float glass=(1.-smoothstep(.20,.28,abs(fract(s/3.)-.5)))*
              (1.-smoothstep(.23,.32,abs(fract(hit.y/3.75)-.5)));
  vec3 face=mix(vec3(.50,.45,.39),vec3(.76,.71,.62),bed)*(1.-.65*glass);
  vec3 house=mix(face,vec3(.27,.21,.17),smoothstep(eave-.25,eave+.25,hit.y));
  house=mix(vec3(.42,.405,.38),house,smoothstep(-3.,.5,hit.y));
  return mix(house*daylightGain,sky,smoothstep(top-.6,top+.6,hit.y));
}
vec3 sash(vec3 V,vec3 way,vec3 sky,vec3 n,float rim,out float lamp){
  vec3 along=vec3(n.z,0.,-n.x);
  vec2 wall=vec2(dot(vOwn,along),vOwn.y);
  vec2 span=sqrt((dFdx(wall)*dFdx(wall)+dFdy(wall)*dFdy(wall))/
              max(vec2(1e-12),dFdx(vCastUV)*dFdx(vCastUV)+dFdy(vCastUV)*dFdy(vCastUV)));
  vec2 centre=wall-(vCastUV-.5)*span;
  int code=vKind.y/4;
  vec2 grid=vec2(2*(1+code/16),code%16);
  vec2 pitch=span/grid, p=vCastUV*grid;
  vec3 view=normalize(V*mat3(modelMatrix));
  // Project through 52 mm of joinery. The main mullion is wider than the glazing bars.
  vec2 shift=vec2(dot(view,along),view.y)*.052/max(.08,dot(view,n));
  vec2 mid=p+shift*.5/pitch;
  vec2 line=floor(mid+.5);
  vec2 dist=abs(mid-line)*pitch-.5*abs(shift);
  vec2 bars=mix(vec2(.016,.017),vec2(.045,.054),lessThan(abs(line-vec2(grid.x*.5,grid.y-3.)),vec2(.1)));
  vec2 pixel=max(vec2(.002),fwidth(wall));
  vec2 timber=clamp(.5+(bars-dist)/pixel,0.,1.);
  float frame=max(timber.x,timber.y);
  float room=step(.73,hash(floor(centre*2.+.5)));
  // Even an unlit room returns a little light from the square. Keep its joinery legible.
  lamp=mix(.041+.021*vCastUV.y+room*(.31+.18*vCastUV.y),.023,frame);
  vec3 reflected=reflectedSquare(way,sky);
  // Dark rooms remain visible through the glass. At grazing angles more light returns from outside.
  vec3 interior=vec3(.085,.083,.080)*daylightGain*(.8+.4*room);
  float reflection=(.334+.47*rim)*(.90+.16*hash(floor(p)+floor(centre)));
  vec3 pane=mix(interior,reflected*vec3(.99,.97,.99),reflection);
  vec3 wood=vec3(.14,.11,.086)*daylightGain;
  return mix(pane,wood,frame);
}`;
