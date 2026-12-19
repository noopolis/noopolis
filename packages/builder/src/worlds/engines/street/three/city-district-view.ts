import { districtBoundary, districtLetters } from "./city-district-geometry.ts";
import type { DistrictBoundary, DistrictLetters } from "./city-district-geometry.ts";
import { cityHome } from "@noopolis/model";
import { streetOccludes } from "./street-vehicle-picking.ts";
import type { AxisView, SceneCamera, ScreenPoint, Vec3 } from "../../../shared/layout/index.ts";
import type { Overlay, CityMesh } from "../../../shared/three/index.ts";
import type { DistrictFootprint } from "../layout/street-district-footprints.ts";

type Basis = [Vec3, Vec3, Vec3];
const axisIndex = [0, 1, 2] as const;
const tri = (f: (k: 0 | 1 | 2) => number): Vec3 => [f(0), f(1), f(2)];
const dot = (a: Vec3, b: Vec3): number => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
const ease = (from: number, to: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};
const bias=-Math.PI/4-cityHome.yaw, cosine=Math.cos(bias), sine=Math.sin(bias);

// One side of a title's projected hexagon: the unit normal and the half span along it.
interface HullAxis { x: number; y: number; radius: number }
// A district name placed in the view: its screen box and the matrix that carries the letters to the world.
export interface DistrictLabel {
  id: string; name: string; at: Vec3; mesh: CityMesh; accent: CityMesh;
  view: { right: Vec3; down: Vec3; front: Vec3; x: number; y: number; depth: number };
  matrix: number[]; x: number; y: number; width: number; height: number; hull: (HullAxis | null)[];
  // How solid it draws: names fade over a short zoom range where they come and go, never popping.
  alpha: number;
  worldPoint(local: Vec3): Vec3;
  project(local: Vec3): ScreenPoint;
  depthAt(px: number, py: number): number;
}
export interface DistrictHighlight extends DistrictBoundary { title?: DistrictLabel }
// What one draw needs of the districts: names, the hovered outline and a fixed depth reach.
export interface DistrictFrame {
  camera: SceneCamera; titles: DistrictLabel[]; highlight: DistrictHighlight | null; extent: number;
}
export interface DistrictOptions {
  plan?: boolean; interior?: boolean; focusId?: string | null; visibleIds?: ReadonlySet<string> | null; hoverId?: string | null;
}
interface Choice { area: DistrictFootprint; type: DistrictLetters; size: number; physical: number; first: DistrictLabel; alpha: number }

function sameView(a: SceneCamera | undefined, b: SceneCamera): boolean {
  return a === b || !!a && a.w === b.w && a.h === b.h && a.scale === b.scale &&
    a.fit === b.fit && a.ox === b.ox && a.oy === b.oy &&
    a.right.every((v,i) => v === b.right[i]) && a.down.every((v,i) => v === b.down[i]);
}

function orient(camera: SceneCamera): Basis {
  const [x,,z]=camera.right, right: Vec3=[x*cosine+z*sine,0,z*cosine-x*sine];
  const tilt = Math.asin(Math.min(1,Math.max(-1,camera.front[1])));
  // Face the reader on every azimuth. A little visible return gives the
  // letters weight even from a high angle without flattening the cap faces.
  const pitch = Math.max(0,tilt-.49), sin = Math.sin(pitch), cos = Math.cos(pitch);
  return [right, [right[2]*sin,cos,-right[0]*sin], [-right[2]*cos,sin,right[0]*cos]];
}

