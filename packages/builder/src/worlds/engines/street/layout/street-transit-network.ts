import { sampledPath } from "../../../shared/layout/street-paths-graph.ts";
import type { SampledPath, StreetGraph, StreetNode } from "../../../shared/layout/street-paths-graph.ts";
import { curbQueue } from "./street-paths-curb.ts";
import { realMapWaitingSpace } from "./city-stop-waiting.ts";
import type { Point3, StreetStop } from "./street-path-types.ts";
import { waitingSpace } from "../../../shared/layout/street-waiting-space.ts";
import type { Search, TransitJourney, TransitLineRecord, TransitRequest, TransitSchedule, TransitSeat } from "./street-router-types.ts";
import type { RouterCity } from "./street-scene.ts";

const byId = (a: StreetStop, b: StreetStop) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0;

export interface StopComponent { area: string; suffix: string; stops: StreetStop[] }

export function stopComponents(city: RouterCity, graph: StreetGraph, kind: "bus" | "rail", search: Search): StopComponent[] {
  const areas = new Map<string, Map<StreetNode, StreetStop>>(), counts = new Map<string, number>(), components: StopComponent[] = [];
  const areaOf = (stop: StreetStop) => stop.city || city.id || "local";
  for (const stop of [...(city.streetPaths?.stops[kind] || [])].sort(byId)) {
    // Buses serve a town. One connected railway can serve many towns.
    const area = kind === "rail" ? "" : areaOf(stop);
    let nodes = areas.get(area);
    if (!nodes) areas.set(area, nodes = new Map());
    const key = graph.nodeAt(stop.ride);
    if (key && !nodes.has(key)) nodes.set(key, stop);
  }
  for (const stops of areas.values()) {
    const remaining = new Set(stops.values());
    while (remaining.size) {
      const first = remaining.values().next().value;
      if (!first) break;
      const outward = search(graph, first.ride);
      const connected = [...remaining].filter(stop => Number.isFinite(outward.distance(stop.ride)) &&
        (!graph.directed || Number.isFinite(search(graph, stop.ride).distance(first.ride))));
      remaining.delete(first);
      for (const stop of connected) remaining.delete(stop);
      if (connected.length > 1) {
        const area = areaOf(first), number = (counts.get(area) || 0) + 1;
        counts.set(area, number);
        components.push({ area, suffix: area + (number > 1 ? "/" + number : ""), stops: connected });
      }
    }
  }
  return components;
}

function footpath(legs: Parameters<typeof sampledPath>[0] | null, at: Point3): SampledPath | null {
  if (!legs) return null;
  const walking = sampledPath(legs.map(leg => ({ ...leg, mode: "walk" })));
  if (walking) return walking;
  const pose = () => ({ at, mode: "walk", heading: 0 });
  return { length: 0, legs: [], driveRange: null, atDistance: pose, at: pose };
}

export function transitNetwork(city: RouterCity, search: Search, physicalSite: (id: string) => string, lines: TransitLineRecord[]): TransitSchedule {
  const network = city.streetPaths, cache = new Map<string, TransitJourney | null>();
  const signed = new Set<StreetNode>(network ? lines.flatMap(line => line.stops.flatMap(stop => network.walk.nodeAt(stop.walk) ?? [])) : []);
  function choose(start: string, end: string, requested?: TransitRequest): TransitJourney | null {
    const a = network?.ports.get(start), b = network?.ports.get(end);
    if (!network || !a || !b || start === end) return null;
    const leave = search(network.walk, a.walk), arrive = search(network.walk, b.walk);
    let choice: Omit<TransitJourney, "access" | "egress"> | undefined, best = Infinity;
    // An authored line may rename the service while retaining the same signed stops.
    const exactLine = requested?.line && (lines.some(l => l.id === requested.line) || !requested.board || !requested.alight);
    for (const line of lines) {
      if (exactLine && line.id !== requested.line) continue;
      for (const board of line.stops) {
        if (requested?.board && board.id !== requested.board) continue;
        const walk = leave.distance(board.walk);
        if (walk >= best) continue;
        for (const alight of line.stops) {
          if (board.physicalId === alight.physicalId || (requested?.alight && alight.id !== requested.alight)) continue;
          const rideDistance = alight.distance > board.distance ? alight.distance - board.distance :
            line.length - board.distance + alight.distance;
          const cost = walk + arrive.distance(alight.walk) + rideDistance * .36;
          if (cost < best) { best = cost; choice = { line, board, alight, rideDistance, cost }; }
        }
      }
    }
    if (!choice) return null;
    const access = footpath(leave.to(choice.board.walk), a.walk);
    const egress = footpath(search(network.walk, choice.alight.walk).to(b.walk), b.walk);
    return access && egress && { ...choice, access, egress };
  }
  function journey(from: string | null | undefined, to: string | null | undefined, requested?: TransitRequest): TransitJourney | null {
    if (from == null || to == null) return null;
    const a = physicalSite(from), b = physicalSite(to);
    const key = JSON.stringify([a, b, requested?.line, requested?.board, requested?.alight]);
    let found = cache.get(key);
    if (found === undefined) cache.set(key, found = choose(a, b, requested));
    return found;
  }
  const queues = new Map<StreetNode | undefined, (index: number) => TransitSeat | undefined>();
  const signs = [...signed].map(node => node.at);
  function queueAt(stop: StreetStop, index = 0, individual = false): TransitSeat | undefined {
    if (!network) return undefined;
    const origin = network.walk.nodeAt(stop.walk);
    if (!individual && !index) return { at: stop.walk, distance: 0 };
    let queue = queues.get(origin);
    if (!queue) {
      const shelter = [...(city.transit?.stations.values() ?? [])]
        .find((s) => Math.hypot(s.walk[0] - stop.walk[0], s.walk[2] - stop.walk[2]) < 0.05)?.at;
      const space = city.mapCity
        ? realMapWaitingSpace(city.mapCity, stop, city.residentScale || 1, shelter, city.mapArea)
        : waitingSpace(city, stop, signs);
      // The curb queue walks along a sampled path, which carries a heading too.
      const curb = space ? null : curbQueue(stop, network.walk, signed, city.residentScale || 1) as TransitSeat[];
      queue = space || ((i: number) => curb?.[i + 1]);
      queues.set(origin, queue);
    }
    return queue(Math.max(0, individual ? index : index - 1));
  }
  return { lines, journey, queueAt };
}
