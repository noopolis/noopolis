import {
  buildingLayout, pedestrianDiameter, buildingLocator, busFootDistance, moveParties,
} from "../../../shared/layout/index.ts";
import { extendWalk, indoorEdges, pedestrianGraph, platformWalk, reverseWalkingGates } from "./indoor-navigation.ts";
import type { GateMark, ParkingSlot, WalkAnchor, WalkLeg, WalkNavigation } from "./indoor-navigation.ts";
import type { Located, BusPlace, BindRecord, WalkSession, WalkWorld } from "../../../shared/layout/index.ts";
import { sceneLayout, isBuildingSkin, tickMinutes } from "@noopolis/model";
import type { Society } from "@noopolis/model";
import { bindLiftRoute } from "./street-lift-service.ts";
import type { LiftServiceWorld } from "./street-lift-service.ts";
import { transitWaitingPlaces } from "./street-platform-crowd.ts";
import type { CrowdRouter, WaitingPlaceFinder } from "./street-platform-crowd.ts";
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
  places?: Record<string, { at?: number | undefined }>;
  presence?: Record<string, string>;
  actors?: Record<string, { policy?: string | undefined; goals?: readonly { at?: string | undefined }[] | undefined }>;
  cohorts?: Record<string, unknown>;
}
export interface PedestrianStreets {
  city: { residentScale?: number; buildings?: ReadonlyMap<string, { stay?: number[] | undefined }> | undefined };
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
// When `sharedBase` is provided (e.g. for cohort-enabled worlds), the default `via`
// stays on the public street/waiting-bay path so cohorts never route through private interiors.
function individualCourse(
  target: BindRecord,
  key: "walk" | "access" | "exit",
  riders: Iterable<string>,
  course: Course,
  sharedBase?: Binding,
): void {
  const original = target[key];
  let primary: Binding | undefined, signature: string | undefined;
  if (sharedBase?.via?.length) {
    target[key] = primary = sharedBase;
    signature = JSON.stringify(sharedBase);
  }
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

function publicBaseOf(original: BindRecord[keyof BindRecord]): Binding | undefined {
  const via = gatesOf(original?.via);
  if (!via?.length) return undefined;
  const rev = gatesOf(original?.reverse_via);
  return { via, ...(rev?.length ? { reverse_via: rev } : {}) };
}

export function installPedestrianNavigation(project: Society, world: PedestrianWorld, session: WalkSession,
  getStreets: () => PedestrianStreets | null | undefined, legacy = false): boolean {
  const actors = participants(world);
  const goalActors = Object.entries(world.actors ?? {});
  const steered = !legacy && goalActors.some(([, actor]) => actor.policy === "agent");
  if (!actors.size && !goalActors.length) return false;
  const streets = getStreets(), kind = sceneLayout(project);
  let locate: PedestrianLocate | undefined = streets?.locate;
  if (!locate) {
    if (!isBuildingSkin(kind)) return false;
    locate = buildingLocator(buildingLayout(project), project);
  }
  const navigation: PedestrianNavigation = world.navigation || { nodes: [], links: [] };
  const streetScale = streets?.city.residentScale ?? 1;
  const graph = pedestrianGraph(navigation, streetScale);
  const keepPublic = Boolean(project.population || (world.cohorts && Object.keys(world.cohorts).length));
  const waiting = streets && transitWaitingPlaces(world, streets.router, keepPublic);
  const unmapped = new Set(session.unmapped);
  const cached = new Map<string, Map<string, PedestrianSpot | undefined>>(), resting: Record<string, Record<string, number>> = Object.create(null);
  const tickSeconds = world.clock ? tickMinutes(world.clock) * 60 : 5;
  const lobbySlots = new Map<string, number>();
  const outdoorSlots = new Map<string, number>();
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
  function connectIndoorSpot(key: string, id: string): number | undefined {
    const point = place(key, id);
    const streetNode = world.places?.[key]?.at;
    if (point && (point.inside || point.parkPath) && Array.isArray(point.at)) {
      const legs = indoorEdges(undefined, point);
      // Reserve each stair segment in both directions so a follower need not wait for the entire shaft.
      if (steered) for (const leg of legs) if (leg.single?.startsWith("walk/stairs/")) {
        leg.single += "/" + [graph.index(leg.from, leg.fromScale), graph.index(leg.to, leg.toScale)].sort().join("-");
      }
      if (legs.length) {
        const doorNode = graph.index(legs[0]!.from, legs[0]!.fromScale);
        if (typeof streetNode === "number" && streetNode !== doorNode) {
          const section = `walk/entry/${key}`;
          const hasEdge = navigation.links.some(([a, b]) => a === streetNode && b === doorNode);
          if (!hasEdge) navigation.links.push([streetNode, doorNode, section], [doorNode, streetNode, section]);
        }
        graph.gates(legs, 0, 1);
        return graph.index(point.at, point.interiorScale);
      }
    }
    // Outdoor parks or offstage venues without an indoor plan still need distinct per-visitor resting
    // spots off the shared street entrance node so named visitors never block each other or cohorts.
    if (typeof streetNode !== "number") return;
    const base = navigation.nodes[streetNode];
    if (!base) return;
    const stay = streets?.city.buildings?.get(session.anchors?.[key] || key)?.stay;
    const center = Array.isArray(stay) && stay.length >= 3 ? stay : base;
    const slot = outdoorSlots.get(key) ?? 0;
    outdoorSlots.set(key, slot + 1);
    const pitch = 1.4 * streetScale;
    const dx = center[0]! - base[0]!, dz = center[2]! - base[2]!;
    const dist = Math.hypot(dx, dz);
    const fx = dist > 1e-3 ? dx / dist : 1, fz = dist > 1e-3 ? dz / dist : 0;
    const px = -fz, pz = fx;
    const y = center[1] ?? base[1] ?? 0;
    const row = Math.floor(slot / 2), side = slot % 2 === 0 ? 1 : -1;
    const section = `walk/entry/${key}`;
    const addLink = (from: number, to: number): void => {
      if (from !== to && !navigation.links.some(([a, b]) => a === from && b === to)) {
        navigation.links.push([from, to, section], [to, from, section]);
      }
    };
    let prevHub = streetNode;
    for (let r = 0; r <= row; r++) {
      const hubNode = graph.index([center[0]! + fx * r * pitch, y, center[2]! + fz * r * pitch]);
      addLink(prevHub, hubNode);
      prevHub = hubNode;
    }
    const spotNode = graph.index([
      center[0]! + fx * row * pitch + px * side * pitch,
      y,
      center[2]! + fz * row * pitch + pz * side * pitch,
    ]);
    addLink(prevHub, spotNode);
    return spotNode;
  }
  for (const [id, byDriver] of actors) {
    const route = world.routes?.[id];
    if (!route) continue;
    const riders = new Set([...byDriver.values()].flatMap(group => [...group]));
    // A linked household departs on one member's route, so that route must carry every member's lobby lane.
    for (const group of Object.values(world.groups ?? {})) {
      if (!group.members.some((member) => riders.has(member))) continue;
      for (const member of group.members) if (world.presence?.[member] === route.from) riders.add(member);
    }
    if (route.clearance) {
      for (const [driver, c] of Object.entries(route.clearance)) {
        const party = byDriver.get(driver);
        if (!c.body || !party) continue;
        if (c.access) individualCourse(c, "access", party, (id, via, back) => ({
          via: extendWalk(graph, via, indoorEdges(place(route.from, id)), []),
          ...(back && { reverse_via: extendWalk(graph, back, [], indoorEdges(undefined, place(route.from, id))) }),
        }), keepPublic ? publicBaseOf(c.access) : undefined);
        if (c.exit) individualCourse(c, "exit", party, (id, via, back) => ({
          via: extendWalk(graph, via, [], indoorEdges(undefined, place(route.to, id))),
          ...(back && { reverse_via: extendWalk(graph, back, indoorEdges(place(route.to, id)), []) }),
        }), keepPublic ? publicBaseOf(c.exit) : undefined);
      }
    } else if (route.ride?.line && streets) {
      const ride = route.ride, line = route.ride.line, mode = world.services?.[line]?.mode;
      for (const entering of [true, false]) {
        const field = entering ? "access" : "exit";
        if (!ride[field]) continue;
        // On crowd-enabled worlds, keep the shared ride.access off the vehicle door node by routing
        // public boarders to an off-aisle waiting bay while keeping ride.exit starting at the door.
        let sharedRideBase: Binding | undefined;
        if (keepPublic) {
          const base = publicBaseOf(ride[field]);
          if (base) {
            const sampleFrom = place(route.from, ""), sampleTo = place(route.to, "");
            const sampleTrip = streets.router.transitJourney(mode, sampleFrom?.siteId, sampleTo?.siteId, ride);
            const both = route.direction === "bidirectional";
            if (sampleTrip && (entering || both)) {
              const publicSlot = waiting?.(mode === "bus" ? "bus" : "rail", entering ? sampleTrip.board : sampleTrip.alight, "__public__");
              const anchor = entering ? sampleFrom : sampleTo;
              const foot = busFootDistance(anchor ?? { at: [0, 0, 0] }, entering ? sampleTrip.access : sampleTrip.egress, entering);
              const platform = platformWalk(graph, base.via, waitingWalk(publicSlot), foot, entering);
              sharedRideBase = both
                ? { via: entering ? platform : base.via, reverse_via: reverseWalkingGates(entering ? base.via : platform) }
                : { via: entering ? platform : base.via };
            } else {
              sharedRideBase = base;
            }
          }
        }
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
        }, sharedRideBase);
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
        }, keepPublic ? publicBaseOf(route.walk) : undefined);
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
  // Named Simfile 0.2 goal actors walk inside buildings to their personal desks/beds instead of
  // resting on the shared public street doorway node (which would block arriving population cohorts).
  for (const [actorId, actor] of goalActors) {
    const placeIds = new Set<string>();
    const startPlace = world.presence?.[actorId];
    if (startPlace) placeIds.add(startPlace);
    for (const goal of actor.goals ?? []) if (goal.at) placeIds.add(goal.at);
    if (steered && actor.policy === "agent") for (const key of Object.keys(world.places ?? {})) placeIds.add(key);
    for (const placeId of placeIds) {
      const node = connectIndoorSpot(placeId, actorId);
      if (node !== undefined) (resting[actorId] ??= Object.create(null))[placeId] = node;
    }
  }
  if (!navigation.links.length) return false;
  navigation.foot_spacing = pedestrianDiameter * streetScale;
  const starts: Record<string, number> = {};
  for (const [id, origin] of Object.entries(world.presence || {})) {
    const node = resting[id]?.[origin] ?? standingNode(origin, id);
    if (node !== undefined) starts[id] = node;
  }
  if (Object.keys(starts).length) navigation.foot_starts = starts;
  if (Object.keys(resting).length) navigation.foot_places = resting;
  graph.finish();
  world.navigation = navigation;
  return true;
}
