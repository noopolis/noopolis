// A real map around a scene, drawn as a quadtree of square tiles in levels of detail. Each level splits the map into
// tiles of its own size (each a half or a quarter of the coarser one's, from the same corner) and draws between two
// zooms; a level that stands in for a finer one draws its tile while any of that tile's children in view is still
// missing, so the map never shows a hole. The painter keeps one MapTiles per source and asks it each frame for the
// tiles in view: it culls tiles whose box leaves the canvas, builds the missing ones nearest the middle of the screen
// first within a time slice, and keeps the built ones in a least-recently-drawn set under a vertex budget. Each
// tile's vertex arrays go to the renderer once; the tiles it drops are handed back so the renderer frees their GPU
// buffers at once. A source may stream its map in: a tile it cannot build yet is pending, and the coarser tile that
// stands in for it draws until it can. No DOM and no three.js.
import type { AxisView, Vec3 } from "../layout/index.ts";
import type { WorkSteps } from "../../core/index.ts";
import { casterView, castsIntoView, EyeTiles, parallelDistance, viewFootprint, visibleChildren, type TileBox } from "./map-tiles-view.ts";
import { TileFades } from "./map-tiles-fade.ts";
import { MapTile, TileBuilds, type TileData } from "./map-tile.ts";

export { MapTile, levelSteps, type TileData, type TileSpan } from "./map-tile.ts";

export type { TileBox } from "./map-tiles-view.ts";
// The night light of a map baked once into a four-channel texture over its ground: the light the lamps and the red
// windows throw on the ground round them (first and second), sampled by every lit surface by its x and z, and where
// those lights themselves are (third and fourth), which the water mirrors.
export interface LightMap {
  readonly width: number;
  readonly height: number;
  // Row by row from the near left corner, four bytes a texel.
  readonly data: Uint8Array;
  // The ground it spans: left, near, width and depth in units, and the ground's height.
  readonly frame: readonly [number, number, number, number];
  readonly floor: number;
  // How high over the ground the lamp heads and the accent windows of the last two channels shine.
  readonly sources: readonly [lamps: number, red: number];
  // RGB colour of the city's signature night light (defaults to Amsterdam red [1, 0.07, 0.16]).
  readonly accent?: readonly [number, number, number];
}

export interface TileLevel {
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
  readonly indoor?: boolean;
  // The ground a tile's drawing covers (its square and whatever overhangs it), or null when it draws nothing.
  box(column: number, row: number): TileBox | null;
  // The same drawing for the same tile every time, and optionally the same in steps, which the frames' slices share.
  build(column: number, row: number): TileData;
  buildInSteps?(column: number, row: number): WorkSteps<TileData>;
  // True while a tile's part of the map is still on its way (asking for it); its stand-in draws meanwhile.
  pending?(column: number, row: number): boolean;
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
  // A count that changes whenever tile boxes may have changed (a part of the map came in or went).
  generation?(): number;
}

// What a frame draws, in level order, and the tiles dropped since the last frame, whose GPU buffers can go. A tile
// in `fades` is crossfading between levels (map-tiles-fade.ts): its lodFade share, 0 to leave it out this frame.
export interface TileFrame {
  tiles: readonly MapTile[];
  shadowTiles?: readonly MapTile[];
  released: readonly MapTile[];
  fades?: ReadonlyMap<MapTile, number>;
}

export interface TileStats {
  resident: number;
  vertices: number;
  // Tiles in view still to build or not yet drawn: draw again while any are.
  pending: number;
  built: number;
  // The longest single tile build or preparation step so far, in milliseconds.
  slowest: number;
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
  now?: () => number;
}

interface Resident { tile: MapTile; used: number }

// Keys pack the level over the tile's place in it.
const LEVEL = 1 << 22;
// Tiles in a level from which only those under the view are tested.
const FOOTPRINT_TILES = 4096;

export class MapTiles {
  readonly source: TileSource;
  private readonly budget: number;
  private readonly slice: number;
  private readonly idle: number;
  private readonly now: () => number;
  private readonly resident = new Map<number, Resident>();
  private readonly building = new TileBuilds();
  private readonly street: EyeTiles[] = [];
  private readonly boxes = new Map<number, TileBox | null>();
  private readonly grids: { columns: number; rows: number }[];
  // Levels another stands in for are never dropped: they are what the map falls back on.
  private readonly pinned: Set<number>;
  private readonly fades: TileFades<MapTile> | null;
  private ready: boolean;
  private warmed = false;
  private yielded = false;
  private boxGeneration = 0;
  private frameNumber = 0;
  private total = 0;
  private waiting = 0;
  private builds = 0;
  // The longest and the typical (running average) tile build, in milliseconds.
  private worst = 0; private typical = 0;

