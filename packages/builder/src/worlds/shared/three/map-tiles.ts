// Real-map quadtree of square tiles in levels of detail (no DOM, no three.js).
// Culls offscreen tiles, builds missing ones near center within a time slice, evicts LRU under a vertex budget,
// and draws coarser stand-in tiles while finer children are pending or building.
import type { AxisView, Vec3 } from "../layout/index.ts";
import type { WorkSteps } from "../../core/index.ts";
import { casterView, castsIntoView, EyeTiles, keysAround, orderedBuildQueue, parallelVisible, sortRankedKeys, velocityTarget, visibleChildren, type TileBox } from "./map-tiles-view.ts";
import { viewMeshShare } from "./impostor-view.ts";
import { TileFades, TileReplacements } from "./map-tiles-fade.ts";
import { MapTile, Resident, TileBuilds, type TileData, type TileStats } from "./map-tile.ts";

export { MapTile, levelSteps, type TileData, type TileSpan, type TileStats } from "./map-tile.ts";
export type { TileBox } from "./map-tiles-view.ts";
export type { LightMap } from "./light-map.ts";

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

// What a frame draws, in level order, and the tiles dropped since the last frame, whose GPU buffers can go. A tile
// in `fades` is crossfading between levels (map-tiles-fade.ts): its lodFade share, 0 to leave it out this frame.
export interface TileFrame {
  tiles: readonly MapTile[];
  shadowTiles?: readonly MapTile[];
  released: readonly MapTile[];
  fades?: ReadonlyMap<MapTile, number>;
}

export interface TileOptions {
  // Most vertices kept at once.
  budget?: number;
  // Milliseconds of building per frame: one tile always, no other a typical build would carry past it.
  slice?: number;
  // Frames a tile may go undrawn before it is dropped even under the budget.
  idle?: number;
  // Milliseconds a tile takes to fade in or out when the level of detail changes; 0 swaps at once.
  fade?: number;
  // When true (software rasterizers with multi-second frames), run multiple idle steps within the frame slice.
  drainIdle?: boolean;
  now?: () => number;
}

// Keys pack the level over the tile's place in it.
const LEVEL = 1 << 22, FINE_IDLE_MS = 2_000;

export class MapTiles {
  private current: TileSource;
  get source(): TileSource { return this.current; }
  private budget: number; private cover = false;
  private readonly slice: number; private readonly idle: number;
  private readonly drainIdle: boolean;
  private readonly now: () => number;
  private readonly resident = new Map<number, Resident>();
  private readonly building = new TileBuilds();
  // Tiles drawn from what has changed since, and the ones replaced, which the frame that built the new ones still drew.
  private readonly stale = new Set<number>();
  private readonly replaced = new TileReplacements();
  private readonly street: EyeTiles[] = [];
  private readonly boxes = new Map<number, TileBox | null>();
  private readonly grids: { columns: number; rows: number }[];
  // Fixed looks pin parent levels. Automatic views keep visible coverage and can evict unseen parents.
  private readonly pinned: Set<number>;
  private readonly fades: TileFades<MapTile> | null;
  private ready: boolean;
  private warmed = false;
  private yielded = false;
  private boxGeneration = 0;
  private frameNumber = 0;
  private total = 0; private waiting = 0; private builds = 0;
  // The longest and the typical (running average) tile build, in milliseconds.
  private worst = 0; private typical = 0;
  private lastFocus: readonly [number, number] | null = null;
  private lastSweep = -Infinity;

  constructor(source: TileSource, { budget = 3_500_000, slice = 4, idle = 300, fade = 0, drainIdle = false, now = () => globalThis.performance.now() }: TileOptions = {}) {
    this.current = source;
    this.budget = budget;
    this.slice = slice;
    this.idle = idle;
    this.drainIdle = drainIdle;
    this.now = now;
    this.ready = !source.prepare;
    this.grids = source.levels.map(({ size }) => ({
      columns: Math.max(1, Math.ceil(source.width / size)), rows: Math.max(1, Math.ceil(source.depth / size)),
    }));
    this.pinned = new Set(source.levels.flatMap((level) => level.standIn === undefined ? [] : [level.standIn]));
    this.fades = fade > 0 ? new TileFades<MapTile>(fade, (key) => Math.floor(key / LEVEL), source.levels) : null;
  }

