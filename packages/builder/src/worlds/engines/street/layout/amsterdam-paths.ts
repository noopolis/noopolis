import { canalWidth, crossStreetHalf } from "../../../shared/layout/amsterdam-layout.ts";
import type { CanalBelt } from "../../../shared/layout/city-layout-types.ts";
import { addLine, axisNetwork, shifted, StreetGraph, trafficLanes } from "../../../shared/layout/street-paths-graph.ts";
import type { StreetLine } from "../../../shared/layout/street-paths-graph.ts";
import { connectStreetGate, streetNetwork } from "./street-network.ts";
import { prepareStreetParking } from "./street-parking.ts";
import type { Point2, Point3, StreetNetwork, StreetPort, StreetStop } from "./street-path-types.ts";
import { gridRoadSections } from "./street-road-sections.ts";
import { drawn } from "./street-scene.ts";
import type { NeighborhoodLayout, StreetBuilding } from "./street-scene.ts";
import { prepareWalkways } from "./street-walkways.ts";

export const bridgeHalfSpan = canalWidth / 2 + .55;
export const quayRoadOffset = canalWidth / 2 + 1.94;
export const bridgeSidewalkOffset = 1.17;
const railZ = -23.15;
const halfCanal = canalWidth / 2;
const laneOffset = .47;
const roadY = .28;
const walkY = .33;
const point = (x: number, z: number, y = walkY): Point3 => [x, y, z];

export function bridgeStations(z: number): number[] {
  return [z - bridgeHalfSpan, z - 4.1, z - 2.7, z - 1.35, z, z + 1.35, z + 2.7, z + 4.1, z + bridgeHalfSpan];
}

// Bridge crown and ramp are shared by the rendered deck and the route graph.
export function bridgeGrade(z: number, canalZ: number): number {
  const ratio = (z - canalZ) / bridgeHalfSpan;
  return roadY + .61 * Math.max(0, 1 - ratio * ratio);
}

