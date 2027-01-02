// A real city's baked map, decoded once into shapes in scene units. Browsers fetch each city's file as a lazy chunk:
// await loadCityMap(id) before laying out a world on it; in Node it is there at once.
import { decodeSteps } from "../../../core/index.ts";
import { loadLandmarkBuilders } from "#load-city-landmarks";
import { cityMapPatches, loadCityMapPatches } from "#city-map-patches";
import { cityMapFiles, cityMapFilesSynchronous, loadCityMapFiles, releaseCityMapFiles } from "#city-maps";
import {
  CITY_UNIT, BARRIER_KINDS, BUILDING_STATUSES, BUILDING_USES, COVER_KINDS, FURNITURE_KINDS, type BarrierKind, type FurnitureKind, RAIL_KINDS, ROOF_SHAPES, STOP_KINDS, WAY_KINDS, decodeHorizon, decodeRuns, treeCodes,
  eachRingGroup, eachRun,
  type BridgeSpan, type CityHorizonFeaturesFile, type CityMapFile, type CoverKind, type RailKind, type StopKind, type WayKind,
} from "./city-map-format.ts";
import type { MapBox, MapBuilding, MapRings } from "./city-map-buildings.ts";
import { boxOf } from "./city-map-plane.ts";
import { ringsOffWater } from "./city-map-squares.ts";
import { settleBuildings } from "./city-map-settle.ts";
import { applySettled, type CityMapFiles, type SettledMap } from "./city-map-settled.ts";
import { paced } from "./city-map-steps.ts";
import { seatMapBuildings } from "./city-map-seat-buildings.ts";
import { measureBuildings } from "./city-map-measured.ts";
import { inFootprint, orientedBox, ringArea } from "../../../shared/layout/index.ts";
import { findCityById } from "./city-registry.ts";
import { createTerrainField, type TerrainPlateauSpec } from "./city-map-terrain.ts";
import type { Point2 } from "./street-path-types.ts";
import { TREE_KINDS, type TreeKind } from "./city-tree-species.ts";
import { decodeOpeningRoofs, openingRoofFootprints, type OpeningRoofFootprints } from "./city-map-opening-roofs.ts";
import { joinOpeningDetails, openingDetailParts, type CityDetailMode, type OpeningCityDetail } from "./city-opening-details.ts";
import { fittedRoof } from "./city-map-fitted-roof.ts";
import { readRoofModel, type CityRoofsFile } from "./city-map-roof-model.ts";
import { decodeYardsInSteps, type CityYards, type CityYardsFile } from "./city-map-yards.ts";
import { patchPompeiiHinterlandTrees } from "./pompeii-hinterland.ts";

export { boxOf };
export type { MapBox, MapBuilding, MapRings } from "./city-map-buildings.ts";
export interface MapCover { kind: CoverKind; name?: string; rings: MapRings; box: MapBox }
// A mapped way; width (units, 0 when unmapped) and lanes (0 when unmapped) where the map gives them.
export interface MapWay { bridge?: BridgeSpan; piers?: Point2[][]; kind: WayKind; flags: number; layer: number; name?: string; width?: number; lanes?: number; points: Point2[] }
/** `from` is the first place of a rack moved after the bake: it keeps the look it had there, and the oldest saves their rack. */
export interface MapFurniture { kind: FurnitureKind; at: Point2; from?: Point2 }
export interface MapBarrier { kind: BarrierKind; points: Point2[] }
export interface MapRail { kind: RailKind; flags: number; points: Point2[] }
export interface MapCanal { name?: string; points: Point2[] }
export interface MapStop { kind: StopKind; name: string; at: Point2 }
export interface MapHorizon {
  readonly bounds: MapBox;
  readonly cols: number;
  readonly rows: number;
  readonly heights: Float32Array;
  readonly biomes: Uint8Array;
  readonly river?: readonly Point2[];
  readonly features?: CityHorizonFeaturesFile;
}
export interface CityMap {
  // The city it maps.
  city: string;
  attribution: string;
  bounds: MapBox;
  /** The box the city covered before a district was added past it (the sky and weather keep to it). */
  core?: MapBox;
  /** The box before the last district was added (areas tagged `outer` belong only to a map that reaches past it). */
  inner?: MapBox;
  /** Named district stages baked into this map (areas tagged `stage` belong only to a map whose `districts` includes it). */
  districts?: readonly string[];
  outline: Point2[];
  buildings: MapBuilding[];
  water: MapRings[];
  cover: MapCover[];
  ways: MapWay[];
  rails: MapRail[];
  canals: MapCanal[];
  trees: Point2[];
  // Each tree's kind and height in metres (0 unknown) from the city's tree register, in the order of `trees`, when
  // its map was baked with one (scripts/city-map-bake-trees.ts).
  treeKinds?: readonly TreeKind[];
  treeHeights?: readonly number[];
  stops: MapStop[];
  furniture: MapFurniture[];
  barriers: MapBarrier[];
  // The buildings whose box holds a point.
  buildingsNear(x: number, z: number, reach?: number): MapBuilding[];
  // Optional terrain height offset in scene units above GROUND_Y at (x, z); always 0 on flat maps.
  hasTerrain: boolean;
  maxGroundOffset: number;
  groundOffset(x: number, z: number): number;
  groundNormal(x: number, z: number): readonly [number, number, number];
  terrainPlateaus: readonly TerrainPlateauSpec[];
  horizon?: MapHorizon;
  yards?: CityYards;
}

