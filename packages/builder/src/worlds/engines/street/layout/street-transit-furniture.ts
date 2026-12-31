import { citySolids, illuminated, citySurfaceIndex, hasStreetKit, placeFixture } from "../../../shared/layout/index.ts";
import type { NetworkSurface } from "@noopolis/model";
import { furnitureStyle, type StreetDressing } from "./street-dressing.ts";
import { milestone, portico } from "./street-stone-furniture.ts";
import { trackPaint } from "./street-surfaces.ts";
import { AMSTERDAM_GVB_BLUE, AMSTERDAM_GVB_WHITE } from "./skin-amsterdam.ts";
import { FLORENCE_BUS_BLUE, FLORENCE_BUS_WHITE, FLORENCE_TRAM_RED } from "./skin-florence.ts";
import { BERLIN_BVG_YELLOW, BERLIN_IRON, drawBerlinHaltestelle } from "./skin-berlin.ts";
import { PARIS_IDFM_BLUE, PARIS_VERT_WAGON } from "./skin-paris.ts";
import { drawParisBusPole, drawParisMetroEntrance } from "./skin-paris-transit.ts";
import { TOKYO_YAMANOTE_GREEN, TOKYO_YAMANOTE_SILVER } from "./skin-tokyo.ts";
import type { CitySolids } from "../../../shared/layout/index.ts";
import type { Point2, Point3, StreetStop } from "./street-path-types.ts";
import type { StopForm } from "./city-stop-clearance.ts";

// Answers whether a point is already built over, and reserves the footprint of a placed station.
export interface Occupancy {
  (x: number, y: number, z: number): boolean;
  reserve(id: string): void;
}
// A stop or station sign, the points that anchor it and what lies behind them.
export interface StopAnchors { at: Point3; walk: Point3; ride: Point3 }

const colors: Record<string, string> = { bus: "#3c8885", tram: "#ad603e", train: "#427390", subway: "#0079c2" };
const models = new Map<string, CitySolids>(), boards = new WeakMap<StreetDressing, Map<string, CitySolids>>();