  get pending(): number { return this.waiting; }
  // Surveyed roofs use the same grid. Keep drawing each tile until its replacement is complete.
  refine(prepared: TileSource): void {
    this.building.clear();
    this.current = prepared; this.replaced.surveyed = true;
    this.boxGeneration = NaN;
    for (const key of this.resident.keys()) if (!prepared.levels[Math.floor(key / LEVEL)]?.keepOnRoofChange) this.stale.add(key);
  }

  stats(): TileStats {
    return { resident: this.resident.size, vertices: this.total, pending: this.waiting + (this.source.arriving?.() ? 1 : 0), built: this.builds, slowest: this.worst };
  }

  resumeBuild(spent: () => boolean): void { this.building.resume(spent); }

  // The tiles to draw in a view, building a few more.
  frame(view: AxisView, slice = this.slice, sun?: Vec3, district = true, budget = this.budget, cover = false): TileFrame {
    this.budget = budget; this.cover = cover;
    const frame = ++this.frameNumber, start = this.now(), released: MapTile[] = [];
    this.waiting = 0;
    this.building.endSlice();
    // The first frame is a view's first paint, which has enough to do: the work every tile needs starts with the next.
    if (!this.ready && (frame === 1 || !this.prepare(start, slice))) {
      this.waiting = 1;
      return { tiles: [], released };
    }
    if (this.source.step) this.source.step.call(this.source, start + slice);
    if (district && this.source.approach) this.source.approach.call(this.source);
    const generation = this.source.generation?.call(this.source) ?? 0;
    if (generation !== this.boxGeneration) {
      this.boxGeneration = generation;
      this.boxes.clear();
      this.street.length = 0;
      this.building.invalidate(key => this.drawnFrom(key));
      for (const [key, held] of this.resident) if (held.from !== this.drawnFrom(key)) this.stale.add(key);
    }
    const tiles = new Set<MapTile>(), coverRanked: [number, number, number][] = [], later: number[] = [];
    const destRanked: [number, number, number][] = [], warm: number[] = [];
    const drawn = new Map<number, MapTile>(), seen = new Set<number>(), levels = new Set<number>();
    const distant = viewMeshShare(view.scale, view.front[1]) < 1;
    const use = (key: number): MapTile | undefined => this.resident.get(key)?.use(frame, distant, view.perspective ? 0 : view.scale, start);
    const draw = (key: number, tile: MapTile | undefined): void => void (tile && tiles.add(tile) && drawn.set(key, tile));
    const isCoarse = (i: number): boolean => this.pinned.has(i) || (i === 0 && this.source.levels[0]!.from === 0 && !this.source.levels[0]!.shadowTop);
    const queueKeys = (keys: readonly number[], levelIndex: number, out: number[], ranked?: [number, number, number][]): void => {
      keys.forEach((key, rank) => { if (this.boxOf(key) && !use(key) && !this.isPending(key)) { if (ranked) ranked.push([rank, levelIndex, key]); else out.push(key); } });
    };
    const warmAround = (i: number, x: number, z: number, pad: number, out: number[], ranked?: [number, number, number][]): void => {
      const { columns, rows } = this.grids[i]!;
      queueKeys(keysAround(i * LEVEL, this.source.left, this.source.near, this.source.levels[i]!.size, columns, rows, x, z, pad), i, out, ranked);
    };
    // A real eye sees near ground large and far ground small: a level draws over the stretch of distance its zoom range
    // spans there (eyeScale), instead of everywhere at once.
    const eye = view.perspective, nearest = eye ? eye.focal / eye.far : view.scale, farthest = eye ? Infinity : view.scale;
    const ahead = !view.headingTo && !eye?.walkingTo && cover ? velocityTarget(this.lastFocus, view) : null;
    if (ahead) this.lastFocus = ahead.focus;
    // Warm the destination during flight or descent, and keep nearby tiles behind the eye for a turn or step back.
    this.source.levels.forEach((level, index) => {
      if (level.district && !district) return;
      const coarse = isCoarse(index);
      if (view.headingTo) {
        if (coarse) queueKeys(this.visible(index, view.headingTo), index, warm, destRanked);
        else if (view.headingTo.scale >= level.from && view.headingTo.scale < (level.until ?? Infinity)) queueKeys(this.visible(index, view.headingTo), index, warm);
      }
      if (eye?.walkingTo) {
        const [wx, , wz] = eye.walkingTo;
        if (coarse) warmAround(index, wx, wz, Math.max(15, level.size * .6), warm, destRanked);
        if (level.until === undefined) warmAround(index, wx, wz, 15, warm);
      } else if (ahead?.ahead && coarse) warmAround(index, ahead.ahead[0], ahead.ahead[1], level.size * .5, warm);
      if (eye && level.maxEyeY !== undefined && (eye.eye[1] ?? 0) > level.maxEyeY) return;
      if (farthest < level.from || nearest >= (level.until ?? Infinity)) return;
      const visible = this.visible(index, view);
      levels.add(index);
      for (const key of visible) seen.add(key);
      if (level.standIn === undefined) {
        const goFirst = level.first || (cover && level.from === 0) || (this.pinned.size > 0 && coarse);
        visible.forEach((key, rank) => {
          const tile = use(key);
          if (tile) draw(key, tile);
          else if (this.isPending(key)) this.waiting++;
          else if (goFirst) coverRanked.push([rank, index, key]); else later.push(key);
        });
        return;
      }
      // Children grouped by the parent tile that stands in for them, nearest first.
      const families = new Map<number, number[]>();
      for (const key of visible) {
        const parent = this.parent(key, level.standIn), family = families.get(parent);
        if (family) family.push(key); else families.set(parent, [key]);
      }
      let familyRank = 0;
      for (const [parent, raw] of families) {
        const rank = familyRank++, prev = drawn.get(parent);
        const children = eye && prev ? this.childrenOf(parent, index, level.standIn, view, raw) : raw;
        for (const key of children) seen.add(key);
        const built = children.map(use);
        if (built.every(Boolean)) {
          if (prev) { tiles.delete(prev); drawn.delete(parent); seen.delete(parent); }
          built.forEach((tile, i) => draw(children[i]!, tile));
          continue;
        }
        const stand = this.boxOf(parent) ? use(parent) : undefined;
        if (stand) draw(parent, stand);
        else { built.forEach((tile, i) => draw(children[i]!, tile)); if (this.boxOf(parent)) coverRanked.push([rank, level.standIn, parent]); }
        children.forEach((key, i) => { if (!built[i]) { if (this.isPending(key)) this.waiting++; else later.push(key); } });
      }
    });
    const coverMissing = [...sortRankedKeys(destRanked), ...sortRankedKeys(coverRanked)];
    const staleFirst = [...drawn.keys()].filter((key) => this.stale.has(key));
    // Camera tiles and their stand-ins take priority. Extra casters share the cache and build
    // budget, but never participate in camera LOD, crossfades, reflections or occlusion.
    if (sun && this.total > this.budget && (coverMissing.length || staleFirst.length || later.length)) this.evict(frame, released, start);
    const extra: MapTile[] = [], missing: number[] = [];
    if (sun) for (const index of levels) {
      const level = this.source.levels[index]!;
      if (!level.shadowTop || view.scale < level.from || view.scale >= (level.until ?? Infinity)) continue;
      for (const key of this.visible(index, casterView(view, sun, level.floor, level.ceiling))) {
        if (seen.has(key) || drawn.has(key)) continue;
        const place = key % LEVEL, { columns } = this.grids[index]!;
        const top = level.shadowTop(place % columns, Math.floor(place / columns));
        if (!castsIntoView(view, sun, this.boxOf(key)!, level.floor, top)) continue;
        const tile = use(key);
        if (tile) extra.push(tile);
        else if (this.isPending(key)) this.waiting++;
        else missing.push(key);
      }
    }
    // A stand-in builds past the budget: over it, the tiles it stands for stay unbuilt and it draws in their place.
    let full = this.evict(frame, released, start, district), made = 0, spent = false;
    const coverSet = new Set(coverMissing), standIns = new Set([...coverMissing, ...staleFirst]);
    const coverSlice = cover && coverMissing.length ? Math.max(slice, 12) : slice;
    const over = (limit = slice): boolean => this.now() - start > limit;
    const queue = orderedBuildQueue([coverMissing, staleFirst, warm, later], key => this.building.has(key));
    // If indexing spent this frame, keep drawing the coarse map. Never defer twice in a row.
    this.yielded = !this.yielded && !coverMissing.length && !staleFirst.length && !!tiles.size && !!(queue.length || missing.length) && over();
    spent = this.yielded;
    for (const key of queue.concat(missing)) {
      const old = this.resident.get(key);
      if (old && !this.stale.has(key)) continue;
      const limit = coverSet.has(key) ? coverSlice : slice;
      if ((full && !standIns.has(key)) || spent || (made && this.now() - start + this.typical > limit)) {
        if (!full || standIns.has(key)) this.waiting++;
        continue;
      }
      const level = Math.floor(key / LEVEL), place = key % LEVEL, { columns } = this.grids[level]!;
      const column = place % columns, row = Math.floor(place / columns), spec = this.source.levels[level]!;
      const fast = Boolean(cover && !old && spec.buildFastInSteps);
      const began = this.now(), data = this.building.build(key, spec, column, row, () => over(limit), fast);
      const took = this.now() - began; this.worst = Math.max(this.worst, took);
      // A tile built in steps whose slice ran out goes on in the next frame.
      if (!data) { spent = true; this.waiting++; continue; }
      const held = new Resident(level, column, row, data, this.source.groundFloats ?? 7, frame, spec.until, !!spec.indoor, this.drawnFrom(key), start);
      this.typical = this.builds ? this.typical * .8 + took * .2 : took;
      this.builds++;
      made++;
      if (old) this.replaced.retain(key, old, drawn.get(key));
      if (fast) this.stale.add(key); else this.stale.delete(key);
      this.resident.set(key, held);
      this.total += held.tile.vertices - (old?.tile.vertices ?? 0);
      full = this.evict(frame, released, start, district);
    }
    // With every tile in view built, the source takes a step of what its tiles will want next.
    if (!made && !this.waiting && this.source.idle && !this.warmed) {
      const began = this.now();
      do { this.warmed = this.source.idle.call(this.source); }
      while (!this.warmed && this.drainIdle && this.now() - start < slice);
      this.worst = Math.max(this.worst, this.now() - began);
      if (!this.warmed) this.waiting++;
    }
    // Tiles built this frame draw from the next, when the tiles they stand with are known.
    this.waiting += made;
    const fades = this.fades?.frame(this.now(), { drawn, seen, levels }, tiles, use);
    if (this.replaced.frame(this.now(), drawn, tiles, fades, released) || this.fades?.busy) this.waiting++;
    if (this.source.onTileDrawn) for (const [key, tile] of drawn) {
      const current = this.resident.get(key);
      if (current?.contains(tile) && !this.stale.has(key)) this.source.onTileDrawn(tile.level, tile.column, tile.row);
    }
    const visible = [...tiles];
    if (fades) visible.sort((a, b) => a.level - b.level);
    return { tiles: visible, released, ...(fades && { fades }),
      ...(extra.length && { shadowTiles: extra.filter(tile => !tiles.has(tile)) }) };
  }

