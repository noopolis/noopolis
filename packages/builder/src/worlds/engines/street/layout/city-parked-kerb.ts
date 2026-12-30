// Moves the parking places of a real city out of the traffic: a car whose place reaches into a lane stands at the kerb
// instead, or partly on the pavement where that is wide enough, as cars do along canals and in narrow streets.
import { CITY_UNIT } from "@noopolis/model";
import { VEHICLE_SIZES } from "../../../shared/layout/index.ts";
import type { CityMap } from "./city-map-data.ts";
import { WAY_CYCLE_LANE, WAY_TUNNEL } from "./city-map-format.ts";
import { ROAD_Y } from "./city-map-levels.ts";
import { projectOnSegment } from "./city-map-plane.ts";
import { CYCLE_LANE_WIDTH, DRIVABLE_WAYS, wayHalfWidth, waySidewalkKerbs } from "./city-map-way-width.ts";
import { stopClearanceIndex } from "./city-stop-clearance.ts";
import type { CityStopObstacles } from "./city-stop-obstacles.ts";
import { spotFootprintClear } from "./city-traffic-clearance.ts";
import { boxOverlap } from "./street-box-overlap.ts";
import type { Point2 } from "./street-path-types.ts";
import { sampleSmoothedLaneCurve } from "./street-road-curves.ts";
import type { ViewRoadRoute } from "./street-route-loops.ts";

export type ParkedSpot = readonly [x: number, y: number, z: number, heading: number];
interface Kerb { a: Point2; b: Point2; ux: number; uz: number; half: number; cycle: number; right: boolean; left: boolean }
interface Lane { x: number; z: number; c: number; s: number; long: number; wide: number }
interface Body { long: number; wide: number }

const m = (metres: number): number => metres / CITY_UNIT;
const body = (size: { length: number; width: number }): Body => ({ long: m(size.length / 2), wide: m(size.width / 2) });
const CAR = body(VEHICLE_SIZES.sedan), VAN = body(VEHICLE_SIZES.van), BUS = body(VEHICLE_SIZES.bus);
/** How far a car that moves may stand over the kerb and away from it, what stays free to walk beside it, and how far a place may move along its street. */
const OVER_KERB = m(1.1), FROM_KERB = m(.5), WALK = m(.9), REACH = m(150), SIDE_STEP = m(.1), SIDE_MOST = m(3.4);
/** Free side between a parked car and a passing van, in order of preference: the last lets it reach 5 cm into the lane. */
const LANE_GAPS = [m(.15), m(-.05)] as const;
/** More beside a bus: it passes without steering aside, for which a narrow street has no room. */
const BUS_SIDE = m(.25);

const CELL = 6;
const cellOf = (x: number, z: number): number => (Math.floor(x / CELL) + 32768) * 65536 + Math.floor(z / CELL) + 32768;
const eachCell = (x0: number, x1: number, z0: number, z1: number, take: (key: number) => void): void => {
  for (let x = Math.floor(x0 / CELL); x <= Math.floor(x1 / CELL); x++) for (let z = Math.floor(z0 / CELL); z <= Math.floor(z1 / CELL); z++) take((x + 32768) * 65536 + z + 32768);
};
const file = <T>(cells: Map<number, T[]>, key: number, item: T): void => { const list = cells.get(key); if (list) list.push(item); else cells.set(key, [item]); };

