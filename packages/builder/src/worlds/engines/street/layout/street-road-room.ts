// How far a vehicle may leave its line without leaving its street: to the kerb on its own side, and to the centre line,
// or the far kerb of a one-way street, on the other.
import { CITY_UNIT } from "@noopolis/model";
import type { SessionTrafficRoadMeta } from "./city-traffic-codec.ts";
import { HALF_STEP } from "./street-road-curves.ts";

/** Sideways room at a spot, scene units: how far left (at most 0) and right (at least 0) a vehicle may move in its own
 * half of the street, and in the whole street, which it takes only to pass something parked in its way. */
export type Room = readonly [left: number, right: number, farLeft: number, farRight: number];
/** The room of a vehicle of these half extents on its line at a spot. No street is known there: no room. */
export interface RoadRoom {
  (x: number, z: number, heading: number, long: number, wide: number): Room;
  /** The nearest place where an axle of this half width stands between the kerbs; its own place far from any street. */
  readonly between: (x: number, z: number, wide: number) => readonly [x: number, z: number];
}

/** The body may hang a hand over the kerb to make room for cyclists: the wheels stand further in and stay on the road. */
const CELL = 16, OVER_CENTRE = .25 / CITY_UNIT, OVER_KERB = .1 / CITY_UNIT, NEAR_KERB = 6 / CITY_UNIT;

/** The room on the car roads or, for buses, on the streets under their lines. */
export function buildRoadRoom(road: SessionTrafficRoadMeta | undefined, driveSide: "left" | "right", buses = false): RoadRoom | undefined {
  if (!road?.nodes || !road.links || !road.halves || buses && !road.busStreets) return undefined;
  const nodes = buses ? [] : road.nodes.split(",").map(Number), links = buses ? [] : road.links.split(",").map(Number), widths = buses ? [] : Array.from(road.halves, (half) => parseInt(half, 36) * HALF_STEP);
  if (buses) for (const way of road.busStreets!.split(";")) {
    const [width = 0, ...steps] = way.split(",").map((n) => Number(n) / 100);
    for (let i = 0, x = 0, z = 0; i < steps.length; i += 2) {
      const from = nodes.length / 2 - 1;
      nodes.push(x += steps[i]!, z += steps[i + 1]!);
      if (!i) continue;
      links.push(from, from + 1); widths.push(Math.abs(width));
      if (width > 0) { links.push(from + 1, from); widths.push(width); }
    }
  }
  const count = links.length / 2, segs = new Float64Array(count * 6), both = new Uint8Array(count), grid = new Map<number, number[]>(), pairs = new Set<number>();
  const pair = (a: number, b: number): number => a * 0x100000 + b, key = (cx: number, cz: number): number => (cx + 4096) * 8192 + cz + 4096;
  for (let e = 0; e < count; e++) pairs.add(pair(links[e * 2]!, links[e * 2 + 1]!));
  for (let e = 0; e < count; e++) {
    const f = links[e * 2]!, t = links[e * 2 + 1]!, ax = nodes[f * 2]!, az = nodes[f * 2 + 1]!, dx = nodes[t * 2]! - ax, dz = nodes[t * 2 + 1]! - az;
    const len = Math.hypot(dx, dz), half = widths[e]!;
    if (!(len > 1e-4) || !(half > 0)) continue;
    segs.set([ax, az, dx / len, dz / len, len, half], e * 6);
    both[e] = pairs.has(pair(t, f)) ? 1 : 0;
    for (let cx = Math.floor((Math.min(ax, ax + dx) - half - NEAR_KERB) / CELL); cx <= Math.floor((Math.max(ax, ax + dx) + half + NEAR_KERB) / CELL); cx++) {
      for (let cz = Math.floor((Math.min(az, az + dz) - half - NEAR_KERB) / CELL); cz <= Math.floor((Math.max(az, az + dz) + half + NEAR_KERB) / CELL); cz++) {
        const k = key(cx, cz), list = grid.get(k);
        if (list) list.push(e); else grid.set(k, [e]);
      }
    }
  }
  // The free width left and right of a point, along the vehicle's own sideways axis.
  const at = (x: number, z: number, c: number, s: number, wide: number, out: [number, number, number, number]): void => {
    let near = Infinity, left = 0, right = 0, farLeft = 0, farRight = 0;
    for (const e of grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []) {
      const o = e * 6, ux = segs[o + 2]!, uz = segs[o + 3]!, along = c * ux + s * uz;
      if (along < .9 && !(both[e] && along < -.9)) continue;
      const rx = x - segs[o]!, rz = z - segs[o + 1]!, on = Math.max(0, Math.min(segs[o + 4]!, rx * ux + rz * uz));
      const away = Math.hypot(rx - ux * on, rz - uz * on), half = segs[o + 5]!;
      if (away >= near || away > half) continue;
      const lat = (rz * ux - rx * uz) * Math.sign(along);
      near = away; left = farLeft = -half - lat - OVER_KERB; right = farRight = half - lat + OVER_KERB;
      if (both[e]) { if (driveSide === "left") right = Math.min(right, OVER_CENTRE - lat); else left = Math.max(left, -OVER_CENTRE - lat); }
    }
    out[0] = Math.max(out[0], Math.min(0, left + wide)); out[1] = Math.min(out[1], Math.max(0, right - wide));
    out[2] = Math.max(out[2], Math.min(0, farLeft + wide)); out[3] = Math.min(out[3], Math.max(0, farRight - wide));
  };
  const out: [number, number, number, number] = [0, 0, 0, 0];
  const room = (x: number, z: number, heading: number, long: number, wide: number): Room => {
    const c = Math.cos(heading), s = Math.sin(heading);
    out[0] = out[2] = -Infinity; out[1] = out[3] = Infinity;
    for (let k = -1; k <= 1; k++) at(x + c * long * k, z + s * long * k, c, s, wide, out);
    return out;
  };
  const between = (x: number, z: number, wide: number): readonly [number, number] => {
    // At a corner two streets are equally near: the mean of both, a few times over, leads to the corner without a jump.
    for (let round = 0; round < 6; round++) {
      let sum = 0, mx = 0, mz = 0;
      for (const e of grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []) {
        const o = e * 6, ux = segs[o + 2]!, uz = segs[o + 3]!, rx = x - segs[o]!, rz = z - segs[o + 1]!, on = Math.max(0, Math.min(segs[o + 4]!, rx * ux + rz * uz));
        const dx = rx - ux * on, dz = rz - uz * on, away = Math.hypot(dx, dz), over = away - Math.max(0, segs[o + 5]! - wide);
        if (over <= 1e-3) return [x, z];
        if (over >= NEAR_KERB) continue;
        const weight = (1 / over - 1 / NEAR_KERB) ** 2;
        sum += weight; mx += weight * dx * over / away; mz += weight * dz * over / away;
      }
      if (!sum) break;
      x -= mx / sum; z -= mz / sum;
    }
    return [x, z];
  };
  return Object.assign(room, { between });
}
