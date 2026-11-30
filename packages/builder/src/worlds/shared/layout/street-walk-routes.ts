// @ts-nocheck
import { busFootDistance } from "./street-bus-walk.ts";
import { indoorTripFraction, nativeRoadRange, streetClearancePath } from "./street-clearance-path.ts";

export function* moveParties(world) {
  for (const rule of Object.values(world.rules || {})) {
    for (const action of rule.do || []) {
      if (action.action === "move" && action.route && action.agent) yield action;
    }
  }
}

export function moveAgents(world) {
  const actors = new Map();
  for (const {route, agent, with: companions} of moveParties(world)) {
    if (!actors.has(route)) actors.set(route, new Set());
    const group = actors.get(route);
    group.add(agent);
    for (const member of companions || []) group.add(member);
  }
  return actors;
}

function privateApproaches(path, from, to) {
  const first = path.legs.findIndex(leg => leg.mode !== "walk");
  const last = path.legs.findLastIndex(leg => leg.mode !== "walk");
  const lead = from.door ? indoorTripFraction : 0, tail = to.door ? indoorTripFraction : 0;
  const portion = 1 - lead - tail;
  const departure = lead + portion * path.driveRange.start / path.length;
  const arrival = lead + portion * path.driveRange.end / path.length;
  return {
    access: { legs: path.legs.slice(0, first), range: [departure ? lead / departure : 0, 1] },
    exit: { legs: path.legs.slice(last + 1), range: [0, arrival < 1 ? 1 - tail / (1 - arrival) : 1] },
  };
}

export function walkingBindings(world, session, streets, authored, sameCourse) {
  const { router, locate } = streets;
  const actors = moveAgents(world), locations = new Map(), unmapped = new Set(session.unmapped);
  const bindings = [], parkPaths = new WeakMap();
  function endpoint(place, actor) {
    const key = JSON.stringify([place, actor]);
    if (!locations.has(key)) {
      const location = !unmapped.has(place) && locate(session.anchors?.[place] || place, actor);
      locations.set(key, location?.siteId && !location.offstage ? location : null);
    }
    return locations.get(key);
  }
  function parkWalk(place, leaving) {
    if (place?.inside || (!authored && place?.parkPath) || !Array.isArray(place?.at) || !Array.isArray(place.door)) return;
    const walk = streets.city.streetPaths.walk;
    const start = walk.nodeAt(leaving ? place.at : place.door);
    const end = walk.nodeAt(leaving ? place.door : place.at);
    if (!start || !end || start === end) return;
    if (!parkPaths.has(start)) parkPaths.set(start, walk.paths(start.at));
    const path = parkPaths.get(start).to(end.at);
    return path?.length && path.every(edge => edge.surface === "park-path") ? path : null;
  }
  function bind(record, field, legs, range, { before, after, reverse = false } = {}) {
    if (!legs?.length || !(range[1] > range[0])) return;
    const existing = record[field];
    if (existing && (!reverse || existing.reverse_via)) return;
    const parts = [{ legs, range }];
    const entry = range[0] > 0 && parkWalk(before, true);
    const exit = range[1] < 1 && parkWalk(after, false);
    if (entry) parts.unshift({ legs: entry, range: [0, range[0]] });
    if (exit) parts.push({ legs: exit, range: [range[1], 1] });
    bindings.push({
      parts, bind: declaration => {
        if (reverse) {
          if (record[field]?.via) record[field].reverse_via = declaration.via;
        } else record[field] = declaration;
      }
    });
  }
  function signedService(ride, trip) {
    const service = world.services?.[ride.line];
    return service && ["bus", "rail", "tram", "train"].includes(service.mode) && [trip.board, trip.alight].every(stop => {
      const pose = service.stops.find(s => s.id === stop.id)?.path[0];
      return pose && stop.ride.every((n, i) => Math.abs(n - pose[i + 1]) < .001);
    });
  }
  for (const [id, route] of Object.entries(world.routes || {})) {
    for (const [driver, body] of Object.entries(route.clearance || {})) {
      if (!body.body || body.blocked || body.access || body.exit) continue;
      const bays = session.parking?.[body.body];
      function parked(fromId, toId, rows) {
        const first = bays?.[session.anchors?.[fromId] || fromId], last = bays?.[session.anchors?.[toId] || toId];
        const from = endpoint(fromId, driver), to = endpoint(toId, driver);
        if (!rows || !first || !last || !from || !to) return;
        const trip = router(from.siteId, to.siteId, route.mode, { vehicleId: body.body, fromParking: first, toParking: last });
        if (!trip?.driveRange || (!nativeRoadRange(rows) && !sameCourse(rows, streetClearancePath(trip, !!from.door, !!to.door)))) return;
        return { ...privateApproaches(trip, from, to), from, to };
      }
      const outward = parked(route.from, route.to, body.path);
      if (!outward) continue;
      bind(body, "access", outward.access.legs, outward.access.range, { before: outward.from });
      bind(body, "exit", outward.exit.legs, outward.exit.range, { after: outward.to });
      const back = parked(route.to, route.from, body.reverse_path);
      if (back) {
        bind(body, "exit", back.access.legs, back.access.range, { before: back.from, reverse: true });
        bind(body, "access", back.exit.legs, back.exit.range, { after: back.to, reverse: true });
      }
    }
    const mode = route.mode?.trim().toLowerCase();
    if (route.walk || !["walk", "walking", "bus", "rail", "train", "tram"].includes(mode)) continue;
    const agents = [...(actors.get(id) || [""])];
    const from = endpoint(route.from, agents[0]), to = endpoint(route.to, agents[0]);
    if (!from || !to || from.siteId === to.siteId) continue;
    // One native declaration is shared by a party. A custom wildcard place
    // that resolves to different buildings cannot honestly share a door.
    if (!agents.every(agent => endpoint(route.from, agent)?.siteId === from.siteId &&
      endpoint(route.to, agent)?.siteId === to.siteId)) continue;
    const sharedTarget = (id, target) => Array.isArray(target.at) &&
      agents.every(actor => endpoint(id, actor).at?.every((v, k) => v === target.at[k])) && target;
    const before = !from.inside && sharedTarget(route.from, from);
    const after = !to.inside && sharedTarget(route.to, to);
    if (mode === "walk" || mode === "walking") {
      if (route.clearance || route.ride) continue;
      const path = router(from.siteId, to.siteId, "walk");
      if (path) bind(route, "walk", path.legs, [from.door ? indoorTripFraction : 0, to.door ? 1 - indoorTripFraction : 1], { before, after });
      else if (!authored) route.walk = { blocked: true };
      continue;
    }
    const ride = route.ride;
    if (!ride || ride.blocked) continue;
    const trip = router.transitJourney(world.services?.[ride.line]?.mode, from.siteId, to.siteId, ride);
    if (!trip || !signedService(ride, trip)) continue;
    if (ride.access_ticks > 0 && trip.access.length > 0) {
      const total = busFootDistance(from, trip.access, true);
      bind(ride, "access", trip.access.legs, [1 - trip.access.length / total, 1], { before });
    }
    if (ride.exit_ticks > 0 && trip.egress.length > 0) {
      const total = busFootDistance(to, trip.egress, false);
      bind(ride, "exit", trip.egress.legs, [0, trip.egress.length / total], { after });
    }
  }
  return bindings;
}
