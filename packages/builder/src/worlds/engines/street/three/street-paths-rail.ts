// @ts-nocheck
import { sampledPath } from "../../../shared/layout/street-paths-graph.ts";
import { stopComponents, transitNetwork } from "./street-transit-network.ts";

function lastPlatform(stops, distances) {
  return stops.reduce((best, stop) => distances.distance(stop.ride) > distances.distance(best.ride) ? stop : best);
}

// A two-cab consist reverses direction without turning around on the platform.
// Both visits therefore use the same body axis at every physical track node.
function railHeadings(track, fromTerminal) {
  const headings = new Map();
  return at => {
    const node = track.nodeAt(at);
    if (headings.has(node)) return headings.get(node);
    let x = 0, z = 0;
    for (const other of node.out.keys()) {
      const dx = other.at[0] - at[0], dz = other.at[2] - at[2];
      const distance = Math.hypot(dx, dz);
      if (!distance) continue;
      const sign = fromTerminal.distance(other.at) >= fromTerminal.distance(at) ? 1 : -1;
      x += sign * dx / distance;
      z += sign * dz / distance;
    }
    const heading = Math.atan2(z, x);
    headings.set(node, heading);
    return heading;
  };
}

function railStations(path, heading) {
  const rounded = value => +value.toFixed(5);
  const rows = [], first = path.legs[0].from;
  let distance = 0;
  rows.push([0, ...first.map(rounded), rounded(heading(first))]);
  for (const edge of path.legs) {
    distance += edge.length;
    rows.push([+(distance / path.length).toFixed(8), ...edge.to.map(rounded), rounded(heading(edge.to))]);
  }
  return rows;
}

export function railCircuitNetwork(city, search, physicalSite) {
  const track = city.streetPaths?.track, lines = [];
  for (const { area, suffix, stops } of stopComponents(city, track, "rail", search)) {
    const far = lastPlatform(stops, search(track, stops[0].ride));
    const other = lastPlatform(stops, search(track, far.ride));
    const terminal = far.id < other.id ? far : other;
    const outward = search(track, terminal.ride), heading = railHeadings(track, outward);
    const ordered = stops.slice().sort((a, b) => outward.distance(a.ride) - outward.distance(b.ride));
    const visits = ordered.map(stop => ({ ...stop, physicalId: stop.id }));
    for (const stop of ordered.slice(1, -1).reverse()) visits.push({ ...stop, id: stop.id + "/return", physicalId: stop.id });
    let length = 0;
    for (const [i, stop] of visits.entries()) {
      const next = visits[(i + 1) % visits.length];
      const legs = search(track, stop.ride).to(next.ride);
      stop.path = sampledPath(legs.map(edge => ({ ...edge, mode: "rail" })));
      stop.stations = railStations(stop.path, heading);
      stop.distance = length;
      length += stop.path.length;
    }
    lines.push({ id: "rail-line/" + suffix, area, terminal: terminal.id, stops: visits, length });
  }
  return transitNetwork(city, search, physicalSite, lines);
}
