// The paving of the Gendarmenmarkt between its two domes, for the detailed ground shader: a grid of five metres whose
// bands are two dark strips with rose setts between them, large granite slabs before the theatre, small setts to both
// sides and dark ones around the monument. Measured on the city's laser survey and on photographs laid flat, in metres.
import { STONE_MODELS } from "./berlin-stone-models.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";

const THEATRE = STONE_MODELS.find(({ owner }) => owner === "konzerthaus-berlin")!;
// The grid lies a quarter of a degree off the theatre's own axis.
const TURN = -THEATRE.yaw - .00436;
/** Bands to the east lie at `first` and every `step` from it, from band `from` to band `to`. To the north and the south they
 *  lie alike from the theatre's axis: every five metres from `near`, and beyond the narrow field at `turn` from `far` on. */
export const SQUARE_GRID = { first: 1.6, step: 5.02, from: 2, to: 17, axis: .35, near: 2.5, turn: 39.2, far: 40.95, gap: 5, end: 135.95 } as const;
// The monument's own paving, in bands to the east and metres from the axis. Slabs lie before the theatre, setts beyond
// them and along the street. Before the domes the slabs have no bands.
const MONUMENT = { from: 9, to: 12, reach: 7.5 } as const, STREET = 15, FORECOURT = { near: 66.4, far: 105.4 } as const;

const f = (value: number): string => value.toFixed(6);
const pair = ([a, b]: readonly [number, number]): string => `vec2(${f(a)},${f(b)})`;

/** A place on the map in the grid's own metres, east and south of the theatre's middle. */
export function onSquare(x: number, z: number): readonly [east: number, south: number] {
  const a = (x - THEATRE.at[0]) * CITY_UNIT, b = (z - THEATRE.at[1]) * CITY_UNIT, c = Math.cos(TURN), s = Math.sin(TURN);
  return [a * c - b * s, a * s + b * c];
}

