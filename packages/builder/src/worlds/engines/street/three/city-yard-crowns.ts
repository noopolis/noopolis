// What stands under a crown in the yards: bushes, and small trees below a higher one. A view from high above leaves them out.
import type { TreeCell, TreeSource } from "../../../shared/three/index.ts";

const SIDE = 4;
// Share of the crown's half width that hides what stands below it.
const DENSE = 0.9;
// Share of a small tree's own half width that must lie under the higher crown.
const COVERED = 0.7;

interface Crown { readonly x: number; readonly z: number; readonly reach: number; readonly height: number }

export class CrownCover {
  private readonly squares = new Map<number, Crown[]>();

  /** The trees among `cells` cover the ground under them. */
  add(cells: readonly TreeCell[], data: Float32Array, stride: number): void {
    for (const cell of cells) if (!cell.own) for (const tree of cell.trees) {
      const at = tree * stride, x = data[at]!, z = data[at + 2]!, height = data[at + 3]!, reach = height * data[at + 6]! * 0.5 * DENSE;
      for (let i = Math.floor((x - reach) / SIDE); i <= Math.floor((x + reach) / SIDE); i++) for (let j = Math.floor((z - reach) / SIDE); j <= Math.floor((z + reach) / SIDE); j++) {
        const list = this.squares.get(key(i, j));
        if (list) list.push({ x, z, reach, height });
        else this.squares.set(key(i, j), [{ x, z, reach, height }]);
      }
    }
  }

  /** Whether one crown, higher than `height`, hides all within `reach` of this place. */
  covers(x: number, z: number, reach = 0, height = 0): boolean {
    return this.squares.get(key(Math.floor(x / SIDE), Math.floor(z / SIDE)))?.some((crown) => crown.height > height * 1.1 && Math.hypot(crown.x - x, crown.z - z) + reach < crown.reach) ?? false;
  }

  /** The cells of `source`, with the plants under a crown in cells of their own. */
  split(source: TreeSource, data: Float32Array): TreeCell[] {
    return source.cells.flatMap((cell) => {
      const under: number[] = [], open: number[] = [];
      for (const plant of cell.trees) {
        const at = plant * source.stride, height = cell.own ? 0 : data[at + 3]!;
        (this.covers(data[at]!, data[at + 2]!, height * data[at + 6]! * 0.5 * COVERED, height) ? under : open).push(plant);
      }
      if (!under.length) return [cell];
      return [{ ...cell, trees: under, underCrowns: true }, ...open.length ? [{ ...cell, trees: open }] : []];
    });
  }
}

const key = (i: number, j: number): number => i * 65536 + j;
