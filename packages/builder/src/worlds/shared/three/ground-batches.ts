// The ground stencil makes order significant, even between tiles of the same layer. Put ground tiles (flat 7-float
// and terrain 10-float) in shared vertex buffers per layout and submit consecutive ranges in their original order.
// Overflow keeps its individual buffer. The shared store is bounded, allocated only on first use and recycled on eviction.
import { BufferGeometry, DynamicDrawUsage, InterleavedBuffer, InterleavedBufferAttribute, Mesh, type Material } from "three";
import { groundFloats, groundLayout, terrainGroundFloats, terrainGroundLayout, topFirstGround } from "./ground-shader.ts";
import type { MapTile } from "./map-tile.ts";
import { fresh } from "./scene-renderer-parts.ts";

type Context = WebGLRenderingContext | WebGL2RenderingContext;
interface Space { start: number; count: number }

// Three sets all state and draws the first range. The rest use that same program, VAO and transform.
// No GL state changes in the callback, including on browsers without WEBGL_multi_draw.
export class GroundRun extends Mesh<BufferGeometry, Material> {
  private starts = new Int32Array(32);
  private counts = new Int32Array(32);
  size = 0;
  lift = 0;
  multi: WEBGL_multi_draw | null;

  constructor(geometry: BufferGeometry, material: Material, gl: Context, multi: WEBGL_multi_draw | null) {
    super(geometry, material);
    fresh(this);
    this.multi = multi;
    this.onBeforeRender = () => this.geometry.setDrawRange(this.starts[0]!, this.counts[0]!);
    this.onAfterRender = () => {
      if (this.size < 2) return;
      if (this.multi) this.multi.multiDrawArraysWEBGL(gl.TRIANGLES, this.starts, 1, this.counts, 1, this.size - 1);
      else for (let i = 1; i < this.size; i++) gl.drawArrays(gl.TRIANGLES, this.starts[i]!, this.counts[i]!);
    };
  }

  append(start: number, count: number): void {
    if (this.size === this.starts.length) {
      const starts = new Int32Array(this.size * 2), counts = new Int32Array(this.size * 2);
      starts.set(this.starts); counts.set(this.counts);
      this.starts = starts; this.counts = counts;
    }
    this.starts[this.size] = start;
    this.counts[this.size++] = count;
  }
}

// Grow in fixed vertex pages. A small scene pays for one page, and a large scene never uploads the
// whole city's empty capacity in the same frame.
type GroundLayout = typeof groundLayout | typeof terrainGroundLayout;

const EMPTY = new Float32Array();

class Page {
  readonly geometry = new BufferGeometry();
  readonly buffer: InterleavedBuffer;
  private readonly free: Space[];
  private staging?: WeakRef<Float32Array>;

  constructor(capacity: number, floats: number, layout: GroundLayout) {
    this.free = [{ start: 0, count: capacity }];
    const buffer = this.buffer = new InterleavedBuffer(new Float32Array(capacity * floats), floats);
    buffer.setUsage(DynamicDrawUsage);
    buffer.onUpload(() => {
      buffer.clearUpdateRanges();
      this.staging = new WeakRef(buffer.array as Float32Array);
      buffer.array = EMPTY;
    });
    let offset = 0;
    for (const [name, width] of layout) {
      this.geometry.setAttribute(name, new InterleavedBufferAttribute(buffer, width, offset));
      offset += width;
    }
  }

  store(tile: MapTile, vertices: Float32Array): number | undefined {
    const slot = this.free.findIndex(s => s.count >= tile.ground);
    if (slot < 0) return;
    const buffer = this.buffer, space = this.free[slot]!, first = space.start * buffer.stride;
    // After the first upload only the changed ranges go to the GPU. Keep the same page
    // size for updates, but let the staging array go between bursts of tile arrivals.
    if (!buffer.array.length) buffer.array = this.staging?.deref() ?? new Float32Array(buffer.count * buffer.stride);
    topFirstGround(vertices, tile.layers, buffer.stride, buffer.array as Float32Array, first);
    buffer.addUpdateRange(first, vertices.length);
    buffer.needsUpdate = true;
    const start = space.start;
    space.start += tile.ground;
    space.count -= tile.ground;
    if (!space.count) this.free.splice(slot, 1);
    return start;
  }

