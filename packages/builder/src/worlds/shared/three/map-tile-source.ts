import type { WorkSteps } from "../../core/index.ts";
import type { AxisView, Vec3 } from "../layout/index.ts";
import type { TileData } from "./map-tile.ts";
import type { TileBox } from "./map-tiles-view.ts";

export interface TileLevel {
  readonly district?: boolean;
  // Offscreen buildings can still block the sun.
  readonly shadowTop?: ((column: number, row: number) => number) | undefined;
  // A tile's edge in units.
  readonly size: number;
  // Canvas pixels per unit from which, and up to which, the level draws.
  readonly from: number;
  readonly until?: number;
  readonly maxEyeY?: number;
  // The coarser level whose tile draws in place of its children here until all of them in view are built.
  readonly standIn?: number;
  // The lowest and highest y anything in a tile reaches, for culling.
  readonly floor: number; readonly ceiling: number;
  readonly keepOnRoofChange?: boolean; readonly indoor?: boolean; readonly first?: boolean; // `first`: its tiles build before the rest, also past the budget.
  // The ground a tile's drawing covers (its square and whatever overhangs it), or null when it draws nothing.
  box(column: number, row: number): TileBox | null;
  // The same drawing for the same tile every time, and optionally the same in steps, which the frames' slices share.
  build(column: number, row: number): TileData;
  buildInSteps?(column: number, row: number): WorkSteps<TileData>;
  buildFastInSteps?(column: number, row: number): WorkSteps<TileData>;
  // True while a tile's part of the map is still on its way (asking for it); its stand-in draws meanwhile.
  pending?(column: number, row: number): boolean;
  // What a tile is drawn from besides the map, compared when the source's generation changes: a tile of another one is
  // built anew, and the old one draws until then.
  drawnFrom?(column: number, row: number): unknown;
}

export interface TileSource {
  // The corner every level's tiles count from, and the size of the ground they cover.
  readonly left: number;
  readonly near: number;
  readonly width: number;
  readonly depth: number;
  readonly levels: readonly TileLevel[];
  /** A view-specific first pass for the house level. Keep its parent until every sibling is ready. */
  readonly openingHouses?: {
    level: number;
    build(column: number, row: number, view: AxisView, sun: Vec3 | undefined, keep: (rest: WorkSteps<TileData>) => void): WorkSteps<TileData>;
  };
  // Floats per ground vertex (7 on flat maps, 10 with per-vertex normals on DEM terrain maps).
  readonly groundFloats?: number;
  // One step of the work every tile needs (indexing the map), true once there is none left. Steps run in the
  // frame's time slice before any tile is built.
  prepare?(): boolean;
  // One step of work a later tile would otherwise do inside its own build, true once there is none left. Steps run in the
  // frames that have no tile to build.
  idle?(): boolean;
  // One step of streaming the map in, run first in each frame's time slice until `deadline` (a `now()` reading).
  step?(deadline: number): void;
  /** Report a current tile selected for drawing, excluding a stale stand-in or a shadow caster. */
  onTileDrawn?(level: number, column: number, row: number): void;
  // A count that changes whenever tile boxes may have changed; arriving is true while an async source is on its way; approach runs once district detail is wanted; sweep releases idle street data at overview.
  generation?(): number; arriving?(): boolean; approach?(): void; sweep?(idleMs: number): void;
}