  // Every tile still held, now dropped.
  clear(): MapTile[] {
    const tiles: MapTile[] = [];
    this.replaced.clear(tiles);
    for (const held of this.resident.values()) held.release(tiles);
    this.resident.clear();
    this.stale.clear();
    this.building.clear();
    this.fades?.clear();
    this.yielded = false;
    this.lastFocus = null;
    this.total = this.waiting = 0;
    return tiles;
  }

  private prepare(start: number, slice: number): boolean {
    const prepare = this.source.prepare;
    if (!prepare) return (this.ready = true);
    do {
      const began = this.now();
      this.ready = prepare.call(this.source);
      this.worst = Math.max(this.worst, this.now() - began);
    } while (!this.ready && this.now() - start < slice);
    return this.ready;
  }

  // Drop idle fine tiles first, then LRU fine tiles; coarse coverage only evicts under budget pressure.
  private evict(frame: number, released: MapTile[], now: number, district = true): boolean {
    if (this.total <= this.budget && frame % 30 && (!this.cover || now - this.lastSweep < 1000)) return false;
    this.lastSweep = now;
    if (this.cover && !district) this.source.sweep?.call(this.source, FINE_IDLE_MS);
    const coarse = (k: number): boolean => { const l = Math.floor(k / LEVEL); return this.pinned.has(l) || (this.cover && l === 0 && this.source.levels[0]!.from === 0 && !this.source.levels[0]!.shadowTop); };
    const staleFine = (h: Resident): boolean => frame - h.used > this.idle || (this.cover && now - h.usedAt >= FINE_IDLE_MS);
    const old = [...this.resident].filter(([k, h]) => h.used < frame && (this.cover || !this.pinned.has(Math.floor(k / LEVEL)))).sort((a, b) => +coarse(a[0]) - +coarse(b[0]) || a[1].used - b[1].used);
    for (const [key, held] of old) {
      if (this.total <= this.budget && (coarse(key) || !staleFine(held))) break;
      this.resident.delete(key); this.stale.delete(key); this.total -= held.tile.vertices; held.release(released);
    }
    return this.total > this.budget;
  }

