// How far a vehicle may leave its line without leaving its street: to the kerb on its own side, and to the centre line,
// or the far kerb of a one-way street, on the other.
import { CITY_UNIT } from "@noopolis/model";
import type { SessionTrafficRoadMeta } from "./city-traffic-codec.ts";
import { HALF_STEP } from "./street-road-curves.ts";

/** Sideways room at a spot, scene units: how far left (at most 0) and right (at least 0) a vehicle may move in its own
 * half of the street, and in the whole street, which it takes only to pass something parked in its way. */
export type Room = readonly [left: number, right: number, farLeft: number, farRight: number];
/** The room of a vehicle of these half extents on its line at a spot. No street is known there: no room. */
export type RoadRoom = (x: number, z: number, heading: number, long: number, wide: number) => Room;

/** The body may hang a hand over the kerb to make room for cyclists: the wheels stand further in and stay on the road. */
const CELL = 16, OVER_CENTRE = .25 / CITY_UNIT, OVER_KERB = .1 / CITY_UNIT;

export function buildRoadRoom(road: SessionTrafficRoadMeta | undefined, driveSide: "left" | "right"): RoadRoom | undefined {
  if (!road?.nodes || !road.links || !road.halves) return undefined;
  const nodes = road.nodes.split(",").map(Number), links = road.links.split(",").map(Number), count = links.length / 2;
  const segs = new Float64Array(count * 6), both = new Uint8Array(count), grid = new Map<number, number[]>(), pairs = new Set<number>();
  const pair = (a: number, b: number): number => a * 0x100000 + b, key = (cx: number, cz: number): number => (cx + 4096) * 8192 + cz + 4096;
  for (let e = 0; e < count; e++) pairs.add(pair(links[e * 2]!, links[e * 2 + 1]!));
  for (let e = 0; e < count; e++) {
    const f = links[e * 2]!, t = links[e * 2 + 1]!, ax = nodes[f * 2]!, az = nodes[f * 2 + 1]!, dx = nodes[t * 2]! - ax, dz = nodes[t * 2 + 1]! - az;
    const len = Math.hypot(dx, dz), half = parseInt(road.halves[e] ?? "", 36) * HALF_STEP;
    if (!(len > 1e-4) || !(half > 0)) continue;
    segs.set([ax, az, dx / len, dz / len, len, half], e * 6);
    both[e] = pairs.has(pair(t, f)) ? 1 : 0;
    for (let cx = Math.floor((Math.min(ax, ax + dx) - half) / CELL); cx <= Math.floor((Math.max(ax, ax + dx) + half) / CELL); cx++) {
      for (let cz = Math.floor((Math.min(az, az + dz) - half) / CELL); cz <= Math.floor((Math.max(az, az + dz) + half) / CELL); cz++) {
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
  return (x, z, heading, long, wide) => {
    const c = Math.cos(heading), s = Math.sin(heading);
    out[0] = out[2] = -Infinity; out[1] = out[3] = Infinity;
    for (let k = -1; k <= 1; k++) at(x + c * long * k, z + s * long * k, c, s, wide, out);
    return out;
  };
}
