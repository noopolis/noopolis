// One built tile of a map (map-tiles.ts) and the drawing it is built from, and the tile builds a source spreads over
// frames. No DOM and no three.js.
import { inOneStep, type WorkSteps } from "../../core/index.ts";
import type { TileProp } from "./map-tiles-view.ts";
import type { PhotoFacadeChunk } from "./photo-facade-types.ts";
import type { StreetCarPlacement } from "./street-car-catalog.ts";

const PAINTING_FLOATS = 12;
const PHOTO_FACADE_FLOATS = 12;

// The vertices a building takes in a tile: flats from, flats to, facades from, facades to.
export type TileSpan = readonly [number, number, number, number];

// A tile's drawing: six-float vertices (x, y, z, r, g, b; a negative blue marks a lamp), ten-float facade vertices
// (facade-shader.ts), seven-float ground vertices (ground-shader.ts) in layers drawn one after another across every
// tile (`layers` holds where each starts, then the end) and, by building, the vertices it takes.
export interface TileData {
  block?: boolean;
  castsShadow?: boolean;
  landmarks?: readonly { start: number; model: Float32Array }[];
  props?: readonly TileProp[];
  cars?: readonly StreetCarPlacement[];
  flats: Float32Array;
  facades?: Float32Array;
  ground?: Float32Array;
  paintings?: Float32Array;
  decals?: Float32Array;
  photoFacades?: readonly PhotoFacadeChunk[];
  layers?: readonly number[];
  spans?: ReadonlyMap<number, TileSpan>;
}

export interface TileStats {
  resident: number;
  vertices: number;
  // Tiles in view still to build or not yet drawn: draw again while any are.
  pending: number;
  visiblePending?: boolean | undefined;
  treesPending?: boolean | undefined;
  // True when only async asset decoding (trees, painting atlases) is pending, so no per-rAF redraw is needed.
  asyncOnly?: boolean;
  built: number;
  // The longest single tile build or preparation step so far, in milliseconds.
  slowest: number;
}

// One built tile. Its arrays go to the renderer once (`take`); it keeps their sizes and the building spans.
export class MapTile {
  readonly level: number;
  readonly column: number;
  readonly row: number;
  readonly flats: number;
  readonly facades: number;
  readonly ground: number;
  readonly groundFloats: number;
  readonly paintings: number;
  readonly decals: number;
  readonly photoFacades: readonly (Omit<PhotoFacadeChunk, "vertices"> & { readonly count: number })[];
  // Where each ground layer starts, in vertices, then where the last ends.
  readonly layers: readonly number[];
  readonly spans: ReadonlyMap<number, TileSpan> | null;
  readonly mergedBlock: boolean;
  readonly castsShadow: boolean;
  readonly landmarks: NonNullable<TileData["landmarks"]>;
  readonly props: readonly TileProp[];
  readonly cars: readonly StreetCarPlacement[];
  readonly indoor: boolean;
  private data: TileData | null;
  constructor(level: number, column: number, row: number, data: TileData, facadeFloats = 10, groundFloats = 7, indoor = false) {
    [this.level, this.column, this.row] = [level, column, row];
    this.mergedBlock = !!(data.block && data.facades?.length && data.flats.length);
    this.castsShadow = !!data.castsShadow;
    if (this.mergedBlock) data = mergeBlock(data, data.facades!);
    this.data = data;
    this.landmarks = data.landmarks ?? [];
    this.indoor = indoor;
    this.props = data.props ?? [];
    this.cars = data.cars ?? [];
    this.flats = data.flats.length / 6;
    this.facades = (data.facades?.length ?? 0) / facadeFloats;
    this.groundFloats = groundFloats;
    this.ground = (data.ground?.length ?? 0) / groundFloats;
    this.paintings = (data.paintings?.length ?? 0) / PAINTING_FLOATS;
    this.decals = (data.decals?.length ?? 0) / PAINTING_FLOATS;
    this.photoFacades = (data.photoFacades ?? []).map(({ vertices, ...c }) => ({ ...c, count: vertices.length / PHOTO_FACADE_FLOATS }));
    this.layers = this.ground ? data.layers ?? [0, this.ground] : [];
    this.spans = data.spans?.size ? data.spans : null;
  }
  get vertices(): number {
    let photoVerts = 0;
    for (const c of this.photoFacades) photoVerts += c.count;
    return this.flats + this.facades + this.ground + this.paintings + this.decals + photoVerts + this.props.length * 3;
  }

  // The vertex arrays, handed over once; null after.
  take(): {
    flats: Float32Array; facades: Float32Array | null; ground: Float32Array | null;
    paintings: Float32Array | null; decals: Float32Array | null;
    photoFacades: readonly PhotoFacadeChunk[] | null;
  } | null {
    const data = this.data;
    this.data = null;
    return data && {
      flats: data.flats, facades: data.facades?.length ? data.facades : null, ground: data.ground?.length ? data.ground : null,
      paintings: data.paintings?.length ? data.paintings : null, decals: data.decals?.length ? data.decals : null,
      photoFacades: data.photoFacades?.length ? data.photoFacades : null,
    };
  }
}

type StepLevel = { drawnFrom?(column: number, row: number): unknown; build(column: number, row: number): TileData; buildInSteps?(column: number, row: number): WorkSteps<TileData>; buildFastInSteps?(column: number, row: number): WorkSteps<TileData> };