/** Declared before the paving; `squareWide` is a pixel's width along each axis of the grid. */
export const squareChunk = `
vec2 squareWide=vec2(.01);
const vec2 squareTurn=${pair([Math.cos(TURN), Math.sin(TURN)])};
vec2 onSquare(vec2 p){vec2 q=(p-${pair(THEATRE.at)})*${f(CITY_UNIT)};return vec2(q.x*squareTurn.x-q.y*squareTurn.y,q.x*squareTurn.y+q.y*squareTurn.x);}
// Warm spill from the porticos fades over the square. Outside it the city keeps its own lamplight.
vec3 squareSpill(vec3 lit,vec3 stone,vec2 q,float dusk,float lamp){
  // Limit the correction to light cast by real lamps and the porches, fading across each street.
  vec2 edge=max(abs(q-vec2(34.,.35))-vec2(57.,123.),vec2(0.));
  float reach=1.-smoothstep(0.,44.,length(edge));
  if(reach<=0.)return lit;
  // Distance to the two arms of each cross, including the inside corners and the narrower returns.
  vec2 centre=q.y<0.?${pair(onSquare(...STONE_MODELS.find(({ owner }) => owner === "franzoesischer-dom")!.at))}:${pair(onSquare(...STONE_MODELS.find(({ owner }) => owner === "deutscher-dom")!.at))};
  vec2 church=abs(q-centre);
  vec2 tower=abs(q-centre-vec2(3.55,0.))-vec2(16.55,12.9),transept=church-vec2(12.95,20.1);
  float foot=min(length(max(tower,0.)),length(max(transept,0.)));
  vec2 wings=abs(q+vec2(6.55,.95))-vec2(19.95,40.05),stage=abs(q+vec2(2.95,.7))-vec2(26.15,16.3);
  vec2 foyer=abs(q-vec2(18.1,-.85))-vec2(5.1,23.85);
  float base=min(length(max(wings,0.)),min(length(max(stage,0.)),length(max(foyer,0.))));
  // Short bounce from the lit plinths is separate from the direct east and side beams.
  float east=smoothstep(13.,23.,q.x-centre.x)*(1.-smoothstep(6.,38.,church.y));
  float flank=smoothstep(13.,23.,church.y)*(1.-smoothstep(6.,36.,church.x));
  float dome=max(east,flank)*(1.-smoothstep(22.,60.,length(church)));
  float steps=length(vec2(q.x-37.,max(0.,abs(q.y)-10.)));
  float hall=smoothstep(12.,38.,q.x)*(1.-smoothstep(0.,56.,steps));
  float bounce=1.-smoothstep(1.,33.,min(foot,base));
  float spill=.062*bounce+.116*dome+.106*hall;
  // A street lamp can raise the local light but its field must not cut a hard edge into the floodlight.
  float pool=max(max(bounce,max(dome,hall)),lamp/(.09+lamp));
  float core=min(min(max(tower.x,tower.y),max(transept.x,transept.y)),min(max(wings.x,wings.y),max(stage.x,stage.y)));
  pool*=smoothstep(-6.,-.25,core);
  float value=dot(lit,vec3(.299,.587,.114));
  vec3 warm=mix(lit,vec3(value),.83)*vec3(1.12,1.,.79)+stone*vec3(1.,.83,.55)*(.048+spill);
  return mix(lit,warm,reach*dusk*pool);
}
// The band nearest a place, by its number to the east and its way from the axis, and how far the place lies from its middle.
vec4 squareBand(vec2 q){
  float across=q.y-${f(SQUARE_GRID.axis)},t=abs(across),k=floor((q.x-${f(SQUARE_GRID.first)})/${f(SQUARE_GRID.step)}+.5);
  float from=t<${f(SQUARE_GRID.turn)}?${f(SQUARE_GRID.near)}:${f(SQUARE_GRID.far)},mid=from+max(0.,floor((t-from)/${f(SQUARE_GRID.gap)}+.5))*${f(SQUARE_GRID.gap)};
  return vec4(k,mid,q.x-${f(SQUARE_GRID.first)}-k*${f(SQUARE_GRID.step)},(t-mid)*(across<0.?-1.:1.));
}
bool inSquare(vec2 q){return q.x>${f(SQUARE_GRID.first + SQUARE_GRID.step * SQUARE_GRID.from - .55)}&&q.x<${f(SQUARE_GRID.first + SQUARE_GRID.step * SQUARE_GRID.to + .55)}&&abs(q.y-${f(SQUARE_GRID.axis)})<${f(SQUARE_GRID.end + .55)};}
// How much of a pixel a strip of this half width covers, its middle d away.
vec2 strip(vec2 d,float half_,vec2 w){return clamp((min(d+w*.5,half_)-max(d-w*.5,-half_))/w,0.,1.);}
// Setts or slabs in rows along y: the row and the stone in it, and the distance to its edge.
vec3 rows(vec2 q,vec2 size,float uneven){
  float row=floor(q.x/size.x),y=q.y/size.y+hash(vec2(row,11.))*7.,at=floor(y);
  float low=uneven*(hash(vec2(row,at))-.5),high=1.+uneven*(hash(vec2(row,at+1.))-.5),l=y-at;
  if(l<low){at-=1.;high=low;low=-1.;}else if(l>high){at+=1.;low=high;high=2.;}
  float dx=(.5-abs(fract(q.x/size.x)-.5))*size.x;
  return vec3(row,at,min(dx,min(l-low,high-l)*size.y));
}
vec3 squarePaving(vec2 q,float w,float grit,float seen,float broad,float soil,out vec2 tilt,out float rough){
  vec4 band=squareBand(q);
  vec2 d=band.zw,wide=clamp(squareWide,vec2(.004),vec2(5.));
  float column=(q.x-${f(SQUARE_GRID.first)})/${f(SQUARE_GRID.step)},t=abs(q.y-${f(SQUARE_GRID.axis)}),west=floor(column);
  bool monument=column>${f(MONUMENT.from + .11)}&&column<${f(MONUMENT.to - .11)}&&t<${f(MONUMENT.reach - .55)};
  bool forecourt=t>${f(FORECOURT.near)}+(column>${f(STREET - 1 - .11)}?${f(SQUARE_GRID.gap)}:0.)&&t<${f(FORECOURT.far)}&&column<${f(STREET - .11)};
  bool slabs=forecourt||(t<${f(SQUARE_GRID.near + SQUARE_GRID.gap * 7)}&&column<${f(STREET)});
  vec2 dark=strip(d-.42,.125,wide)+strip(d+.42,.125,wide),rose=strip(d,.295,wide);
  bvec2 on=lessThan(abs(d),vec2(.545));
  vec2 f=vec2((column-west)*${f(SQUARE_GRID.step)}-.545,q.y);
  vec3 c;
  tilt=vec2(0.);
  rough=.80;
  if(monument){
    c=settCourses(vec3(.310,.310,.315),q,vec2(.115),vec2(.70710678),false,w,soil,.5,grit,tilt,rough);
  }else if(slabs){
    vec3 b=rows(f,vec2(.5614,1.02),.55);b.x+=west*7.;
    float tone=hash(b.xy+5.),pale=step(.90,hash(b.xy*1.3+41.)),near=sharp(.5,w);
    c=mix(vec3(.475,.480,.475),vec3(.580,.580,.565),pale*near)*mix(1.012,.93+.13*tone,near);
    c*=mix(vec3(1.),mix(vec3(.985,.995,1.01),vec3(1.015,1.,.98),hash(b.xy+23.)),near);
    c*=1.-.50*joint(b.z,.0045,max(w,.004))*sharp(.16,w);
    tilt=(vec2(hash(b.xy+91.),hash(b.xy+97.))-.5)*.022*near;
  }else{
    c=settCourses(vec3(.450,.453,.446),q,vec2(.1709,.235),vec2(1.,0.),column>=${f(STREET)},w,soil,.5,grit,tilt,rough);
  }
  if(!monument&&!forecourt){
    // The strips run through one another, and the setts between them run along their band.
    vec2 along=on.x?vec2(d.x,q.y):vec2(d.y,q.x),cell=vec2(.118,.215);
    vec3 b=rows(along+vec2(.295,0.),cell,.25);b.x+=on.x?band.x*5.:band.y*3.+(q.y<0.?400.:200.);
    float h=hash(b.xy+7.),near=sharp(.11,w);
    vec3 sett=mix(vec3(.455,.418,.408),h<.33?vec3(.485,.425,.405):h<.62?vec3(.415,.378,.367):h<.85?vec3(.470,.450,.440):vec3(.530,.495,.478),near);
    sett*=1.-.46*joint(b.z,.005,max(w,.004))*sharp(.09,w);
    float in1=1.-(1.-rose.x)*(1.-rose.y),in2=1.-(1.-min(dark.x,1.))*(1.-min(dark.y,1.));
    c=mix(c,sett,in1);
    vec3 stone=vec3(.283,.285,.295)*mix(1.,.93+.14*hash(floor(q/.25)),sharp(.24,w));
    c=mix(c,stone,in2);
  }
  // A square trodden by many: no moss, a little dust, dark spots of gum.
  c*=(.93+.10*broad+.06*(soil-.5))*(1.+(.16*grit-.08)*seen);
  vec2 s=q*2.1,si=floor(s);
  float spot=length(fract(s)-.5-.3*(vec2(hash(si+71.),hash(si+73.))-.5));
  c*=1.-.16*(1.-smoothstep(.03,.045,spot))*step(.72,hash(si+79.))*(1.-smoothstep(.015,.05,w));
  return c;
}
`;
