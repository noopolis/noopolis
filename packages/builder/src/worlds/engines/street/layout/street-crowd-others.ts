// Room for the people a crowd meets: named agents, and those who stay on a square or wait at a stop. A walker of the
// crowd bends round them over several steps; they themselves keep their places.
import { METRE } from "./street-crowd-room.ts";

export interface Standing { readonly x: number; readonly y?: number | undefined; readonly z: number }
/** How far a walker gives way, from how far ahead, and how far to the side someone still matters. */
const WAY = .72 * METRE, AHEAD = 4.5 * METRE, ASIDE = 3 * METRE, FLOOR = 1, SEEN = AHEAD * AHEAD + ASIDE * ASIDE;
const CELL = AHEAD, CELLS = 16384, cellOf = (i: number, j: number): number => (Math.imul(i, 73856093) ^ Math.imul(j, 19349663)) & (CELLS - 1);

const same = (other: Standing, i: number, j: number): boolean => Math.floor(other.x / CELL) === i && Math.floor(other.z / CELL) === j;

/** Moves `at` (x, y, z, heading) to the side of everyone near it. */
export type GiveWay = (at: Float64Array) => void;

export function giveWay(others: readonly Standing[]): GiveWay | undefined {
  if (!others.length) return undefined;
  // Chains of everyone in a cell, and a mark on each cell with someone in it or beside it: most walkers read one mark.
  const first = new Int32Array(CELLS).fill(-1), next = new Int32Array(others.length), near = new Uint8Array(CELLS);
  for (let n = 0; n < others.length; n++) {
    const i = Math.floor(others[n]!.x / CELL), j = Math.floor(others[n]!.z / CELL), cell = cellOf(i, j);
    if (first[cell]! < 0 || !same(others[first[cell]!]!, i, j)) for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) near[cellOf(a, b)] = 1;
    next[n] = first[cell]!;
    first[cell] = n;
  }
  return (at) => {
    const x = at[0]!, y = at[1]!, z = at[2]!, i = Math.floor(x / CELL), j = Math.floor(z / CELL);
    if (!near[cellOf(i, j)]) return;
    let cos = 0, sin = 0, left = 0, right = 0;
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (let n = first[cellOf(a, b)]!; n >= 0; n = next[n]!) {
      const other = others[n]!, dx = x - other.x, dz = z - other.z;
      if (dx * dx + dz * dz >= SEEN) continue;
      if (!cos && !sin) { cos = Math.cos(at[3]!); sin = Math.sin(at[3]!); }
      const ahead = Math.abs(dx * cos + dz * sin), aside = dz * cos - dx * sin;
      if (ahead >= AHEAD || Math.abs(aside) >= ASIDE || Math.abs((other.y ?? y) - y) > FLOOR) continue;
      const close = 1 - ahead / AHEAD, way = WAY * close * close * (3 - 2 * close) * (1 - Math.abs(aside) / ASIDE);
      if (aside < 0) left = Math.max(left, way);
      else right = Math.max(right, way);
    }
    const step = right - left;
    if (!step) return;
    at[0] = x - sin * step;
    at[2] = z + cos * step;
  };
}
