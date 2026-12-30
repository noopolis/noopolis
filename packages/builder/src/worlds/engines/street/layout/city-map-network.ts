// The street network of the real-map Amsterdam: walkers, cyclists, cars and trams on the mapped ways, pinned at
// every door and stop. Walkers keep only the ways that join two of those (the network the simulation carries);
// the full map is drawn by the view either way.
import { StreetGraph, type StreetNode } from "../../../shared/layout/index.ts";
import type { CityMap, MapWay } from "./city-map-data.ts";
import { WAY_BRIDGE, WAY_ONEWAY, WAY_PASSAGE, WAY_TUNNEL } from "./city-map-format.ts";
import { RAIL_Y, ROAD_Y, WALK_Y } from "./city-map-levels.ts";
import { groundSurfaceYFast } from "./city-ground-level.ts";
import { bridgeOffset, subdivideLine } from "./city-map-terrain.ts";
import { wayHalfWidth } from "./city-map-way-width.ts";
import { projectOnSegment } from "./city-map-plane.ts";
import { keepCircuit, keepJoiningEdges, prunedGraph } from "./city-map-prune.ts";
import { buildSidewalkNetwork, type KeptWalkRun, type PinTarget } from "./city-map-sidewalks.ts";
import { shiftOffRails } from "./city-map-rail-walk.ts";
import { SidewalkObstacles } from "./city-map-sidewalk-obstacles.ts";
import { streetNetwork } from "./street-network.ts";
import type { Point2, Point3, RoadSection, StreetNetwork, StreetPort, StreetStop } from "./street-path-types.ts";

// A door or stop: where it meets the walk (and road) network.
export interface MapPin { id: string; at: Point2; walk?: true; road?: true }
export interface MapAccess { id: string; door: Point3; curb: Point2; ride?: Point2; stay?: Point3; rest?: Point3[] }
// A stop: where riders wait, the pinned curb on the walk graph (when `walk` is shifted onto a clear sidewalk),
// where the vehicle stops and, for a bus, the heading of the street there.
export interface MapStopPin { id: string; mode: "bus" | "rail"; walk: Point2; curb?: Point2; toward?: Point2; ride: Point2; heading?: Point2 }

const walkKinds = new Set(["main", "street", "service", "pedestrian", "footway", "steps"]);
const roadKinds = new Set(["main", "street", "service", "busway"]);
const halfWidths: Record<string, number> = { main: 1.6, street: 1.1, service: .7, busway: 1.1 };
const key = ([x, z]: Point2): string => Math.round(x * 1000).toString(36) + "." + Math.round(z * 1000).toString(36);
const at = ([x, z]: Point2, y: number): Point3 => [x, y, z];

function walkSurface(way: MapWay): string {
  if (way.flags & WAY_BRIDGE) return "bridge";
  if (way.flags & WAY_PASSAGE || /steeg|gang|poort|slop/i.test(way.name ?? "")) return "alley";
  if (way.kind === "pedestrian") return "pavement";
  if (way.kind === "footway" || way.kind === "steps") return "footpath";
  return "sidewalk";
}
const surfaceLabel: Record<string, string> = { bridge: "footbridge", alley: "alley", pavement: "pavement", footpath: "footpath", sidewalk: "sidewalk", "shared-street": "shared street" };

// Pins split the segment of a way nearest them, so a curb is a node of the walk graph.
export class Pins {
  private readonly bySegment = new Map<string, { t: number; at: Point2 }[]>();
  add(way: number, segment: number, t: number, point: Point2): void {
    const id = way + "/" + segment, list = this.bySegment.get(id);
    if (list) list.push({ t, at: point });
    else this.bySegment.set(id, [{ t, at: point }]);
  }
  // The way's points with its pins in order along each segment.
  points(way: number, points: readonly Point2[]): Point2[] {
    const out: Point2[] = [];
    for (let i = 0; i < points.length; i++) {
      out.push(points[i]!);
      const pins = this.bySegment.get(way + "/" + i);
      if (pins) out.push(...pins.sort((a, b) => a.t - b.t).map((pin) => pin.at));
    }
    return out;
  }
}

// The nearest way segment of the given kinds to a point, found through a coarse grid of segments.
const wayCellKey = (i: number, j: number): number => (i + 32768) * 65536 + j + 32768;

