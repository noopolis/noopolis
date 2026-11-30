// @ts-nocheck
import { sampledPath } from "../../../shared/layout/street-paths-graph.ts";
import { curbQueue } from "../layout/street-paths-curb.ts";
import { waitingSpace } from "../../../shared/three/street-waiting-space.ts";

const byId = (a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0;

export function stopComponents(city, graph, kind, search) {
  const areas = new Map(), counts = new Map(), components = [];
  const areaOf = stop => stop.city || city.id || "local";
  for (const stop of [...(city.streetPaths?.stops[kind] || [])].sort(byId)) {
    // Buses serve a town. One connected railway can serve many towns.
    const area = kind === "rail" ? "" : areaOf(stop);
    if (!areas.has(area)) areas.set(area, new Map());
    const key = graph.nodeAt(stop.ride);
    if (key && !areas.get(area).has(key)) areas.get(area).set(key, stop);
  }
  for (const stops of areas.values()) {
    const remaining = new Set(stops.values());
    while (remaining.size) {
      const first = remaining.values().next().value, outward = search(graph, first.ride);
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

function footpath(legs, at) {
  if (!legs) return null;
  return sampledPath(legs.map(leg => ({ ...leg, mode: "walk" }))) || { length: 0, legs: [], at: () => ({ at, mode: "walk", heading: 0 }) };
}

export function transitNetwork(city, search, physicalSite, lines) {
  const network = city.streetPaths, cache = new Map();
  const signed = new Set(lines.flatMap(line => line.stops.map(stop => network.walk.nodeAt(stop.walk))));
  function choose(start, end, requested) {
    const a = network?.ports.get(start), b = network?.ports.get(end);
    if (!a || !b || start === end) return null;
    const leave = search(network.walk, a.walk), arrive = search(network.walk, b.walk);
    let choice, best = Infinity;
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
  function journey(from, to, requested) {
    const a = physicalSite(from), b = physicalSite(to);
    const key = JSON.stringify([a, b, requested?.line, requested?.board, requested?.alight]);
    if (!cache.has(key)) cache.set(key, choose(a, b, requested));
    return cache.get(key);
  }
  const queues = new Map(), signs = [...signed].filter(Boolean).map(node => node.at);
  function queueAt(stop, index = 0, individual = false) {
    const origin = network.walk.nodeAt(stop.walk);
    if (!individual && !index) return { at: stop.walk, distance: 0 };
    if (!queues.has(origin)) {
      const space = waitingSpace(city, stop, signs);
      const curb = space ? null : curbQueue(stop, network.walk, signed, city.residentScale || 1);
      queues.set(origin, space || (i => curb[i + 1]));
    }
    return queues.get(origin)(Math.max(0, individual ? index : index - 1));
  }
  return { lines, journey, queueAt };
}
