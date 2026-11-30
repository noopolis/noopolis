import { citySolids, illuminated } from "../../../shared/layout/city-solids.ts";
import type { NetworkSurface } from "@noopolis/model";
import { furnitureStyle, type StreetDressing } from "./street-dressing.ts";
import { milestone, portico } from "./street-stone-furniture.ts";
import { trackPaint } from "./street-surfaces.ts";
import { citySurfaceIndex } from "../../../shared/layout/city-surfaces.ts";
import type { CitySolids } from "../../../shared/layout/city-solids.ts";
import type { Point3, StreetStop } from "./street-path-types.ts";

// Answers whether a point is already built over, and reserves the footprint of a placed station.
export interface Occupancy {
  (x: number, y: number, z: number): boolean;
  reserve(id: string): void;
}
// A stop or station sign, the points that anchor it and what lies behind them.
export interface StopAnchors { at: Point3; walk: Point3; ride: Point3 }

const colors: Record<string, string> = { bus: "#3c8885", tram: "#ad603e", train: "#427390" };
const models = new Map<string, CitySolids>(), boards = new WeakMap<StreetDressing, Map<string, CitySolids>>();

// Local +Z faces the stopped vehicle. The pavement at Z=0 in the city
// stays clear for the queue; the posts stand beside that path.
function stopModel(mode: string, station: boolean, dressing: StreetDressing | undefined): CitySolids {
  const style = station ? furnitureStyle(dressing, "station", false) : furnitureStyle(dressing, "stop", false);
  const key = mode + (station ? "/station/" : "/stop/") + style;
  let cache = models;
  if (dressing) {
    let lettered = boards.get(dressing);
    if (!lettered) boards.set(dressing, lettered = new Map());
    cache = lettered;
  }
  const known = cache.get(key);
  if (known) return known;
  const m = citySolids(), accent = colors[mode] ?? "", steel = "#4c6267", ivory = "#f1deb3";
  const rail = mode !== "bus", width = rail ? (mode === "train" ? 5.4 : 4.05) : 3.72;
  const name = (dressing?.lineName?.(mode) ?? mode).toUpperCase() + " STATION";
  if (style === "milestone") milestone(m, rail);
  else if (style === "portico") portico(m, width, rail, name, dressing);
  else if (!station) {
    if (rail) {
      m.box(0,-.16,0,2.36,.17,.68,"#b2a992");
      m.ground(0,.27,2.29,.08,.014,"#efbe6c");
      for (const leg of [-.69,.69]) m.box(leg,.012,-.16,.09,.33,.19,steel);
      m.box(0,.34,-.16,1.65,.075,.23,"#c8a37b");
    }
    m.box(0,-.025,0,.28,.06,.23,"#a4b1a6");
    m.box(0,0,0,.065,1.23,.065,steel);
    m.box(0,.88,0,.37,.35,.10,accent);
    for (const side of [-1,1]) {
      m.box(0,.99,side*.056,.24,.10,.015,ivory);
      for (const x of [-.085,.085]) m.box(x,.925,side*.056,.045,.04,.015,illuminated(ivory));
    }
    m.box(0,.55,0,.23,.25,.09,ivory);
  } else {
    // A level boarding edge, visible surface markings and solid supports under
    // the cantilever let the same structure sit beside a curb or a rail bed.
    const w = width;
    m.box(0,-.20,0,w+.35,.19,1.03,"#a69e87");
    m.box(0,-.012,0,w+.39,.041,1.07,"#d5ccb4");
    m.ground(0,.43,w+.22,.095,.034,"#efbe6c");
    for (const x of [-1,1].map(s => s*w*.37)) {
      m.box(x,.028,-.32,.095,1.48,.115,steel);
      m.box(x,.06,-.31,.17,.11,.19,"#a2a99e");
      m.box(x,.32,-.25,.09,.07,.39,steel);
    }
    m.box(0,.39,-.23,w*.74,.105,.3,"#bd956c");
    m.box(0,.56,-.36,w*.74,.16,.065,"#c7a87d");
    m.box(0,1.32,0,w+.24,.105,1.09,ivory);
    // The raised spine, two sloping canopy faces and coloured fascia make the
    // shelter legible from the initial overhead camera as well as from street level.
    const x=w*.5+.14, root=1.44, ridge=rail ? 1.77 : 1.59;
    m.face([[-x,root,-.57],[x,root,-.57],[x,ridge,-.18],[-x,ridge,-.18]],accent,.83);
    m.face([[-x,ridge,-.18],[x,ridge,-.18],[x,root,.57],[-x,root,.57]],accent);
    for (const end of [-x,x]) m.face([[end,root,-.57],[end,ridge,-.18],[end,root,.57]],ivory);
    m.box(0,1.26,.55,w+.3,.21,.08,accent);
    m.box(0,1.26,-.55,w+.3,.21,.08,accent);
    const lamp = illuminated("#f5dfad");
    for (const side of [-1,1]) m.box(side*w*.26,1.30,.14,w*.23,.025,.085,lamp);
    // A double-sided station board has a real silhouette above the shelter.
    m.box(-w*.29,root+.01,-.16,.06,.52,.075,steel);
    m.box(w*.29,root+.01,-.16,.06,.52,.075,steel);
    m.box(0,1.77,-.16,w*.83,.42,.10,"#354e52");
    if (dressing) for (const sign of [-1,1]) dressing.boardName(m,name,{ y:1.862,z:-.16+sign*.053, width:w*.76,height:.23,
      depth:0, reverse:sign < 0,face:lamp });
    // Ticket stand on one end and a framed departures board on the other.
    m.box(-w*.42,.03,-.15,.31,.8,.24,accent);
    m.box(-w*.42,.61,-.015,.21,.13,.035,"#b3d3be");
    m.box(w*.31,.8,-.27,.46,.36,.075,"#445657");
    for (const y of [.89,.96,1.03]) m.box(w*.31,y,-.225,.32,.019,.018,lamp);
  }
  cache.set(key,m);
  return m;
}

