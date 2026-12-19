import { DEFAULT_STREET_LEAD_MINUTES, DEFAULT_STREET_TICK, isBuildingSkin, physicalTravelTicks, sceneLayout, tripSites, permittedTripMode, readLocalTravelModes, tickMinutes, tripPlace, worldUnitsPerMeter, type BehaviorSettings } from "@noopolis/model";
import { buildingLayout, buildingLocator, indoorWalkLength, tripIndoorFractions } from "../../worlds/contract/index.ts";
import type { installStreetNavigation, installStreetService, installTransitServices } from "../../worlds/contract/index.ts";
import type { Person, SimWorld, Society, Trip } from "@noopolis/model";
import type { ClearanceWorld } from "./street-clearance.ts";
import type { PopulationWorld } from "./world-population-presence.ts";
import { installGroupRestGuards } from "./live-group-guards.ts";
import { PARTY_ROUTES_SYMBOL, resolveNamedTravelGroups } from "./live-groups.ts";
import type { LiveStreets, LiveStreetsReader, StreetSite } from "./live-streets.ts";
import type { SessionSettings } from "./live-types.ts";

// The session's Simfile as every installer that edits it reads it.
export type LiveWorld = SimWorld & ClearanceWorld & PopulationWorld & Parameters<typeof installStreetNavigation>[0] &
  Parameters<typeof installTransitServices>[0] & Parameters<typeof installStreetService>[1] &
  { [PARTY_ROUTES_SYMBOL]?: ReadonlyMap<string, readonly string[]> };

// A scripted agent choice in browser-agents.json.
export interface DecisionChoice { weight: number; action: Record<string, unknown> }
export interface LiveDecision { id?: unknown; agent?: unknown; tick?: unknown; choices?: unknown; [key: string]: unknown }

const minutesOf = (time: string): number => {
  const [hours, minutes] = time.split(":").map(Number);
  return Number(hours) * 60 + Number(minutes);
};

// Older downloads can have native body paths without the visual parking index.
// Only restore a bay when the actual native positions and heading agree on it.
export function restoreParking(world: LiveWorld, session: SessionSettings, getStreets: LiveStreetsReader): void {
  const bodies = world.bodies;
  if (!bodies) return;
  const endpoints = new Map<string, Map<string, { driver: string; poses: unknown[] }>>(), unmapped = new Set(session.unmapped);
  function add(body: string, driver: string, place: string | undefined, pose: unknown) {
    if (!place) return;
    const anchor = session.anchors?.[place] || place;
    if (unmapped.has(place) || typeof session.parking?.[body]?.[anchor] === "string") return;
    const destinations = endpoints.get(body) ?? new Map<string, { driver: string; poses: unknown[] }>();
    endpoints.set(body, destinations);
    const destination = destinations.get(anchor) ?? { driver, poses: [] };
    destinations.set(anchor, destination);
    destination.poses.push(pose);
  }
  function routeEnds(body: string, driver: string, from: string, to: string, path: unknown) {
    if (!Array.isArray(path) || path.length < 2) return;
    const first: unknown = path[0], last: unknown = path.at(-1);
    if (Array.isArray(first) && first[0] === 0) add(body, driver, from, first.slice(1));
    if (Array.isArray(last) && last[0] === 1) add(body, driver, to, last.slice(1));
  }
  for (const route of Object.values(world.routes || {})) {
    for (const [driver, clearance] of Object.entries(route.clearance || {})) {
      const body = clearance?.body;
      if (typeof body !== "string" || !Object.hasOwn(bodies, body)) continue;
      const parked = bodies[body];
      add(body, driver, parked?.place, parked?.at);
      routeEnds(body, driver, route.from, route.to, clearance.path);
      routeEnds(body, driver, route.to, route.from, clearance.reverse_path);
    }
  }
  if (!endpoints.size) return;
  const streets = getStreets();
  if (!streets) return;
  const { router, locate } = streets;
  for (const [body, destinations] of endpoints) {
    for (const [place, { driver, poses }] of destinations) {
      const target = locate(place, driver);
      if (target.offstage) continue;
      const matches = router.parkingSpaces(String(target.siteId)).filter(slot => poses.every(pose =>
        Array.isArray(pose) && slot.at.every((n, i) => Math.abs(n - pose[i]) < .001) &&
        Math.cos(slot.heading - pose[3]) > .9999995));
      const [only] = matches;
      if (matches.length === 1 && only)
        session.parking = { ...session.parking, [body]: { ...session.parking?.[body], [place]: only.id } };
    }
  }
}