function titlePose(area: DistrictFootprint, type: DistrictLetters, camera: SceneCamera, basis: Basis, size: number, physical: number): DistrictLabel {
  const { mesh,half,center } = type;
  const axes = basis.map(axis => tri(k => axis[k]*size)) as Basis;
  const [x,z] = area.anchor;
  const at: Vec3 = [x,area.roofY+physical*(.5+half[1]),z];
  const origin = tri(k => at[k]-axes[0][k]*center[0]-axes[1][k]*center[1]-axes[2][k]*center[2]);
  const p = camera.project(origin);
  const view = { right:tri(i => dot(axes[i],camera.right)), down:tri(i => dot(axes[i],camera.down)),
    front:tri(i => dot(axes[i],camera.front)), x:p.x,y:p.y,depth:p.depth };
  const span=(axis: ArrayLike<number>) => 2*camera.scale*half.reduce((sum,v,i) => sum+v*Math.abs(axis[i] ?? 0),0);
  const q = camera.project(at);
  // The projected box is a hexagon. Axis-aligned rectangles alone discard
  // adjacent words whose sloping baselines still leave wood, sky or road between.
  const hull=view.right.map((dx,i): HullAxis | null => {
    const dy=view.down[i] ?? 0, length=Math.hypot(dx,dy);
    if (!length) return null;
    const x=-dy/length, y=dx/length;
    return { x,y,radius:span(view.right.map((v,j) => v*x+(view.down[j] ?? 0)*y))*.5 };
  });
  // Column-major local-to-world matrix: the three scaled axes, then the origin.
  const matrix=[...axes.flatMap(a => [...a,0]),...origin,1];
  return { id:area.id,name:area.name,at,mesh,accent:type.accent,view,matrix,x:q.x,y:q.y,width:span(view.right),height:span(view.down),
    hull,alpha:1,
    worldPoint(local) { return tri(k => origin[k]+axes[0][k]*local[0]+axes[1][k]*local[1]+axes[2][k]*local[2]); },
    project(local) {
      return { x:p.x+camera.scale*dot(view.right,local), y:p.y+camera.scale*dot(view.down,local),
        depth:p.depth+dot(view.front,local) };
    },
    depthAt(px,py) {
      // Ray-test the rotated word volume, including counters and word spaces.
      // The screen-aligned rectangle is only the inexpensive first rejection.
      const u=(px-q.x)/camera.scale, v=(py-q.y)/camera.scale;
      let near=-Infinity, far=Infinity;
      for (const i of axisIndex) {
        const offset=(view.right[i]*u+view.down[i]*v)/(size*size), ray=view.front[i]/(size*size);
        if (Math.abs(ray)<1e-10) {
          if (Math.abs(offset)>half[i]) return -Infinity;
        } else {
          const a=(-half[i]-offset)/ray, b=(half[i]-offset)/ray;
          near=Math.max(near,Math.min(a,b)); far=Math.min(far,Math.max(a,b));
        }
      }
      return near<=far ? q.depth+far : -Infinity;
    },
  };
}

function onScreen(label: DistrictLabel, camera: AxisView): boolean {
  return label.x + label.width/2 > 2 && label.y + label.height/2 > 2 &&
    label.x-label.width/2 < camera.w-2 && label.y-label.height/2 < camera.h-2;
}
function overlap(a: DistrictLabel, b: DistrictLabel, gap: number): boolean {
  const dx=a.x-b.x, dy=a.y-b.y;
  if (Math.abs(dx) > (a.width+b.width)/2+gap || Math.abs(dy) > (a.height+b.height)/2+gap) return false;
  return a.hull.every((axis,i) => !axis || Math.abs(dx*axis.x+dy*axis.y) <= axis.radius+(b.hull[i]?.radius ?? 0)+gap);
}

