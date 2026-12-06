import { buildingLayout } from "../../../shared/layout/building-layout.ts";
import { pedestrianDiameter } from "../../../shared/layout/indoor-walk.ts";
import { extendWalk, indoorEdges, pedestrianGraph, platformWalk, reverseWalkingGates } from "./indoor-navigation.ts";
import type { GateMark, ParkingSlot, WalkAnchor, WalkLeg, WalkNavigation } from "./indoor-navigation.ts";
import { buildingLocator } from "../../../shared/layout/live-anchors.ts";
import type { Located } from "../../../shared/layout/live-anchor-types.ts";
import { sceneLayout, isBuildingSkin, tickMinutes } from "@noopolis/model";
import type { Society } from "@noopolis/model";
import { bindLiftRoute } from "./street-lift-service.ts";
import type { LiftServiceWorld } from "./street-lift-service.ts";
import { busFootDistance } from "../../../shared/layout/street-bus-walk.ts";
import type { BusPlace } from "../../../shared/layout/street-bus-walk.ts";
import { transitWaitingPlaces } from "./street-platform-crowd.ts";
import type { CrowdRouter, WaitingPlaceFinder } from "./street-platform-crowd.ts";
import { moveParties } from "../../../shared/layout/street-walk-routes.ts";
import type { BindRecord, WalkSession, WalkWorld } from "../../../shared/layout/street-walk-routes.ts";
import type { StreetRoute } from "./street-router-types.ts";

// Where a key puts an agent, as far as walking to it is concerned.
export type PedestrianSpot = WalkAnchor & BusPlace & { siteId?: string; interiorScale?: number };
export type PedestrianLocate = Located;

interface PedestrianNavigation extends WalkNavigation {
  foot_spacing?: number;
  foot_starts?: Record<string, number>;
  foot_places?: Record<string, Record<string, number>>;
}
// The world file the navigation is written into.
export interface PedestrianWorld extends WalkWorld {
  clock?: { sim_per_tick?: string };
  bodies?: LiftServiceWorld["bodies"];
  navigation?: PedestrianNavigation;
  presence?: Record<string, string>;
}
export interface PedestrianStreets {
  city: { residentScale?: number };
  router: StreetRoute & CrowdRouter;
  locate: PedestrianLocate;
}

// The gates a walker passes through, and the same gates for the way back or for one companion.
type Binding = { via: GateMark[]; reverse_via?: GateMark[]; by_agent?: Record<string, Binding> };
type Course = (id: string, via: GateMark[] | undefined, back: GateMark[] | undefined) => GateMark[] | Binding | undefined;

// The walk to a waiting place, when the world file recorded one.
function waitingWalk(slot: ReturnType<WaitingPlaceFinder>): ParkingSlot | undefined {
  if (!slot) return undefined;
  const { distance, path } = slot;
  const legs: unknown = path && typeof path === "object" && "legs" in path ? path.legs : undefined;
  return {
    ...(typeof distance === "number" && { distance }),
    ...(Array.isArray(legs) && { path: { legs: legs as WalkLeg[] } }),
  };
}

const gatesOf = (value: unknown): GateMark[] | undefined => Array.isArray(value) ? value : undefined;

function participants(world: WalkWorld): Map<string, Map<string, Set<string>>> {
  const routes = new Map<string, Map<string, Set<string>>>();
  for (const action of moveParties(world)) {
    let byDriver = routes.get(action.route);
    if (!byDriver) routes.set(action.route, byDriver = new Map());
    let riders = byDriver.get(action.agent);
    if (!riders) byDriver.set(action.agent, riders = new Set());
    for (const id of [action.agent, ...(action.with || [])]) riders.add(id);
  }
  return routes;
}

// A departure rule is shared by an escort and its companions. Each actor
// keeps their own walk from their seat, including when the rule is shared.
function individualCourse(target: BindRecord, key: "walk" | "access" | "exit", riders: Iterable<string>, course: Course): void {
  const original = target[key];
  let primary: Binding | undefined, signature: string | undefined;
  for (const id of riders) {
    const result = course(id, gatesOf(original?.via), gatesOf(original?.reverse_via));
    const binding = Array.isArray(result) ? { via: result } : result;
    if (!binding?.via?.length) continue;
    if (!primary) {
      target[key] = primary = binding;
      signature = JSON.stringify(binding);
    } else if (signature !== JSON.stringify(binding)) (primary.by_agent ??= {})[id] = binding;
  }
}