  drop(tile: MapTile, start: number): void {
    let i = 0;
    while (i < this.free.length && this.free[i]!.start < start) i++;
    const left = this.free[i - 1], right = this.free[i];
    const space = { start, count: tile.ground };
    if (right && start + space.count === right.start) {
      space.count += right.count;
      this.free.splice(i, 1);
    }
    if (left && left.start + left.count === start) left.count += space.count;
    else this.free.splice(i, 0, space);
  }

  get empty(): boolean {
    // Adjacent spaces coalesce on drop, so a completely free page has one full-length span.
    return this.free[0]?.count === this.buffer.count;
  }
}

export class GroundBatches {
  private readonly gl: Context;
  private multi: WEBGL_multi_draw | null = null;
  private readonly capacity: number;
  private readonly limit: number;
  private readonly pages: Page[] = [];
  private readonly offsets = new Map<MapTile, { page: Page; start: number }>();
  private readonly runs: GroundRun[] = [];
  private used = 0;
  private active: GroundRun | null = null;

  constructor(gl: Context, capacity = 1 << 18, limit = 6) {
    this.gl = gl;
    this.capacity = capacity;
    this.limit = limit;
  }

  store(tile: MapTile, vertices: Float32Array): boolean {
    const floats = tile.groundFloats;
    const layout = floats === groundFloats ? groundLayout : floats === terrainGroundFloats ? terrainGroundLayout : null;
    if (!layout || !tile.ground || tile.ground > this.capacity) return false;
    for (const page of this.pages) {
      if (page.buffer.stride !== floats) continue;
      const start = page.store(tile, vertices);
      if (start === undefined) continue;
      this.offsets.set(tile, { page, start });
      return true;
    }
    if (this.pages.length >= this.limit) return false;
    const page = new Page(this.capacity, floats, layout);
    this.pages.push(page);
    const start = page.store(tile, vertices);
    if (start === undefined) return false;
    this.offsets.set(tile, { page, start });
    return true;
  }

  drop(tile: MapTile): void {
    const held = this.offsets.get(tile);
    if (!held) return;
    held.page.drop(tile, held.start);
    this.offsets.delete(tile);
    if (held.page.empty) {
      held.page.geometry.dispose();
      const idx = this.pages.indexOf(held.page);
      if (idx >= 0) this.pages.splice(idx, 1);
    }
  }

  // After a lost context comes back its extension is another object, and the old one draws nothing. So each picture asks.
  begin(): void {
    this.used = 0;
    this.active = null;
    this.multi = this.gl.getExtension("WEBGL_multi_draw");
  }

  // A standalone draw ends the preceding batch, even when the next one has the same material.
  add(tile: MapTile, from: number, count: number, material: Material, lift: number, emit: (mesh: GroundRun) => void): boolean {
    const base = this.offsets.get(tile);
    if (base === undefined) { this.active = null; return false; }
    const geometry = base.page.geometry;
    if (this.active?.geometry !== geometry || this.active.material !== material || this.active.lift !== lift) {
      const run = this.runs[this.used++] ??= new GroundRun(geometry, material, this.gl, this.multi);
      run.geometry = geometry;
      run.multi = this.multi;
      run.size = 0;
      run.material = material;
      run.lift = lift;
      run.matrix.makeTranslation(0, lift, 0);
      this.active = run;
      emit(run);
    }
    this.active.append(base.start + from, count);
    return true;
  }

  dispose(): void { for (const page of this.pages) page.geometry.dispose(); }
}
