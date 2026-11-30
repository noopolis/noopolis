// @ts-nocheck
import { sampledPath } from "../../../shared/layout/street-paths-graph.ts";
import { stopComponents, transitNetwork } from "./street-transit-network.ts";

// Connect the signed bus stops along actual directed lanes. Keeping the stop
// in a straight part of the lane makes both the corner and the lap seam smooth.
export function busCircuitNetwork(city, search, physicalSite) {
  const road = city.streetPaths?.road, lines = [];
  for (const { area, suffix, stops } of stopComponents(city, road, "bus", search)) {
    const order = [stops[0]], unvisited = new Set(stops.slice(1));
    while (unvisited.size) {
      const here = search(road, order.at(-1).ride);
      let nearest, best = Infinity;
      for (const stop of unvisited) {
        const cost = here.distance(stop.ride);
        if (cost < best) { nearest = stop; best = cost; }
      }
      order.push(nearest);
      unvisited.delete(nearest);
    }
    let length = 0;
    const visits = order.map((stop, i) => {
      const next = order[(i + 1) % order.length];
      const legs = search(road, stop.ride).to(next.ride);
      const path = sampledPath(legs.map(edge => ({ ...edge, mode: "bus" })));
      const visit = { ...stop, physicalId: stop.id, path, distance: length };
      length += path.length;
      return visit;
    });
    lines.push({ id: "bus-line/" + suffix, area, terminal: visits[0].id, stops: visits, length });
  }
  return transitNetwork(city, search, physicalSite, lines);
}
