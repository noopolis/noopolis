// Where the people of a furnished room stand, so that each can walk out without brushing past another. A walker
// leaves a spot the way indoor-walk.ts takes them: along their own aisle (straight toward the door side) to the walk
// that runs `apron` in from the door, along it to the door's line and out. Walkers keep a body's width (.65 m) from
// anyone standing still, so every spot keeps more than that from every other one's walk out. Room metres, as in
// plan-furnish.ts: x across the room, the door side toward +z.

export type Spot = [number, number];
// A rectangle the spots keep clear of: left, right, back and front.
export type Block = [number, number, number, number];
// The room's door, in room metres, and how far in from it the walk to it runs.
export interface RoomWalk { door: Spot; apron: number }

const CLEAR = .7, STEP = .1, RADIUS = .3, LEAN = .1, BUDGET = 60000;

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

/** Spots for people who would stand at `ideal` in a room `w` wide from `back` to its door: the nearest to those that
 * stay off the furniture and let each walk out. Where the room holds none, the ideal spots. */
export function standingSpots(ideal: readonly Spot[], w: number, back: number, walk: RoomWalk, blocks: readonly Block[]): Spot[] {
  if (ideal.length < 2) return [...ideal];
  // A body may lean over the edge of the furniture a little and stand just short of the door's wall.
  const free: Spot[] = [], reach = RADIUS - LEAN;
  for (let x = -w / 2 + RADIUS + .05; x <= w / 2 - RADIUS - .05 + 1e-9; x += STEP)
    for (let z = walk.door[1] - RADIUS + LEAN; z >= back + RADIUS + .05 - 1e-9; z -= STEP)
      if (!blocks.some(([l, r, n, f]) => x > l - reach && x < r + reach && z > n - reach && z < f + reach)) free.push([x, z]);
  const ranked = ideal.map(([ix, iz]) => [...free].sort((a, b) => Math.hypot(a[0] - ix, a[1] - iz) - Math.hypot(b[0] - ix, b[1] - iz)));
  let budget = BUDGET;
  const place = (chosen: Spot[]): Spot[] | undefined => {
    if (chosen.length === ideal.length) return chosen;
    for (const spot of ranked[chosen.length]!) {
      if (--budget < 0) return undefined;
      if (!chosen.every((other) => passable(spot, other, walk))) continue;
      const found = place([...chosen, spot]);
      if (found || budget < 0) return found;
    }
    return undefined;
  };
  return place([]) ?? [...ideal];
}
