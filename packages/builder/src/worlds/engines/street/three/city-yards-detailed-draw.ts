// The yards of the Detailed look: garden houses of boards with a door, a window and an eave, board fences on posts, and
// hedges and bushes of leaves (quay-prop-models.ts). An extension is a small house: the house tiles give it brick,
// windows and a door like the others.
import { orientedBox, ringArea, type Point2 } from "../../../shared/layout/index.ts";
import type { CityMap, MapBuilding } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import type { YardDivider, YardRgb, YardShed, YardShrub } from "../layout/city-map-yards.ts";
import { detailedYards, yardsOf } from "../layout/city-yards-detailed.ts";
import { ribbonEdges } from "./city-backdrop-lines.ts";
import { hashOf, rgb, wallLight, type BackdropSink } from "./city-backdrop-sink.ts";
import { block } from "./city-detail-parts.ts";
import { emitAmsterdamStreetProp } from "./city-street-props.ts";

// A yard's building from this height or ground area on, in metres, is an extension of its house.
const EXTENSION_HIGH = 2.9, EXTENSION_AREA = 16;
// Extensions take numbers past every house of the map.
const EXTENSION_INDEX = 1_000_000;
const BOARD = 0.11, FENCE_BOARD = 0.13, HEDGE_PIECE = 0.6, EAVE = 0.09;
const FRAME = rgb("#d9d6cc"), DOOR = rgb("#33443a"), PANE = rgb("#2f3b42");

const shade = ([r, g, b]: YardRgb, k: number): YardRgb => [Math.min(1, r * k), Math.min(1, g * k), Math.min(1, b * k)];
const boardTone = (seed: number, i: number): number => 0.84 + (hashOf(seed + i * 31) % 100) / 100 * 0.3;

export const isExtension = (map: CityMap, shed: YardShed): boolean => detailedYards(map) && shed.roof !== "glass"
  && (shed.height * CITY_UNIT >= EXTENSION_HIGH || Math.abs(ringArea(shed.ring)) * CITY_UNIT ** 2 >= EXTENSION_AREA);

/** The extensions among a tile's sheds, as houses the house tiles draw. */
export function yardExtensions(map: CityMap, sheds: readonly number[]): MapBuilding[] {
  const yards = yardsOf(map);
  return sheds.flatMap((index): MapBuilding[] => {
    const shed = yards?.sheds[index];
    if (!shed || !isExtension(map, shed)) return [];
    const ring = ringArea(shed.ring) < 0 ? [...shed.ring].reverse() : [...shed.ring];
    return [{ index: EXTENSION_INDEX + index, rings: [ring], use: "house", roof: "flat", top: shed.height, base: 0, year: 1930, centre: shed.centre, box: shed.box }];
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

/** A fence of boards between posts, or a hedge of leaves; false for what the plain look draws as well. */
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
  if (kind !== "hedge-deciduous" && kind !== "hedge-evergreen") return false;
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i]!, b = points[i + 1]!, long = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(long / HEDGE_PIECE)), yaw = Math.atan2(b[1] - a[1], b[0] - a[0]);
    for (let k = 0; k < n; k++) {
      const s = (k + 0.5) / n, scale = height * (0.94 + (hashOf(seed + i * 17 + k) % 100) / 1000);
      if (!emitAmsterdamStreetProp(sink, "yard-hedge", a[0] + (b[0] - a[0]) * s, y0, a[1] + (b[1] - a[1]) * s, k % 2 ? yaw + Math.PI : yaw, { scale, widthScale: long / n / scale * 1.04 })) return false;
    }
  }
  return true;
}

export function drawDetailedBush(sink: BackdropSink, { at: [x, z], radius, height }: YardShrub, y0: number, seed: number): boolean {
  const scale = (height + radius * 2) / 2;
  return emitAmsterdamStreetProp(sink, "yard-bush", x, y0, z, (hashOf(seed) % 628) / 100, { scale, widthScale: Math.max(0.8, Math.min(1.5, radius * 2 / scale)) });
}
