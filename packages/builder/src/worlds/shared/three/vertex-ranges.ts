// One interleaved vertex array on the GPU, drawn as any number of ranges in one frame. Each range is its
// own geometry over the same buffer, so parts of one model can draw at different opacities and between
// other draws. The ranges are only ever disposed together, which frees the shared buffer exactly once
// and leaves no vertex array object pointing at a deleted buffer.
import { BufferAttribute, BufferGeometry, InterleavedBuffer, InterleavedBufferAttribute } from "three";

// Attribute name and its float count, in the order they sit in each vertex.
export type VertexLayout = readonly (readonly [name: string, size: number])[];

import { RemadeVertices } from "./remade-vertices.ts";
import type { DrawnVertices, Span } from "./scene-frame.ts";

// Ranges drawn whole, or around the vertex spans (in order, apart) left out of them.
export function around(ranges: VertexRanges, count: number, holes: readonly Span[]): BufferGeometry[] {
  const parts: BufferGeometry[] = [];
  let at = 0;
  for (const [from, to] of holes) {
    if (from > at) parts.push(ranges.range(at, from - at));
    at = Math.max(at, to);
  }
  if (at < count) parts.push(ranges.range(at, count - at));
  return parts;
}

const EMPTY = new Float32Array(0);

export class VertexRanges {
  private buffer: InterleavedBuffer | null = null;
  private index: BufferAttribute | null = null;
  private readonly plain: BufferGeometry[] = [];
  private readonly indexed: BufferGeometry[] = [];
  private usedPlain = 0;
  private usedIndexed = 0;
  private readonly stride: number;
  private readonly layout: VertexLayout;

  constructor(layout: VertexLayout) {
    this.layout = layout;
    this.stride = layout.reduce((sum, [, size]) => sum + size, 0);
  }

  // Draws `data` from now on. A different array replaces the GPU buffer; the same one is uploaded again
  // (up to `floats`) only when `changed`.
  load(data: Float32Array, changed = false, floats = data.length): void {
    if (this.buffer?.array !== data) {
      this.release();
      this.buffer = new InterleavedBuffer(data, this.stride);
    } else if (changed) {
      this.buffer.clearUpdateRanges();
      this.buffer.addUpdateRange(0, floats);
      this.buffer.needsUpdate = true;
    }
  }

  // Lets go of the loaded array once it is on the GPU; the ranges keep drawing, and nothing may load or upload it again.
  dropAfterUpload(dropped?: () => void): void {
    const buffer = this.buffer;
    buffer?.onUpload(() => {
      buffer.array = EMPTY;
      dropped?.();
    });
  }

  // An element index for indexed ranges, with the same replace or upload rule as load.
  loadIndex(indices: Uint32Array, changed = false): void {
    if (this.index?.array !== indices) {
      const data = this.buffer?.array;
      this.release();
      if (data instanceof Float32Array) this.buffer = new InterleavedBuffer(data, this.stride);
      this.index = new BufferAttribute(indices, 1);
    } else if (changed) this.index.needsUpdate = true;
  }

  // Starts a frame: ranges are handed out again from the first.
  begin(): void {
    this.usedPlain = this.usedIndexed = 0;
  }

  // Vertices [start, start + count), or with indexed, those the index lists in [start, start + count).
  range(start: number, count: number, indexed = false): BufferGeometry {
    const pool = indexed ? this.indexed : this.plain;
    const slot = indexed ? this.usedIndexed++ : this.usedPlain++;
    let geometry = pool[slot];
    if (!geometry) {
      geometry = this.view();
      if (indexed && this.index) geometry.setIndex(this.index);
      pool[slot] = geometry;
    }
    geometry.setDrawRange(start, count);
    return geometry;
  }

  // Disposes every range, which frees the buffer and index on the GPU.
  release(): void {
    for (const geometry of [...this.plain, ...this.indexed]) geometry.dispose();
    this.plain.length = this.indexed.length = 0;
    this.buffer = null;
    this.index = null;
  }

