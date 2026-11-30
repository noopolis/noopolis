// @ts-nocheck
import { sampledPath } from "../../../shared/layout/street-paths-graph.ts";
import { prepareStreetParking } from "../layout/street-parking.ts";
import { railCircuitNetwork } from "./street-paths-rail.ts";
import { busCircuitNetwork } from "./street-paths-bus.ts";
import { prepareWalkways } from "../layout/street-walkways.ts";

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
const coord = (p) => Math.round(p[0] * 10000) + "/" + Math.round(p[2] * 10000);
const feet = (legs) => legs.map((e) => ({ ...e, mode: "walk" }));

function maneuver(points, mode) {
  return points.slice(1).map((to, i) => {
    const from = points[i];
    return { from, to, mode, surface: "parking", length: Math.hypot(...to.map((x, j) => x - from[j])) };
  });
}

function servicePath(points, graph, mode) {
  const legs = [];
  if (points.length < 2) return null;
  for (let i = 0; i < points.length; i++) {
    const next = graph.paths(points[i]).to(points[(i + 1) % points.length]);
    if (!next || !next.length) return null;
    for (const leg of next) legs.push({ ...leg, mode });
  }
  return sampledPath(legs);
}

// Resolves physical building IDs and regional gates. All distances are in scene metres.
export function createStreetRouter(city) {
  const network = city.streetPaths;
  if (network) prepareStreetParking(network, {
    scale: city.residentScale ?? 1, area: city.id, bounds: city.bounds, buildings: city.buildings?.values(),
  });
  if (network) prepareWalkways(network, city.buildings?.values());
  const trips = new Map(),
    searches = new Map(), bySite = new Map();
  const physicalSite = id => network?.ports.has(id) ? id : city.places?.get(id)?.building?.id ?? id;
  function from(graph, at) {
    let sources = searches.get(graph);
    if (!sources) {
      sources = new Map();
      searches.set(graph, sources);
    }
    const id = coord(at);
    if (!sources.has(id)) sources.set(id, graph.paths(at));
    return sources.get(id);
  }
  function parkingSpaces(siteId) {
    siteId = physicalSite(siteId);
    if (!bySite.has(siteId)) {
      const port = network?.ports.get(siteId), slots = [];
      if (port?.parkingArea !== undefined) {
        const walk = from(network.walk, port.walk);
        for (const slot of network.parking.values()) {
          if (slot.area !== port.parkingArea) continue;
          const distance = walk.distance(slot.at);
          if (Number.isFinite(distance)) slots.push({ slot, distance });
        }
      }
      slots.sort((a, b) => a.distance - b.distance || a.slot.id.localeCompare(b.slot.id));
      bySite.set(siteId, slots.map(item => item.slot));
    }
    return bySite.get(siteId);
  }
  function parking(siteId, vehicleId, occupiedIds) {
    const candidates = parkingSpaces(siteId);
    const first = candidates.findIndex(slot => !occupiedIds?.has(slot.id));
    if (first < 0) return null;
    const walk = from(network.walk, network.ports.get(physicalSite(siteId)).walk);
    const nearest = walk.distance(candidates[first].at), tied = [candidates[first]];
    for (let i = first + 1; i < candidates.length && walk.distance(candidates[i].at) - nearest < .0001; i++)
      if (!occupiedIds?.has(candidates[i].id)) tied.push(candidates[i]);
    let hash = 0;
    for (const char of String(vehicleId ?? "")) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0;
    return tied[hash % tied.length];
  }
  function assigned(siteId, choice, vehicleId, occupied) {
    if (choice === undefined) return parking(siteId, vehicleId, occupied);
    const slot = network?.parking.get(typeof choice === "string" ? choice : choice?.id);
    return slot && slot.area === network.ports.get(siteId)?.parkingArea ? slot : null;
  }
  function plan(start, end, mode, spaces) {
    const a = network?.ports.get(start),
      b = network?.ports.get(end);
    if (!a || !b || !mode || start === end) return null;
    const leave = from(network.walk, a.walk);
    if (mode === "walk") {
      const legs = leave.to(b.walk);
      return legs && sampledPath(feet(legs));
    }
    if (mode === "bus") {
      const trip = schedule().journey(start, end);
      if (!trip) return null;
      const { line, board, alight } = trip, ride = [];
      for (let i = line.stops.indexOf(board); line.stops[i] !== alight; i = (i + 1) % line.stops.length)
        for (const leg of line.stops[i].path.legs) ride.push({ ...leg, rideId: line.id });
      const enter = from(network.walk, board.walk).to(board.ride), exit = from(network.walk, alight.ride).to(alight.walk);
      return enter && exit && sampledPath([...trip.access.legs, ...feet(enter), ...ride, ...feet(exit), ...trip.egress.legs]);
    }
    if (spaces) {
      const [aBay, bBay] = spaces;
      if (!aBay || !bBay || aBay === bBay) return null;
      const access = leave.to(aBay.at), street = from(network.road, aBay.leave).to(bBay.enter);
      const exit = from(network.walk, bBay.at).to(b.walk);
      if (!access || !street || !exit) return null;
      return sampledPath([...feet(access), ...maneuver(aBay.departure, mode),
        ...street.map(e => ({ ...e, mode })), ...maneuver(bBay.approach, mode), ...feet(exit)]);
    }
    const arrive = from(network.walk, b.walk);
    const transit = network.stops[mode];
    const graph = mode === "rail" ? network.track : mode === "boat" ? network.river : network.road;
    const nearest = (routes, choices) =>
      choices
        .map((s) => ({ ...s, access: routes.distance(s.ride) }))
        .filter((s) => Number.isFinite(s.access))
        .sort((a, b) => a.access - b.access)
        .slice(0, 4);
    const origins = transit
      ? nearest(leave, transit)
      : a.drive
        ? [{ ride: a.drive, access: leave.distance(a.drive) }]
        : [];
    const destinations = transit
      ? nearest(arrive, transit)
      : b.drive
        ? [{ ride: b.drive, access: arrive.distance(b.drive) }]
        : [];
    let match,
      best = Infinity;
    for (const origin of origins)
      for (const dest of destinations) {
        const journey = from(graph, origin.ride);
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
    const riding = journey.to(dest.ride).map((leg) => ({ ...leg, mode, ...(rideId && { rideId }) }));
    return sampledPath([
      ...feet(leave.to(origin.ride)),
      ...riding,
      ...feet(from(network.walk, dest.ride).to(b.walk)),
    ]);
  }
  const route = (start, end, value = "walk", options) => {
    start = physicalSite(start);
    end = physicalSite(end);
    const mode = modes.get(String(value).toLowerCase());
    let spaces;
    if (options && (mode === "drive" || mode === "cart")) {
      const origin = assigned(start, options.fromParking, options.vehicleId);
      const destination = assigned(end, options.toParking, options.vehicleId, origin && new Set([origin.id]));
      spaces = [origin, destination];
    }
    const key = JSON.stringify([start, end, mode, spaces?.map(s => s?.id)]);
    if (!trips.has(key)) trips.set(key, plan(start, end, mode, spaces));
    return trips.get(key);
  };
  route.parking = parking;
  route.residentScale = city.residentScale ?? 1;
  route.parkingSpaces = parkingSpaces;
  let bus, rail;
  const schedule = () => bus ??= busCircuitNetwork(city, from, physicalSite);
  const railSchedule = () => rail ??= railCircuitNetwork(city, from, physicalSite);
  const transit = mode => mode === "bus" ? schedule() : ["rail", "train", "tram"].includes(mode) ? railSchedule() : null;
  Object.defineProperty(route, "railLines", { get: () => railSchedule().lines });
  route.transitJourney = (mode, start, end, requested) => transit(mode)?.journey(start, end, requested) ?? null;
  route.transitQueue = (mode, stop, index) => transit(mode)?.queueAt(stop, index);
  route.waitingPlace = (mode, stop, index) => transit(mode)?.queueAt(stop, index, true);
  Object.defineProperty(route, "busLines", { get: () => schedule().lines });
  route.busJourney = (start, end, requested) => schedule().journey(start, end, requested);
  route.busQueue = (stop, index) => schedule().queueAt(stop, index);
  route.walkways = network?.walk.edges || [];
  route.services = [];
  if (network) {
    const groups = new Map();
    for (const stop of network.stops.rail) {
      const city = stop.city || "";
      if (!groups.has(city)) groups.set(city, []);
      groups.get(city).push(stop);
    }
    for (const [id, stops] of groups)
      if (stops.length > 1) {
        const path = servicePath([stops[0].ride, stops.at(-1).ride], network.track, "rail");
        if (path) route.services.push({ id: "rail-service/" + id, mode: "rail", path });
      }
  }
  return route;
}