  constructor(source: TileSource, { budget = 3_500_000, slice = 4, idle = 300, fade = 0, now = () => globalThis.performance.now() }: TileOptions = {}) {
    this.source = source;
    this.budget = budget;
    this.slice = slice;
    this.idle = idle;
    this.now = now;
    this.ready = !source.prepare;
    this.grids = source.levels.map(({ size }) => ({
      columns: Math.max(1, Math.ceil(source.width / size)), rows: Math.max(1, Math.ceil(source.depth / size)),
    }));
    this.pinned = new Set(source.levels.flatMap((level) => level.standIn === undefined ? [] : [level.standIn]));
    this.fades = fade > 0 ? new TileFades<MapTile>(fade, (key) => Math.floor(key / LEVEL), source.levels) : null;
  }

  get pending(): number {
    return this.waiting;
  }

  stats(): TileStats {
    return { resident: this.resident.size, vertices: this.total, pending: this.waiting, built: this.builds, slowest: this.worst };
  }

  // The tiles to draw in a view, building a few more.
  frame(view: AxisView, slice = this.slice, sun?: Vec3): TileFrame {
    const frame = ++this.frameNumber, start = this.now(), released: MapTile[] = [];
    this.waiting = 0;
    // The first frame is a view's first paint, which has enough to do: the work every tile needs starts with the next.
    if (!this.ready && (frame === 1 || !this.prepare(start, slice))) {
      this.waiting = 1;
      return { tiles: [], released };
    }
    if (this.source.step) this.source.step.call(this.source, start + slice);
    const generation = this.source.generation?.call(this.source) ?? 0;
    if (generation !== this.boxGeneration) {
      this.boxGeneration = generation;
      this.boxes.clear();
      this.street.length = 0;
      this.building.clear();
    }
    const tiles = new Set<MapTile>(), first: number[] = [], later: number[] = [];
    const drawn = new Map<number, MapTile>(), seen = new Set<number>(), levels = new Set<number>();
    const use = (key: number): MapTile | undefined => {
      const held = this.resident.get(key);
      if (held) held.used = frame;
      return held?.tile;
    };
    const draw = (key: number, tile: MapTile | undefined): void => void (tile && tiles.add(tile) && drawn.set(key, tile));
    // A real eye sees near ground large and far ground small: a level draws over the stretch of distance its zoom range
    // spans there (eyeScale), instead of everywhere at once.
    const eye = view.perspective, nearest = eye ? eye.focal / eye.far : view.scale, farthest = eye ? Infinity : view.scale;
    // Warm the destination during the descent. Keep nearby tiles behind the eye for a turn or a step back,
    // without submitting off-camera geometry to the GPU or displacing a visible stand-in.
    const warm: number[] = [];
    this.source.levels.forEach((level, index) => {
      if (eye?.walkingTo && level.until === undefined) {
        const [x, , z] = eye.walkingTo, pad = 15, { columns, rows } = this.grids[index]!;
        const col = (dx: number): number => Math.floor((x + dx - this.source.left) / level.size);
        const row = (dz: number): number => Math.floor((z + dz - this.source.near) / level.size);
        for (let j = Math.max(0, row(-pad)); j <= Math.min(rows - 1, row(pad)); j++) {
          for (let i = Math.max(0, col(-pad)); i <= Math.min(columns - 1, col(pad)); i++) {
            const key = index * LEVEL + j * columns + i;
            if (this.boxOf(key) && !use(key) && !this.isPending(key)) warm.push(key);
          }
        }
      }
      if (eye && level.maxEyeY !== undefined && (eye.eye[1] ?? 0) > level.maxEyeY) return;
      if (farthest < level.from || nearest >= (level.until ?? Infinity)) return;
      const visible = this.visible(index, view);
      levels.add(index);
      for (const key of visible) seen.add(key);
      if (level.standIn === undefined) {
        for (const key of visible) {
          const tile = use(key);
          if (tile) draw(key, tile);
          else if (this.isPending(key)) this.waiting++;
          else later.push(key);
        }
        return;
      }
      // Children grouped by the parent tile that stands in for them, nearest first.
      const families = new Map<number, number[]>();
      for (const key of visible) {
        const parent = this.parent(key, level.standIn), family = families.get(parent);
        if (family) family.push(key); else families.set(parent, [key]);
      }
      for (const [parent, raw] of families) {
        const prev = drawn.get(parent);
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
        else { built.forEach((tile, i) => draw(children[i]!, tile)); if (this.boxOf(parent)) first.push(parent); }
        children.forEach((key, i) => { if (!built[i]) { if (this.isPending(key)) this.waiting++; else later.push(key); } });
      }
    });
    // Camera tiles and their stand-ins take priority. Extra casters share the cache and build
    // budget, but never participate in camera LOD, crossfades, reflections or occlusion.
    if (sun && this.total > this.budget && (first.length || later.length)) this.evict(frame, released);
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
    let full = this.evict(frame, released), made = 0, spent = false;
    const standIns = new Set(first), over = (): boolean => this.now() - start > slice;
    // A tile half built in an earlier frame goes on first.
    const queue = [...new Set([...first, ...warm, ...later])].sort((a, b) => +this.building.has(b) - +this.building.has(a));
    // If indexing spent this frame, keep drawing the coarse map. Never defer twice in a row.
    this.yielded = !this.yielded && !first.length && !!tiles.size && !!(queue.length || missing.length) && over();
    spent = this.yielded;
    for (const key of queue.concat(missing)) {
      if (this.resident.has(key)) continue;
      if ((full && !standIns.has(key)) || spent || (made && this.now() - start + this.typical > slice)) {
        this.waiting += full ? 0 : 1;
        continue;
      }
      const level = Math.floor(key / LEVEL), place = key % LEVEL, { columns } = this.grids[level]!;
      const column = place % columns, row = Math.floor(place / columns);
      const began = this.now(), data = this.building.build(key, this.source.levels[level]!, column, row, over);
      const took = this.now() - began; this.worst = Math.max(this.worst, took);
      // A tile built in steps whose slice ran out goes on in the next frame.
      if (!data) { spent = true; this.waiting++; continue; }
      const tile = new MapTile(level, column, row, data, 10, this.source.groundFloats ?? 7, !!this.source.levels[level]!.indoor);
      this.typical = this.builds ? this.typical * .8 + took * .2 : took;
      this.builds++;
      made++;
      this.resident.set(key, { tile, used: frame });
      this.total += tile.vertices;
      full = this.evict(frame, released);
    }
    // With every tile in view built, the source takes a step of what its tiles will want next.
    if (!made && !this.waiting && this.source.idle && !this.warmed) {
      const began = this.now();
      this.warmed = this.source.idle.call(this.source);
      this.worst = Math.max(this.worst, this.now() - began);
      if (!this.warmed) this.waiting++;
    }
    // Tiles built this frame draw from the next, when the tiles they stand with are known.
    this.waiting += made;
    const fades = this.fades?.frame(this.now(), { drawn, seen, levels }, tiles, use);
    if (this.fades?.busy) this.waiting++;
    const visible = [...tiles];
    if (fades) visible.sort((a, b) => a.level - b.level);
    return { tiles: visible, released, ...(fades && { fades }),
      ...(extra.length && { shadowTiles: extra.filter(tile => !tiles.has(tile)) }) };
  }

