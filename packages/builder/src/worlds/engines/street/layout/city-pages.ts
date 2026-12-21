// The grid a paged city is baked and streamed in (docs/cities.md, "Paged cities"): square pages of `size` units
// counted from the extent's near left corner, snapped down to the size, so every backdrop tile (192, 96 and 48 units)
// falls in exactly one page and a page's tiles line up with the whole city's.
import type { Point2 } from "./street-path-types.ts";

export interface PageGrid {
  readonly left: number;
  readonly near: number;
  readonly size: number;
  readonly columns: number;
  readonly rows: number;
}

/** The page grid over an outline. */
export function pageGrid(outline: readonly Point2[], size: number): PageGrid {
  let l = Infinity, r = -Infinity, n = Infinity, f = -Infinity;
  for (const [x, z] of outline) [l, r, n, f] = [Math.min(l, x), Math.max(r, x), Math.min(n, z), Math.max(f, z)];
  const left = Math.floor(l / size) * size, near = Math.floor(n / size) * size;
  return { left, near, size, columns: Math.max(1, Math.ceil((r - left) / size)), rows: Math.max(1, Math.ceil((f - near) / size)) };
}

/** A page's name: its column and row. */
export const pageKey = (column: number, row: number): string => column + "-" + row;

/** The column and row a page name stands for. */
export function pageAt(key: string): [column: number, row: number] {
  const [column, row] = key.split("-").map(Number);
  return [column ?? 0, row ?? 0];
}

/** The column and row of the page holding a point (possibly off the grid). */
export const pageOf = (grid: PageGrid, [x, z]: Point2): [column: number, row: number] =>
  [Math.floor((x - grid.left) / grid.size), Math.floor((z - grid.near) / grid.size)];

/** A page's square: left, right, near, far. */
export function pageBox(grid: PageGrid, column: number, row: number): [number, number, number, number] {
  const l = grid.left + column * grid.size, n = grid.near + row * grid.size;
  return [l, l + grid.size, n, n + grid.size];
}

/** The pages of `present` whose square meets a box, in reading order. */
export function pagesInBox(grid: PageGrid, present: ReadonlySet<string>, [l, r, n, f]: readonly number[]): string[] {
  const out: string[] = [];
  const [c0, r0] = pageOf(grid, [l!, n!]), [c1, r1] = pageOf(grid, [r!, f!]);
  for (let row = Math.max(0, r0); row <= Math.min(grid.rows - 1, r1); row++)
    for (let column = Math.max(0, c0); column <= Math.min(grid.columns - 1, c1); column++) {
      const key = pageKey(column, row);
      if (present.has(key)) out.push(key);
    }
  return out;
}
