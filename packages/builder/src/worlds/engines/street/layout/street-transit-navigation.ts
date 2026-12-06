import { nativeRoadRange } from "../../../shared/layout/street-clearance-path.ts";
import { navigationGraph } from "./street-navigation-graph.ts";
import { appendWalkGraph } from "./street-walk-graph.ts";
import type { WalkBinding, WalkNetwork } from "./street-walk-graph.ts";
import type { NavigationBinding, NavigationLink, Pose, Via } from "./street-navigation-graph.ts";
import type { RoadGraph } from "./street-navigation-lanes.ts";
import type { WalkSession, WalkStreets, WalkWorld } from "../../../shared/layout/street-walk-routes.ts";
import { walkingBindings } from "../../../shared/layout/street-walk-routes.ts";

export interface StopRecord {
  id: string;
  path: number[][];
  via?: Via;
  stations?: number[][];
  [key: string]: unknown;
}

export interface ServiceLine {
  mode: string;
  terminal?: string;
  stops: StopRecord[];
  [key: string]: unknown;
}

export interface NavigationWorld extends WalkWorld {
  navigation?: { nodes: Pose[]; links: NavigationLink[] };
  services?: Record<string, ServiceLine>;
  [key: string]: unknown;
}

export interface StreetNetwork {
  road: RoadGraph;
  bike?: RoadGraph;
  walk: WalkNetwork;
  walkways?: unknown[];
  roads?: unknown[];
}

export interface StreetsHandle extends WalkStreets {
  city: { residentScale?: number | undefined; streetPaths: StreetNetwork & WalkStreets["city"]["streetPaths"] };
}

function walkingNodes(graph: { links: NavigationLink[] }) {
  const incident = new Map<number, number[]>(), walk = new Set<number>();
  for (const [a, b, section] of graph.links) {
    if (!incident.has(a)) incident.set(a, []);
    if (!incident.has(b)) incident.set(b, []);
    incident.get(a)!.push(b);
    incident.get(b)!.push(a);
    if (section?.startsWith("walk/")) { walk.add(a); walk.add(b); }
  }
  // Parking connectors are unlabelled, but belong to the same disjoint
  // pedestrian component. Road and foot poses may share XYZ at a curb.
  for (const node of walk)
    for (const neighbor of incident.get(node) || []) walk.add(neighbor);
  return walk;
}

// When a new service is added to an existing Simfile, append its graph gates
// without renumbering any old route, changing a link or changing a closure.
export function appendTransitNavigation(world: NavigationWorld, session: WalkSession, streets: StreetsHandle): boolean {
  const target = world.navigation!, bindings: NavigationBinding[] = [], changes: { via: Via; apply: (gates: Via) => void }[] = [];
  for (const line of Object.values(world.services || {})) {
    if (line.mode !== "bus") continue;
    for (const stop of line.stops) {
      const range: [number, number] | undefined = nativeRoadRange(stop.path);
      if (!stop.via && range) bindings.push({ rows: stop.path, range,
        bind: via => changes.push({ via, apply: gates => { stop.via = gates; } }) });
    }
  }
  const routes = Object.fromEntries(Object.entries(world.routes || {}).filter(([, r]) => r.ride && !r.ride.blocked));
  const rawWalks: WalkBinding[] = walkingBindings({ ...world, routes }, session, streets, true, undefined);
  const walks = rawWalks.map(binding => ({
    ...binding, bind: ({ via }: { via: Via }) => changes.push({ via, apply: gates => binding.bind({ via: gates }) }),
  }));
  if (!walks.length && !bindings.length) return false;
  const network = streets.city.streetPaths;
  const graph = navigationGraph(network, bindings, !network.bike);
  const driveCount = graph.nodes.length;
  if (walks.length) appendWalkGraph(graph, network, walks);
  if (!changes.length) return false;
  const key = (pose: Pose, walk: boolean) => (walk ? "walk/" : "road/") + pose.join("/");
  const walking = walkingNodes(target);
  const ids = new Map(target.nodes.map((pose, i) => [key(pose, walking.has(i)), i]));
  const remap = graph.nodes.map((pose, i) => {
    if (network.bike && i < driveCount) {
      // The added bus service owns its collector poses, even at a shared car stop.
      target.nodes.push(pose);
      return target.nodes.length - 1;
    }
    const id = key(pose, i >= driveCount);
    if (!ids.has(id)) { ids.set(id, target.nodes.length); target.nodes.push(pose); }
    return ids.get(id);
  });
  const linked = new Set(target.links.map(([a, b]) => a + "/" + b));
  for (const [a, b, section, profile] of graph.links) {
    const from = remap[a]!, to = remap[b]!, pair = from + "/" + to;
    if (from === to || linked.has(pair)) continue;
    target.links.push(section && profile ? [from, to, section, profile] : section ? [from, to, section] : [from, to]);
    linked.add(pair);
  }
  for (const { via, apply } of changes) apply(via.map(([progress, node]): [number, number] => [progress, remap[node]!]));
  return true;
}
