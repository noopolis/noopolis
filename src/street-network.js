import { StreetGraph } from "./street-paths-graph.js";

// A physical skin fills these networks from the parts it places. Foot-only
// places can expose a walking entrance with no driveway, stops or services.
export function streetNetwork({
  walk = new StreetGraph(), road = new StreetGraph(true), track = new StreetGraph(), river = new StreetGraph(),
  ports = new Map(), stops = {}, circuits = [], ...geometry
} = {}) {
  return { walk, road, track, river, ports, stops: { bus: [], rail: [], boat: [], ...stops }, circuits, ...geometry };
}

export function connectStreetGate(network, id, walk, lanes = []) {
  const gate = network.walk.node(walk).at;
  network.ports.set(id, { walk: gate, ...(lanes.length > 0 && { drive: gate }) });
  for (const lane of lanes) {
    network.road.link(lane, gate, "junction");
    network.road.link(gate, lane, "junction");
  }
}

export function composeStreetNetwork(target, source, scope, transform) {
  for (const name of ["walk", "road", "track", "river"])
    for (const edge of source[name].edges)
      target[name].link(transform(edge.from), transform(edge.to), edge.surface);
  for (const [id, port] of source.ports) {
    target.ports.set(id, { walk: transform(port.walk), ...(port.drive && { drive: transform(port.drive) }) });
  }
  for (const [mode, stops] of Object.entries(source.stops)) {
    const placed = target.stops[mode] ||= [];
    for (const stop of stops) placed.push({
      id: scope + "/" + stop.id, city: stop.city ? scope + "/" + stop.city : scope,
      walk: transform(stop.walk), ride: transform(stop.ride),
    });
  }
  for (const service of source.circuits)
    target.circuits.push({ ...service, id: scope + "/" + service.id, points: service.points.map(transform) });
  if (source.gate) connectStreetGate(target, scope, transform(source.gate), source.gateLanes?.map(transform));
}

// A skin supplies the very polylines it used to draw the regional roads.
export function joinRegionalPaths(network, routes, transform) {
  for (const { from, to, points } of routes) {
    const road = points.map(transform);
    if (road.length < 2) continue;
    for (const [id, point] of [[from, road[0]], [to, road.at(-1)]])
      if (id && !network.ports.has(id)) network.ports.set(id, { walk: point, drive: point });
    for (let i = 1; i < road.length; i++) {
      const a = road[i - 1], b = road[i];
      network.walk.link(a, b, "regional-road");
      network.road.link(a, b, "regional-road");
      network.road.link(b, a, "regional-road");
    }
  }
}
