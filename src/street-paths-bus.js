import { sampledPath } from "./street-paths-graph.js";
import { curbQueue } from "./street-paths-curb.js";

const byId = (a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
const mark = (legs, mode) => legs.map(leg => ({ ...leg, mode }));

function footpath(legs, at) {
  if (!legs) return null;
  return sampledPath(mark(legs, "walk")) || { length: 0, legs: [], at: () => ({ at, mode: "walk", heading: 0 }) };
}

// Serve mutually reachable signed stops in each town. A pin in a straight lane
// is the end of one leg and the start of the next, also when the line wraps.
export function busCircuitNetwork(city, search, physicalSite) {
  const network = city.streetPaths, lines = [], areas = new Map(), cache = new Map();
  const signed = new Set();
  for (const stop of [...(network?.stops.bus || [])].sort(byId)) {
    signed.add(network.walk.nodeAt(stop.walk));
    const area = stop.city || city.id || "local";
    if (!areas.has(area)) areas.set(area, new Map());
    const key = stop.ride.map(n => Math.round(n * 10000)).join("/");
    if (!areas.get(area).has(key)) areas.get(area).set(key, stop);
  }
  for (const [area, stops] of areas) {
    const remaining = new Set(stops.values());
    let number = 0;
    while (remaining.size) {
      const first = remaining.values().next().value, outward = search(network.road, first.ride);
      const connected = [...remaining].filter(s => Number.isFinite(outward.distance(s.ride)) &&
        Number.isFinite(search(network.road, s.ride).distance(first.ride)));
      remaining.delete(first);
      for (const stop of connected) remaining.delete(stop);
      if (connected.length < 2) continue;
      const order = [first], next = new Set(connected);
      next.delete(first);
      while (next.size) {
        const here = search(network.road, order.at(-1).ride);
        let nearest, best = Infinity;
        for (const stop of next) {
          const cost = here.distance(stop.ride);
          if (cost < best) { nearest = stop; best = cost; }
        }
        order.push(nearest);
        next.delete(nearest);
      }
      const visits = [], id = "bus-line/" + area + (number ? "/" + (number + 1) : "");
      let length = 0;
      for (let i = 0; i < order.length; i++) {
        const stop = order[i], nextStop = order[(i + 1) % order.length];
        const path = sampledPath(mark(search(network.road, stop.ride).to(nextStop.ride), "bus"));
        if (!path) break;
        visits.push({ ...stop, path, distance: length });
        length += path.length;
      }
      if (visits.length !== order.length) continue;
      lines.push({ id, area, stops: visits, length });
      number++;
    }
  }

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
          if (board === alight || (requested?.alight && alight.id !== requested.alight)) continue;
          const rideDistance = alight.distance > board.distance ? alight.distance - board.distance :
            line.length - board.distance + alight.distance;
          const cost = walk + arrive.distance(alight.walk) + rideDistance * .36;
          if (cost < best) { best = cost; choice = { line, board, alight, rideDistance }; }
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
  const queues = new WeakMap();
  function queueAt(stop, index) {
    if (!queues.has(stop)) queues.set(stop, curbQueue(stop, network.walk, signed, city.residentScale || 1));
    const positions = queues.get(stop);
    const assigned = Number.isSafeInteger(index) ? Math.max(0, index) : 0;
    return positions[Math.min(assigned, positions.length - 1)];
  }
  return { lines, journey, queueAt };
}
