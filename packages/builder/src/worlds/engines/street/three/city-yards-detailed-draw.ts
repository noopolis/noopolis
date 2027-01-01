// The yards of the Detailed look: garden houses of boards with a door, a window and an eave, board fences on posts.
// Hedges and bushes stand among the trees (city-yard-plants.ts). An extension is a small house: the house tiles give it brick,
// windows and a door like the others.
import { finishSteps, type WorkSteps } from "../../../core/index.ts";
import { orientedBox, ringArea, type Point2 } from "../../../shared/layout/index.ts";
import type { CityMap, MapBuilding } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import type { YardDivider, YardPatch, YardRgb, YardShed, YardSurface } from "../layout/city-map-yards.ts";
import { yardsOf } from "../layout/city-yards-detailed.ts";
import { clearOfObstacles, TrunkGrid, wallClearance } from "../layout/city-yards-walls.ts";
import { ribbonEdges } from "./city-backdrop-lines.ts";
import { hashOf, rgb, wallLight, type BackdropSink } from "./city-backdrop-sink.ts";
import { cityPalette } from "./city-palettes.ts";
import { block } from "./city-detail-parts.ts";

// A yard's building from this height or ground area on, in metres, is an extension of its house.
const EXTENSION_HIGH = 2.9, EXTENSION_AREA = 16;
// Extensions take numbers past every house of the map.
const EXTENSION_INDEX = 1_000_000, EXTENSION_STEP = 40;
const BOARD = 0.11, FENCE_BOARD = 0.13, EAVE = 0.09;
const FRAME = rgb("#d9d6cc"), DOOR = rgb("#33443a"), PANE = rgb("#2f3b42");

// How far a crown may reach over a wall, and how far its trunk may step away from it, in units.
const WALL_REACH = 0.35, WALL_STEP = 0.42, TRUNK = 0.05;
const YARD_TREE_REPLACE_RADIUS = 2.2, SAME_TREE = 3.5 / CITY_UNIT, YARD_GRID_CELL = 4;

/** Detailed look map-tree skip set: keeps yard trees clear of walls, roads, water, rails and overlapping trunks. */
export function yardSkipMapTreesDetailed(map: CityMap): ReadonlySet<number> | undefined {
  return finishSteps(yardSkipSteps(map));
}

export function* yardSkipSteps(map: CityMap, trunks = new TrunkGrid()): WorkSteps<ReadonlySet<number> | undefined> {
  const yards = yardsOf(map);
  if (!yards || !yards.trees.length || !map.trees.length) return undefined;
  const grid = new Map<string, number[]>();
  for (let i = 0; i < yards.trees.length; i++) {
    const [x, z] = yards.trees[i]!.at;
    const key = Math.floor(x / YARD_GRID_CELL) + "," + Math.floor(z / YARD_GRID_CELL);
    const list = grid.get(key);
    if (list) list.push(i);
    else grid.set(key, [i]);
  }
  const skip = new Set<number>(), baseR2 = YARD_TREE_REPLACE_RADIUS ** 2, r2 = SAME_TREE ** 2;
  const restored: number[] = [], walls = wallClearance(map);
  for (let i = 0; i < map.trees.length; i++) {
    if (i % 128 === 0) yield;
    const [x, z] = map.trees[i]!;
    const inYard = yards.inPrivateYard(x, z), gx = Math.floor(x / YARD_GRID_CELL), gz = Math.floor(z / YARD_GRID_CELL);
    let hit = false, hitBase = false;
    for (let dx = -1; dx <= 1 && !hit; dx++) {
      for (let dz = -1; dz <= 1 && !hit; dz++) {
        const list = grid.get((gx + dx) + "," + (gz + dz));
        if (!list) continue;
        for (const yi of list) {
          const [yx, yz] = yards.trees[yi]!.at;
          const ox = x - yx, oz = z - yz, d2 = ox * ox + oz * oz;
          if (d2 <= baseR2) hitBase = true;
          if (d2 <= r2) { hit = true; break; }
        }
      }
    }
    const broughtBack = inYard || hitBase;
    if (hit || !walls(x, z) || (broughtBack && !clearOfObstacles(map, x, z))) skip.add(i);
    else if (broughtBack) restored.push(i);
    else trunks.add(x, z);
  }
  for (const i of restored) {
    const [x, z] = map.trees[i]!;
    if (trunks.near(x, z)) skip.add(i);
    else trunks.add(x, z);
  }
  return skip.size ? skip : undefined;
}
// A crown spreads over a wall lower than this share of the tree.
const LOW_WALL = 0.45;
// A surface leans to the colour it has in the sun on the air pictures: the baked one keeps the shadow of the houses,
// which falls on it once more.
const SUNLIT: Readonly<Partial<Record<YardSurface, YardRgb>>> = {
  stone: rgb("#8d897f"), gravel: rgb("#5f574a"), lawn: rgb("#66783f"), bed: rgb("#625f45"), woods: rgb("#585a3e"),
};

