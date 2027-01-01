// Raised walks end at the kerb of every street that meets them. A raised walk stands over the paving, so the layers'
// order cannot hide the part of it that crosses a carriageway: that part is cut away here. The ground of all
// carriageways, as it is drawn (ribbons, tapers, junction middles and corners), is filed once as flat triangles; each
// ground tile then takes them out of its sidewalks and kerbs.
import type { WorkSteps } from "../../../core/index.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import { WAY_BRIDGE } from "../layout/city-map-format.ts";
import type { MapBox } from "../layout/city-map-buildings.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { subdivideLine } from "../layout/city-map-terrain.ts";
import { cityRoadNorms } from "../layout/city-traffic-config.ts";
import { deckWidth } from "../layout/city-map-way-width.ts";
import { drawnPoints, isCarriageway } from "../layout/city-way-drawn.ts";
import { ribbonEdges } from "./city-backdrop-lines.ts";
import { wayOffsetAt } from "./city-backdrop-terrain.ts";
import { GroundSink, type Point3 } from "./city-backdrop-sink.ts";
import { lineOf, type DetailIndex } from "./city-detail-index.ts";
import { wayProfile } from "./city-detail-streets.ts";
import { drawSmoothJunctions } from "./city-ground-junctions.ts";
import { Layer, LAYERS, type GroundPalette } from "./city-ground-layers.ts";
import { taperedLine, variableRibbonEdges, wayAdjustmentsInSteps } from "./city-ground-tapers.ts";
import { pavesAt, type CoverAt, type Junction } from "./city-ground-ways.ts";

const CELL = 8, ROW = 1 << 16;
// An overlap thinner than this is two edges touching, not a walk on a road.
const TOUCH = 0.003;
// How far above the ground a deck still counts as its street.
const LANDED = 0.1;
type Triangle = readonly [Point2, Point2, Point2];

const EMPTY: readonly Triangle[] = [];
const doubleArea = (a: Point2, b: Point2, c: Point2): number => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

/** The carriageways' ground of a whole city, by where it lies. */
export class RoadCover {
  private readonly cells = new Map<number, Triangle[]>();

  /** Files a triangle unless it has no area. */
  add(a: Point2, b: Point2, c: Point2): Triangle | undefined {
    const area = doubleArea(a, b, c);
    if (Math.abs(area) < 1e-6) return undefined;
    const triangle: Triangle = area > 0 ? [a, b, c] : [a, c, b];
    this.around(triangle, (key) => {
      const list = this.cells.get(key);
      if (list) list.push(triangle);
      else this.cells.set(key, [triangle]);
    });
    return triangle;
  }

  /** Most ground triangles fit one cell. Read its list directly and deduplicate only across cell boundaries. */
  near(a: Point3, b: Point3, c: Point3): readonly Triangle[] | ReadonlySet<Triangle> {
    const left = Math.floor(Math.min(a[0], b[0], c[0]) / CELL), right = Math.floor(Math.max(a[0], b[0], c[0]) / CELL);
    const near = Math.floor(Math.min(a[2], b[2], c[2]) / CELL), far = Math.floor(Math.max(a[2], b[2], c[2]) / CELL);
    if (left === right && near === far) return this.cells.get(left * ROW + near) ?? EMPTY;
    const found = new Set<Triangle>();
    for (let i = left; i <= right; i++) for (let j = near; j <= far; j++) {
      const cell = this.cells.get(i * ROW + j);
      if (cell) for (const triangle of cell) found.add(triangle);
    }
    return found;
  }

  /** Whether any carriageway may run through a box, to the size of a cell. */
  meets([l, r, n, f]: MapBox): boolean {
    let found = false;
    this.around([[l, n], [r, f]], (key) => { found ||= this.cells.has(key); });
    return found;
  }

  private around(points: readonly Point2[], visit: (key: number) => void): void {
    let left = Infinity, right = -Infinity, near = Infinity, far = -Infinity;
    for (const p of points) {
      left = Math.min(left, p[0]); right = Math.max(right, p[0]);
      near = Math.min(near, p[1]); far = Math.max(far, p[1]);
    }
    for (let i = Math.floor(left / CELL); i <= Math.floor(right / CELL); i++)
      for (let j = Math.floor(near / CELL); j <= Math.floor(far / CELL); j++) visit(i * ROW + j);
  }
}

