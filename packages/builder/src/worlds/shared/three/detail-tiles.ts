// Near-camera detail over a static backdrop. A source splits its map into square tiles and builds one tile's
// six-float vertices on demand; the painter keeps a DetailTiles per source and asks it each frame for the tiles in
// view. Once the camera is zoomed in past the source's scale, it builds the missing tiles nearest the middle of the
// screen first, within a time slice per frame, and keeps the built ones in a least-recently-used set under a vertex
// budget. Tiles it drops are handed back so the renderer frees their GPU buffers at once. No DOM and no three.js.
import type { AxisView } from "../layout/scene-camera.ts";

export type TileBox = readonly [left: number, right: number, near: number, far: number];

export interface DetailSource {
  // Canvas pixels per unit from which detail draws.
  readonly from: number;
  readonly columns: number;
  readonly rows: number;
  // The lowest and highest y anything in a tile reaches, for culling.
  readonly floor: number;
  readonly ceiling: number;
  // The ground a tile's drawing covers (its square and whatever overhangs it), in x and z.
  box(column: number, row: number): TileBox;
  // The tile's six-float vertices (x, y, z, r, g, b; a negative blue marks a lamp), the same for the same tile.
  build(column: number, row: number): Float32Array;
}

// What a frame draws, and the vertex arrays dropped since the last frame, whose GPU buffers can go.
export interface DetailDraw {
  tiles: readonly Float32Array[];
  released: readonly Float32Array[];
}

export interface DetailStats {
  resident: number;
  vertices: number;
  // Tiles in view still to build.
  pending: number;
  built: number;
  // The longest single tile build so far, in milliseconds.
  slowest: number;
}

export interface DetailOptions {
  // Most vertices kept at once.
  budget?: number;
  // Milliseconds of building per frame; one tile is always built when any is missing.
  slice?: number;
  now?: () => number;
}

interface Resident { vertices: Float32Array; used: number }

const none: DetailDraw = { tiles: [], released: [] };

export class DetailTiles {
  readonly source: DetailSource;
  private readonly budget: number;
  private readonly slice: number;
  private readonly now: () => number;
  private readonly resident = new Map<number, Resident>();
  private readonly boxes = new Map<number, TileBox>();
  private frameNumber = 0;
  private total = 0;
  private waiting = 0;
  private builds = 0;
  private worst = 0;

  constructor(source: DetailSource, { budget = 1_500_000, slice = 6, now = () => globalThis.performance.now() }: DetailOptions = {}) {
    this.source = source;
    this.budget = budget;
    this.slice = slice;
    this.now = now;
  }

  get pending(): number {
    return this.waiting;
  }

  stats(): DetailStats {
    return { resident: this.resident.size, vertices: this.total, pending: this.waiting, built: this.builds, slowest: this.worst };
  }

  // The tiles to draw in a view, building a few more.
  frame(view: AxisView): DetailDraw {
    const frame = ++this.frameNumber;
    this.waiting = 0;
    if (view.scale < this.source.from) return none;
    const visible = this.visible(view), tiles: Float32Array[] = [], released: Float32Array[] = [], missing: number[] = [];
    for (const key of visible) {
      const tile = this.resident.get(key);
      if (!tile) missing.push(key);
      else {
        tile.used = frame;
        if (tile.vertices.length) tiles.push(tile.vertices);
      }
    }
    const start = this.now();
    let full = false;
    for (const key of missing) {
      if (full || (key !== missing[0] && this.now() - start >= this.slice)) {
        this.waiting += full ? 0 : 1;
        continue;
      }
      const began = this.now(), vertices = this.source.build(key % this.source.columns, Math.floor(key / this.source.columns));
      this.worst = Math.max(this.worst, this.now() - began);
      this.builds++;
      this.resident.set(key, { vertices, used: frame });
      this.total += vertices.length / 6;
      if (vertices.length) tiles.push(vertices);
      full = this.evict(frame, released);
    }
    return { tiles, released };
  }

  // Every array still held, now dropped.
  clear(): Float32Array[] {
    const arrays = [...this.resident.values()].map((tile) => tile.vertices).filter((vertices) => vertices.length);
    this.resident.clear();
    this.total = this.waiting = 0;
    return arrays;
  }

  // Drops the least recently drawn tiles not in this frame until the set fits; true when it still does not, and
  // then the frame builds no more (the tiles in view overrun the budget by at most the last one built).
  private evict(frame: number, released: Float32Array[]): boolean {
    if (this.total <= this.budget) return false;
    const old = [...this.resident].filter(([, tile]) => tile.used < frame).sort((a, b) => a[1].used - b[1].used);
    for (const [key, tile] of old) {
      if (this.total <= this.budget) break;
      this.resident.delete(key);
      this.total -= tile.vertices.length / 6;
      if (tile.vertices.length) released.push(tile.vertices);
    }
    return this.total > this.budget;
  }

  // Keys of the tiles whose box lands on the canvas, nearest the middle first.
  private visible(view: AxisView): number[] {
    const { columns, rows, floor, ceiling } = this.source, { right, down, scale, ox, oy, w, h } = view;
    const found: [number, number][] = [];
    for (let row = 0; row < rows; row++)
      for (let column = 0; column < columns; column++) {
        const key = row * columns + column;
        let box = this.boxes.get(key);
        if (!box) this.boxes.set(key, (box = this.source.box(column, row)));
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
        for (const x of [box[0], box[1]]) for (const z of [box[2], box[3]]) for (const y of [floor, ceiling]) {
          const sx = ox + (x * right[0] + y * right[1] + z * right[2]) * scale, sy = oy + (x * down[0] + y * down[1] + z * down[2]) * scale;
          x0 = Math.min(x0, sx);
          x1 = Math.max(x1, sx);
          y0 = Math.min(y0, sy);
          y1 = Math.max(y1, sy);
        }
        if (x1 < 0 || x0 > w || y1 < 0 || y0 > h) continue;
        found.push([key, Math.hypot((x0 + x1) / 2 - w / 2, (y0 + y1) / 2 - h / 2)]);
      }
    return found.sort((a, b) => a[1] - b[1]).map(([key]) => key);
  }
}