// Local +Z faces the stopped vehicle. The pavement at Z=0 in the city
// stays clear for the queue; the posts stand beside that path.
function stopModel(mode: string, station: boolean, dressing: StreetDressing | undefined, poleOnly = false, entrance = false, hung = false): CitySolids {
  const style = station ? furnitureStyle(dressing, "station", false) : furnitureStyle(dressing, "stop", false);
  const city = dressing?.furnitureCity;
  const authored = !!city && hasStreetKit("near") && (mode === "bus" || mode === "tram");
  const key = mode + (hung ? "/wall/" : entrance ? "/entrance/" : station ? "/station/" : poleOnly ? "/pole/" : "/stop/") + style + (authored ? "/kit" : "");
  let cache = models;
  if (dressing) {
    let lettered = boards.get(dressing);
    if (!lettered) boards.set(dressing, lettered = new Map());
    cache = lettered;
  }
  const known = cache.get(key);
  if (known) return known;
  const tokyo = dressing?.architecture === "tokyo";
  const amsterdam = dressing?.architecture === "amsterdam";
  const florence = dressing?.architecture === "florence";
  const berlin = dressing?.architecture === "berlin";
  const paris = dressing?.architecture === "paris";
  const m = citySolids(), accent = (mode === "subway" ? (dressing?.lineColor?.(mode) ?? colors["subway"])
    : berlin ? BERLIN_BVG_YELLOW : amsterdam ? AMSTERDAM_GVB_BLUE
    : florence ? (mode === "bus" ? FLORENCE_BUS_BLUE : FLORENCE_TRAM_RED)
    : paris ? PARIS_IDFM_BLUE
    : tokyo && mode !== "bus" ? TOKYO_YAMANOTE_GREEN : colors[mode]) ?? "",
    steel = berlin ? BERLIN_IRON : amsterdam ? "#2c3640" : florence ? "#353436" : paris ? PARIS_VERT_WAGON : tokyo ? "#47525c" : "#4c6267",
    ivory = amsterdam ? AMSTERDAM_GVB_WHITE : florence ? FLORENCE_BUS_WHITE : paris ? "#eef0f2" : tokyo ? TOKYO_YAMANOTE_SILVER : "#f1deb3";
  const rail = mode !== "bus" && mode !== "subway", width = rail ? (mode === "train" ? 5.4 : 4.05) : 2.6;
  const label = (dressing?.lineName?.(mode) ?? mode).toUpperCase();
  const name = mode === "subway" ? label : label + " STATION";
  if (hung) {
    // A flat plate on a house wall, its lower edge 2.4 m above the pavement: the stop in the colour of the city, the lines below.
    m.box(0, 1.43, .016, .34, .44, .022, steel);
    m.box(0, 1.55, .029, .31, .30, .01, accent);
    m.box(0, 1.67, .035, .24, .095, .008, ivory);
    for (const x of [-.075, .075]) m.box(x, 1.605, .035, .042, .038, .008, illuminated(ivory));
    m.box(0, 1.45, .029, .31, .08, .01, ivory);
  } else if (entrance) {
    if (paris) {
      drawParisMetroEntrance(m, mode, dressing);
    } else {
      m.box(0, -0.02, 0, 1.72, 0.08, 0.78, "#9c9688");
      m.ground(0, 0, 1.48, 0.56, 0.024, "#1a1f24");
      m.box(0, 0.06, -0.36, 1.68, 0.68, 0.05, steel);
      for (const sx of [-0.82, 0.82]) m.box(sx, 0.06, 0, 0.05, 0.68, 0.74, steel);
      for (const sx of [-0.78, 0.78]) m.box(sx, 0.06, -0.34, 0.06, 1.76, 0.06, steel);
      m.box(0, 1.68, -0.34, 1.62, 0.30, 0.08, accent);
    }
  } else if (mode === "subway") {
    if (!station) {
      m.box(0, -.01, 0, .34, .03, .22, "#e8c640");
      m.box(0, 0, 0, .07, 1.86, .07, steel);
      m.box(0, 1.48, 0, .34, .34, .08, accent);
      for (const side of [-1, 1]) {
        m.box(0, 1.56, side * .044, .26, .14, .012, illuminated("#f2f7fa"));
        m.box(0, 1.38, side * .044, .22, .05, .012, "#00a650");
      }
      m.box(0, .86, 0, .24, .28, .05, steel);
      for (const side of [-1, 1]) m.box(0, .88, side * .028, .18, .22, .008, ivory);
    } else {
      const w = 2.64, d = .90;
      m.box(0, -.16, 0, w, .16, d, "#8e969e");
      m.box(0, -.005, 0, w, .035, d, "#cfd4da");
      // Yellow tenji tactile guide strip at the street threshold (+v faces the street approach).
      m.ground(0, d * .42, w - .16, .10, .034, "#e8c640");
      // Dark stairwell opening with descending steps visible from isometric views.
      m.box(0, .01, -.08, w - .36, .028, .54, "#1a2026");
      for (let step = 0; step < 4; step++) {
        m.box(-.68 + step * .44, .04 + step * .018, -.08, .36, .03, .48, step % 2 ? "#424a52" : "#555f68");
      }
      // Side and rear glass balustrades with dark steel rail framing the stairwell.
      m.box(0, .03, -.42, w - .12, .56, .06, steel);
      m.box(0, .59, -.42, w - .12, .52, .025, "#9ec4d0");
      for (const side of [-1, 1]) {
        m.box(side * (w * .48), .03, -.06, .06, .56, d - .18, steel);
        m.box(side * (w * .48), .59, -.06, .025, .52, d - .22, "#9ec4d0");
        m.box(side * (w * .44), .03, -.38, .06, 1.54, .06, steel);
        m.box(side * (w * .44), .03, .30, .06, 1.54, .06, steel);
      }
      // Cantilevered metro canopy with glowing sign fascia.
      m.box(0, 1.54, -.02, w + .08, .06, d + .02, ivory);
      m.box(0, 1.50, .46, w + .10, .16, .04, accent);
      m.box(0, 1.50, -.46, w + .10, .16, .04, accent);
      const lamp = illuminated("#eef6ff");
      m.box(0, 1.52, -.02, w * .72, .02, .12, lamp);
      if (dressing) {
        for (const sign of [-1, 1]) {
          dressing.boardName(m, name, {
            y: 1.58, z: sign * .485, width: w * .74, height: .13, depth: 0, reverse: sign < 0, face: lamp,
          });
        }
      }
    }
    cache.set(key, m);
    return m;
  } else if (style === "milestone") milestone(m, rail);
  else if (style === "portico") portico(m, width, rail, name, dressing);
  else if (!station) {
    const withPlatform = rail && !poleOnly;
    if (withPlatform) {
      const pw = 3.6, pd = .96;
      m.box(0,-.19,0,pw,.19,pd,"#a69e87");
      m.box(0,-.006,0,pw+.04,.034,pd+.04,"#d5ccb4");
      m.ground(0,pd*.41,pw-.14,.08,.032,"#efbe6c");
      if (!authored || !placeFixture(m, `${city}-bench`,
        [0, .028, -.22], Math.PI / 2, { scale: [1.38 / 1.8, .287 / .47, .25 / .48] })) {
        for (const leg of [-.52,.52]) {
          m.box(leg,.028,-.22,.045,.25,.20,steel);
          m.box(leg,.31,-.33,.035,.24,.035,steel);
        }
        m.box(0,.278,-.22,1.38,.042,.25,"#c8a37b");
        m.box(0,.435,-.33,1.38,.11,.035,"#d2b086");
      }
    }
    const px = withPlatform ? -1.25 : 0, pz = withPlatform ? -.24 : 0;
    if (berlin) {
      drawBerlinHaltestelle(m, px, pz);
    } else if (paris) {
      drawParisBusPole(m, px, pz);
    } else {
      m.box(px,-.02,pz,.18,.05,.18,"#a4b1a6");
      m.box(px,0,pz,.042,1.78,.042,steel);
      m.box(px,1.44,pz,.34,.30,.045,accent);
      for (const side of [-1,1]) {
        m.box(px,1.56,pz+side*.026,.24,.095,.012,ivory);
        for (const x of [-.075,.075]) m.box(px+x,1.495,pz+side*.026,.042,.038,.012,illuminated(ivory));
      }
      m.box(px,.78,pz,.20,.26,.036,steel);
      for (const side of [-1,1]) m.box(px,.81,pz+side*.02,.16,.20,.008,ivory);
    }
  } else {
    // A level boarding edge, visible surface markings and slender supports under
    // the canopy let the same structure sit beside a curb or a rail bed.
    const w = width, benchW = rail ? w * .72 : 1.5;
    const slabW = rail ? w + .35 : w + .26, slabD = rail ? 1.03 : .94;
    m.box(0,-.20,0,slabW,.19,slabD,"#a69e87");
    m.box(0,-.012,0,slabW+.04,.041,slabD+.04,"#d5ccb4");
    m.ground(0,slabD*.42,slabW-.13,.08,.034,"#efbe6c");
    if (authored && placeFixture(m, "shelter", [0, .028, 0], Math.PI / 2, {
      scale: [(w + .22) / 2, 1, 1], colors: { accent, iron: steel },
    })) {
      for (const sign of [-1, 1]) dressing.boardName(m, name, { y: 1.945, z: -.12 + sign * .036, width: w * .70,
        height: .15, depth: 0, reverse: sign < 0, face: illuminated("#f5dfad") });
      cache.set(key, m);
      return m;
    }
    for (const x of [-1,1].map(s => s*w*.42)) {
      m.box(x,.028,-.34,.055,1.60,.055,steel);
      m.box(x,.028,-.34,.11,.045,.11,"#a2a99e");
      m.box(x,1.58,-.02,.048,.05,.74,steel);
    }
    m.box(0,.14,-.35,w*.80,1.42,.018,"#b7d5d6");
    m.box(0,.12,-.35,w*.82,.03,.032,steel);
    m.box(0,1.55,-.35,w*.82,.03,.032,steel);
    for (const bx of [-benchW*.38, benchW*.38]) {
      m.box(bx,.028,-.20,.04,.245,.22,steel);
      m.box(bx,.27,-.30,.032,.26,.032,steel);
    }
    m.box(0,.273,-.20,benchW,.042,.26,"#bd956c");
    m.box(0,.41,-.30,benchW,.11,.035,"#c7a87d");
    m.box(0,1.60,.02,w+.18,.055,.92,ivory);
    // The raised spine, two sloping canopy faces and coloured fascia make the
    // shelter legible from the initial overhead camera as well as from street level.
    const x=w*.5+.11, root=1.66, ridge=rail ? 1.88 : 1.78;
    m.face([[-x,root,-.46],[x,root,-.46],[x,ridge,-.12],[-x,ridge,-.12]],accent,.83);
    m.face([[-x,ridge,-.12],[x,ridge,-.12],[x,root,.50],[-x,root,.50]],accent);
    for (const end of [-x,x]) m.face([[end,root,-.46],[end,ridge,-.12],[end,root,.50]],ivory);
    m.box(0,1.58,.48,w+.22,.095,.045,accent);
    m.box(0,1.58,-.44,w+.22,.095,.045,accent);
    const lamp = illuminated("#f5dfad");
    for (const side of [-1,1]) m.box(side*w*.24,1.59,.08,w*.22,.016,.055,lamp);
    // A double-sided station board has a real silhouette above the shelter.
    m.box(-w*.28,root,-.12,.04,.32,.04,steel);
    m.box(w*.28,root,-.12,.04,.32,.04,steel);
    m.box(0,1.88,-.12,w*.76,.28,.065,"#354e52");
    if (dressing) for (const sign of [-1,1]) dressing.boardName(m,name,{ y:1.945,z:-.12+sign*.036, width:w*.70,height:.15,
      depth:0, reverse:sign < 0,face:lamp });
    // Ticket stand on one end and a framed departures board on the other.
    m.box(-w*.40,.028,-.18,.22,.74,.18,accent);
    m.box(-w*.40,.55,-.085,.15,.11,.02,"#b3d3be");
    m.box(w*.32,.94,-.31,.36,.26,.045,"#445657");
    for (const y of [1.00,1.06,1.12]) m.box(w*.32,y,-.284,.26,.015,.012,lamp);
  }
  cache.set(key,m);
  return m;
}