export class WayIndex {
  private readonly cells = new Map<number, [number, number][]>();
  private readonly ways: readonly MapWay[];
  private readonly cell: number;
  constructor(ways: readonly MapWay[], accept: (way: MapWay, index: number) => boolean, cell = 16) {
    this.ways = ways;
    this.cell = cell;
    ways.forEach((way, w) => {
      if (!accept(way, w)) return;
      for (let s = 0; s + 1 < way.points.length; s++) {
        const [a, b] = [way.points[s]!, way.points[s + 1]!];
        for (let i = Math.floor(Math.min(a[0], b[0]) / cell); i <= Math.floor(Math.max(a[0], b[0]) / cell); i++)
          for (let j = Math.floor(Math.min(a[1], b[1]) / cell); j <= Math.floor(Math.max(a[1], b[1]) / cell); j++) {
            const k = wayCellKey(i, j), list = this.cells.get(k);
            if (list) list.push([w, s]);
            else this.cells.set(k, [[w, s]]);
          }
      }
    });
  }
  nearest(p: Point2, from: readonly Point2[] = [p]): { way: number; segment: number; t: number; at: Point2; from: Point2; distance: number } | undefined {
    let best: { way: number; segment: number; t: number; at: Point2; from: Point2; distance: number } | undefined;
    for (let reach = 1; reach <= 24 && !best; reach *= 2) {
      const i0 = Math.floor(p[0] / this.cell), j0 = Math.floor(p[1] / this.cell);
      for (let i = i0 - reach; i <= i0 + reach; i++) for (let j = j0 - reach; j <= j0 + reach; j++)
        for (const [w, s] of this.cells.get(wayCellKey(i, j)) ?? []) {
          const points = this.ways[w]!.points;
          for (const q of from) {
            const hit = projectOnSegment(q, points[s]!, points[s + 1]!);
            if (!best || hit.distance < best.distance) best = { way: w, segment: s, t: hit.t, at: hit.at, from: q, distance: hit.distance };
          }
        }
    }
    return best;
  }
}

export interface MapNetworkInput {
  id: string;
  // The ways the network runs on (the map's, simplified), indexed as the pins name them.
  ways: readonly MapWay[];
  // The same ways simplified further for vehicles, whose courses the compiled world spells out pose by pose.
  rideWays: readonly MapWay[];
  doors: MapAccess[];
  stops: MapStopPin[];
  // Walk curbs the pruned network must also reach: ferry piers, which may stand on a shore with no door.
  piers?: readonly Point2[];
  gate: MapAccess;
  // Pins placed on ways before the graphs are built: curbs and ride points, by way and segment.
  walkPins: [way: number, segment: number, t: number, at: Point2][];
  roadPins: [way: number, segment: number, t: number, at: Point2][];
  track?: StreetGraph;
  map?: CityMap;
  // Cars also drive the streets between every door, so a trip from place to place has a route.
  driveBetweenDoors?: boolean;
  // Optional terrain ground offset lookup (units above flat datum); omitted on flat maps.
  elevAt?: (x: number, z: number) => number;
}

