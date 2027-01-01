// The baked map of a real city (docs/cities.md), read once from OpenStreetMap by scripts/city-map-bake.ts and
// shipped as packages/registry/cities/<id>/map.json. The app never asks OpenStreetMap for anything. Coordinates are
// scene units (CITY_UNIT metres each): x east, z south, origin at the city's `map.origin`, quantised to tenths and
// delta-coded per shape. Data © OpenStreetMap contributors, ODbL.
import { CITY_UNIT, MAP_QUANTUM } from "@noopolis/model";

export { CITY_UNIT, MAP_QUANTUM };
export const CITY_MAP_VERSION = 2;
export const MAP_ATTRIBUTION = "Map data © OpenStreetMap contributors (ODbL)";

// What a building is used for, which picks its look. Order is the file format.
export const BUILDING_USES = ["house", "shop", "church", "civic", "works", "houseboat", "station", "ruin"] as const;
export type BuildingUse = typeof BUILDING_USES[number];
export const BUILDING_STATUSES = ["excavated", "attested_fur", "reconstructed", "guessed"] as const;
export type BuildingStatus = typeof BUILDING_STATUSES[number];
export const ROOF_SHAPES = ["unknown", "flat", "gabled", "hipped", "pyramidal", "skillion", "dome", "mansard", "gambrel", "round"] as const;
export type RoofShape = typeof ROOF_SHAPES[number];
// Land that is not water and not a building. Order is the file format and the draw order (later on top).
export const COVER_KINDS = ["square", "parking", "grass", "garden", "trees", "flowerbed", "playground", "pitch",
  "platform", "pier", "bridge", "construction"] as const;
export type CoverKind = typeof COVER_KINDS[number];
// Ways people walk, ride and drive. Order is the file format.
export const WAY_KINDS = ["main", "street", "service", "pedestrian", "footway", "steps", "cycleway", "busway"] as const;
export type WayKind = typeof WAY_KINDS[number];
export const RAIL_KINDS = ["rail", "tram", "metro"] as const;
export type RailKind = typeof RAIL_KINDS[number];
export const STOP_KINDS = ["station", "tram", "bus", "ferry", "metro"] as const;
export type StopKind = typeof STOP_KINDS[number];

// Street furniture points and the lines that bound land (fences, walls, kerbs). Order is the file format.
export const FURNITURE_KINDS = ["lamp", "bench", "bollard", "bike-rack", "bin", "crossing", "signals"] as const;
export type FurnitureKind = typeof FURNITURE_KINDS[number];
export const BARRIER_KINDS = ["fence", "wall", "kerb", "railing"] as const;
export type BarrierKind = typeof BARRIER_KINDS[number];

// Bit flags of a way or rail line. A way's sidewalks are mapped as tags on the street (left, right).
export const WAY_BRIDGE = 1, WAY_TUNNEL = 2, WAY_ONEWAY = 4, WAY_AREA = 8, WAY_PASSAGE = 16, WAY_SIDING = 32,
  WAY_SIDEWALK_LEFT = 64, WAY_SIDEWALK_RIGHT = 128, WAY_CYCLE_LANE = 256;

// Sparse bridge data by baked way index. Pier rings use the same encoding as ways.
export interface BridgeSpan {
  surface?: string; overhead?: "single" | "double"; structure?: string; movable?: string; name?: string;
  // Width from the deck polygon in scene units, where the way has no explicit measurement.
  width?: number; festoon?: true;
  // Portal placement across the whole bridge, including any sidewalk beside a mapped bike lane.
  edges?: number[]; paint?: "iron" | "yellow" | "split"; bowstring?: true;
}
export interface BridgeData { ways: Record<number, BridgeSpan>; hidden: number[]; piers: Record<number, number[]> }

/** The file. Every coordinate list is a delta-coded run of quantised x, z pairs; `rings` lists hold one run per
 *  ring with its point count first. */
