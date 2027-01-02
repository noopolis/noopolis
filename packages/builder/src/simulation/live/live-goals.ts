// Compiles named residents' daily schedules into Simfile 0.2 actors, goals, policies and a route
// planner instrument when a society runs real transit lines, so residents dynamically choose between
// walking, cycling and riding/transferring across the real network instead of following fixed scripts.
import {
  DEFAULT_STREET_LEAD_MINUTES, DEFAULT_STREET_TICK, ownChoice, personModePreferences, physicalTravelTicks,
  tickMinutes, tripPlace, tripSites, worldUnitsPerMeter,
  type Person, type SimActor, type SimPolicy, type Society, type Trip,
} from "@noopolis/model";
import { ferryPiers, walkReach } from "../../worlds/contract/index.ts";
import { digestText } from "./branch-trace.ts";
import { installGroupRestGuards } from "./live-group-guards.ts";
import { resolveNamedTravelGroups } from "./live-groups.ts";
import type { LiveWorld } from "./live-routines.ts";
import type { LiveStreets, LiveStreetsReader } from "./live-streets.ts";
import type { SessionSettings } from "./live-types.ts";

const DEFAULT_FOOT_DIAMETER = 0.65;
const round3 = (value: number): number => Math.round(value * 1000) / 1000;

const minutesOf = (time: string): number => {
  const [h = 0, m = 0] = time.split(":").map(Number);
  return h * 60 + m;
};

const formatClock = (minutes: number): string => {
  const wrapped = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return String(Math.floor(wrapped / 60)).padStart(2, "0") + ":" + String(wrapped % 60).padStart(2, "0");
};

interface PlannedTrip extends Trip { from: string; to: string }

export function orderedTrips(person: Person, sites: ReturnType<typeof tripSites>, clockStart: number): PlannedTrip[] {
  const afterStart = (time: string) => (minutesOf(time) - clockStart + 1440) % 1440;
  const out: PlannedTrip[] = [];
  for (const trip of [...(person.trips ?? [])].sort((a, b) => afterStart(a.departure) - afterStart(b.departure))) {
    const from = tripPlace(trip.from, person, sites);
    const to = tripPlace(trip.to, person, sites);
    if (from && to && from !== to) out.push({ ...trip, from, to });
  }
  return out;
}

/**
 * Prepares places, presence, clock and `local_minute` for a society whose residents will be compiled
 * as Simfile 0.2 goal actors (instead of scripted `addRoutines` rules/routes).
 */
export function prepareGoalWorld(
  project: Society,
  world: LiveWorld,
): { startMinute: number; ticks: number } {
  const places: NonNullable<LiveWorld["places"]> = {};
  const presence: Record<string, string> = {};
  const sites = tripSites(project);
  const byPlace = new Map(sites.map((site) => [site.id, site]));
  const definition = (id: string) => {
    const site = byPlace.get(id);
    return { label: site?.name || project.name, ...(site && "kind" in site && site.kind === "park" ? { kind: "square" } : {}) };
  };
  const people = [...project.people].sort((a, b) => a.id.localeCompare(b.id));
  const clockStart = project.liveSession?.startMinute ?? world.variables?.local_minute?.initial ?? 0;
  let earliest = 1440;
  let hasTrips = false;

  for (const person of people) {
    const trips = orderedTrips(person, sites, clockStart);
    if (trips.length) {
      hasTrips = true;
      earliest = Math.min(earliest, minutesOf(trips[0]!.departure));
    }
    const start = trips[0]?.from || person.teamIds[0] || project.rootGroupId || project.id;
    presence[person.id] = start;
    places[start] = definition(start);
    for (const trip of trips) {
      places[trip.from] ??= definition(trip.from);
      places[trip.to] ??= definition(trip.to);
    }
  }
  if (hasTrips && !project.worldFiles?.Simfile) world.clock.sim_per_tick ??= DEFAULT_STREET_TICK;
  const step = tickMinutes(world.clock);
  const startMinute = project.liveSession?.startMinute ?? world.variables?.local_minute?.initial
    ?? (hasTrips ? Math.max(0, earliest - Math.max(DEFAULT_STREET_LEAD_MINUTES, step * 2)) : 0);
  if (hasTrips && !world.variables?.local_minute && !world.generators?.commute_clock) {
    world.variables ??= {};
    world.generators ??= {};
    world.variables.local_minute = { scope: "global", initial: startMinute, range: "0..1440" };
    world.generators.commute_clock = { kind: "deterministic", variable: "local_minute", set_eq: "mod(" + startMinute + " + t / 60, 1440)" };
  }
  Object.assign(world, { places, presence, routes: world.routes ?? {} });
  return { startMinute, ticks: Math.max(30, Math.ceil(1440 / step)) };
}

