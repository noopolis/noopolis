// The shifts that draw walkers and trams on a surveyed street's own pavement and rails while the simulation keeps to
// its lines (city-map-bake-survey-shift.ts): a grid of steps in centimetres over each detail tile, read between its
// nodes. A tile's grid reaches past its edges so that the rails it draws need no neighbour.

/** A node every hundredth or so of a tile, how many nodes a grid reaches past the tile and how many it has a side. */
export const SHIFT_PITCH = 1 / 96, SHIFT_ROOM = 13, SHIFT_SIDE = 96 + 1 + 2 * SHIFT_ROOM;
/** Which grid a thing draws by: on the pavement, on the rails or on the carriageway. */
export type ShiftField = "walkShift" | "trackShift" | "roadShift";
export type ShiftGrid = Int16Array;

/** A grid as runs of nodes that move: [first node, dx, dz, dx, dz, ...]. */
export function packShift(grid: ShiftGrid): number[][] {
  const runs: number[][] = [];
  let run: number[] | undefined;
  for (let node = 0; node * 2 < grid.length; node++) {
    const dx = grid[node * 2]!, dz = grid[node * 2 + 1]!;
    if (!dx && !dz) { run = undefined; continue; }
    if (!run) runs.push(run = [node]);
    run.push(dx, dz);
  }
  return runs;
}

export function unpackShift(runs: readonly (readonly number[])[]): ShiftGrid {
  const grid = new Int16Array(SHIFT_SIDE * SHIFT_SIDE * 2);
  for (const [node = 0, ...steps] of runs) grid.set(steps, node * 2);
  return grid;
}

/** Writes into `out` the step at a point `u`, `v` of the tile (0 to 1 across it), in metres. */
export function shiftIn(grid: ShiftGrid, u: number, v: number, out: [number, number]): void {
  const x = Math.min(SHIFT_SIDE - 1.001, Math.max(0, u / SHIFT_PITCH + SHIFT_ROOM)), z = Math.min(SHIFT_SIDE - 1.001, Math.max(0, v / SHIFT_PITCH + SHIFT_ROOM));
  const i = Math.floor(x), j = Math.floor(z), a = x - i, b = z - j, at = (j * SHIFT_SIDE + i) * 2, below = at + SHIFT_SIDE * 2;
  for (let k = 0; k < 2; k++)
    out[k] = ((grid[at + k]! * (1 - a) + grid[at + 2 + k]! * a) * (1 - b) + (grid[below + k]! * (1 - a) + grid[below + 2 + k]! * a) * b) / 100;
}
