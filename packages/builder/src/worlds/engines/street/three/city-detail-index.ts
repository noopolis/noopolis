// Which parts of the Amsterdam map each detail tile draws. Lines are cut into pieces no longer than STEP and each
// piece belongs to the tile holding its middle, so a tile draws a line only near itself and no piece twice; points
// belong to the tile they stand in, and a platform to the tile of its middle (the tile's box grows to hold it).
import { finishSteps, type WorkSteps } from "../../../core/index.ts";
import { WAY_TUNNEL } from "../layout/city-map-format.ts";
import type { CityMap, MapBarrier, MapBox, MapCover, MapFurniture, MapRail, MapWay } from "../layout/city-map-data.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import { JunctionCores } from "./city-junction-cores.ts";
import { drawnRailPoints } from "../layout/city-rail-drawn.ts";
import { drawnPoints } from "../layout/city-way-drawn.ts";
import { wayHalfWidth } from "../layout/city-map-way-width.ts";

export const TILE = 48;
// The ways cars use.
export const DRIVABLE: ReadonlySet<string> = new Set(["main", "street", "service", "busway"]);
// Edge of the cells the carriageways' segments are found by.
const ROAD_CELL = 4;
const STEP = 6;
// How far a tile's own pieces can reach past its square: half a piece and a portal across eight tracks.
const OVERHANG = 20;

// A line with its cumulative length at each point.
export interface Line { points: Point2[]; at: number[] }
// The segments of one line a tile draws.
export interface Owned { line: number; segments: number[] }
export interface TileItems {
  ways: Owned[];
  rails: Owned[];
  barriers: Owned[];
  quays: Owned[];
  furniture: MapFurniture[];
  platforms: MapCover[];
  box: MapBox;
  // The tile's own square, without the overhang: what stands in it (a junction's kerb returns) is drawn by it alone.
  square: MapBox;
}
/** A carriageway's line as its ground eases its width: the given points and those the taper turns at between them,
 *  the half-width at each, and where each given point sits among them. */
export interface GroundLine { readonly points: readonly Point2[]; readonly halfs: readonly number[]; readonly starts: readonly number[] }
/** A carriageway's half-width along it, as its ground is drawn. */
export interface WayWidths {
  halfAt(way: MapWay, x: number, z: number): number;
  // `points` (along the way's drawn line) with the taper's own; null where the way keeps one width all along.
  lineAlong(way: MapWay, points: readonly Point2[]): GroundLine | null;
}

export interface NearestSegment { line: number; segment: number; distance: number; foot: Point2; along: Point2 }

const emptyItems = (box: MapBox, square: MapBox = box): TileItems =>
  ({ ways: [], rails: [], barriers: [], quays: [], furniture: [], platforms: [], box, square });

// A line with no repeated points and no piece longer than STEP.
export function lineOf(points: readonly Point2[]): Line {
  const out: Point2[] = [], at: number[] = [];
  let total = 0;
  for (const p of points) {
    const last = out.at(-1);
    if (last && last[0] === p[0] && last[1] === p[1]) continue;
    if (last) {
      const length = Math.hypot(p[0] - last[0], p[1] - last[1]), cuts = Math.ceil(length / STEP);
      for (let k = 1; k <= cuts; k++) {
        out.push(k === cuts ? p : [last[0] + (p[0] - last[0]) * k / cuts, last[1] + (p[1] - last[1]) * k / cuts]);
        at.push(total + length * k / cuts);
      }
      total += length;
    } else {
      out.push(p);
      at.push(0);
    }
  }
  return { points: out, at };
}

// The tile grid over a map's bounds.
export function tileGrid([l, r, n, f]: MapBox): { left: number; near: number; columns: number; rows: number } {
  return { left: l, near: n, columns: Math.max(1, Math.ceil((r - l) / TILE)), rows: Math.max(1, Math.ceil((f - n) / TILE)) };
}

const signedArea = (ring: readonly Point2[]): number => {
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i]!, q = ring[(i + 1) % ring.length]!;
    area += p[0] * q[1] - q[0] * p[1];
  }
  return area / 2;
};

