import type { Point2, StreetEdge, StreetGraph, StreetNode } from "../../../shared/layout/street-paths-graph.ts";
import type { Point3 } from "../../../shared/layout/street-turns.ts";

type Bounds = [number, number, number, number];
interface Paint { css: string }
interface Face { points: readonly (readonly number[])[]; owner?: string | null; figure?: unknown; pavement?: unknown; paint: Paint }
interface Shell { base: number; height: number; width: number; depth: number }
interface RoofSign { firstFace: number; faceCount: number }
interface FinderBuilding {
  id: string;
  kind: string;
  x: number;
  z: number;
  shell?: Shell;
  roofSign?: RoofSign;
  parkSign?: RoofSign;
}
interface FinderStation { mode?: string; ride?: Point3 }
interface FinderRoad { halfWidth: number; points: readonly Point3[] }
interface FinderWalkway { surface?: string; points: readonly Point3[] }
interface FinderPaths { track?: StreetGraph; roads?: readonly FinderRoad[]; walkways?: readonly FinderWalkway[] }

// The slice of a city scene the finder map reads.
export interface FinderCity {
  bounds: Bounds;
  waterPolygons?: readonly (readonly Point2[])[];
  canalX?: number | null;
  canal?: unknown;
  channelX?: number;
  canalWidth?: number;
  channelWidth?: number;
  streetPaths?: FinderPaths;
  transit?: { stations: ReadonlyMap<string, FinderStation> };
  buildings?: ReadonlyMap<string, FinderBuilding>;
  mesh?: { faces: readonly Face[] };
  districts?: ReadonlyMap<string, unknown>;
  regions?: ReadonlyMap<string, unknown>;
  blocks?: readonly { x: number; z: number; width: number; depth: number }[];
  xs?: readonly number[];
  zs?: readonly number[];
  width?: number;
  depth?: number;
  districtFootprints?: Map<string, { loops: number[][][] }>;
}

export interface FinderGeometry {
  water: string;
  blocks: string;
  garden: Map<string, string>;
  roofs: Map<string, string>;
  roads: Map<number, string>;
  walk: string;
  crossings: string;
  rail: string;
  areas: { id: string; path: string }[];
  buildings: { id: string; kind: string; path: string }[];
}

export interface FinderProjection {
  scale: number;
  ox: number;
  oy: number;
  point: (x: number, z: number) => Point2;
  world: (x: number, y: number) => Point2;
}
const pair = (point: Point3): Point2 => [point[0], point[2]];
const coordinates = (point: readonly number[]): string => point.map(n => +n.toFixed(3)).join(",");
export const mapPath = (points: readonly (readonly number[])[], close = false): string => points.length
  ? "M" + points.map(coordinates).join("L") + (close ? "Z" : "") : "";

function waterways(city: FinderCity): string {
  const water: (readonly (readonly number[])[])[] = [...(city.waterPolygons || [])], [,, near, far] = city.bounds;
  const x = city.canalX ?? (city.canal ? city.channelX : undefined);
  if (x !== undefined && Number.isFinite(x)) {
    const half = (city.canalWidth ?? city.channelWidth ?? Number.NaN) / 2;
    water.push([[x - half, near], [x + half, near], [x + half, far], [x - half, far]]);
  }
  return water.map(points => mapPath(points, true)).join("");
}

// A skin can lay out more track than the installed services use. Start only
// at visible platforms and follow their connected components, as the scene does.
function installedTrack(city: FinderCity): string {
  const track = city.streetPaths?.track, served = new Set<StreetNode>();
  for (const station of city.transit?.stations.values() || []) {
    if (station.mode === "bus" || !station.ride) continue;
    const start = track?.nodeAt(station.ride);
    if (!start || served.has(start)) continue;
    const queue = [start];
    served.add(start);
    for (const node of queue) for (const next of node.out.keys()) if (!served.has(next)) {
      served.add(next); queue.push(next);
    }
  }
  if (!served.size || !track) return "";
  return track.edges.filter((edge: StreetEdge) => { const node = track.nodeAt(edge.from); return !!node && served.has(node); })
    .map(edge => mapPath([pair(edge.from), pair(edge.to)])).join("");
}