// A painted curb can run beside an apartment awning. Fit the shelter along
// the platform without moving the signed boarding point or its passengers.
export function frontageObstacles(city: { bounds: [number, number, number, number]; mesh: CitySolids }): Occupancy {
  let surfaces: ReturnType<typeof citySurfaceIndex> | undefined;
  const platforms: ReturnType<typeof citySurfaceIndex>[] = [];
  const occupied = (x: number, y: number, z: number): boolean => {
    // Street trees, lamps and unsigned awnings occupy space as well as houses.
    // Index the unchanged scenery once, only when a shelter actually needs it.
    surfaces ??= citySurfaceIndex(city.bounds,city.mesh.faces.filter(f => !/^@(station|stop|track)\//.test(f.owner ?? "")));
    return surfaces.sample(x,z)>y || platforms.some(s => s.sample(x,z)>y);
  };
  return Object.assign(occupied, { reserve: (id: string): void => {
    const owner = city.mesh.owners.get(id);
    if (owner) platforms.push(citySurfaceIndex([owner.min[0] ?? 0,owner.max[0] ?? 0,owner.min[2] ?? 0,owner.max[2] ?? 0],owner.faces));
  } });
}

export function furnishStop(mesh: CitySolids, stop: Pick<StreetStop, "walk" | "ride" | "forecourt">, mode: string, station: boolean,
  scale: number, id: string, occupied: Occupancy, dressing?: StreetDressing): StopAnchors | undefined {
  const [x,y,z]=stop.walk, dx=stop.ride[0]-x, dz=stop.ride[2]-z, gap=Math.hypot(dx,dz);
  if (!gap) return;
  const nx=dx/gap, nz=dz/gap, rail=mode!=="bus";
  // Use the buffer between road and curb on broad streets. Narrow streets and
  // rail platforms have their shelters behind the walking and boarding line.
  const inset = (stop.forecourt ? -2.93 : rail || gap < 2.03*scale ? -.86 : .93)*scale;
  let along = 0;
  const at = ([u,h,v]: Point3): Point3 => [x+nx*(inset+v*scale)+nz*(u+along)*scale, y+h*scale, z+nz*(inset+v*scale)-nx*(u+along)*scale];
  if (station || rail) {
    const half = station ? (mode==="train" ? 2.86 : rail ? 2.19 : 2.03) : 1.18;
    let best=0, least=Infinity;
    for (const offset of [0,-.9,.9,-1.8,1.8,-2.7,2.7,-3.6,3.6,-4.5,4.5,-5.4,5.4]) {
      along=offset;
      let hits=0;
      for (let i=0;i<=12;i++) for (const v of [-.55,0,.55])
        if (occupied(...at([(i/6-1)*half,.54,v]))) hits++;
      if (hits < least) { best=offset; least=hits; }
      if (!hits) break;
    }
    along=best;
    if (along) {
      const edge = (u: number,v: number): Point3 => [x+nx*v*scale+nz*u*scale,y+.014*scale,z+nz*v*scale-nx*u*scale];
      // The platform edge still reaches the native opening of the vehicle.
      mesh.tag(id);
      mesh.face([edge(0,-.22),edge(along,-.22),edge(along,.13),edge(0,.13)],"#d5ccb4");
      mesh.tag(null);
    }
  }
  for (const face of stopModel(mode,station,dressing).faces) mesh.surface(face.points.map(p => at([p[0] ?? 0,p[1] ?? 0,p[2] ?? 0])),face.paint,id);
  return { at:at([0,station ? 2.01 : .82,0]), walk:stop.walk, ride:stop.ride };
}

// A track keeps every face whatever its surface: ballast and rails, a canal, or a stone bed with worn cart ruts.
export function furnishTrack(mesh: CitySolids, edges: { from: Point3; to: Point3 }[], mode: string, scale: number,
  surface: NetworkSurface = "ballast"): void {
  const [bed, sides, sleepers, rails] = trackPaint(surface, mode === "train");
  mesh.tag("@track/" + mode);
  for (const {from,to} of edges) {
    const dx=to[0]-from[0], dz=to[2]-from[2], size=Math.hypot(dx,dz);
    if (!size) continue;
    const at=(t: number,side: number,rise: number): Point3 =>[from[0]+dx*t-dz/size*side*scale,from[1]+(to[1]-from[1])*t+rise*scale,
      from[2]+dz*t+dx/size*side*scale];
    const strip=(a: number,b: number,lo: number,hi: number,h: number,color: string)=>mesh.face([at(a,lo,h),at(b,lo,h),at(b,hi,h),at(a,hi,h)],color);
    const train=mode==="train";
    strip(0,1,-.54,.54,-.012,bed);
    for (const side of [-.54,.54])
      mesh.face([at(0,side,-.24),at(1,side,-.24),at(1,side,-.012),at(0,side,-.012)],sides);
    if (train) {
      const count=Math.max(1,Math.round(size/(.62*scale)));
      for (let i=0;i<count;i++) strip((i+.38)/count,(i+.61)/count,-.49,.49,-.005,sleepers);
    }
    for (const side of [-.345,.345]) strip(0,1,side-.034,side+.034,.004,rails);
  }
  mesh.tag(null);
}