export class DetailIndex {
  readonly map: CityMap;
  readonly left: number;
  readonly near: number;
  readonly columns: number;
  readonly rows: number;
  readonly ways: MapWay[];
  readonly wayLines: Line[];
  readonly rails: MapRail[];
  readonly railMapIndices: number[];
  readonly railLines: Line[];
  readonly barriers: MapBarrier[];
  readonly barrierLines: Line[];
  readonly quayLines: Line[] = [];
  // The points where two or more ways meet, by 6-unit cell, and the carriageways' and quays' segments by 4-unit cell.
  private readonly meetings = new Map<number, Point2[]>();
  private readonly roads = new Map<number, [line: number, segment: number][]>();
  private readonly quaySegments = new Map<number, [line: number, segment: number][]>();
  private readonly filed: WorkSteps<void>;
  private roading: WorkSteps<void> | null = null;
  private quaying: WorkSteps<void> | null = null;
  // Which side of each quay line the water lies on: 1 left, -1 right.
  readonly quayWater: number[] = [];
  private readonly tiles = new Map<number, TileItems>();
  // The junctions' cores (city-junction-cores.ts), handed over by whoever found the junctions; none until then.
  junctionCores: JunctionCores = new JunctionCores();
  // The ground's own carriageway widths where it tapers them (city-ground-widths.ts), handed over with the cores.
  private widths: WayWidths | null = null;
  private readonly groundLines = new Map<number, GroundLine | null>();

  // Files every line and item into its tile at once, or (`inSteps`) in the steps `filing()` hands out.
  constructor(map: CityMap, inSteps = false) {
    this.map = map;
    ({ left: this.left, near: this.near, columns: this.columns, rows: this.rows } = tileGrid(map.bounds));
    this.ways = map.ways.filter((way) => !(way.flags & WAY_TUNNEL) && way.points.length > 1);
    this.wayLines = [];
    this.rails = [];
    this.railMapIndices = [];
    for (let i = 0; i < map.rails.length; i++) {
      const rail = map.rails[i]!;
      if (!(rail.flags & WAY_TUNNEL) && rail.points.length > 1) {
        this.rails.push(rail);
        this.railMapIndices.push(i);
      }
    }
    this.railLines = [];
    this.barriers = map.barriers.filter((barrier) => barrier.points.length > 1);
    this.barrierLines = [];
    this.filed = this.file();
    if (!inSteps) finishSteps(this.filed);
  }

  // The steps that file the lines and items; each runs a few milliseconds.
  *filing(): WorkSteps<void> {
    while (!this.filed.next().done) yield;
  }

  private *file(): WorkSteps<void> {
    const { map } = this, lines = (from: readonly { points: Point2[] }[], into: Line[]) => paced(from, (item) => into.push(lineOf(item.points)));
    yield* paced(this.ways, (way) => this.wayLines.push(lineOf(drawnPoints(map.ways, way))));
    yield* paced(this.rails, (rail) => this.railLines.push(lineOf(drawnRailPoints(map.rails, rail))));
    yield* lines(this.barriers, this.barrierLines);
    for (const rings of map.water)
      rings.forEach((ring, i) => {
        if (ring.length < 3) return;
        this.quayLines.push(lineOf([...ring, ring[0]!]));
        this.quayWater.push((signedArea(ring) > 0) === (i === 0) ? 1 : -1);
      });
    yield;
    const own = (lines: readonly Line[], pick: (items: TileItems) => Owned[]): WorkSteps<void> =>
      paced(lines, ({ points }, line) => {
        for (let i = 0; i + 1 < points.length; i++) {
          const a = points[i]!, b = points[i + 1]!, items = this.itemsAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
          if (!items) continue;
          const list = pick(items), last = list.at(-1);
          if (last?.line === line) last.segments.push(i);
          else list.push({ line, segments: [i] });
        }
      });
    yield* own(this.wayLines, (items) => items.ways);
    yield* own(this.railLines, (items) => items.rails);
    yield* own(this.barrierLines, (items) => items.barriers);
    yield* own(this.quayLines, (items) => items.quays);
    for (const item of map.furniture) this.itemsAt(item.at[0], item.at[1])?.furniture.push(item);
    for (const cover of map.cover) {
      if (cover.kind !== "platform") continue;
      const [cl, cr, cn, cf] = cover.box, items = this.itemsAt((cl + cr) / 2, (cn + cf) / 2), reach = cover.name === "Berlin Friedrichstraße" ? 2.4 : 1;
      if (!items) continue;
      items.platforms.push(cover);
      // A unit more for the edge lines' mitred corners; Friedrichstraße's shed reaches further over its platforms' ends.
      items.box = [Math.min(items.box[0], cl - reach), Math.max(items.box[1], cr + reach), Math.min(items.box[2], cn - reach), Math.max(items.box[3], cf + reach)];
    }
  }

  // The tile's parts; an empty set outside the map.
  items(column: number, row: number): TileItems {
    return this.tiles.get(row * this.columns + column) ?? emptyItems(this.square(column, row), this.ownSquare(column, row));
  }

  // The ground the tile's drawing covers.
  box(column: number, row: number): MapBox {
    return this.items(column, row).box;
  }

  // The square of a tile pushed out by the overhang.
  square(column: number, row: number): MapBox {
    const [l, r, n, f] = this.ownSquare(column, row);
    return [l - OVERHANG, r + OVERHANG, n - OVERHANG, f + OVERHANG];
  }

