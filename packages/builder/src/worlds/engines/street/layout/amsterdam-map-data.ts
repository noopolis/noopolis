// The baked Amsterdam map, decoded once into shapes in scene units. Browsers fetch the file as a lazy chunk:
// await loadAmsterdamMap() before laying out an Amsterdam world; in Node it is there at once.
import { amsterdamMapFile, loadAmsterdamMapFile } from "#amsterdam-map";
import {
  AMSTERDAM_UNIT, BARRIER_KINDS, BUILDING_USES, COVER_KINDS, FURNITURE_KINDS, type BarrierKind, type FurnitureKind, RAIL_KINDS, ROOF_SHAPES, STOP_KINDS, WAY_KINDS, decodeRuns,
  eachRingGroup, eachRun,
  type AmsterdamMapFile, type CoverKind, type RailKind, type StopKind, type WayKind,
} from "./amsterdam-map-format.ts";
import type { MapBox, MapBuilding, MapRings } from "./amsterdam-map-buildings.ts";
import { settleBuildings } from "./amsterdam-map-settle.ts";
import { applySettled, keptSettlement } from "./amsterdam-map-settled.ts";
import { orientedBox } from "../../../shared/layout/footprint-geometry.ts";
import type { Point2 } from "./street-path-types.ts";

export type { MapBox, MapBuilding, MapRings } from "./amsterdam-map-buildings.ts";
export interface MapCover { kind: CoverKind; name?: string; rings: MapRings; box: MapBox }
// A mapped way; width (units, 0 when unmapped) and lanes (0 when unmapped) where the map gives them.
export interface MapWay { kind: WayKind; flags: number; layer: number; name?: string; width?: number; lanes?: number; points: Point2[] }
export interface MapFurniture { kind: FurnitureKind; at: Point2 }
export interface MapBarrier { kind: BarrierKind; points: Point2[] }
export interface MapRail { kind: RailKind; flags: number; points: Point2[] }
export interface MapCanal { name?: string; points: Point2[] }
export interface MapStop { kind: StopKind; name: string; at: Point2 }
export interface AmsterdamMap {
  attribution: string;
  bounds: MapBox;
  outline: Point2[];
  buildings: MapBuilding[];
  water: MapRings[];
  cover: MapCover[];
  ways: MapWay[];
  rails: MapRail[];
  canals: MapCanal[];
  trees: Point2[];
  stops: MapStop[];
  furniture: MapFurniture[];
  barriers: MapBarrier[];
  // The buildings whose box holds a point.
  buildingsNear(x: number, z: number, reach?: number): MapBuilding[];
}

// Loads the map, then decodes it a few milliseconds a task, so none is a long task and laying out finds it decoded.
// Callers share one decoding: a page or worker that asks twice (the preview and the layout, the layout and the
// session) decodes once.
export function loadAmsterdamMap(): Promise<void> {
  if (decoded) return Promise.resolve();
  decoding ??= decodeSliced().finally(() => { decoding = undefined; });
  return decoding;
}
let decoding: Promise<void> | undefined;

async function decodeSliced(): Promise<void> {
  await loadAmsterdamMapFile();
  const file = amsterdamMapFile();
  if (!file) return;
  const steps = decodeInSteps(file);
  for (;;) {
    await new Promise((done) => setTimeout(done));
    if (decodedFrom(file)) return; // decoded at once meanwhile
    const started = performance.now();
    let next = steps.next();
    while (!next.done && performance.now() - started < SLICE_MS) next = steps.next();
    if (next.done) {
      decoded = { file, map: next.value };
      return;
    }
  }
}
const decodedFrom = (file: AmsterdamMapFile): boolean => decoded?.file === file;
// How long a decoding task runs before the page gets the thread back.
const SLICE_MS = 8;
export const amsterdamMapLoaded = (): boolean => !!amsterdamMapFile();

let decoded: { file: AmsterdamMapFile; map: AmsterdamMap } | undefined;

/** The decoded map. Throws in a browser that has not awaited loadAmsterdamMap(). */
export function amsterdamMap(): AmsterdamMap {
  const file = amsterdamMapFile();
  if (!file) throw new Error("The Amsterdam map is still loading: await loadAmsterdamMap() first.");
  if (decoded?.file !== file) decoded = { file, map: decodeAmsterdamMap(file, "kept") };
  return decoded.map;
}

