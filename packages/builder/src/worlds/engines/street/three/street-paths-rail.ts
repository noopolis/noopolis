import { sampledPath } from "../../../shared/layout/street-paths-graph.ts";
import type { SampledPath, StreetGraph, StreetPaths } from "../../../shared/layout/street-paths-graph.ts";
import type { Point3, StreetStop } from "../layout/street-path-types.ts";
import { stopComponents, transitNetwork } from "./street-transit-network.ts";
import type { Search, TransitLineRecord, TransitSchedule, TransitVisit } from "./street-router-types.ts";
import type { RouterCity } from "./street-scene.ts";

function lastPlatform(stops: StreetStop[], distances: StreetPaths): StreetStop {
  return stops.reduce((best, stop) => distances.distance(stop.ride) > distances.distance(best.ride) ? stop : best);
}

// A two-cab consist reverses direction without turning around on the platform.
// Both visits therefore use the same body axis at every physical track node.
function railHeadings(track: StreetGraph, fromTerminal: StreetPaths): (at: Point3) => number {
  const headings = new Map<unknown, number>();
  return at => {
    const node = track.nodeAt(at);
    if (!node) return 0;
    const known = headings.get(node);
    if (known !== undefined) return known;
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

function railStations(path: SampledPath, heading: (at: Point3) => number): number[][] {
  const rounded = (value: number) => +value.toFixed(5);
  const rows: number[][] = [], first = path.legs[0]!.from;
  let distance = 0;
  rows.push([0, ...first.map(rounded), rounded(heading(first))]);
  for (const edge of path.legs) {
    distance += edge.length;
    rows.push([+(distance / path.length).toFixed(8), ...edge.to.map(rounded), rounded(heading(edge.to))]);
  }
  return rows;
}

export function railCircuitNetwork(city: RouterCity, search: Search, physicalSite: (id: string) => string): TransitSchedule {
  const track = city.streetPaths?.track, lines: TransitLineRecord[] = [];
  if (!track) return transitNetwork(city, search, physicalSite, lines);
  for (const { area, suffix, stops } of stopComponents(city, track, "rail", search)) {
    const [head] = stops;
    if (!head) continue;
    const far = lastPlatform(stops, search(track, head.ride));
    const other = lastPlatform(stops, search(track, far.ride));
    const terminal = far.id < other.id ? far : other;
    const outward = search(track, terminal.ride), heading = railHeadings(track, outward);
    const ordered = stops.slice().sort((a, b) => outward.distance(a.ride) - outward.distance(b.ride));
    const bases = ordered.map(stop => ({ ...stop, physicalId: stop.id }));
    for (const stop of ordered.slice(1, -1).reverse()) bases.push({ ...stop, id: stop.id + "/return", physicalId: stop.id });
    let length = 0;
    const visits: TransitVisit[] = [];
    for (const [i, stop] of bases.entries()) {
      const next = bases[(i + 1) % bases.length]!;
      const legs = search(track, stop.ride).to(next.ride) ?? [];
      const path = sampledPath(legs.map(edge => ({ ...edge, mode: "rail" })));
      if (!path) break;
      visits.push({ ...stop, path, stations: railStations(path, heading), distance: length });
      length += path.length;
    }
    if (visits.length < bases.length) continue;
    lines.push({ id: "rail-line/" + suffix, area, terminal: terminal.id, stops: visits, length });
  }
  return transitNetwork(city, search, physicalSite, lines);
}
