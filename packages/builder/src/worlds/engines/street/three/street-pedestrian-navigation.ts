// @ts-nocheck
import { buildingLayout } from "../../../shared/layout/building-layout.ts";
import { pedestrianDiameter } from "../../../shared/layout/indoor-walk.ts";
import { extendWalk, indoorEdges, pedestrianGraph, platformWalk, reverseWalkingGates } from "../layout/indoor-navigation.ts";
import { buildingLocator } from "../../../shared/three/live-anchors.ts";
import { sceneKind, isBuildingSkin } from "@noopolis/model";
import { busFootDistance } from "../../../shared/layout/street-bus-walk.ts";
import { transitWaitingPlaces } from "../layout/street-platform-crowd.ts";
import { moveParties } from "../../../shared/layout/street-walk-routes.ts";

function participants(world) {
  const routes = new Map();
  for (const action of moveParties(world)) {
    if (!routes.has(action.route)) routes.set(action.route, new Map());
    const byDriver = routes.get(action.route);
    if (!byDriver.has(action.agent)) byDriver.set(action.agent, new Set());
    const riders = byDriver.get(action.agent);
    for (const id of [action.agent, ...(action.with || [])]) riders.add(id);
  }
  return routes;
}

// A departure rule is shared by an escort and its companions. Each actor
// keeps their own walk from their seat, including when the rule is shared.
function individualCourse(target, key, riders, course) {
  const original = target[key];
  let primary, signature;
  for (const id of riders) {
    const result = course(id, original?.via, original?.reverse_via);
    const binding = Array.isArray(result) ? { via: result } : result;
    if (!binding?.via?.length) continue;
    if (!primary) {
      target[key] = primary = binding;
      signature = JSON.stringify(binding);
    } else if (signature !== JSON.stringify(binding)) (primary.by_agent ??= {})[id] = binding;
  }
}

export function installPedestrianNavigation(project, world, session, getStreets) {
  const actors = participants(world);
  if (!actors.size) return false;
  const streets = getStreets(), kind = sceneKind(project);
  let locate = streets?.locate;
  if (!locate) {
    if (!isBuildingSkin(kind)) return false;
    locate = buildingLocator(buildingLayout(project), project);
  }
  const navigation = world.navigation || { nodes: [], links: [] };
  const streetScale = streets?.city.residentScale ?? 1;
  const graph = pedestrianGraph(navigation, streetScale);
  const waiting = streets && transitWaitingPlaces(world, streets.router);
  const unmapped = new Set(session.unmapped);
  const cached = new Map(), resting = Object.create(null);
  function place(key, id) {
    if (unmapped.has(key)) return;
    if (!cached.has(key)) cached.set(key, new Map());
    const people = cached.get(key);
    if (!people.has(id)) people.set(id, locate(session.anchors?.[key] || key, id));
    return people.get(id);
  }
  function standingNode(key, id) {
    const point = place(key, id);
    if ((point?.inside || point?.parkPath) && Array.isArray(point.at)) return graph.index(point.at, point.interiorScale);
  }
  for (const [id, byDriver] of actors) {
    const route = world.routes[id];
    if (!route) continue;
    const riders = new Set([...byDriver.values()].flatMap(group => [...group]));
    if (route.clearance) {
      for (const [driver, c] of Object.entries(route.clearance)) {
        const party = byDriver.get(driver);
        if (!c.body || !party) continue;
        if (c.access) individualCourse(c, "access", party, (id, via, back) => ({
          via: extendWalk(graph, via, indoorEdges(place(route.from, id)), []),
          ...(back && { reverse_via: extendWalk(graph, back, [], indoorEdges(undefined, place(route.from, id))) }),
        }));
        if (c.exit) individualCourse(c, "exit", party, (id, via, back) => ({
          via: extendWalk(graph, via, [], indoorEdges(undefined, place(route.to, id))),
          ...(back && { reverse_via: extendWalk(graph, back, indoorEdges(place(route.to, id)), []) }),
        }));
      }
    } else if (route.ride?.line && streets) {
      const ride = route.ride, mode = world.services[ride.line].mode;
      for (const entering of [true, false]) {
        const field = entering ? "access" : "exit";
        if (!ride[field]) continue;
        individualCourse(ride, field, riders, (id, via) => {
          const from = place(route.from, id), to = place(route.to, id);
          const line = streets.router.transitJourney(mode, from?.siteId, to?.siteId, ride);
          if (!line) return via;
          const anchor = entering ? from : to;
          const course = extendWalk(graph, via, entering ? indoorEdges(from) : [], entering ? [] : indoorEdges(undefined, to));
          const both = route.direction === "bidirectional";
          if (!entering && !both) return course;
          const slot = waiting(mode, entering ? line.board : line.alight, id);
          const platform = platformWalk(graph, course, slot, busFootDistance(anchor, entering ? line.access : line.egress, entering), entering);
          if (!both) return platform;
          // Every boarding starts at its own bay. Every alighting starts at the vehicle door.
          return { via: entering ? platform : course, reverse_via: reverseWalkingGates(entering ? course : platform) };
        });
      }
    } else if (!route.ride && !route.walk?.blocked && ["walk", "walking"].includes(route.mode?.toLowerCase() || "walk")) {
      individualCourse(route, "walk", riders, (id, via) => {
        const from = place(route.from, id), to = place(route.to, id);
        if (from?.inside && from.inside.id === to?.inside?.id) return graph.gates(indoorEdges(from, to), 0, 1);
        return extendWalk(graph, via, indoorEdges(from), indoorEdges(undefined, to));
      });
    }
    // A timed ride without spatial gates can still end at a real, occupied desk.
    if (!route.walk && !route.ride) for (const [driver, party] of byDriver) {
      if (route.clearance?.[driver]) continue;
      for (const actor of party) {
        const node = standingNode(route.to, actor);
        if (node !== undefined) (resting[actor] ??= Object.create(null))[route.to] = node;
      }
    }
  }
  if (!navigation.links.length) return false;
  navigation.foot_spacing = pedestrianDiameter * streetScale;
  const starts = {};
  for (const [id, origin] of Object.entries(world.presence || {})) {
    const node = standingNode(origin, id);
    if (node !== undefined) starts[id] = node;
  }
  if (Object.keys(starts).length) navigation.foot_starts = starts;
  if (Object.keys(resting).length) navigation.foot_places = resting;
  graph.finish();
  world.navigation = navigation;
  return true;
}