export function createDistrictView(footprints: Map<string, DistrictFootprint> = new Map()): {
  prepare(camera: SceneCamera, options?: DistrictOptions): DistrictFrame;
  pickTitle(scene: DistrictFrame | null, x: number, y: number, mesh?: CityMesh | null, overlay?: Overlay): string | null;
} {
  const letters=new Map<string, DistrictLetters | null>(), boundaries=new Map<DistrictFootprint, DistrictBoundary>();
  // Keep the shared depth range fixed when a hover changes. Requantizing the
  // city's depth buffer can otherwise flicker nearly coplanar roads or trim.
  let extent=1;
  for (const area of footprints.values()) {
    if (area.late) continue;
    const [l,r,n,f]=area.bounds;
    const reach=Math.max(Math.abs(l),Math.abs(r))+Math.max(Math.abs(n),Math.abs(f));
    extent=Math.max(extent,reach+Math.max(Math.abs(area.roofY),Math.abs(area.groundY))+Math.max(r-l,f-n)*1.8);
  }
  let previous: string | null | undefined, cached: DistrictFrame | undefined, titles: DistrictLabel[] = [];
  let cam: SceneCamera | undefined, ids: ReadonlySet<string> | null | undefined, focused: string | null | undefined;
  let wasPlan: boolean | undefined, wasInside: boolean | undefined;
  function prepare(camera: SceneCamera, { plan=false, interior=false, focusId=null, visibleIds=null, hoverId=null }: DistrictOptions={}): DistrictFrame {
    const same = sameView(cam,camera) && focusId === focused && plan === wasPlan &&
      interior === wasInside && visibleIds === ids;
    if (same && cached && hoverId === previous) return cached;
    if (!same) {
      cam=camera; ids=visibleIds; focused=focusId; wasPlan=plan; wasInside=interior;
      titles=[];
      if (!plan && !interior) {
        const basis=orient(camera), choices: Choice[]=[];
        for (const area of footprints.values()) {
          if (area.id === focusId || visibleIds && !visibleIds.has(area.id)) continue;
          if (!letters.has(area.name)) letters.set(area.name,districtLetters(area.name));
          const type=letters.get(area.name);
          if (!type) continue;
          const [l,r,n,f] = area.labelBounds || area.bounds;
          const span=Math.max(.01,Math.min(r-l,f-n)), maxSpan=Math.max(r-l,f-n);
          const physical=Math.min(span*.13,maxSpan*.84/(2*type.half[0]));
          // Size depends on the local footprint. The limits soften the
          // transition from a city overview to a closer street or facade.
          const fit=physical*camera.scale;
          // A name shows from 4 pixels tall and leaves once the camera is well inside a district that fills the
          // view; it fades over the last part of each range instead of popping.
          const inside=camera.fit ? ease(2.5,2.8,camera.scale/camera.fit)*ease(1.1,1.25,span*camera.scale/camera.w) : 0;
          const alpha=ease(4,5.5,fit)*(1-inside);
          if (alpha <= 0) continue;
          const size=Math.min(physical*1.4, Math.max(10,Math.min(24,fit))/camera.scale);
          const first=titlePose(area,type,camera,basis,size,physical);
          if (onScreen(first,camera)) choices.push({ area,type,size,physical,first,alpha });
        }
        const distance = (t: DistrictLabel) => Math.hypot((t.x-camera.w/2)/camera.w,(t.y-camera.h/2)/camera.h);
        choices.sort((a,b) => distance(a.first)-distance(b.first));
        const gap=camera.w < 500 ? 1.5 : 3;
        for (const {area,type,size,physical,first,alpha} of choices) {
          let label: DistrictLabel | null = first, shrink = 1;
          if (titles.some(t => overlap(t,first,gap))) {
            // A crowded name shrinks only as far as it must (to 0.8 at most), so it grows back smoothly as
            // the names round it move apart, and fades out as it nears 9 pixels.
            const fits=(k: number): DistrictLabel | null => {
              const pose=titlePose(area,type,camera,basis,size*k,physical);
              return titles.some(t => overlap(t,pose,gap)) ? null : pose;
            };
            label=fits(.8); shrink=.8;
            if (!label) continue;
            for (let i=0, lo=.8, hi=1; i<6; i++) {
              const mid=(lo+hi)/2, wider=fits(mid);
              if (wider) { label=wider; shrink=lo=mid; } else hi=mid;
            }
          }
          label.alpha=alpha*ease(9,11,size*shrink*camera.scale);
          if (label.alpha > 0) titles.push(label);
        }
      }
    }
    const area=!interior && hoverId !== null && (!visibleIds || visibleIds.has(hoverId)) ? footprints.get(hoverId) : undefined;
    if (area && !boundaries.has(area)) boundaries.set(area,districtBoundary(area));
    let highlight: DistrictHighlight | null=area && boundaries.get(area) || null;
    const title=highlight && titles.find(item => item.id===hoverId);
    if (highlight && title) highlight={...highlight,title};
    previous=hoverId;
    return cached={camera,titles,highlight,extent};
  }

  function pickTitle(scene: DistrictFrame | null, x: number, y: number, mesh?: CityMesh | null, overlay?: Overlay): string | null {
    if (!scene) return null;
    let best=-Infinity, id: string | null=null;
    for (const title of scene.titles) {
      if (Math.abs(x-title.x)>title.width/2 || Math.abs(y-title.y)>title.height/2) continue;
      const depth=title.depthAt(x,y);
      if (depth>best && (!mesh || !streetOccludes(mesh,scene.camera,x,y,depth+.002,overlay))) {
        id=title.id; best=depth;
      }
    }
    return id;
  }
  return { prepare,pickTitle };
}
