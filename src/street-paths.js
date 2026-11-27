import { sampledPath } from "./street-paths-graph.js";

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
  const trips = new Map(),
    searches = new Map();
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
  function plan(start, end, mode) {
    const a = network?.ports.get(start),
      b = network?.ports.get(end);
    if (!a || !b || !mode || start === end) return null;
    const leave = from(network.walk, a.walk);
    const feet = (legs) => legs.map((e) => ({ ...e, mode: "walk" }));
    if (mode === "walk") {
      const legs = leave.to(b.walk);
      return legs && sampledPath(feet(legs));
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
  const route = (start, end, value = "walk") => {
    const mode = modes.get(String(value).toLowerCase()),
      key = JSON.stringify([start, end, mode]);
    if (!trips.has(key)) trips.set(key, plan(start, end, mode));
    return trips.get(key);
  };
  route.walkways = network?.walk.edges || [];
  route.services = [];
  if (network) {
    for (const { id, mode, points } of network.circuits) {
      const path = servicePath(points, network.road, mode);
      if (path) route.services.push({ id, mode, path });
    }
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
