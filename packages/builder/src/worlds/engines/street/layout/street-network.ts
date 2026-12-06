import { packGraph, unpackGraph, type PackedGraph } from "../../../shared/layout/street-graph-pack.ts";
import { StreetGraph } from "../../../shared/layout/street-paths-graph.ts";
import type { ParkingClearance } from "../../../shared/layout/street-parking-geometry.ts";
import type { Point3, RoadSection, StreetNetwork, StreetPort, StreetStop, StreetStops, Transform } from "./street-path-types.ts";
import { placeParking, prepareStreetParking } from "./street-parking.ts";
import type { StreetParkingBay } from "./street-parking.ts";
import { clearanceArea, parkingClearance } from "../../../shared/layout/street-parking-geometry.ts";
import { placeLamp } from "./street-light-surfaces.ts";
import { placeRoad, scopedSection } from "./street-road-sections.ts";
import { prepareWalkways } from "./street-walkways.ts";

const composedClearance = new WeakMap<StreetNetwork, ParkingClearance>();

export interface StreetNetworkParts {
  walk?: StreetNetwork["walk"];
  road?: StreetNetwork["road"];
  bike?: StreetNetwork["road"];
  track?: StreetNetwork["track"];
  river?: StreetNetwork["river"];
  ports?: Map<string, StreetPort>;
  stops?: StreetStops;
  parking?: Map<string, StreetParkingBay>;
  roads?: RoadSection[];
  gate?: Point3;
  gateLanes?: Point3[];
  roman?: boolean;
  roadHeight?: (x: number, z: number) => number;
}

// A network as a worker hands it to the page: its graphs packed (street-graph-pack.ts), everything else as it is.
export type PackedNetwork = Omit<StreetNetwork, "walk" | "road" | "bike" | "track" | "river" | "roadHeight">
  & { walk: PackedGraph; road: PackedGraph; bike?: PackedGraph; track: PackedGraph; river: PackedGraph };

export function packNetwork({ walk, road, bike, track, river, roadHeight, ...rest }: StreetNetwork): PackedNetwork {
  if (roadHeight) throw new Error("A network with road heights cannot be packed.");
  return { ...rest, walk: packGraph(walk), road: packGraph(road), ...(bike && { bike: packGraph(bike) }), track: packGraph(track), river: packGraph(river) };
}

export function unpackNetwork({ walk, road, bike, track, river, ...rest }: PackedNetwork): StreetNetwork {
  return { ...rest, walk: unpackGraph(walk), road: unpackGraph(road), ...(bike && { bike: unpackGraph(bike) }), track: unpackGraph(track),
    river: unpackGraph(river) };
}

export interface RegionalRoute {
  from?: string;
  to?: string;
  points: Point3[];
}

function reserveBays(target: StreetNetwork, source: StreetNetwork, scope: string, transform: Transform): void {
  let occupied = composedClearance.get(target);
  if (!occupied) {
    occupied = parkingClearance();
    for (const s of target.parking.values()) occupied.reserve(...clearanceArea(s.at, s.heading, s.length, s.width, s.enter));
    composedClearance.set(target, occupied);
  }
  for (const bay of source.parking.values()) {
    const s: StreetParkingBay = placeParking(bay, scope, transform);
    const zone = clearanceArea(s.at, s.heading, s.length, s.width, s.enter);
    if (occupied.clear(...zone)) {
      target.parking.set(s.id, s);
      occupied.reserve(...zone);
    }
  }
}

// A physical skin fills these networks from the parts it places. Foot-only
// places can expose a walking entrance with no driveway, stops or services.
export function streetNetwork({
  walk = new StreetGraph(), road = new StreetGraph(true), track = new StreetGraph(), river = new StreetGraph(),
  ports = new Map(), stops = {}, parking = new Map(), ...geometry
}: StreetNetworkParts = {}): StreetNetwork {
  return { roads: [], walkways: [], walk, road, track, river, ports, parking, lamps: [],
    stops: { bus: [], rail: [], boat: [], ...stops }, ...geometry };
}

