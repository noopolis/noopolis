import type { WorkSteps } from "../../core/index.ts";
import type { TileData } from "./map-tile.ts";
import type { AxisView } from "../layout/index.ts";

// Detailed houses replace a block together. On a constrained opening, publish
// one complete family before spending time on siblings of another block.
export class OpeningHouses {
  private view: AxisView | undefined;
  private parent: number | undefined;
  finishing = false;
  readonly rest = new Map<number, { steps: WorkSteps<TileData>; from: unknown }>();
  readonly partial = new Set<number>();

  get active(): boolean { return this.parent !== undefined; }

  moved(view: AxisView): boolean {
    const old = this.view;
    return !!old && (this.finishing || this.partial.size > 0) && (view.perspective !== undefined ||
      view.scale !== old.scale || view.ox !== old.ox || view.oy !== old.oy || view.w !== old.w || view.h !== old.h ||
      view.right.some((x,i) => x !== old.right[i]) || view.down.some((x,i) => x !== old.down[i]));
  }

  defer(view: AxisView, parent: number, keys: number[], start: boolean): boolean {
    if (!this.view && start) {
      this.view = view;
      this.parent = parent;
      for (const key of keys) this.partial.add(key);
    }
    return this.active && this.parent !== parent;
  }

  // Later survey pages update one block at a time. Only discard work
  // if the tile itself has changed, just as for ordinary tile builds.
  invalidate(drawnFrom: (key: number) => unknown): void {
    for (const [key, { from }] of this.rest) {
      if (from === undefined || from !== drawnFrom(key)) this.rest.delete(key);
    }
  }

  finish(stale: Set<number>): void {
    this.parent = undefined;
    for (const key of this.partial) stale.add(key);
  }

  clear(): void {
    this.view = this.parent = undefined;
    this.finishing = false;
    this.partial.clear();
    this.rest.clear();
  }
}
