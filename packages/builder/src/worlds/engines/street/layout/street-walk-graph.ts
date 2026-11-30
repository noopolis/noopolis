// @ts-nocheck
// Pedestrian nodes occupy their own range, even where their XYZ coincides
// with a bus or traffic lane. A street crossing can only lead to another walk.
const round = (value, scale) => Math.round(value * scale) / scale;
const distance = (a, b) => Math.hypot(...b.map((v, i) => v - a[i]));

export function appendWalkGraph(graph, streets, bindings) {
  const walk = streets.walk, routes = [], endpoints = new Set();
  for (const binding of bindings) {
    const stops = binding.parts.flatMap(({ legs }) => [walk.nodeAt(legs[0].from), walk.nodeAt(legs.at(-1).to)]);
    if (stops.some(stop => !stop)) continue;
    for (const stop of stops) endpoints.add(stop);
    routes.push(binding);
  }
  const adjacency = new Map();
  function connect(from, to, edge) {
    if (!adjacency.has(from)) adjacency.set(from, []);
    adjacency.get(from).push({ to, edge });
  }
  for (const edge of walk.edges) {
    const from = walk.nodeAt(edge.from), to = walk.nodeAt(edge.to);
    const bay = edge.surface === "parking-access" && (endpoints.has(from) || endpoints.has(to));
    if (!edge.section?.startsWith("walk/") && !bay) continue;
    connect(from, to, edge);
    connect(to, from, edge);
  }
  const ids = new Map();
  for (const [node, edges] of adjacency) {
    if (edges.length === 2 && !endpoints.has(node)) {
      const [a, b] = edges;
      if (a.edge.section === b.edge.section &&
        Math.abs(distance(a.to.at, b.to.at) - a.edge.length - b.edge.length) < .000001) continue;
    }
    ids.set(node, graph.nodes.length);
    graph.nodes.push([...node.at.map(n => round(n, 1e5)), 0]);
  }
  const linked = new Map();
  for (const [node, from] of ids) {
    const destinations = new Set();
    linked.set(from, destinations);
    for (const { to, edge } of adjacency.get(node)) {
      let previous = node, next = to;
      while (!ids.has(next)) {
        const onward = adjacency.get(next).find(step => step.to !== previous);
        previous = next;
        next = onward.to;
      }
      const end = ids.get(next);
      if (from === end || destinations.has(end)) continue;
      graph.links.push(edge.section ? [from, end, edge.section] : [from, end]);
      destinations.add(end);
    }
  }
  for (const { parts, bind } of routes) {
    const via = [];
    function mark(at, progress) {
      const id = ids.get(walk.nodeAt(at));
      if (id === undefined || id === via.at(-1)?.[1]) return;
      via.push([round(progress, 1e8), id]);
    }
    for (const { legs, range } of parts) {
      let travelled = 0;
      const length = legs.reduce((sum, leg) => sum + leg.length, 0);
      mark(legs[0].from, range[0]);
      for (const leg of legs) {
        travelled += leg.length;
        mark(leg.to, range[0] + (range[1] - range[0]) * travelled / length);
      }
    }
    if (via.length > 1 && via.every(([progress, id], i) => !i ||
      (progress > via[i - 1][0] && linked.get(via[i - 1][1])?.has(id)))) bind({ via });
  }
}
