import { sampledPath, validateBoatClearance } from "../../../shared/layout/street-paths-graph.ts";
import type { SampledPath, StreetEdge, StreetGraph, StreetPaths } from "../../../shared/layout/street-paths-graph.ts";
import type { RoadLeg } from "../../../shared/layout/street-turns.ts";
import type { StreetParkingBay } from "./street-parking.ts";
import type { Point3, StreetStop } from "./street-path-types.ts";
import type { RouteOptions, RouteService, StreetRoute, TransitRequest, TransitSchedule } from "./street-router-types.ts";
import type { RouterCity } from "./street-scene.ts";
import { prepareStreetParking } from "./street-parking.ts";
import { railCircuitNetwork } from "./street-paths-rail.ts";
import { busCircuitNetwork } from "./street-paths-bus.ts";
import { prepareWalkways } from "./street-walkways.ts";

const modes = new Map(
  Object.entries({
    walk: "walk",
    walking: "walk",
    bicycle: "cycle",
    bike: "cycle",
    cycle: "cycle",
    car: "drive",
    drive: "drive",
    driving: "drive",
    bus: "bus",
    train: "rail",
    tram: "rail",
    rail: "rail",
    cart: "cart",
    boat: "boat",
    horse: "mount",
    mount: "mount",
  }),
);
interface Candidate { ride: Point3; access: number; id?: string }
const coord = (p: Point3) => Math.round(p[0] * 10000) + "/" + Math.round(p[2] * 10000);
const feet = (legs: StreetEdge[]): RoadLeg[] => legs.map((e) => ({ ...e, mode: "walk" }));

function maneuver(points: Point3[], mode: string, parkedHeading?: number): RoadLeg[] {
  return points.slice(1).map((to, i) => {
    const from = points[i]!;
    const dir = Math.atan2(to[2] - from[2], to[0] - from[0]);
    const heading = i === points.length - 2 && parkedHeading !== undefined && Math.cos(dir - parkedHeading) < -0.5
      ? parkedHeading : undefined;
    return { from, to, mode, surface: "parking", length: Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]),
      ...(heading !== undefined && { heading }) };
  });
}

function servicePath(points: Point3[], graph: StreetGraph, mode: string): SampledPath | null {
  const legs: RoadLeg[] = [];
  if (points.length < 2) return null;
  for (let i = 0; i < points.length; i++) {
    const next = graph.paths(points[i]!).to(points[(i + 1) % points.length]!);
    if (!next || !next.length) return null;
    for (const leg of next) legs.push({ ...leg, mode });
  }
  return sampledPath(legs);
}

