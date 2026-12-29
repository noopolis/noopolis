// The ground under the crowns of the yards, for the low plants that a view from high above leaves out.
import type { TreeCell, TreeSource } from "../../../shared/three/index.ts";

const SIDE = 4;
// Share of the crown's half width that hides what stands below it.
const DENSE = 0.9;

interface Crown { readonly x: number; readonly z: number; readonly reach: number }

export class CrownCover {
  private readonly squares = new Map<number, Crown[]>();

  /** The trees among `cells` cover the ground under them. */
  add(cells: readonly TreeCell[], data: Float32Array, stride: number): void {
    for (const cell of cells) if (!cell.own) for (const tree of cell.trees) {
      const at = tree * stride, x = data[at]!, z = data[at + 2]!, reach = data[at + 3]! * data[at + 6]! * 0.5 * DENSE;
      for (let i = Math.floor((x - reach) / SIDE); i <= Math.floor((x + reach) / SIDE); i++) for (let j = Math.floor((z - reach) / SIDE); j <= Math.floor((z + reach) / SIDE); j++) {
        const list = this.squares.get(key(i, j));
        if (list) list.push({ x, z, reach });
        else this.squares.set(key(i, j), [{ x, z, reach }]);
      }
    }
  }

  covers(x: number, z: number): boolean {
    return this.squares.get(key(Math.floor(x / SIDE), Math.floor(z / SIDE)))?.some((crown) => Math.hypot(crown.x - x, crown.z - z) < crown.reach) ?? false;
  }

  /** The cells of `source` with the low plants under a crown in cells of their own. */
  split(source: TreeSource, data: Float32Array): TreeCell[] {
    return source.cells.flatMap((cell) => {
      if (!cell.own) return [cell];
      const under: number[] = [], open: number[] = [];
      for (const plant of cell.trees) (this.covers(data[plant * source.stride]!, data[plant * source.stride + 2]!) ? under : open).push(plant);
      return [...under.length ? [{ ...cell, trees: under, underCrowns: true }] : [], ...open.length ? [{ ...cell, trees: open }] : []];
    });
  }
}

const key = (i: number, j: number): number => i * 65536 + j;
