// The baked map of Amsterdam's old centre (Centraal Station to the Plantage, inside the Singelgracht), read once
// from OpenStreetMap by scripts/amsterdam-map-bake.ts and shipped as amsterdam-map.json. The app never asks
// OpenStreetMap for anything. Coordinates are scene units (AMSTERDAM_UNIT metres each): x east, z south, origin at
// the Dam, quantised to tenths and delta-coded per shape. Data © OpenStreetMap contributors, ODbL.

export const AMSTERDAM_MAP_VERSION = 2;
// Metres per scene unit: a canal-house lot of 6 to 8 metres is 2.5 to 3.3 units, as in every street world.
export const AMSTERDAM_UNIT = 2.4;
// The Dam, the origin of the scene.
export const AMSTERDAM_ORIGIN: readonly [lat: number, lon: number] = [52.37310, 4.89290];
export const MAP_QUANTUM = 10;
export const AMSTERDAM_ATTRIBUTION = "Map data © OpenStreetMap contributors (ODbL)";

const metresPerLat = 111_132.954 - 559.822 * Math.cos(2 * AMSTERDAM_ORIGIN[0] * Math.PI / 180);
const metresPerLon = 111_412.84 * Math.cos(AMSTERDAM_ORIGIN[0] * Math.PI / 180);

/** A latitude and longitude as a point of the scene, in units. */
export function projectLatLon(lat: number, lon: number): [x: number, z: number] {
  return [(lon - AMSTERDAM_ORIGIN[1]) * metresPerLon / AMSTERDAM_UNIT, -(lat - AMSTERDAM_ORIGIN[0]) * metresPerLat / AMSTERDAM_UNIT];
}

// What a building is used for, which picks its look. Order is the file format.
export const BUILDING_USES = ["house", "shop", "church", "civic", "works", "houseboat", "station", "ruin"] as const;
export type BuildingUse = typeof BUILDING_USES[number];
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

/** The file. Every coordinate list is a delta-coded run of quantised x, z pairs; `rings` lists hold one run per
 *  ring with its point count first. */
export interface AmsterdamMapFile {
  version: number;
  attribution: string;
  unit: number;
  origin: readonly number[];
  // The clipped area, one ring, and its box [left, right, near, far].
  outline: number[];
  bounds: number[];
  names: string[];
  buildings: {
    // Per building: ring count, then each ring (outer first) as count, x0, z0, dx, dz...
    rings: number[];
    use: number[];
    roof: number[];
    // Decimetres above the ground: roof top and the underside (a building over a passage starts above it).
    height: number[];
    base: number[];
    year: number[];
    // [building, name] pairs for the named ones (churches, the station, the palace).
    named: number[];
    // Outlines drawn by their parts instead of themselves, and [part, outline] pairs.
    outline: number[];
    partOf: number[];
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
  stops: { kind: number[]; name: number[]; points: number[] };
  // Quantised x, z per item, one run.
  furniture: { kind: number[]; points: number[] };
  barriers: { kind: number[]; points: number[] };
}

/** Delta-codes points (in units) into quantised integers, appending to `out`. */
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