// Resolves physical building IDs and regional gates. All distances are in scene metres.
export function createStreetRouter(city: RouterCity): StreetRoute {
  const network = city.streetPaths;
  if (network) validateBoatClearance(network.river);
  if (network) prepareStreetParking(network, {
    scale: city.residentScale ?? 1, area: city.id ?? "", bounds: city.bounds, buildings: city.buildings?.values() ?? [],
  });
  if (network) prepareWalkways(network, city.buildings?.values());
  const trips = new Map<string, SampledPath | null>(),
    searches = new Map<StreetGraph, Map<string, StreetPaths>>(), bySite = new Map<string, StreetParkingBay[]>();
  const physicalSite = (id: string): string => network?.ports.has(id) ? id : city.places?.get(id)?.building?.id ?? id;
  function from(graph: StreetGraph, at: Point3, mode?: string): StreetPaths {
    let sources = searches.get(graph);
    if (!sources) {
      sources = new Map();
      searches.set(graph, sources);
    }
    const id = (mode ?? "") + coord(at);
    let found = sources.get(id);
    if (!found) sources.set(id, found = graph.paths(at, mode));
    return found;
  }
  function parkingSpaces(siteId: string): StreetParkingBay[] {
    siteId = physicalSite(siteId);
    let cached = bySite.get(siteId);
    if (!cached) {
      const port = network?.ports.get(siteId), slots: { slot: StreetParkingBay; distance: number }[] = [];
      if (network && port?.parkingArea !== undefined) {
        const walk = from(network.walk, port.walk);
        for (const slot of network.parking.values()) {
          if (slot.area !== port.parkingArea) continue;
          const distance = walk.distance(slot.at);
          if (Number.isFinite(distance)) slots.push({ slot, distance });
        }
      }
      slots.sort((a, b) => a.distance - b.distance || a.slot.id.localeCompare(b.slot.id));
      cached = slots.map(item => item.slot);
      bySite.set(siteId, cached);
    }
    return cached;
  }
  function parking(siteId: string, vehicleId?: unknown, occupiedIds?: Set<string>): StreetParkingBay | null {
    const all = parkingSpaces(siteId);
    const bicycle = String(vehicleId ?? "").startsWith("bicycle:");
    const candidates = bicycle
      ? [...all.filter(slot => slot.kind === "bicycle"), ...all.filter(slot => slot.kind !== "bicycle")]
      : all.filter(slot => slot.kind !== "bicycle");
    const first = candidates.findIndex(slot => !occupiedIds?.has(slot.id));
    const port = network?.ports.get(physicalSite(siteId)), best = candidates[first];
    if (first < 0 || !network || !port || !best) return null;
    const walk = from(network.walk, port.walk);
    const nearest = walk.distance(best.at), tied = [best];
    for (let i = first + 1; i < candidates.length && walk.distance(candidates[i]!.at) - nearest < .0001; i++)
      if (!occupiedIds?.has(candidates[i]!.id)) tied.push(candidates[i]!);
    let hash = 0;
    for (const char of String(vehicleId ?? "")) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0;
    return tied[hash % tied.length] ?? null;
  }
  function assigned(siteId: string, choice: unknown, vehicleId: unknown, occupied?: Set<string>): StreetParkingBay | null {
    if (choice === undefined) return parking(siteId, vehicleId, occupied);
    const named = typeof choice === "string" ? choice : choice && typeof choice === "object" && "id" in choice ? choice.id : undefined;
    const slot = typeof named === "string" ? network?.parking.get(named) : undefined;
    return slot && slot.area === network?.ports.get(siteId)?.parkingArea ? slot : null;
  }
  function plan(start: string, end: string, mode: string | undefined, spaces?: (StreetParkingBay | null)[]): SampledPath | null {
    const a = network?.ports.get(start),
      b = network?.ports.get(end);
    if (!network || !a || !b || !mode || start === end) return null;
    if (mode === "walk") {
      if (!network.walk.directed && start > end) {
        const back = from(network.walk, b.walk, "walk").to(a.walk);
        return back && sampledPath(feet(back.slice().reverse().map((e) => ({ ...e, from: e.to, to: e.from }))));
      }
      const legs = from(network.walk, a.walk, "walk").to(b.walk);
      return legs && sampledPath(feet(legs));
    }
    const leave = from(network.walk, a.walk);
    if (mode === "bus") {
      const trip = schedule().journey(start, end);
      if (!trip) return null;
      const { line, board, alight } = trip, ride: RoadLeg[] = [];
      for (let i = line.stops.indexOf(board); line.stops[i] !== alight; i = (i + 1) % line.stops.length)
        for (const leg of line.stops[i]!.path.legs) ride.push({ ...leg, rideId: line.id });
      const enter = from(network.walk, board.walk).to(board.ride), exit = from(network.walk, alight.ride).to(alight.walk);
      return enter && exit && sampledPath([...trip.access.legs, ...feet(enter), ...ride, ...feet(exit), ...trip.egress.legs]);
    }
    if (spaces) {
      const [aBay, bBay] = spaces;
      if (!aBay || !bBay || aBay === bBay) return null;
      const access = leave.to(aBay.at), street = from(mode === "cycle" && network.bike ? network.bike : network.road, aBay.leave, mode).to(bBay.enter);
      const exit = from(network.walk, bBay.at).to(b.walk);
      if (!access || !street || !exit) return null;
      return sampledPath([...feet(access), ...maneuver(aBay.departure, mode),
        ...street.map(e => ({ ...e, mode })), ...maneuver(bBay.approach, mode, bBay.heading), ...feet(exit)]);
    }
    const arrive = from(network.walk, b.walk);
    const transit = network.stops[mode];
    const graph = mode === "rail" ? network.track : mode === "boat" ? network.river
      : (mode === "cycle" || ((mode === "cart" || mode === "mount") && !network.road.edges.length)) && network.bike ? network.bike
      : network.road;
    const nearest = (routes: StreetPaths, choices: StreetStop[]): Candidate[] =>
      choices
        .map((s) => ({ ...s, access: routes.distance(s.ride) }))
        .filter((s) => Number.isFinite(s.access))
        .sort((a, b) => a.access - b.access)
        .slice(0, 4);
    const origins: Candidate[] = transit
      ? nearest(leave, transit)
      : a.drive
        ? [{ ride: a.drive, access: leave.distance(a.drive) }]
        : [];
    const destinations: Candidate[] = transit
      ? nearest(arrive, transit)
      : b.drive
        ? [{ ride: b.drive, access: arrive.distance(b.drive) }]
        : [];
    let match: { origin: Candidate; dest: Candidate; journey: StreetPaths } | undefined,
      best = Infinity;
    for (const origin of origins)
      for (const dest of destinations) {
        const journey = from(graph, origin.ride, mode);
        const length = journey.distance(dest.ride);
        if (!length) continue;
        const cost = origin.access + dest.access + length * 0.36;
        if (cost < best) {
          best = cost;
          match = { origin, dest, journey };
        }
      }
    if (!match) return null;
    const { origin, dest, journey } = match;
    const rideId = transit && mode + "/" + origin.id + ">" + dest.id;
    const riding = (journey.to(dest.ride) ?? []).map((leg) => ({ ...leg, mode, ...(rideId && { rideId }) }));
    return sampledPath([
      ...feet(leave.to(origin.ride) ?? []),
      ...riding,
      ...feet(from(network.walk, dest.ride).to(b.walk) ?? []),
    ]);
  }
  const route = (start: string, end: string, value = "walk", options?: RouteOptions): SampledPath | null => {
    start = physicalSite(start);
    end = physicalSite(end);
    const mode = modes.get(String(value).toLowerCase());
    let spaces: (StreetParkingBay | null)[] | undefined;
    if (options && network?.parking.size && (mode === "drive" || mode === "cart" || mode === "cycle")) {
      const origin = assigned(start, options.fromParking, options.vehicleId);
      const destination = assigned(end, options.toParking, options.vehicleId, origin ? new Set([origin.id]) : undefined);
      spaces = [origin, destination];
    }
    const key = JSON.stringify([start, end, mode, spaces?.map(s => s?.id)]);
    let trip = trips.get(key);
    if (trip === undefined) trips.set(key, trip = plan(start, end, mode, spaces));
    return trip;
  };
  route.parking = parking;
  route.residentScale = city.residentScale ?? 1;
  route.parkingSpaces = parkingSpaces;
  let bus: TransitSchedule | undefined, rail: TransitSchedule | undefined;
  const schedule = (): TransitSchedule => bus ??= busCircuitNetwork(city, (g, p) => from(g, p, g === network?.road ? "bus" : undefined), physicalSite);
  const railSchedule = (): TransitSchedule => rail ??= railCircuitNetwork(city, from, physicalSite);
  const transit = (mode: string | undefined): TransitSchedule | null =>
    mode === "bus" ? schedule() : mode && ["rail", "train", "tram"].includes(mode) ? railSchedule() : null;
  Object.defineProperty(route, "railLines", { get: () => railSchedule().lines });
  route.transitJourney = (mode: string | undefined, start: string | null | undefined, end: string | null | undefined, requested?: TransitRequest) => transit(mode)?.journey(start, end, requested) ?? null;
  route.transitQueue = (mode: string | undefined, stop: StreetStop, index?: number) => transit(mode)?.queueAt(stop, index);
  route.waitingPlace = (mode: string | undefined, stop: StreetStop, index?: number) => transit(mode)?.queueAt(stop, index, true);
  Object.defineProperty(route, "busLines", { get: () => schedule().lines });
  route.busJourney = (start: string | null | undefined, end: string | null | undefined, requested?: TransitRequest) => schedule().journey(start, end, requested);
  route.busQueue = (stop: StreetStop, index?: number) => schedule().queueAt(stop, index);
  route.walkways = network?.walk.edges || [];
  const services: RouteService[] = [];
  route.services = services;
  if (network) {
    const groups = new Map<string, StreetStop[]>();
    for (const stop of network.stops.rail ?? []) {
      const town = stop.city || "";
      let group = groups.get(town);
      if (!group) groups.set(town, group = []);
      group.push(stop);
    }
    for (const [id, stops] of groups) {
      const first = stops[0], last = stops.at(-1);
      if (first && last && stops.length > 1) {
        const path = servicePath([first.ride, last.ride], network.track, "rail");
        if (path) services.push({ id: "rail-service/" + id, mode: "rail", path });
      }
    }
  }
  return route as StreetRoute;
}