const shade = ([r, g, b]: YardRgb, k: number): YardRgb => [Math.min(1, r * k), Math.min(1, g * k), Math.min(1, b * k)];
const boardTone = (seed: number, i: number): number => 0.84 + (hashOf(seed + i * 31) % 100) / 100 * 0.3;

export const isExtension = (shed: YardShed): boolean => shed.roof !== "glass"
  && (shed.height * CITY_UNIT >= EXTENSION_HIGH || Math.abs(ringArea(shed.ring)) * CITY_UNIT ** 2 >= EXTENSION_AREA);

export function sunlitPatch({ surface, color }: YardPatch): YardRgb {
  const to = SUNLIT[surface];
  return to ? [color[0] * 0.35 + to[0] * 0.65, color[1] * 0.35 + to[1] * 0.65, color[2] * 0.35 + to[2] * 0.65] : color;
}

/** Where a tree stands and how wide its crown is: one that meets a wall grows along it, not over the roof, and its trunk
 *  stands a step away from the wall without stepping into water, roads, rails or another trunk. Null if blocked. */
export function clearOfRoofs(
  map: CityMap, x0: number, z0: number, height: number, width: number,
  nearTrunk?: (x: number, z: number) => boolean, walls = wallClearance(map),
): readonly [x: number, z: number, width: number] | null {
  if (walls(x0, z0) < TRUNK || !clearOfObstacles(map, x0, z0) || nearTrunk?.(x0, z0)) return null;
  const reach = height * width / 2, room = (x: number, z: number): number => walls(x, z, reach, height * LOW_WALL);
  let x = x0, z = z0, clear = room(x, z);
  if (clear < reach - WALL_REACH) for (let i = 0; i < 8; i++) {
    const px = x0 + Math.cos(i * Math.PI / 4) * WALL_STEP, pz = z0 + Math.sin(i * Math.PI / 4) * WALL_STEP, there = room(px, pz);
    if (there > clear && walls(px, pz) >= TRUNK && clearOfObstacles(map, px, pz) && !nearTrunk?.(px, pz)) [x, z, clear] = [px, pz, there];
  }
  return [x, z, Math.min(width, Math.max(width * 0.42, 2 * (clear + WALL_REACH) / height))];
}

/** Places Detailed-look yard trees clear of roofs, obstacles, and already-occupied trunks. */
export function yardTreePlacer(map: CityMap, trunks?: TrunkGrid): (x: number, z: number, height: number, width: number) => readonly [number, number, number] | null {
  let occupied = trunks;
  if (!occupied) {
    occupied = new TrunkGrid();
    const skipped = yardSkipMapTreesDetailed(map);
    for (let i = 0; i < map.trees.length; i++) if (!skipped?.has(i)) occupied.add(map.trees[i]![0], map.trees[i]![1]);
  }
  const walls = wallClearance(map);
  return (x, z, height, width) => {
    const place = clearOfRoofs(map, x, z, height, width, (px, pz) => occupied!.near(px, pz), walls);
    if (place) occupied!.add(place[0], place[1]);
    return place;
  };
}

/** The extensions among a tile's sheds, as houses the house tiles draw. */
export function yardExtensions(map: CityMap, sheds: readonly number[]): MapBuilding[] {
  const yards = yardsOf(map);
  return sheds.flatMap((index): MapBuilding[] => {
    const shed = yards?.sheds[index];
    if (!shed || !isExtension(shed)) return [];
    const ring = ringArea(shed.ring) < 0 ? [...shed.ring].reverse() : [...shed.ring];
    const house: MapBuilding = { index: EXTENSION_INDEX + index * EXTENSION_STEP, rings: [ring], use: "house", roof: "flat", top: shed.height, base: 0, year: 1900, centre: shed.centre, box: shed.box };
    // On a low wall in the shade dark red brick turns to pure red and dark brick to black: an extension takes the next
    // number with a brown or plastered wall.
    for (let i = 0; i < EXTENSION_STEP; i++) {
      const [r, g] = cityPalette(map.city).wallColor({ ...house, index: house.index + i }, hashOf(house.index + i));
      if (r < g * 1.45 && r > 0.27) return [{ ...house, index: house.index + i }];
    }
    return [house];
  });
}

/** One wall of upright boards from `a` to `b`. */
function boards(sink: BackdropSink, a: Point2, b: Point2, y0: number, y1: number, width: number, color: YardRgb, seed: number, light: number): void {
  const dx = b[0] - a[0], dz = b[1] - a[1], n = Math.max(1, Math.round(Math.hypot(dx, dz) / width));
  for (let i = 0; i < n; i++) {
    const s = i / n, t = (i + 1) / n, tone = shade(color, boardTone(seed, i));
    sink.quad([a[0] + dx * s, y0, a[1] + dz * s], [a[0] + dx * t, y0, a[1] + dz * t], [a[0] + dx * t, y1, a[1] + dz * t], [a[0] + dx * s, y1, a[1] + dz * s], tone, light);
  }
}

