import { canalFabric, frontageFootprint } from "../../../shared/layout/canal-fabric.ts";
import { canalWidth, crossStreetHalf } from "../../../shared/layout/amsterdam-layout.ts";
import type { CanalBelt } from "../../../shared/layout/city-layout-types.ts";
import { addLine, axisNetwork, StreetGraph } from "../../../shared/layout/street-paths-graph.ts";
import type { StreetLine } from "../../../shared/layout/street-paths-graph.ts";
import { connectStreetGate, streetNetwork } from "./street-network.ts";
import { prepareStreetParking } from "./street-parking.ts";
import type { Point2, Point3, StreetNetwork, StreetPort, StreetStop } from "./street-path-types.ts";
import { canalRoads, canalCycleways, collectorBounds, collectorZ as collector } from "./amsterdam-lanes.ts";
import { bridgeClass, canalWaterways } from "./amsterdam-water.ts";
import { gridRoadSections } from "./street-road-sections.ts";
import { drawn } from "./street-scene.ts";
import type { NeighborhoodLayout, StreetBuilding } from "./street-scene.ts";
import { prepareWalkways } from "./street-walkways.ts";

export const bridgeHalfSpan = canalWidth / 2 + .55;
export const quayRoadOffset = canalWidth / 2 + 1.94;
export const bridgeSidewalkOffset = 1.17;
const halfCanal = canalWidth / 2;
const roadY = .28;
const walkY = .33;
const point = (x: number, z: number, y = walkY): Point3 => [x, y, z];

export function bridgeStations(z: number): number[] {
  return [z - bridgeHalfSpan, z - 4.1, z - 2.7, z - 1.35, z, z + 1.35, z + 2.7, z + 4.1, z + bridgeHalfSpan];
}

// Bridge crown and ramp are shared by the rendered deck and the route graph.
export function bridgeGrade(z: number, canalZ: number): number {
  const ratio = (z - canalZ) / bridgeHalfSpan;
  return roadY + 1.16 * Math.max(0, 1 - ratio * ratio);
}