export function bindAllPlaceWalkNodes(world: LiveWorld, session: SessionSettings, streets: LiveStreets | undefined, legacy = false): void {
  const nav = world.navigation;
  const nodes = nav && Array.isArray(nav.nodes) ? (nav.nodes as number[][]) : undefined;
  const links = nav?.links;
  if (!nodes?.length || !links?.length || !streets) return;
  const component = walkReach(nodes, links, ferryPiers(world.services), { indoors: legacy });
  if (!component.length) return;
  const used = new Set<number>();
  const entrances = new Map<string, number>();
  for (const place of Object.values(world.places ?? {})) {
    if (typeof place.at === "number") used.add(place.at);
  }
  for (const [placeId, place] of Object.entries(world.places ?? {})) {
    if (place.at !== undefined) continue;
    const anchor = session.anchors?.[placeId] || placeId;
    const located = streets.locate(anchor, "");
    const building = streets.city.buildings?.get(anchor);
    const target = located.door ?? located.at ?? building?.entrance ?? building?.stay ?? building?.anchor;
    if (!Array.isArray(target) || target.length < 3) continue;
    const [tx = 0, ty = 0, tz = 0] = target;
    // Flats at the same entrance share one sidewalk exit. A stop may have snapped to
    // a node beside that door from another street, so proximity alone is insufficient.
    // A save from before inputs were kept gave each flat its own exit.
    const door = !legacy && located.siteId && Array.isArray(located.door) ? JSON.stringify([located.siteId, tx, ty, tz]) : undefined;
    const shared = door === undefined ? undefined : entrances.get(door);
    if (shared !== undefined) {
      place.at = shared;
      continue;
    }
    let bestNode: number | undefined, bestDist = Infinity;
    for (const nodeIdx of component) {
      if (used.has(nodeIdx)) continue;
      const pose = nodes[nodeIdx];
      if (!pose) continue;
      const dx = (pose[0] ?? 0) - tx, dy = (pose[1] ?? 0) - ty, dz = (pose[2] ?? 0) - tz;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < bestDist) { bestDist = d2; bestNode = nodeIdx; }
    }
    if (bestNode !== undefined) {
      place.at = bestNode;
      used.add(bestNode);
      if (door !== undefined) entrances.set(door, bestNode);
    }
  }
}

function worldModes(world: LiveWorld): string[] {
  const modes = new Set<string>(["walk"]);
  for (const service of Object.values(world.services ?? {})) {
    if (typeof service.mode === "string" && service.mode) modes.add(service.mode.toLowerCase());
  }
  for (const route of Object.values(world.routes ?? {})) {
    if (typeof route.mode === "string" && route.mode) modes.add(route.mode.toLowerCase());
  }
  return [...modes].sort();
}

/** A destination above the street floor is climbed (stairs or a lift), so it is a scripted visit. */
export function climbsIndoors(getStreets: LiveStreetsReader, place: string, actor: string): boolean {
  const spot = getStreets()?.locate(place, actor) as { inside?: { floor?: number } } | undefined;
  return (spot?.inside?.floor ?? 0) > 0;
}

/**
 * Whether a trip is a walk up into another building, which the session scripts as a climb instead of a planner
 * goal. A bus or bike home to an upstairs flat, or a walk home to one, stays a street trip for the planner.
 */
export function scriptedClimb(getStreets: LiveStreetsReader, person: Person, trip: Trip, to: string): boolean {
  const mode = String(trip.mode ?? "walk").trim().toLowerCase();
  return (mode === "walk" || mode === "walking") && !person.teamIds.includes(to) && climbsIndoors(getStreets, to, person.id);
}

/**
 * Installs Simfile 0.2 `actors`, `policies`, `access`, `instruments.planner` and `movement.walk_speed`
 * for all named residents in `project`, letting the route planner choose walk, bike or transit with transfers.
 */
