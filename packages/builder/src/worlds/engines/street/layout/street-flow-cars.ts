// The flow vehicles of the streets one by one, wherever the camera looks: who they are and where each one is at any
// moment. The drawing (street-traffic-routes.ts) places the same cars, only those in view, and moves one back a little
// where two would touch.
import { flowSlot } from "./street-flow-slots.ts";
import type { ViewRoadTraffic } from "./street-traffic-placement.ts";
import { flowPace, ROAD_FLOW_MODES, routeCounts, sampleRoadRoute, signalControlledDistance, type ViewRoadRoute } from "./street-traffic-routes.ts";

export interface FlowCar {
  readonly id: string;
  readonly mode: (typeof ROAD_FLOW_MODES)[number];
  readonly route: ViewRoadRoute;
  /** Its distance along the route at a tick. */
  readonly travel: (tick: number) => number;
}
/** World place, heading (radians from x towards z) and the way it has come along its route, units. */
export interface FlowPlace { readonly x: number; readonly z: number; readonly heading: number; readonly travel: number }

/** Every car, van and taxi on the streets while `counts` of each are out. */
export function flowCars(view: ViewRoadTraffic, counts: Readonly<Record<string, number>>, seed: string, scale: number, tickSeconds: number): FlowCar[] {
  const shares = ROAD_FLOW_MODES.map((mode) => routeCounts(view.routes, view.totalRouteLength, Math.max(0, Math.round(counts[mode] ?? 0))));
  return view.routes.flatMap((route, r) => {
    const density = shares.reduce((n, share) => n + share[r]!, 0) / route.length;
    return ROAD_FLOW_MODES.flatMap((mode, m) => {
      const { basePhase, speed } = flowPace(seed, route, mode, scale);
      return Array.from({ length: shares[m]![r]! }, (_, k) => ({
        id: `flow/${mode}/${route.index}/${k}`, mode, route,
        travel: (tick: number) => signalControlledDistance(flowSlot(basePhase, k) * route.length + tick * speed, route, view.signals, tick, speed, scale, density, tickSeconds).dist,
      }));
    });
  });
}

export function flowPlace(car: FlowCar, tick: number, view: ViewRoadTraffic, scale: number): FlowPlace {
  const travel = car.travel(tick), [x, , z, heading] = sampleRoadRoute(car.route, travel, view.driveSide, scale);
  return { x, z, heading, travel };
}
