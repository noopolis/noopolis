import type { WalkWorld } from "../../../shared/layout/street-walk-routes.ts";
import { moveAgents, walkRules } from "../../../shared/layout/street-walk-routes.ts";
import { tripPlace, nativeWorld } from "@noopolis/model";
import type { Society } from "@noopolis/model";

type Mode = "bus" | "rail";
type Group = { actors: Set<string>; places: Map<string, WaitingSlot | undefined> };
type Groups = Map<string, Group>;

interface WaitingSlot { at: number[]; [key: string]: unknown }
interface PlatformStop { id: string; ride: readonly number[] }
interface PlatformLine { stops: PlatformStop[] }

export interface CrowdRouter {
  residentScale: number;
  busLines: PlatformLine[];
  railLines: PlatformLine[];
  waitingPlace: (mode: Mode, stop: PlatformStop, index: number) => WaitingSlot | null | undefined;
  transitJourney: (mode: string, from: string | null, to: string | null) => { board: { ride: number[] } } | null | undefined;
}

export interface WaitingAgent {
  id: string;
  stage?: string;
  service?: string;
  board?: string;
  departedAt?: number;
}

export type WaitingPlaceFinder = (mode: Mode, stop: PlatformStop, actor: string) => WaitingSlot | undefined;

const positionKey = (at: readonly number[], mode: string) => (mode === "bus" ? "bus/" : "rail/") +
  at.slice(0, 3).map(v => Math.round(v * 1000)).join("/");

// Both directions and any service aliases share the same physical platform.
// Reserve each rider's place when compiling so a pause, seek or boarding
// passenger cannot move another person to a different part of the crowd.
function add(groups: Groups, key: string, actors: Iterable<string>) {
  if (!groups.has(key)) groups.set(key, { actors: new Set(), places: new Map() });
  for (const id of actors) groups.get(key)!.actors.add(id);
}

function fromWorld(groups: Groups, world: WalkWorld, includePublic = false) {
  for (const [route, actors] of moveAgents(world) as Map<string, Set<string>>) {
    const ride = world.routes?.[route]?.ride, service = ride?.line === undefined ? undefined : world.services?.[ride.line];
    if (!service) continue;
    const visits = world.routes![route]!.direction === "one_way" ? [ride!.board] : [ride!.board, ride!.alight];
    for (const visit of visits) {
      const at = service.stops.find(s => s.id === visit)?.path?.[0];
      if (!at) continue;
      const key = positionKey(at.slice(1), service.mode);
      add(groups, key, actors);
      if (includePublic) add(groups, key, ["__public__"]);
    }
  }
}

function reservations(groups: Groups, router: CrowdRouter): WaitingPlaceFinder {
  const reserved: number[][] = [], spacing = .79 * router.residentScale;
  for (const mode of ["bus", "rail"] as const) {
    if (![...groups.keys()].some(key => key.startsWith(mode + "/"))) continue;
    const lines = mode === "bus" ? router.busLines : router.railLines;
    for (const line of lines) for (const stop of line.stops) {
      const group = groups.get(positionKey(stop.ride, mode));
      if (!group || group.places.size) continue;
      let index = 0, slot: WaitingSlot | null | undefined;
      for (const id of [...group.actors].sort()) {
        do { slot = router.waitingPlace(mode, stop, index++); }
        while (slot && reserved.some(at => Math.hypot(at[0]! - slot!.at[0]!, at[1]! - slot!.at[1]!, at[2]! - slot!.at[2]!) < spacing));
        if (slot) reserved.push(slot.at);
        group.places.set(id, slot ?? undefined);
      }
    }
  }
  return (mode, stop, actor) => groups.get(positionKey(stop.ride, mode))?.places.get(actor);
}

export function transitWaitingPlaces(world: WalkWorld, router: CrowdRouter, includePublic = false): WaitingPlaceFinder {
  const groups: Groups = new Map();
  fromWorld(groups, world, includePublic);
  return reservations(groups, router);
}

type WalkServices = NonNullable<WalkWorld["services"]>;
// The world file's lines that list their stops, as walk routing reads them.
function lineServices(services: Readonly<Record<string, { mode?: string; [field: string]: unknown }>> | undefined): WalkServices {
  const lines: WalkServices = {};
  for (const [id, service] of Object.entries(services ?? {}))
    if (typeof service.mode === "string" && Array.isArray(service["stops"]))
      lines[id] = { mode: service.mode, stops: service["stops"] as WalkServices[string]["stops"] };
  return lines;
}

// Old recordings name the boarding stop but give every passenger its one
// coordinate. Use the declared commuters even before they appear in a frame.
export function recordedWaitingPlaces(project: Society, router: CrowdRouter): WaitingPlaceFinder {
  const world = nativeWorld(project);
  if (world?.routes) return transitWaitingPlaces({ ...walkRules(world), routes: world.routes, services: lineServices(world.services) }, router);
  const groups: Groups = new Map(), sites = [...project.teams, ...(project.outdoorPlaces || [])];
  for (const person of project.people) for (const trip of person.trips || []) {
    const mode = trip.mode?.toLowerCase();
    if (!["bus", "rail", "tram", "train"].includes(mode)) continue;
    const journey = router.transitJourney(mode, tripPlace(trip.from, person, sites), tripPlace(trip.to, person, sites));
    if (journey) add(groups, positionKey(journey.board.ride, mode), [person.id]);
  }
  return reservations(groups, router);
}

export function waitingRiders(agents: WaitingAgent[], transit?: { physicalStops: Map<string | undefined, Map<string | undefined, string>> }): Map<string, number> {
  const positions = new Map<string, number>(), counts = new Map<string, number>();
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