/** A level's tile in its own steps, or in one when it builds a tile at once. */
export const levelSteps = (level: StepLevel, column: number, row: number): WorkSteps<TileData> =>
  level.buildInSteps ? level.buildInSteps(column, row) : inOneStep(() => level.build(column, row));

type TileWork = { key: number; steps: WorkSteps<TileData>; from: unknown };

// The tiles a level builds in steps (`buildInSteps`), each picked up where the last frame's time ran out.
export class TileBuilds {
  private readonly running = new Map<number, TileWork>();

  private partial: TileWork | undefined;
  private finished: { key: number; data: TileData; from: unknown } | undefined;

  // An unrelated arrival must not restart a slow tile. Without a tag we cannot prove its drawing is unchanged.
  invalidate(drawnFrom: (key: number) => unknown): void {
    this.endSlice();
    for (const [key, { from }] of this.running) {
      if (from === undefined || from !== drawnFrom(key)) this.running.delete(key);
    }
    const done = this.finished;
    if (done && (done.from === undefined || done.from !== drawnFrom(done.key))) this.finished = undefined;
  }

  // Between paints, continue only the tile the latest frame ran out of time drawing.
  // Publication and eviction still happen together in the next frame.
  resume(spent: () => boolean): void {
    const active = this.partial;
    if (!active) return;
    while (!spent()) {
      const next = active.steps.next();
      if (next.done) {
        this.finished = { key: active.key, data: next.value, from: active.from };
        this.running.delete(active.key);
        this.partial = undefined;
        return;
      }
    }
  }

  endSlice(): void { this.partial = undefined; }

  // The tile's drawing, or undefined when `spent` turns true before its last step (it goes on next time).
  build(key: number, level: StepLevel, column: number, row: number, spent: () => boolean, fast = false): TileData | undefined {
    if (this.finished?.key === key) {
      const { data } = this.finished;
      this.finished = undefined;
      return data;
    }
    const stepFn = fast && level.buildFastInSteps ? level.buildFastInSteps : level.buildInSteps;
    if (!stepFn) return level.build(column, row);
    let work = this.running.get(key);
    if (!work) {
      work = { key, steps: stepFn.call(level, column, row), from: level.drawnFrom?.(column, row) };
      this.running.set(key, work);
    }
    for (;;) {
      const next = work.steps.next();
      if (next.done) {
        this.running.delete(key);
        return next.value;
      }
      if (spent()) {
        this.partial = work;
        return undefined;
      }
    }
  }

  has(key: number): boolean { return this.running.has(key) || this.finished?.key === key; }

  // Drops the builds under way, as when the map they read has changed.
  clear(): void { this.running.clear(); this.finished = undefined; this.partial = undefined; }
}

// A far block needs one draw, including its pitched roofs. Keep the baked wall colours and window
// parameters, and mark roofs with a negative code for plain lighting. Each building remains one
// contiguous span so cutaways, ghosts and shadow casters all see the same mesh.
function mergeBlock(data: TileData, walls: Float32Array): TileData {
  const count = data.flats.length / 6, merged = new Float32Array(count * 10 + walls.length);
  const spans = new Map<number, TileSpan>();
  let at = 0;
  function append(a: number, b: number, c: number, d: number): void {
    for (let i = a * 6; i < b * 6; i += 6) {
      for (let j = 0; j < 6; j++) merged[at + j] = data.flats[i + j]!;
      // At block scale the courses have faded out. roofInk packs the
      // material and lay as even integers above the three colour channels.
      if (merged[at + 3]! >= 1.5) {
        for (let j = at + 3; j < at + 6; j++) merged[j] = merged[j]! % 2;
      }
      merged[at + 9] = -1;
      at += 10;
    }
    merged.set(walls.subarray(c * 10, d * 10), at);
    at += (d - c) * 10;
  }
  if (data.spans?.size) {
    for (const [id, span] of data.spans) {
      const start = at / 10;
      append(...span);
      spans.set(id, [0, 0, start, at / 10]);
    }
  } else append(0, count, 0, walls.length / 10);
  return { ...data, flats: new Float32Array(0), facades: merged, spans };
}

// A pinned parent can stand in for missing houses at street scale. Keep its original
// materials there and prepare the merged stream only on the first distant view.
export class Resident {
  readonly tile: MapTile;
  used: number;
  usedAt: number;
  readonly from: unknown;
  private readonly until: number;
  private block?: TileData;
  private overview?: MapTile;

  constructor(level: number, column: number, row: number, data: TileData, groundFloats: number, frame: number, until = Infinity, indoor = false, from?: unknown, now = 0) {
    this.used = frame;
    this.usedAt = now;
    this.from = from;
    this.until = until;
    if (data.block && data.facades?.length && data.flats.length) this.block = data;
    this.tile = new MapTile(level, column, row, this.block ? { ...data, block: false } : data, 10, groundFloats, indoor);
  }

  use(frame: number, distant: boolean, scale: number, now = 0): MapTile {
    this.used = frame;
    this.usedAt = now;
    const { tile } = this;
    if (!distant || scale >= this.until) return tile;
    if (this.block) {
      this.overview = new MapTile(tile.level, tile.column, tile.row, this.block, 10, tile.groundFloats, tile.indoor);
      delete this.block;
    }
    return this.overview ?? tile;
  }

  contains(tile: MapTile): boolean { return this.tile === tile || this.overview === tile; }

  release(released: MapTile[]): void {
    released.push(this.tile);
    if (this.overview) released.push(this.overview);
  }
}
