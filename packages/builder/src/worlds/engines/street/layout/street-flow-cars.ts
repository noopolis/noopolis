import { flowSlot } from "./street-flow-slots.ts";
import type { ViewRoadTraffic } from "./street-traffic-placement.ts";
import { throughRoads } from "./through-traffic.ts";
import { THROUGH_SLOTS, type ThroughDrive, flowPace, hashString, ROAD_FLOW_MODES, routeCounts, sampleRoadRoute, signalControlledDistance, type ViewRoadRoute } from "./street-traffic-routes.ts";

export interface FlowCar {
  readonly id: string;
  readonly mode: (typeof ROAD_FLOW_MODES)[number];
  readonly route: ViewRoadRoute;
  /** Its distance along the route at a tick. */
  readonly present?: (tick: number) => boolean;
  readonly travel: (tick: number) => number;
}
/** World place, heading (radians from x towards z) and the way it has come along its route, units. */
export interface FlowPlace { readonly x: number; readonly z: number; readonly heading: number; readonly travel: number }

/** Every car, van and taxi on the streets while `counts` of each are out. */
export function flowCars(view: ViewRoadTraffic, counts: Readonly<Record<string, number>>, seed: string, scale: number, tickSeconds: number, through?: ThroughDrive): FlowCar[] {
  const seedHash = hashString(seed || "noopolis");
  const shares = ROAD_FLOW_MODES.map((mode) => routeCounts(view.routes, view.totalRouteLength, Math.max(0, Math.round(counts[mode] ?? 0))));
  const busy = view.routes.reduce((sum, route) => sum + route.busy, 0);
  const passing = ROAD_FLOW_MODES.map((mode) => through && throughRoads(through.flow, mode, (n) => routeCounts(view.routes, busy, n, "busy")));
  return view.routes.flatMap((route, r) => {
    const density = shares.reduce((n, share, i) => n + share[r]! + (passing[i]?.since(Infinity)[r] ?? 0), 0) / route.length;
    return ROAD_FLOW_MODES.flatMap((mode, m) => {
      // The drivers leaving the convoy approach at their own free speeds. At the route's
      // common cruising speed the gap between two slots can never close on an unlit road.
      const { basePhase, speed } = flowPace(seedHash, route, mode, scale, false);
      const passers = passing[m], start = passers ? THROUGH_SLOTS : 0;
      // Only through drivers can be promised ahead of time. A resident may change destination on the next step.
      return Array.from({ length: passers?.most[r] ?? shares[m]![r]! }, (_, n) => {
        const k = start + n, slot = flowSlot(basePhase, k) * route.length;
        const travel = (tick: number) => signalControlledDistance(slot + tick * speed, route, view.signals, tick, speed, scale, density, tickSeconds, !!through).dist;
        return { id: `flow/${mode}/${route.index}/${k}`, mode, route, travel, ...(passers && through && {
          present(tick: number) {
            const raw = slot + tick * speed, at = raw % route.length, come = at + (travel(tick) > at + .001 ? route.length : 0);
            return n < passers.since((tick - come / speed) / through.pace)[r]!;
          },
        }) };
      });
    });
  });
}

export function flowPlace(car: FlowCar, tick: number, view: ViewRoadTraffic, scale: number): FlowPlace {
  const travel = car.travel(tick), [x, , z, heading] = sampleRoadRoute(car.route, travel, view.driveSide, scale);
  return { x, z, heading, travel };
}