export function mapNetwork({ id, ways, rideWays, doors, stops, piers = [], gate, walkPins, roadPins, track, map, driveBetweenDoors, elevAt }: MapNetworkInput): StreetNetwork {
  const walkAt = new Pins(), roadAt = new Pins();
  for (const [w, s, t, p] of walkPins) walkAt.add(w, s, t, p);
  for (const [w, s, t, p] of roadPins) roadAt.add(w, s, t, p);
  const terrain = !!elevAt;
  const walkY = (p: Point2): number => map?.hasTerrain ? groundSurfaceYFast(map, p[0], p[1]) : WALK_Y + (elevAt ? elevAt(p[0], p[1]) + 0.06 : 0);
  const walkPointAt = (p: Point2): Point3 => at(p, walkY(p));
  const roadY = (p: Point2): number => ROAD_Y + (elevAt ? elevAt(p[0], p[1]) + 0.08 : 0);
  const wayLift = (way: MapWay, points: readonly Point2[], idx: number, baseY: number): number => {
    const p = points[idx]!;
    if (!elevAt) return baseY;
    if (baseY === WALK_Y && map?.hasTerrain) return groundSurfaceYFast(map, p[0], p[1]);
    if ((way.flags & WAY_BRIDGE) && points.length >= 2) {
      return baseY + 0.08 + bridgeOffset(points[0]!, points.at(-1)!, idx / Math.max(1, points.length - 1), elevAt, 0.55);
    }
    return baseY + 0.06 + elevAt(p[0], p[1]);
  };

  // The whole walkable map first.
  const full = new StreetGraph(false, ["walk"]);
  ways.forEach((way, w) => {
    if (!walkKinds.has(way.kind) || way.flags & WAY_TUNNEL) return;
    const pinned = walkAt.points(w, way.points);
    const points = terrain ? subdivideLine(pinned, 10) : pinned;
    for (let i = 1; i < points.length; i++) {
      full.link(at(points[i - 1]!, wayLift(way, points, i - 1, WALK_Y)), at(points[i]!, wayLift(way, points, i, WALK_Y)), walkSurface(way));
    }
  });
  const terminals: Point3[] = [...doors.map((door) => at(door.curb, walkY(door.curb))), ...stops.map((stop) => {
    const p = stop.curb ?? stop.walk;
    return at(p, walkY(p));
  }), ...piers.map((p) => at(p, walkY(p))), at(gate.curb, walkY(gate.curb))];
  const kept = keepJoiningEdges(full, terminals);

  // Walk sections: each run of kept edges along one way, projected onto drawn sidewalks.
  const keptRuns: KeptWalkRun[] = [];
  ways.forEach((way, w) => {
    if (!walkKinds.has(way.kind) || way.flags & WAY_TUNNEL) return;
    const pinned = walkAt.points(w, way.points);
    const points = terrain ? subdivideLine(pinned, 10) : pinned, surface = walkSurface(way);
    let run: Point2[] = [];
    const close = (): void => {
      if (run.length > 1) keptRuns.push({ way, wayIndex: w, surface, points: run });
      run = [];
    };
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]!, b = points[i]!;
      if (!kept.has(key(a) + "|" + key(b))) {
        close();
        continue;
      }
      if (!run.length) run.push(a);
      run.push(b);
    }
    close();
  });

  const doorToward = (door: MapAccess): Point2 => {
    const d: Point2 = [door.door[0], door.door[2]];
    if (door.stay && Math.hypot(d[0] - door.curb[0], d[1] - door.curb[1]) < 0.25) return [door.stay[0], door.stay[2]];
    return d;
  };
  const pinTargets: PinTarget[] = [
    ...doors.map((door): PinTarget => ({ curb: door.curb, toward: doorToward(door) })),
    ...stops.map((stop): PinTarget => ({ curb: stop.curb ?? stop.walk, toward: stop.toward ?? stop.walk })),
    { curb: gate.curb, toward: [gate.door[0], gate.door[2]] },
  ];
  const obstacles = new SidewalkObstacles(ways, map);
  const sidewalk = buildSidewalkNetwork(keptRuns, ways, pinTargets, map, obstacles);
  const rails = map ? obstacles : undefined;
  const besideRails = (points: Point2[]): Point2[] => {
    if (!rails || points.length < 2) return points;
    const copy = points.map((p): Point2 => [p[0], p[1]]);
    shiftOffRails(copy, rails);
    return copy;
  };

  const walk = new StreetGraph(false, ["walk"]), walkways: RoadSection[] = [];
  let sectionSeq = 0;
  for (const corridor of sidewalk.corridors) {
    const { way, surface, points, halfWidth } = corridor;
    if (points.length < 2) continue;
    const section = "walk/" + surface + "/" + (sectionSeq++).toString(36);
    const path = (terrain ? subdivideLine(points, 10) : points).map((p): Point3 => {
      if (map?.hasTerrain || !elevAt || !(way.flags & WAY_BRIDGE)) return walkPointAt(p);
      const start = way.points[0]!, end = way.points.at(-1)!;
      const { t } = projectOnSegment(p, start, end);
      return at(p, WALK_Y + 0.08 + bridgeOffset(start, end, t, elevAt, 0.55));
    });
    // A sidewalk is the strip drawn beside the kerb; every other walkway is walked across its whole way.
    const walkWidth = Math.round(2 * (surface === "sidewalk" ? halfWidth : Math.max(halfWidth, wayHalfWidth(way))) * 1000) / 1000;
    for (let i = 1; i < path.length; i++) walk.link(path[i - 1]!, path[i]!, surface, section);
    walkways.push({
      id: section,
      label: (way.name ? way.name + " · " : "") + (surfaceLabel[surface] ?? surface),
      kind: "walkway",
      surface,
      points: path,
      halfWidth,
      walkWidth,
    });
  }
  for (const [a, b] of sidewalk.crossings) {
    const section = "walk/crossing/" + (sectionSeq++).toString(36);
    const poly = besideRails([a, b]).map((p) => walkPointAt(p));
    for (let i = 1; i < poly.length; i++) walk.link(poly[i - 1]!, poly[i]!, "crossing", section);
    walkways.push({ id: section, label: "Crossing", kind: "walkway", surface: "crossing", points: poly, halfWidth: 0.7 });
  }

  const ports = new Map<string, StreetPort>();
  const resolvedWalkPin = (curb: Point2, toward: Point2): Point3 => {
    const point = walkPointAt(sidewalk.resolvePin(curb, toward));
    return walk.nodeAt(point)?.at ?? point;
  };
  const gateCurb = resolvedWalkPin(gate.curb, [gate.door[0], gate.door[2]]);
  for (const door of [...doors, gate]) {
    const curb = door === gate ? gateCurb : resolvedWalkPin(door.curb, doorToward(door));
    const approach: Point3 = [(curb[0] + door.door[0]) / 2, (curb[1] + door.door[1]) / 2, (curb[2] + door.door[2]) / 2];
    if (door !== gate) {
      walk.link(curb, approach, "entrance", "walk/entrance/" + door.id);
      walk.link(approach, door.door, "doorway", "walk/doorway/" + door.id);
      if (door.stay) walk.link(door.door, door.stay, "park-path", "walk/park-path/" + door.id);
      // Each standing spot hangs off the stay on a path of its own, so a visitor resting there blocks nobody.
      if (door.stay) for (const spot of door.rest ?? []) walk.link(door.stay, spot, "park-path", "walk/park-path/" + door.id);
    }
    // A cyclist or driver steps from the curb to the street where the vehicle stands.
    if (door.ride) walk.link(curb, at(door.ride, roadY(door.ride)), "crossing", undefined, { transfer: "boarding" });
    ports.set(door.id, { walk: door.stay ?? (door === gate ? curb : door.door), ...(door.ride && { drive: at(door.ride, roadY(door.ride)) }) });
  }

  // Roads: directed, one way where the map says so; every road way is a section of its own.
  const road = new StreetGraph(true), bike = new StreetGraph(true), roads: RoadSection[] = [];
  rideWays.forEach((way, w) => {
    const cycle = way.kind === "cycleway";
    if ((!roadKinds.has(way.kind) && !cycle) || way.flags & WAY_TUNNEL) return;
    const pinned = roadAt.points(w, way.points);
    const pts2 = terrain ? subdivideLine(pinned, 10) : pinned;
    const points = pts2.map((p, idx) => at(p, wayLift(way, pts2, idx, ROAD_Y)));
    const section = (cycle ? "bike/" : "road/") + way.kind + "/" + key([points[0]![0], points[0]![2]]) + "/" + key([points.at(-1)![0], points.at(-1)![2]]);
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]!, b = points[i]!;
      if (!cycle) {
        road.link(a, b, way.kind, section);
        if (!(way.flags & WAY_ONEWAY)) road.link(b, a, way.kind, section);
      }
      bike.link(a, b, way.kind, section);
      if (!(cycle && way.flags & WAY_ONEWAY)) bike.link(b, a, way.kind, section);
    }
    if (!cycle) roads.push({ id: section, label: way.name ?? "Street", kind: way.kind === "busway" ? "busway" : "road",
      points, halfWidth: halfWidths[way.kind] ?? 1, lanes: way.flags & WAY_ONEWAY ? 1 : 2, surface: way.flags & WAY_BRIDGE ? "bridge" : "street" });
  });

  // Vehicles keep the streets between two of their own terminals: driveways, bus stops and the gate.
  // Buses run between their stops and the gate; cyclists between every driveway.
  // A bus stops in a bay beside the street, entered from behind and left ahead, so it drives through the stop
  // with one heading instead of turning on the spot.
  const bays = new Map<string, Point3>();
  const busTargets = new Set<StreetNode>();
  for (const stop of stops) if (stop.mode === "bus" && stop.heading) {
    const node = road.nodeAt(at(stop.ride, roadY(stop.ride)));
    if (node) busTargets.add(node);
  }
  const incoming = new Map<StreetNode, StreetNode[]>();
  if (busTargets.size) {
    for (const node of road.nodes.values()) {
      for (const target of node.out.keys()) {
        if (!busTargets.has(target)) continue;
        const list = incoming.get(target);
        if (list) list.push(node);
        else incoming.set(target, [node]);
      }
    }
  }
  for (const stop of stops) if (stop.mode === "bus" && stop.heading) {
    const bay = busBay(road, at(stop.ride, roadY(stop.ride)), stop.heading, incoming);
    if (bay) bays.set(stop.id, bay);
  }
  const rideOf = (stop: MapStopPin): Point3 => bays.get(stop.id) ?? at(stop.ride, stop.mode === "bus" ? roadY(stop.ride) : RAIL_Y);
  const lines = [...stops.filter((stop) => stop.mode === "bus").map(rideOf), ...gate.ride ? [at(gate.ride, roadY(gate.ride))] : []];
  const rides = [...doors.flatMap((door) => door.ride ? [at(door.ride, roadY(door.ride))] : []), ...lines];
  const busRides = stops.filter((stop) => stop.mode === "bus").map(rideOf), gateRide = gate.ride ? [at(gate.ride, roadY(gate.ride))] : [];
  const circuit = keepCircuit(road, busRides);
  for (const edge of keepJoiningEdges(road, [...gateRide, ...busRides.slice(0, 1)])) circuit.add(edge);
  if (driveBetweenDoors) for (const edge of keepJoiningEdges(road, rides)) circuit.add(edge);
  const drives = prunedGraph(road, circuit), cycles = prunedGraph(bike, keepJoiningEdges(bike, rides));
  const admitted = new Set(drives.edges.map((edge) => edge.section));

  const stopRows: Record<"bus" | "rail" | "boat", StreetStop[]> = { bus: [], rail: [], boat: [] };
  for (const stop of stops) {
    const walkPoint = stop.curb ? walkPointAt(stop.walk) : resolvedWalkPin(stop.walk, stop.toward ?? stop.walk);
    const ride = rideOf(stop);
    if (stop.curb) {
      const curbPoint = resolvedWalkPin(stop.curb, stop.walk);
      if (Math.hypot(walkPoint[0] - curbPoint[0], walkPoint[2] - curbPoint[2]) > 0.02) {
        walk.link(curbPoint, walkPoint, "sidewalk", "walk/sidewalk/" + stop.id);
      }
    }
    const board = besideRails([[walkPoint[0], walkPoint[2]], [ride[0], ride[2]]]);
    for (let i = 1; i < board.length; i++) walk.link(walkPointAt(board[i - 1]!), i === board.length - 1 ? ride : walkPointAt(board[i]!), "crossing", undefined, { transfer: "boarding" });
    stopRows[stop.mode].push({ id: stop.id, walk: walkPoint, ride });
  }
  const network = streetNetwork({ walk, road: drives, roads: roads.filter((section) => admitted.has(section.id)), ports, stops: stopRows,
    gate: gateCurb, ...(track && { track }) });
  network.bike = cycles;
  // No parking bays: the compiled world cannot spell out every bicycle's course on real streets under 1 MB, so
  // vehicles travel between doors without a parked body.
  network.walkways = walkways;
  void id;
  return network;
}