export function amsterdamPaths(city: NeighborhoodLayout, belt: CanalBelt, roman: boolean): StreetNetwork {
  const streets: StreetLine[] = [], footways: StreetLine[] = [], roadPins: Point2[] = [], walkPins: Point2[] = [];
  const links: { from: Point3; to: Point3; surface: string }[] = [];
  const ports = new Map<string, StreetPort>();
  const stops: Record<"bus" | "rail" | "boat", StreetStop[]> = { bus: [], rail: [], boat: [] };
  const track = new StreetGraph(false, ["rail", "tram", "train"]);
  const street = (x: number, z: number, xx: number, zz: number, surface = "shared-street") => addLine(streets, x, z, xx, zz, surface);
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

  function transfer(id: string, x: number, quay: number, road: number) {
    const curb = point(x, quay), ride = point(x, road, roadY);
    roadPins.push([x, road]);
    link(curb, ride, "boarding");
    return { id, walk: curb, ride };
  }

  function connectPlace(p: StreetBuilding, quay: number, road: number) {
    const [x, , z] = p.entrance;
    const { ride } = transfer(p.id, x, quay, road);
    const curb = point(x, quay);
    const approach = point(x, z + (quay - z) * .68);
    link(curb, approach, "entrance");
    link(approach, p.entrance, "doorway");
    for (const [from, to] of p.parkPaths ?? []) link(from, to, "park-path");
    if (p.stay) link(p.entrance, p.stay, "park-path");
    ports.set(p.id, { walk: p.stay ?? p.entrance, drive: ride });
  }

  // Register each bridge between its two occupied quays first.
  for (const canal of belt.canals) {
    const { z, crossings } = canal;
    const low = z - quayRoadOffset, high = z + quayRoadOffset;
    for (const x of crossings) {
      const surface = bridgeClass(canal, x);
      street(x, low, x, high, surface);
      const wx = x + bridgeSidewalkOffset;
      walk(wx, z - bridgeHalfSpan, wx, z + bridgeHalfSpan, surface);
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
        for (const p of [...block.homes, ...block.civic]) if (p.side === side) connectPlace(drawn(p), quay, block.z);
      }
      continue;
    }
    for (const { side, quay, alleyX, gardenZ, inland } of fronts) {
      const canal = block.z, road = canal + side * quayRoadOffset, end = canal + side * bridgeHalfSpan;
      const wl = left + bridgeSidewalkOffset, wr = right + bridgeSidewalkOffset;
      street(left, road, right, road, "quay");
      walk(wl, quay, wr, quay);
      for (const x of [left, right]) {
        const wx = x + bridgeSidewalkOffset;
        walk(wx, end, wx, inland);
        extend(x, road);
      }
      // The public court starts at the alley. Private gardens lie to its west.
      walk(alleyX, gardenZ, wr, gardenZ, "courtyard");
      if (belt.alleys) walk(alleyX, quay, alleyX, gardenZ, "alley");
      for (const p of [...block.homes, ...block.civic]) if (p.side === side) connectPlace(drawn(p), quay, road);
      if (!ports.has(block.district.id)) {
        const entry = transfer(block.district.id, right - (right-left)*.17, quay, road);
        ports.set(block.district.id, { walk: entry.walk, drive: entry.ride });
      }
    }
  }

  const first = belt.canals[0]!, last = belt.canals.at(-1)!;
  const tramX = first.crossings.length > 2 ? first.crossings[1]! : undefined;
  // Even where a shorter canal ends early, its cross streets are never
  // extended across the water without a deck.
  for (const [x, marks] of avenues) {
    const ends = [...new Set(marks)].sort((a, b) => a - b);
    for (let i = 1; i < ends.length; i++) {
      const a = ends[i - 1]!, b = ends[i]!;
      if (belt.canals.some(c => a < c.z && b > c.z && x <= c.crossings.at(-1)!)) continue;
      street(x, a, x, b, x === tramX && a < last.z ? "tram-street" : "shared-street");
      const wx = x + bridgeSidewalkOffset;
      walk(wx, a, wx, b);
    }
    if (first.crossings.includes(x)) {
      if (x === tramX) {
        street(x, collector, x, first.z - 9.45);
        street(x, first.z - 9.45, x, first.z - quayRoadOffset, "tram-street");
      } else street(x, collector, x, first.z - quayRoadOffset);
      walk(x + bridgeSidewalkOffset, collector - 1.4, x + bridgeSidewalkOffset, first.z - bridgeHalfSpan);
    }
    if (last.crossings.includes(x) && inland.length) {
      const far = Math.min(...inland.map(block => block.z - 7.9));
      walk(x + bridgeSidewalkOffset, last.z + quayRoadOffset, x + bridgeSidewalkOffset, far);
    }
  }

  const outer = first.crossings.at(-1)!;
  // A return street behind the southern gardens closes the one-way quay circuit.
  const back = last.z + 23.6;
  for (const x of last.crossings) {
    if (x === tramX) {
      street(x, last.z + quayRoadOffset, x, last.z + 9.45, "tram-street");
      street(x, last.z + 9.45, x, back);
    } else street(x, last.z + quayRoadOffset, x, back);
  }
  if (belt.canals.length === 1) street(0, back, outer, back);

  // The park occupies the unbuilt cell and has a public walk from either cross street.
  if (belt.park) {
    const { left, right, z } = belt.park;
    for (const side of [-1, 1]) {
      const quay = z + side * 9.45;
      street(left, z + side * quayRoadOffset, right, z + side * quayRoadOffset, "quay");
      walk(left + bridgeSidewalkOffset, quay, right + bridgeSidewalkOffset, quay);
      for (const x of [left, right]) walk(x + bridgeSidewalkOffset, z + side * bridgeHalfSpan, x + bridgeSidewalkOffset, quay);
      const pathZ = z + side * 13.3;
      walk(left + 3, quay, left + 3, pathZ, "park-path");
      walk(left + 3, pathZ, right - 3, pathZ, "park-path");
      walk(right - 3, pathZ, right - 3, quay, "park-path");
    }
    ports.set("plantage-park", { walk: point(left + 3, z - 13.3) });
    const before = belt.canals.at(-2)!;
    street(right, before.z + quayRoadOffset, right, z - quayRoadOffset);
    walk(right + bridgeSidewalkOffset, before.z + 9.45, right + bridgeSidewalkOffset, z - 9.45);
  }

  const ring = collectorBounds(belt);
  for (const z of [collector, ring.returnZ]) street(ring.left, z, ring.right, z, "ring-road");
  for (const x of [ring.left, ring.right]) street(x, collector, x, ring.returnZ, "ring-road");
  const stopRows = belt.canals.length === 1 ? [collector] : [collector, ring.returnZ];
  for (const z of stopRows) {
    const curb = z + (z === collector ? -1.4 : 1.4);
    walk(0, curb, outer + bridgeSidewalkOffset, curb);
    if (z !== collector) for (const x of last.crossings)
      walk(x + bridgeSidewalkOffset, last.z + 9.45, x + bridgeSidewalkOffset, curb);
    for (const fraction of [.18, .82])
      stops.bus.push(transfer("bus/ring/" + z + "/" + fraction, outer * fraction, curb, z));
  }

  if (tramX !== undefined) {
    const marks = belt.canals.flatMap(c => [c.z - 9.45, ...bridgeStations(c.z), c.z + 9.45]);
    for (let i = 1; i < marks.length; i++) {
      const a = marks[i-1]!, b = marks[i]!;
      track.link(point(tramX, a, roadHeight(tramX, a)), point(tramX, b, roadHeight(tramX, b)), "tram-street");
    }
    for (const canal of belt.canals) for (const side of [-1, 1]) {
      const z = canal.z + side * 9.45, ride = point(tramX, z, roadY), platform = point(tramX + bridgeSidewalkOffset, z);
      link(platform, ride, "boarding");
      stops.rail.push({ id: "rail/" + canal.name + "/" + side, walk: platform, ride });
    }
  } else {
    // The pilot has only two bridges. Its local tram serves the collector frontage.
    const z = collector + 1.8;
    const marks = [.2 * outer, .8 * outer];
    track.link(point(marks[0]!, z, .31), point(marks[1]!, z, .31), "tram-street");
    for (const x of marks) {
      const platform = point(x, collector - 1.4), ride = point(x, z, .31);
      link(platform, ride, "crossing");
      stops.rail.push({ id: "rail/" + x, walk: platform, ride });
    }
  }
  const river = canalWaterways(belt, link, stops.boat, 9.45);
  const gate = point(city.bounds[1], collector - 1.4);
  link(point(outer + bridgeSidewalkOffset, collector - 1.4), gate, "sidewalk");
  const gateLanes = [point(outer, collector, roadY)];
  const center = axisNetwork(streets, roadPins, roadHeight);
  const isBridge = (points: Point3[], vertical: boolean) => vertical && belt.canals.some(c =>
    points[0]![2] < c.z && points.at(-1)![2] > c.z && c.crossings.includes(points[0]![0]));
  const roads = gridRoadSections(center, (_points, vertical) => vertical ? crossStreetHalf : 1.15,
    (points, vertical) => isBridge(points, vertical) && "Canal bridge");
  const feet = axisNetwork(footways, walkPins, (x, z) => span(z) ? roadHeight(x, z) + .035 : walkY, false, ["walk"]);
  for (const { from, to, surface } of links) {
    if (surface === "boarding") feet.link(from, to, "crossing", undefined, { transfer: "boarding" });
    else feet.link(from, to, surface);
  }
  const road = canalRoads(center, belt);
  const network = streetNetwork({ walk: feet, road, roads, track, river, ports, stops,
    gate, gateLanes, roman, roadHeight });
  for (const section of roads) {
    const [a, b] = section.points;
    const edge = center.nodeAt(a!)!.out.get(center.nodeAt(b!)!)!;
    const canal = belt.canals.find(c => Math.abs(a![2] - c.z) <= quayRoadOffset + .001);
    if (section.label.startsWith("Canal bridge") && canal) {
      section.surface = "bridge";
      const names: Record<string, string> = { "bike-bridge": "Fietsbrug", "access-bridge": "Boogbrug", "tram-street": "Tram Radiaal" };
      section.label = (names[edge.surface] ?? "Brug") + " · " + canal.name;
    } else if (edge.surface === "quay" && canal) {
      section.label = canal.name + " · " + (a![2] < canal.z ? "Noordkade" : "Zuidkade");
    } else if (edge.surface === "ring-road") section.label = "GVB Ring · " + section.label;
  }
  prepareWalkways(network, city.places.values());
  connectStreetGate(network, city.id, gate, gateLanes, "road");
  prepareStreetParking(network, { accessSurface: "entrance", scale: .7, area: city.id, bounds: city.bounds, buildings: [...city.places.values(), ...canalFabric(city,belt).map(frontageFootprint)],
    waterBands: belt.canals.map(({ left, right, z }) => ({ left, right, z, halfWidth: halfCanal })) });
  network.bike = canalCycleways(center, network.road, belt);
  return network;
}