export function boxOf(points: readonly Point2[]): MapBox {
  let l = Infinity, r = -Infinity, n = Infinity, f = -Infinity;
  for (const [x, z] of points) {
    l = Math.min(l, x);
    r = Math.max(r, x);
    n = Math.min(n, z);
    f = Math.max(f, z);
  }
  return [l, r, n, f];
}

const CELL = 24;
// A grid cell's key (the map spans a few hundred cells each way).
const cellKey = (i: number, j: number): number => (i + 4096) * 8192 + j + 4096;

// A station's arched train sheds (Centraal's Zuidkap, Middenkap, Noordkap and IJ hall) come without a height and would
// stand as solid blocks the trains run into. They are glass vaults over the tracks (amsterdam-map-sheds.ts): springing
// from columns 7.5 m up, clear of the trains, their pantographs and the contact wire 5.5 m over the rails, and rising
// a third of their span, as Centraal's do. The backdrop leaves them out; the view draws them in glass.
export const SHED_EAVE = 7.5 / AMSTERDAM_UNIT;
const SHED_RISE = .34, SHED_RISE_MAX = 15 / AMSTERDAM_UNIT;

function liftTrainSheds(buildings: MapBuilding[]): void {
  for (const b of buildings)
    if (b.partOf !== undefined && b.roof === "round" && b.base === 0 && b.use === "works" && buildings[b.partOf]?.use === "station") {
      const { lo, hi } = orientedBox(b.rings[0] ?? []), span = hi[1] - lo[1];
      Object.assign(b, { base: SHED_EAVE, top: SHED_EAVE + Math.min(SHED_RISE * span, SHED_RISE_MAX), shed: true });
    }
}

// Shapes decoded between pauses.
const PACE = 800;

// Maps each item, pausing every PACE items.
function* paced<T, U>(items: Iterable<T>, map: (item: T, index: number) => U): Generator<void, U[], void> {
  const out: U[] = [];
  for (const item of items) {
    out.push(map(item, out.length));
    if (out.length % PACE === 0) yield;
  }
  return out;
}

/** How decoding settles the buildings: by the changes kept beside the map (settling them where it was not worked out
 *  from this map), by settling them here, or not at all (to work out what settling changes). */
export type Settling = "kept" | "here" | "none";

/** A map file decoded at once, settled as `settling` says (scripts/amsterdam-map-settle.ts). */
export function decodeAmsterdamMap(file: AmsterdamMapFile, settling: Settling): AmsterdamMap {
  const steps = decodeInSteps(file, settling);
  for (;;) {
    const next = steps.next();
    if (next.done) return next.value;
  }
}