  private drawnFrom(key: number): unknown {
    const level = this.source.levels[Math.floor(key / LEVEL)]!, place = key % LEVEL, { columns } = this.grids[Math.floor(key / LEVEL)]!;
    return level.drawnFrom?.(place % columns, Math.floor(place / columns));
  }

  private isPending(key: number): boolean {
    const level = Math.floor(key / LEVEL), pending = this.source.levels[level]!.pending;
    if (!pending) return false;
    const place = key % LEVEL, { columns } = this.grids[level]!;
    return pending.call(this.source.levels[level], place % columns, Math.floor(place / columns));
  }

  // The key of the tile of level `to` holding a tile's middle.
  private parent(key: number, to: number): number {
    const from = Math.floor(key / LEVEL), place = key % LEVEL, { columns } = this.grids[from]!;
    const ratio = this.source.levels[from]!.size / this.source.levels[to]!.size;
    return to * LEVEL + Math.floor((Math.floor(place / columns) + 0.5) * ratio) * this.grids[to]!.columns + Math.floor((place % columns + 0.5) * ratio);
  }
  private childrenOf(parent: number, child: number, from: number, view: AxisView, fallback: number[]): number[] {
    const { floor, ceiling, size } = this.source.levels[child]!, { columns, rows } = this.grids[child]!;
    const place = parent % LEVEL, pCols = this.grids[from]!.columns, ratio = Math.max(1, Math.round(this.source.levels[from]!.size / size));
    const found = visibleChildren(view, place % pCols, Math.floor(place / pCols), ratio, columns, rows, child * LEVEL, floor, ceiling, k => this.boxOf(k));
    return found.length ? found : fallback;
  }

  private boxOf(key: number): TileBox | null {
    let box = this.boxes.get(key);
    if (box === undefined) {
      const level = Math.floor(key / LEVEL), place = key % LEVEL, { columns } = this.grids[level]!;
      this.boxes.set(key, (box = this.source.levels[level]!.box(place % columns, Math.floor(place / columns))));
    }
    return box;
  }

  // Keys of a level's tiles whose box lands on the canvas, nearest the middle first.
  private visible(level: number, view: AxisView): number[] {
    const { floor, ceiling, from, size } = this.source.levels[level]!, { columns, rows } = this.grids[level]!;
    if (view.perspective) {
      const grid = this.street[level] ??= new EyeTiles(level * LEVEL, columns, rows, key => this.boxOf(key));
      return grid.visible(view, floor, ceiling, from);
    }
    return parallelVisible(view, level * LEVEL, this.source.left, this.source.near, size, columns, rows, floor, ceiling, key => this.boxOf(key));
  }
}
