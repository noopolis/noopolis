// The buildings of the Amsterdam backdrop that stand between the camera and a building opened in the cutaway, and
// the contours they are drawn with instead. A building hides the opened one when its block, seen from the camera,
// overlaps the open floor and stands nearer: the view leaves those out of the solid city and draws them as faint
// volumes with these edges, so the open floor shows and the street keeps its shape.
import { GROUND_Y } from "../layout/amsterdam-map-levels.ts";
import type { MapBuilding } from "../layout/amsterdam-map-data.ts";
import type { Point2 } from "../../../shared/layout/street-paths-graph.ts";
import type { AxisView } from "../../../shared/layout/scene-camera.ts";
import type { BackdropFocus } from "../../../shared/three/city-mesh.ts";
import type { BackdropIndex } from "./amsterdam-backdrop-index.ts";
import { heightAt, shellOf, splitAtRidge } from "./amsterdam-backdrop-buildings.ts";

type Screen = readonly [number, number];
// A storey over the open floor is what must show; how far round it to look for buildings, past their height.
const STOREY = 1.3, REACH = 12;
// The contour's colour, a pale stone.
const EDGE = [0.93, 0.91, 0.86] as const;

// The convex hull of screen points, counter-clockwise.
function hull(points: Screen[]): Screen[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (sorted.length < 3) return sorted;
  const cross = (o: Screen, a: Screen, b: Screen): number => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: Screen[]): Screen[] => {
    const out: Screen[] = [];
    for (const p of list) {
      while (out.length >= 2 && cross(out[out.length - 2]!, out[out.length - 1]!, p) <= 0) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...half(sorted), ...half([...sorted].reverse())];
}

// Whether two convex polygons overlap by more than a pixel: no edge of either separates them.
function overlap(a: readonly Screen[], b: readonly Screen[]): boolean {
  for (const polygon of [a, b])
    for (let i = 0; i < polygon.length; i++) {
      const p = polygon[i]!, q = polygon[(i + 1) % polygon.length]!, nx = q[1] - p[1], ny = p[0] - q[0], length = Math.hypot(nx, ny);
      if (length < 1e-9) continue;
      let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
      for (const [x, y] of a) [a0, a1] = [Math.min(a0, (x * nx + y * ny) / length), Math.max(a1, (x * nx + y * ny) / length)];
      for (const [x, y] of b) [b0, b1] = [Math.min(b0, (x * nx + y * ny) / length), Math.max(b1, (x * nx + y * ny) / length)];
      if (a1 < b0 + 1 || b1 < a0 + 1) return false;
    }
  return true;
}

const heights = (building: MapBuilding): [number, number] => [GROUND_Y + building.base, GROUND_Y + Math.max(building.top, building.base + 0.4)];

/** The drawn buildings in front of an open floor, and the outlines whose blocks stand for them from afar. */
export function backdropGhosts(index: BackdropIndex, focus: BackdropFocus, view: AxisView, opened: ReadonlySet<number>): number[] {
  const { right, down, front, scale } = view;
  const screen = (x: number, y: number, z: number): Screen =>
    [(x * right[0] + y * right[1] + z * right[2]) * scale, (x * down[0] + y * down[1] + z * down[2]) * scale];
  const near = (x: number, y: number, z: number): number => x * front[0] + y * front[1] + z * front[2];
  const ring = focus.ring;
  if (ring.length < 3) return [];
  const floor = hull(ring.flatMap(([x, z]) => [screen(x, focus.floor, z), screen(x, focus.floor + STOREY, z)]));
  let cx = 0, cz = 0;
  for (const [x, z] of ring) [cx, cz] = [cx + x / ring.length, cz + z / ring.length];
  // Nearness compared at one height: what stands nearer on the ground, not what is merely taller.
  const middle = near(cx, focus.floor, cz);
  const box = ring.reduce((b, [x, z]) => [Math.min(b[0], x), Math.max(b[1], x), Math.min(b[2], z), Math.max(b[3], z)] as const,
    [Infinity, -Infinity, Infinity, -Infinity] as const);
  const reach = REACH + index.top * 1.5;
  const found = new Set<number>();
  for (const building of index.housesIn([box[0] - reach, box[1] + reach, box[2] - reach, box[3] + reach])) {
    if (opened.has(building.index)) continue;
    const [low, high] = heights(building), outer = building.rings[0] ?? [];
    if (high <= focus.floor) continue;
    const [bx, bz] = building.centre;
    if (near(bx, focus.floor, bz) <= middle) continue;
    if (!overlap(floor, hull(outer.flatMap(([x, z]) => [screen(x, low, z), screen(x, high, z)])))) continue;
    found.add(building.index);
    if (building.partOf !== undefined) found.add(building.partOf);
  }
  return [...found].sort((a, b) => a - b);
}

/** The contour of buildings as line segments in six-float vertices, true to their shape: the outer ring at the foot,
 * the wall tops along the eaves and up each gable, an upright at every corner that turns, and the ridge or the
 * spire's edges. */
export function ghostLines(index: BackdropIndex, buildings: readonly number[]): Float32Array {
  const out: number[] = [];
  const segment = (a: Point2, ya: number, b: Point2, yb: number): void => { out.push(a[0], ya, a[1], ...EDGE, b[0], yb, b[1], ...EDGE); };
  for (const i of buildings) {
    const building = index.building(i);
    if (!building || !index.drawsHouse(building)) continue;
    const shell = shellOf(building, index.outlineOf(building)), ring = building.rings[0] ?? [], { floor } = shell;
    const top = (p: Point2): number => heightAt(shell, p[0], p[1]), ridge: [Point2, number][] = [];
    for (let k = 0; k < ring.length; k++) {
      const before = ring[(k + ring.length - 1) % ring.length]!, p = ring[k]!, after = ring[(k + 1) % ring.length]!;
      segment(p, floor, after, floor);
      const tops = splitAtRidge(shell, p, after);
      for (let j = 0; j + 1 < tops.length; j++) segment(tops[j]!, top(tops[j]!), tops[j + 1]!, top(tops[j + 1]!));
      if (tops.length > 2) ridge.push([tops[1]!, top(tops[1]!)]);
      const ax = p[0] - before[0], az = p[1] - before[1], bx = after[0] - p[0], bz = after[1] - p[1];
      const turn = Math.abs(ax * bz - az * bx) / ((Math.hypot(ax, az) * Math.hypot(bx, bz)) || 1);
      if (turn > 0.25) segment(p, floor, p, top(p));
      if (shell.spire && turn > 0.25) segment(p, top(p), [shell.spire.x, shell.spire.z], shell.spire.eave + shell.spire.rise);
    }
    // The ridge runs between where the gable ends cross it.
    if (ridge.length === 2) segment(ridge[0]![0], ridge[0]![1], ridge[1]![0], ridge[1]![1]);
  }
  return new Float32Array(out);
}
