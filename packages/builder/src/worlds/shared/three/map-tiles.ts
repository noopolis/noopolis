// A real map around a scene, drawn as a quadtree of square tiles in levels of detail. Each level splits the map into
// tiles of its own size (each a half or a quarter of the coarser one's, from the same corner) and draws between two
// zooms; a level that stands in for a finer one draws its tile while any of that tile's children in view is still
// missing, so the map never shows a hole. The painter keeps one MapTiles per source and asks it each frame for the
// tiles in view: it culls tiles whose box leaves the canvas, builds the missing ones nearest the middle of the screen
// first within a time slice, and keeps the built ones in a least-recently-drawn set under a vertex budget. Each
// tile's vertex arrays go to the renderer once; the tiles it drops are handed back so the renderer frees their GPU
// buffers at once. A source may stream its map in: a tile it cannot build yet is pending, and the coarser tile that
// stands in for it draws until it can. No DOM and no three.js.
import type { AxisView } from "../layout/index.ts";
import { eyeScale, eyeTileDistance, viewFootprint, type TileBox, type TileProp } from "./map-tiles-view.ts";
import { TileFades } from "./map-tiles-fade.ts";

export type { TileBox } from "./map-tiles-view.ts";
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
  // A tile's edge in units.
  readonly size: number;
  // Canvas pixels per unit from which, and up to which, the level draws.
  readonly from: number;
  readonly until?: number;
  // The coarser level whose tile draws in place of its children here until all of them in view are built.
  readonly standIn?: number;
  // The lowest and highest y anything in a tile reaches, for culling.
  readonly floor: number;
  readonly ceiling: number;
  // The ground a tile's drawing covers (its square and whatever overhangs it), or null when it draws nothing.
  box(column: number, row: number): TileBox | null;
  // The same drawing for the same tile every time.
  build(column: number, row: number): TileData;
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

// What a frame draws, in level order, and the tiles dropped since the last frame, whose GPU buffers can go. A tile
// in `fades` is crossfading between levels (map-tiles-fade.ts): its lodFade share, 0 to leave it out this frame.
export interface TileFrame {
  tiles: readonly MapTile[];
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
  // Milliseconds of building per frame; one tile is always built when any is missing, and no other starts that a
  // typical build would carry past the slice.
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
  private readonly boxes = new Map<number, TileBox | null>();
  private readonly grids: { columns: number; rows: number }[];
  // Levels another stands in for are never dropped: they are what the map falls back on.
  private readonly pinned: Set<number>;
  private readonly fades: TileFades<MapTile> | null;
  private ready: boolean;
  private warmed = false;
  private boxGeneration = 0;
  private frameNumber = 0;
  private total = 0;
  private waiting = 0;
  private builds = 0;
  private worst = 0;
  // How long a tile build typically takes, in milliseconds: a running average.
  private typical = 0;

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
  frame(view: AxisView): TileFrame {
    const frame = ++this.frameNumber, start = this.now(), released: MapTile[] = [];
    this.waiting = 0;
    // The first frame is a view's first paint, which has enough to do: the work every tile needs starts with the next.
    if (!this.ready && (frame === 1 || !this.prepare(start))) {
      this.waiting = 1;
      return { tiles: [], released };
    }
    if (this.source.step) this.source.step.call(this.source, start + this.slice);
    const generation = this.source.generation?.call(this.source) ?? 0;
    if (generation !== this.boxGeneration) {
      this.boxGeneration = generation;
      this.boxes.clear();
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
    this.source.levels.forEach((level, index) => {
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
        const parent = this.parent(key, level.standIn);
        const family = families.get(parent);
        if (family) family.push(key);
        else families.set(parent, [key]);
      }
      for (const [parent, children] of families) {
        const built = children.map(use);
        if (built.every(Boolean)) {
          built.forEach((tile, i) => draw(children[i]!, tile));
          continue;
        }
        const stand = this.boxOf(parent) ? use(parent) : undefined;
        if (stand) draw(parent, stand);
        else {
          built.forEach((tile, i) => draw(children[i]!, tile));
          if (this.boxOf(parent)) first.push(parent);
        }
        children.forEach((key, i) => {
          if (built[i]) return;
          if (this.isPending(key)) this.waiting++;
          else later.push(key);
        });
      }
    });
    // A stand-in builds past the budget: over it, the tiles it stands for stay unbuilt and it draws in their place.
    let full = this.evict(frame, released), made = 0;
    const standIns = new Set(first);
    for (const key of new Set([...first, ...later])) {
      if (this.resident.has(key)) continue;
      if ((full && !standIns.has(key)) || (made && this.now() - start + this.typical > this.slice)) {
        this.waiting += full ? 0 : 1;
        continue;
      }
      const level = Math.floor(key / LEVEL), place = key % LEVEL, { columns } = this.grids[level]!;
      const column = place % columns, row = Math.floor(place / columns);
      const began = this.now(), tile = new MapTile(level, column, row, this.source.levels[level]!.build(column, row), 10, this.source.groundFloats ?? 7);
      const took = this.now() - began;
      this.worst = Math.max(this.worst, took);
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
    if (!this.fades) return { tiles: [...tiles], released };
    const fades = this.fades.frame(this.now(), { drawn, seen, levels }, tiles, use);
    if (this.fades.busy) this.waiting++;
    return { tiles: [...tiles].sort((a, b) => a.level - b.level), released, fades };
  }

  // Every tile still held, now dropped.
  clear(): MapTile[] {
    const tiles = [...this.resident.values()].map((held) => held.tile);
    this.resident.clear();
    this.fades?.clear();
    this.total = this.waiting = 0;
    return tiles;
  }

  private prepare(start: number): boolean {
    const prepare = this.source.prepare;
    if (!prepare) return (this.ready = true);
    do {
      const began = this.now();
      this.ready = prepare.call(this.source);
      this.worst = Math.max(this.worst, this.now() - began);
    } while (!this.ready && this.now() - start < this.slice);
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
    const size = this.source.levels[from]!.size, parent = this.source.levels[to]!.size;
    const column = Math.floor((place % columns + 0.5) * size / parent), row = Math.floor((Math.floor(place / columns) + 0.5) * size / parent);
    return to * LEVEL + row * this.grids[to]!.columns + column;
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
    const { right, down, scale, ox, oy, w, h } = view, found: [number, number][] = [];
    // On a large grid only the tiles under an axis view's footprint, with a tile of slack for what overhangs, are
    // tested one by one; a small map's few tiles are all tested, so a long line overhanging its tile is never missed.
    const { size } = this.source.levels[level]!;
    const seen = columns * rows > FOOTPRINT_TILES && !view.perspective ? viewFootprint(view, floor, ceiling) : null;
    const span = (low: number, high: number, origin: number, count: number): [number, number] => [
      Math.max(0, Math.floor((low - origin) / size) - 1), Math.min(count - 1, Math.floor((high - origin) / size) + 1)];
    const [c0, c1] = seen ? span(seen[0], seen[1], this.source.left, columns) : [0, columns - 1];
    const [r0, r1] = seen ? span(seen[2], seen[3], this.source.near, rows) : [0, rows - 1];
    for (let row = r0; row <= r1; row++)
      for (let column = c0; column <= c1; column++) {
        const key = level * LEVEL + row * columns + column, box = this.boxOf(key);
        if (!box) continue;
        if (view.perspective) {
          const distance = eyeTileDistance(view, box, floor, ceiling);
          if (distance !== undefined && eyeScale(view, distance) >= from) found.push([key, distance]);
          continue;
        }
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