// Loads a city's map, then decodes it a few milliseconds a task, so none is a long task and laying out finds it
// decoded. Callers share one decoding: a page or worker that asks twice (the preview and the layout, the layout and
// the session) decodes once.
export function loadCityMap(id: string, prioritizeGround = false, mode?: CityDetailMode): Promise<void> {
  if (decoded.has(id) && decoded.get(id)?.file === cityMapFiles(id)?.map) return Promise.resolve();
  let pending = decoding.get(id);
  if (!pending) {
    pending = decodeSliced(id, prioritizeGround, mode).finally(() => { decoding.delete(id); });
    decoding.set(id, pending);
  }
  return pending;
}
const decoding = new Map<string, Promise<void>>();

async function decodeSliced(id: string, prioritizeGround: boolean, mode?: CityDetailMode): Promise<void> {
  const city = findCityById(id);
  const owners = [id, ...Object.values(city?.definition.landmarks ?? {}).map((builder) => builder.split("/")[0]!)];
  await Promise.all([loadCityMapFiles(id, prioritizeGround, mode), loadLandmarkBuilders(owners), loadCityMapPatches(id)]);
  const files = cityMapFiles(id);
  if (!files) return;
  const map = await decodeCityMapSliced(id, files, () => decoded.get(id)?.file === files.map);
  if (map) decoded.set(id, { file: files.map, map });
}

/** Some baked files of a city decoded a few milliseconds a task on a browser's main thread (at once in a worker or Node),
 *  or undefined when `done` says another decoding got there first. */
export async function decodeCityMapSliced(id: string, files: CityMapFiles, done: () => boolean = () => false): Promise<CityMap | undefined> {
  await loadCityMapPatches(id);
  return decodeSteps(decodeInSteps(id, files.map, "kept", files.settled, files.roofs, files.yards, undefined, !!files.openingDetail), done);
}
export const cityMapLoaded = (id: string): boolean => {
  const files = cityMapFiles(id);
  return !!files && (decoded.get(id)?.file === files.map || (cityMapFilesSynchronous && !decoding.has(id)));
};

const decoded = new Map<string, { file: CityMapFile; map: CityMap }>();
const roofFootprints = new WeakMap<CityMap, OpeningRoofFootprints>();

/** A city's decoded map. Throws in a browser that has not awaited loadCityMap(id). */
export function cityMap(id: string): CityMap {
  const files = cityMapFiles(id);
  if (!files) throw new Error("The map of " + id + " is still loading: await loadCityMap(\"" + id + "\") first.");
  let known = decoded.get(id);
  if (known?.file !== files.map) decoded.set(id, known = { file: files.map, map: decodeCityMap(id, files, "kept") });
  return known.map;
}

/** The renderer can extend a partial opening map without changing the map the running layout uses. */
export function openingRenderDetails(map: CityMap) {
  const files = cityMapFiles(map.city), stream = files?.openingDetail;
  if (!files || !stream || decoded.get(map.city)?.map !== map) return;
  const footprints = roofFootprints.get(map);
  const roofs = (file: CityRoofsFile, signal: AbortSignal) =>
    footprints ? decodeOpeningRoofs(file, map.buildings, footprints, signal) : Promise.resolve([]);
  return { stream, roofs, async decode(additional: readonly OpeningCityDetail[], signal: AbortSignal): Promise<CityMap | undefined> {
    const details = joinOpeningDetails(stream.first, additional);
    const next = await decodeCityMapSliced(map.city, { ...files, ...details }, () => signal.aborted);
    if (next && additional.length === openingDetailParts.length - 1) {
      // The completed details also serve first-person tests and place tools. Keep their existing layout's map identity.
      await decodeSteps((function* (): Generator<void> {
        yield* paced(map.buildings, (building, i) => {
          const roof = next.buildings[i]?.roofModel;
          if (!building.roofModel && roof) building.roofModel = roof;
        });
      })(), () => signal.aborted);
      if (!signal.aborted) {
        map.attribution = next.attribution;
        Object.defineProperty(map, "yards", { value: next.yards, configurable: true });
        Object.assign(files, details);
        delete files.openingDetail;
      }
    }
    return next;
  } };
}