export interface CityMapFile {
  bridges?: BridgeData;
  version: number;
  attribution: string;
  unit: number;
  origin: readonly number[];
  // The clipped area, one ring, and its box [left, right, near, far].
  outline: number[];
  bounds: number[];
  // The box the city covered before a district was added past it: the sky and weather keep to it.
  core?: number[];
  // The box the city covered before its last district was added past it: that district's areas are left out of a map that stops there.
  inner?: number[];
  // Optional named district stages baked into this map (omitted when hidden so older maps stay byte-identical).
  districts?: string[];
  names: string[];
  buildings: {
    // Per building: ring count, then each ring (outer first) as count, x0, z0, dx, dz...
    rings: number[];
    use: number[];
    roof: number[];
    // Decimetres above the ground: roof top and the underside (a building over a passage starts above it).
    height: number[];
    base: number[];
    // Surveyed roof tops, eaves (0 for a flat roof) and shapes, where a city model has them (0: as mapped). They go on
    // after settling, so a survey never changes which buildings stand or what they are numbered.
    measured?: { height: number[]; eave: number[]; roof: number[] };
    year: number[];
    // [building, name] pairs for the named ones (churches, the station, the palace).
    named: number[];
    // Outlines drawn by their parts instead of themselves, and [part, outline] pairs.
    outline: number[];
    partOf: number[];
    // Optional provenance status per building: index into BUILDING_STATUSES (-1 when unlabelled/filler).
    status?: number[];
  };
  water: { rings: number[] };
  cover: { kind: number[]; name: number[]; rings: number[] };
  // Canal and river centre lines, the boats' fairways.
  canals: { name: number[]; points: number[] };
  // Width in decimetres of the mapped carriageway (0 when unmapped) and lanes (0 when unmapped).
  ways: { kind: number[]; flags: number[]; layer: number[]; name: number[]; width: number[]; lanes: number[]; points: number[] };
  rails: { kind: number[]; flags: number[]; points: number[] };
  // Quantised x, z per tree, delta-coded as one run.
  trees: number[];
  // From the city's open tree register (scripts/city-map-bake-trees.ts), one character per tree in the order of `trees`:
  // its kind, an index into `names` (city-tree-species.ts TREE_KINDS), and its height in whole metres (0 when unknown),
  // each written as one character (treeCode, treeCodes).
  treeSpecies?: { names: string[]; kind: string; height: string };
  stops: { kind: number[]; name: number[]; points: number[] };
  // Quantised x, z per item, one run.
  // `looks` names the racks moved after the bake: index, then the look they keep (furnitureLook), for each.
  furniture: { kind: number[]; points: number[]; looks?: number[] };
  barriers: { kind: number[]; points: number[] };
  // Optional DEM elevation grid covering `bounds` [left, right, near, far]: row-major (z near->far, x left->right)
  // delta-coded decimetres above the city's base datum. Omitted on flat cities.
  terrain?: { cols: number; rows: number; heights: number[] };
  // Optional far regional horizon heightfield beyond `bounds` (distant mountains, river plain, ancient coastline):
  // row-major (z near->far, x left->right) delta-coded metres above datum and RLE-encoded biome tags.
  horizon?: CityHorizonFile;
}

export interface CityHorizonFeaturesFile {
  // Extra-mural road polylines: [widthDm, x0, z0, x1, z1, ...] in scene units (tenths for width, rounded ints for coords).
  roads: number[][];
  // Agricultural field parcels: flat 6-tuples [cx, cz, w, d, yawCentiRad, cropKind] (0=vineyard, 1=orchard, 2=grain, 3=olive).
  parcels: number[];
  // Far 3D items: flat 7-tuples [x, z, wDm, dDm, hDm, yawCentiRad, kind]
  // (0=villa, 1=peristyle, 2=tomb, 3=port/horrea, 4=barge, 5=vine-row, 6=olive-tree, 7=cypress).
  items: number[];
}

export interface CityHorizonFile {
  bounds: readonly number[];
  cols: number;
  rows: number;
  // Delta-coded elevation in metres above city datum (GROUND_Y = 0 m).
  heights: number[];
  // RLE pairs [value, count, ...]: 0=plain, 1=sea, 2=river, 3=foothill/vineyard, 4=forest/scrub, 5=rock/ash, 6=cliff.
  biomes: number[];
  // Surveyed or reconstructed river polygon, one encoded run, draped over the regional heightfield.
  river?: number[];
  // Optional rural/suburban countryside features (roads, centuriated parcels, villas, tombs, port, orchards).
  features?: CityHorizonFeaturesFile;
}

/** Delta-codes row-major elevation heights (decimetres above datum) into a compact terrain payload. */
export function encodeTerrain(cols: number, rows: number, decimetres: readonly number[]): { cols: number; rows: number; heights: number[] } {
  const heights: number[] = [];
  let prev = 0;
  for (let i = 0; i < cols * rows; i++) {
    const q = Math.round(decimetres[i] ?? 0);
    heights.push(q - prev);
    prev = q;
  }
  return { cols, rows, heights };
}

