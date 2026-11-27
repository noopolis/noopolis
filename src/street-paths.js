import { sampledPath, StreetGraph } from "./street-paths-graph.js";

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
    for (const c of network.circuits) {
      const mode = network.roman ? "cart" : "drive";
      const path = servicePath(c.points, network.road, mode);
      if (path) route.services.push({ id: c.id, mode, path });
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

// Translate the network with its city, once, during scene composition.
export function appendCityPaths(world, city, move, id) {
  const net = city.streetPaths;
  const out = (world.streetPaths ||= {
    walk: new StreetGraph(),
    road: new StreetGraph(true),
    track: new StreetGraph(),
    river: new StreetGraph(),
    ports: new Map(),
    stops: { bus: [], rail: [], boat: [] },
    circuits: [],
    roman: true,
  });
  for (const name of ["walk", "road", "track", "river"])
    for (const edge of net[name].edges) out[name].link(move(edge.from), move(edge.to), edge.surface);
  for (const [key, p] of net.ports) out.ports.set(key, { walk: move(p.walk), drive: move(p.drive) });
  for (const [kind, stops] of Object.entries(net.stops))
    for (const stop of stops)
      out.stops[kind].push({ id: id + "/" + stop.id, city: id, ride: move(stop.ride), walk: move(stop.walk) });
  for (const circuit of net.circuits)
    out.circuits.push({ id: id + "/" + circuit.id, points: circuit.points.map(move) });
  const gate = move(net.gate),
    lanes = net.gateLanes.map(move);
  out.ports.set(id, { walk: gate, drive: gate });
  for (const lane of lanes) {
    out.road.link(lane, gate, "junction");
    out.road.link(gate, lane, "junction");
  }
}

export function joinRegionalPaths(network, routes, scale, ground) {
  if (!network) return;
  for (const route of routes) {
    const points = route.points.map(([x, z]) => [x * scale, ground * scale, z * scale]);
    for (const [id, p] of [
      [route.from, points[0]],
      [route.to, points.at(-1)],
    ]) {
      if (id.startsWith("@province/") && !network.ports.has(id.slice(10)))
        network.ports.set(id.slice(10), { walk: p, drive: p });
    }
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1],
        b = points[i];
      network.walk.link(a, b, "regional-road");
      network.road.link(a, b, "regional-road");
      network.road.link(b, a, "regional-road");
    }
  }
}
