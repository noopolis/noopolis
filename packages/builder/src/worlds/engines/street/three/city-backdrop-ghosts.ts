// The buildings of the Amsterdam backdrop that stand between the camera and a building opened in the cutaway, and
// the contours they are drawn with instead. A building hides the opened one when its block, seen from the camera,
// overlaps the open floor and stands nearer: the view leaves those out of the solid city and draws them as faint
// volumes with these edges, so the open floor shows and the street keeps its shape. A followed body (a tram the city
// tour rides with, a stop it holds on) clears the street trees whose crowns stand between it and the camera the same way.
import { plantTree } from "../layout/city-tree-plan.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import type { MapBuilding, MapBox } from "../layout/city-map-data.ts";
import type { Point2, AxisView } from "../../../shared/layout/index.ts";
import {
  floorFocusHull, ghostReach, prismHullOnce, prismOccludesFloor, rayOccludesPrism, PERSON_CLEARANCE,
} from "../../../shared/layout/index.ts";
import type { BackdropFocus } from "../../../shared/three/index.ts";
import type { BackdropIndex } from "./city-backdrop-index.ts";
import { heightAt, shellOf, splitAtRidge } from "./city-backdrop-buildings.ts";

// A storey over the open floor is what must show; how far round it to look for buildings, past their height.
const STOREY = 1.3, REACH = 12;
// Give a followed vehicle more room than a person.
const TREE_PAD = 2.6;
// The contour's colour, a calm translucent stone.
const EDGE = [0.78, 0.80, 0.84] as const;

const heights = (building: MapBuilding): [number, number] => [GROUND_Y + building.base, GROUND_Y + Math.max(building.top, building.base + 0.4)];

// A prism cannot cover the floor when its whole bounding box projects outside the floor on either screen axis.
function overlapsAxis(box: MapBox, low: number, high: number, axis: AxisView["right"], scale: number, min: number, max: number): boolean {
  const x = (box[0] + box[1]) / 2, y = (low + high) / 2, z = (box[2] + box[3]) / 2;
  const centre = (x * axis[0] + y * axis[1] + z * axis[2]) * scale;
  const radius = (Math.abs(axis[0]) * (box[1] - box[0]) + Math.abs(axis[1]) * (high - low) +
    Math.abs(axis[2]) * (box[3] - box[2])) * Math.abs(scale) / 2;
  return centre + radius >= min && centre - radius <= max;
}

/** The drawn buildings in front of an open floor or focused agent, and the outlines whose blocks stand for them from afar. */
export function backdropGhosts(index: BackdropIndex, focus: BackdropFocus, view: AxisView, opened: ReadonlySet<number>): number[] {
  const { ring, regions, agent } = focus;
  const subRegions = regions?.filter((r) => r.ring.length >= 3);
  if (!subRegions?.length && ring.length < 3 && !agent) return [];
  const targets = subRegions?.length
    ? subRegions.map((r) => floorFocusHull(r.ring, r.floor, view, STOREY))
    : ring.length >= 3 ? [floorFocusHull(ring, focus.floor, view, STOREY)] : [];
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  for (const t of targets) for (const [x, y] of t.hull) {
    left = Math.min(left, x); right = Math.max(right, x);
    top = Math.min(top, y); bottom = Math.max(bottom, y);
  }
  const seed: readonly (readonly [number, number])[] = subRegions?.length
    ? subRegions.flatMap((r) => r.ring)
    : ring.length ? ring : agent ? [[agent[0], agent[2]]] : [];
  const box = seed.reduce((b, [x, z]) => [Math.min(b[0], x), Math.max(b[1], x), Math.min(b[2], z), Math.max(b[3], z)] as const,
    [Infinity, -Infinity, Infinity, -Infinity] as const);
  const reach = ghostReach(index.top, focus.floor, view, REACH);
  const found = new Set<number>();
  for (const building of index.housesIn([box[0] - reach, box[1] + reach, box[2] - reach, box[3] + reach])) {
    if (opened.has(building.index)) continue;
    const [low, high] = heights(building), outer = building.rings[0] ?? [];
    let blocksFloor = false;
    if (targets.length && overlapsAxis(building.box, low, high, view.right, view.scale, left, right) &&
        overlapsAxis(building.box, low, high, view.down, view.scale, top, bottom)) {
      const hull = prismHullOnce(outer, low, high, view);
      blocksFloor = targets.some(t => prismOccludesFloor(t, low, high, outer, view, hull));
    }
    const blocksAgent = !!agent && rayOccludesPrism(agent, low, high, outer, view, PERSON_CLEARANCE);
    if (!blocksFloor && !blocksAgent) continue;
    found.add(building.index);
    if (building.partOf !== undefined) found.add(building.partOf);
  }
  if (agent) for (const i of index.treesIn([box[0] - reach, box[1] + reach, box[2] - reach, box[3] + reach])) {
    const { x, y, z, width, height, trunk, lean } = plantTree(index.map, i);
    const r = height * (width * .53 + Math.hypot(...lean));
    const crown: Point2[] = [[x - r, z - r], [x + r, z - r], [x + r, z + r], [x - r, z + r]];
    if (rayOccludesPrism(agent, y + trunk * height, y + height, crown, view, TREE_PAD)) found.add(-(i + 1));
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
    const building = i < 0 ? undefined : index.building(i); // a tree has no contour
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
      if (turn > 0.6) segment(p, floor, p, top(p));
      if (shell.spire && turn > 0.6) segment(p, top(p), [shell.spire.x, shell.spire.z], shell.spire.eave + shell.spire.rise);
    }
    // The ridge runs between where the gable ends cross it.
    if (ridge.length === 2) segment(ridge[0]![0], ridge[0]![1], ridge[1]![0], ridge[1]![1]);
  }
  return new Float32Array(out);
}
