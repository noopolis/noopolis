// Room for the people a crowd meets: named agents, and those who stay on a square or wait at a stop. A walker of the
// crowd bends round them over several steps; they themselves keep their places.
import { METRE } from "./street-crowd-room.ts";

export interface Standing { readonly x: number; readonly y?: number | undefined; readonly z: number }
/** How far a walker gives way, from how far ahead, and how far to the side someone still matters. */
const WAY = .72 * METRE, AHEAD = 4.5 * METRE, ASIDE = 3 * METRE, FLOOR = 1;
const CELL = AHEAD, key = (i: number, j: number): number => (i + 32768) * 65536 + j + 32768;

/** Moves `at` (x, y, z, heading) to the side of everyone near it. */
export type GiveWay = (at: Float64Array) => void;

export function giveWay(others: readonly Standing[]): GiveWay | undefined {
  if (!others.length) return undefined;
  const cells = new Map<number, Standing[]>();
  for (const other of others) {
    const k = key(Math.floor(other.x / CELL), Math.floor(other.z / CELL)), list = cells.get(k);
    if (list) list.push(other);
    else cells.set(k, [other]);
  }
  return (at) => {
    const x = at[0]!, y = at[1]!, z = at[2]!, i = Math.floor(x / CELL), j = Math.floor(z / CELL);
    let cos = 0, sin = 0, left = 0, right = 0, turned = false;
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) {
      const list = cells.get(key(a, b));
      if (!list) continue;
      if (!turned) { cos = Math.cos(at[3]!); sin = Math.sin(at[3]!); turned = true; }
      for (const other of list) {
        const dx = x - other.x, dz = z - other.z, ahead = Math.abs(dx * cos + dz * sin), aside = dz * cos - dx * sin;
        if (ahead >= AHEAD || Math.abs(aside) >= ASIDE || Math.abs((other.y ?? y) - y) > FLOOR) continue;
        const near = 1 - ahead / AHEAD, way = WAY * near * near * (3 - 2 * near) * (1 - Math.abs(aside) / ASIDE);
        if (aside < 0) left = Math.max(left, way);
        else right = Math.max(right, way);
      }
    }
    const step = right - left;
    at[0] = x - sin * step;
    at[2] = z + cos * step;
  };
}