// The map decoded in steps a few hundred shapes long.
function* decodeInSteps(file: AmsterdamMapFile, settling: Settling = "kept"): Generator<void, AmsterdamMap, void> {
  const name = (index: number | undefined): string | undefined => index === undefined || index < 0 ? undefined : file.names[index];
  const metres = (decimetres: number): number => decimetres / 10 / AMSTERDAM_UNIT;
  const named = new Map<number, string>();
  for (let i = 0; i + 1 < file.buildings.named.length; i += 2) named.set(file.buildings.named[i]!, file.names[file.buildings.named[i + 1]!]!);
  const buildings = yield* paced(eachRingGroup(file.buildings.rings), (rings, index): MapBuilding => {
    const outer = rings[0] ?? [], box = boxOf(outer);
    let x = 0, z = 0;
    for (const p of outer) {
      x += p[0];
      z += p[1];
    }
    const label = named.get(index);
    return {
      index, rings, use: BUILDING_USES[file.buildings.use[index] ?? 0] ?? "house", roof: ROOF_SHAPES[file.buildings.roof[index] ?? 0] ?? "unknown",
      top: metres(file.buildings.height[index] ?? 0), base: metres(file.buildings.base[index] ?? 0), year: file.buildings.year[index] ?? 0,
      ...(label && { name: label }), centre: [x / Math.max(1, outer.length), z / Math.max(1, outer.length)], box,
    };
  });
  for (const index of file.buildings.outline) {
    const outline = buildings[index];
    if (outline) Object.assign(outline, { outline: true, parts: [] });
  }
  for (let i = 0; i + 1 < file.buildings.partOf.length; i += 2) {
    const part = buildings[file.buildings.partOf[i]!], outline = buildings[file.buildings.partOf[i + 1]!];
    if (!part || !outline) continue;
    part.partOf = outline.index;
    outline.parts?.push(part.index);
  }
  liftTrainSheds(buildings);
  const grid = new Map<number, MapBuilding[]>();
  yield* paced(buildings, (building) => {
    const [l, r, n, f] = building.box;
    for (let i = Math.floor(l / CELL); i <= Math.floor(r / CELL); i++)
      for (let j = Math.floor(n / CELL); j <= Math.floor(f / CELL); j++) {
        const key = cellKey(i, j);
        const list = grid.get(key);
        if (list) list.push(building);
        else grid.set(key, [building]);
      }
  });
  // The buildings whose box meets a box, each once (stamped as found).
  const stamps = new Uint32Array(buildings.length);
  let stamp = 0;
  const inBox = ([l, r, n, f]: MapBox): MapBuilding[] => {
    const found: MapBuilding[] = [];
    stamp++;
    for (let i = Math.floor(l / CELL); i <= Math.floor(r / CELL); i++)
      for (let j = Math.floor(n / CELL); j <= Math.floor(f / CELL); j++)
        for (const building of grid.get(cellKey(i, j)) ?? []) {
          const box = building.box;
          if (stamps[building.index] === stamp || box[0] > r || box[1] < l || box[2] > f || box[3] < n) continue;
          stamps[building.index] = stamp;
          found.push(building);
        }
    return found;
  };
  if (settling === "here" || (settling === "kept" && !applySettled(buildings, keptSettlement, file.buildings.rings.length)))
    yield* settleBuildings(buildings, inBox);
  // Nothing finds a hidden building by where it stands.
  for (const [key, list] of grid) grid.set(key, list.filter((building) => !building.hidden));
  const water = yield* paced(eachRingGroup(file.water.rings), (rings) => rings);
  const cover = yield* paced(eachRingGroup(file.cover.rings), (rings, i): MapCover => ({ kind: COVER_KINDS[file.cover.kind[i] ?? 0] ?? "square",
    ...(name(file.cover.name[i]) && { name: name(file.cover.name[i])! }), rings, box: boxOf(rings[0] ?? []) }));
  const ways = yield* paced(eachRun(file.ways.points), (points, i): MapWay => ({ kind: WAY_KINDS[file.ways.kind[i] ?? 0] ?? "footway",
    flags: file.ways.flags[i] ?? 0, layer: file.ways.layer[i] ?? 0, ...(name(file.ways.name[i]) && { name: name(file.ways.name[i])! }),
    ...(file.ways.width[i] && { width: metres(file.ways.width[i]!) }), ...(file.ways.lanes[i] && { lanes: file.ways.lanes[i] }), points }));
  yield;
  const runs = decodeRuns;
  return {
    attribution: file.attribution,
    bounds: [file.bounds[0] ?? 0, file.bounds[1] ?? 0, file.bounds[2] ?? 0, file.bounds[3] ?? 0],
    outline: runs(file.outline)[0] ?? [],
    buildings,
    water,
    cover,
    ways,
    rails: runs(file.rails.points).map((points, i) => ({ kind: RAIL_KINDS[file.rails.kind[i] ?? 0] ?? "rail", flags: file.rails.flags[i] ?? 0, points })),
    canals: runs(file.canals.points).map((points, i) => ({ ...(name(file.canals.name[i]) && { name: name(file.canals.name[i])! }), points })),
    trees: runs(file.trees)[0] ?? [],
    stops: runs(file.stops.points).map((points, i) => ({ kind: STOP_KINDS[file.stops.kind[i] ?? 0] ?? "bus", name: name(file.stops.name[i]) ?? "",
      at: points[0] ?? [0, 0] })),
    furniture: (runs(file.furniture.points)[0] ?? []).map((at, i) => ({ kind: FURNITURE_KINDS[file.furniture.kind[i] ?? 0] ?? "lamp", at })),
    barriers: runs(file.barriers.points).map((points, i) => ({ kind: BARRIER_KINDS[file.barriers.kind[i] ?? 0] ?? "fence", points })),
    buildingsNear: (x, z, reach = 0) => inBox([x - reach, x + reach, z - reach, z + reach]),
  };
}
