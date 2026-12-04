import { addLine, axisNetwork, shifted, StreetGraph, trafficLanes } from "../../../shared/layout/street-paths-graph.ts";
import type { StreetLine } from "../../../shared/layout/street-paths-graph.ts";
import type { Point2, Point3, StreetNetwork, StreetPort, StreetStop, StreetStops } from "./street-path-types.ts";
import type { WalkBuilding } from "./street-walkways.ts";
import { connectStreetGate, streetNetwork } from "./street-network.ts";
import { prepareStreetParking } from "./street-parking.ts";
import type { ParkingBuilding } from "./street-parking.ts";
import { gridRoadSections } from "./street-road-sections.ts";
import type { TransitHub } from "./street-transit-hub.ts";
import { prepareWalkways } from "./street-walkways.ts";

export interface PathSite extends WalkBuilding {
  id: string;
  entrance: Point3;
  side: number;
  stay?: Point3;
  parkPaths: [Point3, Point3][];
}
export interface PathTile {
  x: number;
  z: number;
  width?: number;
  depth?: number;
  homes?: PathSite[];
  civic?: PathSite[];
  sites?: PathSite[];
  alleys?: number[];
  district?: string | { id: string };
}
interface RailService {
  mode: string;
  terminal?: boolean;
  stops?: { id: string; path?: number[][] }[];
}
export interface PathCity {
  id: string;
  blocks: PathTile[];
  xs: number[];
  zs: number[];
  width: number;
  depth: number;
  gap: number;
  streetWidth: number;
  canalX: number | null;
  channelX: number | null;
  canal?: unknown;
  canalWidth: number;
  channelWidth: number;
  bounds: [number, number, number, number];
  buildings: Map<string, PathBuilding>;
  places: Map<string, PathBuilding>;
  authoredServices?: Record<string, RailService>;
  publicTransport?: { rail?: unknown };
  hub?: TransitHub | null | undefined;
}
type PathBuilding = WalkBuilding & ParkingBuilding;
interface Link { from: Point3; to: Point3; surface: string }


const unique = (values: number[]) => [...new Set(values)].sort((a, b) => a - b);
const within = (n: number, lo: number, hi: number) => n >= lo - 0.00001 && n <= hi + 0.00001;
const point = (x: number, z: number, y = 0.32): Point3 => [x, y, z];

function installedTrack(city: PathCity, xs: number[], width: number, legacyZ: number, managedZ: number) {
  const platforms = xs.flatMap((x: number) => [x - width * .26, x + width * .26]);
  let embedded = false;
  for (const line of Object.values(city.authoredServices || {})) {
    if (!["train", "tram", "rail"].includes(line.mode)) continue;
    for (const stop of line.stops || []) {
      const pose = stop.path?.[0];
      if (!pose) continue;
      if (platforms.some(x => Math.abs(pose[1]! - x) < .001)) {
        if (Math.abs(pose[3]! - legacyZ) < .001) return false;
        if (Math.abs(pose[3]! - managedZ) < .001) return true;
      }
      // A composed town receives its translation after local streets are
      // built. A marked, town-qualified terminal identifies its native track.
      if (line.terminal && stop.id.startsWith(city.id + "/rail/")) embedded = true;
    }
  }
  return embedded || !!city.publicTransport?.rail;
}

export function railRightOfWay(city: PathCity, xs: number[], width: number, road: number, metro: boolean) {
  const legacy = road + (metro ? 1.1 : .72), managed = road - (metro ? 2.15 : 1.46);
  const dedicated = installedTrack(city, xs, width, legacy, managed);
  return { dedicated, z: dedicated ? managed : legacy };
}