export function kerbSpots(
  map: CityMap, stops: CityStopObstacles, routes: readonly ViewRoadRoute[], doors: readonly Point2[], scale: number,
  places: readonly { readonly kind: string; readonly spots: readonly ParkedSpot[] }[], busPaths: readonly (readonly number[][])[] = [],
): ParkedSpot[][] {
  const all = places.flatMap(({ spots }) => spots), close = (x: number, z: number, reach: number): boolean =>
    all.some((spot) => Math.abs(spot[0] - x) < reach && Math.abs(spot[2] - z) < reach);
  const kerbs = new Map<number, Kerb[]>(), lanes = new Map<number, Lane[]>(), line: Lane[] = [];
  for (const way of map.ways) {
    if (!DRIVABLE_WAYS.has(way.kind) || way.flags & WAY_TUNNEL) continue;
    for (let i = 0; i + 1 < way.points.length; i++) {
      const a = way.points[i]!, b = way.points[i + 1]!, len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 1e-3 || !close((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, REACH + len / 2)) continue;
      const [right, left] = waySidewalkKerbs(way);
      const kerb: Kerb = { a, b, ux: (b[0] - a[0]) / len, uz: (b[1] - a[1]) / len, half: wayHalfWidth(way), cycle: way.flags & WAY_CYCLE_LANE ? CYCLE_LANE_WIDTH : 0, right, left };
      eachCell(Math.min(a[0], b[0]) - 6, Math.max(a[0], b[0]) + 6, Math.min(a[1], b[1]) - 6, Math.max(a[1], b[1]) + 6, (k) => file(kerbs, k, kerb));
    }
  }
  for (const route of routes) for (let d = 0; d < route.length; d += .3) {
    const [x, , z, h] = sampleSmoothedLaneCurve(route.points, route.cumLen, route.headings!, d);
    if (!close(x, z, REACH + 3)) continue;
    const lane = { x, z, c: Math.cos(h), s: Math.sin(h), long: VAN.long, wide: VAN.wide };
    line.push(lane); eachCell(x - 2.6, x + 2.6, z - 2.6, z + 2.6, (k) => file(lanes, k, lane));
  }
  // The buses drive their own lines, also where no car may go.
  for (const path of busPaths) for (let i = 0; i + 1 < path.length; i++) {
    const [, ax = 0, , az = 0, ah = 0] = path[i]!, [, bx = 0, , bz = 0, bh = 0] = path[i + 1]!, far = Math.hypot(bx - ax, bz - az), turn = Math.atan2(Math.sin(bh - ah), Math.cos(bh - ah));
    for (let d = 0; far > 1e-3 && d < far; d += .5) {
      const x = ax + (bx - ax) * d / far, z = az + (bz - az) * d / far, h = ah + (Math.abs(turn) > 2.2 ? 0 : turn * d / far);
      if (close(x, z, REACH + 4)) eachCell(x - 3.6, x + 3.6, z - 3.6, z + 3.6, (k) => file(lanes, k, { x, z, c: Math.cos(h), s: Math.sin(h), long: BUS.long, wide: BUS.wide + BUS_SIDE }));
    }
  }
  const clearance = stopClearanceIndex(map), taken: { spot: ParkedSpot; size: Body }[] = [];

  const onCycleLane = (k: Kerb, x: number, z: number, c: number, s: number, size: Body): boolean => {
    for (let i = -3; i <= 3; i++) for (let j = -2; j <= 2; j++) {
      const at: Point2 = [x + c * size.long * i / 3 - s * size.wide * j / 2, z + s * size.long * i / 3 + c * size.wide * j / 2], away = projectOnSegment(at, k.a, k.b).distance;
      if (away < k.half - .01 && away > k.half - k.cycle) return true;
    }
    return false;
  };
  const standsWell = (x: number, z: number, h: number, size: Body, moved: boolean): boolean => {
    const c = Math.cos(h), s = Math.sin(h);
    let near = Infinity, kerb: Kerb | undefined, across = 0;
    for (const k of kerbs.get(cellOf(x, z)) ?? []) {
      if (k.cycle && onCycleLane(k, x, z, c, s, size)) return false;
      if (Math.abs(c * k.ux + s * k.uz) < .9) continue;
      const hit = projectOnSegment([x, z], k.a, k.b);
      if (hit.distance - k.half < near) { near = hit.distance - k.half; kerb = k; across = (z - k.a[1]) * k.ux - (x - k.a[0]) * k.uz; }
    }
    if (!kerb && moved) return false;
    if (kerb) {
      const over = Math.abs(across) + size.wide - kerb.half;
      if (moved && over < -FROM_KERB) return false;
      if (moved && over > .02) {
        const out = Math.sign(across) * Math.sign(c * kerb.ux + s * kerb.uz) * (size.wide + WALK);
        if (over > OVER_KERB || !(across > 0 ? kerb.right : kerb.left)) return false;
        for (const along of [-size.long, 0, size.long]) if (clearance.inGroundBuilding(x + c * along - s * out, z + s * along + c * out)) return false;
      }
    }
    if (!spotFootprintClear(map, stops, x, z, h, Math.max(1, size.long), Math.max(.48, size.wide), scale)) return false;
    const blocks = (px: number, pz: number, room: number): boolean =>
      Math.abs((px - x) * c + (pz - z) * s) < size.long + room && Math.abs((pz - z) * c - (px - x) * s) < size.wide + room;
    const { trees, cycleways, crossings } = clearance.localObstacles([x, z], 3);
    if (trees.some((tree) => blocks(tree[0], tree[1], m(.3))) || crossings.some((at) => blocks(at[0], at[1], m(1))) || doors.some((door) => blocks(door[0], door[1], m(.6)))) return false;
    return !cycleways.some(({ a, b, half }) => {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return boxOverlap(x, z, c, s, size.long, size.wide, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (b[0] - a[0]) / len, (b[1] - a[1]) / len, len / 2 + half, half, m(.1)) > 0;
    });
  };
  const inLane = (x: number, z: number, h: number, size: Body, gap: number): boolean => {
    const c = Math.cos(h), s = Math.sin(h);
    return (lanes.get(cellOf(x, z)) ?? []).some((lane) => boxOverlap(x, z, c, s, size.long, size.wide, lane.x, lane.z, lane.c, lane.s, lane.long, lane.wide, gap) > 0);
  };
  const isFree = ([x, , z, h]: ParkedSpot, size: Body): boolean => {
    const c = Math.cos(h), s = Math.sin(h);
    return !taken.some((t) => boxOverlap(x, z, c, s, size.long, size.wide, t.spot[0], t.spot[2], Math.cos(t.spot[3]), Math.sin(t.spot[3]), t.size.long, t.size.wide, m(.4)) > 0);
  };
  const round = (n: number): number => Math.round(n * 1000) / 1000;
  // The places at the kerbs beside each point of a lane, worked out once for each size of car.
  const beside = new Map<Lane, ParkedSpot[]>(), besideVan = new Map<Lane, ParkedSpot[]>();
  const kerbsOf = (lane: Lane, size: Body): ParkedSpot[] => {
    const known = size === VAN ? besideVan : beside, h = Math.atan2(lane.s, lane.c);
    let out = known.get(lane);
    if (out) return out;
    known.set(lane, (out = []));
    for (const way of [1, -1]) search: for (const gap of LANE_GAPS) for (let off = 0; off <= SIDE_MOST; off += SIDE_STEP) {
      const over = way * (VAN.wide + size.wide + gap + m(.01) + off), x = lane.x - lane.s * over, z = lane.z + lane.c * over;
      if (inLane(x, z, h, size, gap) || !standsWell(x, z, h, size, true)) continue;
      out.push([round(x), ROAD_Y, round(z), round(h)]);
      break search;
    }
    return out;
  };

  return places.map(({ kind, spots }) => spots.flatMap((spot): ParkedSpot[] => {
    const [x, y, z, h] = spot, size = kind === "depot" ? VAN : CAR;
    for (const gap of LANE_GAPS) for (let side = 0; side <= SIDE_MOST; side += SIDE_STEP) for (const over of side ? [side, -side] : [0]) {
      const at: ParkedSpot = [round(x - Math.sin(h) * over), y, round(z + Math.cos(h) * over), h];
      if (inLane(at[0], at[2], h, size, gap) || !isFree(at, size) || !standsWell(at[0], at[2], h, size, side > 0)) continue;
      taken.push({ spot: at, size });
      return [at];
    }
    // No room beside its place: the nearest free place at a kerb of the same streets.
    const away = (lane: Lane): number => Math.hypot(lane.x - x, lane.z - z);
    for (const lane of line.filter((at, i) => i % 5 === 0 && away(at) < REACH).sort((a, b) => away(a) - away(b))) for (const at of kerbsOf(lane, size)) if (isFree(at, size)) {
      taken.push({ spot: at, size });
      return [at];
    }
    return [];
  }));
}