/** Files the ground of every carriageway and junction of a city, a few hundred ways a step. */
export function* roadCoverInSteps(map: CityMap, detail: DetailIndex, junctions: readonly Junction[], palette: GroundPalette,
  coverAt: CoverAt): WorkSteps<RoadCover> {
  const cover = new RoadCover(), { mergeTaperRatio } = cityRoadNorms(map.city);
  const adjustments = yield* wayAdjustmentsInSteps(map.ways, mergeTaperRatio);
  for (const [index, way] of map.ways.entries()) {
    if (index % 200 === 199) yield;
    if (!isCarriageway(way)) continue;
    const half = way.flags & WAY_BRIDGE ? deckWidth(way) / 2 : wayProfile(way, map.city).half, drawn = drawnPoints(map.ways, way), paves = pavesAt(way, coverAt);
    const line = subdivideLine(way.kind === "pedestrian" ? lineOf(drawn).points : drawn, 6);
    if (line.length < 2) continue;
    const tapered = taperedLine(line, half, adjustments.get(way)), points = tapered?.points ?? line;
    // A bridge covers walks only where its deck comes down to them.
    const landed = ([x, z]: Point2, t: number): boolean => wayOffsetAt(way, x, z, t, map) - map.groundOffset(x, z) < LANDED;
    const [left, right] = tapered ? variableRibbonEdges(points, tapered.halfs, (h) => h, () => 0) : ribbonEdges(line, half);
    for (let i = 0; i + 1 < left.length; i++) {
      const a = points[i]!, b = points[i + 1]!;
      if (!paves(a, b) || way.flags & WAY_BRIDGE && !landed(a, i / (points.length - 1)) && !landed(b, (i + 1) / (points.length - 1))) continue;
      cover.add(left[i]!, left[i + 1]!, right[i + 1]!);
      cover.add(left[i]!, right[i + 1]!, right[i]!);
    }
  }
  yield;
  const sink = new GroundSink(LAYERS);
  yield* drawSmoothJunctions(sink, detail, junctions, palette, map);
  for (const layer of [Layer.minor, Layer.main])
    sink.carve(layer, (a, b, c) => { cover.add([a[0], a[2]], [b[0], b[2]], [c[0], c[2]]); return null; });
  return cover;
}

/** Whether a whole polygon lies past one side of a filed triangle. Most of a cell's pairs do, and a tile asks for
 *  hundreds of thousands, so this makes nothing. What is within a hair of `touch` is left to the cut itself. */
function apart(polygon: readonly Point3[], road: Triangle, touch: number): boolean {
  for (let i = 0; i < 3; i++) {
    const a = road[i]!, b = road[(i + 1) % 3]!, dx = b[0] - a[0], dz = b[1] - a[1], least = (touch - 1e-9) * Math.sqrt(dx * dx + dz * dz);
    let past = true;
    for (let k = 0; past && k < polygon.length; k++) past = dx * (polygon[k]![2] - a[1]) - dz * (polygon[k]![0] - a[0]) < least;
    if (past) return true;
  }
  return false;
}

/** Splits a polygon at a filed triangle: the part within it and the convex pieces beyond; null where they only touch
 *  (overlap by no more than `touch`) or lie apart. */
export function splitBy(polygon: readonly Point3[], road: Triangle, touch = TOUCH): { within: Point3[]; beyond: Point3[][] } | null {
  if (apart(polygon, road, touch)) return null;
  const sides = road.map((a, i) => {
    const b = road[(i + 1) % 3]!, length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return (p: Point3): number => ((b[0] - a[0]) * (p[2] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / length;
  });
  const left: Point3[][] = [];
  let inner = [...polygon];
  for (const side of sides) {
    const depths = inner.map(side);
    if (Math.max(...depths) <= touch) return null;
    if (Math.min(...depths) >= 0) continue;
    const within: Point3[] = [], beyond: Point3[] = [];
    inner.forEach((p, i) => {
      const q = inner[(i + 1) % inner.length]!, dp = depths[i]!, dq = depths[(i + 1) % inner.length]!;
      (dp >= 0 ? within : beyond).push(p);
      if (dp >= 0 === dq >= 0) return;
      const t = dp / (dp - dq), cut: Point3 = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
      within.push(cut);
      beyond.push(cut);
    });
    left.push(beyond);
    inner = within;
  }
  return { within: inner, beyond: left };
}

// A piece too thin to see.
function sliver(polygon: readonly Point3[]): boolean {
  let area = 0, longest = 0;
  for (let i = 0; i < polygon.length; i++) {
    const p = polygon[i]!, q = polygon[(i + 1) % polygon.length]!;
    area += p[0] * q[2] - p[2] * q[0];
    longest = Math.max(longest, Math.hypot(q[0] - p[0], q[2] - p[2]));
  }
  return Math.abs(area) <= longest * TOUCH * 2;
}

/** Takes every carriageway out of the sidewalks and kerbs a tile has drawn. */
export function* cutWalksInSteps(sink: GroundSink, roads: RoadCover): WorkSteps<void> {
  for (const layer of [Layer.sidewalk, Layer.kerb]) {
    sink.carve(layer, (a, b, c) => {
      let pieces: Point3[][] = [[a, b, c]], cut = false;
      for (const road of roads.near(a, b, c)) {
        // Most nearby triangles miss. Keep the original pieces until a cut actually changes one.
        let next: Point3[][] | undefined;
        for (let i = 0; i < pieces.length; i++) {
          const piece = pieces[i]!, rest = splitBy(piece, road)?.beyond;
          if (!rest) { next?.push(piece); continue; }
          next ??= pieces.slice(0, i);
          for (const part of rest) if (!sliver(part)) next.push(part);
        }
        if (next) { pieces = next; cut = true; }
        if (!pieces.length) break;
      }
      return cut ? pieces : null;
    });
    yield;
  }
}