export function connectStreetGate(network: StreetNetwork, id: string, walk: Point3, lanes: Point3[] = [], surface = "junction"): void {
  const gate = network.walk.node(walk).at;
  network.ports.set(id, { walk: gate, ...(lanes.length > 0 && { drive: gate }) });
  for (const lane of lanes) {
    network.road.link(lane, gate, surface);
    network.road.link(gate, lane, surface);
    network.bike?.link(lane, gate, surface);
    network.bike?.link(gate, lane, surface);
  }
}

export function composeStreetNetwork(target: StreetNetwork, source: StreetNetwork, scope: string, transform: Transform, name?: string): void {
  prepareStreetParking(target);
  prepareStreetParking(source);
  prepareWalkways(source);
  if (source.bike || target.bike) {
    if (!target.bike) {
      target.bike = new StreetGraph(true);
      for (const edge of target.road.edges) target.bike.link(edge.from, edge.to, edge.surface, edge.section, edge);
    }
    const graph = source.bike ?? source.road;
    for (const node of graph.nodes.values()) for (const edge of node.out.values())
      target.bike.link(transform(edge.from), transform(edge.to), edge.surface, edge.section && scopedSection(edge.section, scope), edge);
  }
  for (const name of ["walk", "road", "track", "river"] as const)
    for (const edge of source[name].edges)
      target[name].link(transform(edge.from), transform(edge.to), edge.surface, edge.section && scopedSection(edge.section, scope), edge);
  for (const kind of ["roads", "walkways"] as const)
    for (const section of source[kind] || []) target[kind].push(placeRoad(section, scope, transform, name));
  for (const [id, port] of source.ports) {
    target.ports.set(id, { walk: transform(port.walk), ...(port.drive && { drive: transform(port.drive) }),
      ...(port.parkingArea !== undefined && { parkingArea: scope + "/" + port.parkingArea }) });
  }
  for (const [mode, stops] of Object.entries(source.stops)) {
    const placed = target.stops[mode] ||= [] as StreetStop[];
    for (const stop of stops) placed.push({
      id: scope + "/" + stop.id, city: stop.city ? scope + "/" + stop.city : scope,
      walk: transform(stop.walk), ride: transform(stop.ride), ...(stop.forecourt && { forecourt: true }), ...(stop.station && { station: true }),
    });
  }
  reserveBays(target, source, scope, transform);
  for (const lamp of source.lamps || []) target.lamps.push(placeLamp(lamp, scope, transform));
  if (source.gate) {
    connectStreetGate(target, scope, transform(source.gate), source.gateLanes?.map(transform));
    const port = target.ports.get(scope);
    if (source.parkingArea !== undefined && port) port.parkingArea = scope + "/" + source.parkingArea;
  }
}

// A skin supplies the very polylines it used to draw the regional roads.
export function joinRegionalPaths(
  network: StreetNetwork, routes: RegionalRoute[], transform: Transform,
  name: (id?: string) => string = id => String(id || "").replaceAll("-", " "),
): void {
  for (const { from, to, points } of routes) {
    const road = points.map(transform);
    if (road.length < 2) continue;
    const id = "route/" + encodeURIComponent(from || "") + "/" + encodeURIComponent(to || "");
    const margin = [...points[0]!] as Point3;
    margin[0] += .775;
    const across = transform(margin);
    const halfWidth = Math.hypot(across[0] - road[0]![0], across[2] - road[0]![2]);
    const label = from === to ? (name(from) || "Regional") + " settlement road" : [from,to].filter(Boolean).map(name).join(" to ");
    network.roads.push({ id, label, lanes: 1, kind: "road",
      points: road, halfWidth: halfWidth || .775 });
    network.walkways.push({ id: "walk/" + id, label: label + " · footway", kind: "walkway",
      surface: "regional-road", points: road, halfWidth: (halfWidth || .775) * .55 });
    for (const [id, point] of [[from, road[0]!], [to, road.at(-1)!]] as [string | undefined, Point3][])
      if (id && !network.ports.has(id)) network.ports.set(id, { walk: point, drive: point });
    for (let i = 1; i < road.length; i++) {
      const a = road[i - 1]!, b = road[i]!;
      network.walk.link(a, b, "regional-road", "walk/" + id);
      network.bike?.link(a, b, "regional-road", id);
      network.bike?.link(b, a, "regional-road", id);
      network.road.link(a, b, "regional-road", id);
      network.road.link(b, a, "regional-road", id);
    }
  }
}