  private view(): BufferGeometry {
    const geometry = new BufferGeometry();
    if (!this.buffer) throw Error("VertexRanges has no vertices loaded");
    let offset = 0;
    for (const [name, size] of this.layout) {
      geometry.setAttribute(name, new InterleavedBufferAttribute(this.buffer, size, offset));
      offset += size;
    }
    return geometry;
  }
}

const MODEL_IDLE_MS = 12_000;
interface Model { readonly ranges: VertexRanges; readonly layout: VertexLayout; last: number; lastTime: number }

// An array keeps the layout it was first drawn with. Release its GPU buffers after 30 idle frames or 12 idle seconds.
// The page has no copy of remade vertices, so the last ones of each layout stay on the GPU until others take their place:
// coming out of a house must not wait for a whole city to be made again.
export class ModelRanges {
  private readonly layout: VertexLayout;
  private readonly canvas: EventTarget;
  private readonly models = new Map<DrawnVertices, Model>();
  private readonly stays = new Map<VertexLayout, RemadeVertices>();
  private frame = 0;
  private idleTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(layout: VertexLayout, canvas: EventTarget) {
    this.layout = layout;
    this.canvas = canvas;
    canvas.addEventListener("webglcontextrestored", this.restore);
  }

  begin(): void { this.frame++; }

  get(vertices: DrawnVertices, layout = this.layout): VertexRanges {
    let entry = this.models.get(vertices);
    if (!entry) {
      const ranges = new VertexRanges(layout);
      if (vertices instanceof RemadeVertices) {
        ranges.load(vertices.read());
        ranges.dropAfterUpload(() => vertices.drop());
      } else ranges.load(vertices);
      this.models.set(vertices, entry = { ranges, layout, last: -1, lastTime: performance.now() });
    }
    if (entry.last !== this.frame) {
      entry.last = this.frame;
      entry.lastTime = performance.now();
      entry.ranges.begin();
      if (vertices instanceof RemadeVertices) this.stays.set(entry.layout, vertices);
    }
    return entry.ranges;
  }

  retain(vertices: DrawnVertices): boolean {
    const entry = this.models.get(vertices);
    if (!entry) return false;
    entry.last = this.frame;
    entry.lastTime = performance.now();
    return true;
  }

  // After a graphics reset the GPU is empty: remade vertices are made and uploaded again when next drawn. three.js sends
  // the plain arrays again by itself.
  private readonly restore = (): void => {
    for (const [vertices, entry] of this.models) if (vertices instanceof RemadeVertices) this.drop(vertices, entry);
  };

  end(immediate = false): void {
    let hasIdle = false;
    for (const [vertices, entry] of this.models) {
      if (entry.last === this.frame || this.stays.get(entry.layout) === vertices) continue;
      if (immediate || this.frame - entry.last > 30) this.drop(vertices, entry);
      else hasIdle = true;
    }
    if (!hasIdle) { clearTimeout(this.idleTimer); this.idleTimer = undefined; }
    else this.idleTimer ??= setTimeout(() => this.sweepIdle(), MODEL_IDLE_MS);
  }

  private sweepIdle(): void {
    this.idleTimer = undefined;
    const now = performance.now();
    let nextWait = Infinity;
    for (const [vertices, entry] of this.models) {
      if (entry.last >= this.frame || this.stays.get(entry.layout) === vertices) continue;
      const age = now - entry.lastTime;
      if (age >= MODEL_IDLE_MS - 50) this.drop(vertices, entry);
      else nextWait = Math.min(nextWait, MODEL_IDLE_MS - age);
    }
    if (Number.isFinite(nextWait)) this.idleTimer = setTimeout(() => this.sweepIdle(), Math.max(100, nextWait));
  }

  private drop(vertices: DrawnVertices, { ranges }: Model): void {
    ranges.release();
    this.models.delete(vertices);
  }

  dispose(): void {
    this.canvas.removeEventListener("webglcontextrestored", this.restore);
    clearTimeout(this.idleTimer); this.idleTimer = undefined;
    for (const { ranges } of this.models.values()) ranges.release();
    this.models.clear();
    this.stays.clear();
  }
}
