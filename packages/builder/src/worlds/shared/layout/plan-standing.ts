// Where the people of a furnished room stand, so that each can walk out without brushing past another. A walker
// leaves a spot the way indoor-walk.ts takes them: along their own aisle (straight toward the door side) to the walk
// that runs `apron` in from the door, along it to the door's line and out. Walkers keep a body's width (.65 m) from
// anyone standing still, so every spot keeps more than that from every other one's walk out. Room metres, as in
// plan-furnish.ts: x across the room, the door side toward +z.

import type { InteriorSeat } from "./interior-types.ts";

export type Spot = [number, number];
// A rectangle the spots keep clear of: left, right, back and front.
export type Block = [number, number, number, number];
// The room's door, in room metres, and how far in from it the walk to it runs.
export interface RoomWalk { door: Spot; apron: number }

const CLEAR = .7, STEP = .1, RADIUS = .3, LEAN = .1, STEP_BACK = 1, BUDGET = 60000;
const SHELLS = [1.5, 3.5, 7.5, Infinity] as const;

/** The walk out of a spot to the door, as indoor-walk.ts lays it. */
export function walkOut([x, z]: Spot, { door: [dx, dz], apron }: RoomWalk): Spot[] {
  const a = dz - Math.min(apron, Math.abs(dz - z));
  return [[x, z], [x, a], [dx, a], [dx, dz]];
}

function gap([px, pz]: Spot, path: readonly Spot[]): number {
  let best = Infinity;
  for (let i = 1; i < path.length; i++) {
    const [ax, az] = path[i - 1]!, [bx, bz] = path[i]!, dx = bx - ax, dz = bz - az, length = dx * dx + dz * dz;
    const t = length ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / length)) : 0;
    best = Math.min(best, Math.hypot(px - ax - t * dx, pz - az - t * dz));
  }
  return best;
}

/** Whether two people standing at `a` and `b` can each walk out past the other. */
export const passable = (a: Spot, b: Spot, walk: RoomWalk): boolean =>
  gap(b, walkOut(a, walk)) >= CLEAR && gap(a, walkOut(b, walk)) >= CLEAR;

// Binary search bounds on monotonic coordinate axes so concentric shells touch only local cells
// while preserving the exact accumulated coordinates and tie-break order of a full grid scan.
function ascStart(values: readonly number[], min: number): number {
  let lo = 0, hi = values.length;
  while (lo < hi) { const mid = (lo + hi) >>> 1; if (values[mid]! < min) lo = mid + 1; else hi = mid; }
  return lo;
}
function ascEnd(values: readonly number[], max: number): number {
  let lo = 0, hi = values.length;
  while (lo < hi) { const mid = (lo + hi) >>> 1; if (values[mid]! <= max) lo = mid + 1; else hi = mid; }
  return lo - 1;
}
function descStart(values: readonly number[], max: number): number {
  let lo = 0, hi = values.length;
  while (lo < hi) { const mid = (lo + hi) >>> 1; if (values[mid]! > max) lo = mid + 1; else hi = mid; }
  return lo;
}
function descEnd(values: readonly number[], min: number): number {
  let lo = 0, hi = values.length;
  while (lo < hi) { const mid = (lo + hi) >>> 1; if (values[mid]! >= min) lo = mid + 1; else hi = mid; }
  return lo - 1;
}

/** Spots for people who would stand at `ideal` in a room `w` wide from `back` to its door: the nearest to those that
 * stay off the furniture and let each walk out, or undefined where the room holds none. */