// Reuse the terrain, planting beds, fountains and roof equipment already in
// the scene. Large foundation slabs, vertical facades and raised text are
// covered by their cartographic footprint or label instead.
function mapDetails(city: FinderCity): Pick<FinderGeometry, "garden" | "roofs"> {
  const gardenParts = new Map<string, string[]>(), roofParts = new Map<string, string[]>(), skip = new Map<number, number>();
  for (const b of city.buildings?.values() || []) {
    const sign = b.roofSign || b.parkSign;
    if (sign) skip.set(sign.firstFace, sign.faceCount);
  }
  const faces = city.mesh?.faces || [];
  const buildings = city.buildings, districts = city.districts, hasRegions = !!city.regions?.size;
  for (let i = 0; i < faces.length; i++) {
    const skipped = skip.get(i);
    if (skipped !== undefined) { i += skipped - 1; continue; }
    const face = faces[i];
    if (!face || face.figure || face.pavement) continue;
    const owner = face.owner;
    // Skip transit stop/station/track furniture faces (@station/, @stop/, @track/) before map lookups.
    if (owner && owner.charCodeAt(0) === 64 && (owner.startsWith("@station/") || owner.startsWith("@stop/"))) continue;
    const points = face.points, n = points.length;
    if (n < 3) continue;
    const building = owner ? buildings?.get(owner) : undefined;
    if (owner && !building && !districts?.has(owner) && !hasRegions) continue;
    const roof = !!(building && building.kind !== "park");
    if (roof && !building!.shell) continue;
    const roofMinY = roof ? building!.shell!.base + building!.shell!.height - .01 : .1;
    let twiceArea = 0, minY = Infinity, maxY = -Infinity, reject = false;
    for (let j = 0; j < n; j++) {
      const pa = points[j], pb = points[j + 1 < n ? j + 1 : 0];
      const ay = pa?.[1] ?? 0;
      if (ay < roofMinY) { reject = true; break; }
      if (ay < minY) minY = ay;
      if (ay > maxY) maxY = ay;
      if (!roof && maxY - minY > .02) { reject = true; break; }
      const ax = pa?.[0] ?? 0, az = pa?.[2] ?? 0;
      const bx = pb?.[0] ?? 0, bz = pb?.[2] ?? 0;
      twiceArea += ax * bz - bx * az;
    }
    if (reject) continue;
    const size = Math.abs(twiceArea) * .5;
    if (size < .44) continue;
    if (roof) {
      if (size > building!.shell!.width * building!.shell!.depth * .71) continue;
    } else if (size > 125) continue;
    const layer = building ? roofParts : gardenParts, tone = face.paint.css;
    let list = layer.get(tone);
    if (!list) layer.set(tone, list = []);
    list.push(mapPath(points.map((p): Point2 => [p[0] ?? 0, p[2] ?? 0]), true));
  }
  const garden = new Map<string, string>(), roofs = new Map<string, string>();
  for (const [k, v] of gardenParts) garden.set(k, v.join(""));
  for (const [k, v] of roofParts) roofs.set(k, v.join(""));
  return { garden, roofs };
}

const geometryCache = new WeakMap<FinderCity, { faces: number; transit: unknown; water: unknown; areas: unknown; regions: unknown; geometry: FinderGeometry }>();

export function finderGeometry(city: FinderCity): FinderGeometry {
  const faceCount = city.mesh?.faces.length ?? 0;
  const cached = geometryCache.get(city);
  if (cached && cached.faces === faceCount && cached.transit === city.transit &&
      cached.water === city.waterPolygons && cached.areas === city.districtFootprints && cached.regions === city.regions) {
    return cached.geometry;
  }
  const streets = city.streetPaths, blocks = city.blocks?.length ? city.blocks :
    (city.xs || []).flatMap(x => (city.zs || []).map(z => ({ x, z, width: city.width ?? Number.NaN, depth: city.depth ?? Number.NaN })));
  const roadParts = new Map<number, string[]>();
  for (const road of streets?.roads || []) {
    const width = road.halfWidth * 2;
    let list = roadParts.get(width);
    if (!list) roadParts.set(width, list = []);
    list.push(mapPath(road.points.map(pair)));
  }
  const roads = new Map<number, string>();
  for (const [width, parts] of roadParts) roads.set(width, parts.join(""));
  const footprint = ([x, z, w, d]: [number, number, number, number]): string => mapPath([[x-w/2,z-d/2],[x+w/2,z-d/2],[x+w/2,z+d/2],[x-w/2,z+d/2]], true);
  const walkways = streets?.walkways || [];
  const walk = walkways.filter(edge => edge.surface !== "regional-road" && edge.surface !== "crossing")
    .map(edge => mapPath(edge.points.map(pair))).join("");
  const crossings = walkways.filter(edge => edge.surface === "crossing").map(edge => mapPath(edge.points.map(pair))).join("");
  const geometry: FinderGeometry = {
    water: waterways(city), blocks: blocks.map(b => footprint([b.x,b.z,b.width,b.depth])).join(""),
    ...mapDetails(city), roads, walk, crossings, rail: installedTrack(city),
    // Place a regional town first so its neighborhoods can be picked through its footprint.
    areas: Array.from(city.districtFootprints || [], ([id, a]) => ({ id, path: a.loops.map(loop => mapPath(loop, true)).join("") }))
      .sort((a,b) => Number(!!city.regions?.has(b.id)) - Number(!!city.regions?.has(a.id))),
    buildings: Array.from(city.buildings?.values() || []).filter(b => b.shell && b.shell.width > 0 && b.shell.depth > 0)
      .map(b => ({ id: b.id, kind: b.kind, path: footprint([b.x,b.z,b.shell!.width,b.shell!.depth]) })),
  };
  geometryCache.set(city, {
    faces: faceCount, transit: city.transit, water: city.waterPolygons,
    areas: city.districtFootprints, regions: city.regions, geometry,
  });
  return geometry;
}

export function finderProjection(bounds: Bounds, width: number, height: number, zoom = 1, center?: Point2): FinderProjection | null {
  if (width < 1 || height < 1) return null;
  const [l, r, n, f] = bounds, pad = Math.min(26, width * .055, height * .115);
  const scale = Math.min((width-2*pad)/Math.max(1,r-l), (height-2*pad)/Math.max(1,f-n)) * zoom;
  const [cx,cz] = center || [(l+r)/2,(n+f)/2];
  const ox = width/2 - cx*scale, oy = height/2 - cz*scale;
  return { scale, ox, oy, point: (x: number, z: number): Point2 => [ox + x*scale, oy + z*scale],
    world: (x: number, y: number): Point2 => [(x-ox)/scale, (y-oy)/scale] };
}