// The bay of a bus stop at `stop` on a road heading `heading`: a short lane right of the street, joined to the nodes
// before and after the stop. Its middle is where the bus stands.
function busBay(road: StreetGraph, stop: Point3, heading: Point2, incoming: ReadonlyMap<StreetNode, readonly StreetNode[]>): Point3 | undefined {
  const node = road.nodeAt(stop);
  if (!node) return undefined;
  const length = Math.hypot(...heading) || 1, [dx, dz] = [heading[0] / length, heading[1] / length];
  const along = (p: Point3): number => (p[0] - stop[0]) * dx + (p[2] - stop[2]) * dz;
  const next = [...node.out.keys()].filter((n) => along(n.at) > 0).sort((a, b) => along(a.at) - along(b.at))[0];
  const previous = (incoming.get(node) ?? []).filter((n) => along(n.at) < 0).sort((a, b) => along(b.at) - along(a.at))[0];
  if (!next || !previous) return undefined;
  const reach = Math.min(2, -along(previous.at) * .8, along(next.at) * .8), side = .5;
  const point = (t: number): Point3 => [stop[0] + dx * t - dz * side, stop[1], stop[2] + dz * t + dx * side];
  const enter = point(-reach), bay = point(0), leave = point(reach);
  road.link(previous.at, enter, "bus-bay");
  road.link(enter, bay, "bus-bay");
  road.link(bay, leave, "bus-bay");
  road.link(leave, next.at, "bus-bay");
  return bay;
}