export function installResidentGoals(
  project: Society,
  world: LiveWorld,
  session: SessionSettings,
  getStreets: LiveStreetsReader,
  /** Each person's trips before the rulebook reshaped their day. A resident's opening wake is read from these, so a
   *  rule that changes a day later on (a What if arm's rule from its moment) leaves the opening the same. */
  unruled?: ReadonlyMap<string, readonly Trip[] | undefined>,
  legacy = false,
): boolean {
  if (!project.people.length) return false;
  const streets = getStreets();
  const streetScale = streets?.city.residentScale ?? 1;
  const speedScale = worldUnitsPerMeter(streetScale);
  const stepSeconds = tickMinutes(world.clock) * 60;

  bindAllPlaceWalkNodes(world, session, streets, legacy || !ownChoice(project));
  if (world.navigation?.links?.length) {
    world.navigation.foot_spacing ??= DEFAULT_FOOT_DIAMETER * streetScale;
    world.navigation.foot_detail ??= "adaptive";
  }

  world.movement = { ...world.movement, walk_speed: Math.min(3, Math.max(0.3, round3(1.34 * speedScale))) };
  const plannerId = "planner";
  world.instruments = {
    [plannerId]: { kind: "route_planner", latency: "5m", refresh: "30m" },
    ...world.instruments,
  };
  world.access = {
    ...world.access,
    "resident-planner": {
      senses: ["sense:agenda", "sense:here", `sense:instrument/${plannerId}`],
      affordances: ["affordance:go"],
    },
  };
  world.policies ??= {};
  world.actors ??= {};
  world.routes ??= {};

  const sites = tripSites(project);
  const people = [...project.people].sort((a, b) => a.id.localeCompare(b.id));
  const bikeRouteKeys = new Map<string, string>();
  let bikeSeq = 0;

  // First pass: emit compact bicycle routes for residents whose preferences allow cycling.
  const ensureBikeRoute = (from: string, to: string, actorId: string): void => {
    if (!streets) return;
    const key = from < to ? `${from}|${to}` : `${to}|${from}`;
    if (bikeRouteKeys.has(key)) return;
    const a = streets.locate(from, actorId), b = streets.locate(to, actorId);
    if (!a?.siteId || !b?.siteId || a.offstage || b.offstage) return;
    const routed = streets.router(a.siteId, b.siteId, "bicycle");
    if (!routed?.length || !Number.isFinite(routed.length)) return;
    const ticks = physicalTravelTicks(routed.length, "bicycle", stepSeconds, streetScale);
    const id = `bike-${++bikeSeq}`;
    bikeRouteKeys.set(key, id);
    world.routes![id] = { from, to, mode: "bicycle", direction: "bidirectional", travel_ticks: ticks };
  };

  for (const person of people) {
    const rawPrefs = personModePreferences(person, ["walk", "bicycle", "car", "bus", "tram", "subway", "train", "ferry"]);
    if ((rawPrefs.bicycle ?? 0) <= 0) continue;
    for (const trip of orderedTrips(person, sites, session.startMinute)) {
      ensureBikeRoute(trip.from, trip.to, person.id);
    }
  }

  const available = worldModes(world);
  const policyIdByKey = new Map<string, string>();
  const registerPolicy = (spec: SimPolicy): string => {
    const key = JSON.stringify(spec);
    const existing = policyIdByKey.get(key);
    if (existing) return existing;
    let id = "resident-transit";
    for (let i = 2; Object.hasOwn(world.policies!, id); i++) id = `resident-transit-${i}`;
    world.policies![id] = spec;
    policyIdByKey.set(key, id);
    return id;
  };

  const startMinute = session.startMinute;
  const plannedByPerson = new Map(people.map((person) => [person.id, orderedTrips(person, sites, startMinute)]));
  const namedGroups = resolveNamedTravelGroups(project, plannedByPerson, startMinute, speedScale);
  const groupWakeMin = new Map<string, number>();
  // A resident's wake slot follows from their id alone, so adding or dropping someone moves no one else's wake.
  const wakeSlot = (id: string): number => Number.parseInt(digestText(id).slice(0, 8), 16);
  const legs = (person: Person, planned: readonly PlannedTrip[], aligned?: ReadonlyMap<number, { departure: string; mode: string; party: string }>): PlannedTrip[] => {
    // A walk up into another building is scripted, not planned; the trip after it still starts up there.
    const rawTrips = planned.filter((trip) => !scriptedClimb(getStreets, person, trip, trip.to));
    const startsAt = rawTrips.map((trip) => { const i = planned.indexOf(trip); return i > 0 ? planned[i - 1]?.to : world.presence?.[person.id]; });
    const stamped = aligned
      ? rawTrips.map((trip, i) => {
        const override = aligned.get(i);
        return override ? { ...trip, departure: override.departure, mode: override.mode, party: override.party } : trip;
      })
      : rawTrips;
    // A trip that starts where it ends never leaves. Dropping it keeps a one-stop day from waking at tick 0.
    return stamped.filter((trip, i) => trip.to !== startsAt[i]);
  };
  const openingAfter = (trips: readonly PlannedTrip[]): number => {
    const firstDep = (minutesOf(trips[0]!.departure) - startMinute + 1440) % 1440;
    return Math.max(1, Math.min(firstDep, Math.max(1, firstDep - 15)));
  };
  for (const person of people) {
    const trips = legs(person, plannedByPerson.get(person.id) ?? [], namedGroups.alignedTrips.get(person.id));
    const before = unruled?.get(person.id);
    const ruled = before !== undefined && JSON.stringify(before) !== JSON.stringify(person.trips);
    const opening = ruled ? legs(person, orderedTrips({ ...person, trips: [...before] }, sites, startMinute)) : trips;
    if (!trips.length && !opening.length) continue;
    const modes = personModePreferences(person, available);
    const policyId = registerPolicy({
      kind: "goal_seeker",
      estimate: "planner",
      planner: plannerId,
      margin: "4m",
      learn: 0.5,
      modes,
      replan: true,
    });

    const home = world.presence?.[person.id];
    const firstNotBefore = trips.length ? openingAfter(trips) : undefined;
    const openNotBefore = opening.length ? openingAfter(opening) : firstNotBefore ?? 1;
    const canStagger = Boolean(home && opening[0] && opening[0].to !== home);
    const goals: Record<string, unknown>[] = [];
    if (canStagger && home) {
      // Stagger each resident's initial planner wake across opening minutes (matching cohort wake gates)
      // while `stay` preserves the exact opening minute of the first trip.
      const groupId = namedGroups.groupByActor.get(person.id);
      let wakeMin = groupId ? groupWakeMin.get(groupId) : undefined;
      if (wakeMin === undefined) {
        const cap = Math.min(55, Math.max(1, openNotBefore - 1));
        wakeMin = openNotBefore <= 1 ? 1 : 1 + (wakeSlot(person.id) % cap);
        if (groupId) groupWakeMin.set(groupId, wakeMin);
      } else {
        wakeMin = Math.min(wakeMin, Math.max(1, openNotBefore));
      }
      const holdMin = Math.min(openNotBefore, firstNotBefore ?? openNotBefore) - wakeMin;
      goals.push({
        at: home,
        not_before: formatClock(wakeMin),
        ...(holdMin > 0 ? { stay: `${holdMin}m` } : {}),
      });
    }
    if (!trips.length && !goals.length) continue;
    let prevSimMin = 1;
    for (let i = 0; i < trips.length; i++) {
      const trip = trips[i]!;
      const depOffset = (minutesOf(trip.departure) - startMinute + 1440) % 1440;
      const travelAllowance = Math.max(15, trip.minutes);
      const notBeforeMin = i === 0
        ? firstNotBefore!
        : Math.max(prevSimMin + 2, depOffset - 2);
      const byMin = Math.min(1435, Math.max(notBeforeMin + 5, depOffset + travelAllowance));
      prevSimMin = byMin;
      // Only a return home may carry not_before. Any other trip that keeps it wakes the planner at tick 0.
      const keepNotBefore = trip.to === home;
      const goal: Record<string, unknown> = {
        at: trip.to,
        ...(keepNotBefore ? { not_before: formatClock(notBeforeMin) } : {}),
        by: formatClock(byMin),
        early: "20m",
        late: "25m",
        give_up: "2h",
      };
      if (i + 1 < trips.length) goal.stay = "5m";
      goals.push(goal);
    }

    const actor: SimActor = {
      policy: policyId,
      access: "resident-planner",
      goals,
    };
    world.actors[person.id] = actor;
  }
  if (Object.keys(namedGroups.groups).length) {
    world.groups = { ...world.groups, ...namedGroups.groups };
  }
  if (namedGroups.mixedSoloGroups.size) {
    const walkSpeed = Math.min(3, Math.max(0.3, round3(1.34 * speedScale)));
    installGroupRestGuards(world, plannedByPerson, namedGroups, startMinute, walkSpeed, false);
  }

  return true;
}
