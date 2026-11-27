import { busFootDistance } from "./street-bus-walk.js";
import { serviceStations } from "./street-clearance-path.js";

// Model metres per simulation minute. A stop remains open for at least one world tick.
const busSpeed = 12, footSpeed = 4;
const isBus = route => route.mode?.trim().toLowerCase() === "bus";

function installCircuit(world, line, scale, minutes) {
  const stops = line.stops.map(stop => ({
    id: stop.id, dwell_ticks: 1, travel_ticks: Math.max(1, Math.ceil(stop.path.length / (busSpeed * scale * minutes))),
    path: serviceStations(stop.path),
  }));
  const fleet = Math.ceil(stops.length / 6);
  const bodies = Object.fromEntries(Array.from({ length: fleet }, (_, i) => {
    const stop = stops[Math.floor(i * stops.length / fleet)], id = line.id.replace("bus-line/", "bus/") + "/" + (i + 1);
    if (Object.hasOwn(world.bodies || {}, id)) throw Error("The bus body name " + id + " is already in use.");
    return [id, { at: stop.path[0].slice(1), size: [4.32, 1.23, 1.46].map(v => +(v * scale).toFixed(5)),
      service: { line: line.id, start: stop.id } }];
  }));
  world.services ??= {};
  world.services[line.id] = { mode: "bus", stops };
  world.bodies = { ...world.bodies, ...bodies };
}

function servingLine(services, trip) {
  const matches = Object.entries(services || {}).filter(([, line]) => line.mode === "bus" &&
    [trip.board, trip.alight].every(stop => {
      const at = line.stops.find(s => s.id === stop.id)?.path[0];
      return at && stop.ride.every((v, i) => Math.abs(v - at[i + 1]) < .001);
    }));
  return matches.find(([id]) => id === trip.line.id)?.[0] || (matches.length === 1 && matches[0][0]);
}

// Signed stops, traffic lanes and the native clock determine the default public service.
// Authored circuits, bodies, directions and per-route bindings remain authoritative.
export function installBusServices(world, session, getStreets, readTickMinutes, authored) {
  const pending = Object.entries(world.routes || {}).filter(([, route]) => isBus(route) && route.ride === undefined);
  if ((authored || world.services !== undefined) && !pending.length) return false;
  const streets = getStreets();
  if (!streets) return false;
  const { city, router, locate } = streets, scale = city.residentScale || 1;
  const tickMinutes = router.busLines.length ? readTickMinutes() : 0;
  let changed = false;
  if (world.services === undefined) {
    for (const line of router.busLines) {
      installCircuit(world, line, scale, tickMinutes);
      changed = true;
    }
  }
  if (!pending.length) return changed;
  const drivers = new Map(), unmapped = new Set(session.unmapped);
  for (const rule of Object.values(world.rules || {}))
    for (const action of rule.do || [])
      if (action.action === "move" && action.route && !drivers.has(action.route)) drivers.set(action.route, action.agent);
  for (const [id, route] of pending) {
    const driver = drivers.get(id) || "";
    const endpoint = place => unmapped.has(place) ? { offstage: true } : locate(session.anchors?.[place] || place, driver);
    const from = endpoint(route.from), to = endpoint(route.to);
    const trip = !from.offstage && !to.offstage && router.busJourney(from.siteId, to.siteId);
    const line = trip && servingLine(world.services, trip);
    if (line) {
      const ticks = length => Math.ceil(length / (footSpeed * scale * tickMinutes));
      route.ride = { line, board: trip.board.id, alight: trip.alight.id,
        access_ticks: ticks(busFootDistance(from, trip.access, true)), exit_ticks: ticks(busFootDistance(to, trip.egress, false)) };
    } else route.ride = { blocked: true };
  }
  return true;
}