export function installPedestrianNavigation(project: Society, world: PedestrianWorld, session: WalkSession,
  getStreets: () => PedestrianStreets | null | undefined): boolean {
  const actors = participants(world);
  if (!actors.size) return false;
  const streets = getStreets(), kind = sceneLayout(project);
  let locate: PedestrianLocate | undefined = streets?.locate;
  if (!locate) {
    if (!isBuildingSkin(kind)) return false;
    locate = buildingLocator(buildingLayout(project), project);
  }
  const navigation: PedestrianNavigation = world.navigation || { nodes: [], links: [] };
  const streetScale = streets?.city.residentScale ?? 1;
  const graph = pedestrianGraph(navigation, streetScale);
  const waiting = streets && transitWaitingPlaces(world, streets.router);
  const unmapped = new Set(session.unmapped);
  const cached = new Map<string, Map<string, PedestrianSpot | undefined>>(), resting: Record<string, Record<string, number>> = Object.create(null);
  const tickSeconds = world.clock ? tickMinutes(world.clock) * 60 : 5;
  const lobbySlots = new Map<string, number>();
  function place(key: string, id: string): PedestrianSpot | undefined {
    if (unmapped.has(key)) return;
    let people = cached.get(key);
    if (!people) cached.set(key, people = new Map());
    // Street and building locators return a place with its door and indoor router, or an offstage marker.
    if (!people.has(id)) people.set(id, locate?.(session.anchors?.[key] || key, id) as PedestrianSpot | undefined);
    return people.get(id);
  }
  function standingNode(key: string, id: string): number | undefined {
    const point = place(key, id);
    if ((point?.inside || point?.parkPath) && Array.isArray(point.at)) return graph.index(point.at, point.interiorScale);
  }
  for (const [id, byDriver] of actors) {
    const route = world.routes?.[id];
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
      const ride = route.ride, line = route.ride.line, mode = world.services?.[line]?.mode;
      for (const entering of [true, false]) {
        const field = entering ? "access" : "exit";
        if (!ride[field]) continue;
        individualCourse(ride, field, riders, (id, via) => {
          const from = place(route.from, id), to = place(route.to, id);
          const trip = streets.router.transitJourney(mode, from?.siteId, to?.siteId, ride);
          if (!trip) return via;
          const anchor = entering ? from : to;
          const course = extendWalk(graph, via, entering ? indoorEdges(from) : [], entering ? [] : indoorEdges(undefined, to));
          const both = route.direction === "bidirectional";
          if (!entering && !both) return course;
          const slot = waiting?.(mode === "bus" ? "bus" : "rail", entering ? trip.board : trip.alight, id);
          const foot = busFootDistance(anchor ?? { at: [0, 0, 0] }, entering ? trip.access : trip.egress, entering);
          const platform = platformWalk(graph, course, waitingWalk(slot), foot, entering);
          if (!both) return platform;
          // Every boarding starts at its own bay. Every alighting starts at the vehicle door.
          return { via: entering ? platform : course, reverse_via: reverseWalkingGates(entering ? course : platform) };
        });
      }
    } else if (!route.ride && !route.walk?.blocked && ["walk", "walking"].includes(route.mode?.toLowerCase() || "walk")) {
      const boundLift = bindLiftRoute({
        world, navigation, graph, route, riders, place, tickSeconds, streetScale, lobbySlots,
      });
      if (!boundLift) {
        individualCourse(route, "walk", riders, (id, via) => {
          const from = place(route.from, id), to = place(route.to, id);
          if (from?.inside && from.inside.id === to?.inside?.id) return graph.gates(indoorEdges(from, to), 0, 1);
          return extendWalk(graph, via, indoorEdges(from), indoorEdges(undefined, to));
        });
      }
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
  const starts: Record<string, number> = {};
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
