import { bendOffset, bendX, canalWidth } from "../../../shared/layout/amsterdam-layout.ts";
import type { CanalBelt } from "../../../shared/layout/city-layout-types.ts";
import type { CitySolids } from "../../../shared/layout/city-solids.ts";
import type { Point3 } from "./street-path-types.ts";
import { crossCanalHalf, waterLevel, waterPolygons } from "./amsterdam-water.ts";

const turf = "#82976b";

type Bounds = [number, number, number, number];

function strip(m: CitySolids, l: number, r: number, nearL: number, nearR: number, farL: number, farR: number, y: number, color: string) {
  m.face([[l,y,nearL],[l,y,farL],[r,y,farR],[r,y,nearR]], color);
}

export function canalTerrain(m: CitySolids, belt: CanalBelt, bounds: Bounds, water: string) {
  const [l,r,n,f] = bounds, first = belt.canals[0]!, last = belt.canals.at(-1)!;
  const half = canalWidth / 2, w = crossCanalHalf;
  m.box((l+r)/2,-1.42,(n+f)/2,r-l,1.28,f-n,"#626857");
  for (const polygon of waterPolygons(belt)) m.face(polygon.toReversed().map(([x,z]) => [x,waterLevel,z]), water);
  const cuts = [l,first.left-w, first.left+w,bendX,first.right-w,first.right+w,r];
  for (let i=1; i<cuts.length; i++) {
    const a=cuts[i-1]!, b=cuts[i]!, lo=bendOffset(a), hi=bendOffset(b);
    if (i===1 || i===6) {
      strip(m,a,b,n,n,f,f,.275,turf);
      continue;
    }
    strip(m,a,b,n,n,first.z-half+lo,first.z-half+hi,.275,turf);
    for (const [j,canal] of belt.canals.entries()) {
      const z=canal.z;
      if (j===0) continue;
      const prev=belt.canals[j-1]!.z+half;
      const channel=i===2 || i===5;
      if (!channel) strip(m,a,b,prev+lo,prev+hi,z-half+lo,z-half+hi,.275,turf);
    }
    strip(m,a,b,last.z+half+lo,last.z+half+hi,f,f,.275,turf);
  }
}

function elm(m: CitySolids, x: number, z: number, variant: number) {
  m.box(x,.275,z,.17,1.5,.17,"#655343");
  m.crown(x,1.52,z,.89,1.64,["#5b804f","#698958","#648255"][variant%3]!);
}

export function canalFrame(m: CitySolids, belt: CanalBelt, [l,r,n,f]: Bounds, dutch: boolean) {
  for (const z of [n+.38,f-.38]) {
    const width = 2.7;
    for (let x=l+width/2, i=0; x+width/2<r; x+=width, i++) {
      const h=2.7+(i%3)*.35, front=z+(z<0 ? .15 : -.15);
      const wall=dutch ? ["#805345","#745149","#67554e"][i%3]! : "#a8a99d";
      m.box(x,.275,z,width-.03,h,.27,wall);
      if (dutch) {
        const points: Point3[]=[[x-width/2,h+.275,front],[x+width/2,h+.275,front],[x,h+1.15,front]];
        m.face(points,wall);
      }
      for (const y of [1,2]) for (const dx of [-.64,0,.64])
        m.box(x+dx,y,front,.32,.49,.035,"#637c80");
    }
  }
  for (const x of [l+.75,r-.75]) for (let z=n+2,i=0; z<f-1; z+=3.8,i++) elm(m,x,z,i);
}

export function plantagePark(m: CitySolids, park: NonNullable<CanalBelt["park"]>) {
  const {left,right,z} = park, x = (left+right)/2;
  m.tag("plantage-park");
  for (const side of [-1,1]) {
    const mid=z+side*14;
    m.ground(x,mid,right-left-3.5,12,.28,"#79975e");
    for (let tx=left+4,i=0; tx<right-2; tx+=2.9,i++) elm(m,tx,mid+side*4.4,i);
  }
  m.oval(x+2,.301,z+16,2.1,1.3,"#739f9a",24);
  m.box(x,.29,z-15,2.25,.18,1.85,"#998a74");
  for (const dx of [-.94,.94]) for (const dz of [-.72,.72]) m.box(x+dx,.46,z-15+dz,.12,1.55,.12,"#eee3c5");
  m.box(x,2,z-15,2.6,.24,2.1,"#485e51");
  m.tag(null);
}