const CELL = 24;
// A grid cell's key (the map spans a few hundred cells each way).
const cellKey = (i: number, j: number): number => (i + 4096) * 8192 + j + 4096;

// A station's arched train sheds (Centraal's Zuidkap, Middenkap, Noordkap and IJ hall) come without a height and would
// stand as solid blocks the trains run into. They are glass vaults over the tracks (city-map-sheds.ts): springing
// from columns 7.5 m up, clear of the trains, their pantographs and the contact wire 5.5 m over the rails, and rising
// a third of their span, as Centraal's do. The backdrop leaves them out; the view draws them in glass.
export const SHED_EAVE = 7.5 / CITY_UNIT;
const SHED_RISE = .34, SHED_RISE_MAX = 15 / CITY_UNIT;

function liftTrainSheds(buildings: MapBuilding[]): void {
  for (const b of buildings) {
    if (b.partOf === undefined || b.use !== "works" || buildings[b.partOf]?.use !== "station") continue;
    if (b.roof === "round" && b.base === 0) {
      const { lo, hi } = orientedBox(b.rings[0] ?? []), span = hi[1] - lo[1];
      Object.assign(b, { base: SHED_EAVE, top: SHED_EAVE + Math.min(SHED_RISE * span, SHED_RISE_MAX), shed: true });
    } else if (b.base >= 3 && ringArea(b.rings[0] ?? []) > 500) {
      const { lo, hi } = orientedBox(b.rings[0] ?? []), span = hi[1] - lo[1];
      const eave = Math.max(SHED_EAVE, b.base), crown = Math.max(b.top, eave + Math.min(SHED_RISE * span, SHED_RISE_MAX));
      Object.assign(b, { base: eave, top: crown, shed: true });
    }
  }
}

// Large open platform canopies mapped as floating roofs (`building=roof`, `use=works`, thin elevated slab) over
// railway platforms (such as Tokyo Station's platform sheds) become translucent station sheds above the contact wire.
export function liftPlatformCanopies(buildings: MapBuilding[], cover: readonly MapCover[]): void {
  const platforms = cover.filter((c) => c.kind === "platform");
  if (!platforms.length) return;
  for (const b of buildings) {
    if (b.outline || b.hidden || b.shed || b.use !== "works" || b.base <= 0 || b.top - b.base > 0.6) continue;
    const outer = b.rings[0] ?? [];
    if (ringArea(outer) <= 200) continue;
    const over = platforms.some((p) =>
      b.box[0] <= p.box[1] && b.box[1] >= p.box[0] && b.box[2] <= p.box[3] && b.box[3] >= p.box[2]
      && (inFootprint(b.centre, p.rings) || inFootprint([(p.box[0] + p.box[1]) / 2, (p.box[2] + p.box[3]) / 2], b.rings)));
    if (!over) continue;
    const { lo, hi } = orientedBox(outer), span = hi[1] - lo[1];
    Object.assign(b, { base: SHED_EAVE, top: SHED_EAVE + Math.min(SHED_RISE * 0.28 * span, SHED_RISE_MAX), shed: true });
  }
}
/** How decoding settles the buildings: by the changes kept beside the map (settling them where it was not worked out
 *  from this map), by settling them here, or not at all (to work out what settling changes). */
export type Settling = "kept" | "here" | "none";

// The real roofs the bake gave buildings, read in each one's frame as baked (before any settling).
function* readRoofs(roofs: CityRoofsFile, buildings: readonly MapBuilding[]): Generator<void> {
  let index = 0, at = 0, count = 0;
  for (const step of roofs.buildings) {
    index += step;
    const building = buildings[index];
    if (!building) return;
    const [model, next] = readRoofModel(roofs.data, at, orientedBox(building.rings[0] ?? []));
    [building.roofModel, at] = [fittedRoof(model, building), next];
    if (++count % 128 === 0) yield;
  }
}

