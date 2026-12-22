// Plane geometry the street survey bake needs, in metres from the map's north-west corner (x east, z south): cutting
// areas and lines at the detail tiles' borders, the way an area's paving runs and finding what covers a point.
import { ShapeUtils, Vector2 } from "three";
import { clipConvexPolygon, clipLine, orientRing, signedArea } from "../src/worlds/engines/street/layout/city-map-clip.ts";
import { pointInRing } from "../src/worlds/engines/street/layout/city-map-plane.ts";
import type { Point2 } from "../src/worlds/shared/layout/index.ts";

export type Rings = Point2[][];
export type Box = readonly [left: number, right: number, near: number, far: number];

export const boxOf = (points: readonly Point2[]): Box => {
  let [l, r, n, f] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const [x, z] of points) [l, r, n, f] = [Math.min(l, x), Math.max(r, x), Math.min(n, z), Math.max(f, z)];
  return [l, r, n, f];
};
/** A map cut into square tiles, the last ones only as far as the map goes. */
export interface Grid { readonly size: number; readonly width: number; readonly depth: number }
const squareOf = (column: number, row: number, { size, width, depth }: Grid): Point2[] => {
  const x = column * size, z = row * size, right = Math.min(x + size, width), far = Math.min(z + size, depth);
  return [[x, z], [right, z], [right, far], [x, far]];
};
// The tiles a box touches.
function* touched([l, r, n, f]: Box, { size, width, depth }: Grid): Generator<readonly [column: number, row: number]> {
  for (let row = Math.max(0, Math.floor(n / size)); row * size <= f && row * size < depth; row++)
    for (let column = Math.max(0, Math.floor(l / size)); column * size <= r && column * size < width; column++) yield [column, row];
}
const centimetres = (points: readonly Point2[], column: number, row: number, size: number): Point2[] => {
  const out: Point2[] = [];
  for (const [x, z] of points) {
    const p: Point2 = [Math.round((x - column * size) * 100), Math.round((z - row * size) * 100)], last = out.at(-1);
    if (!last || last[0] !== p[0] || last[1] !== p[1]) out.push(p);
  }
  return out;
};
const closed = (ring: Point2[]): Point2[] => {
  const first = ring[0], last = ring.at(-1);
  return ring.length > 1 && first && last && first[0] === last[0] && first[1] === last[1] ? ring.slice(0, -1) : ring;
};

export const ringsArea = (rings: Rings): number => Math.abs(signedArea(rings[0] ?? [])) - rings.slice(1).reduce((sum, hole) => sum + Math.abs(signedArea(hole)), 0);

/** The area the drawing's triangles cover, which shows where a cut outline cannot be drawn as it is. */
export function drawnArea(rings: Rings): number {
  const [outer = [], ...holes] = rings.map((ring) => ring.map(([x, z]) => new Vector2(x, z))), all = [outer, ...holes].flat();
  let area = 0;
  for (const [i = 0, j = 0, k = 0] of ShapeUtils.triangulateShape(outer, holes)) {
    const a = all[i]!, b = all[j]!, c = all[k]!;
    area += Math.abs((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)) / 2;
  }
  return area;
}

/** An area's pieces in the tiles it crosses, in each tile's own centimetres; slivers under 2 square decimetres go. */
export function cutArea(rings: Rings, grid: Grid, put: (column: number, row: number, rings: Rings) => void): void {
  const [outer, ...holes] = rings;
  if (!outer) return;
  for (const [column, row] of touched(boxOf(outer), grid)) {
    const square = squareOf(column, row, grid);
    const cut = (ring: Point2[]): Point2[] => closed(centimetres(clipConvexPolygon(orientRing(ring, true), square), column, row, grid.size));
    const edge = cut(outer);
    if (edge.length < 3 || Math.abs(signedArea(edge)) < 200) continue;
    put(column, row, [edge, ...holes.map(cut).filter((hole) => hole.length > 2 && Math.abs(signedArea(hole)) > 100)]);
  }
}

