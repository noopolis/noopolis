// @ts-nocheck
import { nativeRoadRange } from "../../../shared/layout/street-clearance-path.ts";
import { navigationGraph } from "./street-navigation-graph.ts";
import { appendWalkGraph } from "./street-walk-graph.ts";
import { walkingBindings } from "../../../shared/layout/street-walk-routes.ts";

function walkingNodes(graph) {
  const incident = new Map(), walk = new Set();
  for (const [a, b, section] of graph.links) {
    if (!incident.has(a)) incident.set(a, []);
    if (!incident.has(b)) incident.set(b, []);
    incident.get(a).push(b);
    incident.get(b).push(a);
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
export function appendTransitNavigation(world, session, streets) {
  const target = world.navigation, bindings = [], changes = [];
  for (const line of Object.values(world.services || {})) {
    if (line.mode !== "bus") continue;
    for (const stop of line.stops) {
      const range = nativeRoadRange(stop.path);
      if (!stop.via && range) bindings.push({ rows: stop.path, range,
        bind: via => changes.push({ via, apply: gates => { stop.via = gates; } }) });
    }
  }
  const routes = Object.fromEntries(Object.entries(world.routes || {}).filter(([, r]) => r.ride && !r.ride.blocked));
  const walks = walkingBindings({ ...world, routes }, session, streets, true).map(binding => ({
    ...binding, bind: ({ via }) => changes.push({ via, apply: gates => binding.bind({ via: gates }) }),
  }));
  if (!walks.length && !bindings.length) return false;
  const network = streets.city.streetPaths, graph = navigationGraph(network, bindings);
  const driveCount = graph.nodes.length;
  if (walks.length) appendWalkGraph(graph, network, walks);
  if (!changes.length) return false;
  const key = (pose, walk) => (walk ? "walk/" : "road/") + pose.join("/");
  const walking = walkingNodes(target);
  const ids = new Map(target.nodes.map((pose, i) => [key(pose, walking.has(i)), i]));
  const remap = graph.nodes.map((pose, i) => {
    const id = key(pose, i >= driveCount);
    if (!ids.has(id)) { ids.set(id, target.nodes.length); target.nodes.push(pose); }
    return ids.get(id);
  });
  const linked = new Set(target.links.map(([a, b]) => a + "/" + b));
  for (const [a, b, section] of graph.links) {
    const from = remap[a], to = remap[b], pair = from + "/" + to;
    if (from === to || linked.has(pair)) continue;
    target.links.push(section ? [from, to, section] : [from, to]);
    linked.add(pair);
  }
  for (const { via, apply } of changes) apply(via.map(([progress, node]) => [progress, remap[node]]));
  return true;
}