/** Decodes a terrain payload's delta-coded decimetres into heights in scene units. */
export function decodeTerrain(terrain: { cols: number; rows: number; heights: readonly number[] }): Float32Array {
  const count = Math.max(0, terrain.cols * terrain.rows);
  const out = new Float32Array(count);
  let dm = 0;
  const scale = 1 / (10 * CITY_UNIT);
  for (let i = 0; i < count; i++) {
    dm += terrain.heights[i] ?? 0;
    out[i] = dm * scale;
  }
  return out;
}

/** Encodes a far-horizon height grid (metres above city datum) and biome tags into a compact file payload. */
export function encodeHorizon(
  bounds: readonly [number, number, number, number],
  cols: number,
  rows: number,
  metres: readonly number[],
  biomes: readonly number[],
): CityHorizonFile {
  const heights: number[] = [];
  let prev = 0;
  for (let i = 0; i < cols * rows; i++) {
    const q = Math.round(metres[i] ?? 0);
    heights.push(q - prev);
    prev = q;
  }
  const rle: number[] = [];
  for (let i = 0; i < biomes.length;) {
    const v = biomes[i] ?? 0;
    let n = 1;
    while (i + n < biomes.length && biomes[i + n] === v) n++;
    rle.push(v, n);
    i += n;
  }
  return { bounds, cols, rows, heights, biomes: rle };
}

/** Decodes a far-horizon payload into scene-unit heights (offset above GROUND_Y) and flat biome tags. */
export function decodeHorizon(file: CityHorizonFile): { heights: Float32Array; biomes: Uint8Array } {
  const count = Math.max(0, file.cols * file.rows);
  const heights = new Float32Array(count);
  let m = 0;
  const scale = 1 / CITY_UNIT;
  for (let i = 0; i < count; i++) {
    m += file.heights[i] ?? 0;
    heights[i] = m * scale;
  }
  const biomes = new Uint8Array(count);
  let at = 0;
  for (let i = 0; i + 1 < file.biomes.length && at < count; i += 2) {
    const v = file.biomes[i] ?? 0, n = file.biomes[i + 1] ?? 0;
    const end = Math.min(count, at + n);
    biomes.fill(v, at, end);
    at = end;
  }
  return { heights, biomes };
}

/** Delta-codes points (in units) into quantised integers, appending to `out`. */
// The first character of a tree column (treeSpecies): numbers up to 40 stay plain ASCII digits and letters.
const TREE_CODE = 48;
/** A tree column written one character per number. */
export const treeCode = (values: readonly number[]): string => String.fromCharCode(...values.map((v) => TREE_CODE + v));
/** A tree column read back. */
export const treeCodes = (column: string): number[] => Array.from(column, (c) => c.charCodeAt(0) - TREE_CODE);

export function encodeRun(points: readonly (readonly [number, number])[], out: number[]): void {
  let px = 0, pz = 0;
  out.push(points.length);
  for (const [x, z] of points) {
    const qx = Math.round(x * MAP_QUANTUM), qz = Math.round(z * MAP_QUANTUM);
    out.push(qx - px, qz - pz);
    px = qx;
    pz = qz;
  }
}

/** Reads the runs `encodeRun` wrote, one point list each. */
export function decodeRuns(data: readonly number[]): [number, number][][] {
  return [...eachRun(data)];
}

/** The runs one at a time, for a reader that pauses between them. */
export function* eachRun(data: readonly number[]): Generator<[number, number][], void, void> {
  for (let i = 0; i < data.length;) {
    const [run, next] = readRun(data, i);
    yield run;
    i = next;
  }
}

/** Reads ring groups: a ring count, then that many runs. */
export function decodeRingGroups(data: readonly number[]): [number, number][][][] {
  return [...eachRingGroup(data)];
}

/** The ring groups one at a time. */
export function* eachRingGroup(data: readonly number[]): Generator<[number, number][][], void, void> {
  for (let i = 0; i < data.length;) {
    const rings = data[i++] ?? 0, group: [number, number][][] = [];
    for (let r = 0; r < rings; r++) {
      const [run, next] = readRun(data, i);
      group.push(run);
      i = next;
    }
    yield group;
  }
}

// The run starting at `at` and where the next starts.
function readRun(data: readonly number[], at: number): [run: [number, number][], next: number] {
  const count = data[at] ?? 0, run: [number, number][] = [];
  let x = 0, z = 0, i = at + 1;
  for (let j = 0; j < count; j++) {
    x += data[i++] ?? 0;
    z += data[i++] ?? 0;
    run.push([x / MAP_QUANTUM, z / MAP_QUANTUM]);
  }
  return [run, i];
}