/** A line's pieces in the tiles it crosses, in each tile's own centimetres. */
export function cutLine(line: readonly Point2[], grid: Grid, put: (column: number, row: number, line: Point2[]) => void): void {
  for (const [column, row] of touched(boxOf(line), grid)) for (const piece of clipLine(line, squareOf(column, row, grid), true)) {
    const points = centimetres(piece, column, row, grid.size);
    if (points.length > 1) put(column, row, points);
  }
}

/** The way most of an outline runs, 0 to pi, weighed by the length of its edges. */
export function runOf(ring: readonly Point2[]): number {
  const weight = new Float64Array(180), edges = ring.map((a, i) => {
    const b = ring[(i + 1) % ring.length]!, length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return { length, angle: (Math.atan2(b[1] - a[1], b[0] - a[0]) + Math.PI) % Math.PI };
  });
  for (const { length, angle } of edges) weight[Math.min(179, Math.floor(angle * 180 / Math.PI))]! += length;
  let best = 0, most = -1;
  for (let i = 0; i < 180; i++) {
    let sum = 0;
    for (let k = -4; k <= 4; k++) sum += weight[(i + k + 180) % 180]!;
    if (sum > most) [best, most] = [i, sum];
  }
  // The mean of the edges near it, turned the same way round.
  let x = 0, z = 0;
  const middle = (best + .5) * Math.PI / 180;
  for (const { length, angle } of edges) {
    if (Math.abs(Math.sin(angle - middle)) > .09) continue;
    x += length * Math.cos(2 * angle);
    z += length * Math.sin(2 * angle);
  }
  return ((Math.atan2(z, x) / 2) % Math.PI + Math.PI) % Math.PI;
}

/** Joins lines of one kind end to start where they meet. */
export function joinLines(lines: readonly Point2[][]): Point2[][] {
  const key = ([x, z]: Point2): string => Math.round(x * 50) + "," + Math.round(z * 50);
  const starts = new Map<string, number[]>(), used = new Set<number>(), into = new Set<string>();
  lines.forEach((line, i) => {
    const at = key(line[0]!);
    starts.set(at, [...starts.get(at) ?? [], i]);
    into.add(key(line.at(-1)!));
  });
  const follow = (i: number): Point2[] => {
    const line = [...lines[i]!];
    used.add(i);
    for (;;) {
      const next = starts.get(key(line.at(-1)!))?.find((k) => !used.has(k));
      if (next === undefined) return line;
      used.add(next);
      line.push(...lines[next]!.slice(1));
    }
  };
  // Open runs from their first line, then the closed ones left over.
  const order = [...lines.keys()].sort((a, b) => +into.has(key(lines[a]![0]!)) - +into.has(key(lines[b]![0]!)));
  return order.flatMap((i) => used.has(i) ? [] : [follow(i)]);
}

/** Outlines found by place. */
export class AreaIndex<T> {
  private readonly cells = new Map<string, { rings: Rings; box: Box; value: T }[]>();
  private static readonly cell = 12;

  add(rings: Rings, value: T): void {
    const box = boxOf(rings[0]!), item = { rings, box, value }, size = AreaIndex.cell;
    for (let j = Math.floor(box[2] / size); j <= Math.floor(box[3] / size); j++)
      for (let i = Math.floor(box[0] / size); i <= Math.floor(box[1] / size); i++) {
        const key = i + "," + j, list = this.cells.get(key);
        if (list) list.push(item); else this.cells.set(key, [item]);
      }
  }

  at(p: Point2, wanted: (value: T) => boolean = () => true): T | undefined {
    for (const { rings, box, value } of this.cells.get(Math.floor(p[0] / AreaIndex.cell) + "," + Math.floor(p[1] / AreaIndex.cell)) ?? []) {
      if (p[0] < box[0] || p[0] > box[1] || p[1] < box[2] || p[1] > box[3] || !wanted(value)) continue;
      if (pointInRing(p, rings[0]!) && !rings.slice(1).some((hole) => pointInRing(p, hole))) return value;
    }
    return undefined;
  }
}
