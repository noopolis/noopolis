import { moveAgents } from "./street-walk-routes.js";
import { tripPlace } from "./project-config.js";
import { nativeWorld } from "./public-transport.js";

const positionKey = (at, mode) => (mode === "bus" ? "bus/" : "rail/") +
  at.slice(0, 3).map(v => Math.round(v * 1000)).join("/");

// Both directions and any service aliases share the same physical platform.
// Reserve each rider's place when compiling so a pause, seek or boarding
// passenger cannot move another person to a different part of the crowd.
function add(groups, key, actors) {
  if (!groups.has(key)) groups.set(key, { actors: new Set(), places: new Map() });
  for (const id of actors) groups.get(key).actors.add(id);
}

function fromWorld(groups, world) {
  for (const [route, actors] of moveAgents(world)) {
    const ride = world.routes?.[route]?.ride, service = world.services?.[ride?.line];
    if (!service) continue;
    const visits = world.routes[route].direction === "one_way" ? [ride.board] : [ride.board, ride.alight];
    for (const visit of visits) {
      const at = service.stops.find(s => s.id === visit)?.path?.[0];
      if (!at) continue;
      add(groups, positionKey(at.slice(1), service.mode), actors);
    }
  }
}

function reservations(groups, router) {
  const reserved = [], spacing = .79 * router.residentScale;
  for (const mode of ["bus", "rail"]) {
    if (![...groups.keys()].some(key => key.startsWith(mode + "/"))) continue;
    const lines = mode === "bus" ? router.busLines : router.railLines;
    for (const line of lines) for (const stop of line.stops) {
      const group = groups.get(positionKey(stop.ride, mode));
      if (!group || group.places.size) continue;
      let index = 0, slot;
      for (const id of [...group.actors].sort()) {
        do { slot = router.waitingPlace(mode, stop, index++); }
        while (slot && reserved.some(at => Math.hypot(at[0] - slot.at[0], at[1] - slot.at[1], at[2] - slot.at[2]) < spacing));
        if (slot) reserved.push(slot.at);
        group.places.set(id, slot);
      }
    }
  }
  return (mode, stop, actor) => groups.get(positionKey(stop.ride, mode))?.places.get(actor);
}

export function transitWaitingPlaces(world, router) {
  const groups = new Map();
  fromWorld(groups, world);
  return reservations(groups, router);
}

// Old recordings name the boarding stop but give every passenger its one
// coordinate. Use the declared commuters even before they appear in a frame.
export function recordedWaitingPlaces(project, router) {
  const world = nativeWorld(project);
  if (world?.routes) return transitWaitingPlaces(world, router);
  const groups = new Map(), sites = [...project.teams, ...(project.outdoorPlaces || [])];
  for (const person of project.people) for (const trip of person.trips || []) {
    const mode = trip.mode?.toLowerCase();
    if (!["bus", "rail", "tram", "train"].includes(mode)) continue;
    const journey = router.transitJourney(mode, tripPlace(trip.from, person, sites), tripPlace(trip.to, person, sites));
    if (journey) add(groups, positionKey(journey.board.ride, mode), [person.id]);
  }
  return reservations(groups, router);
}

export function waitingRiders(agents, transit) {
  const positions = new Map(), counts = new Map();
  const riders = agents.filter(a => a.stage === "waiting" || a.stage === "access");
  riders.sort((a, b) => (a.departedAt ?? 0) - (b.departedAt ?? 0) || a.id.localeCompare(b.id));
  for (const a of riders) {
    const physical = transit?.physicalStops.get(a.service)?.get(a.board);
    const key = physical ?? JSON.stringify([a.service, a.board]);
    const index = counts.get(key) || 0;
    positions.set(a.id, index);
    counts.set(key, index + 1);
  }
  return positions;
}
