// Berlin's survey names the size and the direction of the street, but not the bond. Small granite cubes normally
// run on the diagonal. Large rectangular stones run across the street, each row half a stone ahead of the last.
// In the passages below the map gives only "sett". Street photographs show square stones laid corner first.
import type { SurveyArea } from "../layout/city-map-survey.ts";
import type { Point2 } from "../../../shared/layout/index.ts";

export const SettRoad = { across: 37, diagonal: 38, cube: 39, arch: 40, short: 41, long: 42 } as const;

// Street axes in map units, from the ends of the mapped sett stretches. Only change the stones, never the outline.
const OPERA: [Point2, Point2] = [[-85.32, 67.31], [-83.77, 82.55]];
const COURSES: readonly [Point2, Point2, number, number][] = [
  [[-48.92, 94.43], [-46.03, 117.65], 2.5, SettRoad.arch], // Oberwallstraße, through the arch
  // Widths measured between cross joints after rectifying the street views against the kerbs.
  // About 18 cm on Eichendorffstraße and at the Neues Tor, 40 cm on Straßburger and Lottumstraße.
  [[-324, -600], [-293, -513], 6, SettRoad.short],
  [[-570, -492], [-566, -446], 6, SettRoad.short],
  [[440, -529], [389, -451], 6, SettRoad.long],
  [[340, -521], [267, -556], 6, SettRoad.long],
  [...OPERA, 1.8, SettRoad.diagonal], // Bebelplatz, beside the opera
  [[-1174.03, -325.64], [-960.74, -434.99], 4, SettRoad.cube], // Seydlitzstraße, including the parking strip
];

export function roadBond({ material, rings, angle }: SurveyArea): { bond: number; angle: number } {
  if (material === "small-sett") return { bond: SettRoad.diagonal, angle };
  for (const [[x, z], [u, v], width, bond] of COURSES) {
    const dx = u - x, dz = v - z, reach = width * Math.hypot(dx, dz);
    if (Math.abs(Math.sin(angle - Math.atan2(dz, dx))) > .25) continue;
    if (rings[0]?.some(([a, b]) => {
      const t = ((a - x) * dx + (b - z) * dz) / (dx * dx + dz * dz);
      return t >= 0 && t <= 1 && Math.abs((a - x) * dz - (b - z) * dx) < reach;
    })) {
      // Split carriageways share one frame for the world-space rows on both sides of the centre line.
      return { bond, angle: bond === SettRoad.long ? Math.atan2(dz, dx) : angle };
    }
  }
  return { bond: SettRoad.across, angle };
}