  // Every tile still held, now dropped.
  clear(): MapTile[] {
    const tiles = [...this.resident.values()].map((held) => held.tile);
    this.resident.clear();
    this.building.clear();
    this.fades?.clear();
    this.yielded = false;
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

  // Drops the tiles left undrawn too long, then the least recently drawn ones not in this frame until the set fits;
  // true when it still does not, and then the frame builds no more (the tiles in view overrun the budget by at most
  // the last one built). Tiles of a level that stands in for another are kept.
  private evict(frame: number, released: MapTile[]): boolean {
    if (this.total <= this.budget && frame % 30) return false;
    const old = [...this.resident].filter(([key, held]) => held.used < frame && !this.pinned.has(Math.floor(key / LEVEL)))
      .sort((a, b) => a[1].used - b[1].used);
    for (const [key, held] of old) {
      if (this.total <= this.budget && frame - held.used <= this.idle) break;
      this.resident.delete(key);
      this.total -= held.tile.vertices;
      released.push(held.tile);
    }
    return this.total > this.budget;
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
    const { floor, ceiling, from } = this.source.levels[level]!, { columns, rows } = this.grids[level]!;
    if (view.perspective) {
      const grid = this.street[level] ??= new EyeTiles(level * LEVEL, columns, rows, key => this.boxOf(key));
      return grid.visible(view, floor, ceiling, from);
    }
    const found: [number, number][] = [];
    // On a large grid only the tiles under an axis view's footprint, with a tile of slack for what overhangs, are
    // tested one by one; a small map's few tiles are all tested, so a long line overhanging its tile is never missed.
    const { size } = this.source.levels[level]!;
    const seen = columns * rows > FOOTPRINT_TILES ? viewFootprint(view, floor, ceiling) : null;
    const span = (low: number, high: number, origin: number, count: number): [number, number] => [
      Math.max(0, Math.floor((low - origin) / size) - 1), Math.min(count - 1, Math.floor((high - origin) / size) + 1)];
    const [c0, c1] = seen ? span(seen[0], seen[1], this.source.left, columns) : [0, columns - 1];
    const [r0, r1] = seen ? span(seen[2], seen[3], this.source.near, rows) : [0, rows - 1];
    for (let row = r0; row <= r1; row++)
      for (let column = c0; column <= c1; column++) {
        const key = level * LEVEL + row * columns + column, box = this.boxOf(key);
        if (!box) continue;
        const distance = parallelDistance(view, box, floor, ceiling, true);
        if (distance !== undefined) found.push([key, distance]);
      }
    return found.sort((a, b) => a[1] - b[1]).map(([key]) => key);
  }
}