  // The square of a tile.
  private ownSquare(column: number, row: number): MapBox {
    const x = this.left + column * TILE, z = this.near + row * TILE;
    return [x, x + TILE, z, z + TILE];
  }

  // The tiles around a point's tile (its own and the eight next to it).
  *around(x: number, z: number): Generator<TileItems> {
    const column = Math.floor((x - this.left) / TILE), row = Math.floor((z - this.near) / TILE);
    for (let j = row - 1; j <= row + 1; j++)
      for (let i = column - 1; i <= column + 1; i++) {
        const items = this.tiles.get(j * this.columns + i);
        if (items && i >= 0 && i < this.columns) yield items;
      }
  }

  // The nearest segment within `reach` of a point among the lines a tile lists in `pick`, for lines `keep` accepts.
  nearest(x: number, z: number, reach: number, pick: (items: TileItems) => readonly Owned[], lines: readonly Line[],
    keep: (line: number) => boolean = () => true): NearestSegment | null {
    let best: NearestSegment | null = null;
    for (const items of this.around(x, z))
      for (const { line, segments } of pick(items)) {
        if (!keep(line)) continue;
        const points = lines[line]!.points;
        for (const i of segments) {
          const a = points[i]!, b = points[i + 1]!, dx = b[0] - a[0], dz = b[1] - a[1], length2 = dx * dx + dz * dz || 1;
          const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / length2));
          const foot: Point2 = [a[0] + dx * t, a[1] + dz * t], distance = Math.hypot(x - foot[0], z - foot[1]);
          if (distance <= reach && (!best || distance < best.distance)) {
            const length = Math.sqrt(length2);
            best = { line, segment: i, distance, foot, along: [dx / length, dz / length] };
          }
        }
      }
    return best;
  }

  // Indexes where ways meet and the carriageways' segments, on first use (finishing what steps began) or in steps.
  indexRoads(): void {
    finishSteps(this.roadSteps());
  }

  *roadSteps(): WorkSteps<void> {
    const steps = (this.roading ??= this.indexingRoads());
    while (!steps.next().done) yield;
  }

  // Indexes the quays' segments, on first use or in steps.
  indexQuays(): void {
    finishSteps(this.quaySteps());
  }

  *quaySteps(): WorkSteps<void> {
    const steps = (this.quaying ??= fileSegments(this.quaySegments, this.quayLines, () => true));
    while (!steps.next().done) yield;
  }

  private *indexingRoads(): WorkSteps<void> {
    const seen = new Map<number, number>();
    yield* paced(this.ways, (way, n) => {
      for (const [x, z] of way.points) {
        const key = cellKey(Math.round(x * 10), Math.round(z * 10)), first = seen.get(key);
        if (first === undefined) seen.set(key, n);
        else if (first !== n && first >= 0) {
          seen.set(key, -1);
          file(this.meetings, cellKey(Math.floor(x / STEP), Math.floor(z / STEP)), [x, z]);
        }
      }
    });
    yield* fileSegments(this.roads, this.wayLines, (n) => DRIVABLE.has(this.ways[n]!.kind));
  }

  // The nearest carriageway segment within `reach` of a point but on line `skip`.
  nearestRoad(x: number, z: number, reach: number, skip = -1): NearestSegment | null {
    this.indexRoads();
    return this.nearestIn(this.roads, this.wayLines, x, z, reach, skip);
  }

  set wayWidths(widths: WayWidths | null) {
    this.widths = widths;
    this.groundLines.clear();
  }

  /** How far a way's ground reaches from its middle near a point. */
  groundHalf(line: number, x: number, z: number): number {
    const way = this.ways[line]!;
    return this.widths ? this.widths.halfAt(way, x, z) : wayHalfWidth(way);
  }

  /** A way's line as its ground tapers it, or null where its ground keeps one width all along. */
  groundLine(line: number): GroundLine | null {
    let found = this.groundLines.get(line);
    if (found === undefined) {
      found = this.widths?.lineAlong(this.ways[line]!, this.wayLines[line]!.points) ?? null;
      this.groundLines.set(line, found);
    }
    return found;
  }

  // Whether a point lies on a carriageway, more than `margin` inside its kerbs.
  onCarriageway(x: number, z: number, margin: number): boolean {
    this.indexRoads();
    const ci = Math.floor(x / ROAD_CELL), cj = Math.floor(z / ROAD_CELL);
    for (let i = ci - 1; i <= ci + 1; i++)
      for (let j = cj - 1; j <= cj + 1; j++)
        for (const [line, segment] of this.roads.get(cellKey(i, j)) ?? []) {
          const points = this.wayLines[line]!.points, a = points[segment]!, b = points[segment + 1]!;
          const dx = b[0] - a[0], dz = b[1] - a[1], length2 = dx * dx + dz * dz || 1;
          const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / length2));
          if (Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) < this.groundHalf(line, x, z) - margin) return true;
        }
    return false;
  }

  // Whether a canal's edge runs within `reach` of a point.
  nearQuay(x: number, z: number, reach: number): boolean {
    this.indexQuays();
    return !!this.nearestIn(this.quaySegments, this.quayLines, x, z, reach);
  }

  private nearestIn(cells: ReadonlyMap<number, readonly [number, number][]>, lines: readonly Line[], x: number, z: number, reach: number,
    skip = -1): NearestSegment | null {
    let best: NearestSegment | null = null;
    for (let i = Math.floor((x - reach) / ROAD_CELL); i <= Math.floor((x + reach) / ROAD_CELL); i++)
      for (let j = Math.floor((z - reach) / ROAD_CELL); j <= Math.floor((z + reach) / ROAD_CELL); j++)
        for (const [line, segment] of cells.get(cellKey(i, j)) ?? []) {
          if (line === skip) continue;
          const points = lines[line]!.points, a = points[segment]!, b = points[segment + 1]!;
          const dx = b[0] - a[0], dz = b[1] - a[1], length2 = dx * dx + dz * dz || 1;
          const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / length2));
          const foot: Point2 = [a[0] + dx * t, a[1] + dz * t], distance = Math.hypot(x - foot[0], z - foot[1]);
          if (distance <= reach && (!best || distance < best.distance)) {
            const length = Math.sqrt(length2);
            best = { line, segment, distance, foot, along: [dx / length, dz / length] };
          }
        }
    return best;
  }

  // Whether two ways meet within `reach` of a point.
  meetsNear(x: number, z: number, reach: number): boolean {
    this.indexRoads();
    for (let i = Math.floor((x - reach) / STEP); i <= Math.floor((x + reach) / STEP); i++)
      for (let j = Math.floor((z - reach) / STEP); j <= Math.floor((z + reach) / STEP); j++)
        if (this.meetings.get(cellKey(i, j))?.some(([px, pz]) => Math.hypot(px - x, pz - z) <= reach)) return true;
    return false;
  }

  // Whether a point stands inside a mapped building.
  inBuilding(x: number, z: number): boolean {
    return this.map.buildingsNear(x, z).some((building) => !building.outline && inside(building.rings[0] ?? [], x, z));
  }

  private itemsAt(x: number, z: number): TileItems | undefined {
    const column = Math.floor((x - this.left) / TILE), row = Math.floor((z - this.near) / TILE);
    if (column < 0 || row < 0 || column >= this.columns || row >= this.rows) return undefined;
    const key = row * this.columns + column;
    let items = this.tiles.get(key);
    if (!items) this.tiles.set(key, (items = emptyItems(this.square(column, row), this.ownSquare(column, row))));
    return items;
  }
}

