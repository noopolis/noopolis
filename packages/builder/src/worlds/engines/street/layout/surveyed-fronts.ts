// What a street photo shows of a house's front, one number a house in the city's surveyed file (roof-faces.json
// `fronts`): the kind of front, and the parts it has. The facade shader draws the kind (front-kind-chunks.ts), the
// Berlin fronts the parts that stand out (three/city-backdrop-altbau.ts).
import type { WallStyleId } from "./facade-bays.ts";

/** The kind is the low three bits: an old plaster house with stone frames and hoods, a slab of large panels, a grid
 *  with tall glass, a plain plaster house. Every part is a bit of its own. */
export const Front = { old: 1, slab: 2, grid: 3, plain: 4, shops: 8, arches: 16, balconies: 32, bays: 64, stone: 128 } as const;

export const frontOf = (front: number): number => front & 7;
export const hasPart = (front: number, part: number): boolean => (front & part) !== 0;

/** The facade style its walls wear (facade-bays.ts WallStyle). */
export const frontStyle = (front: number): WallStyleId =>
  frontOf(front) === Front.grid ? 7 : frontOf(front) === Front.old ? (hasPart(front, Front.shops) ? 2 : 1) : 3;

/** The house's seed with what the shader draws of the front in its four high bits. */
export const frontSeed = (seed: number, front: number): number => (seed & 31) + 32 * (
  (hasPart(front, Front.shops) ? 1 : 0) + (hasPart(front, Front.arches) ? 2 : 0)
  + (frontOf(front) === Front.slab ? 4 : 0) + (hasPart(front, Front.stone) ? 8 : 0));