export function decisionChoices(action: Record<string, unknown>, chance: number): DecisionChoice[] {
  return [
    ...(chance > 0 ? [{ weight: chance, action }] : []),
    ...(chance < 100 ? [{ weight: 100 - chance, action: { type: "wait" } }] : []),
  ];
}

type PlannedTrip = Trip & { from: string; to: string };
// A route's street length between two sites by one mode, or nothing when no path joins them.
type RouteLength = (from: string, to: string, mode: string) => { length?: number } | null | undefined;
// What routines read from the streets: the resident scale, where a place stands and how long a route is.
export interface RoutineStreets {
  city: {
    residentScale?: number | undefined;
    buildings?: ReadonlyMap<string, { frame?: { lifts?: readonly unknown[] | undefined } | undefined }> | undefined;
  };
  locate(place: string, actor: string): StreetSite;
  router: RouteLength | LiveStreets["router"];
}
interface Departure { key: string; route: string; to: string; tick: number; riders: Person[] }

export function addRoutines(project: Society, world: LiveWorld, decisions: LiveDecision[], warnings: string[],
  behavior: BehaviorSettings = {}, getStreets?: () => RoutineStreets | undefined): { startMinute: number; ticks: number } {
  const places: NonNullable<LiveWorld["places"]> = {};
  const presence: Record<string, string> = {};
  const routes: NonNullable<LiveWorld["routes"]> = {};
  const sites = tripSites(project);
  const byPlace = new Map(sites.map(site => [site.id, site]));
  const definition = (id: string) => {
    const site = byPlace.get(id);
    return { label: site?.name || project.name, ...(site && "kind" in site && site.kind === "park" ? { kind: "square" } : {}) };
  };
  const people = [...project.people].sort((a, b) => a.id.localeCompare(b.id));
  const journeys = new Map<Person, PlannedTrip[]>(), travelModes = readLocalTravelModes(project) ?? behavior.travelModes;
  const clockStart = project.liveSession?.startMinute ?? world.variables?.local_minute?.initial ?? 0;
  const afterStart = (time: string) => (minutesOf(time) - clockStart + 1440) % 1440;
  for (const person of people) {
    const trips: PlannedTrip[] = [];
    const ordered = [...(person.trips || [])].sort((a, b) => afterStart(a.departure) - afterStart(b.departure));
    for (const trip of ordered) {
      const from = tripPlace(trip.from, person, sites), to = tripPlace(trip.to, person, sites);
      if (!from || !to) {
        warnings.push(person.name + ": map “" + (!from ? trip.from : trip.to) + "” to a place to show this trip.");
        continue;
      }
      if (from !== to) trips.push({ ...trip, from, to });
    }
    if (trips.length) journeys.set(person, trips);
    const start = trips[0]?.from || person.teamIds[0] || project.rootGroupId || project.id;
    presence[person.id] = start;
    places[start] = definition(start);
  }
  if (journeys.size && !project.worldFiles?.Simfile) world.clock.sim_per_tick ??= DEFAULT_STREET_TICK;
  const step = tickMinutes(world.clock);
  const stepSec = step * 60;
  const earliest = [...journeys.values()].reduce((first, trips) => Math.min(first, minutesOf(trips[0]?.departure ?? "")), 1440);
  const startMinute = project.liveSession?.startMinute ?? world.variables?.local_minute?.initial ??
    (journeys.size ? Math.max(0, earliest - Math.max(DEFAULT_STREET_LEAD_MINUTES, step * 2)) : 0);
  if (journeys.size && !world.variables?.local_minute && !world.generators?.commute_clock) {
    world.variables ??= {};
    world.generators ??= {};
    world.variables.local_minute = { scope: "global", initial: startMinute, range: "0..1440" };
    world.generators.commute_clock = { kind: "deterministic", variable: "local_minute", set_eq: "mod(" + startMinute + " + t / 60, 1440)" };
  }
  const streets = journeys.size ? getStreets?.() : undefined;
  const locateBuilding = !streets && journeys.size && isBuildingSkin(sceneLayout(project))
    ? buildingLocator(buildingLayout(project), project)
    : undefined;
  const streetScale = streets?.city.residentScale ?? 1;
  const plannedByPerson = new Map([...journeys.entries()].map(([person, trips]) => [person.id, trips]));
  const namedGroups = resolveNamedTravelGroups(
    project,
    plannedByPerson,
    startMinute,
    worldUnitsPerMeter(streetScale),
  );
  const isWalk = (mode: string) => mode === "walk" || mode === "walking";
  const anchorOf = (id: string) => project.liveSession?.anchors?.[id] || byPlace.get(id)?.anchor || id;
  const hasLift = (siteId: string | undefined): boolean =>
    Boolean(siteId && streets?.city.buildings?.get(siteId)?.frame?.lifts?.length);
  const locateForTrip = (key: string, actorId: string): StreetSite | undefined =>
    streets ? streets.locate(key, streets.city.buildings ? "" : actorId) : undefined;
  // The physical length of a trip (street route or same-building indoor walk); undefined when offstage or in a world
  // without spatial routing so authored minutes stand; "unreachable" when both ends are on stage and no path joins them.
  const measureTrip = (fromPlace: string, toPlace: string, mode: string, actorId: string): { length?: number | "unreachable"; indoor?: boolean } => {
    const fromKey = anchorOf(fromPlace), toKey = anchorOf(toPlace);
    if (!streets) {
      if (!locateBuilding || !isWalk(mode)) return {};
      const length = indoorWalkLength(locateBuilding(fromKey, actorId), locateBuilding(toKey, actorId));
      return length !== undefined ? { length, indoor: true } : {};
    }
    const from = locateForTrip(fromKey, actorId), to = locateForTrip(toKey, actorId);
    if (!from?.siteId || !to?.siteId || from.offstage || to.offstage) return {};
    if (from.siteId === to.siteId) {
      const a = streets.city.buildings ? streets.locate(fromKey, actorId) : from;
      const b = streets.city.buildings ? streets.locate(toKey, actorId) : to;
      if (a.offstage || b.offstage) return {};
      const length = isWalk(mode) ? indoorWalkLength(a, b) : undefined;
      return length !== undefined ? { length, indoor: true } : { length: "unreachable" };
    }
    const routed = (streets.router as RouteLength)(from.siteId, to.siteId, mode);
    return { length: typeof routed?.length === "number" && Number.isFinite(routed.length) && routed.length > 0 ? routed.length : "unreachable" };
  };
  // Walkers sharing an indoor origin and destination share one route duration, matching street routes.
  const measured: { person: Person; trip: PlannedTrip; mode: string; length?: number | "unreachable"; indoorKey?: string }[] = [];
  const indoorMax = new Map<string, number>();
  for (const [person, trips] of journeys) {
    const aligned = namedGroups.alignedTrips.get(person.id);
    for (let i = 0; i < trips.length; i++) {
      const baseTrip = trips[i]!;
      const override = aligned?.get(i);
      const trip = override
        ? { ...baseTrip, departure: override.departure, mode: override.mode, party: override.party }
        : baseTrip;
      const mode = permittedTripMode(trip.mode, travelModes).trim().toLowerCase();
      const { length, indoor } = measureTrip(trip.from, trip.to, mode, person.id);
      let indoorKey: string | undefined;
      if (indoor && typeof length === "number") {
        indoorKey = JSON.stringify([trip.from, trip.to, mode]);
        indoorMax.set(indoorKey, Math.max(indoorMax.get(indoorKey) ?? 0, length));
      }
      measured.push({ person, trip, mode, ...(length !== undefined && { length }), ...(indoorKey && { indoorKey }) });
    }
  }
  const travel = new Map<string, string>();
  const departures = new Map<string, Departure>();
  let end = 0, sequence = 0;
  for (const { person, trip, mode, length: rawLength, indoorKey } of measured) {
    const length = indoorKey ? indoorMax.get(indoorKey) : rawLength;
    // An unreachable trip is reported and left out, never compiled as a timetable from its authored minutes.
    if (length === "unreachable") {
      warnings.push(person.name + ": no " + mode + " route joins " + definition(trip.from).label + " and " + definition(trip.to).label +
        "; this trip is left out.");
      continue;
    }
    const fromFast = locateForTrip(trip.from, person.id);
    const toFast = locateForTrip(trip.to, person.id);
    const fromSite = fromFast && hasLift(fromFast.siteId) ? streets?.locate(trip.from, person.id) : fromFast;
    const toSite = toFast && hasLift(toFast.siteId) ? streets?.locate(trip.to, person.id) : toFast;
    const timing = length !== undefined ? tripIndoorFractions(length, mode, streetScale, fromSite, toSite) : undefined;
    const duration = length !== undefined
      ? (timing?.hasLift ? Math.max(1, Math.round(timing.totalSeconds / stepSec)) : physicalTravelTicks(length, mode, stepSec, streetScale))
      : Math.max(1, Math.ceil(trip.minutes / step));
    const tick = Math.round(((minutesOf(trip.departure) - startMinute + 1440) % 1440) / step);
    const key = "c" + ++sequence;
    const privateVehicle = mode === "car" || mode === "cart" || mode === "bicycle";
    const routeKey = JSON.stringify([trip.from, trip.to, duration, mode, trip.party || null, !trip.party && privateVehicle ? person.id : null]);
    const reverseRoute = !trip.party && mode === "bicycle"
      ? [0, -1, 1, -2, 2, -3, 3, -4, 4, -5, 5]
        .map(delta => travel.get(JSON.stringify([trip.to, trip.from, duration + delta, mode, null, person.id])))
        .find((id): id is string => id !== undefined)
      : undefined;
    const route = travel.get(routeKey) || reverseRoute || key;
    travel.set(routeKey, route);
    places[trip.from] ??= definition(trip.from);
    places[trip.to] ??= definition(trip.to);
    if (reverseRoute && routes[reverseRoute]) routes[reverseRoute]!.direction = "bidirectional";
    routes[route] ??= { from: trip.from, to: trip.to, direction: "one_way", travel_ticks: duration, mode };
    // Companions who leave together take one decision. Other riders choose independently.
    const boarding = trip.party ? route + "/" + tick : key;
    const departure = departures.get(boarding) ?? { key, route, to: trip.to, tick, riders: [] };
    departures.set(boarding, departure);
    departure.riders.push(person);
    end = Math.max(end, tick + duration);
  }
  const partyRoutes = new Map<string, readonly string[]>();
  for (const { key, route, to, tick, riders } of departures.values()) {
    const leaderGroup = riders[0] ? namedGroups.groupByActor.get(riders[0].id) : undefined;
    const isLinkedGroup = leaderGroup !== undefined && riders.length > 1 &&
      riders.every((p) => namedGroups.groupByActor.get(p.id) === leaderGroup);
    const groupSpec = isLinkedGroup ? namedGroups.groups[leaderGroup] : undefined;
    const groupLeaderId = groupSpec?.leader ?? groupSpec?.members[0];
    const leader = (groupLeaderId ? riders.find((p) => p.id === groupLeaderId) : undefined) ||
      riders.find(p => p.householdRole === "adult") || riders[0];
    if (!leader) continue;
    if (riders.length > 1) partyRoutes.set(route, riders.map((p) => p.id));
    world.variables ??= {};
    world.rules ??= {};
    if (Object.hasOwn(world.variables, key) || Object.hasOwn(world.rules, key)) throw Error("The commute name " + key + " is already in use.");
    world.variables[key] = { scope: "global", range: "0..1", initial: 0, fed_by: leader.id };
    // Every multi-rider party lowers to a Simfile linked group; never emit legacy `with:`.
    const move = { action: "move", agent: leader.id, to, route };
    world.rules[key] = { fire: "once", when: { variable: key, above: 0.5 }, do: [move] };
    decisions.push({ id: key, agent: leader.id, tick, choices: decisionChoices({ type: "set", variable: key, value: 1 }, 100) });
  }
  Object.assign(world, {
    places: { ...world.places, ...places },
    presence: { ...world.presence, ...presence },
    routes: { ...world.routes, ...routes },
  });
  world[PARTY_ROUTES_SYMBOL] = partyRoutes;
  if (Object.keys(namedGroups.groups).length) {
    world.groups = { ...world.groups, ...namedGroups.groups };
  }
  if (namedGroups.mixedSoloGroups.size) {
    const walkSpeed = Math.min(3, Math.max(0.3, Math.round(1.34 * worldUnitsPerMeter(streetScale) * 1000) / 1000));
    installGroupRestGuards(world, plannedByPerson, namedGroups, startMinute, walkSpeed, true);
  }
  return { startMinute, ticks: Math.max(30, end + 4) };
}