/** A garden house of boards. Its longest wall that looks into the yard carries the door. */
export function drawGardenHouse(sink: BackdropSink, map: CityMap, shed: YardShed, y0: number, seed: number): void {
  const box = orientedBox(shed.ring), [u0, v0] = box.lo, [u1, v1] = box.hi, vm = (v0 + v1) / 2;
  const at = (u: number, v: number): Point2 => [box.u[0] * u + box.v[0] * v, box.u[1] * u + box.v[1] * v];
  const pitched = shed.roof === "pitched", top = y0 + shed.height * (pitched ? 0.74 : 1), wood = shade(shed.wallColor, 1.25);
  const corners = [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)];
  let front = 0, room = -1;
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % 4]!, long = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = (b[1] - a[1]) / long, nz = -(b[0] - a[0]) / long;
    boards(sink, a, b, y0, top, BOARD, wood, seed + i * 7, wallLight(nx, nz));
    const [x, z] = [(a[0] + b[0]) / 2 + nx * 0.8, (a[1] + b[1]) / 2 + nz * 0.8];
    const open = map.buildingsNear(x, z, 0.1).some((h) => x > h.box[0] && x < h.box[1] && z > h.box[2] && z < h.box[3]) ? 0 : 10;
    if (open + long > room) [room, front] = [open + long, i];
  });
  const a = corners[front]!, b = corners[(front + 1) % 4]!, long = Math.hypot(b[0] - a[0], b[1] - a[1]), ex = (b[0] - a[0]) / long, ez = (b[1] - a[1]) / long;
  const panel = (from: number, wide: number, low: number, high: number, out: number, color: YardRgb): void => {
    const p: Point2 = [a[0] + ex * from + ez * out, a[1] + ez * from - ex * out], q: Point2 = [p[0] + ex * wide, p[1] + ez * wide];
    sink.quad([p[0], y0 + low, p[1]], [q[0], y0 + low, q[1]], [q[0], y0 + high, q[1]], [p[0], y0 + high, p[1]], color, wallLight(ez, -ex));
  };
  const high = Math.min(0.82, (top - y0) * 0.88), wide = 0.36, from = long * 0.18;
  panel(from - 0.03, wide + 0.06, 0, high + 0.03, 0.008, FRAME);
  panel(from, wide, 0, high, 0.014, DOOR);
  if (long > 1.1) {
    panel(long * 0.6 - 0.03, 0.42, high * 0.45, high * 0.95, 0.008, FRAME);
    panel(long * 0.6, 0.36, high * 0.45 + 0.03, high * 0.95 - 0.03, 0.014, PANE);
  }
  const roof = shed.roofColor, eave = [at(u0 - EAVE, v0 - EAVE), at(u1 + EAVE, v0 - EAVE), at(u1 + EAVE, v1 + EAVE), at(u0 - EAVE, v1 + EAVE)] as const;
  if (!pitched) {
    sink.polygon([eave], top + 0.05, roof, 0.94);
    eave.forEach((p, i) => boards(sink, p, eave[(i + 1) % 4]!, top - 0.03, top + 0.05, 9, wood, seed, 0.8));
    return;
  }
  const ridge = y0 + shed.height, r0 = at(u0 - EAVE, vm), r1 = at(u1 + EAVE, vm), low = top - 0.04;
  const slope = (p: Point2, q: Point2, r: Point2, s: Point2, light: number): void => sink.quad([p[0], low, p[1]], [q[0], low, q[1]], [r[0], ridge, r[1]], [s[0], ridge, s[1]], roof, light);
  slope(eave[0], eave[1], r1, r0, 0.96);
  slope(eave[2], eave[3], r0, r1, 0.84);
  for (const u of [u0, u1]) {
    const p = at(u, v0), q = at(u, v1), r = at(u, vm);
    sink.triangle([p[0], top, p[1]], [q[0], top, q[1]], [r[0], ridge, r[1]], wood, 0.88);
  }
}

/** A fence of boards between posts, nothing for a hedge (city-yard-plants.ts); false for what the plain look draws as well. */
export function drawDetailedDivider(sink: BackdropSink, { points, kind, height, color }: YardDivider, y0: number, seed: number): boolean {
  if (kind === "wood-fence") {
    const wood = shade(color, 1.2);
    for (const [side, edge] of ribbonEdges(points, 0.014).entries()) for (let i = 0; i + 1 < edge.length; i++) {
      const a = edge[i]!, b = edge[i + 1]!, long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, turn = side ? -1 : 1;
      boards(sink, a, b, y0, y0 + height, FENCE_BOARD, wood, seed + i * 13, wallLight(turn * (a[1] - b[1]) / long, turn * (b[0] - a[0]) / long));
    }
    for (let i = 0; i + 1 < points.length; i++) {
      const a = points[i]!, b = points[i + 1]!, n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.75));
      for (let k = 0; k <= n; k++) block(sink, a[0] + (b[0] - a[0]) * k / n, y0, a[1] + (b[1] - a[1]) * k / n, 0.05, height + 0.03, 0.05, shade(wood, 0.8), Math.atan2(b[1] - a[1], b[0] - a[0]));
    }
    return true;
  }
  return kind === "hedge-deciduous" || kind === "hedge-evergreen";
}