// A painted curb can run beside an apartment awning. Fit the shelter along
// the platform without moving the signed boarding point or its passengers.
type FrontageCity = { bounds: [number, number, number, number]; mesh: CitySolids };
const sceneryIndex = (city: FrontageCity): ReturnType<typeof citySurfaceIndex> =>
  citySurfaceIndex(city.bounds,city.mesh.faces.filter(f => !/^@(station|stop|track)\//.test(f.owner ?? "")));
// Scenery indexed ahead, by mesh, with the faces it had then: a mesh only gains faces, so the same count is the same faces.
const indexedAhead = new WeakMap<CitySolids, { faces: number; index: ReturnType<typeof citySurfaceIndex> }>();

/** Indexes a scene's scenery for its stop shelters ahead of furnishing it, so a scene built in steps does it in a step
 *  of its own. */
export function indexFrontage(city: FrontageCity): void {
  indexedAhead.set(city.mesh, { faces: city.mesh.faces.length, index: sceneryIndex(city) });
}

export function frontageObstacles(city: FrontageCity): Occupancy {
  let surfaces: ReturnType<typeof citySurfaceIndex> | undefined;
  const platforms: ReturnType<typeof citySurfaceIndex>[] = [];
  const occupied = (x: number, y: number, z: number): boolean => {
    // Street trees, lamps and unsigned awnings occupy space as well as houses.
    // Index the unchanged scenery once, only when a shelter actually needs it.
    const ahead = indexedAhead.get(city.mesh);
    surfaces ??= ahead?.faces === city.mesh.faces.length ? ahead.index : sceneryIndex(city);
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
  // Use the buffer between road and curb on broad streets. Rail platforms sit
  // flush beside the track edge; narrow bus streets keep their shelter behind the curb.
  const inset = (stop.forecourt ? -2.93 : rail ? -.20 : gap < 2.03*scale ? -.86 : .93)*scale;
  let along = 0;
  const at = ([u,h,v]: Point3): Point3 => [x+nx*(inset+v*scale)+nz*(u+along)*scale, y+h*scale, z+nz*(inset+v*scale)-nx*(u+along)*scale];
  if (station || rail) {
    const half = station ? (mode==="train" ? 2.86 : rail ? 2.19 : 1.46) : 1.82;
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
  return { at:at([0,station ? 2.02 : 1.44,0]), walk:stop.walk, ride:stop.ride };
}

/** Places a stop model directly at a map-cleared `(center, y)` facing `(nx, nz)` toward the vehicle lane. */
export function furnishPlacedStop(
  mesh: CitySolids,
  center: Point2,
  facing: Point2,
  walk: Point3,
  ride: Point3,
  mode: string,
  form: StopForm,
  scale: number,
  id: string,
  dressing?: StreetDressing,
): StopAnchors {
  const [cx, cz] = center, [nx, nz] = facing, y = walk[1];
  const station = form === "shelter", poleOnly = form === "pole", entrance = form === "entrance", hung = form === "wall";
  const at = ([u, h, v]: Point3): Point3 => [cx + nx * v * scale + nz * u * scale, y + h * scale, cz + nz * v * scale - nx * u * scale];
  for (const face of stopModel(mode, station, dressing, poleOnly, entrance, hung).faces) {
    mesh.surface(face.points.map((p) => at([p[0] ?? 0, p[1] ?? 0, p[2] ?? 0])), face.paint, id);
  }
  return { at: at([0, station || entrance ? 2.02 : hung ? 1.6 : 1.44, 0]), walk, ride };
}

// A track keeps every face whatever its surface: ballast and rails, a canal, or a stone bed with worn cart ruts.
export function furnishTrack(mesh: CitySolids, edges: { from: Point3; to: Point3 }[], mode: string, scale: number,
  surface: NetworkSurface = "ballast"): void {
  const [bed, sides, sleepers, rails] = trackPaint(surface, mode === "train");
  const railWeb = surface === "canal" ? rails : surface === "ballast" ? "#4f5957" : sides;
  mesh.tag("@track/" + mode);
  for (const {from,to} of edges) {
    const dx=to[0]-from[0], dz=to[2]-from[2], size=Math.hypot(dx,dz);
    if (!size) continue;
    const at=(t: number,side: number,rise: number): Point3 =>[from[0]+dx*t-dz/size*side*scale,from[1]+(to[1]-from[1])*t+rise*scale,
      from[2]+dz*t+dx/size*side*scale];
    const strip=(a: number,b: number,lo: number,hi: number,h: number,color: string)=>mesh.face([at(a,lo,h),at(b,lo,h),at(b,hi,h),at(a,hi,h)],color);
    const quad=(lo: number,hi: number,h0: number,h1: number,color: string)=>mesh.face([at(0,lo,h0),at(1,lo,h0),at(1,hi,h1),at(0,hi,h1)],color);
    const train=mode==="train";
    const elevated = Math.min(from[1], to[1]) > 0.25;
    if (elevated) {
      // Dedicated bridge deck and steel side girders carry elevated canal-crossing spans.
      strip(0, 1, -.66, .66, -.02, "#c9bc9f");
      for (const side of [-1, 1]) {
        quad(side * .66, side * .66, -.24, -.02, "#b4a689");
        quad(side * .67, side * .67, -.22, .02, "#5d6d72");
        strip(0, 1, side * .64, side * .68, .02, "#75878c");
      }
    }
    // Trapezoidal ballast crown with sloped gravel shoulders, wider than the railcar body.
    strip(0,1,-.60,.60,-.008,bed);
    for (const side of [-1, 1]) {
      quad(side * .60, side * .68, -.008, -.055, sides);
      quad(side * .68, side * .68, -.24, -.055, sides);
    }
    if (train) {
      const count=Math.max(1,Math.round(size/(.48*scale)));
      for (let i=0;i<count;i++) strip((i+.30)/count,(i+.66)/count,-.52,.52,.002,sleepers);
    }
    // Raised 3D parallel rails aligned to the +-0.342 wheel centers of trains and trams.
    for (const side of [-.345,.345]) {
      strip(0,1,side-.028,side+.028,.022,rails);
      quad(side-.028,side-.028,.002,.022,railWeb);
      quad(side+.028,side+.028,.002,.022,railWeb);
    }
  }
  mesh.tag(null);
}
