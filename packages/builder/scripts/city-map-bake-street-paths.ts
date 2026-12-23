// The ground every moving vehicle of a city sweeps with its whole body: each bus and tram line there and back, and each
// lane the road traffic drives. The street bake keeps bicycles, racks and parked cars out of it, and its test asks again.
import { compileProject, validateSociety, type Society } from "@noopolis/model";
import { liveSessionFiles } from "../src/simulation/live/index.ts";
import { CITY_UNIT } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { buildSessionRoadTraffic, type SessionTrafficInput } from "../src/worlds/engines/street/layout/street-traffic-placement.ts";
import { BodyGrid, boxBody } from "../src/worlds/engines/street/three/street-prop-bodies.ts";

interface Service { mode: string; stops: { path: number[][] }[] }
interface SessionRoad {
  trafficDriveSide?: "left" | "right"; trafficSignals?: SessionTrafficInput["signals"];
  trafficPlaces?: SessionTrafficInput["places"]; trafficRoad?: SessionTrafficInput["road"];
}

// Metres: the body and the air kept on both sides of it.
const LINE_BODY: Readonly<Record<string, readonly [long: number, wide: number, air: number]>> = { bus: [12, 2.55, 0.3], tram: [6, 2.4, 0.3] };
const CAR_BODY = [4.7, 1.9, 0.2] as const, STEP_M = 0.8, HIGH_M = 3;

/** Every place a vehicle body reaches while it drives its line or lane. `air` widens it beyond the bake's own margin. */
export function sweptByVehicles(society: Society, more = 0): { all: BodyGrid; lines: string[]; lanes: number } {
  const files = compileProject(validateSociety(society), liveSessionFiles), read = (name: string): unknown => JSON.parse(String(files[name]));
  const all = new BodyGrid(8), lines: string[] = [];
  const sweep = (a: readonly number[], b: readonly number[], [long, wide, air]: readonly [number, number, number]): void => {
    const [ax = 0, az = 0, ah = 0] = a, [bx = 0, bz = 0, bh = 0] = b, far = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(far * CITY_UNIT / STEP_M));
    const turn = Math.atan2(Math.sin(bh - ah), Math.cos(bh - ah));
    for (let i = 0; i < n; i++) all.add(boxBody([ax + (bx - ax) * i / n, az + (bz - az) * i / n], ah + turn * i / n, long, wide + 2 * (air + more), 0, HIGH_M));
  };
  for (const [id, { mode, stops }] of Object.entries(read("preview/world-data/services.json") as Record<string, Service>)) {
    const body = LINE_BODY[mode];
    if (!body) continue;
    lines.push(id);
    for (const { path } of stops) for (let i = 0; i + 1 < path.length; i++) {
      const pose = ([, x = 0, , z = 0, heading = 0]: readonly number[]): number[] => [x, z, heading];
      sweep(pose(path[i]!), pose(path[i + 1]!), body);
    }
  }
  const session = read("live-session.json") as SessionRoad;
  const routes = buildSessionRoadTraffic({
    driveSide: session.trafficDriveSide, signals: session.trafficSignals, places: session.trafficPlaces, road: session.trafficRoad,
  } as SessionTrafficInput)?.routes ?? [];
  for (const { points, headings, cumLen } of routes) for (let i = 0; i + 1 < cumLen.length; i++) {
    const heading = headings?.[i] ?? Math.atan2(points[i * 2 + 3]! - points[i * 2 + 1]!, points[i * 2 + 2]! - points[i * 2]!);
    sweep([points[i * 2]!, points[i * 2 + 1]!, heading], [points[i * 2 + 2]!, points[i * 2 + 3]!, headings?.[i + 1] ?? heading], CAR_BODY);
  }
  return { all, lines, lanes: routes.length };
}