export const settChunk = `
// Along the opera the survey fills both missing pavements with slabs. The curbside strip is actually mosaic.
// Measure from the same axis as the carriageway, so one continuous strip runs across the tile boundary.
bool operaMosaic(vec2 p){
  vec2 a=vec2(${OPERA[0]}),b=vec2(${OPERA[1]}),axis=normalize(b-a);
  float along=dot(p-a,axis),side=abs(dot(p-a,vec2(axis.y,-axis.x)));
  return along>0.&&along<length(b-a)&&side>1.1&&side<1.90;
}

// Shift a boundary once for both stones touching it. The two neighbours of a nominal cell can reach into it.
// Return the real cell, its centre relative to the sample and its length, in units of the nominal stone.
vec3 settSpan(float p,float course,float spread){
  float i=floor(p),t=p-i;
  float lo=spread*(hash(vec2(course,i))-.5),hi=1.+spread*(hash(vec2(course,i+1.))-.5);
  if(t<lo){i-=1.;hi=lo;lo=-1.+spread*(hash(vec2(course,i))-.5);}
  else if(t>=hi){i+=1.;lo=hi;hi=2.+spread*(hash(vec2(course,i+1.))-.5);}
  return vec3(i,t-(lo+hi)*.5,hi-lo);
}
vec3 settCourses(vec3 c,vec2 m,vec2 size,vec2 axis,bool road,float w,float soil,float fine,float grit,out vec2 tilt,out float rough){
  bool large=road&&axis.y==0.;
  // The passing eye loses a joint before the whole face. Let both approach the mean of the same stone bed.
  float near=large?1.-smoothstep(.014,.093,w):1.-smoothstep(.22,.82,w/size.x);
  float weather=noise(m*.33+12.),sink=smoothstep(.57,.84,weather);
  float wear=0.;
  if(road){
    // Worn wheel paths run along the carriageway, independently of the direction of the joints.
    float across=m.y+.35*(noise(m*vec2(.11,.35))-.5);
    float track=abs(abs(fract(across/3.15)-.5)*3.15-.78);
    wear=(1.-smoothstep(.06,.36,track))*(.4+.6*soil)*(1.-smoothstep(.08,.38,w));
  }
  rough=.80-.22*wear;
  tilt=vec2(0.);
  c*=(.91+.14*weather+.10*(soil-.5)-.14*sink-.075*wear);
  vec2 q=vec2(dot(m,axis),dot(m,vec2(-axis.y,axis.x)));
  // At grazing angles a pixel may cover several stones in depth, yet resolve a diagonal joint.
  // Fade each frequency of the half bond at its own projected width. Average colour along the longer axis.
  vec2 cell=q/size;
  vec3 courses=vec3(cell.x,cell.y+.5*cell.x,cell.y-.5*cell.x);
  vec3 footprint=fwidth(courses);
  vec2 dx=dFdx(cell),dy=dFdy(cell);
  vec3 distant=c*.88;
  if(size.x<.14&&near<1.&&w<.46){
    vec2 step_=(dot(dx,dx)>dot(dy,dy)?dx:dy)*.28;
    float stones=noise(cell-step_)+noise(cell+step_)-1.;
    vec3 clear=1.-smoothstep(vec3(.25),vec3(.64),footprint);
    vec3 joint=cos(6.2831853*(courses+.35*stones));
    float head=.41*stones-dot(clear*joint,vec3(.155,.21,.21));
    distant*=1.+head*(1.-smoothstep(.12,.46,w));
  }
  if(near<=0.)return distant;
  // A run wanders a few centimetres as the bed settles.
  vec2 drift=vec2(noise(q*.41+17.),noise(q*.46+37.))-.5;
  vec2 jointDrift=vec2(noise(q*3.1+11.),noise(q*3.6+7.))-.5;
  q+=drift*(.073+.064*sink)+jointDrift*(.021+.014*sink);
  q/=size;
  vec3 row=settSpan(q.x,93.,.23);
  float shift=.5*mod(row.x,2.)+.18*(hash(vec2(row.x,57.))-.5);
  vec3 stone=settSpan(q.y+shift,row.x,size.y<.14?.49:.36);
  vec2 id=vec2(row.x,stone.x),halfSize=.5*size*vec2(row.z,stone.z);
  // The mason replaces whole stones. Adjacent replacements share a lighter bed and a slight turn.
  float repair=smoothstep(.69,.78,noise(id*size*vec2(.52,.91)+53.));
  float lift=hash(id+41.)-.5,turn=(hash(id+23.)-.5)*.20+.051*repair;
  // A loose stone tips into its bed. The lower shoulder picks up more dirt and loses its highlight.
  float loose=1.-smoothstep(-.48,-.30,lift);
  vec2 lean=vec2(hash(id+29.),hash(id+31.))-.5;
  vec2 at=vec2(row.y,stone.y)*size;
  at+=turn*vec2(at.y,-at.x);
  // A chipped round shoulder with sand and dark grit at a different depth in each joint.
  float r=size.x*(.12+.125*hash(id+19.)+.03*wear);
  vec2 edge=halfSize-abs(at),corner=max(vec2(r)-edge,0.);
  float d=r-length(corner)+max(min(edge.x,edge.y)-r,0.);
  float grain=(noise(m*64.)-.5)*(1.-smoothstep(.007,.021,w));
  float gap=max(.002,size.x*(.023+.023*hash(id+5.)-.013*lift-.01*repair)+.007*(fine-.5)+.004*grain);
  float width=max(w,.002);
  float seam=clamp((gap+.5*width-d)/width,0.,min(1.,2.*gap/width));
  float bevel=1.-smoothstep(gap,gap+size.x*.19+width*.35,d);
  float tone=.89+.28*hash(id+11.)+.155*lift+.10*repair-.19*loose;
  vec3 granite=mix(vec3(.984,.997,1.016),vec3(1.02,1.,.98),hash(id+7.));
  vec3 face=c*granite*tone*(1.+.25*(fine-.5)+.39*(grit-.5)+.29*grain);
  face*=1.08-bevel*(.34-.13*lift+.18*loose)+loose*.22*dot(lean,at/halfSize);
  vec3 sand=c*vec3(.30,.29,.26)*(.55+.55*soil+.28*grit);
  if(!road)sand+=c*(.18+.16*soil);
  // Lean the whole stone, then round the crown into the shoulder. A sunken head loses its glint.
  vec2 slope=lean*(.17+.32*loose)+at/halfSize*.13+sign(at)*corner/max(length(corner),.001)*bevel*(.68+.26*lift);
  tilt=-vec2(dot(slope,vec2(axis.x,-axis.y)),dot(slope,axis.yx))*near*(1.-.3*wear);
  rough+=near*(.14*seam-.18*lift-.13*(1.-bevel)+.07*loose);
  if(large){
    // Sand fills the bed up to the shoulder. Filter the narrow joints and their normals together.
    float jointFade=1.-smoothstep(.006,.068,w);
    sand=mix(sand,c*.59,.78);
    tilt*=.46*jointFade;
    rough=mix(.78,rough,.72*jointFade);
    face=mix(c*.88,face,.72);
    seam*=.55+.45*jointFade;
  }
  return mix(distant,mix(face,sand,seam),near);
}
`;
