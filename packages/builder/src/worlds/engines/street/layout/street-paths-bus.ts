import { sampledPath } from "../../../shared/layout/street-paths-graph.ts";
import type { StreetStop } from "./street-path-types.ts";
import { stopComponents, transitNetwork } from "./street-transit-network.ts";
import type { Search, TransitLineRecord, TransitSchedule, TransitVisit } from "./street-router-types.ts";
import type { RouterCity } from "./street-scene.ts";

// Connect the signed bus stops along actual directed lanes. Keeping the stop
// in a straight part of the lane makes both the corner and the lap seam smooth.
export function busCircuitNetwork(city: RouterCity, search: Search, physicalSite: (id: string) => string): TransitSchedule {
  const road = city.streetPaths?.road, lines: TransitLineRecord[] = [];
  if (!road) return transitNetwork(city, search, physicalSite, lines);
  const hub = city.streetPaths?.hub;
  for (const { area, suffix, stops } of stopComponents(city, road, "bus", search)) {
    const bay = hub && stops.find(stop => stop.id === hub.stop);
    const curb = stops.filter(stop => stop !== bay);
    const [head] = curb;
    if (!head) continue;
    let order: StreetStop[] = [head];
    const unvisited = new Set(curb.slice(1));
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
    // A transit hub joins the same circuit where the detour is shortest, and the
    // line starts and ends in its bay.
    if (bay) {
      const gap = (a: StreetStop, b: StreetStop) => search(road, a.ride).distance(b.ride);
      let best = 0, extra = Infinity;
      for (let i = 0; i < order.length; i++) {
        const a = order[i]!, b = order[(i + 1) % order.length]!, cost = gap(a, bay) + gap(bay, b) - gap(a, b);
        if (cost < extra) { extra = cost; best = i + 1; }
      }
      order = [bay, ...order.slice(best), ...order.slice(0, best)];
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
    lines.push({
      id: "bus-line/" + suffix, area, terminal: terminal.id, stops: visits, length,
      ...(bay && hub ? { depot: { stop: bay.id, stalls: hub.stalls } } : {}),
    });
  }
  return transitNetwork(city, search, physicalSite, lines);
}