// A number naming a cell (or a quantised point) of the map.
const cellKey = (i: number, j: number): number => (i + 50_000) * 100_003 + j + 50_000;

function file<T>(cells: Map<number, T[]>, key: number, item: T): void {
  const list = cells.get(key);
  if (list) list.push(item);
  else cells.set(key, [item]);
}

// Each segment of the lines `keep` accepts, filed under every cell its box meets.
function* fileSegments(cells: Map<number, [number, number][]>, lines: readonly Line[], keep: (n: number) => boolean): WorkSteps<void> {
  yield* paced(lines, ({ points }, n) => {
    if (!keep(n)) return;
    for (let i = 0; i + 1 < points.length; i++) {
      const [ax, az] = points[i]!, [bx, bz] = points[i + 1]!;
      for (let x = Math.floor(Math.min(ax, bx) / ROAD_CELL); x <= Math.floor(Math.max(ax, bx) / ROAD_CELL); x++)
        for (let z = Math.floor(Math.min(az, bz) / ROAD_CELL); z <= Math.floor(Math.max(az, bz) / ROAD_CELL); z++) file(cells, cellKey(x, z), [n, i]);
    }
  });
}

// Visits each item, pausing every PACE items.
const PACE = 600;
function* paced<T>(items: readonly T[], visit: (item: T, index: number) => void): WorkSteps<void> {
  for (let i = 0; i < items.length; i++) {
    visit(items[i]!, i);
    if (i % PACE === PACE - 1) yield;
  }
}

// Whether a point lies inside a ring (even-odd rule).
export function inside(ring: readonly Point2[], x: number, z: number): boolean {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!, b = ring[j]!;
    if ((a[1] > z) !== (b[1] > z) && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) hit = !hit;
  }
  return hit;
}
