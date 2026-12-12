// One built tile of a map (map-tiles.ts) and the drawing it is built from, and the tile builds a source spreads over
// frames. No DOM and no three.js.
import { inOneStep, type WorkSteps } from "../../core/index.ts";
import type { TileProp } from "./map-tiles-view.ts";

// The vertices a building takes in a tile: flats from, flats to, facades from, facades to.
export type TileSpan = readonly [number, number, number, number];

// A tile's drawing: six-float vertices (x, y, z, r, g, b; a negative blue marks a lamp), ten-float facade vertices
// (facade-shader.ts), seven-float ground vertices (ground-shader.ts) in layers drawn one after another across every
// tile (`layers` holds where each starts, then the end) and, by building, the vertices it takes.
export interface TileData {
  props?: readonly TileProp[];
  flats: Float32Array;
  facades?: Float32Array;
  ground?: Float32Array;
  layers?: readonly number[];
  spans?: ReadonlyMap<number, TileSpan>;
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
  // Where each ground layer starts, in vertices, then where the last ends.
  readonly layers: readonly number[];
  readonly spans: ReadonlyMap<number, TileSpan> | null;
  readonly props: readonly TileProp[];
  private data: TileData | null;
  constructor(level: number, column: number, row: number, data: TileData, facadeFloats = 10, groundFloats = 7) {
    [this.level, this.column, this.row] = [level, column, row];
    this.data = data;
    this.props = data.props ?? [];
    this.flats = data.flats.length / 6;
    this.facades = (data.facades?.length ?? 0) / facadeFloats;
    this.groundFloats = groundFloats;
    this.ground = (data.ground?.length ?? 0) / groundFloats;
    this.layers = this.ground ? data.layers ?? [0, this.ground] : [];
    this.spans = data.spans?.size ? data.spans : null;
  }
  get vertices(): number { return this.flats + this.facades + this.ground + this.props.length * 3; }

  // The vertex arrays, handed over once; null after.
  take(): { flats: Float32Array; facades: Float32Array | null; ground: Float32Array | null } | null {
    const data = this.data;
    this.data = null;
    return data && { flats: data.flats, facades: data.facades?.length ? data.facades : null, ground: data.ground?.length ? data.ground : null };
  }
}

type StepLevel = { build(column: number, row: number): TileData; buildInSteps?(column: number, row: number): WorkSteps<TileData> };

/** A level's tile in its own steps, or in one when it builds a tile at once. */
export const levelSteps = (level: StepLevel, column: number, row: number): WorkSteps<TileData> =>
  level.buildInSteps ? level.buildInSteps(column, row) : inOneStep(() => level.build(column, row));

// The tiles a level builds in steps (`buildInSteps`), each picked up where the last frame's time ran out.
export class TileBuilds {
  private readonly running = new Map<number, WorkSteps<TileData>>();

  private partial: { key: number; steps: WorkSteps<TileData> } | undefined;
  private finished: { key: number; data: TileData } | undefined;

  // Between paints, continue only the tile the latest frame ran out of time drawing.
  // Publication and eviction still happen together in the next frame.
  resume(spent: () => boolean): void {
    const active = this.partial;
    if (!active) return;
    while (!spent()) {
      const next = active.steps.next();
      if (next.done) {
        this.finished = { key: active.key, data: next.value };
        this.running.delete(active.key);
        this.partial = undefined;
        return;
      }
    }
  }

  endSlice(): void { this.partial = undefined; }

  // The tile's drawing, or undefined when `spent` turns true before its last step (it goes on next time).
  build(key: number, level: StepLevel, column: number, row: number, spent: () => boolean): TileData | undefined {
    if (this.finished?.key === key) {
      const { data } = this.finished;
      this.finished = undefined;
      return data;
    }
    if (!level.buildInSteps) return level.build(column, row);
    let steps = this.running.get(key);
    if (!steps) this.running.set(key, steps = level.buildInSteps(column, row));
    for (;;) {
      const next = steps.next();
      if (next.done) {
        this.running.delete(key);
        return next.value;
      }
      if (spent()) {
        this.partial = { key, steps };
        return undefined;
      }
    }
  }

  has(key: number): boolean { return this.running.has(key) || this.finished?.key === key; }

  // Drops the builds under way, as when the map they read has changed.
  clear(): void { this.running.clear(); this.finished = undefined; this.partial = undefined; }
}
