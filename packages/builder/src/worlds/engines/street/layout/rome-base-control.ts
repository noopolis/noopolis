// The control that keeps Rome's earlier districts byte-stable when a later district is baked: the base city's
// buildings, trees and terrain rows must read exactly as they did before the Aventine (7c1d9dfce), and the Caelian
// (feat/rome-caelian) grows the terrain grid east and the building list after the Aventine's without touching either. The tint and
// window hashes key on building index, so a district that shifts the fabric's order re-tints Campus Martius and
// Transtiberim. A baked building the district was laid across stays in its slot as a one-point ring ("superseded").
import { MAP_QUANTUM, decodeRingGroups, decodeTerrain, type CityMapFile } from "./city-map-format.ts";

/** Buildings of the base city (monuments plus fabric) before the Aventine district was appended. */
export const ROME_BASE_BUILDINGS = 5561;
/** Terrain rows of the base grid; rows below stay identical (the grid grew south only). */
export const ROME_BASE_TERRAIN_ROWS = 121;
/** Terrain columns of the base grid; the Caelian grew the grid east at the same pitch, so these columns stay identical. */
export const ROME_BASE_TERRAIN_COLS = 136;
/** Covers of the base city; the tree, tint and decal streams key on a cover's index, so none may move. */
export const ROME_BASE_COVERS = 28;
/** The base grove the Aventine replaced: its slot stays, as a one-point ring, so the covers after it keep their index. */
export const ROME_GHOST_COVER = 14;
/** Trees planted before the Quirinal and the yards between the blocks of the other regions; the trees of those follow them. */
const EARLIER_TREES = 2260;
const CHUNK = 100;
/** The north of the city: every building and tree with a centre z (scene units) below this lies in Campus Martius,
 *  Transtiberim or the centre, clear of the Aventine. */
const NORTH_Z = 300;
/** West of the Caelian: its streets, furniture and trees start east of this x (scene units), so the scatter control
 *  reads the Campus Martius, Transtiberim and the Circus side but not the district beside the Palatine. */
const NORTH_X = 100;

export interface RomeBaseControl {
  buildings: number;
  superseded: number[];
  chunk: number;
  /** Per chunk of 100 base buildings (superseded ones skipped): rings, use, roof, year, status. */
  layout: string[];
  /** Every field, height and base too, for the base buildings in the north. */
  north: string;
  /** Terrain rows below ROME_BASE_TERRAIN_ROWS over the first ROME_BASE_TERRAIN_COLS columns. */
  terrain: string;
  /** Furniture and trees in the north. */
  scatter: string;
  /** The base covers by slot (kind and rings), the ghost slot skipped. */
  covers: string;
}

function fnv(values: Iterable<number | string>): string {
  let h = 0x811c9dc5;
  for (const v of values) {
    const text = String(v) + ",";
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

const isSuperseded = (rings: readonly (readonly unknown[])[]): boolean => (rings[0]?.length ?? 0) < 2;

/** The points of one encoded run that lie in the north (quantised units), of its first `count`. */
function northPoints(data: readonly number[], count = Infinity): [number, number][] {
  const points: [number, number][] = [];
  let x = 0, z = 0;
  for (let i = 0; i < Math.min(count, data[0] ?? 0); i++) {
    x += data[1 + 2 * i] ?? 0;
    z += data[2 + 2 * i] ?? 0;
    if (z / MAP_QUANTUM < NORTH_Z && x / MAP_QUANTUM < NORTH_X) points.push([x, z]);
  }
  return points;
}

/** The base buildings a map has laid a district across (one-point rings). */
export function supersededBuildings(file: CityMapFile, buildings = ROME_BASE_BUILDINGS): number[] {
  const groups = decodeRingGroups(file.buildings.rings);
  return groups.slice(0, buildings).flatMap((rings, i) => isSuperseded(rings) ? [i] : []);
}

/**
 * The control digests of a baked Rome map over its first `buildings` buildings, skipping `skip` (default: the ones
 * the map itself marks superseded, so the stored base map is digested with the new map's list).
 */
export function romeBaseControl(
  file: CityMapFile, skip: readonly number[] = supersededBuildings(file), buildings = ROME_BASE_BUILDINGS,
): RomeBaseControl {
  const groups = decodeRingGroups(file.buildings.rings);
  const superseded = [...skip];
  const skipped = new Set(skip);
  const layout: string[] = [];
  const north: (number | string)[] = [];
  for (let start = 0; start < buildings; start += CHUNK) {
    const chunk: (number | string)[] = [];
    for (let i = start; i < Math.min(buildings, start + CHUNK); i++) {
      const rings = groups[i] ?? [];
      if (skipped.has(i)) continue;
      const fields = [file.buildings.use[i], file.buildings.roof[i], file.buildings.year[i], file.buildings.status?.[i] ?? -1];
      const ringValues = rings.flatMap((ring) => [ring.length, ...ring.flat()]);
      chunk.push(i, ...fields.map((f) => f ?? -1), ...ringValues);
      const z0 = rings[0]?.[0]?.[1] ?? 0;
      if (z0 < NORTH_Z) north.push(i, file.buildings.height[i] ?? -1, file.buildings.base[i] ?? -1, ...ringValues);
    }
    layout.push(fnv(chunk));
  }
  const heights = Array.from(decodeTerrain(file.terrain ?? { cols: 0, rows: 0, heights: [] }));
  const cols = file.terrain?.cols ?? 0;
  const coverRings = decodeRingGroups(file.cover.rings);
  const covers = coverRings.slice(0, ROME_BASE_COVERS).flatMap((rings, i) =>
    i === ROME_GHOST_COVER ? [] : [i, file.cover.kind[i] ?? -1, ...rings.flatMap((ring) => [ring.length, ...ring.flat()])]);
  return {
    buildings, superseded, chunk: CHUNK, layout, north: fnv(north), covers: fnv(covers),
    terrain: fnv(Array.from({ length: ROME_BASE_TERRAIN_ROWS * ROME_BASE_TERRAIN_COLS }, (_, i) =>
      heights[Math.floor(i / ROME_BASE_TERRAIN_COLS) * cols + (i % ROME_BASE_TERRAIN_COLS)] ?? NaN)),
    scatter: fnv([...northPoints(file.trees, EARLIER_TREES).flat(), ...northPoints(file.furniture.points).flat()]),
  };
}

/** What differs between a baked map and the stored control: empty when the base city reads as it did. */
export function romeControlMismatches(actual: RomeBaseControl, expected: RomeBaseControl): string[] {
  const out: string[] = [];
  if (actual.superseded.join() !== expected.superseded.join()) {
    out.push(`superseded base buildings differ: ${actual.superseded.length} vs ${expected.superseded.length}`);
  }
  actual.layout.forEach((digest, i) => {
    if (digest !== expected.layout[i]) out.push(`base buildings ${i * CHUNK}-${i * CHUNK + CHUNK - 1} changed or shifted`);
  });
  if (actual.north !== expected.north) out.push("north buildings changed (height, base or footprint)");
  if (actual.terrain !== expected.terrain) out.push("base terrain rows changed");
  if (actual.scatter !== expected.scatter) out.push("north trees or furniture changed");
  if (actual.covers !== expected.covers) out.push("base covers changed or shifted slot");
  return out;
}