/** A city's map decoded at once, settled as `settling` says (scripts/city-map-settle.ts). */
export function decodeCityMap(id: string, files: CityMapFiles, settling: Settling, onBeforeSettle?: (buildings: readonly MapBuilding[]) => void): CityMap {
  const steps = decodeInSteps(id, files.map, settling, files.settled, files.roofs, files.yards, onBeforeSettle, !!files.openingDetail);
  for (;;) {
    const next = steps.next();
    if (next.done) return next.value;
  }
}

// The map decoded in steps a few hundred shapes long.
function* decodeInSteps(id: string, rawFile: CityMapFile, settling: Settling, kept: SettledMap, roofs?: CityRoofsFile, yards?: CityYardsFile, onBeforeSettle?: (buildings: readonly MapBuilding[]) => void, replaceableYards = false): Generator<void, CityMap, void> {
  const patches = cityMapPatches(id);
  const file = patches?.file?.(rawFile) ?? rawFile;
  const name = (index: number | undefined): string | undefined => index === undefined || index < 0 ? undefined : file.names[index];
  const metres = (decimetres: number): number => decimetres / 10 / CITY_UNIT;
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
    const statusIdx = file.buildings.status?.[index] ?? -1;
    const status = statusIdx >= 0 ? BUILDING_STATUSES[statusIdx] : undefined;
    return {
      index, rings, use: BUILDING_USES[file.buildings.use[index] ?? 0] ?? "house", roof: ROOF_SHAPES[file.buildings.roof[index] ?? 0] ?? "unknown",
      top: metres(file.buildings.height[index] ?? 0), base: metres(file.buildings.base[index] ?? 0), year: file.buildings.year[index] ?? 0,
      ...(label && { name: label }), ...(status && { status }), centre: [x / Math.max(1, outer.length), z / Math.max(1, outer.length)], box,
    };
  });
  const openingFootprints = replaceableYards && !file.buildings.measured
    ? openingRoofFootprints(buildings, kept, file.buildings.rings.length) : undefined;
  if (roofs) yield* readRoofs(roofs, buildings);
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
  const cityMeta = findCityById(id);
  onBeforeSettle?.(buildings);
  if (settling === "here" || (settling === "kept" && !applySettled(buildings, kept, file.buildings.rings.length))) {
    const landmarks = cityMeta?.definition.map.pages ? new Set(cityMeta.areas.filter(area =>
      area.role === "landmark" && cityMeta.definition.landmarks[area.id]).map(area => area.name)) : undefined;
    yield* settleBuildings(buildings, inBox, landmarks);
  }
  for (const i of file.bridges?.hidden ?? []) buildings[i]!.hidden = true;
  if (file.buildings.measured) measureBuildings(buildings, file.buildings.measured);
  // Nothing finds a hidden building by where it stands.
  for (const [key, list] of grid) grid.set(key, list.filter((building) => !building.hidden));
  const water = yield* paced(eachRingGroup(file.water.rings), (rings) => rings);
  const banks = water.map((rings) => ({ rings, box: boxOf(rings[0] ?? []) }));
  yield; // Start the heavier square cuts in a fresh step.
  const cover = (yield* paced(eachRingGroup(file.cover.rings), (rings, i): MapCover[] => {
    const kind = COVER_KINDS[file.cover.kind[i] ?? 0] ?? "square", label = name(file.cover.name[i]);
    return (kind === "square" ? ringsOffWater(rings, banks) : [rings]).map((piece) => ({ kind, ...(label && { name: label }), rings: piece, box: boxOf(piece[0] ?? []) }));
  }, 8)).flat();
  patches?.cover?.(cover);
  liftPlatformCanopies(buildings, cover);
  const ways = yield* paced(eachRun(file.ways.points), (points, i): MapWay => ({ kind: WAY_KINDS[file.ways.kind[i] ?? 0] ?? "footway",
    flags: file.ways.flags[i] ?? 0, layer: file.ways.layer[i] ?? 0, ...(name(file.ways.name[i]) && { name: name(file.ways.name[i])! }),
    ...(file.ways.width[i] && { width: metres(file.ways.width[i]!) }), ...(file.ways.lanes[i] && { lanes: file.ways.lanes[i] }), points }));
  yield;
  if (file.bridges) {
    for (const [i, span] of Object.entries(file.bridges.ways)) ways[Number(i)]!.bridge = span;
    for (const [i, piers] of Object.entries(file.bridges.piers)) ways[Number(i)]!.piers = decodeRuns(piers);
  }
  const runs = decodeRuns;
  const bounds: MapBox = [file.bounds[0] ?? 0, file.bounds[1] ?? 0, file.bounds[2] ?? 0, file.bounds[3] ?? 0];
  const plateaus: TerrainPlateauSpec[] = (cityMeta?.definition.terrain?.plateaus ?? []).map((p) => {
    const ring = p.ring.map((ll) => cityMeta!.projection.point(ll));
    return {
      ring,
      box: boxOf(ring),
      elevation: p.elevationM / CITY_UNIT,
      cliffWidth: (p.cliffWidthM ?? 6) / CITY_UNIT,
      ...(p.profile && { profile: p.profile }),
    };
  });
  const terrain = createTerrainField(bounds, file.terrain, plateaus);
  if (terrain.hasTerrain) yield* seatMapBuildings(buildings, terrain);
  const from = new Map<number, Point2>(), moved = file.furniture.from ?? [];
  for (let i = 0; i + 2 < moved.length; i += 3) from.set(moved[i]!, [moved[i + 1]!, moved[i + 2]!]);
  const map = {
    city: id,
    attribution: roofs ? file.attribution + "; " + roofs.attribution : file.attribution,
    bounds,
    ...(file.core && { core: [file.core[0] ?? 0, file.core[1] ?? 0, file.core[2] ?? 0, file.core[3] ?? 0] as MapBox }),
    ...(file.inner && { inner: [file.inner[0] ?? 0, file.inner[1] ?? 0, file.inner[2] ?? 0, file.inner[3] ?? 0] as MapBox }),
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
    furniture: (runs(file.furniture.points)[0] ?? []).map((at, i) => ({ kind: FURNITURE_KINDS[file.furniture.kind[i] ?? 0] ?? "lamp", at, ...(from.has(i) && { from: from.get(i)! }) })),
    barriers: runs(file.barriers.points).map((points, i) => ({ kind: BARRIER_KINDS[file.barriers.kind[i] ?? 0] ?? "fence", points })),
    buildingsNear: (x: number, z: number, reach = 0) => inBox([x - reach, x + reach, z - reach, z + reach]),
  };
  const horizon: MapHorizon | undefined = file.horizon ? {
    bounds: [file.horizon.bounds[0] ?? 0, file.horizon.bounds[1] ?? 0, file.horizon.bounds[2] ?? 0, file.horizon.bounds[3] ?? 0],
    cols: file.horizon.cols, rows: file.horizon.rows, ...decodeHorizon(file.horizon),
    ...(file.horizon.river && { river: runs(file.horizon.river)[0] ?? [] }),
    ...(file.horizon.features && { features: file.horizon.features }),
  } : undefined;
  const decodedYards = yards ? yield* decodeYardsInSteps(yards) : undefined;
  Object.defineProperties(map, {
    hasTerrain: { value: terrain.hasTerrain, enumerable: false },
    maxGroundOffset: { value: terrain.maxOffset, enumerable: false },
    groundOffset: { value: terrain.offsetAt, enumerable: false },
    groundNormal: { value: terrain.normalAt, enumerable: false },
    terrainPlateaus: { value: terrain.plateaus, enumerable: false },
    ...(horizon && { horizon: { value: horizon, enumerable: false } }),
    ...(decodedYards && { yards: { value: decodedYards, enumerable: false, configurable: replaceableYards } }),
    ...(file.districts?.length && { districts: { value: file.districts, enumerable: false } }),
    ...(file.treeSpecies && treeColumns(file.treeSpecies)),
  });
  if (openingFootprints) roofFootprints.set(map as CityMap, openingFootprints);
  if (id === "pompeii") patchPompeiiHinterlandTrees(map as CityMap);
  return map as CityMap;
}

export const releaseCityMaps = (keepId?: string): void => { for (const k of [...decoded.keys()]) if (k !== keepId) decoded.delete(k); releaseCityMapFiles(keepId); };
/** A baked map's tree kinds by name (an unknown name is an unknown tree) and heights. */
function treeColumns({ names, kind, height }: NonNullable<CityMapFile["treeSpecies"]>): PropertyDescriptorMap {
  const known = names.map((name): TreeKind => TREE_KINDS.find((k) => k === name) ?? "unknown");
  return { treeKinds: { value: treeCodes(kind).map((k) => known[k] ?? "unknown"), enumerable: false }, treeHeights: { value: treeCodes(height), enumerable: false } };
}
