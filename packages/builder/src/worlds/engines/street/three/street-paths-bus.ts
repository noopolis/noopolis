import { sampledPath } from "../../../shared/layout/street-paths-graph.ts";
import type { StreetStop } from "../layout/street-path-types.ts";
import { stopComponents, transitNetwork } from "./street-transit-network.ts";
import type { Search, TransitLineRecord, TransitSchedule, TransitVisit } from "./street-router-types.ts";
import type { RouterCity } from "./street-scene.ts";

// Connect the signed bus stops along actual directed lanes. Keeping the stop
// in a straight part of the lane makes both the corner and the lap seam smooth.
export function busCircuitNetwork(city: RouterCity, search: Search, physicalSite: (id: string) => string): TransitSchedule {
  const road = city.streetPaths?.road, lines: TransitLineRecord[] = [];
  if (!road) return transitNetwork(city, search, physicalSite, lines);
  for (const { area, suffix, stops } of stopComponents(city, road, "bus", search)) {
    const [head] = stops;
    if (!head) continue;
    const order: StreetStop[] = [head], unvisited = new Set(stops.slice(1));
    for (let last = order.at(-1); last && unvisited.size; last = order.at(-1)) {
      const here = search(road, last.ride);
      let nearest: StreetStop | undefined, best = Infinity;
      for (const stop of unvisited) {
        const cost = here.distance(stop.ride);
        if (cost < best) { nearest = stop; best = cost; }
      }
      if (!nearest) break;
      order.push(nearest);
      unvisited.delete(nearest);
    }
    let length = 0;
    const visits: TransitVisit[] = [];
    for (const [i, stop] of order.entries()) {
      const next = order[(i + 1) % order.length]!;
      const legs = search(road, stop.ride).to(next.ride) ?? [];
      const path = sampledPath(legs.map(edge => ({ ...edge, mode: "bus" })));
      if (!path) break;
      visits.push({ ...stop, physicalId: stop.id, path, distance: length });
      length += path.length;
    }
    const terminal = visits[0];
    if (!terminal || visits.length < order.length) continue;
    lines.push({ id: "bus-line/" + suffix, area, terminal: terminal.id, stops: visits, length });
  }
  return transitNetwork(city, search, physicalSite, lines);
}
