// @ts-nocheck
import { StreetGraph } from "../../../shared/layout/street-paths-graph.ts";
import { placeParking, prepareStreetParking } from "./street-parking.ts";
import { clearanceArea, parkingClearance } from "../../../shared/layout/street-parking-geometry.ts";
import { placeLamp } from "./street-light-surfaces.ts";
import { placeRoad, scopedSection } from "./street-road-sections.ts";
import { prepareWalkways } from "./street-walkways.ts";

const composedClearance = new WeakMap();

function reserveBays(target, source, scope, transform) {
  if (!composedClearance.has(target)) {
    const occupied = parkingClearance();
    for (const s of target.parking.values()) occupied.reserve(...clearanceArea(s.at, s.heading, s.length, s.width, s.enter));
    composedClearance.set(target, occupied);
  }
  const occupied = composedClearance.get(target);
  for (const bay of source.parking.values()) {
    const s = placeParking(bay, scope, transform);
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
} = {}) {
  return { walk, road, track, river, ports, parking, lamps: [], roads: [], walkways: [],
    stops: { bus: [], rail: [], boat: [], ...stops }, ...geometry };
}

export function connectStreetGate(network, id, walk, lanes = []) {
  const gate = network.walk.node(walk).at;
  network.ports.set(id, { walk: gate, ...(lanes.length > 0 && { drive: gate }) });
  for (const lane of lanes) {
    network.road.link(lane, gate, "junction");
    network.road.link(gate, lane, "junction");
  }
}

export function composeStreetNetwork(target, source, scope, transform, name) {
  prepareStreetParking(target);
  prepareStreetParking(source);
  prepareWalkways(source);
  for (const name of ["walk", "road", "track", "river"])
    for (const edge of source[name].edges)
      target[name].link(transform(edge.from), transform(edge.to), edge.surface, edge.section && scopedSection(edge.section, scope));
  for (const kind of ["roads", "walkways"])
    for (const section of source[kind] || []) target[kind].push(placeRoad(section, scope, transform, name));
  for (const [id, port] of source.ports) {
    target.ports.set(id, { walk: transform(port.walk), ...(port.drive && { drive: transform(port.drive) }),
      ...(port.parkingArea !== undefined && { parkingArea: scope + "/" + port.parkingArea }) });
  }
  for (const [mode, stops] of Object.entries(source.stops)) {
    const placed = target.stops[mode] ||= [];
    for (const stop of stops) placed.push({
      id: scope + "/" + stop.id, city: stop.city ? scope + "/" + stop.city : scope,
      walk: transform(stop.walk), ride: transform(stop.ride), ...(stop.forecourt && { forecourt: true }),
    });
  }
  reserveBays(target, source, scope, transform);
  for (const lamp of source.lamps || []) target.lamps.push(placeLamp(lamp, scope, transform));
  if (source.gate) {
    connectStreetGate(target, scope, transform(source.gate), source.gateLanes?.map(transform));
    if (source.parkingArea !== undefined) target.ports.get(scope).parkingArea = scope + "/" + source.parkingArea;
  }
}

// A skin supplies the very polylines it used to draw the regional roads.
export function joinRegionalPaths(network, routes, transform, name = id => String(id || "").replaceAll("-", " ")) {
  for (const { from, to, points } of routes) {
    const road = points.map(transform);
    if (road.length < 2) continue;
    const id = "route/" + encodeURIComponent(from || "") + "/" + encodeURIComponent(to || "");
    const margin = [...points[0]];
    margin[0] += .775;
    const across = transform(margin);
    const halfWidth = Math.hypot(across[0] - road[0][0], across[2] - road[0][2]);
    const label = from === to ? (name(from) || "Regional") + " settlement road" : [from,to].filter(Boolean).map(name).join(" to ");
    network.roads.push({ id, label, lanes: 1, kind: "road",
      points: road, halfWidth: halfWidth || .775 });
    network.walkways.push({ id: "walk/" + id, label: label + " · footway", kind: "walkway",
      surface: "regional-road", points: road, halfWidth: (halfWidth || .775) * .55 });
    for (const [id, point] of [[from, road[0]], [to, road.at(-1)]])
      if (id && !network.ports.has(id)) network.ports.set(id, { walk: point, drive: point });
    for (let i = 1; i < road.length; i++) {
      const a = road[i - 1], b = road[i];
      network.walk.link(a, b, "regional-road", "walk/" + id);
      network.road.link(a, b, "regional-road", id);
      network.road.link(b, a, "regional-road", id);
    }
  }
}