export function amsterdamPaths(city: NeighborhoodLayout, belt: CanalBelt, roman: boolean): StreetNetwork {
  const streets: StreetLine[] = [], footways: StreetLine[] = [], roadPins: Point2[] = [], walkPins: Point2[] = [];
  const links: { from: Point3; to: Point3; surface: string }[] = [];
  const ports = new Map<string, StreetPort>();
  const stops: Record<"bus" | "rail", StreetStop[]> = { bus: [], rail: [] };
  const track = new StreetGraph();
  const street = (x: number, z: number, xx: number, zz: number) => addLine(streets, x, z, xx, zz, "road");
  const walk = (x: number, z: number, xx: number, zz: number, surface = "sidewalk") => addLine(footways, x, z, xx, zz, surface);
  function link(from: Point3, to: Point3, surface: string) {
    links.push({ from, to, surface });
    walkPins.push([from[0], from[2]], [to[0], to[2]]);
  }
  const span = (z: number) => belt.canals.find(canal => Math.abs(z - canal.z) <= bridgeHalfSpan + 1e-6);
  const roadHeight = (x: number, z: number) => {
    const canal = span(z);
    return canal?.crossings.some(cross => Math.abs(x - cross) <= crossStreetHalf + .01) ? bridgeGrade(z, canal.z) : roadY;
  };

  function transfer(id: string, x: number, quay: number, road: number, side: number) {
    const curb = point(x, quay), ride = shifted(point(x, road, roadY), side, 0, laneOffset);
    roadPins.push([x, road]);
    link(curb, ride, "boarding");
    return { id, walk: curb, ride };
  }

  function connectPlace(p: StreetBuilding, quay: number, road: number, side: number) {
    const [x, , z] = p.entrance;
    const { ride } = transfer(p.id, x, quay, road, side);
    const curb = point(x, quay);
    const approach = point(x, z + (quay - z) * .68);
    link(curb, approach, "entrance");
    link(approach, p.entrance, "doorway");
    for (const [from, to] of p.parkPaths ?? []) link(from, to, "park-path");
    if (p.stay) link(p.entrance, p.stay, "park-path");
    ports.set(p.id, { walk: p.stay ?? p.entrance, drive: ride });
  }

  // Register each bridge between its two occupied quays first.
  for (const { z, crossings } of belt.canals) {
    const low = z - quayRoadOffset, high = z + quayRoadOffset;
    for (const x of crossings) {
      street(x, low, x, high);
      const wx = x + bridgeSidewalkOffset;
      walk(wx, z - bridgeHalfSpan, wx, z + bridgeHalfSpan, "bridge");
      for (const bridgeZ of bridgeStations(z)) {
        roadPins.push([x, bridgeZ]);
        walkPins.push([wx, bridgeZ]);
      }
    }
  }

  // A cross street continues only on dry land between the bridges it serves.
  const avenues = new Map<number, number[]>();
  function extend(x: number, z: number) {
    const ends = avenues.get(x) ?? [];
    ends.push(z);
    avenues.set(x, ends);
  }
  const inland = city.blocks.filter(block => !block.canalBlock?.fronts.length);
  for (const block of city.blocks) {
    const { left, right, fronts } = block.canalBlock!;
    if (!fronts.length) {
      const near = block.z - 7.9, far = block.z + 7.9;
      for (const z of [near, far]) {
        street(left, z, right, z);
        walk(left + bridgeSidewalkOffset, z, right + bridgeSidewalkOffset, z, "crossing");
      }
      for (const x of [left, right]) {
        extend(x, Math.min(near, (belt.canals.at(-1)?.z ?? 0) + quayRoadOffset));
        extend(x, far);
      }
      street(left, block.z, right, block.z);
      for (const side of [-1, 1]) {
        const quay = block.z + side * 1.5;
        walk(left + bridgeSidewalkOffset, quay, right + bridgeSidewalkOffset, quay);
        for (const p of [...block.homes, ...block.civic]) if (p.side === side) connectPlace(drawn(p), quay, block.z, side);
      }
      continue;
    }
    for (const { side, quay, alleyX, gardenZ, inland } of fronts) {
      const canal = block.z, road = canal + side * quayRoadOffset, end = canal + side * bridgeHalfSpan;
      const wl = left + bridgeSidewalkOffset, wr = right + bridgeSidewalkOffset;
      street(left, road, right, road);
      walk(wl, quay, wr, quay);
      for (const x of [left, right]) {
        const wx = x + bridgeSidewalkOffset;
        walk(wx, end, wx, inland);
        extend(x, road);
      }
      // The gardens have a walk of their own. Alley links make it useful
      // between the two quays of an island as well as from its cross streets.
      walk(wl, gardenZ, wr, gardenZ, "courtyard");
      if (belt.alleys) walk(alleyX, quay, alleyX, gardenZ, "alley");
      for (const p of [...block.homes, ...block.civic]) if (p.side === side) connectPlace(drawn(p), quay, road, side);
      const stopX = right - (right - left) * .17;
      const stop = transfer("bus/" + block.x + "/" + canal + "/" + side, stopX, quay, road, side);
      stops.bus.push(stop);
      if (!ports.has(block.district.id)) ports.set(block.district.id, { walk: stop.walk, drive: stop.ride });
    }
  }

  const first = belt.canals[0]!, last = belt.canals.at(-1)!;
  // Even where a shorter canal ends early, its cross streets are never
  // extended across the water without a deck.
  for (const [x, marks] of avenues) {
    const ends = [...new Set(marks)].sort((a, b) => a - b);
    for (let i = 1; i < ends.length; i++) {
      const a = ends[i - 1]!, b = ends[i]!;
      if (belt.canals.some(c => a < c.z && b > c.z && x <= c.crossings.at(-1)!)) continue;
      street(x, a, x, b);
      const wx = x + bridgeSidewalkOffset;
      walk(wx, a, wx, b);
    }
    if (first.crossings.includes(x)) {
      street(x, -19.2, x, first.z - quayRoadOffset);
      walk(x + bridgeSidewalkOffset, -21.2, x + bridgeSidewalkOffset, first.z - bridgeHalfSpan);
    }
    if (last.crossings.includes(x) && inland.length) {
      const far = Math.min(...inland.map(block => block.z - 7.9));
      walk(x + bridgeSidewalkOffset, last.z + quayRoadOffset, x + bridgeSidewalkOffset, far);
    }
  }

  const outer = first.crossings.at(-1)!;
  street(0, -19.2, outer, -19.2);
  walk(bridgeSidewalkOffset, -21.2, outer + bridgeSidewalkOffset, -21.2);
  const railEnds = [bridgeSidewalkOffset, outer + bridgeSidewalkOffset];
  const railMarks = [railEnds[0]!, ...first.crossings.slice(0, -1).flatMap((x, i) => {
    const width = first.crossings[i + 1]! - x;
    return [.23, .77].map(fraction => x + width * fraction);
  }), railEnds[1]!];
  for (let i = 1; i < railMarks.length; i++) track.link(point(railMarks[i - 1]!, railZ, .31), point(railMarks[i]!, railZ, .31), "track");
  for (const [i, x] of railMarks.slice(1, -1).entries()) {
    const platform = point(x, railZ + .66, .39), ride = point(x, railZ, .31);
    link(point(x, -21.2), platform, "footpath");
    link(platform, ride, "boarding");
    stops.rail.push({ id: "rail/" + i, walk: platform, ride });
  }

  const gate = point(city.bounds[1], -21.2);
  link(point(outer + bridgeSidewalkOffset, -21.2), gate, "sidewalk");
  const gateLanes = [-1, 1].map(side => shifted(point(outer, -19.2, roadY), side, 0, laneOffset));
  const center = axisNetwork(streets, roadPins, roadHeight);
  const isBridge = (points: Point3[], vertical: boolean) => vertical && belt.canals.some(c =>
    points[0]![2] < c.z && points.at(-1)![2] > c.z && c.crossings.includes(points[0]![0]));
  const roads = gridRoadSections(center, (_points, vertical) => vertical ? crossStreetHalf : 1.15,
    (points, vertical) => isBridge(points, vertical) && "Canal bridge");
  const feet = axisNetwork(footways, walkPins, (x, z) => span(z) ? roadHeight(x, z) + .035 : walkY);
  for (const { from, to, surface } of links) feet.link(from, to, surface);
  const network = streetNetwork({ walk: feet, road: trafficLanes(center, laneOffset), roads, track, ports, stops,
    gate, gateLanes, roman, roadHeight });
  for (const section of roads) if (section.label.startsWith("Canal bridge")) section.surface = "bridge";
  prepareWalkways(network, city.places.values());
  connectStreetGate(network, city.id, gate, gateLanes);
  prepareStreetParking(network, { scale: .7, area: city.id, bounds: city.bounds, buildings: city.places.values(),
    waterBands: belt.canals.map(({ left, right, z }) => ({ left, right, z, halfWidth: halfCanal })) });
  return network;
}