export function standingSpots(ideal: readonly Spot[], w: number, back: number, walk: RoomWalk, blocks: readonly Block[]): Spot[] | undefined {
  // A body may lean over the edge of the furniture a little and stand just short of the door's wall.
  const reach = RADIUS - LEAN;
  const clear = (x: number, z: number): boolean => {
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i]!;
      if (x > b[0] - reach && x < b[1] + reach && z > b[2] - reach && z < b[3] + reach) return false;
    }
    return true;
  };
  // Fast path: when every ideal spot is clear and mutually passable, skip building and sorting the room grid.
  let idealOk = ideal.length <= BUDGET;
  for (let i = 0; i < ideal.length && idealOk; i++) {
    const spot = ideal[i]!;
    if (!clear(spot[0], spot[1])) { idealOk = false; break; }
    for (let j = 0; j < i; j++) {
      if (!passable(spot, ideal[j]!, walk)) { idealOk = false; break; }
    }
  }
  if (idealOk) return [...ideal];

  // Accumulate each axis once using the exact step addition/subtraction so every cell coordinate
  // and tie-break order matches the full-grid scan bit for bit.
  const xs: number[] = [];
  for (let x = -w / 2 + RADIUS + .05; x <= w / 2 - RADIUS - .05 + 1e-9; x += STEP) xs.push(x);
  const zs: number[] = [];
  for (let z = walk.door[1] - reach; z >= back + RADIUS + .05 - 1e-9; z -= STEP) zs.push(z);

  const caches: Spot[][] = ideal.map(spot => clear(spot[0], spot[1]) ? [spot] : []);
  const stages = new Int32Array(ideal.length);
  const expand = (index: number): boolean => {
    const stage = stages[index]!;
    if (stage >= SHELLS.length) return false;
    stages[index] = stage + 1;
    if (!xs.length || !zs.length) return false;
    const [sx, sz] = ideal[index]!;
    const limit = SHELLS[stage]!, prev = stage > 0 ? SHELLS[stage - 1]! : -1;
    const ix0 = Number.isFinite(limit) ? ascStart(xs, sx - limit - 1e-9) : 0;
    const ix1 = Number.isFinite(limit) ? ascEnd(xs, sx + limit + 1e-9) : xs.length - 1;
    const iz0 = Number.isFinite(limit) ? descStart(zs, sz + limit + 1e-9) : 0;
    const iz1 = Number.isFinite(limit) ? descEnd(zs, sz - limit - 1e-9) : zs.length - 1;
    const batch: { spot: Spot; d: number }[] = [];
    for (let ix = ix0; ix <= ix1; ix++) {
      const x = xs[ix]!, dx = x - sx;
      for (let iz = iz0; iz <= iz1; iz++) {
        const z = zs[iz]!, d = Math.hypot(dx, z - sz);
        if (d <= prev || d > limit || !clear(x, z)) continue;
        batch.push({ spot: [x, z], d });
      }
    }
    if (!batch.length) return expand(index);
    batch.sort((a, b) => a.d - b.d);
    const out = caches[index]!;
    for (let i = 0; i < batch.length; i++) out.push(batch[i]!.spot);
    return true;
  };

  let budget = BUDGET;
  const chosen: Spot[] = [];
  const place = (depth: number): Spot[] | undefined => {
    if (depth === ideal.length) return [...chosen];
    const list = caches[depth]!;
    for (let i = 0; ; i++) {
      while (i >= list.length && expand(depth)) { /* expand to next shell */ }
      if (i >= list.length) return undefined;
      if (--budget < 0) return undefined;
      const spot = list[i]!;
      let ok = true;
      for (let j = 0; j < chosen.length; j++) {
        if (!passable(spot, chosen[j]!, walk)) { ok = false; break; }
      }
      if (!ok) continue;
      chosen.push(spot);
      const found = place(depth + 1);
      if (found || budget < 0) return found;
      chosen.pop();
    }
  };
  return place(0);
}

/** A room's seats moved where each can walk out past the others along their own aisle: near where they were laid
 * out, at most a step behind their rows (toward the furniture behind them) or nearer the door. As they were where the
 * room holds no such spots. */
export function clearSeats<S extends InteriorSeat>(seats: S[], w: number, back: number, walk: RoomWalk | undefined): S[] {
  if (!walk || seats.length < 2) return seats;
  const rows = Math.min(...seats.map((seat) => seat.z));
  const spots = standingSpots(seats.map((seat): Spot => [seat.x, seat.z]), w, back, walk, [[-w, w, back - 1, rows - STEP_BACK - RADIUS + LEAN]]);
  return spots ? seats.map((seat, k) => {
    const [x, z] = spots[k]!;
    return { ...seat, x, z, at: [x, seat.at[1], z], aisleX: x };
  }) : seats;
}