export function buildStreetPaths(city: PathCity, metro: boolean, roman = false): StreetNetwork {
  const tiles: PathTile[] = metro
    ? city.blocks
    : city.zs.flatMap((z, j) =>
        city.xs.map((x, i): PathTile => ({
          ...city.blocks[j * city.xs.length + i],
          x,
          z,
          width: city.width,
          depth: city.depth,
        })),
      );
  const xs = unique(tiles.map((b) => b.x)),
    zs = unique(tiles.map((b) => b.z));
  const { width: w, depth: d } = tiles[0] as { width: number; depth: number };
  const gap = metro ? city.streetWidth : city.gap;
  const channel = metro ? city.canalX : city.channelX,
    water = !!(metro ? channel !== null : city.canal);
  const halfCanal = (metro ? city.canalWidth : city.channelWidth) / 2;
  const quayMargin = metro ? 0.325 : 0.555;
  const curb = metro ? 0.47 : 0.36;
  const laneOffset = metro ? 0.79 : 0.47;
  const northRoad = (z: number) => (!metro && z === zs[0] ? city.bounds[2] + 1.65 : z - (d + gap) / 2);
  const southRoad = (z: number) => z + (d + gap) / 2;
  // Each bank gets a full carriageway centered between the block edge and the canal quay.
  const sideRoad = (x: number, side: number) => {
    const edge = x + (side * w) / 2,
      normal = edge + (side * gap) / 2;
    return channel !== null && Math.abs(normal - channel) <= halfCanal + gap / 2 + 0.01
      ? (edge + channel - side * (halfCanal + quayMargin)) / 2
      : normal;
  };
  const roadX = unique(xs.flatMap((x) => [sideRoad(x, -1), sideRoad(x, 1)]));
  const roadZ = unique(zs.flatMap((z) => [northRoad(z), southRoad(z)]));
  // The selected rail package has its own right of way beside the roadway.
  // Older saved layouts keep their original decorative track and walking nodes.
  const { dedicated: managedRail, z: railZ } = railRightOfWay(city, xs, w, southRoad(zs[0]!), metro);
  const railStations: Point3[] = [],
    ports = new Map<string, StreetPort>(),
    stops: StreetStops & { bus: StreetStop[]; rail: StreetStop[]; boat: StreetStop[] } = { bus: [], rail: [], boat: [] };
  const walks: StreetLine[] = [],
    roads: StreetLine[] = [],
    roadPins: Point2[] = [],
    links: Link[] = [],
    track = new StreetGraph(),
    river = new StreetGraph();
  const h = (x: number, z: number, xx: number, s: string) => addLine(walks, x, z, xx, z, s);
  const v = (x: number, z: number, zz: number, s: string) => addLine(walks, x, z, x, zz, s);
  const rh = (x: number, z: number, xx: number) => addLine(roads, x, z, xx, z, "road");
  const rv = (x: number, z: number, zz: number) => addLine(roads, x, z, x, zz, "road");
  const waterSpan = (x: number) => channel !== null && Math.abs(x - channel) < halfCanal + 0.38;
  const roadHeight = (x: number, z: number) => {
    if (waterSpan(x) && roadZ.some((row) => Math.abs(z - row) < gap / 2)) return metro ? 0.3 : 0.35;
    if (!metro && zs.some((row) => Math.abs(z - row) < 1.1) && xs.some((c) => Math.abs(x - c) <= w / 2 + 0.1))
      return 0.305;
    return metro ? 0.079 : 0.047;
  };
  const atRoad = (x: number, z: number) => point(x, z, roadHeight(x, z));
  const railPoint = (x: number) => point(x, railZ, roadHeight(x, railZ) + 0.025);
  const direct = (from: Point3, to: Point3, surface: string) => links.push({ from, to, surface });
  const transfer = (x: number, walkZ: number, street: number, side: number) => {
    const curbPoint = point(x, walkZ),
      lane = shifted(atRoad(x, street), side, 0, laneOffset);
    roadPins.push([x, street]);
    direct(curbPoint, lane, "boarding");
    return lane;
  };
  // An installed transit hub extends two cross streets west into its driveway loop.
  const hub = city.hub, hubRow = (z: number) => !!hub && (Math.abs(z - hub.zA) < 1e-6 || Math.abs(z - hub.zB) < 1e-6);
  for (const z of roadZ) {
    rh(hubRow(z) ? hub!.x : roadX[0]!, z, roadX.at(-1)!);
    if (channel !== null)
      for (const side of [-1, 1])
        for (const lip of [-0.25, 0.62]) roadPins.push([channel + side * (halfCanal + lip), z]);
  }
  for (const x of roadX) rv(x, roadZ[0]!, roadZ.at(-1)!);
  if (hub) {
    rv(hub.x, hub.zA, hub.zB);
    roadPins.push([hub.x, hub.z]);
    const ride = shifted(atRoad(hub.x, hub.z), 0, -1, laneOffset), walk = point(hub.walk[0], hub.z, hub.walk[1]);
    direct(walk, ride, "boarding");
    stops.bus.push({ id: hub.stop, walk, ride, hub: hub.id });
  }
  for (const tile of tiles) {
    const { x, z } = tile;
    const col = xs.indexOf(x),
      row = zs.indexOf(z);
    const railRow = !metro && managedRail && row === 0;
    const left = x - w / 2 + curb,
      right = x + w / 2 - curb,
      near = z - d / 2 + curb,
      far = z + d / 2 - (railRow ? 0.85 : curb);
    const hasBlock = metro || !!tile.homes;
    h(left, near, right, "sidewalk");
    h(left, far, right, "sidewalk");
    for (const xx of [left, right]) {
      if (metro || !hasBlock) v(xx, near, far, "sidewalk");
      else {
        v(xx, near, z - 1.08, "sidewalk");
        v(xx, z - 1.08, z + 1.08, "crossing");
        v(xx, z + 1.08, far, "sidewalk");
      }
    }
    if (metro) {
      h(left, z, right, "sidewalk");
      v(x, near, far, "sidewalk");
    }
    if (!hasBlock) {
      // The four park paths meet the stone rim around the ornamental pond.
      const rx = 1.88, rz = 1.3;
      h(left, z, x - rx, "park-path");
      h(x + rx, z, right, "park-path");
      v(x, near, z - rz, "park-path");
      v(x, z + rz, far, "park-path");
      const rim = Array.from({ length: 8 }, (_, i) =>
        point(x + Math.cos(i * Math.PI / 4) * rx, z + Math.sin(i * Math.PI / 4) * rz));
      for (let i = 0; i < rim.length; i++) direct(rim[i]!, rim[(i + 1) % rim.length]!, "park-path");
    }
    if (!metro && hasBlock) {
      for (const side of [-1, 1]) h(left, z + side * 1.08, right, "sidewalk");
      if (tile.alleys?.length) {
        // Walkable pedestrian-only steegjes cut through canal-house rows, never car carriageways.
        for (const alleyX of tile.alleys) {
          v(alleyX, near, z - 1.08, "alley");
          v(alleyX, z - 1.08, z + 1.08, "crossing");
          v(alleyX, z + 1.08, far, "alley");
        }
      } else {
        v(x - 2, z - 1.08, z + 1.08, "crossing");
      }
      rh(sideRoad(x, -1), z, sideRoad(x, 1));
    }
    if (row + 1 < zs.length) {
      v(x - w / 2 + 1.45, far, zs[row + 1]! - d / 2 + curb, "crossing");
      if (tile.alleys?.length) {
        for (const alleyX of tile.alleys) v(alleyX, far, zs[row + 1]! - d / 2 + curb, "crossing");
      }
    }
    if (col + 1 < xs.length) {
      const next = xs[col + 1]! - w / 2 + curb;
      if (channel !== null && channel > right && channel < next) {
        // Join both sidewalks to the walkable edge of the actual bridge deck.
        const bridge = northRoad(z) + (metro ? gap * 0.29 : 1.3);
        const deckWest = channel - halfCanal - quayMargin;
        const deckEast = channel + halfCanal + quayMargin;
        v(right, bridge, near, "sidewalk");
        v(next, bridge, near, "sidewalk");
        h(right, bridge, deckWest, "crossing");
        h(deckWest, bridge, deckEast, "bridge");
        h(deckEast, bridge, next, "crossing");
      } else h(right, near + 1.05, next, "crossing");
    }
    const buildings = metro ? tile.sites! : [...(tile.homes || []), ...(tile.civic || [])];
    for (const b of buildings) {
      const door = b.entrance,
        side = b.side,
        facingWalk = metro ? z + side * (d / 2 - curb) : z + side * 1.08;
      const landing = point(door[0], facingWalk);
      direct(door, landing, "entrance");
      const street = metro ? (side < 0 ? northRoad(z) : southRoad(z)) : z;
      const lane = transfer(door[0], facingWalk, street, metro ? -side : side);
      if (b.stay) {
        direct(b.stay, door, "park-path");
        for (const [from, to] of b.parkPaths) direct(from, to, "park-path");
      }
      ports.set(b.id, { walk: b.stay || door, drive: lane });
    }
    if (hasBlock)
      for (const side of [-1, 1]) {
        const xx = tile.alleys?.length ? x - side * 6.4 : x + side * w * 0.14;
        const footZ = metro ? z + side * (d / 2 - curb) : z + side * 1.08;
        const street = metro ? (side < 0 ? northRoad(z) : southRoad(z)) : z;
        const ride = transfer(xx, footZ, street, metro ? -side : side);
        const walk = point(xx, footZ, .321);
        if (!roman) stops.bus.push({ id: "bus/" + col + "/" + row + "/" + side, walk, ride });
        const district = metro ? (tile.district as string) : (tile.district as { id: string } | undefined)?.id;
        if (district && !ports.has(district)) ports.set(district, { walk, drive: ride });
      }
    if (row === 0 && !roman)
      for (const delta of [-0.26, 0.26]) {
        const xx = x + w * delta,
          footZ = far;
        const platformZ = railZ + (managedRail ? -(metro ? 0.63 : 0.66) : (metro ? 0.63 : 0.46));
        const platformY = managedRail ? (metro ? 0.305 : 0.335) : roadHeight(xx, railZ) + 0.09;
        const platform = point(xx, platformZ, platformY);
        direct(point(xx, footZ), platform, "crossing");
        const ride = railPoint(xx);
        direct(platform, ride, "boarding");
        stops.rail.push({ id: "rail/" + col + "/" + delta, walk: platform, ride, ...(metro && managedRail && { forecourt: true }) });
        railStations.push(ride);
      }
    // A dock is reachable from its bank sidewalk at a signed, marked crossing.
    if (water)
      for (const side of [-1, 1]) {
        if (Math.abs(channel! - (x + (side * (w + gap)) / 2)) > halfCanal + gap / 2 + 0.01) continue;
        const bank = channel! - side * (halfCanal + 0.35);
        const dockZ = z + (row % 2 ? 1 : -1) * d * 0.12;
        const dock = point(bank, dockZ, 0.35),
          ride = point(channel! - side * (halfCanal * 0.5), dockZ, 0.14);
        direct(point(side < 0 ? left : right, dockZ), dock, "crossing");
        direct(dock, ride, "pier");
        stops.boat.push({ id: "pier/" + col + "/" + row, walk: dock, ride });
      }
  }
  // The hub's walk comes after the city sidewalks, so the shared junction keeps
  // sidewalk height. From the curb, it runs through the hall to the crossing.
  if (hub) {
    if (Math.abs(hub.cross.z - hub.z) > 1e-6) v(hub.walk[0], hub.z, hub.cross.z, "sidewalk");
    h(hub.walk[0], hub.cross.z, hub.cross.from, "sidewalk");
    h(hub.cross.from, hub.cross.z, hub.cross.to, "crossing");
  }
  // The gate joins the public street to the regional road when this city is embedded.
  const gateTile = tiles.find((b) => b.x === xs.at(-1) && b.z === zs[Math.floor((zs.length - 1) / 2)])!;
  const gx = gateTile.x + w / 2 - curb;
  let gz = gateTile.z + (metro ? 0 : 1.08);
  let gate = point(city.bounds[1], gz),
    gateLanes;
  if (channel !== null && channel > gx) {
    const bridge = northRoad(gateTile.z);
    gz = bridge + (metro ? gap * 0.29 : 1.3);
    const near = gateTile.z - d / 2 + curb,
      bank = sideRoad(gateTile.x, 1),
      deckWest = channel - halfCanal - quayMargin;
    v(gx, gz, near, "sidewalk");
    h(gx, gz, deckWest, "crossing");
    h(deckWest, gz, city.bounds[1], "bridge");
    rh(bank, bridge, city.bounds[1]);
    gate = point(city.bounds[1], gz);
    gateLanes = [-1, 1].map((dir) => shifted(atRoad(city.bounds[1], bridge), dir, 0, laneOffset));
  } else {
    direct(point(gx, gz), gate, "crossing");
    const gateX = sideRoad(gateTile.x, 1);
    roadPins.push([gateX, gz]);
    gateLanes = [-1, 1].map((dir) => shifted(atRoad(gateX, gz), 0, dir, laneOffset));
  }
  const center = axisNetwork(roads, roadPins, roadHeight);
  const bridge = (points: Point3[], vertical: boolean) =>
    !vertical && channel !== null && points[0]![0] < channel && points.at(-1)![0] > channel;
  const inHub = (points: Point3[]) => !!hub && points.every(p => p[0] <= hub.streetX + 1e-6) && points.some(p => p[0] < hub.streetX - 1e-6);
  const sections = gridRoadSections(center, (points: Point3[], vertical: boolean) => {
    if (bridge(points, vertical)) return metro ? gap * .39 : 2.16 / 2;
    if (!metro && !vertical && zs.includes(points[0]![2])) return 1.65 / 2;
    if (vertical && channel !== null && Math.abs(points[0]![0] - channel) < halfCanal + gap)
      return Math.min(gap * .43, Math.max(laneOffset * 1.2, Math.abs(points[0]![0] - channel) - halfCanal - quayMargin));
    return gap * .43;
  }, (points: Point3[], vertical: boolean) => bridge(points, vertical) && (water ? "Canal bridge" : "Park bridge"),
  points => inHub(points) && { prefix: "terminal", label: hub!.name + " driveway" });
  const road = trafficLanes(center, laneOffset);
  const walkPins: Point2[] = links.flatMap((link) => [link.from, link.to]).map(([x, , z]): Point2 => [x, z]);
  for (const line of walks)
    if (line.surface === "bridge")
      for (const side of [-1, 1]) walkPins.push([channel! + side * (halfCanal + .18), line.c]);
  const walk = axisNetwork(
    walks,
    walkPins,
    (x, z, surface) => surface === "crossing" ? roadHeight(x, z) + .012
      : surface === "bridge" ? roadHeight(x, z) + .016 : .321,
  );
  for (const { from, to, surface } of links) walk.link(from, to, surface);
  if (railStations.length) {
    const boundaries = [roadX[0]!, roadX.at(-1)!, ...railStations.map((p) => p[0])];
    if (channel !== null)
      boundaries.push(
        channel - halfCanal - 0.45,
        channel - halfCanal + 0.05,
        channel + halfCanal - 0.05,
        channel + halfCanal + 0.45,
      );
    const marks = unique(boundaries.filter((x) => within(x, roadX[0]!, roadX.at(-1)!)));
    for (let i = 1; i < marks.length; i++) track.link(railPoint(marks[i - 1]!), railPoint(marks[i]!), "track");
  }
  if (stops.boat.length) {
    const marks = unique(stops.boat.map((s) => s.ride[2]));
    for (const z of marks)
      for (const side of [-1, 1])
        river.link(point(channel!, z, 0.14), point(channel! + side * halfCanal * 0.5, z, 0.14), "water");
    for (let i = 1; i < marks.length; i++)
      river.link(point(channel!, marks[i - 1]!, 0.14), point(channel!, marks[i]!, 0.14), "water");
  }
  const network = streetNetwork({ walk, road, roads: sections, track, river, ports, stops, gate, gateLanes, roman, roadHeight });
  if (hub) network.hub = hub;
  prepareWalkways(network, (metro ? city.buildings : city.places).values());
  if (!ports.has(city.id)) connectStreetGate(network, city.id, gate, gateLanes);
  prepareStreetParking(network, {
    scale: metro ? 1 : .7, area: city.id, bounds: city.bounds,
    buildings: [...(metro ? city.buildings : city.places).values(), ...(hub ? [{ x: (hub.left + hub.streetX) / 2, z: hub.z,
      shell: { width: hub.streetX - hub.left, depth: Math.abs(hub.zB - hub.zA) } }] : [])],
    water: water ? [channel! - halfCanal, channel! + halfCanal] : undefined,
  });
  return network;
}
